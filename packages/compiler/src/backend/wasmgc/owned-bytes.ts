/* Owned typed arrays (on by default; SCRIPTW_OWNED_BYTES=0 turns them off, =check looks for wrong frees and leaks: emitter.ts OWNED_CHECK).
 *
 * In the WasmGC backend a typed array's elements live in linear memory, and the host's FinalizationRegistry frees them
 * when V8 collects the small $Bytes struct that owns them (bytes.ts). V8 has little reason to collect a small struct
 * soon, so memory that is long dead stays allocated, and a program that makes typed arrays at a rate can run out.
 *
 * This pass finds the typed arrays one function invocation holds alone, as the Rust emitter's ownership model would:
 * - a local whose every value was made for it (a `new`, a copying method, or a call of a function whose result is made for
 *   its caller) and whose reads all only borrow it: an element access, a copy from it, a call whose callee does not keep that
 *   parameter. Such a value cannot be reached once the local is overwritten or the function returns, so the emitter frees it
 *   then, and on a throw (a catch-all around the function body frees and rethrows);
 * - a temporary, made and only borrowed within one expression (`a.set(new Float32Array(b))`): freed once that expression is
 *   evaluated.
 *
 * A value is followed where it goes: into a view of it, a union, a conditional's result, a record's field or a list's element
 * and out again, another local, a call that hands its argument back. So a record or a list of arrays made for one local is
 * freed with it, every array in it.
 *
 * Registering an array with the finalizer costs far more than allocating it, so an array freed on every path is never
 * registered: a mark in the array says so (bytes.ts ownUntracked), and freeing one without the mark does nothing. That makes
 * it safe for a value to have a registered array in it (one of a module variable's, in a record made here), but nothing
 * protects an array freed while something still reads it: that is what this analysis must rule out.
 *
 * Functions get a summary for each parameter (kept, handed back, or neither) and one for the result (made for the caller),
 * each a fixpoint over the call graph. Anything not on the lists below counts as keeping the value.
 *
 * Pure function of the IR, so tools can run it on a lowered module without the backend. */
import type { IrExpr, IrFunction, IrModule, IrStmt, IrType } from "../../ir/ir.js";
import { mapExprChildren, mapStmtChildren } from "../../ir/traverse.js";

type Node = (IrExpr | IrStmt) & { kind: string; [field: string]: unknown };

/** Methods whose receiver is only read, or written in place, and whose result does not alias it. */
const RECEIVER_BORROWS = new Set([
  "length", "byteLength", "byteOffset", "get", "slice", "sortNumeric", "sortCompare", "toReversed", "with", "join", "toArray",
  "setFrom", "setFromDyn", "toString", "toStringVar", "readNum", "writeNum", "readNumVar", "writeNumVar", "equals", "compareBuf",
  "indexOf", "lastIndexOf", "includes", "indexOfNum", "lastIndexOfNum", "includesNum", "indexOfElem", "lastIndexOfElem",
  "includesElem", "copy", "writeStr",
]);
/** Methods that return their receiver (+1): a borrow only where the result is dropped. */
const RECEIVER_RETURNED = new Set(["copyWithin", "fill", "fillNum", "fillStr", "fillElem", "swap16", "swap32", "swap64"]);
/** Methods that take a typed array argument and only read or write it. */
const ARGUMENT_BORROWS = new Set(["setFrom", "equals", "compareBuf", "indexOf", "lastIndexOf", "includes", "fill", "copy"]);
/** Methods whose result is a fresh copy. */
const FRESH_METHODS = new Set(["slice", "toReversed", "with"]);
/** DataView's reads and writes. */
const DATA_VIEW_ACCESS = /^dv[GS]et/;
/** Library calls that only read or write the elements of a typed array they are given. The passing on of writes to a page's array
 * (ir/page-array-writes-wasmgc.ts) keeps the copy of a page's array until the loop's flush: none that is freed here is one. */
const LIBRARY_BORROWS = /^(bytes\.(page|isPageCopy)|text\.decode|atomics\.(?!wait))/;
/** `new X(x.buffer, …)` and `new DataView(x.buffer, …)`: a view of the first argument. */
const VIEW_CALL = /^arrayBuffer\.view/;
/** Tests, whose result says something about the value and holds nothing of it. */
const TESTS = new Set(["toBool", "unionIsTag", "unionEq"]);

/** Expressions that cannot throw. */
const QUIET_LEAVES = new Set(["numLit", "strLit", "boolLit", "unitLit", "varRef"]);

/** IR statement kinds (a temporary whose consumer is one is not freed early). */
const STATEMENTS = new Set(["varDecl", "assign", "exprStmt", "if", "while", "doWhile", "arraySet", "arraySetUndefined", "arrayDelete",
  "bytesSet", "return", "genBindBarrier", "recordSet", "recordKeyDelete", "break", "continue", "block", "throw", "rethrow", "tryCatch",
  "fieldSet", "runtimeFence", "labeled", "switch", "for", "forOf", "forIn"]);

