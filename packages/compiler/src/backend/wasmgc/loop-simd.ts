/* SIMD128 for plain typed-array loops. A counted loop `for (…; i < n; i++)` whose body only stores to typed arrays at
 * `[i]` and folds lane-independent reductions runs a vector loop first, then the original loop for the rest. The
 * vector loop computes exactly what the scalar iterations compute, in the same order per element:
 * - float values are computed in f64x2 lanes (two elements per step), each operation the IEEE double operation the
 *   scalar code performs; a Float32Array element is promoted exactly and a store to one rounds once (demote), as
 *   JavaScript computes in double and rounds at the store;
 * - Int32Array and Uint32Array values are computed in i32x4 lanes (four per step) only where every result reaches a
 *   ToInt32 (a store to an Int32Array or Uint32Array, `| 0`, a bitwise operator, Math.imul): there wrapping i32
 *   arithmetic is congruent to the double arithmetic, which is exact for these sums;
 * - reductions are only those whose lanes are independent: `(s + x) | 0`, `s ^ x`, `s | x`, `s & x`, and float
 *   Math.min/Math.max (associative and commutative, NaN and -0 included). A float sum keeps its order and the loop
 *   stays scalar.
 * The body may also declare number locals (`const d = a[i] - b[i]`), held in lanes and read by later statements, and
 * select with a ternary on a comparison (`d < 0 ? -d : d`): both arms are computed in lanes and a lane mask picks one,
 * as the arms are pure (arithmetic and in-range reads). A float comparison per lane answers what the scalar one does
 * (NaN compares false, -0 equals 0); an integer one needs both operands exact int32 values (or both exact uint32), as
 * wrapping does not preserve order. Only a `let`/`const` the loop body scopes is held in lanes: it is dead after the
 * loop (a `var` reaches the body as an assignment and keeps the loop scalar).
 * The vector loop runs only when a guard hoisted before it holds: the counter is an integer in the int32 range, every
 * accessed array is at least `n` long (so no read is out of range, where the scalar code would read undefined), at
 * least one vector step remains, an integer sum starts from an int32, and every written array either is the same
 * storage as each other accessed array (same start, same element size) or does not overlap it. Otherwise only the
 * original loop runs. The body has no calls, so nothing can detach, resize or reassign an array while it runs. */
import binaryen from "binaryen";
import type { IrBytesElem, IrExpr, IrStmt, IrType } from "../../ir/ir.js";

export interface LoopSimdContext {
  m: binaryen.Module;
  temp(type: number): number;
  /** A local's value as the IR type gives it (f64 for numbers, the typed array's reference for arrays). */
  localGet(id: string, type: IrType): number;
  /** Writes an f64 value to a number local (and whatever integer shadow the backend keeps of it). */
  localSet(id: string, value: number): number;
  bytesRef(): number;
  bytesBase(b: number): number;
  bytesLen(b: number): number;
  /** Declares the module memory typed arrays live in (idempotent). */
  memory(): void;
  /** ToInt32 of an f64 value (JavaScript's bitwise operand conversion). */
  toInt32(value: number): number;
  /** A number local the body may hold in lanes: a plain local (no box, no cell). */
  laneLocal?(id: string): boolean;
  /** The local's scope is the loop body (a `let`/`const` declared in it): nothing reads it after the loop. */
  bodyScoped?(id: string): boolean;
}

type ForStmt = IrStmt & { kind: "for" };
type Mode = "f64" | "i32";
const SIZE: Partial<Record<IrBytesElem, number>> = { f64: 8, f32: 4, i32: 4, u32: 4 };
const F64_READ = new Set<IrBytesElem>(["f64", "f32", "i32", "u32"]);
const I32_READ = new Set<IrBytesElem>(["i32", "u32"]);
const F64_UNARY: Record<string, (m: binaryen.Module, x: number) => number> = {
  "math.abs": (m, x) => m.f64x2.abs(x), "math.sqrt": (m, x) => m.f64x2.sqrt(x), "math.floor": (m, x) => m.f64x2.floor(x),
  "math.ceil": (m, x) => m.f64x2.ceil(x), "math.trunc": (m, x) => m.f64x2.trunc(x),
};

