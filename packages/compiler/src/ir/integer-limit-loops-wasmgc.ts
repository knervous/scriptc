import { BOOL, DYN, F64, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt } from "./ir.js";
import { copyWithFreshLocals } from "./fresh-locals.js";
import { everyStmtList, transformStmt } from "./traverse.js";

/** Integer loop limits (WasmGC backend only; the native backend does not run this pass).
 *
 * A counted loop `for (let i = 0; i < n; i++)` keeps `i` in an i32 when `n` is proven an int32 (the backend's bounded
 * induction): `i + 1 <= n` then never leaves the int32 range. A limit the backend cannot prove (a closure's captured
 * `let side`, a number parameter, a local some write of which is not an integer) leaves the counter a double, and with
 * it every index computed from it: each typed-array access then converts a double index and tests that it is an exact
 * integer, where V8 speculates the int32 it almost always is.
 *
 * This pass finds such loops, outermost first, and runs them behind one test of each local `n` their limits read
 * (`i < n`, `i < n - 1`, `i < w * h`): `n` is an integer in (0, 2^30) (`(n & 0x3fffffff) === n && n !== 0`). When the
 * test holds, a copy of the loop runs in which `n` reads a new local initialized to `n & 0x3fffffff` (the same double,
 * so every result is the loop's own) that the backend types as an i32 with that range; the copy's counters, and the
 * index arithmetic over them, follow. Otherwise the loop runs as it is. Zero is left to the original, so `-0` never
 * reaches the copy.
 *
 * A limit qualifies when the loop never writes it: a parameter or local the loop does not assign, or a boxed (captured)
 * binding when, besides, the loop runs no code of the program's own (runsNoUserCode: numbers, locals, branches, Math
 * and typed-array reads and stores), so no call, getter or coercion can reach a closure that writes it. The counter
 * must start at a non-negative int32 literal and step by one (what the backend's bounded induction takes). A loop
 * holding a closure, class value, try, yield or await, or a labeled statement, is never copied; nor is a loop of more
 * than MAX_LOOP_COST nodes, or past MAX_FUNCTION_COST for one function's copies together.
 *
 * Untyped code (`untypedLimits`) writes the same loop over an untyped limit, usually read in the loop's own header:
 * `for (let i = 0, l = b.length; i < l; i++) a[i] = b[i]`, with `i < l` (or `i !== l` from 0) the untyped comparison, or a
 * comparison with `l` checked as a number. Its test also asks that the limit is a number, and in the copy the limit is that
 * number wherever the loop reads it. Only a tight loop is copied (`tight`): one that does nothing but element accesses,
 * arithmetic, comparisons and branches, where the counter's conversions are much of the work; around a call they are not.
 * SCRIPTC_WASMGC_NO_UNTYPED_LIMIT_LOOPS=1 leaves those loops alone.
 * SCRIPTC_WASMGC_NO_INT_LIMIT_LOOPS=1 turns it off. */
const MAX_LOOP_COST = 1500;
const MAX_FUNCTION_COST = 3000;
/** The copy's limits are below 2^30 (the test `(n & LIMIT_MASK) === n`). */
const LIMIT_MASK = 0x3fffffff;

/** The largest tight loop over an untyped limit that is copied (IR nodes). */
const MAX_UNTYPED_LOOP_COST = 250;

