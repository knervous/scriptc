/* Number runs: straight-line arithmetic over untyped numbers, versioned as a whole (native dyn).
 *
 *   const a11 = ae[ 0 ], a12 = ae[ 4 ], ...;               // elements of untyped arrays at constant indices
 *   te[ 0 ] = a11 * b11 + a12 * b21 + a13 * b31 + ...;     // arithmetic into elements,
 *   this.x = ( e[ 0 ] * x + e[ 4 ] * y + e[ 12 ] ) * w;    // and into the fields of a compiled instance
 *
 * Each access alone has to ask whether its receiver is an array of unboxed numbers and whether the index is in range, and
 * each operator whether its operands are numbers. Nothing in such a run can change the answers: once every operand is a
 * number, its operators run no code of the program, a store into an array of unboxed numbers neither boxes nor moves it,
 * and a field store is a slot of the instance. So the emitter asks once, before the run, for every array and every value
 * the run takes from outside, and then computes in f64; where the answer is no, the run's ordinary code runs instead.
 *
 * An undefined element of such an array is the reserved undefined NaN. Arithmetic takes undefined as NaN, so an operand
 * needs no test of its own; the bits may come out of the arithmetic, though, so a result with such an operand in it is made
 * an ordinary NaN where it leaves the run's own locals (`dirty`). An element that is only copied stays undefined.
 *
 * This file finds a run and says what it holds; emitter.ts (numberRun) emits it. */
import type { IrExpr, IrStmt, IrType } from "../../ir/ir.js";

export type NumTree =
  | { k: "lit"; v: number }
  /** A value from outside the run, by its key in NumRun.outer. */
  | { k: "outer"; key: string }
  /** A local the run defined before, and what it was given last before this read (the run may give it another value later). */
  | { k: "local"; id: string; def: NumTree }
  | { k: "elem"; arr: string; i: number }
  | { k: "op"; op: "+" | "-" | "*" | "/"; a: NumTree; b: NumTree }
  | { k: "neg"; a: NumTree };

export type NumRunStmt =
  | { k: "def"; id: string; value: NumTree }
  | { k: "set"; arr: string; i: number; value: NumTree }
  /** A field store (`stmt`, a block whose statement `at` is the fieldSet), its value computed by the run. */
  | { k: "field"; stmt: Extract<IrStmt, { kind: "block" }>; at: number; value: NumTree };

/** A value from outside: an untyped local, which the guard tests for a number, or an f64 read as it is (a plain number
 * local, or a `number | undefined` one narrowed to its f64), which may be the undefined NaN. */
export type NumOuter = { ref: IrExpr; dyn: boolean };

export interface NumRun {
  length: number;
  stmts: NumRunStmt[];
  arrays: Map<string, { ref: IrExpr; max: number; written: boolean }>;
  outer: Map<string, NumOuter>;
  /** What each local the run defines holds at its end. */
  defs: Map<string, NumTree>;
}

export interface NumRunHooks {
  /** Whether local `id` is an untyped local held in a wasm local of its own (not captured, boxed or kept another way). */
  dynLocal(id: string): boolean;
  /** Whether local `id` is a number held as a plain f64 local. */
  f64Local(id: string): boolean;
  /** The tag of the number arm of a union that is exactly `number | undefined`, or null. */
  optionalNumber(t: IrType): number | null;
}

const ARITH = new Set(["+", "-", "*", "/"]);
/** The largest constant index a run takes (an element past it is as likely a sparse write). */
const MAX_INDEX = 4096;
/** The tests a run has to save (accesses and operand reads beyond the ones its guard makes) to be versioned. */
const MIN_SAVED = 4;

const isGet = (e: IrExpr): e is IrExpr & { kind: "call" } =>
  e.kind === "call" && (e.callee === "%dyn.class.index.get" || e.callee === "%dyn.class.index.getOptional") && e.args.length === 2;
const constIndex = (e: IrExpr | undefined): number | null =>
  e?.kind === "numLit" && Number.isInteger(e.value) && e.value >= 0 && !Object.is(e.value, -0) && e.value <= MAX_INDEX ? e.value : null;