interface Plan {
  mode: Mode;
  counter: string;
  arrays: Map<string, IrBytesElem>;
  written: Set<string>;
  invariants: Map<string, IrType>;
  bound: IrExpr;
  stores: { arr: string; value: IrExpr }[];
  reductions: { acc: string; op: "add" | "xor" | "or" | "and" | "min" | "max"; value: IrExpr }[];
  /** Body locals in declaration order; `exact` is an integer local's exact value kind (signed, unsigned) or null. */
  locals: { id: string; value: IrExpr; exact: "s" | "u" | null }[];
  order: ("store" | "reduce" | "local")[];
  /** Each integer comparison's signedness. */
  signs: Map<IrExpr, "s" | "u">;
}
const CMP = new Set(["<", "<=", ">", ">=", "===", "!=="]);

const isRef = (e: IrExpr, id?: string): e is IrExpr & { kind: "varRef" } => e.kind === "varRef" && (id === undefined || e.localId === id);
const isNum = (e: IrExpr, v?: number): e is IrExpr & { kind: "numLit" } => e.kind === "numLit" && (v === undefined || Object.is(e.value, v));

/** The plan of a loop this module vectorizes in `mode` lanes, or null. */
function planLoop(s: ForStmt, mode: Mode, ctx: LoopSimdContext): Plan | null {
  const cond = s.cond, update = s.update;
  if (!cond || cond.kind !== "bin" || cond.op !== "<" || !isRef(cond.left) || cond.left.type.kind !== "f64") return null;
  const counter = cond.left.localId;
  if (!update || update.kind !== "assign" || update.localId !== counter) return null;
  const step = update.value;
  if (step.kind !== "bin" || step.op !== "+" || !isRef(step.left, counter) || !isNum(step.right, 1)) return null;
  if (s.init && !(s.init.kind === "varDecl" && s.init.localId === counter) && !(s.init.kind === "assign" && s.init.localId === counter)) return null;
  const plan: Plan = { mode, counter, arrays: new Map(), written: new Set(), invariants: new Map(), bound: cond.right, stores: [], reductions: [], locals: [], order: [], signs: new Map() };
  const assigned = new Set<string>([counter]), declared = new Set<string>();
  for (const st of s.body) {
    if (st.kind === "assign") assigned.add(st.localId);
    else if (st.kind === "varDecl") {
      if (!st.init || declared.has(st.localId) || !ctx.laneLocal?.(st.localId) || !ctx.bodyScoped?.(st.localId)) return null;
      declared.add(st.localId);
      assigned.add(st.localId);
    } else if (st.kind !== "bytesSet") return null;
  }
  // Body locals already declared (a read before the declaration is not a lane value).
  const ready = new Map<string, Plan["locals"][number]>();
  const laneRef = (e: IrExpr) => isRef(e) && e.type.kind === "f64" && ready.has(e.localId);
  // Leaves: element reads at [counter], numeric literals, and locals the body does not assign.
  const array = (e: IrExpr): string | null => {
    if (!isRef(e) || e.type.kind !== "bytes" || assigned.has(e.localId)) return null;
    const elem = e.type.elem;
    if (SIZE[elem] === undefined) return null;
    const known = plan.arrays.get(e.localId);
    if (known !== undefined && known !== elem) return null;
    plan.arrays.set(e.localId, elem);
    return e.localId;
  };
  const read = (e: IrExpr): IrBytesElem | null => {
    if (e.kind !== "bytesIntrinsic" || e.method !== "get" || e.args.length !== 1 || !isRef(e.args[0]!, counter)) return null;
    const id = array(e.receiver);
    return id === null ? null : plan.arrays.get(id)!;
  };
  const invariant = (e: IrExpr): boolean => {
    if (!isRef(e) || e.type.kind !== "f64" || assigned.has(e.localId)) return false;
    plan.invariants.set(e.localId, e.type);
    return true;
  };
  const f64Cmp = (c: IrExpr): boolean => c.kind === "bin" && CMP.has(c.op) && c.left.type.kind === "f64" && c.right.type.kind === "f64" && f64Tree(c.left) && f64Tree(c.right);
  const f64Tree = (e: IrExpr): boolean => {
    if (isNum(e) || laneRef(e)) return true;
    if (e.kind === "ternary") return e.type.kind === "f64" && f64Cmp(e.cond) && f64Tree(e.then) && f64Tree(e.else_);
    const elem = read(e);
    if (elem !== null) return F64_READ.has(elem);
    if (invariant(e)) return true;
    if (e.kind === "bin") return ["+", "-", "*", "/"].includes(e.op) && f64Tree(e.left) && f64Tree(e.right);
    if (e.kind === "unary") return e.op === "-" && f64Tree(e.operand);
    if (e.kind === "libCall") {
      if (F64_UNARY[e.fn]) return e.args.length === 1 && f64Tree(e.args[0]!);
      if (e.fn === "math.min" || e.fn === "math.max") return e.args.length >= 1 && e.args.every(f64Tree);
    }
    return false;
  };
  const intLit = (e: IrExpr) => isNum(e) && Number.isInteger(e.value) && Math.abs(e.value) < 2 ** 31;
  // A tree whose value reaches a ToInt32: +, - of int32 leaves wrap exactly there (the double sums are exact).
  // An integer tree's exact value where it is known: "s" an int32, "u" a uint32 (lanes hold the bits), null otherwise.
  const exact = (e: IrExpr): "s" | "u" | null => {
    if (intLit(e)) return "s";
    if (laneRef(e)) return ready.get((e as IrExpr & { localId: string }).localId)!.exact;
    const elem = read(e);
    if (elem !== null) return elem === "i32" ? "s" : elem === "u32" ? "u" : null;
    if (e.kind === "bin") return e.op === ">>>" ? "u" : ["&", "|", "^", "<<", ">>"].includes(e.op) ? "s" : null;
    if (e.kind === "unary") return e.op === "~" ? "s" : null;
    if (e.kind === "libCall") return e.fn === "math.imul" ? "s" : null;
    if (e.kind === "ternary") { const a = exact(e.then); return a !== null && a === exact(e.else_) ? a : null; }
    return null;
  };
  // A comparison of two exact values of one signedness (a non-negative literal reads as either).
  const cmpSign = (c: IrExpr): "s" | "u" | null => {
    if (c.kind !== "bin" || !CMP.has(c.op) || c.left.type.kind !== "f64" || c.right.type.kind !== "f64" || !i32Tree(c.left) || !i32Tree(c.right)) return null;
    const sign = (x: IrExpr) => (intLit(x) && (x as IrExpr & { value: number }).value >= 0 ? "*" : exact(x));
    const a = sign(c.left), b = sign(c.right);
    if (a === null || b === null) return null;
    const signed = a === "*" ? (b === "*" ? "s" : b) : b === "*" || b === a ? a : null;
    if (signed !== null) plan.signs.set(c, signed);
    return signed;
  };
  const i32Tree = (e: IrExpr): boolean => {
    if (intLit(e) || laneRef(e)) return true;
    if (e.kind === "ternary") return e.type.kind === "f64" && cmpSign(e.cond) !== null && i32Tree(e.then) && i32Tree(e.else_);
    const elem = read(e);
    if (elem !== null) return I32_READ.has(elem);
    if (e.kind === "bin") {
      if (["+", "-", "&", "|", "^"].includes(e.op)) return i32Tree(e.left) && i32Tree(e.right);
      if (["<<", ">>", ">>>"].includes(e.op)) return intLit(e.right) && i32Tree(e.left);
      return false;
    }
    if (e.kind === "unary") return (e.op === "-" || e.op === "~") && i32Tree(e.operand);
    if (e.kind === "libCall") return e.fn === "math.imul" && e.args.length === 2 && e.args.every(i32Tree);
    return false;
  };
  for (const st of s.body) {
    if (st.kind === "bytesSet") {
      if (!isRef(st.index, counter)) return null;
      const id = array(st.arr);
      if (id === null) return null;
      const elem = plan.arrays.get(id)!;
      plan.written.add(id);
      if (mode === "f64" ? !((elem === "f64" || elem === "f32") && f64Tree(st.value)) : !((elem === "i32" || elem === "u32") && i32Tree(st.value))) return null;
      plan.stores.push({ arr: id, value: st.value });
      plan.order.push("store");
      continue;
    }
    if (st.kind === "varDecl") {
      const value = st.init!;
      if (mode === "f64" ? !f64Tree(value) : !i32Tree(value)) return null;
      const local = { id: st.localId, value, exact: mode === "i32" ? exact(value) : null };
      ready.set(st.localId, local);
      plan.locals.push(local);
      plan.order.push("local");
      continue;
    }
    if (st.kind !== "assign") return null;
    const acc = st.localId, v = st.value;
    if (acc === counter || declared.has(acc) || plan.reductions.some((r) => r.acc === acc)) return null;
    const other = (e: IrExpr & { left: IrExpr; right: IrExpr }) => (isRef(e.left, acc) ? e.right : isRef(e.right, acc) ? e.left : null);
    const uses = (e: IrExpr): boolean => JSON.stringify(e).includes(`"localId":${JSON.stringify(acc)}`);
    let found: Plan["reductions"][number] | null = null;
    if (v.kind === "bin" && v.op === "|" && isNum(v.right, 0) && v.left.kind === "bin" && v.left.op === "+") {
      const x = other(v.left);
      if (mode === "i32" && x && !uses(x) && i32Tree(x)) found = { acc, op: "add", value: x };
    } else if (v.kind === "bin" && (v.op === "^" || v.op === "|" || v.op === "&")) {
      const x = other(v);
      if (mode === "i32" && x && !uses(x) && i32Tree(x)) found = { acc, op: v.op === "^" ? "xor" : v.op === "|" ? "or" : "and", value: x };
    } else if (v.kind === "libCall" && (v.fn === "math.min" || v.fn === "math.max") && v.args.length === 2) {
      const x = isRef(v.args[0]!, acc) ? v.args[1]! : isRef(v.args[1]!, acc) ? v.args[0]! : null;
      if (mode === "f64" && x && !uses(x) && f64Tree(x)) found = { acc, op: v.fn === "math.min" ? "min" : "max", value: x };
    }
    if (!found || plan.invariants.has(acc)) return null;
    plan.reductions.push(found);
    plan.order.push("reduce");
  }
  // An accumulator is read only by its own reduction; locals the body assigns are accumulators.
  for (const r of plan.reductions) if (plan.invariants.has(r.acc) || plan.arrays.has(r.acc)) return null;
  if (plan.stores.length + plan.reductions.length === 0) return null;
  const b = plan.bound;
  if (!(isNum(b) || invariant(b) || (b.kind === "bytesIntrinsic" && b.method === "length" && b.args.length === 0 && array(b.receiver) !== null))) return null;
  return plan;
}