export function versionIntegerLimitLoops(mod: IrModule, untypedLimits = false): IrModule {
  const untyped = untypedLimits && !(typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_UNTYPED_LIMIT_LOOPS"] === "1");
  let changed = false;
  const functions = mod.functions.map((fn) => {
    const next = rewriteFunction(fn, untyped);
    if (next !== fn) changed = true;
    return next;
  });
  return changed ? { ...mod, functions } : mod;
}

type ForStmt = IrStmt & { kind: "for" };

/** Whether running `stmts` can never run code of the program's own (see the header). */
export function runsNoUserCode(stmts: readonly IrStmt[]): boolean {
  return everyStmtList([...stmts], {
    expr: (e) => {
      switch (e.kind) {
        case "numLit": case "boolLit": case "unitLit": case "varRef": case "bin": case "unary": case "incDec":
        case "assignExpr": case "ternary":
          return true;
        case "libCall":
          return e.fn.startsWith("math.") || e.fn.startsWith("bytes.pageNote") || e.fn.startsWith("bytes.pageSync");
        case "bytesIntrinsic":
          return e.method === "get" || e.method === "length" || e.method === "byteLength";
        default:
          return false;
      }
    },
    stmt: (s) =>
      s.kind === "varDecl" || s.kind === "assign" || s.kind === "exprStmt" || s.kind === "if" || s.kind === "while" ||
      s.kind === "for" || s.kind === "block" || s.kind === "break" || s.kind === "continue" || s.kind === "bytesSet",
  });
}

/** Whether the backend takes a copy of the loop as it is: no closure, class value, try, yield or await (keyed by site),
 * no label (one name for two loops). */
function copyable(stmts: readonly IrStmt[]): boolean {
  return everyStmtList([...stmts], {
    expr: (e) => e.kind !== "closure" && e.kind !== "classRef" && e.kind !== "yieldExpr" && e.kind !== "awaitExpr" && e.kind !== "awaitUnionExpr",
    stmt: (s) => s.kind !== "tryCatch" && !((s as { labels?: string[] }).labels?.length) && !((s.kind === "break" || s.kind === "continue") && (s as { label?: string }).label),
  });
}

function nodeCount(stmts: readonly IrStmt[]): number {
  let count = 0;
  everyStmtList([...stmts], { expr: () => (count++, true), stmt: () => (count++, true) });
  return count;
}

/** The locals `stmts` write. */
function writtenIn(stmts: readonly IrStmt[]): Set<string> {
  const out = new Set<string>();
  everyStmtList([...stmts], {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") out.add(e.localId); return true; },
    stmt: (s) => { if ((s.kind === "assign" || s.kind === "varDecl" || s.kind === "forOf") && typeof s.localId === "string") out.add(s.localId); return true; },
  });
  return out;
}

/** An expression the backend proves an int32 on its own (a non-negative int32 literal, a bitwise result, a length). */
function integerWrite(e: IrExpr | null): boolean {
  if (e === null) return true;
  if (e.kind === "numLit") return Number.isInteger(e.value) && Math.abs(e.value) < 2 ** 31 && !Object.is(e.value, -0);
  if (e.kind === "bin") return e.op === "|" || e.op === "&" || e.op === "^" || e.op === "<<" || e.op === ">>";
  return (e.kind === "bytesIntrinsic" || e.kind === "arrIntrinsic") && e.method === "length";
}

/** The number locals a limit expression reads, when it is built from them, int32 literals and `+ - * |`; else null. */
function limitLocals(e: IrExpr, out: Set<string>): boolean {
  if (e.kind === "varRef") return out.add(e.localId), true;
  if (e.kind === "numLit") return Number.isInteger(e.value) && Math.abs(e.value) < 2 ** 31;
  return e.kind === "bin" && (e.op === "+" || e.op === "-" || e.op === "*" || e.op === "|") && limitLocals(e.left, out) && limitLocals(e.right, out);
}

/** The counter of `loop` when it starts at a non-negative int32 literal, is tested `counter < limit` and steps by one
 * (the backend's bounded induction), with the locals its limit reads. */
function countedLimit(loop: ForStmt): { counter: string; limits: Set<string> } | null {
  const init = loop.init, cond = loop.cond, update = loop.update;
  if (init?.kind !== "varDecl" || init.init?.kind !== "numLit" || !Number.isInteger(init.init.value) || init.init.value < 0 || init.init.value >= 2 ** 31) return null;
  const counter = init.localId;
  if (cond?.kind !== "bin" || cond.op !== "<" || cond.left.kind !== "varRef" || cond.left.localId !== counter) return null;
  if (update?.kind !== "assign" || update.localId !== counter || update.value.kind !== "bin" || update.value.op !== "+" ||
    update.value.left.kind !== "varRef" || update.value.left.localId !== counter || update.value.right.kind !== "numLit" || update.value.right.value !== 1) return null;
  const limits = new Set<string>();
  if (!limitLocals(cond.right, limits) || limits.has(counter)) return null;
  return { counter, limits };
}

interface Facts {
  fn: IrFunction;
  locals: ReadonlyMap<string, IrLocal>;
  /** Locals every write of which the backend proves an int32 already: their loops need no copy. */
  integer: ReadonlySet<string>;
  used: Set<string>;
  added: IrLocal[];
  budget: number;
}

const UNTYPED_ELEMENT = /^%dyn\.class\.index\.(get|getOptional|set)$/;
/** Whether `stmts` only read and write elements, compute, compare and branch, with at least one element access. */
function tight(stmts: readonly IrStmt[]): boolean {
  let elements = 0;
  return everyStmtList([...stmts], {
    expr: (e) => {
      switch (e.kind) {
        case "numLit": case "boolLit": case "unitLit": case "strLit": case "varRef": case "bin": case "unary": case "toBool": case "logical": case "ternary":
        case "dynFrom": case "dynTest": case "dynScalarEq": case "seqExpr": case "assignExpr": case "incDec":
          return true;
        case "dynCheck":
          return e.type.kind === "f64";
        case "libCall":
          return e.fn === "dyn.add" || e.fn === "dyn.arithmetic" || e.fn === "dyn.compare" || e.fn === "dyn.bitwise" || e.fn.startsWith("math.");
        case "call":
          return UNTYPED_ELEMENT.test(e.callee) && ++elements > 0;
        default:
          return false;
      }
    },
    stmt: (s) =>
      s.kind === "varDecl" || s.kind === "assign" || s.kind === "exprStmt" || s.kind === "if" || s.kind === "block" || s.kind === "break" ||
      s.kind === "continue" || s.kind === "return",
  }) && elements > 0;
}

/** Limits up to this take the loop as it is: the test and the way into the copy cost more than so few steps gain (a list of
 * 8 built by index took 9.1 ns an element in the copy, 7.7 in the loop). */
const SHORT_LOOP = 8;

/** `loop` over an untyped limit behind the test that the limit is a number and an int32 in (8, 2^30), or null. */
function versionUntypedLoop(loop: ForStmt, facts: Facts): IrStmt | null {
  // The header: the counter's literal and, evaluated before the loop just as well, the declarations beside it.
  const decls = loop.init?.kind === "block" ? loop.init.body : loop.init ? [loop.init] : [];
  const isCounter = (d: IrStmt): boolean => d.kind === "varDecl" && d.init?.kind === "numLit" && facts.locals.get(d.localId)?.type.kind === "f64";
  const update = loop.update;
  if (update?.kind !== "assign" || update.value.kind !== "bin" || update.value.op !== "+" || update.value.left.kind !== "varRef" || update.value.left.localId !== update.localId ||
    update.value.right.kind !== "numLit" || update.value.right.value !== 1) return null;
  const counter = update.localId, start = decls.find((d) => d.kind === "varDecl" && d.localId === counter);
  if (!start || !isCounter(start) || !decls.every((d) => d.kind === "varDecl")) return null;
  const from = ((start as IrStmt & { kind: "varDecl" }).init as IrExpr & { kind: "numLit" }).value;
  if (!Number.isInteger(from) || from < 0 || Object.is(from, -0) || from >= 2 ** 30) return null;
  // `i < l`, untyped or against the limit checked as a number, and `i !== l` counting from 0.
  const isI = (e: IrExpr): boolean => (e.kind === "dynFrom" ? e.value : e).kind === "varRef" && ((e.kind === "dynFrom" ? e.value : e) as { localId?: string }).localId === counter;
  const limitOf = (e: IrExpr): string | null => {
    const v = e.kind === "dynCheck" && e.type.kind === "f64" ? e.value : e;
    return v.kind === "varRef" && v.type.kind === "dyn" ? v.localId : null;
  };
  const c = loop.cond;
  const limit = c?.kind === "libCall" && c.fn === "dyn.compare" && c.args[2]?.kind === "strLit" && c.args[2].value === "<" && isI(c.args[0]!) ? limitOf(c.args[1]!)
    : c?.kind === "bin" && c.op === "<" && isI(c.left) ? limitOf(c.right)
    : c?.kind === "dynScalarEq" && c.negated && from === 0 && isI(c.left) ? limitOf(c.right) : null;
  const local = limit === null ? undefined : facts.locals.get(limit);
  if (limit === null || !local || local.boxed || local.tdz || facts.locals.get(counter)?.boxed) return null;
  const others = decls.filter((d) => d !== start);
  const region: ForStmt = { ...loop, init: start };
  if (others.some((d) => JSON.stringify(d).includes(`"localId":${JSON.stringify(counter)}`))) return null;
  const written = writtenIn([region]);
  if (written.has(limit) || writtenIn(region.body).has(counter) || !tight(region.body) || !copyable([region])) return null;
  const cost = nodeCount([region]);
  if (cost > MAX_UNTYPED_LOOP_COST || cost > facts.budget) return null;
  facts.budget -= cost;

  const loc = loop.loc;
  const ref = (id: string, type: typeof DYN | typeof F64): IrExpr => ({ kind: "varRef", localId: id, type, loc });
  const num = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
  const number: IrExpr = { kind: "dynCheck", value: ref(limit, DYN), type: F64, loc };
  const masked: IrExpr = { kind: "bin", op: "&", left: number, right: num(LIMIT_MASK), type: F64, loc };
  const and = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "logical", op: "&&", left, right, type: BOOL, loc });
  const cond = and({ kind: "dynTest", test: "number", value: ref(limit, DYN), type: BOOL, loc },
    and({ kind: "bin", op: "===", left: masked, right: number, type: BOOL, loc }, { kind: "bin", op: ">", left: number, right: num(SHORT_LOOP), type: BOOL, loc }));
  const { copy, added } = copyWithFreshLocals(facts.fn.body, [region], facts.locals, facts.used, "$il");
  facts.added.push(...added);
  let fresh = `${limit}$int`, n = 0;
  while (facts.used.has(fresh)) fresh = `${limit}$int${++n}`;
  facts.used.add(fresh);
  facts.added.push({ id: fresh, name: local.name, type: F64, mutable: false });
  const copied = copy[0] as ForStmt, held = ref(fresh, F64);
  const typed: ForStmt = { ...copied, cond: { kind: "bin", op: "<", left: ref((copied.init as IrStmt & { kind: "varDecl" }).localId, F64), right: held, type: BOOL, loc } };
  // The limit elsewhere in the loop: the number, as an untyped value where it is read as one.
  const isHeld = (e: IrExpr): boolean => e.kind === "dynFrom" && e.value.kind === "varRef" && e.value.localId === fresh;
  const fast = transformStmt(typed, { stmt: (x) => x, expr: (e) => e.kind === "varRef" && e.localId === limit ? { kind: "dynFrom", value: held, type: DYN, loc: e.loc }
    : e.kind === "dynCheck" && e.type.kind === "f64" && isHeld(e.value) ? held : e });
  const versioned: IrStmt = { kind: "if", cond, then: [{ kind: "varDecl", localId: fresh, init: masked, loc }, fast], else_: [region], loc };
  return others.length ? { kind: "block", body: [...others, versioned], loc } : versioned;
}

