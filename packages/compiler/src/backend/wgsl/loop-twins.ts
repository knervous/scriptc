// Typed CPU twins of accepted loops (experimentalTypedLoopTwins, browser native dyn): loop versioning for untyped loops
// over typed arrays. Kernel discovery (discover.ts) proves what a loop reads and writes; this pass uses the same proof to
// give the loop a second, typed body, chosen once at loop entry:
//
//   ok = <each untyped array is a compiled typed array of its kind> && <each untyped number and the bound is a number>
//   if (ok) { <the arrays as typed locals, the numbers as f64 locals>; ok = <every index the loop reaches is in range>;
//             if (ok) <the twin> }
//   if (!ok) <the loop as written>
//
// In the twin an element read is a typed read (`bytesIntrinsic get`), an element write a typed store (`bytesSet`, the
// element kind's own conversion, as typed code stores), and the untyped arithmetic and comparisons between numbers are
// f64 operations. The twin performs the loop's reads and writes in the loop's order, so arrays that share memory read
// what the loop would. A loop the twin cannot express exactly (a reduction, DataView words, an index the guards cannot
// bound, a call it does not see through, a write to an array or number binding) keeps its one body.
import type { IrExpr, IrFunction, IrLocal, IrModule, IrStmt, IrType, SrcLoc } from "../../ir/ir.js";
import { analyzeLoop, discoverKernelLoops, localDefinitions, ModuleFacts, type DiscoveredLoop, type DiscoveryOptions, type LoopPlan } from "./discover.js";

class NoTwin extends Error {}
const noTwin = (why: string): never => { throw new NoTwin(why); };

/** The element kinds a twin reads and writes as numbers. */
const ELEMS = new Set(["f32", "f64", "i32", "u32", "i16", "u16", "i8", "u8", "u8c"]);
const F64: IrType = { kind: "f64" }, BOOL: IrType = { kind: "bool" }, STRING: IrType = { kind: "string" };
const ARITH = new Set(["+", "-", "*", "/", "%"]);
const COMPARE = new Set(["<", "<=", ">", ">=", "===", "!==", "==", "!="]);

export interface TwinNote { site: number; twinned: boolean; reason?: string }

const isStmt = (x: unknown): x is IrStmt => !!x && typeof x === "object" && typeof (x as { kind?: unknown }).kind === "string" && "loc" in (x as object) && !("type" in (x as object));
const typeAt = (n: unknown, id: string): IrType | null => {
  if (!n || typeof n !== "object") return null;
  if (Array.isArray(n)) { for (const x of n) { const t = typeAt(x, id); if (t) return t; } return null; }
  const o = n as { kind?: string; localId?: string; type?: IrType };
  if (o.kind === "varRef" && o.localId === id && o.type) return o.type;
  for (const v of Object.values(n)) if (v && typeof v === "object") { const t = typeAt(v, id); if (t) return t; }
  return null;
};

export function twinLoops(mod: IrModule, opts: DiscoveryOptions = {}): { module: IrModule; notes: TwinNote[] } {
  const copy = structuredClone(mod) as IrModule;
  const module = new ModuleFacts(copy);
  const entries = new Map<IrStmt, DiscoveredLoop>();
  discoverKernelLoops(copy, { ...opts, onLoop: (loop, entry) => entries.set(loop, entry) });
  const notes: TwinNote[] = [];
  let count = 0;
  for (const fn of copy.functions) {
    const locals = localDefinitions(fn.body);
    const visit = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        if (n.length && n.every(isStmt)) {
          for (let j = 0; j < n.length; j++) {
            const st = n[j] as IrStmt, entry = entries.get(st);
            // The outermost accepted loop of its nest; a twinned loop is not visited again.
            if (entry?.verdict === "accept") {
              try { n[j] = twin(fn, st, ++count, analyzeLoop(st, module, locals, fn)); notes.push({ site: entry.site, twinned: true }); continue; } catch (e) {
                if (!(e instanceof NoTwin)) throw e;
                notes.push({ site: entry.site, twinned: false, reason: e.message });
              }
            }
            visit(st);
          }
          return;
        }
        for (const x of n) visit(x);
        return;
      }
      for (const [k, v] of Object.entries(n)) if (k !== "loc" && k !== "type" && v && typeof v === "object") visit(v);
    };
    visit(fn.body);
  }
  return { module: copy, notes };
}