/** `new X(n)`, `new X()`, `new X(otherTypedArray)` or `new X(numbers)`: a new owner of new storage (bytes.ts construct). */
function isNewOwner(e: Node): boolean {
  if (e.kind !== "bytesNew" || e.from) return false;
  const source = e.source as (IrExpr & { type: { kind: string; elem?: { kind: string } } }) | null;
  if (source === null) return true;
  if (source.kind === "bytesIntrinsic") return false;
  return source.type.kind === "f64" || source.type.kind === "bytes" || (source.type.kind === "array" && source.type.elem?.kind === "f64");
}

interface LiteralField { name: string; value: IrExpr; overflow?: true; drop?: true }

const isNode = (x: unknown): x is Node => !!x && typeof x === "object" && typeof (x as { kind?: unknown }).kind === "string";

/** Every node under `x` with its parent, the parent's field that holds it, and the grandparent. A record literal's fields, a
 * switch's cases and other lists of plain objects that hold nodes count as the node they are in. */
function walk(x: unknown, visit: (n: Node, parent: Node | null, field: string, grand: Node | null) => void, parent: Node | null = null, field = "", grand: Node | null = null): void {
  if (Array.isArray(x)) { for (const y of x) walk(y, visit, parent, field, grand); return; }
  if (!x || typeof x !== "object") return;
  if (!isNode(x)) { for (const k in x) if (k !== "loc" && k !== "type") walk((x as Record<string, unknown>)[k], visit, parent, field, grand); return; }
  visit(x, parent, field, grand);
  for (const k in x) {
    if (k === "loc" || k === "type") continue;
    const v = x[k];
    if (v && typeof v === "object") walk(v, visit, x, k, parent);
  }
}

/** How a value is used, as a set. No bit: it is only read or written in place. RETURNED: the function's result is it, or a view of
 * it. KEEPS: something may hold it after the call. HELD: a local holds it, or a view of it, for a while. */
export type Use = number;
export const RETURNED = 1, KEEPS = 2, HELD = 4;
/** What a function does with a parameter: nothing that outlasts the call, its result is the argument or a view of it, or it may keep it. */
export type ParameterUse = "borrows" | "returns" | "keeps";
/** What becomes of a typed array the program makes (census). */
export type Fate = "freed" | "temporary" | "returned" | "field" | "view" | "kept-by-call" | "array-or-record" | "page" | "closure" | "other";

export interface OwnedBytes {
  /** Per function: the locals that hold what was made for them alone until the function is done with it. */
  locals: Map<string, Set<string>>;
  /** Functions whose result is made for the caller: nothing else holds the typed arrays in it. */
  fresh: Set<string>;
  /** Per function and parameter index: what the callee does with a typed array passed there. */
  parameters: Map<string, ParameterUse[]>;
  /** Every typed-array creation site, by what becomes of it. */
  fates: Map<Fate, number>;
  /** Fresh typed arrays made and only borrowed within one expression, by the expression that is done with them once
   * it is evaluated (a call whose callee does not keep the argument, `a.set(…)`, a copy). */
  temporaries: Map<IrExpr, IrExpr[]>;
  /** The expressions that make an array this program always frees itself, which the emitter leaves unregistered. */
  untracked: Set<IrExpr>;
  /** Per function: the locals to free before each write, at every return and on a throw. */
  untrackedLocals: Map<string, Set<string>>;
  /** Per fresh-result function: the locals whose arrays it returns. */
  returned: Map<string, Set<string>>;
  /** Per return of a function that hands its result over: the locals whose arrays go with it, which it does not free. False: only if
   * the result is that very array. */
  moves: Map<IrStmt, Map<string, boolean>>;
  /** Per record or list literal of such an array: the expressions in it that make one, which nothing holds before the literal is complete. */
  parts: Map<IrExpr, IrExpr[]>;
  /** Whether a value of this type can be a typed array or have one in it. */
  holds: (t: IrType) => boolean;
  /** The expressions the typed arrays in a value come from. */
  leaves: (e: IrExpr, every: (leaf: IrExpr) => boolean) => boolean;
}