function rewriteFunction(fn: IrFunction, untyped: boolean): IrFunction {
  if (fn.async || fn.generator || fn.paramModes?.includes("arguments")) return fn;
  const locals = new Map(fn.locals.map((l) => [l.id, l]));
  // Plain locals whose every write is an integer the backend proves: their loops are typed already.
  const writes = new Map<string, (IrExpr | null)[]>();
  const push = (id: string, e: IrExpr | null) => { let w = writes.get(id); if (!w) writes.set(id, (w = [])); w.push(e); };
  everyStmtList(fn.body, {
    expr: (e) => { if (e.kind === "assignExpr") push(e.localId, e.value); else if (e.kind === "incDec") push(e.localId, { kind: "unitLit", unit: "undefined", type: F64, loc: e.loc }); return true; },
    stmt: (s) => { if (s.kind === "varDecl") push(s.localId, s.init); else if (s.kind === "assign") push(s.localId, s.value); return true; },
  });
  const params = new Set(fn.params.map((p) => p.localId));
  const integer = new Set<string>();
  for (const l of fn.locals) if (!l.boxed && !params.has(l.id) && (writes.get(l.id) ?? []).length > 0 && writes.get(l.id)!.every(integerWrite)) integer.add(l.id);
  const facts: Facts = { fn, locals, integer, used: new Set(fn.locals.map((l) => l.id)), added: [], budget: MAX_FUNCTION_COST };
  let changed = false;
  const list = (stmts: IrStmt[]): IrStmt[] => {
    let out: IrStmt[] | null = null;
    stmts.forEach((s, k) => {
      const next = s.kind === "for" ? versionLoop(s, facts) ?? (untyped ? versionUntypedLoop(s, facts) : null) ?? descend(s) : descend(s);
      if (next !== s) { out ??= stmts.slice(0, k); changed = true; }
      out?.push(next);
    });
    return out ?? stmts;
  };
  const descend = (s: IrStmt): IrStmt => {
    switch (s.kind) {
      case "if": { const then = list(s.then), else_ = s.else_ === null ? null : list(s.else_); return then === s.then && else_ === s.else_ ? s : { ...s, then, else_ }; }
      case "block": { const body = list(s.body); return body === s.body ? s : { ...s, body }; }
      case "for": case "while": case "doWhile": case "forOf": { const body = list(s.body); return body === s.body ? s : { ...s, body } as IrStmt; }
      default: return s;
    }
  };
  const body = list(fn.body);
  if (!changed) return fn;
  return { ...fn, body, locals: [...fn.locals, ...facts.added] };
}

