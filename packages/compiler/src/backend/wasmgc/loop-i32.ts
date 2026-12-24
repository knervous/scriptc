/* Guarded int32 loop clones (WasmGC). A number local is an f64 slot unless every write in the whole function is a
 * proven int32 (computeI32Locals); a counter whose step or bound is not one (`q += p`, `p++` under `p < end`,
 * `i + 16 <= len`) stays a double, and each use pays a checked conversion. This pass plans a second copy of an
 * innermost `for` or `while` loop in which such locals are i32 slots. The copy runs only when a test on loop entry
 * (after a for loop's initializer) holds; otherwise the loop runs as it is. The test checks
 * - every narrowed local the loop writes: an int32, or a non-negative one where the loop keeps it non-negative;
 * - every narrowed local it only reads: an integer in [-2^30, 2^30] (room for sums of a few such values);
 * - for each typed-array access the copy treats as in bounds, `s + k < a.length`, where the analysis bounded the
 *   index by `s + k` (`s` a narrowed local the loop only reads, or a length).
 * A narrowed local never holds -0 there (the test compares bits).
 *
 * The proof is an interval analysis of one pass over the loop's condition, body and update, by induction over the
 * iterations: at the loop's head each narrowed local the loop writes holds a value in its tested range (on entry the
 * test checked it; after an iteration, its last write was proven to be one), each other narrowed local holds its
 * entry value, so each write's value is evaluated over those ranges, narrowed by the comparisons that dominate it
 * (`p < end` before `p++`). A local whose write may leave its range (or is not an integer: an element read that may
 * be out of range, a division) is widened or dropped and the pass runs again (greatest fixpoint). Every range is
 * exact interval arithmetic over safe integers (integerArithmeticRange, bitwiseRange): a sum, difference or product
 * whose interval lies in int32 is then computed exactly by the i32 operation, and -0 never arises (a product that
 * could be -0 has no range).
 *
 * Next to each interval the analysis keeps a symbolic upper bound `s + k` for narrowed locals and index
 * expressions: from a comparison (`p < end`, `i + 16 <= len`, `i < a.length`), moved by writes (`p++` is `s + k + 1`).
 * An access `a[e]` whose index has a non-negative interval and such a bound is in bounds when `s + k < a.length` on
 * entry, so the test checks that, and in the copy the access has no bounds compare, and a read no undefined arm:
 * it reads its kind's integer. That needs `a` (a local or global the loop does not assign) to keep its length while
 * the loop runs: the loop may call only functions that write nothing observable and touch no host (FunctionEffects),
 * and use no operation other than the integer, element and Math work this pass follows, so nothing can resize,
 * detach or transfer a buffer; a length-tracking view over a resizable buffer changes length only through such a
 * call or a host operation.
 *
 * The emitter writes the narrowed locals the loop wrote back to their doubles when the copy exits. Loops it could
 * leave another way that a later read of the function observes are not versioned: a loop inside a try statement (a
 * throw reaches the handler), with a try statement inside, or with a labelled jump past itself. */
import type { IrExpr, IrFunction, IrStmt } from "../../ir/ir.js";
import { defaultedRead } from "./optional-number.js";
import { bitwiseRange, integerArithmeticRange, isBitwiseOp, type IntegerRange } from "../../ir/integer-ranges.js";

const INT32: IntegerRange = { min: -(2 ** 31), max: 2 ** 31 - 1 };
const NON_NEGATIVE: IntegerRange = { min: 0, max: 2 ** 31 - 1 };
const UINT32: IntegerRange = { min: 0, max: 2 ** 32 - 1 };
/** The range an invariant narrowed local is tested in on entry: room for a few sums of such values to stay int32. */
export const I32_CLONE_INVARIANT: IntegerRange = { min: -(2 ** 30), max: 2 ** 30 };
const NON_NEGATIVE_INVARIANT: IntegerRange = { min: 0, max: 2 ** 30 };
const LENGTH: IntegerRange = { min: 0, max: 2 ** 31 - 1 };
/** Symbolic offsets stay small, so `s + k` stays far inside int32 for the invariant range. */
const MAX_OFFSET = 2 ** 20;
/** The largest interval maximum an index known by its interval alone may have to count as a candidate for the test. */
const MAX_CONST_INDEX = 2 ** 24;
/** Whether an array read at an index of at most `k`, known only by its interval, is likely longer than that. The entry
 * test asks it of the whole loop, so a wrong guess loses the copy: a table indexed by a masked or byte value is that
 * long (`t[x & 4095]`), an array gathered through 16-bit indices (`pos[index[i] * 8]`, at most 524280) almost never is.
 * Other accesses keep their own bounds test in the copy. */
const likelyWithin = (index: IrExpr, k: number): boolean =>
  k < 1024 || (k < 2 ** 14 && (k & (k + 1)) === 0) || (k <= MAX_CONST_INDEX && (WIDE_CONST_BOUNDS
    || (index.kind === "bin" && index.op === "&" && [index.left, index.right].some((x) => x.kind === "numLit" && x.value === k))));
/** SCRIPTC_WASMGC_I32_CLONE_WIDE_BOUNDS=1: any index below MAX_CONST_INDEX is tested, as before (an A/B switch). */
const WIDE_CONST_BOUNDS = typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_I32_CLONE_WIDE_BOUNDS"] === "1";
const COMPARES = new Set(["<", "<=", ">", ">=", "===", "!=="]);
/** SCRIPTC_WASMGC_I32_CLONE_FLOAT_COMPARES=1: a comparison over floats narrows its operands too, as before (an A/B switch). */
const FLOAT_COMPARES = typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_I32_CLONE_FLOAT_COMPARES"] === "1";
/** Loops larger than this (IR nodes) are not copied: the copy doubles the loop's code. */
const MAX_NODES = 1500;

/** A symbolic bound: `local:<id>` (a narrowed local the loop only reads), `length:<id>` (a stable array's length) or
 * `last:<id>` (a strided counter's last value, I32Stride), or `sum:<id>` (the value a running sum has at the head of the
 * loop's last pass, I32ClonePlan.sums). */
export interface Up { sym: string; k: number }

export interface I32BoundsTest {
  /** The array (a varRef) whose length bounds the accesses. */
  receiver: IrExpr;
  /** `local:<id>` or `length:<id>`. */
  sym: string;
  /** The largest offset: the test is `sym + k < receiver.length`. */
  k: number;
}

