/* Two iterations at a time for counted number loops whose body computes and stores (loop-simd.ts takes the plainer
 * loops over `[i]` first). A loop `for (…; i < n; i++)` qualifies when its body is a list of
 *   - `const` / `let` declarations of number locals, each declared once and read only after its declaration, and
 *   - stores to typed arrays (`a[<index>] = <value>`),
 * where every index and value is a number expression of literals, the counter, the body's own locals and locals the body
 * does not assign (an enclosing loop's counter, captured state), with `+`, `-`, `*`, `/`, unary `-`, `Math.sqrt`,
 * `Math.abs`, `Math.floor`, `Math.ceil`, `Math.trunc`, `Math.min`, `Math.max`, and, under fastMath, `Math.sin` and
 * `Math.cos`. The body has no calls and reads no array, so nothing it does can change what it reads.
 *
 * The vector loop computes what the scalar iterations compute, bit for bit:
 * - every value is computed in f64x2 lanes, each lane the IEEE double operation the scalar code performs, in its order
 *   (no fusion, no reassociation);
 * - `Math.sin` and `Math.cos` are the fast routines' lane form (fdlibm-source.ts fast_trig): one reduction, both kernels,
 *   the quadrant by select, the same arithmetic as the scalar routine; a lane the routine sends to its exact fallback
 *   (tiny, large or non-finite arguments, or a reduced value near zero) makes both lanes take the scalar routine;
 * - the stores run lane 0's in statement order and then lane 1's, so memory sees the scalar order. A store to a
 *   Float32Array or Float64Array at an integer index inside it writes the element directly (the array's storage read once
 *   before the loop: the body makes no call and allocates nothing, so the storage cannot move or detach); any other
 *   store, and any other index, runs the ordinary scalar store with its typed-array semantics (conversion,
 *   out-of-range writes ignored);
 * - the invariant locals are read once before the loop: the body cannot write them;
 * - after the vector steps, the counter and the body's locals hold what the scalar loop leaves after the same
 *   iterations, and the original loop runs the rest.
 * The vector steps run only when the counter starts as an integer in the int32 range and at least two iterations remain;
 * otherwise only the original loop runs. */
import binaryen from "binaryen";
import type { IrExpr, IrStmt, IrType } from "../../ir/ir.js";

export interface LoopLanesContext {
  m: binaryen.Module;
  temp(type: number): number;
  localGet(id: string, type: IrType): number;
  /** Writes an f64 value to a number local (with whatever representation and shadow the backend keeps of it). */
  localSet(id: string, value: number): number;
  /** Whether a local can be read once before the loop and kept: a plain value, not one with a TDZ check. */
  hoistable(id: string): boolean;
  /** Whether a local the body declares can live in lanes: a plain number local, not a captured cell or a box. */
  laneLocal(id: string): boolean;
  /** The store `s` with its index and value given as f64 values (the ordinary element store, in full). */
  storeWith(s: IrStmt & { kind: "bytesSet" }, index: number, value: number): number;
  /** fastMath: the scalar fast routine for Math.sin or Math.cos, or null when sin and cos are not the fast routines. */
  fastTrig(name: "math.sin" | "math.cos"): string | null;
  defineHelper(name: string, define: () => void): string;
  bytesRef(): number;
  bytesBase(b: number): number;
  bytesLen(b: number): number;
  /** Declares the module memory typed arrays live in (idempotent). */
  memory(): void;
}

type ForStmt = IrStmt & { kind: "for" };
type BytesSet = IrStmt & { kind: "bytesSet" };
/** The one-argument Math functions whose f64x2 instruction is the scalar one in each lane (store-pairs.ts too). */
export const UNARY: Record<string, (m: binaryen.Module, x: number) => number> = {
  "math.abs": (m, x) => m.f64x2.abs(x), "math.sqrt": (m, x) => m.f64x2.sqrt(x), "math.floor": (m, x) => m.f64x2.floor(x),
  "math.ceil": (m, x) => m.f64x2.ceil(x), "math.trunc": (m, x) => m.f64x2.trunc(x),
};