/** Whether a value of the run may be the undefined NaN itself (an element read, or a copy of one). */
export function mayBeUndefined(t: NumTree, run: Pick<NumRun, "outer">): boolean {
  if (t.k === "elem") return true;
  if (t.k === "outer") return !run.outer.get(t.key)!.dyn;
  if (t.k === "local") return mayBeUndefined(t.def, run);
  return false;
}

/** `dirty` of what a local was given, kept: a chain of definitions that each read the last one twice is walked once. */
const dirtyDefs = new WeakMap<NumTree, boolean>();

/** Whether arithmetic of the run may answer the undefined NaN's bits: an operand may be undefined, directly or not. */
export function dirty(t: NumTree, run: Pick<NumRun, "outer">): boolean {
  if (t.k === "op") return mayBeUndefined(t.a, run) || mayBeUndefined(t.b, run) || dirty(t.a, run) || dirty(t.b, run);
  if (t.k === "neg") return mayBeUndefined(t.a, run) || dirty(t.a, run);
  if (t.k === "local") {
    let known = dirtyDefs.get(t.def);
    if (known === undefined) dirtyDefs.set(t.def, known = dirty(t.def, run));
    return known;
  }
  return false;
}

/** The longest run that starts at list[start], or null when there is none worth a guard. */
export function planNumberRun(list: readonly IrStmt[], start: number, hooks: NumRunHooks): NumRun | null {
  const run: NumRun = { length: 0, stmts: [], arrays: new Map(), outer: new Map(), defs: new Map() };
  let accesses = 0, operands = 0;

  /* A statement is taken whole or not at all: what it asks for is staged, then committed. */
  type Staged = { arrays: Map<string, { ref: IrExpr; max: number; written: boolean }>; outer: Map<string, NumOuter>; accesses: number; operands: number };
  const element = (arr: IrExpr, index: IrExpr | undefined, written: boolean, to: Staged, names?: ReadonlyMap<string, IrExpr>): { arr: string; i: number } | null => {
    const at = arr.kind === "varRef" ? names?.get(arr.localId) ?? arr : arr;
    const key = index?.kind === "varRef" ? names?.get(index.localId) ?? index : index;
    const i = constIndex(key);
    if (at.kind !== "varRef" || at.type.kind !== "dyn" || !hooks.dynLocal(at.localId) || run.defs.has(at.localId) || i === null) return null;
    const had = to.arrays.get(at.localId) ?? run.arrays.get(at.localId);
    to.arrays.set(at.localId, { ref: at, max: Math.max(had?.max ?? 0, i), written: written || (had?.written ?? false) });
    to.accesses++;
    return { arr: at.localId, i };
  };
  const outside = (key: string, value: NumOuter, to: Staged): NumTree => {
    if (!run.outer.has(key)) to.outer.set(key, value);
    if (value.dyn) to.operands++;
    return { k: "outer", key };
  };
  /** `e` as a value of the run. `names`: hidden locals of the statement that stand for another expression, or a tree. */
  const tree = (e: IrExpr, to: Staged, names?: ReadonlyMap<string, IrExpr>, trees?: ReadonlyMap<string, NumTree>): NumTree | null => {
    switch (e.kind) {
      case "numLit": return e.type.kind === "f64" ? { k: "lit", v: e.value } : null;
      case "varRef": {
        const named = trees?.get(e.localId);
        if (named) return named;
        const other = names?.get(e.localId);
        if (other) return tree(other, to, names, trees);
        const def = run.defs.get(e.localId);
        if (def) return { k: "local", id: e.localId, def };
        if (e.type.kind === "dyn") return hooks.dynLocal(e.localId) ? outside(e.localId, { ref: e, dyn: true }, to) : null;
        return e.type.kind === "f64" && hooks.f64Local(e.localId) ? outside(e.localId, { ref: e, dyn: false }, to) : null;
      }
      // An untyped view of a number, or of a `number | undefined` local.
      case "dynFrom": {
        const v = e.value;
        if (v.type.kind === "f64") return tree(v, to, names, trees);
        // (Such a local held as its f64, undefined being the undefined NaN: optional-number.ts.)
        if (v.kind === "unionWrap" && v.value.kind === "varRef" && v.value.type.kind === "f64" && hooks.optionalNumber(v.type) === v.tag) return tree(v.value, to, names, trees);
        const tag = v.kind === "varRef" ? hooks.optionalNumber(v.type) : null;
        return tag === null || v.kind !== "varRef" || v.type.kind !== "union" ? null
          : outside(`${v.localId}?`, { ref: { kind: "unionNarrow", unionId: v.type.unionId, tag, value: v, type: { kind: "f64" }, loc: v.loc } as IrExpr, dyn: false }, to);
      }
      // `number`: undefined is refused there, so a value that may be undefined is not the run's. `number | undefined`: any.
      case "dynCheck": {
        const optional = hooks.optionalNumber(e.type) !== null;
        if (!optional && e.type.kind !== "f64") return null;
        const v = tree(e.value, to, names, trees);
        return v && !optional && mayBeUndefined(v, { outer: new Map([...run.outer, ...to.outer]) }) ? null : v;
      }
      case "unionNarrow": return e.type.kind === "f64" && hooks.optionalNumber(e.value.type) === e.tag && e.value.kind === "dynCheck" ? tree(e.value, to, names, trees) : null;
      // `x === undefined ? NaN : x`, as an arithmetic operand (only taken there: see `operand`).
      case "bin": {
        if (e.type.kind !== "f64" || !ARITH.has(e.op)) return null;
        const a = operand(e.left, to, names, trees), b = a && operand(e.right, to, names, trees);
        return a && b ? { k: "op", op: e.op as "+", a, b } : null;
      }
      case "unary": {
        const a = e.op === "-" && e.type.kind === "f64" ? operand(e.operand, to, names, trees) : null;
        return a && { k: "neg", a };
      }
      case "libCall": {
        const op = e.fn === "dyn.add" && e.args.length === 2 ? "+" : e.fn === "dyn.arithmetic" && e.args.length === 3 && e.args[2]!.kind === "strLit" && ARITH.has(e.args[2]!.value) ? e.args[2]!.value : null;
        if (op === null) return null;
        const a = operand(e.args[0]!, to, names, trees), b = a && operand(e.args[1]!, to, names, trees);
        return a && b ? { k: "op", op: op as "+", a, b } : null;
      }
      case "call": {
        const at = isGet(e) ? element(e.args[0]!, e.args[1], false, to, names) : null;
        return at && { k: "elem", ...at };
      }
      default: return null;
    }
  };
  const isNaNConst = (e: IrExpr): boolean => e.kind === "numLit" ? Number.isNaN(e.value)
    : e.kind === "bin" && e.op === "/" && e.left.kind === "numLit" && e.left.value === 0 && e.right.kind === "numLit" && e.right.value === 0;
  /** An operand of arithmetic, where undefined counts as NaN: also `x === undefined ? NaN : x`. */
  const operand = (e: IrExpr, to: Staged, names?: ReadonlyMap<string, IrExpr>, trees?: ReadonlyMap<string, NumTree>): NumTree | null => {
    if (e.kind === "ternary" && isNaNConst(e.then)) {
      const { cond: c, else_: v } = e;
      if (c.kind === "libCall" && c.fn === "num.isUndefined" && c.args[0]?.kind === "varRef" && v.kind === "varRef" && v.localId === c.args[0].localId) return tree(v, to, names, trees);
    }
    return tree(e, to, names, trees);
  };
  /** The run's own locals and the hidden ones of a statement are never the arrays or the outside values of the run. */
  const definable = (id: string): boolean => (hooks.dynLocal(id) || hooks.f64Local(id)) && !run.arrays.has(id) && !run.outer.has(id) && !run.outer.has(`${id}?`);

  const statement = (s: IrStmt, to: Staged): NumRunStmt | null => {
    if (s.kind === "varDecl" || s.kind === "assign") {
      const init = s.kind === "varDecl" ? s.init : s.value;
      if (!init || !definable(s.localId)) return null;
      const value = tree(init, to);
      return value && !to.arrays.has(s.localId) && !to.outer.has(s.localId) ? { k: "def", id: s.localId, value } : null;
    }
    if (s.kind === "exprStmt" && s.expr.kind === "seqExpr" && s.expr.result.kind === "varRef") {
      // `a[k] = v` and `a[k] op= v`: hidden locals for the receiver, the key, (the old element) and the value, then the
      // write of exactly those. Their names are the front end's and nothing else reads them.
      const parts = s.expr.stmts, write = parts[parts.length - 1];
      if (parts.length < 4 || parts.length > 5 || write?.kind !== "exprStmt" || write.expr.kind !== "call" || write.expr.callee !== "%dyn.class.index.set" || write.expr.args.length !== 3) return null;
      const names = new Map<string, IrExpr>(), trees = new Map<string, NumTree>();
      for (const [n, d] of parts.slice(0, -1).entries()) {
        if (d.kind !== "varDecl" || !d.init || !/^%(set|compound)(Receiver|Key|Value|Old|Result)\b/.test(d.localId)) return null;
        if (n < 2) { names.set(d.localId, d.init); continue; }
        const v = tree(d.init, to, names, trees);
        if (!v) return null;
        trees.set(d.localId, v);
      }
      const [arr, key, stored] = write.expr.args;
      if (stored!.kind !== "varRef" && stored!.kind !== "dynFrom" || s.expr.result.localId !== (parts[parts.length - 2] as { localId?: string }).localId) return null;
      const value = tree(stored!, to, names, trees), at = value && element(arr!, key, true, to, names);
      return at && { k: "set", ...at, value };
    }
    if (s.kind === "exprStmt" && s.expr.kind === "call" && s.expr.callee === "%dyn.class.index.set" && s.expr.args.length === 3) {
      const value = tree(s.expr.args[2]!, to), at = value && element(s.expr.args[0]!, s.expr.args[1], true, to);
      return at && { k: "set", ...at, value };
    }
    // `this.x = v` on a compiled instance, as class dispatch leaves it: the instance held, the store, and the field's
    // presence recorded once some delete has run (which reads nothing of the run).
    if (s.kind === "block" && !s.labels?.length && s.body.length >= 2 && s.body.length <= 3) {
      const [hold, store, after] = s.body;
      if (hold!.kind !== "varDecl" || !hold!.localId.startsWith("%fieldCreated.") || hold!.init?.kind !== "varRef" || run.defs.has(hold!.init.localId) ||
        store!.kind !== "fieldSet" || store!.obj.kind !== "varRef" || store!.obj.localId !== hold!.localId ||
        store!.value.type.kind !== "dyn" && store!.value.type.kind !== "f64" ||
        after && !(after.kind === "if" && !after.else_?.length && after.cond.kind === "libCall" && after.cond.fn === "dyn.bagDeleted")) return null;
      const value = tree(store!.value, to);
      return value && { k: "field", stmt: s, at: 1, value };
    }
    return null;
  };

  for (let i = start; i < list.length; i++) {
    const to: Staged = { arrays: new Map(), outer: new Map(), accesses: 0, operands: 0 };
    const st = statement(list[i]!, to);
    if (!st) break;
    for (const [id, a] of to.arrays) run.arrays.set(id, a);
    for (const [key, o] of to.outer) run.outer.set(key, o);
    // (An array the run also takes as a number, or the other way round, is neither.)
    if ([...run.arrays.keys()].some((id) => run.outer.has(id))) return null;
    if (st.k === "def") run.defs.set(st.id, st.value);
    run.stmts.push(st);
    run.length++;
    accesses += to.accesses;
    operands += to.operands;
  }
  const guards = run.arrays.size + [...run.outer.values()].filter((o) => o.dyn).length;
  return run.length > 0 && accesses + operands - guards >= MIN_SAVED ? run : null;
}