/** A for loop's counter stepping by a literal: `for (…; i + c < X; i = i + step)` (or `<=`), the loop writing `i`
 * nowhere else. In the body `i` is at most `last = i0 + step * floor((X + k - c - strict - i0) / step)`, `i0` its
 * value on entry and `X + k` the bound's symbolic value: the symbol `last:<i>`. */
export interface I32Stride { id: string; step: number; bound: Up; c: number; strict: boolean }

export interface I32ClonePlan {
  /** The locals that are i32 slots in the copy, with the range the entry test checks for each. */
  narrowed: Map<string, IntegerRange>;
  /** The narrowed locals the loop writes (written back to their doubles after the copy). */
  written: Set<string>;
  /** Written narrowed locals the loop reads only through ToInt32 (operands of bitwise operators, Math.imul and
   * Math.clz32) and writes only with plain assignments: their entry value need not be an int32. The copy starts their
   * slot at ToInt32 of it, which is all the loop ever reads, and writes the double back only if the loop wrote it (an
   * FNV hash `h = Math.imul(h ^ b, p)` from `h = 0x811c9dc5`, which is above 2^31). */
  wrapped: Set<string>;
  /** Ranges of the loop's expressions in the copy (each proven for every evaluation there). */
  ranges: Map<IrExpr, IntegerRange>;
  /** Accesses (bytesIntrinsic get, bytesSet) in bounds in the copy, and the length tests that prove them. */
  inBounds: Set<IrExpr | IrStmt>;
  bounds: I32BoundsTest[];
  stride: I32Stride | null;
  /** Running sums (`out[o++] = …`, `w += 4`): locals the loop only adds literals to, with the most one pass adds. Over a
   * for loop whose counter has a known last value (`trip`) such a local never exceeds its entry value plus that much a
   * pass, so the entry test proves it an int32 (that total stays below 2^31), and bounds the accesses it indexes. */
  sums: Map<string, number>;
  /** The counter that bounds the passes, when `sums` has any. */
  trip: I32Stride | null;
  /** Running sums of a loop whose passes nothing known on entry bounds (its counter runs to a list's length, or it has no
   * counter), with the most one pass adds. The copy tests each at the head of every pass: one that could leave the int32
   * range in that pass ends the copy, and the loop goes on as it is from there. */
  open: Map<string, number>;
  /** The receivers (varRefs) of those accesses: arrays nothing can replace, move or resize while the copy runs. */
  receivers: Map<string, IrExpr>;
}

export interface I32CloneContext {
  /** A number local held in a plain f64 slot of the current function (not boxed, captured, or otherwise narrowed). */
  candidate(id: string): boolean;
  /** The range of a local already held as an i32 (function-wide), or null. */
  fixed(id: string): IntegerRange | null;
  /** A range the function's own analysis proves for the expression (valid at every evaluation), or null. */
  base(e: IrExpr): IntegerRange | null;
  /** A typed-array element read proven to be in bounds (it reads its kind's integer). */
  inBounds(e: IrExpr): boolean;
  /** A module global (not a local of the function) that only ever holds int32 values and has no dead-zone check. */
  globalInt(id: string): boolean;
  /** A binding the entry test may read before the loop does: a local, or a module global with no dead-zone check. */
  readable(id: string): boolean;
  /** A direct call cannot change an array's length or a binding outside its callee (inertFunction, or a call the
   * backend lowers to pure instructions). */
  inertCall(call: IrExpr & { kind: "call" }): boolean;
  /** A call through a function value that the backend makes as a direct call of an inert function (a module `const`
   * holding an arrow function or a builtin). */
  inertValueCall(call: IrExpr & { kind: "callValue" }): boolean;
  /** The range every result of a direct call lies in whatever its arguments (returnRange, a lowered member's), or null. */
  callRange(call: IrExpr & { kind: "call" }): IntegerRange | null;
}

interface State { r: Map<string, IntegerRange>; u: Map<string, Up> }
const copy = (s: State): State => ({ r: new Map(s.r), u: new Map(s.u) });
const assign = (into: State, from: State): void => {
  into.r.clear(); into.u.clear();
  for (const [k, v] of from.r) into.r.set(k, v);
  for (const [k, v] of from.u) into.u.set(k, v);
};
const union = (a: IntegerRange, b: IntegerRange): IntegerRange => ({ min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) });
const merge = (into: State, a: State, b: State): void => {
  const r = new Map<string, IntegerRange>(), u = new Map<string, Up>();
  for (const [id, x] of a.r) { const y = b.r.get(id); if (y) r.set(id, union(x, y)); }
  for (const [id, x] of a.u) { const y = b.u.get(id); if (y && y.sym === x.sym) u.set(id, { sym: x.sym, k: Math.max(x.k, y.k) }); }
  assign(into, { r, u });
};
const within = (r: IntegerRange | null | undefined, b: IntegerRange): boolean => !!r && r.min >= b.min && r.max <= b.max;
const meet = (a: IntegerRange | null, b: IntegerRange | null): IntegerRange | null => {
  if (!a) return b;
  if (!b) return a;
  const min = Math.max(a.min, b.min), max = Math.min(a.max, b.max);
  return min <= max ? { min, max } : a;
};
const shift = (up: Up | null, by: number): Up | null =>
  up && Number.isSafeInteger(by) && Math.abs(up.k + by) <= MAX_OFFSET ? { sym: up.sym, k: up.k + by } : null;

/** Every object reachable from `node` (IR trees; types and locations skipped). */
const walk = (node: unknown, visit: (v: any) => void): void => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const x of node) walk(x, visit); return; }
  visit(node);
  for (const [k, v] of Object.entries(node)) if (k !== "type" && k !== "loc" && v && typeof v === "object") walk(v, visit);
};
const WRITE_KINDS = new Set(["assign", "varDecl", "assignExpr", "incDec", "forOf"]);
const writesIn = (node: unknown): Set<string> => {
  const out = new Set<string>();
  walk(node, (v) => {
    if (WRITE_KINDS.has(v.kind) && typeof v.localId === "string") out.add(v.localId);
    if (typeof v.catchLocalId === "string") out.add(v.catchLocalId);
  });
  return out;
};
/** Math but `random`, and the notes of page array writes (ir/page-array-writes-wasmgc.ts), which read what they are given. */
const stableLibCall = (e: { fn: string }): boolean => (e.fn.startsWith("math.") && e.fn !== "math.random") || e.fn.startsWith("bytes.pageNote");
/** Expression and statement kinds a loop with stable array lengths may contain (anything else might reach a host). */
const STABLE_KINDS = new Set(["numLit", "boolLit", "strLit", "varRef", "bin", "unary", "toBool", "logical", "ternary", "assignExpr", "incDec",
  "bytesIntrinsic", "bytesSet", "varDecl", "assign", "exprStmt", "if", "block", "break", "continue", "return", "seqExpr"]);