/** The versioned site for one accepted loop `s`: its guards, the twin, and the loop as written. */
function twin(fn: IrFunction, s: IrStmt, k: number, analysis: { plan: LoopPlan | null; inlined: IrStmt }): IrStmt {
  const { plan, inlined } = analysis;
  if (!plan) noTwin("the analysis did not reproduce");
  if (s.kind !== "for" || inlined.kind !== "for") noTwin("not a counted for loop");
  if (plan!.folds.length) noTwin("a reduction");
  const loc = s.loc, P = `%twin${k}.`;
  const added: IrLocal[] = [];
  const local = (id: string, name: string, type: IrType, mutable: boolean): string => { added.push({ id, name, type, mutable }); return id; };
  const ref = (id: string, type: IrType): IrExpr => ({ kind: "varRef", localId: id, type, loc } as IrExpr);
  const lit = (v: number): IrExpr => ({ kind: "numLit", value: v, type: F64, loc } as IrExpr);
  const bin = (op: string, left: IrExpr, right: IrExpr, type: IrType): IrExpr => ({ kind: "bin", op, left, right, type, loc } as IrExpr);
  const and = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "logical", op: "&&", left, right, type: BOOL, loc } as IrExpr);
  const math = (f: string, ...args: IrExpr[]): IrExpr => ({ kind: "libCall", fn: `math.${f}`, args, type: F64, loc } as IrExpr);

  // The arrays: an untyped one becomes a typed local after its kind is tested; a typed one is itself.
  const arrays = new Map<string, { id: string; elem: string; untyped: boolean }>();
  let typeGuard: IrExpr = { kind: "boolLit", value: true, type: BOOL, loc } as IrExpr;
  const decls: IrStmt[] = [];
  for (const [key, a] of plan!.arrays) {
    if (a.word) noTwin("DataView words");
    if (!ELEMS.has(a.elem)) noTwin(`${a.elem} elements`);
    if (a.expr) noTwin("an array read from a field inside the loop");
    const type = typeAt(s, key) ?? noTwin(`'${a.name}' has no type`);
    if (type.kind === "bytes") { arrays.set(key, { id: key, elem: a.elem, untyped: false }); continue; }
    if (type.kind !== "dyn") noTwin(`'${a.name}' is a ${type.kind}`);
    const typed: IrType = { kind: "bytes", elem: a.elem } as IrType;
    const id = local(`${P}a.${a.name}`, a.name, typed, false);
    arrays.set(key, { id, elem: a.elem, untyped: true });
    typeGuard = and(typeGuard, { kind: "libCall", fn: "dyn.rawTypedIs", args: [ref(key, type), { kind: "strLit", value: a.elem, type: STRING, loc } as IrExpr], type: BOOL, loc } as IrExpr);
    // (After the test, the checked conversion is the array itself: a page view, which it would copy, failed the test.)
    decls.push({ kind: "varDecl", localId: id, init: { kind: "dynCheck", value: ref(key, type), type: typed, loc } as IrExpr, loc } as IrStmt);
  }
  if (![...arrays.values()].some((a) => a.untyped)) noTwin("its arrays are typed already");
  // The numbers: each untyped local the loop reads as a number (its scalars and its bound) is tested, then an f64.
  const numbers = new Map<string, string>();
  const number = (key: string, name: string): void => {
    if (numbers.has(key) || arrays.has(key)) return;
    const type = typeAt(s, key);
    if (!type || type.kind === "f64") return;
    if (type.kind !== "dyn") noTwin(`'${name}' is a ${type.kind}`);
    const id = local(`${P}n.${name}`, name, F64, false);
    numbers.set(key, id);
    typeGuard = and(typeGuard, { kind: "dynTest", test: "number", value: ref(key, type), type: BOOL, loc } as IrExpr);
    decls.push({ kind: "varDecl", localId: id, init: { kind: "dynCheck", value: ref(key, type), type: F64, loc } as IrExpr, loc } as IrStmt);
  };
  for (const [key, sc] of plan!.scalars) {
    if (sc.lengthOf !== undefined) continue;
    if (sc.expr) noTwin(`'${sc.name}' is read from a field inside the loop`);
    number(key, sc.name);
  }
  const bound = plan!.bound as IrExpr & { localId?: string };
  if (bound.kind === "varRef" && bound.localId) number(bound.localId, bound.localId.replace(/\.\d+$/, ""));

  const body = new TwinBody(P, arrays, numbers, loc);
  body.scan(inlined);
  // (A copy: the twin shares no node with the loop as written.)
  const loop = structuredClone(body.loop(inlined));

  // The range guard: for the trip count n (none: nothing to check), every index the loop reaches is in its array.
  const start = plan!.start as IrExpr & { value?: number };
  if (start.kind !== "numLit" || !Number.isInteger(start.value) || !Number.isInteger(plan!.step) || plan!.step === 0) noTwin("an induction that is not an integer from an integer start");
  const boundF64 = body.value(plan!.bound);
  if (boundF64.t !== "f64") noTwin("a bound that is not a number");
  const nId = local(`${P}trips`, "trips", F64, false), lastId = local(`${P}last`, "last", F64, false);
  const step = plan!.step, first = start.value!;
  // n = ceil((bound - start + inclusive) / step) for an increasing loop; (start - bound + inclusive) / -step otherwise.
  const span = step > 0 ? bin("-", boundF64.e, lit(first), F64) : bin("-", lit(first), boundF64.e, F64);
  decls.push(
    { kind: "varDecl", localId: nId, init: math("ceil", bin("/", plan!.inclusive ? bin("+", span, lit(1), F64) : span, lit(Math.abs(step)), F64)), loc } as IrStmt,
    { kind: "varDecl", localId: lastId, init: bin("+", lit(first), bin("*", bin("-", ref(nId, F64), lit(1), F64), lit(step), F64), F64), loc } as IrStmt,
  );
  let inRange: IrExpr = { kind: "boolLit", value: true, type: BOOL, loc } as IrExpr;
  for (const access of [...plan!.reads, ...plan!.writes]) {
    // (An access names its array as the plan names it: by its key or by its name.)
    const a = arrays.get(access.array) ?? [...plan!.arrays].map(([key, pa]) => (pa.name === access.array ? arrays.get(key) : undefined)).find((x) => x) ??
      noTwin(`an access to '${access.array}' the plan does not bind`);
    const x = access.index;
    if (x.symbolic || x.symScale) noTwin(`an index into '${access.array}' the guards cannot bound`);
    const atFirst = lit(x.scale * first), atLast = bin("*", lit(x.scale), ref(lastId, F64), F64);
    const lo = bin("+", math("min", atFirst, atLast), lit(x.min), F64), hi = bin("+", math("max", atFirst, atLast), lit(x.max), F64);
    const length: IrExpr = { kind: "bytesIntrinsic", method: "length", receiver: ref(a.id, { kind: "bytes", elem: a.elem } as IrType), args: [], type: F64, loc } as IrExpr;
    inRange = and(inRange, and(bin(">=", lo, lit(0), BOOL), bin("<", hi, length, BOOL)));
  }
  const rangeGuard: IrExpr = { kind: "logical", op: "||", left: bin("<=", ref(nId, F64), lit(0), BOOL), right: inRange, type: BOOL, loc } as IrExpr;

  const ok = local(`${P}ok`, "ok", BOOL, true);
  fn.locals.push(...added, ...body.locals);
  return { kind: "block", loc, body: [
    { kind: "varDecl", localId: ok, init: typeGuard, loc },
    { kind: "if", cond: ref(ok, BOOL), loc, else_: null, then: [
      ...decls,
      { kind: "assign", localId: ok, value: rangeGuard, loc },
      { kind: "if", cond: ref(ok, BOOL), then: [loop], else_: null, loc },
    ] },
    { kind: "if", cond: { kind: "unary", op: "!", operand: ref(ok, BOOL), type: BOOL, loc } as IrExpr, then: [s], else_: null, loc },
  ] } as IrStmt;
}