interface Plan {
  counter: string;
  bound: IrExpr;
  /** In body order. */
  steps: ({ kind: "decl"; id: string; value: IrExpr } | { kind: "store"; s: BytesSet })[];
  declared: Set<string>;
  invariants: Map<string, IrType>;
  trig: boolean;
}

const isRef = (e: IrExpr, id?: string): e is IrExpr & { kind: "varRef" } => e.kind === "varRef" && (id === undefined || e.localId === id);
const isNum = (e: IrExpr, v?: number): e is IrExpr & { kind: "numLit" } => e.kind === "numLit" && (v === undefined || Object.is(e.value, v));

function planLoop(s: ForStmt, ctx: LoopLanesContext): Plan | null {
  const cond = s.cond, update = s.update;
  if (!cond || cond.kind !== "bin" || cond.op !== "<" || !isRef(cond.left) || cond.left.type.kind !== "f64") return null;
  const counter = cond.left.localId;
  if (!update || update.kind !== "assign" || update.localId !== counter) return null;
  const step = update.value;
  if (step.kind !== "bin" || step.op !== "+" || !isRef(step.left, counter) || !isNum(step.right, 1)) return null;
  if (s.init && !(s.init.kind === "varDecl" && s.init.localId === counter) && !(s.init.kind === "assign" && s.init.localId === counter)) return null;
  if (!ctx.laneLocal(counter)) return null;
  const plan: Plan = { counter, bound: cond.right, steps: [], declared: new Set(), invariants: new Map(), trig: false };
  // Every local the body writes: its declarations (nothing else in the body writes a local).
  const written = new Set<string>([counter]);
  for (const st of s.body) {
    if (st.kind === "varDecl") written.add(st.localId);
    else if (st.kind !== "bytesSet") return null;
  }
  const leaf = (e: IrExpr): boolean => {
    if (!isRef(e) || e.type.kind !== "f64") return false;
    if (e.localId === counter || plan.declared.has(e.localId)) return true;
    if (written.has(e.localId) || !ctx.hoistable(e.localId)) return false;
    plan.invariants.set(e.localId, e.type);
    return true;
  };
  const tree = (e: IrExpr): boolean => {
    if (isNum(e)) return true;
    if (e.kind === "varRef") return leaf(e);
    if (e.type.kind !== "f64") return false;
    if (e.kind === "bin") return ["+", "-", "*", "/"].includes(e.op) && tree(e.left) && tree(e.right);
    if (e.kind === "unary") return e.op === "-" && tree(e.operand);
    if (e.kind === "libCall") {
      if (UNARY[e.fn]) return e.args.length === 1 && tree(e.args[0]!);
      if (e.fn === "math.min" || e.fn === "math.max") return e.args.length >= 1 && e.args.every(tree);
      if ((e.fn === "math.sin" || e.fn === "math.cos") && e.args.length === 1 && ctx.fastTrig(e.fn) !== null) {
        plan.trig = true;
        return tree(e.args[0]!);
      }
    }
    return false;
  };
  for (const st of s.body) {
    if (st.kind === "varDecl") {
      const local = st as IrStmt & { kind: "varDecl"; localId: string; init?: IrExpr };
      if (plan.declared.has(local.localId) || local.localId === counter || !local.init || !ctx.laneLocal(local.localId)) return null;
      if (local.init.type.kind !== "f64" || !tree(local.init)) return null;
      plan.declared.add(local.localId);
      plan.steps.push({ kind: "decl", id: local.localId, value: local.init });
      continue;
    }
    const store = st as BytesSet;
    if (!isRef(store.arr) || store.arr.type.kind !== "bytes" || written.has(store.arr.localId)) return null;
    if (store.index.type.kind !== "f64" || store.value.type.kind !== "f64" || !tree(store.index) || !tree(store.value)) return null;
    plan.steps.push({ kind: "store", s: store });
  }
  if (!plan.steps.some((x) => x.kind === "store")) return null;
  const b = plan.bound;
  if (!(isNum(b) || (isRef(b) && b.type.kind === "f64" && !written.has(b.localId) && ctx.hoistable(b.localId)))) return null;
  // Worth two lanes only when the body has work beyond the stores: trig, or a few operations.
  let ops = 0;
  const count = (e: IrExpr): void => {
    if (e.kind === "bin") { ops++; count(e.left); count(e.right); }
    else if (e.kind === "unary") { ops++; count(e.operand); }
    else if (e.kind === "libCall") { ops += 4; e.args.forEach(count); }
  };
  for (const x of plan.steps) if (x.kind === "decl") count(x.value); else { count(x.s.index); count(x.s.value); }
  if (!plan.trig && ops < 12) return null;
  return plan;
}