const STABLE_BYTES = new Set(["get", "length"]);

/** Whether calling `name` leaves every typed array's length and every binding outside the callee as they were: its
 * body (and those of the functions it calls directly) uses only the operations listed in STABLE_KINDS, Math, element
 * reads and lengths, and assigns only its own locals; a call `lowered` names becomes pure instructions. Functions
 * that capture or are async or generators are not. */
export function inertFunction(name: string, functions: ReadonlyMap<string, IrFunction>, cache: Map<string, boolean>,
    lowered: (call: IrExpr & { kind: "call" }) => boolean = () => false): boolean {
  const known = cache.get(name);
  if (known !== undefined) return known;
  const f = functions.get(name);
  if (!f || f.async || f.generator || f.captures?.length || f.classCaptures?.length) { cache.set(name, false); return false; }
  cache.set(name, true); // a recursive call is inert if the rest of the body is
  const own = new Set([...f.locals.map((l) => l.id), ...f.params.map((p) => p.localId)]);
  let ok = true;
  walk(f.body, (v) => {
    if (!ok || typeof v.kind !== "string") return;
    if (v.kind === "call") { if (!lowered(v) && !inertFunction(v.callee, functions, cache, lowered)) ok = false; }
    else if (v.kind === "libCall") { if (!stableLibCall(v)) ok = false; }
    else if (v.kind === "bytesIntrinsic") { if (!STABLE_BYTES.has(v.method)) ok = false; }
    else if (v.kind === "fieldGet") { /* a read */ }
    else if (!STABLE_KINDS.has(v.kind) && v.kind !== "throw") ok = false;
    if (WRITE_KINDS.has(v.kind) && typeof v.localId === "string" && !own.has(v.localId)) ok = false;
  });
  cache.set(name, ok);
  return ok;
}

/** The range of every value `f` returns, from its return expressions alone (any argument, any local): bitwise results,
 * literals, and arithmetic, ternaries and Math over those; null when some return has none or `f` may return nothing. */
export function returnRange(f: IrFunction | undefined): IntegerRange | null {
  if (!f || f.async || f.generator || f.returnType.kind !== "f64") return null;
  const value = (e: IrExpr): IntegerRange | null => {
    switch (e.kind) {
      case "numLit": return Number.isSafeInteger(e.value) && !Object.is(e.value, -0) ? { min: e.value, max: e.value } : null;
      case "bin": {
        const a = value(e.left), b = value(e.right);
        if (isBitwiseOp(e.op)) return bitwiseRange(e.op, a ?? (e.left.kind === "numLit" ? e.left.value : null), b ?? (e.right.kind === "numLit" ? e.right.value : null));
        return a && b ? integerArithmeticRange(e.op, a, b) : null;
      }
      case "ternary": { const a = value(e.then), b = value(e.else_); return a && b ? union(a, b) : null; }
      case "libCall": return e.fn === "math.imul" ? INT32 : e.fn === "math.clz32" ? { min: 0, max: 32 } : null;
      default: return null;
    }
  };
  let out: IntegerRange | null = null, ok = true;
  walk(f.body, (v) => {
    if (v.kind !== "return") return;
    const r = v.value ? value(v.value) : null;
    if (!r) ok = false; else out = out ? union(out, r) : r;
  });
  // A body that can end without a return answers undefined: only a body ending in a return qualifies.
  const lastStmt = f.body[f.body.length - 1];
  return ok && lastStmt?.kind === "return" ? out : null;
}

/** The passes of `for (let i = a; i < b; i += c)` over literals, or Infinity when they are not written so. */
function constantPasses(loop: IrStmt & { kind: "for" | "while" }): number {
  if (loop.kind !== "for" || loop.init?.kind !== "varDecl" || loop.init.init?.kind !== "numLit" || loop.cond?.kind !== "bin" || (loop.cond.op !== "<" && loop.cond.op !== "<=")) return Infinity;
  const id = loop.init.localId, u = loop.update, c = loop.cond;
  if (c.left.kind !== "varRef" || c.left.localId !== id || c.right.kind !== "numLit" || u?.kind !== "assign" || u.localId !== id || u.value.kind !== "bin" || u.value.op !== "+"
    || u.value.left.kind !== "varRef" || u.value.left.localId !== id || u.value.right.kind !== "numLit" || !(u.value.right.value > 0)) return Infinity;
  return Math.ceil((c.right.value - loop.init.init.value + (c.op === "<=" ? 1 : 0)) / u.value.right.value);
}
/** A loop of at most this many passes known here (`for (let row = 0; row < 3; row++)`) is not copied: the entry test costs
 * what the copy saves, and the code is twice the size. SCRIPTC_WASMGC_I32_CLONE_SHORT_LOOPS=1 copies it (an A/B switch). */