/** `handing`: the functions whose result, always a fresh array, is unregistered: their callers free it (handOver). */
export function ownedBytes(module: IrModule, handing: ReadonlySet<string> = new Set()): OwnedBytes {
  const functions = new Map<string, IrFunction>(module.functions.map(f => [f.name, f]));
  const unions = new Map(module.unions?.map(u => [u.id, u]));
  const isBytes = (t: { kind: string } | undefined) => t?.kind === "bytes";
  /** Whether a value of type `t` can be a typed array or have one in it: one, a union with one among its arms, a record with one in a
   * field, a list of them. (A record that also takes keys of its own is not followed: they live in a map.) */
  const holding = new Set<string>();
  const holds = (t: IrType | undefined): boolean => !!t && (t.kind === "bytes" || (t.kind === "array" ? holds(t.elem) : t.kind === "union" ? holding.has(t.unionId) : t.kind === "record" && holding.has(t.shapeId)));
  for (let size = -1; size !== holding.size;) {
    size = holding.size;
    for (const u of module.unions ?? []) if (u.arms.some(a => holds(a as IrType))) holding.add(u.id);
    for (const r of module.records ?? []) if (!r.indexValue && r.fields.some(f => holds(f.type as IrType))) holding.add(r.id);
  }
  const parameters = new Map<string, ParameterUse[]>();
  for (const f of module.functions) parameters.set(f.name, f.params.map(() => "borrows"));
  const fresh = new Set<string>();
  const skip = (f: IrFunction) => !!(f.async || f.generator);

  /** One function's body indexed: where each node sits (its parent and the parent's field; more than one place where a
   * pass that copied code, a loop's fast and general version, shares nodes between the copies), each local's reads and
   * value-giving writes, the locals anything else names (a loop's variable, a closure), and its locals by id. An assignment inside an
   * expression writes its local and is a read of the new value. */
  interface Place { parent: Node; field: string }
  interface Body { parents: Map<Node, Place[]>; reads: Map<string, Node[]>; writes: Map<string, Node[]>; named: Set<string>; chains: Map<string, Node[]>; locals: Map<string, IrFunction["locals"][number]> }
  const bodies = new Map<IrFunction, Body>();
  const bodyOf = (f: IrFunction): Body => {
    let b = bodies.get(f);
    if (b) return b;
    b = { parents: new Map(), reads: new Map(), writes: new Map(), named: new Set(), chains: new Map(), locals: new Map(f.locals.map(l => [l.id, l])) };
    const { parents, reads, writes, named, chains } = b;
    const push = (m: Map<string, Node[]>, id: string, n: Node) => { const list = m.get(id); if (list) list.push(n); else m.set(id, [n]); };
    walk(f.body, (n, parent, field) => {
      if (parent) { const places = parents.get(n); if (!places) parents.set(n, [{ parent, field }]); else if (!places.some(p => p.parent === parent && p.field === field)) places.push({ parent, field }); }
      if (n.kind === "varRef") push(reads, n.localId as string, n);
      else if (n.kind === "chainRecv") push(chains, n.id as string, n);
      // `let x;` gives no value: only writes with one count.
      else if (n.kind === "assign" || n.kind === "varDecl") { if (n.kind === "assign" || n.init !== null) push(writes, n.localId as string, n); }
      else if (n.kind === "assignExpr") { push(writes, n.localId as string, n); push(reads, n.localId as string, n); }
    });
    const names = (x: unknown): void => {
      if (typeof x === "string") { if (b!.locals.has(x)) named.add(x); return; }
      if (!x || typeof x !== "object") return;
      if (Array.isArray(x)) { for (const y of x) names(y); return; }
      const plain = (x as Node).kind === "varRef" || (x as Node).kind === "varDecl" || (x as Node).kind === "assign" || (x as Node).kind === "assignExpr";
      for (const k in x) if (k !== "loc" && k !== "type" && !(plain && k === "localId")) names((x as Record<string, unknown>)[k]);
    };
    if (f.locals.some(l => holds(l.type))) names(f.body);
    bodies.set(f, b);
    return b;
  };
  const LOOPS = new Set(["while", "doWhile", "for", "forOf", "forIn", "loop"]);
  /** Whether the statement `n` can run more than once in one call (it sits in a loop). */
  const inLoop = (n: Node, body: Body): boolean => {
    return (body.parents.get(n) ?? []).some(at => LOOPS.has(at.parent.kind) || inLoop(at.parent, body));
  };
  /** Whether the local `id` is declared once, with its value, and read only after that in the same statement list: whatever reads
   * it sees the value of the iteration it is in. */
  const scoped = (id: string, body: Body): boolean => {
    const writes = body.writes.get(id) ?? [], declared = writes[0], at = declared ? body.parents.get(declared) : undefined;
    if (writes.length !== 1 || declared!.kind !== "varDecl" || body.named.has(id) || at?.length !== 1) return false;
    const { parent, field } = at[0]!, list = parent[field], from = Array.isArray(list) ? list.indexOf(declared) : -1;
    if (!Array.isArray(list) || from < 0) return false;
    const after = (n: Node): boolean => (body.parents.get(n) ?? []).every(p => p.parent === parent ? (p.field === field ? list.indexOf(n) > from : p.field === "result") : after(p.parent)) && body.parents.has(n);
    return (body.reads.get(id) ?? []).every(after);
  };

  /** Whether nothing else in the whole expression around the assignment `w` (`(a = new Float32Array(n)).length`) names its local, but for the
   * value it assigns: an operand read before it (`f(a, a = …)`) would still be the array the assignment replaces and frees. */
  const replacesAlone = (w: Node, body: Body): boolean => {
    const id = w.localId, named = (x: Node): number => { let n = 0; walk(x, y => { if (y.localId === id) n++; }); return n; };
    let outer = w;
    for (let at = body.parents.get(w); ; at = body.parents.get(at[0]!.parent)) {
      if (!at?.length) break;
      if (at.length > 1) return false;
      if (!STATEMENTS.has(at[0]!.parent.kind)) outer = at[0]!.parent;
    }
    return named(outer) === 1 + named(w.value as Node);
  };

  /** Where the value of `n` goes on to: the node at `at` is that value again, a view of it, a record or list with it, or what one had in it. */
  const passesOn = (n: Node, { parent, field }: Place, f: IrFunction): boolean => {
    switch (parent.kind) {
      case "unionWrap": return field === "value";
      case "unionNarrow": return field === "value" && holds(unions.get(parent.unionId as string)?.arms[parent.tag as number]);
      case "ternary": return field === "then" || field === "else_";
      case "nullish": case "logical": return field === "left" || field === "right";
      case "seqExpr": return field === "result";
      // `a?.b`: what `a` holds comes out if the member read from it does.
      case "optChain": return field === "body" || (field === "receiver" && (bodyOf(f).chains.get(parent.id as string) ?? []).some(r => comesOut(r, parent, f)));
      case "recordLit": return holds(parent.type as IrType) && !(parent.fields as LiteralField[]).some(l => l.value === (n as unknown) && (l.drop || l.overflow));
      case "arrayLit": return field === "elems" && holds(parent.type as IrType) && !(parent.spreads as number[] | undefined)?.length;
      case "recordGet": return field === "obj" && holds(parent.type as IrType);
      case "unionDisc": return field === "value" && holds(parent.type as IrType);
      case "arrayGet": return field === "arr" && holds(parent.type as IrType);
      case "assignExpr": return field === "value";
      case "bytesIntrinsic": {
        if (field !== "receiver") return false;
        const method = parent.method as string;
        // `x.buffer` goes on only into a view of it, which the backend makes from `x` itself (bytes.ts view): the buffer as a value
        // of its own would be kept with `x`.
        if (method === "buffer") return (bodyOf(f).parents.get(parent) ?? []).every(up =>
          up.parent.kind === "libCall" ? VIEW_CALL.test(up.parent.fn as string) && (up.parent.args as unknown[])[0] === parent : up.parent.kind === "bytesNew");
        return method === "subarray" || RECEIVER_RETURNED.has(method);
      }
      case "libCall": return field === "args" && VIEW_CALL.test(parent.fn as string) && (parent.args as unknown[])[0] === n;
      case "bytesNew": return field === "source" && n.kind === "bytesIntrinsic" && n.method === "buffer";
      case "call": return parameterUse(n, parent, field) === "returns";
      default: return false;
    }
  };
  /** Whether the value of `n`, inside the body of the optional chain `chain`, is (or is in) the chain's own result. */
  const comesOut = (n: Node, chain: Node, f: IrFunction): boolean =>
    (bodyOf(f).parents.get(n) ?? []).some(at => at.parent === chain ? at.field === "body" : passesOn(n, at, f) && comesOut(at.parent, chain, f));
  /** What the callee of `call` does with its argument `n`. */
  const parameterUse = (n: Node, call: Node, field: string): ParameterUse => {
    const callee = functions.get(call.callee as string), args = call.args as unknown as Node[];
    // More arguments than parameters (a rest parameter, `arguments`): keeps.
    if (field !== "args" || !callee || skip(callee) || args.length > callee.params.length) return "keeps";
    const uses = parameters.get(callee.name)!, at = args.flatMap((a, i) => (a === n ? [uses[i]!] : []));
    return !at.length || at.includes("keeps") ? "keeps" : at.includes("returns") ? "returns" : "borrows";
  };
  /** How the value of node `n` (a typed array, or something that may be one) is used in function `f`, wherever it goes. `held`
   * collects the locals that hold it, or a view of it. */
  const useOf = (n: Node, f: IrFunction, held: Set<string>): Use => {
    const places = bodyOf(f).parents.get(n);
    if (!places?.length) return KEEPS;
    let use = 0;
    for (const at of places) { use |= useAt(n, at, f, held); if (use & KEEPS) return KEEPS; }
    return use;
  };
  const intoLocal = (id: string, f: IrFunction, held: Set<string>): Use => {
    const body = bodyOf(f), l = body.locals.get(id);
    // A captured local lives in a box; one with a type that cannot say it holds a typed array (an untyped one) is not followed.
    if (!l || l.boxed || !holds(l.type)) return KEEPS;
    if (held.has(id)) return HELD;
    held.add(id);
    let use: Use = HELD;
    for (const r of body.reads.get(id) ?? []) { use |= useOf(r, f, held); if (use & KEEPS) return KEEPS; }
    return use;
  };
  const useAt = (n: Node, at: Place, f: IrFunction, held: Set<string>): Use => {
    const { parent, field } = at;
    if (parent.kind === "optChain" && field === "receiver") return (bodyOf(f).chains.get(parent.id as string) ?? []).reduce((use, r) => use | useOf(r, f, held), 0);
    if (passesOn(n, at, f)) return useOf(parent, f, held) | (parent.kind === "assignExpr" ? intoLocal(parent.localId as string, f, held) : 0);
    if (TESTS.has(parent.kind)) return 0;
    switch (parent.kind) {
      // Narrowed to an arm that is no typed array (the numbers of a `number[] | Float32Array`): the value is something else there.
      case "unionNarrow": return 0;
      // A field or an element that is no typed array and has none in it.
      case "recordGet": case "unionDisc": case "arrayGet": case "recordHas": case "arrayHas": case "arrayState": return 0;
      case "arrIntrinsic": return field === "receiver" && parent.method === "length" ? 0 : KEEPS;
      case "varDecl": return field === "init" ? intoLocal(parent.localId as string, f, held) : KEEPS;
      case "assign": return field === "value" ? intoLocal(parent.localId as string, f, held) : KEEPS;
      case "exprStmt": return 0;
      case "bin": return (parent.type as { kind: string }).kind === "bool" ? 0 : KEEPS;
      case "bytesSet": return field === "arr" ? 0 : KEEPS;
      case "bytesNew": return field === "source" ? 0 : KEEPS;
      case "bytesIntrinsic": {
        const method = parent.method as string;
        if (field === "receiver") return RECEIVER_BORROWS.has(method) || DATA_VIEW_ACCESS.test(method) ? 0 : KEEPS;
        return field === "args" && ARGUMENT_BORROWS.has(method) ? 0 : KEEPS;
      }
      case "ffiCall": {
        // Borrowed for a "bytes" or "mutable-bytes" parameter; a "retained-bytes" one keeps the pointer (bytes.pin).
        const imp = module.ffiImports?.find(i => i.name === parent.import || i.symbol === parent.import), args = parent.args as IrExpr[];
        if (field !== "args" || !imp || imp.params.length !== args.length || imp.params.some(p => typeof p !== "string")) return KEEPS;
        return args.every((a, i) => a !== (n as unknown) || imp.params[i] === "bytes" || imp.params[i] === "mutable-bytes") ? 0 : KEEPS;
      }
      case "call": return parameterUse(n, parent, field) === "borrows" ? 0 : KEEPS;
      case "libCall": return field === "args" && LIBRARY_BORROWS.test(parent.fn as string) ? 0 : KEEPS;
      case "return": return RETURNED;
      default: return KEEPS;
    }
  };
  /** An expression that makes a typed array: `new` of a length or a copy, a copying method, or a call of a function whose result is made
   * by it, arrays, records and lists alike. (`new Int32Array(a.buffer)` is a view, and one made from an untyped value may be the
   * page's own array.) */
  const makes = (e: Node): boolean => isNewOwner(e) || (e.kind === "bytesIntrinsic" && FRESH_METHODS.has(e.method as string) && isBytes(e.type as IrType)) ||
    (e.kind === "call" && fresh.has(e.callee as string));
  /** Runs `every` over the leaves of the value `e`: the expressions its typed arrays come from, one for each branch, field and element.
   * `sure`: not under a condition. */
  const leaves = (e: Node, every: (leaf: Node, sure: boolean) => boolean, sure = true): boolean => {
    if (!holds(e.type as IrType)) return true;
    switch (e.kind) {
      case "unionWrap": return leaves(e.value as Node, every, sure);
      case "ternary": return leaves(e.then as Node, every, false) && leaves(e.else_ as Node, every, false);
      case "seqExpr": return leaves(e.result as Node, every, sure);
      case "recordLit": return (e.fields as LiteralField[]).every(l => !l.drop && !l.overflow && leaves(l.value as unknown as Node, every, sure));
      case "arrayLit": return !(e.spreads as number[] | undefined)?.length && (e.elems as Node[]).every(x => leaves(x, every, sure));
      case "bytesIntrinsic": return RECEIVER_RETURNED.has(e.method as string) ? leaves(e.receiver as Node, every, sure) : every(e, sure);
      default: return every(e, sure);
    }
  };

  // Parameters: a least fixpoint (nothing is kept until an operation that keeps is reached). A local holding a parameter dies
  // with the call, before the caller can free the array.
  const callers = new Map<string, Set<IrFunction>>(), withBytes = module.functions.filter(f => !skip(f) && f.params.some(p => holds(p.type)));
  for (const f of module.functions) if (skip(f)) parameters.get(f.name)!.fill("keeps");
  for (const f of withBytes) walk(f.body, n => { if (n.kind === "call") { const c = callers.get(n.callee as string); if (c) c.add(f); else callers.set(n.callee as string, new Set([f])); } });
  for (const work = new Set(withBytes); work.size;) {
    const f: IrFunction = work.values().next().value!;
    work.delete(f);
    const uses = parameters.get(f.name)!, body = bodyOf(f);
    let changed = false;
    f.params.forEach((p, i) => {
      if (uses[i] === "keeps" || !holds(p.type)) return;
      const use = intoLocal(p.localId, f, new Set()), now = use & KEEPS || !body.locals.has(p.localId) ? "keeps" : use & RETURNED ? "returns" : "borrows";
      if (now !== uses[i]) { uses[i] = now; changed = true; }
    });
    if (changed) for (const c of callers.get(f.name) ?? []) work.add(c);
  }

  /** Per function: each local that can hold a typed array, its value-giving writes, what its reads do with it, and the locals that hold it too. */
  interface Local { id: string; writes: Node[]; use: Use; held: Set<string>; boxed: boolean; param: boolean }
  const localLists = new Map<IrFunction, Map<string, Local>>();
  const localsOf = (f: IrFunction): Map<string, Local> => {
    let out = localLists.get(f);
    if (out) return out;
    localLists.set(f, out = new Map());
    const body = bodyOf(f);
    for (const l of f.locals) if (holds(l.type as IrType)) {
      const held = new Set<string>([l.id]), writes = body.writes.get(l.id) ?? [], boxed = !!l.boxed;
      let use: Use = 0;
      if (boxed || body.named.has(l.id)) use = KEEPS;
      else for (const r of body.reads.get(l.id) ?? []) { use |= useOf(r, f, held); if (use & KEEPS) { use = KEEPS; break; } }
      held.delete(l.id);
      out.set(l.id, { id: l.id, writes, use, held, boxed, param: f.params.some(p => p.localId === l.id) });
    }
    return out;
  };
  const written = (w: Node): Node => (w.kind === "varDecl" ? w.init : w.value) as Node;
  /** What the function holds alone: its locals whose every array was made for them, and none kept. A value may have parts that come from a
   * module variable or an object's field: those arrays are registered, and freeing one does nothing (bytes.ts freeOwned). */
  interface Owners { has(id: string): boolean; ids: string[]; moves(value: Node): Map<string, boolean> }
  const ownersOf = (f: IrFunction): Owners => {
    const locals = localsOf(f), body = bodyOf(f), known = new Map<string, boolean>();
    const has = (id: string): boolean => {
      const before = known.get(id), l = locals.get(id);
      if (before !== undefined) return before;
      known.set(id, false);
      if (!l || l.param || !l.writes.length || l.use & KEEPS) return false;
      let made = false, moved = false;
      if (!l.writes.every(w => w.kind !== "assignExpr" || replacesAlone(w, body))) return false;
      if (!l.writes.every(w => leaves(written(w), leaf => {
        if (makes(leaf)) return made = true;
        if (leaf.kind !== "varRef") return leaf.kind === "fieldGet";
        if (!body.locals.has(leaf.localId as string)) return true;
        return moved = has(leaf.localId as string);
      }))) return false;
      const looped = inLoop(l.writes[0]!, body);
      // An array another local gave it is freed with this one only where that is the end: at a return.
      if (!(made || moved) || (moved && (l.writes.length !== 1 || looped))) return false;
      // Another local holding the array, or a view of it, must not be read once the array is replaced (a second write frees the
      // first array): with one write outside any loop the array lives until the return; in a loop, all are declared anew in each iteration.
      if (l.use & HELD && (l.writes.length !== 1 || (looped && ![id, ...l.held].every(x => scoped(x, body))))) return false;
      known.set(id, true);
      return true;
    };
    /** The locals whose arrays are in `value`, and those whose arrays are in these; false for one that may not be (`c ? a : b`). */
    const moves = (value: Node, out = new Map<string, boolean>(), certain = true): Map<string, boolean> => {
      leaves(value, (leaf, sure) => {
        const id = leaf.localId as string;
        if (leaf.kind !== "varRef" || !locals.has(id) || out.get(id) || (out.has(id) && !sure)) return true;
        out.set(id, sure);
        for (const w of locals.get(id)!.writes) moves(written(w), out, sure);
        return true;
      }, certain);
      return out;
    };
    return { has, ids: [...locals.keys()].filter(has), moves };
  };
  // Functions whose result is made for the caller (a least fixpoint).
  const returnsOf = new Map<IrFunction, Node[]>();
  for (const f of module.functions) if (!skip(f) && holds(f.returnType as IrType)) { const list: Node[] = []; walk(f.body, n => { if (n.kind === "return") list.push(n); }); returnsOf.set(f, list); }
  const returnsMade = (f: IrFunction, returns: Node[]): boolean => {
    let owners: Owners | null = null, made = false;
    const own = () => owners ??= ownersOf(f), body = bodyOf(f);
    return returns.every(r => {
      const value = r.value as Node | null;
      if (!value || !leaves(value, leaf => {
        if (makes(leaf)) return made = true;
        if (leaf.kind !== "varRef") return leaf.kind === "fieldGet";
        return !body.locals.has(leaf.localId as string) || (own().has(leaf.localId as string) && (made = true));
      })) return false;
      // A local that has a returned array in it and is not returned would free it.
      const moved = made ? own().moves(value) : new Map<string, boolean>();
      // Which of two arrays is returned shows only where the result is that array itself.
      return (isBytes(f.returnType) || ![...moved.values()].includes(false)) && [...moved.keys()].every(id => [...localsOf(f).get(id)!.held].every(h => moved.has(h) || !own().has(h)));
    }) && made;
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const [f, returns] of returnsOf) if (!fresh.has(f.name) && returns.length && returnsMade(f, returns)) { fresh.add(f.name); changed = true; }
  }
  const locals = new Map<string, Set<string>>(), returned = new Map([...fresh].map(name => [name, new Set<string>()]));
  for (const f of module.functions) {
    if (skip(f) || !f.locals.some(l => holds(l.type as IrType))) continue;
    const { ids } = ownersOf(f), all = localsOf(f), freed = ids.filter(id => !(all.get(id)!.use & RETURNED));
    if (freed.length) locals.set(f.name, new Set(freed));
    if (fresh.has(f.name)) returned.set(f.name, new Set(ids.filter(id => all.get(id)!.use & RETURNED)));
  }

  // Temporaries: a fresh array (a fresh-result call's too) that nothing uses once the expression it is made in is done with it. The
  // consumer is the first enclosing expression the array, or a view of it, does not go on from; one that is a statement is left alone.
  const temporaries = new Map<IrExpr, IrExpr[]>();
  const consumers = (n: Node, f: IrFunction, out: Set<IrExpr>): boolean => {
    const places = bodyOf(f).parents.get(n) ?? [];
    return places.length > 0 && places.every(at => passesOn(n, at, f) ? consumers(at.parent, f, out) : !STATEMENTS.has(at.parent.kind) && !!out.add(at.parent as unknown as IrExpr));
  };
  for (const f of module.functions) {
    if (skip(f)) continue;
    const seen = new Set<Node>();
    walk(f.body, (n, parent) => {
      if (!parent || seen.has(n) || !makes(n)) return;
      seen.add(n);
      if (parent.kind === "varDecl" || parent.kind === "assign" || parent.kind === "return") return;
      const at = new Set<IrExpr>();
      if (useOf(n, f, new Set()) !== 0 || !consumers(n, f, at)) return;
      for (const c of at) { const list = temporaries.get(c); if (list) list.push(n as unknown as IrExpr); else temporaries.set(c, [n as unknown as IrExpr]); }
    });
  }

  // Unregistered: the arrays this program always frees itself. Those of a freed local, or of a temporary; and in a function that
  // hands its result over, the result's.
  const untracked = new Set<IrExpr>(), untrackedLocals = new Map<string, Set<string>>(), moves = new Map<IrStmt, Map<string, boolean>>();
  // An array made in a literal is held by nothing until the literal is complete, and a later field can throw.
  const parts = new Map<IrExpr, IrExpr[]>();
  const literals = (e: Node): void => {
    if (e.kind === "unionWrap") return literals(e.value as Node);
    if (e.kind === "ternary") { literals(e.then as Node); literals(e.else_ as Node); return; }
    if (e.kind === "seqExpr") return literals(e.result as Node);
    if (e.kind !== "recordLit" && e.kind !== "arrayLit") return;
    const values = e.kind === "recordLit" ? (e.fields as LiteralField[]).map(l => l.value as unknown as Node) : e.elems as Node[], made: IrExpr[] = [];
    if (values.slice(1).every(v => QUIET_LEAVES.has((v.kind === "unionWrap" ? v.value as Node : v).kind))) return;
    leaves(e, leaf => { if (leaf.kind === "call" ? handing.has(leaf.callee as string) : makes(leaf)) made.push(leaf as unknown as IrExpr); return true; });
    if (made.length) parts.set(e as unknown as IrExpr, made);
  };
  /** Whether a part of `value` can be left unregistered. */
  const unregister = (value: Node): boolean => {
    let any = false;
    literals(value);
    leaves(value, leaf => {
      // One a function not in `handing` returned is registered, and freeing it does nothing.
      if (leaf.kind === "call") any ||= handing.has(leaf.callee as string);
      else if (makes(leaf)) { untracked.add(leaf as unknown as IrExpr); any = true; }
      return true;
    });
    return any;
  };
  for (const f of module.functions) {
    const hands = handing.has(f.name), ids = [...locals.get(f.name) ?? [], ...hands ? returned.get(f.name) ?? [] : []];
    const mine = ids.filter(id => bodyOf(f).writes.get(id)!.map(w => unregister(written(w))).includes(true));
    if (mine.length) untrackedLocals.set(f.name, new Set(mine));
    if (hands) { const owners = ownersOf(f); for (const r of returnsOf.get(f)!) { unregister(r.value as Node); moves.set(r as unknown as IrStmt, owners.moves(r.value as Node)); } }
  }
  for (const made of temporaries.values()) for (const t of made) if (t.kind !== "call") untracked.add(t);

  // Census: what becomes of every creation site.
  const fates = new Map<Fate, number>(), temporary = new Set<unknown>([...temporaries.values()].flat());
  const count = (fate: Fate) => fates.set(fate, (fates.get(fate) ?? 0) + 1);
  for (const f of module.functions) walk(f.body, (n, parent, field) => {
    // A fresh-result call is counted where its callee made the array.
    if (n.kind === "call" || !makes(n)) return;
    if (temporary.has(n)) return count("temporary");
    if (untracked.has(n as unknown as IrExpr)) return count(handing.has(f.name) ? "returned" : "freed");
    const use = useOf(n, f, new Set());
    if (use & RETURNED && !(use & KEEPS)) return count("returned");
    if ((parent?.kind === "varDecl" || parent?.kind === "assign") && bodyOf(f).locals.get(parent.localId as string)?.boxed) return count("closure");
    if (parent?.kind === "fieldSet" || parent?.kind === "recordSet") return count("field");
    if (parent?.kind === "bytesIntrinsic" && field === "receiver") return count("view");
    if (parent?.kind === "call") return count("kept-by-call");
    if (parent?.kind === "jsMarshal") return count("page");
    if (parent && (parent.kind === "arraySet" || /Lit$|New$/.test(parent.kind) || parent.kind === "unionWrap")) return count("array-or-record");
    return count("other");
  });
  return { locals, fresh, parameters, fates, temporaries, untracked, untrackedLocals, returned, moves, parts, holds, leaves: leaves as unknown as OwnedBytes["leaves"] };
}