/* The lane form of fast_sin / fast_cos (fdlibm-source.ts fast_trig), as a helper of one v128 argument. */
const INVPIO2 = 6.36619772367581382433e-01, P1 = 1.57079632673412561417e+00, P2 = 6.07710050630396597660e-11, P3 = 2.02226624871116645580e-21;
const S = [-1.66666666666666324348e-01, 8.33333333332248946124e-03, -1.98412698298579493134e-04, 2.75573137070700676789e-06, -2.50507602534068634195e-08, 1.58969099521155010221e-10];
const C = [4.16666666666666019037e-02, -1.38888888888741095749e-03, 2.48015872894767294178e-05, -2.75573143513906633035e-07, 2.08757232129817482790e-09, -1.13596475577881948265e-11];
/** The scalar routine's fast range by its high-word tests: |x| >= 2^-27 (hi >= 0x3e400000) and hi <= 0x413921fb. */
const TINY = 2 ** -27;
const LARGE = (() => { const v = new DataView(new ArrayBuffer(8)); v.setUint32(0, 0x413921fc); v.setUint32(4, 0); return v.getFloat64(0); })();
const NEAR_ZERO = 2 ** -17;

/** Math.sin or Math.cos of both lanes of `arg`, in place: the scalar fast routine's arithmetic per lane (the same
 * instructions in the same order as the scalar routine, so the same bits). It is written into the loop rather than
 * called, so the two polynomial chains of one call and those of the body's other calls overlap in the CPU (a call
 * would run each to its end before the next began). */