/** The vector prologue of `s` (to run after its initializer, before the loop), or null when the loop does not qualify. */
export function vectorizeLoop(s: ForStmt, ctx: LoopSimdContext): number | null {
  const plan = planLoop(s, "f64", ctx) ?? planLoop(s, "i32", ctx);
  if (!plan) return null;
  ctx.memory();
  const { m } = ctx;
  const { i32, f64, v128 } = binaryen;
  const lanes = plan.mode === "f64" ? 2 : 4;
  const out: number[] = [];
  const set = (t: number, v: number) => out.push(m.local.set(t, v));
  // Hoisted: each array's reference and element base, the bound, invariant splats, accumulators' entry values.
  const ref = new Map<string, number>(), base = new Map<string, number>(), len = new Map<string, number>();
  for (const [id, elem] of plan.arrays) {
    const r = ctx.temp(ctx.bytesRef()), p = ctx.temp(i32), n = ctx.temp(i32);
    set(r, ctx.localGet(id, { kind: "bytes", elem }));
    set(p, ctx.bytesBase(m.local.get(r, ctx.bytesRef())));
    set(n, ctx.bytesLen(m.local.get(r, ctx.bytesRef())));
    ref.set(id, r); base.set(id, p); len.set(id, n);
  }
  const boundExpr = plan.bound;
  const nD = ctx.temp(f64);
  set(nD, isNum(boundExpr) ? m.f64.const(boundExpr.value)
    : boundExpr.kind === "bytesIntrinsic" ? m.f64.convert_u.i32(m.local.get(len.get((boundExpr.receiver as IrExpr & { localId: string }).localId)!, i32))
    : ctx.localGet((boundExpr as IrExpr & { localId: string }).localId, boundExpr.type));
  const splats = new Map<string, number>();
  for (const [id, t] of plan.invariants) {
    const v = ctx.temp(v128);
    set(v, m.f64x2.splat(ctx.localGet(id, t)));
    splats.set(id, v);
  }
  const iD = ctx.temp(f64), ii = ctx.temp(i32);
  set(iD, ctx.localGet(plan.counter, { kind: "f64" }));
  const accIn = new Map<string, number>();
  for (const r of plan.reductions) { const t = ctx.temp(f64); set(t, ctx.localGet(r.acc, { kind: "f64" })); accIn.set(r.acc, t); }

  // The guard.
  const get = (t: number, type: number = i32) => m.local.get(t, type);
  const all = (xs: number[]) => xs.reduce((a, x) => m.i32.and(a, x));
  const conds: number[] = [
    m.f64.ge(get(iD, f64), m.f64.const(0)),
    m.f64.le(get(iD, f64), m.f64.const(2 ** 31 - 1 - lanes)),
    m.f64.eq(m.f64.trunc(get(iD, f64)), get(iD, f64)),
    m.f64.le(m.f64.add(get(iD, f64), m.f64.const(lanes)), get(nD, f64)),
    m.f64.le(get(nD, f64), m.f64.const(2 ** 31 - 1)),
  ];
  for (const id of plan.arrays.keys()) conds.push(m.f64.le(get(nD, f64), m.f64.convert_u.i32(get(len.get(id)!))));
  for (const r of plan.reductions)
    if (r.op === "add") conds.push(m.f64.eq(m.f64.convert_s.i32(m.i32.trunc_s_sat.f64(get(accIn.get(r.acc)!, f64))), get(accIn.get(r.acc)!, f64)));
  for (const w of plan.written) for (const [id, elem] of plan.arrays) {
    if (id === w) continue;
    const sw = SIZE[plan.arrays.get(w)!]!, sr = SIZE[elem]!;
    const end = (a: string, size: number) => m.i32.add(get(base.get(a)!), m.i32.shl(get(len.get(a)!), m.i32.const(Math.log2(size))));
    const disjoint = m.i32.or(m.i32.le_u(end(w, sw), get(base.get(id)!)), m.i32.le_u(end(id, sr), get(base.get(w)!)));
    conds.push(sw === sr ? m.i32.or(m.i32.eq(get(base.get(w)!), get(base.get(id)!)), disjoint) : disjoint);
  }

  // The vector body.
  const at = (id: string) => m.i32.add(get(base.get(id)!), m.i32.shl(get(ii), m.i32.const(Math.log2(SIZE[plan.arrays.get(id)!]!))));
  const recv = (e: IrExpr) => ((e as IrExpr & { receiver: IrExpr & { localId: string } }).receiver.localId);
  const laneTemp = new Map<string, number>();
  for (const l of plan.locals) laneTemp.set(l.id, ctx.temp(v128));
  const f64Mask = (c: IrExpr & { kind: "bin" }) => {
    const a = f64v(c.left), b = f64v(c.right), x = m.f64x2;
    return c.op === "<" ? x.lt(a, b) : c.op === "<=" ? x.le(a, b) : c.op === ">" ? x.gt(a, b) : c.op === ">=" ? x.ge(a, b) : c.op === "===" ? x.eq(a, b) : x.ne(a, b);
  };
  const i32Mask = (c: IrExpr & { kind: "bin" }) => {
    const a = i32v(c.left), b = i32v(c.right), x = m.i32x4;
    const u = plan.signs.get(c) === "u";
    if (c.op === "===") return x.eq(a, b);
    if (c.op === "!==") return x.ne(a, b);
    return c.op === "<" ? (u ? x.lt_u(a, b) : x.lt_s(a, b)) : c.op === "<=" ? (u ? x.le_u(a, b) : x.le_s(a, b))
      : c.op === ">" ? (u ? x.gt_u(a, b) : x.gt_s(a, b)) : (u ? x.ge_u(a, b) : x.ge_s(a, b));
  };
  const f64v = (e: IrExpr): number => {
    if (isNum(e)) return m.f64x2.splat(m.f64.const(e.value));
    if (isRef(e) && laneTemp.has(e.localId)) return get(laneTemp.get(e.localId)!, v128);
    if (isRef(e)) return get(splats.get(e.localId)!, v128);
    if (e.kind === "ternary") return m.v128.bitselect(f64v(e.then), f64v(e.else_), f64Mask(e.cond as IrExpr & { kind: "bin" }));
    if (e.kind === "bytesIntrinsic") {
      const id = recv(e), elem = plan.arrays.get(id)!;
      if (elem === "f64") return m.v128.load(0, 8, at(id));
      const pair = m.v128.load64_zero(0, 4, at(id));
      return elem === "f32" ? m.f64x2.promote_low_f32x4(pair) : elem === "i32" ? m.f64x2.convert_low_i32x4_s(pair) : m.f64x2.convert_low_i32x4_u(pair);
    }
    if (e.kind === "bin") {
      const a = f64v(e.left), b = f64v(e.right);
      return e.op === "+" ? m.f64x2.add(a, b) : e.op === "-" ? m.f64x2.sub(a, b) : e.op === "*" ? m.f64x2.mul(a, b) : m.f64x2.div(a, b);
    }
    if (e.kind === "unary") return m.f64x2.neg(f64v(e.operand));
    const call = e as IrExpr & { kind: "libCall" };
    if (F64_UNARY[call.fn]) return F64_UNARY[call.fn]!(m, f64v(call.args[0]!));
    return call.args.map(f64v).reduce((a, x) => (call.fn === "math.min" ? m.f64x2.min(a, x) : m.f64x2.max(a, x)));
  };
  const i32v = (e: IrExpr): number => {
    if (isNum(e)) return m.i32x4.splat(m.i32.const(e.value | 0));
    if (isRef(e)) return get(laneTemp.get(e.localId)!, v128);
    if (e.kind === "ternary") return m.v128.bitselect(i32v(e.then), i32v(e.else_), i32Mask(e.cond as IrExpr & { kind: "bin" }));
    if (e.kind === "bytesIntrinsic") return m.v128.load(0, 4, at(recv(e)));
    if (e.kind === "bin") {
      if (e.op === "<<" || e.op === ">>" || e.op === ">>>") {
        const n = m.i32.const((e.right as IrExpr & { value: number }).value & 31), x = i32v(e.left);
        return e.op === "<<" ? m.i32x4.shl(x, n) : e.op === ">>" ? m.i32x4.shr_s(x, n) : m.i32x4.shr_u(x, n);
      }
      const a = i32v(e.left), b = i32v(e.right);
      return e.op === "+" ? m.i32x4.add(a, b) : e.op === "-" ? m.i32x4.sub(a, b) : e.op === "&" ? m.v128.and(a, b) : e.op === "|" ? m.v128.or(a, b) : m.v128.xor(a, b);
    }
    if (e.kind === "unary") return e.op === "-" ? m.i32x4.neg(i32v(e.operand)) : m.v128.not(i32v(e.operand));
    const call = e as IrExpr & { kind: "libCall" };
    return m.i32x4.mul(i32v(call.args[0]!), i32v(call.args[1]!));
  };
  const accV = new Map<string, number>();
  for (const r of plan.reductions) {
    const t = ctx.temp(v128);
    accV.set(r.acc, t);
    // add/xor/or start from zero lanes and fold the entry value at the end; and from all ones; min/max from the entry value.
    set(t, r.op === "and" ? m.i32x4.splat(m.i32.const(-1)) : r.op === "min" || r.op === "max" ? m.f64x2.splat(get(accIn.get(r.acc)!, f64)) : m.i32x4.splat(m.i32.const(0)));
  }
  const body: number[] = [];
  let si = 0, ri = 0, li = 0;
  for (const kind of plan.order) {
    if (kind === "local") {
      const l = plan.locals[li++]!;
      body.push(m.local.set(laneTemp.get(l.id)!, plan.mode === "f64" ? f64v(l.value) : i32v(l.value)));
    } else if (kind === "store") {
      const st = plan.stores[si++]!, elem = plan.arrays.get(st.arr)!;
      if (elem === "f64") body.push(m.v128.store(0, 8, at(st.arr), f64v(st.value)));
      else if (elem === "f32") body.push(m.v128.store64_lane(0, 4, 0, at(st.arr), m.f32x4.demote_f64x2_zero(f64v(st.value))));
      else body.push(m.v128.store(0, 4, at(st.arr), i32v(st.value)));
    } else {
      const r = plan.reductions[ri++]!, t = accV.get(r.acc)!, a = get(t, v128);
      const x = r.op === "min" || r.op === "max" ? f64v(r.value) : i32v(r.value);
      body.push(m.local.set(t, r.op === "add" ? m.i32x4.add(a, x) : r.op === "xor" ? m.v128.xor(a, x) : r.op === "or" ? m.v128.or(a, x) : r.op === "and" ? m.v128.and(a, x)
        : r.op === "min" ? m.f64x2.min(a, x) : m.f64x2.max(a, x)));
    }
  }
  // The counter's temporary is unique in its function, and so are the labels named after it.
  const brk = `$simd.loop.done.${ii}`, top = `$simd.loop.${ii}`;
  const vector: number[] = [
    m.local.set(ii, m.i32.trunc_s.f64(get(iD, f64))),
    m.block(brk, [m.loop(top, m.block(null, [
      m.br(brk, m.i32.eqz(m.f64.lt(m.f64.convert_s.i32(m.i32.add(get(ii), m.i32.const(lanes - 1))), get(nD, f64)))),
      ...body,
      m.local.set(ii, m.i32.add(get(ii), m.i32.const(lanes))),
      m.br(top),
    ], binaryen.none))]),
    ctx.localSet(plan.counter, m.f64.convert_s.i32(get(ii))),
  ];

  for (const r of plan.reductions) {
    const a = get(accV.get(r.acc)!, v128), entry = get(accIn.get(r.acc)!, f64);
    let v: number;
    if (r.op === "min" || r.op === "max") {
      const pick = r.op === "min" ? (x: number, y: number) => m.f64.min(x, y) : (x: number, y: number) => m.f64.max(x, y);
      v = pick(m.f64x2.extract_lane(a, 0), m.f64x2.extract_lane(a, 1));
    } else {
      const lane = (k: number) => m.i32x4.extract_lane(a, k);
      const fold = r.op === "add" ? (x: number, y: number) => m.i32.add(x, y) : r.op === "xor" ? (x: number, y: number) => m.i32.xor(x, y)
        : r.op === "or" ? (x: number, y: number) => m.i32.or(x, y) : (x: number, y: number) => m.i32.and(x, y);
      // ToInt32 of the entry value (an int32 for a sum, by the guard): what the first scalar iteration applies.
      const entry32 = m.i32.trunc_s_sat.f64(entry);
      const toInt32 = r.op === "add" ? entry32 : ctx.toInt32(entry);
      v = m.f64.convert_s.i32([1, 2, 3].reduce((x, k) => fold(x, lane(k)), fold(toInt32, lane(0))));
    }
    vector.push(ctx.localSet(r.acc, v));
  }
  out.push(m.if(all(conds), m.block(null, vector, binaryen.none)));
  return m.block(null, out, binaryen.none);
}