/** The largest body copied so that a function can hand its result over, in IR nodes, where the original stays for other callers. */
const MAX_HANDING_NODES = 2000;

/** Functions that always return a fresh typed array get a copy, `%handing.<name>`, that returns it unregistered: the caller frees it.
 * Only the calls whose result the caller holds alone (a local it frees, a temporary, or its own result where it hands that over) go to
 * the copy; the others keep the function as it is, which registers the array with the host's finalizer. A function nobody calls
 * any more is not emitted. Returns the module as it is when there is no such call. */
export function handOver(module: IrModule): { module: IrModule; handing: Set<string> } {
  const { locals, temporaries, fresh, returned, leaves } = ownedBytes(module), handing = new Set<string>();
  if (!fresh.size) return { module, handing };
  const functions = new Map(module.functions.map(f => [f.name, f])), able = new Map<string, boolean>();
  const can = (name: string): boolean => {
    let yes = able.get(name);
    if (yes === undefined) {
      const f = functions.get(name)!;
      const mine = returned.get(name);
      let nodes = 0, late = false;
      // A finally block that reads or writes the local whose array is on its way out: the emitter has cleared the local by then.
      if (mine) walk(f.body, n => { nodes++; if (n.kind === "tryCatch" && n.finallyBody) walk(n.finallyBody, x => { if (mine.has(x.localId as string)) late = true; }); });
      yes = !!mine && nodes <= MAX_HANDING_NODES && !late && !f.captures?.length && !f.classCaptures?.length && !/^%(?!%|m\d+\.|fn\.)/.test(name);
      able.set(name, yes);
    }
    return yes;
  };
  /** The calls of `f` that go to a copy; `hands`: in the copy of `f`. */
  const taken = (f: IrFunction, hands: boolean): Set<Node> => {
    const out = new Set<Node>(), mine = new Set([...locals.get(f.name) ?? [], ...hands ? returned.get(f.name) ?? [] : []]);
    const take = (e: unknown) => { if (e) leaves(e as IrExpr, leaf => { if (leaf.kind === "call" && can(leaf.callee)) out.add(leaf as unknown as Node); return true; }); };
    walk(f.body, n => {
      if ((n.kind === "varDecl" || n.kind === "assign" || n.kind === "assignExpr") && mine.has(n.localId as string)) take(n.kind === "varDecl" ? n.init : n.value);
      else if (n.kind === "return" && hands) take(n.value);
      for (const t of temporaries.get(n as unknown as IrExpr) ?? []) take(t);
    });
    return out;
  };
  const pending: IrFunction[] = [];
  const nameOf = (callee: string): string => {
    const name = `%handing.${callee}`;
    if (!handing.has(name)) { handing.add(name); pending.push(functions.get(callee)!); }
    return name;
  };
  const rewrite = (f: IrFunction, calls: Set<Node>): IrStmt[] => {
    const expr = (e: IrExpr): IrExpr => { const r = mapExprChildren(e, expr, stmt); return calls.has(e as unknown as Node) ? { ...r, callee: nameOf((e as IrExpr & { callee: string }).callee) } as IrExpr : r; };
    const stmt = (s: IrStmt): IrStmt => mapStmtChildren(s, expr, stmt);
    return f.body.map(stmt);
  };
  const out = module.functions.map(f => { const calls = f.async || f.generator ? new Set<Node>() : taken(f, false); return calls.size ? { ...f, body: rewrite(f, calls) } : f; });
  if (!handing.size) return { module, handing };
  for (let i = 0; i < pending.length; i++) {
    const { ownsPrototype: _, ...f } = pending[i]!;
    out.push({ ...f, name: `%handing.${f.name}`, body: structuredClone(rewrite(f, taken(pending[i]!, true))) });
  }
  return { module: { ...module, functions: out }, handing };
}