function laneTrig(ctx: LoopLanesContext, name: "math.sin" | "math.cos", arg: number): number {
  const phase = name === "math.sin" ? 0 : 1;
  const { m } = ctx;
  const { f64, v128 } = binaryen;
  const scalar = ctx.fastTrig(name)!;
  const t = { x: ctx.temp(v128), fn: ctx.temp(v128), y: ctx.temp(v128), z: ctx.temp(v128), z2: ctx.temp(v128), z4: ctx.temp(v128), ax: ctx.temp(v128), s: ctx.temp(v128), c: ctx.temp(v128), q: ctx.temp(v128) };
  const g = (k: keyof typeof t) => m.local.get(t[k], v128);
  const x = () => g("x");
  const sp = (v: number) => m.f64x2.splat(m.f64.const(v));
  // Estrin's scheme, as the scalar routine: ((k0 + z·k1) + z²·(k2 + z·k3)) + z⁴·(k4 + z·k5).
  const pair = (a: number, b: number) => m.f64x2.add(sp(a), m.f64x2.mul(g("z"), sp(b)));
  const estrin = (k: number[]) => m.f64x2.add(m.f64x2.add(pair(k[0]!, k[1]!), m.f64x2.mul(g("z2"), pair(k[2]!, k[3]!))), m.f64x2.mul(g("z4"), pair(k[4]!, k[5]!)));
  const zero = m.v128.const(new Array(16).fill(0));
  return m.block(null, [
    m.local.set(t.x, arg),
    m.local.set(t.ax, m.f64x2.abs(x())),
    m.local.set(t.fn, m.f64x2.nearest(m.f64x2.mul(x(), sp(INVPIO2)))),
    m.local.set(t.y, m.f64x2.sub(m.f64x2.sub(m.f64x2.sub(x(), m.f64x2.mul(g("fn"), sp(P1))), m.f64x2.mul(g("fn"), sp(P2))), m.f64x2.mul(g("fn"), sp(P3)))),
    // A lane the scalar routine sends to its exact fallback: both lanes take the scalar routine.
    m.if(m.v128.any_true(m.v128.or(m.v128.or(
      m.f64x2.lt(g("ax"), sp(TINY)),
      m.v128.not(m.f64x2.lt(g("ax"), sp(LARGE)))),
      m.v128.and(m.f64x2.ne(g("fn"), zero), m.f64x2.lt(m.f64x2.abs(g("y")), sp(NEAR_ZERO))))),
      m.f64x2.replace_lane(m.f64x2.splat(m.call(scalar, [m.f64x2.extract_lane(x(), 0)], f64)), 1, m.call(scalar, [m.f64x2.extract_lane(x(), 1)], f64)),
      m.block(null, [
        m.local.set(t.z, m.f64x2.mul(g("y"), g("y"))),
        m.local.set(t.z2, m.f64x2.mul(g("z"), g("z"))),
        m.local.set(t.z4, m.f64x2.mul(g("z2"), g("z2"))),
        m.local.set(t.s, m.f64x2.add(g("y"), m.f64x2.mul(m.f64x2.mul(g("y"), g("z")), estrin(S)))),
        m.local.set(t.c, m.f64x2.add(m.f64x2.sub(sp(1), m.f64x2.mul(sp(0.5), g("z"))), m.f64x2.mul(g("z2"), estrin(C)))),
        // q = (n + phase) & 3 in the low i32 lanes; odd quadrants take the cosine kernel, quadrants 2 and 3 negate.
        m.local.set(t.q, m.v128.and(m.i32x4.add(m.i32x4.trunc_sat_f64x2_s_zero(g("fn")), m.i32x4.splat(m.i32.const(phase))), m.i32x4.splat(m.i32.const(3)))),
        m.v128.xor(
          m.v128.bitselect(g("c"), g("s"), m.i64x2.extend_low_i32x4_s(m.i32x4.ne(m.v128.and(g("q"), m.i32x4.splat(m.i32.const(1))), zero))),
          m.v128.and(m.i64x2.extend_low_i32x4_s(m.i32x4.ne(m.v128.and(g("q"), m.i32x4.splat(m.i32.const(2))), zero)), m.i64x2.splat(m.i64.const(-(2n ** 63n) as unknown as number)))),
      ], v128)),
  ], v128);
}