const SHORT_LOOP = typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_I32_CLONE_SHORT_LOOPS"] === "1" ? 0 : 4;
/** The plan for `loop` (a for or while statement), or null when it is not worth or not safe to copy. */
export function planI32Clone(loop: IrStmt, ctx: I32CloneContext, insideTry: boolean): I32ClonePlan | null {
  if (loop.kind !== "for" && loop.kind !== "while") return null;
  if (insideTry || !loop.cond) return null;
  if (constantPasses(loop) <= SHORT_LOOP) return null;
  const parts: unknown[] = loop.kind === "for" ? [loop.cond, loop.body, loop.update] : [loop.cond, loop.body];
  // Innermost loops only, no try statement, no jump past the loop, bounded size.
  let nodes = 0, ok = true, stable = true;
  const ownLabels = new Set(loop.labels ?? []);
  walk(parts, (v) => {
    nodes++;
    if (v.kind === "block" && v.labels) for (const l of v.labels) ownLabels.add(l);
  });
  walk(parts, (v) => {
    if (typeof v.kind !== "string") return;
    if (v.kind === "while" || v.kind === "doWhile" || v.kind === "for" || v.kind === "forOf" || v.kind === "forIn" || v.kind === "tryCatch") ok = false;
    if ((v.kind === "break" || v.kind === "continue") && v.label !== undefined && !ownLabels.has(v.label)) ok = false;
    const was = stable;
    if (v.kind === "call") { if (!ctx.inertCall(v)) stable = false; }
    else if (v.kind === "callValue") { if (!ctx.inertValueCall(v)) stable = false; }
    else if (v.kind === "libCall") { if (!stableLibCall(v) && v.fn !== "num.isUndefined") stable = false; }
    else if (v.kind === "bytesIntrinsic") { if (!STABLE_BYTES.has(v.method)) stable = false; }
    else if (!STABLE_KINDS.has(v.kind)) stable = false;
    if (was && !stable && process.env["SCRIPTC_WASMGC_I32_CLONE_STATS"] === "1") console.error(`  unstable: ${v.kind} ${v.callee ?? v.fn ?? v.method ?? ""}`);
  });
  if (!ok || nodes > MAX_NODES) return null;

  const referenced = new Set<string>();
  walk(parts, (v) => { if ((v.kind === "varRef" || WRITE_KINDS.has(v.kind)) && typeof v.localId === "string") referenced.add(v.localId); });
  const written = writesIn(parts);
  const narrowed = new Set([...referenced].filter((id) => ctx.candidate(id)));
  // Carried locals that reach an array index start non-negative (a bounds proof needs index >= 0) and widen to int32
  // when a write may go below zero; any other is tested as an int32 (a negative entry value keeps the copy).
  const feeds = new Set<string>();
  const readsOf = (node: unknown): void => walk(node, (v) => { if ((v.kind === "varRef" || v.kind === "incDec" || v.kind === "assignExpr") && typeof v.localId === "string") feeds.add(v.localId); });
  walk(parts, (v) => { if (v.kind === "bytesSet") readsOf(v.index); else if (v.kind === "bytesIntrinsic" && v.method === "get") readsOf(v.args); });
  const writeValues = new Map<string, unknown[]>();
  walk(parts, (v) => {
    const value = v.kind === "assign" || v.kind === "assignExpr" ? v.value : v.kind === "varDecl" ? v.init : undefined;
    if (value && typeof v.localId === "string") writeValues.set(v.localId, [...(writeValues.get(v.localId) ?? []), value]);
  });
  for (let grew = true; grew;) {
    grew = false;
    for (const id of [...feeds]) for (const value of writeValues.get(id) ?? []) {
      const before = feeds.size; readsOf(value); if (feeds.size !== before) grew = true;
    }
  }
  const nonNegative = new Set([...narrowed].filter((id) => written.has(id) && feeds.has(id)));
  // Invariants read in an index are tested non-negative (`x[i]` inside a loop over `j`).
  for (const id of narrowed) if (!written.has(id) && feeds.has(id)) nonNegative.add(id);
  // Invariants that step a carried local (`q = q + p`) are tested non-negative, so the sum cannot fall below int32.
  for (const [id, values] of writeValues) for (const value of values) {
    const v = value as IrExpr;
    if (v.kind !== "bin" || v.op !== "+") continue;
    for (const [self, step] of [[v.left, v.right], [v.right, v.left]] as const)
      if (self.kind === "varRef" && self.localId === id && step.kind === "varRef" && !written.has(step.localId) && narrowed.has(step.localId)) nonNegative.add(step.localId);
  }

  const added = runningSums(parts), open = new Map<string, number>();
  for (let round = 0; round <= 3 * referenced.size + 2; round++) {
    const trip = RUNNING_SUMS ? strideOf(loop, narrowed, written, 1) : null;
    const sums = new Map(trip ? [...added].filter(([id]) => id !== trip.id && nonNegative.has(id) && narrowed.has(id)) : []);
    const result = analyze(loop, ctx, narrowed, nonNegative, written, stable, strideOf(loop, narrowed, written), sums.size ? { ...trip!, sums } : null, open);
    if (result.killed.size === 0 && result.widened.size === 0) {
      // An invariant is narrowed only where integer work reads it: a comparison, an index, or a narrowed local's
      // write. Any other (a time step read by float math) would only make the entry test fail.
      const relevant = new Set<string>();
      const readsInto = (node: unknown): void => walk(node, (v) => { if (v.kind === "varRef" && typeof v.localId === "string") relevant.add(v.localId); });
      // A comparison anywhere bounds what follows it (`if (p < end) … data[p++]`), when both its sides are integers in
      // the copy. One over floats (a plane test `plane[p] * x + … < -r`) stays a double comparison there, and testing its
      // operands on every entry would only make a copy that indexes with `p` fail.
      const floatCompare = (v: any): boolean => v.kind === "bin" && COMPARES.has(v.op) && !FLOAT_COMPARES && !(result.ranges.has(v.left) && result.ranges.has(v.right));
      const intReads = (node: unknown): void => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) { for (const x of node) intReads(x); return; }
        const v = node as any;
        if (floatCompare(v)) return;
        if (v.kind === "varRef" && typeof v.localId === "string") relevant.add(v.localId);
        for (const [k, x] of Object.entries(v)) if (k !== "type" && k !== "loc" && x && typeof x === "object") intReads(x);
      };
      intReads(loop.cond);
      walk(parts, (v) => { if (v.kind === "bin" && COMPARES.has(v.op)) intReads(v); });
      walk(parts, (v) => { if (v.kind === "bytesSet") readsInto(v.index); else if (v.kind === "bytesIntrinsic" && v.method === "get") readsInto(v.args); });
      for (const [id, values] of writeValues) if (narrowed.has(id)) for (const value of values) readsInto(value);
      const idle = [...narrowed].filter((id) => !written.has(id) && !relevant.has(id));
      if (idle.length) { for (const id of idle) { narrowed.delete(id); nonNegative.delete(id); } continue; }
      const writtenNarrowed = new Set([...written].filter((id) => narrowed.has(id)));
      // Worth a copy when a local the loop writes narrows, or an access loses its bounds check.
      if (writtenNarrowed.size === 0 && result.inBounds.size === 0) return null;
      const entry = new Map<string, IntegerRange>();
      for (const id of narrowed) entry.set(id, !written.has(id) ? (nonNegative.has(id) ? NON_NEGATIVE_INVARIANT : I32_CLONE_INVARIANT) : nonNegative.has(id) ? NON_NEGATIVE : INT32);
      const wrapped = new Set([...writtenNarrowed].filter((id) => entry.get(id) === INT32 && readsOnlyAsInt32(parts, id)));
      return { narrowed: entry, written: writtenNarrowed, wrapped, ranges: result.ranges, inBounds: result.inBounds, bounds: result.bounds, receivers: result.receivers,
        stride: result.bounds.some((b) => b.sym.startsWith("last:")) ? result.stride : null, sums: result.trip ? sums : new Map(), trip: result.trip, open };
    }
    for (const id of result.killed) {
      const step = OPEN_SUMS && nonNegative.has(id) && !open.has(id) ? added.get(id) : undefined;
      if (step !== undefined) { open.set(id, step); continue; }
      narrowed.delete(id); nonNegative.delete(id); open.delete(id);
    }
    for (const id of result.widened) nonNegative.delete(id);
    if (narrowed.size === 0) return null;
  }
  return null;
}