type Typed = { e: IrExpr; t: "f64" | "bool" };

/** The twin's body: the inlined loop with its untyped operations on the bound arrays and numbers made typed. */
class TwinBody {
  readonly locals: IrLocal[] = [];
  /** The loop's own locals (and the induction), renamed so the twin and the original never share a declaration. */
  private readonly renamed = new Map<string, { id: string; t: "f64" | "bool" }>();
  /** Every local the loop declares anywhere (its own, its inner loops', its bound element-write parts). */
  private readonly inner = new Set<string>();
  constructor(private readonly P: string,
    private readonly arrays: ReadonlyMap<string, { id: string; elem: string }>, private readonly numbers: ReadonlyMap<string, string>,
    private readonly loc: SrcLoc) {}

  private declare(id: string, t: "f64" | "bool"): string {
    const fresh = `${this.P}l.${id}`;
    this.renamed.set(id, { id: fresh, t });
    this.locals.push({ id: fresh, name: id.replace(/\.\d+$/, ""), type: t === "f64" ? F64 : BOOL, mutable: true });
    return fresh;
  }

  /** Notes the locals a loop declares (called once, on the outermost loop). */
  scan(n: unknown): void {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) this.scan(x); return; }
    const o = n as { kind?: string; localId?: string };
    if (o.kind === "varDecl" && o.localId) this.inner.add(o.localId);
    for (const v of Object.values(n)) if (v && typeof v === "object") this.scan(v);
  }

  loop(s: IrStmt): IrStmt {
    const f = s as IrStmt & { kind: "for"; init: IrStmt | null; cond: IrExpr | null; update: IrStmt | IrExpr | null; body: IrStmt[] };
    const init = f.init ? this.stmt(f.init) : null;
    const cond = f.cond ? this.value(f.cond) : null;
    if (cond && cond.t !== "bool") noTwin("a loop condition that is not a comparison");
    const update = f.update ? (isStmt(f.update) ? this.stmt(f.update) : this.value(f.update as IrExpr).e) : null;
    return { ...f, init, cond: cond?.e ?? null, update, body: this.list(f.body) } as IrStmt;
  }

  list(list: IrStmt[]): IrStmt[] { return list.map((st) => this.stmt(st)); }

  stmt(st: IrStmt): IrStmt {
    const loc = st.loc;
    switch (st.kind) {
      case "varDecl": {
        const d = st as IrStmt & { localId: string; init: IrExpr | null };
        if (!d.init) noTwin("a local declared without a value");
        const v = this.value(d.init!);
        return { kind: "varDecl", localId: this.declare(d.localId, v.t), init: v.e, loc } as IrStmt;
      }
      case "assign": {
        const a = st as IrStmt & { localId: string; value: IrExpr };
        const r = this.renamed.get(a.localId) ?? noTwin(`a write to '${a.localId}', which the loop does not declare`);
        const v = this.value(a.value);
        if (v.t !== r.t) noTwin(`'${a.localId}' takes a ${v.t} where it held a ${r.t}`);
        return { kind: "assign", localId: r.id, value: v.e, loc } as IrStmt;
      }
      case "exprStmt": return this.store((st as IrStmt & { expr: IrExpr }).expr, loc);
      case "bytesSet": {
        const b = st as IrStmt & { arr: IrExpr; index: IrExpr; value: IrExpr };
        return { kind: "bytesSet", arr: b.arr, index: this.number(b.index), value: this.number(b.value), loc } as IrStmt;
      }
      case "for": return this.loop(st);
      case "if": {
        const i = st as IrStmt & { cond: IrExpr; then: IrStmt[]; else_: IrStmt[] | null };
        const c = this.value(i.cond);
        if (c.t !== "bool") noTwin("a condition that is not a comparison");
        return { kind: "if", cond: c.e, then: this.list(i.then), else_: i.else_ ? this.list(i.else_) : null, loc } as IrStmt;
      }
      case "block": return { kind: "block", body: this.list((st as IrStmt & { body: IrStmt[] }).body), loc } as IrStmt;
      case "continue": return st;
      default: return noTwin(`a ${st.kind} statement`);
    }
  }

  /** An element write (`a[k] = v`, as the frontend lowers it: the receiver, key and value bound, then the store). */
  private store(e: IrExpr, loc: SrcLoc): IrStmt {
    const set = (recv: IrExpr, key: IrExpr, value: IrExpr): IrStmt => ({ kind: "bytesSet", arr: this.array(recv), index: this.number(key), value: this.number(value), loc } as IrStmt);
    const call = e as IrExpr & { callee?: string; args?: IrExpr[] };
    if (e.kind === "call" && call.callee === "%dyn.class.index.set" && call.args?.length === 3) return set(call.args[0]!, call.args[1]!, call.args[2]!);
    if (e.kind === "seqExpr") {
      const q = e as IrExpr & { stmts: IrStmt[]; result: IrExpr };
      const bound = new Map<string, IrExpr>();
      let tail: IrExpr | null = null;
      for (const st of q.stmts) {
        if (st.kind === "varDecl") { const d = st as IrStmt & { localId: string; init: IrExpr | null }; if (!d.init) noTwin("an empty binding"); bound.set(d.localId, d.init!); continue; }
        if (st.kind === "exprStmt" && tail === null) { tail = (st as IrStmt & { expr: IrExpr }).expr; continue; }
        noTwin("an element write the twin does not recognize");
      }
      const c = tail as (IrExpr & { callee?: string; args?: IrExpr[] }) | null;
      // A bound part, also under the conversions the frontend wraps it in (`dynFrom(%setValue)` for a typed value).
      const arg = (x: IrExpr): IrExpr => {
        if (x.kind === "varRef" && bound.has((x as IrExpr & { localId: string }).localId)) return bound.get((x as IrExpr & { localId: string }).localId)!;
        if (x.kind === "dynFrom" || x.kind === "dynCheck") return { ...x, value: arg((x as IrExpr & { value: IrExpr }).value) } as IrExpr;
        return x;
      };
      if (c?.kind === "call" && c.callee === "%dyn.class.index.set" && c.args?.length === 3 && bound.size === 3) return set(arg(c.args[0]!), arg(c.args[1]!), arg(c.args[2]!));
    }
    return noTwin(`an expression statement of kind ${e.kind}`);
  }

  /** A bound array's typed local. */
  private array(e: IrExpr): IrExpr {
    const id = e.kind === "varRef" ? (e as IrExpr & { localId: string }).localId : null;
    const a = id !== null ? this.arrays.get(id) : undefined;
    if (!a) return noTwin("an element access on an array the guards do not bind");
    return { kind: "varRef", localId: a.id, type: { kind: "bytes", elem: a.elem } as IrType, loc: this.loc } as IrExpr;
  }

  private number(e: IrExpr): IrExpr {
    const v = this.value(e);
    if (v.t !== "f64") noTwin("a value that is not a number");
    return v.e;
  }

  value(e: IrExpr): Typed {
    const loc = e.loc ?? this.loc;
    const f64 = (x: IrExpr): Typed => ({ e: x, t: "f64" }), bool = (x: IrExpr): Typed => ({ e: x, t: "bool" });
    switch (e.kind) {
      case "numLit": return f64(e);
      case "boolLit": return bool(e);
      case "varRef": {
        const id = (e as IrExpr & { localId: string }).localId;
        const r = this.renamed.get(id);
        if (r) return { e: { kind: "varRef", localId: r.id, type: r.t === "f64" ? F64 : BOOL, loc } as IrExpr, t: r.t };
        const n = this.numbers.get(id);
        if (n) return f64({ kind: "varRef", localId: n, type: F64, loc } as IrExpr);
        // A local of the loop the twin has not renamed (a part it did not bind) is not an outer number.
        if (this.inner.has(id)) return noTwin(`'${id}' is read outside its binding`);
        if (e.type.kind === "f64") return f64(e);
        if (e.type.kind === "bool") return bool(e);
        return noTwin(`'${id}' is not a number the twin binds`);
      }
      case "dynFrom": case "dynCheck": return this.value((e as IrExpr & { value: IrExpr }).value);
      case "bin": {
        const b = e as IrExpr & { op: string; left: IrExpr; right: IrExpr };
        const l = this.value(b.left), r = this.value(b.right);
        if (ARITH.has(b.op) && l.t === "f64" && r.t === "f64") return f64({ kind: "bin", op: b.op, left: l.e, right: r.e, type: F64, loc } as IrExpr);
        if (COMPARE.has(b.op) && l.t === r.t) return bool({ kind: "bin", op: b.op, left: l.e, right: r.e, type: BOOL, loc } as IrExpr);
        return noTwin(`the operator ${b.op} on a ${l.t} and a ${r.t}`);
      }
      case "unary": {
        const u = e as IrExpr & { op: string; operand: IrExpr };
        const x = this.value(u.operand);
        if (u.op === "-" && x.t === "f64") return f64({ kind: "unary", op: "-", operand: x.e, type: F64, loc } as IrExpr);
        if (u.op === "!" && x.t === "bool") return bool({ kind: "unary", op: "!", operand: x.e, type: BOOL, loc } as IrExpr);
        return noTwin(`the unary ${u.op}`);
      }
      case "logical": {
        const g = e as IrExpr & { op: string; left: IrExpr; right: IrExpr };
        const l = this.value(g.left), r = this.value(g.right);
        if (l.t !== "bool" || r.t !== "bool") return noTwin("&& or || of numbers");
        return bool({ kind: "logical", op: g.op, left: l.e, right: r.e, type: BOOL, loc } as IrExpr);
      }
      case "ternary": {
        const t = e as IrExpr & { cond: IrExpr; then: IrExpr; else_: IrExpr };
        const c = this.value(t.cond), a = this.value(t.then), b = this.value(t.else_);
        if (c.t !== "bool" || a.t !== b.t) return noTwin("a conditional whose arms differ");
        return { e: { kind: "ternary", cond: c.e, then: a.e, else_: b.e, type: a.t === "f64" ? F64 : BOOL, loc } as IrExpr, t: a.t };
      }
      case "toBool": {
        const x = this.value((e as IrExpr & { operand: IrExpr }).operand);
        return x.t === "bool" ? x : noTwin("a number used as a condition");
      }
      case "call": {
        const c = e as IrExpr & { callee: string; args: IrExpr[] };
        if (c.callee === "%dyn.class.index.get" && c.args.length === 2) return f64({ kind: "bytesIntrinsic", method: "get", receiver: this.array(c.args[0]!), args: [this.number(c.args[1]!)], type: F64, loc } as IrExpr);
        return noTwin(`a call of ${c.callee}`);
      }
      case "bytesIntrinsic": {
        const b = e as IrExpr & { method: string; receiver: IrExpr; args: IrExpr[] };
        if (b.method === "get" && b.args.length === 1) return f64({ ...b, args: [this.number(b.args[0]!)] } as IrExpr);
        if (b.method === "length") return f64(e);
        return noTwin(`the typed-array member ${b.method}`);
      }
      case "dynKeyGet": {
        const g = e as IrExpr & { value: IrExpr; key: IrExpr };
        if (g.key.kind === "strLit" && (g.key as IrExpr & { value: string }).value === "length")
          return f64({ kind: "bytesIntrinsic", method: "length", receiver: this.array(g.value), args: [], type: F64, loc } as IrExpr);
        return noTwin("a property read");
      }
      case "libCall": {
        const c = e as IrExpr & { fn: string; args: IrExpr[] };
        const op = c.args[2]?.kind === "strLit" ? (c.args[2] as IrExpr & { value: string }).value : "";
        if (c.fn === "dyn.arithmetic" && ARITH.has(op)) return f64({ kind: "bin", op, left: this.number(c.args[0]!), right: this.number(c.args[1]!), type: F64, loc } as IrExpr);
        if (c.fn === "dyn.add") return f64({ kind: "bin", op: "+", left: this.number(c.args[0]!), right: this.number(c.args[1]!), type: F64, loc } as IrExpr);
        if (c.fn === "dyn.compare" && COMPARE.has(op)) return bool({ kind: "bin", op, left: this.number(c.args[0]!), right: this.number(c.args[1]!), type: BOOL, loc } as IrExpr);
        if (c.fn.startsWith("math.") && e.type.kind === "f64") return f64({ ...c, args: c.args.map((a) => this.number(a)) } as IrExpr);
        return noTwin(`the builtin ${c.fn}`);
      }
      case "seqExpr": {
        const q = e as IrExpr & { stmts: IrStmt[]; result: IrExpr };
        const stmts = this.list(q.stmts);
        const r = this.value(q.result);
        return { e: { kind: "seqExpr", stmts, result: r.e, type: r.t === "f64" ? F64 : BOOL, loc } as IrExpr, t: r.t };
      }
      default: return noTwin(`a value of kind ${e.kind}`);
    }
  }
}