/** `loop` behind the int32 test of the limits its counted loops (itself and those inside it) share, or null. */
function versionLoop(loop: ForStmt, facts: Facts): IrStmt | null {
  if (typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_INT_LIMIT_LOOPS"] === "1") return null;
  const region = [loop];
  const loops: ForStmt[] = [];
  everyStmtList(region, { expr: () => true, stmt: (s) => { if (s.kind === "for") loops.push(s); return true; } });
  const written = writtenIn(region);
  let pure: boolean | null = null;
  const limits = new Set<string>();
  for (const l of loops) {
    const c = countedLimit(l);
    if (c === null) continue;
    for (const id of c.limits) {
      const local = facts.locals.get(id);
      if (local === undefined || local.type.kind !== "f64" || local.tdz || written.has(id) || facts.integer.has(id)) continue;
      if (local.boxed && !(pure ??= runsNoUserCode(region))) continue;
      limits.add(id);
    }
  }
  if (limits.size === 0 || !copyable(region)) return null;
  const cost = nodeCount(region);
  if (cost > MAX_LOOP_COST || cost > facts.budget) return null;
  facts.budget -= cost;

  const loc = loop.loc;
  const ref = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: F64, loc });
  const num = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
  const bin = (op: "===" | "!==" | "&", left: IrExpr, right: IrExpr): IrExpr => ({ kind: "bin", op, left, right, type: op === "&" ? F64 : BOOL, loc });
  // The copy's own locals take fresh ids, so the backend types them from the copy's writes alone.
  const { copy, added } = copyWithFreshLocals(facts.fn.body, region, facts.locals, facts.used, "$il");
  facts.added.push(...added);
  const ints = new Map<string, string>();
  const decls: IrStmt[] = [];
  const tests: IrExpr[] = [];
  for (const id of limits) {
    const local = facts.locals.get(id)!;
    let fresh = `${id}$int`, n = 0;
    while (facts.used.has(fresh)) fresh = `${id}$int${++n}`;
    facts.used.add(fresh);
    facts.added.push({ id: fresh, name: local.name, type: F64, mutable: false });
    ints.set(id, fresh);
    // n in (0, 2^30): the copy's ranges then hold sums like `n - 1` and `n + n` in the int32 range too.
    tests.push(bin("===", bin("&", ref(id), num(LIMIT_MASK)), ref(id)), bin("!==", ref(id), num(0)));
    decls.push({ kind: "varDecl", localId: fresh, init: bin("&", ref(id), num(LIMIT_MASK)), loc });
  }
  const read = (e: IrExpr): IrExpr => (e.kind === "varRef" && ints.has(e.localId) ? { ...e, localId: ints.get(e.localId)! } : e);
  const fast = copy.map((s) => transformStmt(s, { expr: read, stmt: (x) => x }));
  const cond = tests.reduce((all, test): IrExpr => ({ kind: "logical", op: "&&", left: all, right: test, type: BOOL, loc }));
  return { kind: "if", cond, then: [...decls, ...fast], else_: [loop], loc };
}