/** SCRIPTC_WASMGC_NO_RUNNING_SUMS=1: a running sum stays a double, as before (an A/B switch). */
const RUNNING_SUMS = !(typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_RUNNING_SUMS"] === "1");
/** SCRIPTC_WASMGC_NO_OPEN_SUMS=1: a running sum whose passes nothing bounds on entry stays a double, as before (an A/B switch). */
const OPEN_SUMS = !(typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_OPEN_SUMS"] === "1");
/** The locals the loop writes only by adding a literal from 0 to 4096 (`o++`, `o += 4`), with the most one pass adds: the
 * sum over its writes, each of which runs at most once a pass (there is no loop inside). */
function runningSums(parts: unknown[]): Map<string, number> {
  const sums = new Map<string, number>(), other = new Set<string>();
  const add = (id: string, step: number | null): void => { if (step === null) other.add(id); else sums.set(id, (sums.get(id) ?? 0) + step); };
  const literal = (e: IrExpr): number | null => e.kind === "numLit" && Number.isInteger(e.value) && e.value >= 0 && !Object.is(e.value, -0) && e.value <= 4096 ? e.value : null;
  const step = (id: string, e: IrExpr): number | null => {
    if (e.kind !== "bin" || e.op !== "+") return null;
    return e.left.kind === "varRef" && e.left.localId === id ? literal(e.right) : e.right.kind === "varRef" && e.right.localId === id ? literal(e.left) : null;
  };
  walk(parts, (v) => {
    if (typeof v.catchLocalId === "string") other.add(v.catchLocalId);
    if (!WRITE_KINDS.has(v.kind) || typeof v.localId !== "string") return;
    add(v.localId, v.kind === "incDec" ? (v.op === "+" ? 1 : null) : v.kind === "assign" || v.kind === "assignExpr" ? step(v.localId, v.value) : null);
  });
  for (const id of other) sums.delete(id);
  return sums;
}

/** The loop's strided counter (I32Stride), without its bound's symbol (filled in by the analysis), or null. */
function strideOf(loop: IrStmt & { kind: "for" | "while" }, narrowed: ReadonlySet<string>, written: ReadonlySet<string>, least = 2): Omit<I32Stride, "bound"> & { x: IrExpr } | null {
  if (loop.kind !== "for" || !loop.update || loop.update.kind !== "assign" || !loop.cond) return null;
  const u = loop.update, id = u.localId, v = u.value;
  if (!narrowed.has(id) || v.kind !== "bin" || v.op !== "+" || v.left.kind !== "varRef" || v.left.localId !== id || v.right.kind !== "numLit") return null;
  const step = v.right.value;
  if (!Number.isInteger(step) || step < least || step > 4096) return null;
  if (writesIn(loop.body).has(id) || writesIn(loop.cond).size > 0) return null;
  const cond = loop.cond;
  if (cond.kind !== "bin" || (cond.op !== "<" && cond.op !== "<=")) return null;
  let subject = cond.left, c = 0;
  if (subject.kind === "bin" && subject.op === "+" && subject.left.kind === "varRef" && subject.right.kind === "numLit" && Number.isSafeInteger(subject.right.value) && Math.abs(subject.right.value) <= MAX_OFFSET) {
    c = subject.right.value; subject = subject.left;
  }
  if (subject.kind !== "varRef" || subject.localId !== id) return null;
  void written;
  return { id, step, c, strict: cond.op === "<", x: cond.right };
}

function analyze(loop: IrStmt & { kind: "for" | "while" }, ctx: I32CloneContext, narrowed: ReadonlySet<string>, nonNegative: ReadonlySet<string>,
    written: ReadonlySet<string>, stable: boolean, strideShape: (Omit<I32Stride, "bound"> & { x: IrExpr }) | null,
    tripShape: (Omit<I32Stride, "bound"> & { x: IrExpr; sums: ReadonlyMap<string, number> }) | null, open: ReadonlyMap<string, number>) {
  const killed = new Set<string>(), widened = new Set<string>();
  const recorded = new Map<IrExpr, IntegerRange | null>();
  const record = (e: IrExpr, r: IntegerRange | null): IntegerRange | null => {
    const prior = recorded.get(e);
    recorded.set(e, prior === undefined ? r : prior && r ? union(prior, r) : null);
    return r;
  };
  let trip: I32Stride | null = null;
  // (a running sum: at the head of a pass the pass's own additions still fit, by the entry test)
  const headRange = (id: string): IntegerRange => trip && tripShape!.sums.has(id) ? { min: 0, max: 2 ** 31 - 1 - tripShape!.sums.get(id)! }
    : open.has(id) ? { min: 0, max: 2 ** 31 - 1 - open.get(id)! } : !written.has(id) ? (nonNegative.has(id) ? NON_NEGATIVE_INVARIANT : I32_CLONE_INVARIANT) : nonNegative.has(id) ? NON_NEGATIVE : INT32;
  // Accesses and the bounds they need: per access, the receiver key and bound, combined over its evaluations.
  const accesses = new Map<IrExpr | IrStmt, { receiver: IrExpr; up: Up } | null>();
  /** A receiver whose length the loop cannot change: a local or global the loop does not assign. */
  const stableReceiver = (e: IrExpr): string | null =>
    stable && e.kind === "varRef" && e.type.kind === "bytes" && !written.has(e.localId) && ctx.readable(e.localId) ? e.localId : null;
  const access = (node: IrExpr | IrStmt, receiver: IrExpr, index: IrExpr, s: State): boolean => {
    // An index known only by its interval needs that interval below the length (a table lookup `t[x & 255]`).
    const key = stableReceiver(receiver), r = pure(index, s), up = symUp(index, s) ?? (r && likelyWithin(index, r.max) ? { sym: "const", k: r.max } : null);
    const prior = accesses.get(node);
    let next: { receiver: IrExpr; up: Up } | null = null;
    if (key !== null && r && r.min >= 0 && up) {
      next = { receiver, up };
      if (prior === null) next = null;
      else if (prior) next = prior.up.sym === up.sym ? { receiver, up: { sym: up.sym, k: Math.max(prior.up.k, up.k) } } : null;
    }
    accesses.set(node, next);
    return next !== null;
  };
  /** A write of a narrowed local: its value must stay in the local's head range. */
  const write = (id: string, r: IntegerRange | null, up: Up | null, s: State): void => {
    if (!narrowed.has(id)) return;
    if (!within(r, INT32)) { killed.add(id); s.r.set(id, headRange(id)); s.u.delete(id); return; }
    if (nonNegative.has(id) && r!.min < 0) widened.add(id);
    s.r.set(id, r!);
    if (up) s.u.set(id, up); else s.u.delete(id);
  };
  const local = (id: string, e: IrExpr, s: State): IntegerRange | null => meet(s.r.get(id) ?? ctx.fixed(id) ?? (ctx.globalInt(id) ? INT32 : null), ctx.base(e));
  /** The value of an expression already evaluated (or one that writes nothing), without recording. */
  const pure = (e: IrExpr, s: State): IntegerRange | null => {
    if (e.kind === "numLit") return Number.isSafeInteger(e.value) && !Object.is(e.value, -0) ? { min: e.value, max: e.value } : null;
    if (e.kind === "varRef") return local(e.localId, e, s);
    return recorded.get(e) ?? ctx.base(e);
  };
  /** A symbolic upper bound of the value an expression just produced, read from the state right after its
   * evaluation: an increment or assignment at the top is seen through its write; any other expression that writes
   * a local has none (its reads may precede the write). */
  const symUp = (e: IrExpr, s: State): Up | null => {
    if (e.kind === "incDec") { const now = s.u.get(e.localId) ?? null; return e.prefix ? now : shift(now, e.op === "+" ? -1 : 1); }
    if (e.kind === "assignExpr") return s.u.get(e.localId) ?? null;
    if (writesIn(e).size > 0) return null;
    return symUpPure(e, s);
  };
  const symUpPure = (e: IrExpr, s: State): Up | null => {
    switch (e.kind) {
      case "varRef":
        if (s.u.has(e.localId)) return s.u.get(e.localId)!;
        // A narrowed local the loop only reads, or a function-wide int32 one it does not write, holds its entry value.
        // So does an int32 module global the loop does not assign, when the loop calls nothing that could.
        return !written.has(e.localId) && (narrowed.has(e.localId) || ctx.fixed(e.localId) !== null || (stable && ctx.globalInt(e.localId)))
          ? { sym: `local:${e.localId}`, k: 0 } : null;
      case "bytesIntrinsic": {
        const key = e.method === "length" ? stableReceiver(e.receiver) : null;
        return key !== null ? { sym: `length:${key}`, k: 0 } : null;
      }
      case "bin": {
        if (e.op !== "+" && e.op !== "-") return null;
        const right = pure(e.right, s);
        if (right && right.min === right.max) { const left = symUpPure(e.left, s); return left ? shift(left, e.op === "+" ? right.max : -right.min) : null; }
        const left = pure(e.left, s);
        if (e.op === "+" && left && left.min === left.max) return shift(symUpPure(e.right, s), left.max);
        if (right) { const l = symUpPure(e.left, s); return l ? shift(l, e.op === "+" ? right.max : -right.min) : null; }
        return null;
      }
      default: return null;
    }
  };
  const flip: Record<string, string> = { "<": ">", "<=": ">=", ">": "<", ">=": "<=", "===": "===", "!==": "!==" };
  const negate: Record<string, string> = { "<": ">=", "<=": ">", ">": "<=", ">=": "<", "===": "!==", "!==": "===" };
  /** Narrows `s` by `cond` evaluating to `truth`. Only for a condition that writes nothing. */
  const refine = (cond: IrExpr, truth: boolean, s: State): void => {
    if (cond.kind === "toBool") return refine(cond.operand, truth, s);
    if (cond.kind === "unary" && cond.op === "!") return refine(cond.operand, !truth, s);
    if (cond.kind === "logical" && cond.type.kind === "bool" && ((cond.op === "&&" && truth) || (cond.op === "||" && !truth))) {
      refine(cond.left, truth, s); refine(cond.right, truth, s); return;
    }
    if (cond.kind !== "bin" || !(cond.op in flip) || cond.left.type.kind !== "f64" || cond.right.type.kind !== "f64") return;
    // `(x & m) === 0` with x a non-negative integer below 2^t: the bits of m from some j up to t are clear in x, so
    // x < 2^j (`(b1 & 0xc0) === 0` over a byte: b1 < 64).
    const masked = cond.left.kind === "bin" && cond.left.op === "&" && cond.right.kind === "numLit" && cond.right.value === 0 ? cond.left
      : cond.right.kind === "bin" && cond.right.op === "&" && cond.left.kind === "numLit" && cond.left.value === 0 ? cond.right : null;
    if (masked && ((cond.op === "===" && truth) || (cond.op === "!==" && !truth))) {
      const [x, m] = masked.left.kind === "varRef" && masked.right.kind === "numLit" ? [masked.left, masked.right.value]
        : masked.right.kind === "varRef" && masked.left.kind === "numLit" ? [masked.right, masked.left.value] : [null, 0];
      const prev = x ? s.r.get(x.localId) : undefined;
      if (x && prev && prev.min >= 0 && prev.max < 2 ** 31 && Number.isInteger(m) && m > 0 && m < 2 ** 31) {
        let t = 0;
        while (2 ** t <= prev.max) t++;
        let j = t;
        while (j > 0 && (m & (2 ** (j - 1))) !== 0) j--;
        if (j < t) s.r.set(x.localId, { min: prev.min, max: Math.min(prev.max, 2 ** j - 1) });
      }
      return;
    }
    const one = (subject: IrExpr, op: string, other: IrExpr): void => {
      // `x + c op b` is `x op b - c` (both sides are integers in range, so exact).
      let offset = 0, x = subject;
      if (x.kind === "bin" && (x.op === "+" || x.op === "-") && x.left.kind === "varRef" && x.right.kind === "numLit" && Number.isSafeInteger(x.right.value)) {
        offset = x.op === "+" ? x.right.value : -x.right.value; x = x.left;
      }
      if (x.kind !== "varRef" || !s.r.has(x.localId)) return;
      const b = pure(other, s), prev = s.r.get(x.localId)!;
      if (!b) return;
      let { min, max } = prev;
      const bmin = b.min - offset, bmax = b.max - offset;
      if (op === "<") max = Math.min(max, bmax - 1);
      else if (op === "<=") max = Math.min(max, bmax);
      else if (op === ">") min = Math.max(min, bmin + 1);
      else if (op === ">=") min = Math.max(min, bmin);
      else if (op === "===") { min = Math.max(min, bmin); max = Math.min(max, bmax); }
      else return;
      if (min <= max) s.r.set(x.localId, { min, max });
      if (narrowed.has(x.localId) && (op === "<" || op === "<=" || op === "===")) {
        const up = shift(symUp(other, s), (op === "<" ? -1 : 0) - offset);
        const prior = s.u.get(x.localId);
        if (up && (!prior || prior.sym !== up.sym || up.k < prior.k)) s.u.set(x.localId, up);
      }
    };
    const op = truth ? cond.op : negate[cond.op]!;
    one(cond.left, op, cond.right);
    one(cond.right, flip[op]!, cond.left);
  };
  /** Any other expression: it may write no narrowed local; its value is what the function's analysis proves. */
  const opaque = (e: IrExpr, s: State): IntegerRange | null => {
    for (const id of writesIn(e)) if (narrowed.has(id)) { killed.add(id); s.r.set(id, headRange(id)); s.u.delete(id); }
    return ctx.base(e);
  };
  const elementRange = (e: IrExpr & { kind: "bytesIntrinsic" }): IntegerRange | null => {
    const t = e.receiver.type;
    if (t.kind !== "bytes") return null;
    const k = t.elem;
    return k === "u8" || k === "u8c" ? { min: 0, max: 255 } : k === "i8" ? { min: -128, max: 127 } : k === "u16" ? { min: 0, max: 65535 }
      : k === "i16" ? { min: -32768, max: 32767 } : k === "i32" ? INT32 : k === "u32" ? UINT32 : null;
  };

  const ev = (e: IrExpr, s: State): IntegerRange | null => {
    let r: IntegerRange | null = null;
    switch (e.kind) {
      case "numLit": r = Number.isSafeInteger(e.value) && !Object.is(e.value, -0) ? { min: e.value, max: e.value } : null; break;
      case "varRef": r = e.type.kind === "f64" ? local(e.localId, e, s) : null; break;
      case "bin": {
        const a = ev(e.left, s), b = ev(e.right, s);
        if (e.type.kind !== "f64") { r = null; break; }
        if (isBitwiseOp(e.op)) r = bitwiseRange(e.op, a ?? (e.left.kind === "numLit" ? e.left.value : null), b ?? (e.right.kind === "numLit" ? e.right.value : null));
        else r = a && b ? integerArithmeticRange(e.op, a, b) : null;
        break;
      }
      case "unary": {
        const a = ev(e.operand, s);
        if (e.op === "~") r = bitwiseRange("^", a ?? (e.operand.kind === "numLit" ? e.operand.value : null), -1);
        else if (e.op === "-" && a && (a.max < 0 || a.min > 0)) r = { min: -a.max, max: -a.min };
        break;
      }
      case "toBool": ev(e.operand, s); break;
      case "logical": {
        const a = ev(e.left, s);
        const other = copy(s);
        if (e.type.kind === "bool" && writesIn(e.left).size === 0) refine(e.left, e.op === "&&", other);
        const b = ev(e.right, other);
        merge(s, copy(s), other);
        // A numeric `a || b` / `a && b` is one of its operands.
        r = e.type.kind === "f64" && a && b ? union(a, b) : null;
        break;
      }
      case "ternary": {
        ev(e.cond, s);
        const yes = copy(s), no = copy(s);
        if (writesIn(e.cond).size === 0) { refine(e.cond, true, yes); refine(e.cond, false, no); }
        const a = ev(e.then, yes), b = ev(e.else_, no);
        merge(s, yes, no);
        r = e.type.kind === "f64" && a && b ? union(a, b) : null;
        break;
      }
      case "assignExpr": {
        const v = ev(e.value, s), up = symUp(e.value, s);
        write(e.localId, v, up, s);
        r = narrowed.has(e.localId) ? s.r.get(e.localId)! : v;
        break;
      }
      case "incDec": {
        if (e.type.kind !== "f64") { r = opaque(e, s); break; }
        const old = s.r.get(e.localId) ?? ctx.fixed(e.localId), oldUp = s.u.get(e.localId) ?? null;
        const updated = old ? integerArithmeticRange(e.op, old, { min: 1, max: 1 }) : null;
        write(e.localId, updated, shift(oldUp, e.op === "+" ? 1 : -1), s);
        r = e.prefix ? (narrowed.has(e.localId) ? s.r.get(e.localId)! : updated) : old;
        break;
      }
      case "libCall": {
        const args = e.args.map((a) => ev(a, s));
        if (e.fn === "math.imul") r = INT32;
        else if (e.fn === "math.clz32") r = { min: 0, max: 32 };
        else if ((e.fn === "math.min" || e.fn === "math.max") && args.length > 0 && args.every((a) => a)) {
          const k = args as IntegerRange[];
          r = e.fn === "math.min" ? { min: Math.min(...k.map((a) => a.min)), max: Math.min(...k.map((a) => a.max)) }
            : { min: Math.max(...k.map((a) => a.min)), max: Math.max(...k.map((a) => a.max)) };
        } else r = ctx.base(e);
        break;
      }
      case "call": {
        for (const a of e.args) ev(a, s);
        r = meet(ctx.base(e), e.type.kind === "f64" ? ctx.callRange(e) : null);
        break;
      }
      case "bytesIntrinsic": {
        ev(e.receiver, s);
        for (const a of e.args) ev(a, s);
        const t = e.receiver.type;
        if (e.method === "length" && t.kind === "bytes") r = LENGTH;
        else if (e.method === "get" && t.kind === "bytes" && e.args.length === 1 && (access(e, e.receiver, e.args[0]!, s) || ctx.inBounds(e))) r = elementRange(e);
        else r = ctx.base(e);
        break;
      }
      case "arrIntrinsic":
        if (e.method === "length" && e.args.length === 0) { ev(e.receiver, s); r = e.receiver.type.kind === "array" ? LENGTH : ctx.base(e); }
        else r = opaque(e, s);
        break;
      case "strIntrinsic":
        if (e.method === "length" || e.method === "charCodeAt") { ev(e.receiver, s); for (const a of e.args) ev(a, s); r = e.method === "length" ? meet(LENGTH, ctx.base(e)) : ctx.base(e); }
        else r = opaque(e, s);
        break;
      case "seqExpr": {
        // `a[i] ?? d`: an element, or the default. (The read's own temporary may hold undefined: it stays a double.)
        const read = defaultedRead(e);
        if (read === null) { r = opaque(e, s); break; }
        ev(read.receiver, s);
        ev(read.args[0]!, s);
        access(read, read.receiver, read.args[0]!, s);
        for (const id of writesIn(e.stmts)) if (narrowed.has(id)) killed.add(id);
        const missing = copy(s), d = ev((e.result as IrExpr & { kind: "ternary" }).then, missing), element = elementRange(read);
        merge(s, copy(s), missing);
        r = element && d ? union(element, d) : null;
        break;
      }
      case "fieldGet": ev(e.obj, s); r = ctx.base(e); break;
      case "strLit": case "boolLit": r = null; break;
      default: r = opaque(e, s);
    }
    return record(e, meet(r, ctx.base(e)));
  };

  // States at the continue statements that bind to the loop (the update starts from their merge with the body's end).
  const continues: State[] = [];
  /** Returns whether control can fall through the statement. */
  const st = (x: IrStmt, s: State): boolean => {
    switch (x.kind) {
      case "varDecl": if (x.init) { const v = ev(x.init, s); write(x.localId, v, symUp(x.init, s), s); } return true;
      case "assign": { const v = ev(x.value, s); write(x.localId, v, symUp(x.value, s), s); return true; }
      case "exprStmt": ev(x.expr, s); return true;
      case "return": if (x.value) ev(x.value, s); return false;
      case "throw": ev(x.value, s); return false;
      case "break": return false;
      case "continue": continues.push(copy(s)); return false;
      case "bytesSet": {
        ev(x.arr, s); ev(x.index, s);
        if (x.arr.type.kind === "bytes") access(x, x.arr, x.index, s);
        ev(x.value, s);
        return true;
      }
      // A labelled block can be left by a break from anywhere inside it: not followed (the default below).
      case "block": if (!x.labels?.length) return list(x.body, s); break;
      case "if": {
        ev(x.cond, s);
        const yes = copy(s), no = copy(s);
        if (writesIn(x.cond).size === 0) { refine(x.cond, true, yes); refine(x.cond, false, no); }
        const a = list(x.then, yes), b = x.else_ ? list(x.else_, no) : true;
        if (a && b) merge(s, yes, no);
        else if (a) assign(s, yes);
        else if (b) assign(s, no);
        return a || b;
      }
    }
    // Not followed: it may write no narrowed local, and its continues see the state before it.
    for (const id of writesIn(x)) if (narrowed.has(id)) { killed.add(id); s.r.set(id, headRange(id)); s.u.delete(id); }
    let jumps = false;
    walk(x, (v) => { if (v.kind === "continue") jumps = true; });
    if (jumps) continues.push(copy(s));
    return true;
  };
  const list = (body: IrStmt[], s: State): boolean => {
    for (const x of body) if (!st(x, s)) return false;
    return true;
  };

  if (tripShape) {
    // The bound as it stands on entry (no narrowed local has a symbolic bound of its own yet).
    const bound = symUpPure(tripShape.x, { r: new Map([...narrowed].map((id) => [id, headRange(id)])), u: new Map() });
    if (bound) trip = { id: tripShape.id, step: tripShape.step, c: tripShape.c, strict: tripShape.strict, bound };
  }
  const head: State = { r: new Map([...narrowed].map((id) => [id, headRange(id)])), u: new Map() };
  const cond = loop.cond!;
  ev(cond, head);
  const inside = copy(head);
  if (writesIn(cond).size === 0) refine(cond, true, inside);
  let stride: I32Stride | null = null;
  if (strideShape) {
    const bound = symUpPure(strideShape.x, head);
    if (bound && !bound.sym.startsWith("last:")) {
      stride = { id: strideShape.id, step: strideShape.step, c: strideShape.c, strict: strideShape.strict, bound };
      inside.u.set(stride.id, { sym: `last:${stride.id}`, k: 0 });
    }
  }
  if (trip) for (const id of tripShape!.sums.keys()) inside.u.set(id, { sym: `sum:${id}`, k: 0 });
  const through = list(loop.body, inside);
  if (loop.kind === "for" && loop.update) {
    const ends = [...continues, ...(through ? [inside] : [])];
    if (ends.length) {
      const at = copy(ends[0]!);
      for (const other of ends.slice(1)) merge(at, copy(at), other);
      // A narrowed local missing from a merge holds a value in its head range there (induction).
      for (const id of narrowed) if (!at.r.has(id)) at.r.set(id, headRange(id));
      st(loop.update, at);
    }
  }
  const ranges = new Map<IrExpr, IntegerRange>();
  for (const [e, r] of recorded) if (r) ranges.set(e, r);
  const inBounds = new Set<IrExpr | IrStmt>();
  const tests = new Map<string, I32BoundsTest>();
  const receivers = new Map<string, IrExpr>();
  for (const [node, need] of accesses) {
    if (!need) continue;
    inBounds.add(node);
    receivers.set((need.receiver as IrExpr & { kind: "varRef" }).localId, need.receiver);
    const recv = (need.receiver as IrExpr & { kind: "varRef" }).localId, key = `${recv} ${need.up.sym}`;
    if (need.up.sym === "const" && need.up.k < 0) continue;
    // An index bounded by its own array's length less one or more needs no test.
    if (need.up.sym === `length:${recv}` && need.up.k < 0) continue;
    const prior = tests.get(key);
    tests.set(key, { receiver: need.receiver, sym: need.up.sym, k: Math.max(prior?.k ?? -Infinity, need.up.k) });
  }
  return { killed, widened, ranges, inBounds, bounds: [...tests.values()], stride, trip, receivers };
}

/** Whether every read of `id` in `parts` is through ToInt32 (an operand of a bitwise operator, an argument of
 * Math.imul or Math.clz32), and every write a plain assignment (no increment, no declaration). */
function readsOnlyAsInt32(parts: unknown[], id: string): boolean {
  let ok = true;
  const visit = (node: unknown, int32: boolean): void => {
    if (!ok || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const x of node) visit(x, false); return; }
    const v = node as Record<string, unknown> & { kind?: unknown };
    // (A record literal's field and a switch's case are objects without a kind: what they hold is read as it is.)
    if (v.kind === "varRef") { if (v.localId === id && !int32) ok = false; return; }
    if (v.localId === id && v.kind !== "assign" && v.kind !== "assignExpr") { ok = false; return; }
    if (v.kind === "bin" && isBitwiseOp(v.op as string)) { visit(v.left, true); visit(v.right, true); return; }
    if (v.kind === "unary" && v.op === "~") { visit(v.operand, true); return; }
    if (v.kind === "libCall" && (v.fn === "math.imul" || v.fn === "math.clz32")) { for (const a of v.args as unknown[]) visit(a, true); return; }
    for (const [k, c] of Object.entries(v)) if (k !== "type" && k !== "loc") visit(c, false);
  };
  for (const p of parts) visit(p, false);
  return ok;
}