/** The two-lane prologue of `s` (to run after its initializer, before the loop), or null when the loop does not qualify. */
export function laneLoop(s: ForStmt, ctx: LoopLanesContext): number | null {
  const plan = planLoop(s, ctx);
  if (!plan) return null;
  const { m } = ctx;
  const { i32, f64, v128 } = binaryen;
  const out: number[] = [];
  const set = (t: number, v: number) => out.push(m.local.set(t, v));
  const get = (t: number, type: number = i32) => m.local.get(t, type);
  // Hoisted: the bound and the invariants (the bound first, as the condition reads it before the body).
  const nD = ctx.temp(f64);
  const b = plan.bound;
  set(nD, isNum(b) ? m.f64.const(b.value) : ctx.localGet((b as IrExpr & { localId: string }).localId, b.type));
  const splats = new Map<string, number>();
  for (const [id, t] of plan.invariants) {
    const v = ctx.temp(v128);
    set(v, m.f64x2.splat(ctx.localGet(id, t)));
    splats.set(id, v);
  }
  const iD = ctx.temp(f64), ii = ctx.temp(i32), lanes = ctx.temp(v128);
  set(iD, ctx.localGet(plan.counter, { kind: "f64" }));
  const conds = [
    m.f64.ge(get(iD, f64), m.f64.const(0)),
    m.f64.le(get(iD, f64), m.f64.const(2 ** 31 - 3)),
    m.f64.eq(m.f64.trunc(get(iD, f64)), get(iD, f64)),
    m.f64.lt(m.f64.add(get(iD, f64), m.f64.const(1)), get(nD, f64)),
  ];
  // The storage of each Float32Array / Float64Array the body stores to, read once (an array read is a plain read).
  const direct = new Map<string, { base: number; len: number; size: 4 | 8 }>();
  for (const x of plan.steps) {
    if (x.kind !== "store" || !isRef(x.s.arr)) continue;
    const id = x.s.arr.localId, elem = x.s.arr.type.kind === "bytes" ? x.s.arr.type.elem : null;
    if ((elem !== "f32" && elem !== "f64") || direct.has(id) || !ctx.hoistable(id)) continue;
    ctx.memory();
    const r = ctx.temp(ctx.bytesRef()), base = ctx.temp(i32), len = ctx.temp(f64);
    set(r, ctx.localGet(id, x.s.arr.type));
    set(base, ctx.bytesBase(get(r, ctx.bytesRef())));
    set(len, m.f64.convert_u.i32(ctx.bytesLen(get(r, ctx.bytesRef()))));
    direct.set(id, { base, len, size: elem === "f32" ? 4 : 8 });
  }
  const vars = new Map<string, number>();
  for (const id of plan.declared) vars.set(id, ctx.temp(v128));
  const lane = (e: IrExpr): number => {
    if (isNum(e)) return m.f64x2.splat(m.f64.const(e.value));
    if (e.kind === "varRef") {
      if (e.localId === plan.counter) return get(lanes, v128);
      return get(vars.get(e.localId) ?? splats.get(e.localId)!, v128);
    }
    if (e.kind === "bin") {
      const a = lane(e.left), c = lane(e.right);
      return e.op === "+" ? m.f64x2.add(a, c) : e.op === "-" ? m.f64x2.sub(a, c) : e.op === "*" ? m.f64x2.mul(a, c) : m.f64x2.div(a, c);
    }
    if (e.kind === "unary") return m.f64x2.neg(lane(e.operand));
    const call = e as IrExpr & { kind: "libCall" };
    if (UNARY[call.fn]) return UNARY[call.fn]!(m, lane(call.args[0]!));
    if (call.fn === "math.sin" || call.fn === "math.cos") return laneTrig(ctx, call.fn, lane(call.args[0]!));
    return call.args.map(lane).reduce((a, x) => (call.fn === "math.min" ? m.f64x2.min(a, x) : m.f64x2.max(a, x)));
  };
  // The body: declarations in lanes, then each store's index and value in lanes, then the stores lane by lane.
  const body: number[] = [];
  const stored: { s: BytesSet; index: number; value: number }[] = [];
  for (const x of plan.steps) {
    if (x.kind === "decl") { body.push(m.local.set(vars.get(x.id)!, lane(x.value))); continue; }
    const index = ctx.temp(v128), value = ctx.temp(v128);
    body.push(m.local.set(index, lane(x.s.index)), m.local.set(value, lane(x.s.value)));
    stored.push({ s: x.s, index, value });
  }
  // A store whose index is `<local> + <integer>` (or the local alone) into a hoisted array belongs to the group of that
  // array and local: one check per lane (the local an integer, every offset of the group inside the array) admits every
  // store of the group as a plain store at `base + (local + offset) * size`, which is the element the scalar store
  // writes (the sum of two integers below 2^53 is exact). A lane that fails it, and any other store, takes the
  // ordinary store.
  const offsetOf = (e: IrExpr): { id: string; off: number } | null => {
    const int = (x: IrExpr) => isNum(x) && Number.isInteger(x.value) && Math.abs(x.value) < 2 ** 30;
    if (isRef(e)) return { id: e.localId, off: 0 };
    if (e.kind === "bin" && e.op === "+" && isRef(e.left) && int(e.right)) return { id: e.left.localId, off: (e.right as IrExpr & { value: number }).value };
    if (e.kind === "bin" && e.op === "+" && isRef(e.right) && int(e.left)) return { id: e.right.localId, off: (e.left as IrExpr & { value: number }).value };
    return null;
  };
  const groups = new Map<string, { arr: string; id: string; min: number; max: number; flag: number; at: number }>();
  const grouped = stored.map((st) => {
    const arr = isRef(st.s.arr) ? st.s.arr.localId : null, o = offsetOf(st.s.index);
    if (arr === null || !direct.has(arr) || o === null) return null;
    const key = `${arr}\u0000${o.id}`;
    const g = groups.get(key) ?? { arr, id: o.id, min: o.off, max: o.off, flag: ctx.temp(i32), at: ctx.temp(i32) };
    g.min = Math.min(g.min, o.off); g.max = Math.max(g.max, o.off);
    groups.set(key, g);
    return { g, off: o.off };
  });
  const laneOf = (id: string, k: number) => m.f64x2.extract_lane(get(id === plan.counter ? lanes : vars.get(id) ?? splats.get(id)!, v128), k);
  const idx = ctx.temp(f64), val = ctx.temp(f64), gv = ctx.temp(f64);
  for (const k of [0, 1]) {
    for (const g of groups.values()) {
      const d = direct.get(g.arr)!;
      body.push(
        m.local.set(gv, laneOf(g.id, k)),
        m.local.set(g.flag, m.i32.and(m.i32.and(
          m.f64.eq(m.f64.trunc(get(gv, f64)), get(gv, f64)),
          m.f64.ge(m.f64.add(get(gv, f64), m.f64.const(g.min)), m.f64.const(0))),
          m.f64.lt(m.f64.add(get(gv, f64), m.f64.const(g.max)), get(d.len, f64)))),
        // The element address of offset 0 (wrapping is harmless: it is used only when the flag holds).
        m.local.set(g.at, m.i32.add(get(d.base), m.i32.shl(m.i32.trunc_s_sat.f64(get(gv, f64)), m.i32.const(d.size === 4 ? 2 : 3)))));
    }
    stored.forEach((st, n) => {
      const value = m.f64x2.extract_lane(get(st.value, v128), k);
      const gi = grouped[n];
      if (!gi) {
        body.push(m.local.set(idx, m.f64x2.extract_lane(get(st.index, v128), k)), m.local.set(val, value), ctx.storeWith(st.s, get(idx, f64), get(val, f64)));
        return;
      }
      const d = direct.get(gi.g.arr)!;
      const at = m.i32.add(get(gi.g.at), m.i32.const(gi.off * d.size));
      body.push(m.local.set(val, value), m.if(get(gi.g.flag),
        d.size === 4 ? m.f32.store(0, 4, at, m.f32.demote(get(val, f64))) : m.f64.store(0, 8, at, get(val, f64)),
        m.block(null, [m.local.set(idx, m.f64x2.extract_lane(get(st.index, v128), k)), ctx.storeWith(st.s, get(idx, f64), get(val, f64))], binaryen.none)));
    });
  }
  const brk = `$lanes.loop.done.${ii}`, top = `$lanes.loop.${ii}`;
  const vector: number[] = [
    m.local.set(ii, m.i32.trunc_s.f64(get(iD, f64))),
    m.block(brk, [m.loop(top, m.block(null, [
      m.br(brk, m.i32.eqz(m.f64.lt(m.f64.convert_s.i32(m.i32.add(get(ii), m.i32.const(1))), get(nD, f64)))),
      m.local.set(lanes, m.f64x2.replace_lane(m.f64x2.splat(m.f64.convert_s.i32(get(ii))), 1, m.f64.convert_s.i32(m.i32.add(get(ii), m.i32.const(1))))),
      ...body,
      m.local.set(ii, m.i32.add(get(ii), m.i32.const(2))),
      m.br(top),
    ], binaryen.none))]),
    // What the scalar loop leaves: the counter past the last iteration run, each declared local its last value.
    ctx.localSet(plan.counter, m.f64.convert_s.i32(get(ii))),
    ...[...plan.declared].map((id) => ctx.localSet(id, m.f64x2.extract_lane(get(vars.get(id)!, v128), 1))),
  ];
  out.push(m.if(conds.reduce((a, x) => m.i32.and(a, x)), m.block(null, vector, binaryen.none)));
  return m.block(null, out, binaryen.none);
}
