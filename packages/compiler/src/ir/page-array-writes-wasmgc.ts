import { intrinsicMemberName, intrinsicModule, isIntrinsicMember } from "./intrinsic-libraries.js";
import { BOOL, F64, JSVAL, VOID, type IrBytesIntrinsicMethod, type IrExpr, type IrFunction, type IrIntrinsicModule, type IrLocal, type IrModule, type IrStmt, type IrType } from "./ir.js";
import { everyExpr, everyStmt, everyStmtList, mapExprChildren, mapStmtChildren, type IrVisitor } from "./traverse.js";

/** Writes to a page's typed array reach the page's array (WasmGC with a JavaScript host).
 *
 * A typed array the page made (`audio.getChannelData(0)`, `image.data`, a callback's output buffer) enters typed code
 * as a copy in the module's memory, so a write there was lost: the page's array kept its old elements. The copy now
 * remembers its page array (backend/wasmgc/bytes.ts, BYTES_PAGE), and this pass has each write that may hit such a copy
 * go on to the page's array. A write costs what it writes, never what the array holds. For any other typed array it
 * costs one field test, asked once for many writes where the program allows it:
 *  - after an element write, for that element; after a run of them at one index plus constants, for the run;
 *  - after `set`, `fill`, `copyWithin`, a DataView setter, an Atomics operation or a vector store, for what it wrote;
 *  - around `sort` and what else rewrites the whole array, for all of it: read again before, written back after;
 *  - after a loop that runs no code but its own arithmetic (Quiet) and fills one stretch of an array, for the stretch.
 *    Any other such loop notes what it writes as stretches (pageNote*), and they are written back together after it, or
 *    by the error a read in it throws (bytes.ts flushNotes);
 *  - a write through the field of an object that may be the page's (`image.data[i] = v`) makes no copy: where the object
 *    is, the page's own array is written;
 *  - around a call that hands such an array to the page or to untyped code: they get the page's own array, and the copy
 *    is read again when the call is over, or a loop of such calls that reads no element itself.
 * It is not asked where the array can only be one the program made itself: `new Float32Array(n)` and what is stored,
 * passed and returned from there, followed through locals, module variables, and the parameters and results of functions
 * only called by name. (Not class fields: untyped code can assign those.)
 *
 * Not covered (docs/capabilities.md): typed code sees the page's own later writes to its array only where the array
 * enters again or is read again as above. */

/** The methods that write their receiver's elements: a DataView's setters with the bytes each writes. */
const VIEW_SETTERS: ReadonlyMap<IrBytesIntrinsicMethod, number> = new Map<IrBytesIntrinsicMethod, number>([["dvSetUint8", 1], ["dvSetInt8", 1], ["dvSetUint16", 2], ["dvSetInt16", 2], ["dvSetUint32", 4], ["dvSetInt32", 4],
  ["dvSetFloat16", 2], ["dvSetFloat32", 4], ["dvSetFloat64", 8]]);
const WRITES: ReadonlySet<IrBytesIntrinsicMethod> = new Set<IrBytesIntrinsicMethod>(["copyWithin", "sortNumeric", "sortCompare", "setFrom", "writeNum", "writeNumVar", "fill", "fillNum", "fillStr", "fillElem",
  "swap16", "swap32", "swap64", "writeStr", ...VIEW_SETTERS.keys()]);
/** The methods a page's own array takes in place of a copy's (fieldMethod), by their JavaScript names. */
const FIELD_METHODS: ReadonlyMap<IrBytesIntrinsicMethod, string> = new Map<IrBytesIntrinsicMethod, string>([["fillNum", "fill"], ["fillElem", "fill"], ["setFrom", "set"], ["copyWithin", "copyWithin"]]);
/** The methods whose result is their receiver, or a view of it. */
const SAME_STORAGE: ReadonlySet<IrBytesIntrinsicMethod> = new Set<IrBytesIntrinsicMethod>(["subarray", "copyWithin", "fill", "fillNum", "fillStr", "fillElem", "swap16", "swap32", "swap64", "buffer", "dataViewNew"]);
/** Library calls that write the elements of their first argument. */
const LIB_WRITES = /^(atomics\.(op|store|add|sub|and|or|xor|exchange|compareExchange)$|bigint\.(bufferWrite|dataViewSet)$|buffer\.writeStr|crypto\.(randomFill|getRandomValues))/;
/** The simd library's stores (@scriptc-intrinsics simd): the elements each writes from its index on. */
const VECTOR_STORES: Readonly<Record<string, number>> = { store: 4, storeI32: 4, storeU8: 16, storeF64: 2, storeF32x2: 2 };
const LENGTHS: ReadonlySet<IrBytesIntrinsicMethod> = new Set<IrBytesIntrinsicMethod>(["length", "byteLength", "byteOffset"]);
/** The methods a loop may call and still run no code of the program's own. */
const QUIET_METHODS: ReadonlySet<IrBytesIntrinsicMethod> = new Set<IrBytesIntrinsicMethod>([...LENGTHS, "get", "fillNum", "fillElem", "copyWithin"]);
/** What a call hands to the page or to untyped code: these calls, and the conversions of their arguments. (A page function
 * held as a function of the program's types converts the others itself: the emitter's jsFnToClosure does the same there.) */
const HANDS_OVER = new Set(["callValue", "newValue", "dynCall", "dynInvoke", "jsOp", "call"]);
const CROSSINGS = new Set(["dynFrom", "jsMarshal"]);
const AWAITS = (e: IrExpr): boolean => e.kind === "awaitExpr" || e.kind === "awaitUnionExpr" || (e.kind === "libCall" && e.fn.startsWith("async.await"));

/** Expression kinds that name no function: skipped by the search for functions called otherwise than by name. */
const PLAIN = new Set(["varRef", "numLit", "strLit", "boolLit", "unitLit", "bin", "fieldGet", "recordGet", "bytesIntrinsic", "libCall", "arrayGet", "toBool", "logical", "unary", "ternary", "seqExpr", "dynFrom"]);

/** Types no typed array is a value of. */
const SCALARS = new Set(["f64", "bool", "string", "void", "func", "bigint", "symbol", "v128"]);

type LocalSlot = `L:${string}:${string}`;
type Slot = LocalSlot | `R:${string}`;

/** The slots (locals, module variables, results) that only ever hold typed arrays the program made. */
class OwnArrays {
  private readonly values = new Map<Slot, { value: IrExpr; fn: IrFunction }[]>();
  private readonly links = new Map<Slot, Set<Slot>>();
  private readonly foreign = new Set<Slot>();

  constructor(mod: IrModule) {
    const byName = new Map(mod.functions.map((f) => [f.name, f]));
    const globals = new Set((mod.globals ?? []).map((g) => g.id));
    this.globals = globals;
    // A function reached otherwise than by its name (a method, a constructor, a closure: `%` names) takes any array.
    const direct = new Set<string>(), indirect = new Set<string>();
    // Every other node that names a function (a closure, a comparator, a constructor) may call it with any array.
    const mention = (node: object): void => {
      for (const key in node) {
        const v = (node as Record<string, unknown>)[key];
        if (typeof v === "string") { if (byName.has(v)) indirect.add(v); }
        else if (Array.isArray(v) && typeof v[0] === "string") for (const x of v as unknown[]) if (typeof x === "string" && byName.has(x)) indirect.add(x);
      }
    };
    const give = (slot: Slot, value: IrExpr, fn: IrFunction): void => { if (SCALARS.has(value.type.kind)) return; const list = this.values.get(slot); if (list) list.push({ value, fn }); else this.values.set(slot, [{ value, fn }]); };
    for (const fn of mod.functions) {
      const local = (id: string): Slot => this.slot(fn, id);
      everyStmtList(fn.body, {
        stmt: (s) => {
          mention(s);
          if (s.kind === "varDecl") { if (s.init) give(local(s.localId), s.init, fn); }
          else if (s.kind === "assign") give(local(s.localId), s.value, fn);
          else if (s.kind === "return") { if (s.value) give(`R:${fn.name}`, s.value, fn); }
          else if (s.kind === "forOf") this.foreign.add(local(s.localId));
          else if (s.kind === "tryCatch" && s.catchLocalId !== null) this.foreign.add(local(s.catchLocalId));
          return true;
        },
        expr: (e) => {
          if (e.kind === "assignExpr") give(local(e.localId), e.value, fn);
          else if (e.kind === "call") {
            const callee = byName.get(e.callee);
            direct.add(e.callee);
            callee?.params.forEach((p, i) => { const arg = e.args[i]; if (arg) give(this.slot(callee, p.localId), arg, fn); else this.foreign.add(this.slot(callee, p.localId)); });
            return true;
          }
          if (!PLAIN.has(e.kind)) mention(e);
          if (e.kind === "closure") {
            // A captured binding is one variable in both functions.
            byName.get(e.fnName)?.captures?.forEach((c, k) => { const from = e.captures[k]; if (from !== undefined) this.link(local(from), `L:${e.fnName}:${c.localId}`); });
          }
          return true;
        },
      });
      if (fn.jsEntry !== undefined) indirect.add(fn.jsEntry);
      for (const c of fn.classCaptures ?? []) this.foreign.add(`L:${fn.name}:${c.localId}`);
    }
    for (const fn of mod.functions) if (indirect.has(fn.name) || !direct.has(fn.name) || fn.name.startsWith("%") || fn.paramModes) for (const p of fn.params) this.foreign.add(this.slot(fn, p.localId));
    // From "every slot is the program's own", drop the ones given anything else until nothing changes.
    for (let changed = true; changed;) {
      changed = false;
      for (const [slot, values] of this.values) if (!this.foreign.has(slot) && !values.every((v) => this.own(v.value, v.fn))) { this.foreign.add(slot); changed = true; }
      for (const [a, to] of this.links) for (const b of to) if (this.foreign.has(a) !== this.foreign.has(b)) { this.foreign.add(a); this.foreign.add(b); changed = true; }
    }
  }

  private readonly globals: ReadonlySet<string>;
  private slot(fn: IrFunction, id: string): LocalSlot { return this.globals.has(id) ? `L::${id}` : `L:${fn.name}:${id}`; }
  private link(a: Slot, b: Slot): void { for (const [x, y] of [[a, b], [b, a]] as const) { const set = this.links.get(x); if (set) set.add(y); else this.links.set(x, new Set([y])); } }

  /** Whether `slot` is written here at all, and only ever with the program's own. */
  private holds(slot: Slot): boolean { return this.values.has(slot) && !this.foreign.has(slot); }

  /** Whether `e` can only be a typed array the program made (or no typed array at all). */
  own(e: IrExpr, fn: IrFunction): boolean {
    switch (e.kind) {
      case "ffiCall": case "unitLit": return true;
      // From an untyped value it can be a view of that value's storage (an ArrayBuffer), else fresh storage.
      case "bytesNew": return e.source === null || e.source.type.kind !== "dyn" || this.own(e.source, fn);
      case "libCall": return e.fn.startsWith("arrayBuffer.new") || ((e.fn.startsWith("arrayBuffer.view") || e.fn === "arrayBuffer.adopt") && this.own(e.args[0]!, fn));
      case "bytesIntrinsic": return !SAME_STORAGE.has(e.method) || this.own(e.receiver, fn);
      case "varRef": return this.holds(this.slot(fn, e.localId));
      case "call": return this.holds(`R:${e.callee}`);
      case "seqExpr": return this.own(e.result, fn);
      case "ternary": return this.own(e.then, fn) && this.own(e.else_, fn);
      case "nullish": case "orDefault": return this.own(e.left, fn) && this.own(e.right, fn);
      case "assignExpr": case "unionWrap": case "unionNarrow": case "unionRetype": return this.own(e.value, fn);
      default: return false;
    }
  }
}

/** What `reads` and `writtenIn` call the length of any array of the program's: an element write may change it. */
const ARRAY_LENGTH = "[length]";
/** The locals and fields `stmts` write. */
function writtenIn(stmts: readonly IrStmt[]): Set<string> {
  const out = new Set<string>();
  everyStmtList([...stmts], {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") out.add(e.localId); else if (e.kind === "fieldIncDec") out.add(`.${(e as { field?: string }).field ?? ""}`); return true; },
    stmt: (s) => {
      if ((s.kind === "assign" || s.kind === "varDecl" || s.kind === "forOf") && typeof s.localId === "string") out.add(s.localId);
      else if (s.kind === "fieldSet" || s.kind === "recordSet") out.add(`.${s.field}`);
      else if (s.kind === "arraySet") out.add(ARRAY_LENGTH);
      return true;
    },
  });
  return out;
}

/** The library call that throws where an element or an object is missing. */
const THROWS = "error.nodeThrow";
const QUIET_EXPRS = new Set(["numLit", "strLit", "boolLit", "unitLit", "varRef", "bin", "unary", "incDec", "fieldIncDec", "assignExpr", "toBool", "logical", "ternary", "nullish", "orDefault", "arrayGet", "arrayHas",
  "arrayState", "fieldGet", "unionWrap", "unionNarrow", "unionIsTag", "unionRetype", "upcast", "seqExpr", "recordGet"]);
const QUIET_STMTS = new Set(["varDecl", "assign", "exprStmt", "if", "while", "doWhile", "for", "switch", "block", "break", "continue", "bytesSet", "arraySet", "fieldSet", "recordSet"]);

/** What runs nothing of the page's, nor any function this pass cannot see into: the program's own arithmetic, reads and
 * writes, and calls of functions that hold nothing else. It may throw, as a read of a missing object's field does. */
class Quiet {
  /** Functions of the program that are quiet. */
  private readonly functions = new Set<string>();
  /** Functions, quiet or not, that read no element a page array may hold, nor call anything that might: what the page's
   * own functions call back reads the copies again first (host.ts entered). */
  private readonly blind = new Set<string>();
  /** Module constants that hold a function of no captures. */
  private readonly constants = new Map<string, string>();

  constructor(mod: IrModule, own: OwnArrays, libraries: readonly IrIntrinsicModule[]) {
    const globals = new Set((mod.globals ?? []).map((g) => g.id)), written = new Set<string>();
    for (const fn of mod.functions) for (const s of [fn.body]) everyStmtList(s, {
      stmt: (x) => {
        const id = x.kind === "varDecl" || x.kind === "assign" || x.kind === "forOf" ? x.localId : null;
        if (typeof id === "string" && globals.has(id)) this.wrote(id, x.kind === "varDecl" ? x.init : x.kind === "assign" ? x.value : null, written);
        return true;
      },
      expr: (e) => { if ((e.kind === "assignExpr" || e.kind === "incDec") && globals.has(e.localId)) this.wrote(e.localId, null, written); return true; },
    });
    for (const fn of mod.functions) if (!fn.async && !fn.generator && !libraries.some((l) => isIntrinsicMember(l, fn.name))) { this.functions.add(fn.name); this.blind.add(fn.name); }
    const keep = (set: Set<string>, holds: (fn: IrFunction) => boolean): void => {
      for (let changed = true; changed;) { changed = false; for (const fn of mod.functions) if (set.has(fn.name) && !holds(fn)) { set.delete(fn.name); changed = true; } }
    };
    keep(this.functions, (fn) => everyStmtList(fn.body, { expr: this.expr, stmt: (s) => s.kind === "return" || this.stmt(s) }));
    keep(this.blind, (fn) => everyStmtList(fn.body, { expr: (e) => this.seesNoPageArray(e, own, fn), stmt: (s) => this.passesOver(s) }));
  }
  private wrote(id: string, value: IrExpr | null, written: Set<string>): void {
    if (value?.kind === "closure" && value.captures.length === 0 && !written.has(id)) this.constants.set(id, value.fnName); else this.constants.delete(id);
    written.add(id);
  }
  /** The function of the program a call names, or null. */
  private target(e: IrExpr): string | null {
    return e.kind === "call" ? e.callee : e.kind === "callValue" && e.receiver === undefined && e.callee.kind === "varRef" ? this.constants.get(e.callee.localId) ?? null : null;
  }
  readonly expr = (e: IrExpr): boolean => {
    if (QUIET_EXPRS.has(e.kind)) return true;
    if (e.kind === "libCall") return e.fn.startsWith("math.") || e.fn === THROWS;
    if (e.kind === "bytesIntrinsic") return QUIET_METHODS.has(e.method);
    const target = this.target(e);
    return target !== null && this.functions.has(target);
  };
  readonly stmt = (s: IrStmt): boolean => QUIET_STMTS.has(s.kind);
  /** Reads that run before a call without anything a later argument's evaluation could tell from running after it. */
  readonly idle = { expr: (e: IrExpr): boolean => this.expr(e) || CROSSINGS.has(e.kind) || e.kind === "dynFromJsval" || e.kind === "strEq" || e.kind === "closure" || e.kind === "libCall" && e.fn === "global.undefRead"
    || (e.kind === "jsOp" && (e.op === "globalGet" || e.op === "typeof")), stmt: (s: IrStmt): boolean => this.stmt(s) };
  /** Whether `e`, its operands aside, reads no element of an array that may be the page's, and calls nothing that might. */
  seesNoPageArray(e: IrExpr, own: OwnArrays, fn: IrFunction): boolean {
    const plain = (args: readonly IrExpr[]): boolean => args.every((a) => a.type.kind !== "func" && (a.type.kind !== "bytes" || own.own(a, fn))), scalar = (x: IrExpr): boolean => x.type.kind !== "func" && SCALARS.has(x.type.kind);
    switch (e.kind) {
      case "bytesIntrinsic": return LENGTHS.has(e.method) || (own.own(e.receiver, fn) && plain(e.args));
      case "strIntrinsic": case "arrIntrinsic": case "mapIntrinsic": case "setIntrinsic": return plain(e.args);
      case "libCall": return e.args.every(scalar);
      case "toString": return scalar(e.operand);
      case "dynCheck": return SCALARS.has(e.type.kind);
      case "strEq": case "strCmp": case "strConcat": case "closure": case "recordLit": case "arrayLit": case "dynFrom": case "jsMarshal": case "dynFromJsval": case "jsOp": return true;
      default: {
        const target = this.target(e);
        return target !== null ? this.blind.has(target) : QUIET_EXPRS.has(e.kind);
      }
    }
  }
  passesOver(s: IrStmt): boolean { return this.stmt(s) || s.kind === "return" || s.kind === "throw" || s.kind === "tryCatch" || (s.kind === "forOf" && (s.iterable.type.kind === "array" || s.iterable.type.kind === "string")); }
}

/** An expression that has the same value when it is evaluated again right after: locals, constants, class fields and
 * arithmetic. Not a record's field: a page object behind an interface answers a fresh copy of its array per read. */
function steady(e: IrExpr): boolean {
  switch (e.kind) {
    case "varRef": case "numLit": return true;
    case "fieldGet": return steady(e.obj);
    case "bytesIntrinsic": return LENGTHS.has(e.method) && steady(e.receiver);
    case "arrIntrinsic": return e.method === "length" && steady(e.receiver);
    case "bin": return steady(e.left) && steady(e.right);
    case "unary": return steady(e.operand);
    default: return false;
  }
}
/** What `steady` expression `e` reads: locals by id, fields as `.name`. */
function reads(e: IrExpr, out = new Set<string>()): Set<string> {
  everyExpr(e, { expr: (x) => { if (x.kind === "varRef") out.add(x.localId); else if (x.kind === "fieldGet") out.add(`.${x.field}`); else if (x.kind === "arrIntrinsic") out.add(ARRAY_LENGTH); return true; }, stmt: () => true });
  return out;
}
const disjoint = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => { for (const x of a) if (b.has(x)) return false; return true; };
/** A text that tells `steady` expressions apart. */
const keyOf = (e: IrExpr): string => JSON.stringify(e, (k, v: unknown) => (k === "loc" || k === "type" ? undefined : v));

const asStmt = (e: IrExpr): IrStmt => ({ kind: "exprStmt", expr: e, loc: e.loc });
/** The objects `stmts` read a member or an element of, by their text (null: one that is not `steady`): where one is
 * missing, that read throws. */
function derefs(stmts: readonly IrStmt[]): Map<string, IrExpr | null> {
  const out = new Map<string, IrExpr | null>(), add = (e: IrExpr): void => { if (steady(e)) out.set(keyOf(e), e); else out.set("", null); };
  everyStmtList([...stmts], {
    expr: (e) => {
      if (e.kind === "fieldGet" || e.kind === "recordGet") add(e.obj);
      else if (e.kind === "arrayGet" || e.kind === "arrayHas" || e.kind === "arrayState") add(e.arr);
      else if (e.kind === "bytesIntrinsic" || e.kind === "arrIntrinsic") add(e.receiver);
      // What a function of the program's reads is not known here.
      else if (e.kind === "call" || e.kind === "callValue" || e.kind === "fieldIncDec" || (e.kind === "libCall" && e.fn === THROWS)) out.set("", null);
      return true;
    },
    stmt: (s) => {
      if (s.kind === "fieldSet" || s.kind === "recordSet") add(s.obj); else if (s.kind === "bytesSet" || s.kind === "arraySet") add(s.arr);
      return true;
    },
  });
  return out;
}
/** Whether every part of `s` is evaluated each time it is. */
const straight = (s: IrStmt): boolean => everyStmt(s, { expr: (e) => !["logical", "ternary", "nullish", "orDefault"].includes(e.kind), stmt: (x) => x.kind !== "if" && x.kind !== "switch" && !isLoop(x) });
/** The objects `stmts`, once they have run, have surely read from: a later read of one does not throw. */
function present(stmts: readonly IrStmt[], changed: ReadonlySet<string>): Set<string> {
  return new Set([...derefs(stmts.filter(straight))].filter(([, e]) => e && disjoint(reads(e), changed)).map(([k]) => k));
}

/** `e` as `by * i + the sum of rest + add` for the loop variable `i`, whose factor is a literal; null for anything else. */
function linear(e: IrExpr, i: string): { by: number; rest: IrExpr[]; add: number } | null {
  if (e.kind === "numLit") return { by: 0, rest: [], add: e.value };
  if (e.kind === "varRef" && e.localId === i) return { by: 1, rest: [], add: 0 };
  if (!reads(e).has(i)) return steadyNumber(e) ? { by: 0, rest: [e], add: 0 } : null;
  if (e.kind !== "bin") return null;
  const a = linear(e.left, i), b = linear(e.right, i);
  if (!a || !b) return null;
  if (e.op === "+") return { by: a.by + b.by, rest: [...a.rest, ...b.rest], add: a.add + b.add };
  if (e.op === "-" && b.by === 0 && !b.rest.length) return { ...a, add: a.add - b.add };
  const times = e.op !== "*" ? null : b.by === 0 && !b.rest.length ? { of: a, n: b.add } : a.by === 0 && !a.rest.length ? { of: b, n: a.add } : null;
  if (!times) return null;
  return { by: times.of.by * times.n, add: times.of.add * times.n, rest: times.of.rest.map((r) => ({ kind: "bin", op: "*", left: r, right: { kind: "numLit", value: times.n, type: F64, loc: r.loc }, type: F64, loc: r.loc })) };
}
const steadyNumber = (e: IrExpr): boolean => e.type.kind === "f64" && steady(e);

/** Past every typed array's length. */
const END = 2 ** 53;
const isLoop = (s: IrStmt): s is IrStmt & { kind: "for" | "while" | "doWhile" } => s.kind === "for" || s.kind === "while" || s.kind === "doWhile";
/** Whether every break and continue in `loop` stays within it. */
function staysInside(loop: IrStmt): boolean {
  const labels = new Set<string>(), jumps = new Set<string>();
  everyStmtList([loop], { expr: () => true, stmt: (s) => {
    for (const l of (s as { labels?: string[] }).labels ?? []) labels.add(l);
    if ((s.kind === "break" || s.kind === "continue") && s.label !== undefined) jumps.add(s.label);
    return true;
  } });
  return [...jumps].every((l) => labels.has(l));
}

class Rewriter {
  readonly added: IrLocal[] = [];
  synced = false;
  /** Whether what is written is noted for the flush after the loop around it, instead of written into the page's array. */
  private noting = false;
  /** Whether a loop around this one has a copy of itself without what is added here (versioned). */
  private direct = false;
  /** Whether what is lent to the page is read back after the loop around it. */
  private lending = false;
  /** Variables that only statements of this function itself can write once they are declared: its locals no closure
   * shares, and the ones never assigned again. */
  private readonly fixed: ReadonlySet<string>;
  constructor(private readonly fn: IrFunction, private readonly own: OwnArrays, private readonly quiet: Quiet, constants: ReadonlySet<string>, private readonly libraries: readonly IrIntrinsicModule[]) {
    const captured = new Set((fn.captures ?? []).map((c) => c.localId));
    this.fixed = new Set([...constants, ...fn.locals.filter((l) => !captured.has(l.id) && (!l.boxed || !l.mutable)).map((l) => l.id)]);
  }

  private temp(type: IrType, loc: IrExpr["loc"]): IrExpr & { kind: "varRef" } {
    const id = `%pageArray.${this.added.length}`;
    this.added.push({ id, name: id, type, mutable: true });
    return { kind: "varRef", localId: id, type, loc };
  }
  private readonly keep = (at: IrExpr & { kind: "varRef" }, value: IrExpr): IrStmt => ({ kind: "varDecl", localId: at.localId, init: value, loc: value.loc });
  private op(fn: string, args: IrExpr[], loc = args[0]!.loc): IrStmt & { kind: "exprStmt" } {
    this.synced = true;
    return { kind: "exprStmt", expr: { kind: "libCall", fn, args, type: VOID, loc }, loc };
  }
  private readonly num = (value: number, loc: IrExpr["loc"]): IrExpr => ({ kind: "numLit", value, type: F64, loc });
  private readonly plus = (a: IrExpr, b: IrExpr | number): IrExpr => (b === 0 ? a : { kind: "bin", op: "+", left: a, right: typeof b === "number" ? this.num(b, a.loc) : b, type: F64, loc: a.loc });
  /** Reads the page's array into its copy, before a method that rewrites all of it from what it holds. */
  private load(arr: IrExpr): IrStmt { return this.op("bytes.pageLoad", [arr]); }
  /** The copy's element at `index` goes to the page's array. */
  private element(arr: IrExpr, index: IrExpr): IrStmt & { kind: "exprStmt" } { return this.op(this.noting ? "bytes.pageNoteAt" : "bytes.pageSyncAt", [arr, index]); }
  /** The copy's elements in [from, to) do. */
  private span(arr: IrExpr, from: IrExpr, to: IrExpr): IrStmt & { kind: "exprStmt" } { return this.op(this.noting ? "bytes.pageNoteSpan" : "bytes.pageSyncSpan", [arr, from, to]); }
  /** `count` of the copy's elements from `from` on do. */
  private range(arr: IrExpr, from: IrExpr, count: IrExpr): IrStmt & { kind: "exprStmt" } { return this.op("bytes.pageSyncRange", [arr, from, count]); }

  list(stmts: IrStmt[]): IrStmt[] {
    const out: IrStmt[] = [];
    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i]!;
      if (isLoop(s)) { out.push(...this.loop(s)); continue; }
      if (s.kind === "exprStmt" && s.expr.kind === "bytesIntrinsic" && s.expr.receiver.kind === "recordGet" && FIELD_METHODS.has(s.expr.method)) { out.push(...this.fieldMethod(s.expr, s.expr.receiver)); continue; }
      if (s.kind !== "bytesSet" || this.own.own(s.arr, this.fn)) { out.push(this.stmt(s)); continue; }
      if (s.arr.kind === "recordGet") { out.push(...this.fieldElement(s, s.arr)); continue; }
      const run = this.runFrom(stmts, i);
      if (run) { out.push(...stmts.slice(i, i + run.length), run.sync); i += run.length - 1; } else out.push(...this.oneSet(s));
    }
    return out;
  }

  private loop(loop: IrStmt & { kind: "for" | "while" | "doWhile" }): IrStmt[] {
    const inside = staysInside(loop);
    if (inside && everyStmt(loop, this.quiet)) {
      if (everyStmt(loop, { expr: (e) => !(e.kind === "bytesIntrinsic" && WRITES.has(e.method) && !this.own.own(e.receiver, this.fn)), stmt: (s) => s.kind !== "bytesSet" || this.own.own(s.arr, this.fn) })) return [loop];
      const spans = this.denseSpans(loop);
      if (spans) return [loop, ...spans];
      if (this.noting || this.direct) return [this.stmt(loop)];
      if (!everyStmt(loop, { expr: (e) => !(e.kind === "bytesIntrinsic" && WRITES.has(e.method) && e.receiver.kind === "recordGet"), stmt: (s) => s.kind !== "bytesSet" || s.arr.kind !== "recordGet" })) {
        // An array read from an object that may be the page's, each time round: what is written goes there at once.
        this.direct = true;
        const direct = this.stmt(loop);
        this.direct = false;
        return this.versioned(loop, [direct]);
      }
      this.noting = true;
      const noted = this.stmt(loop);
      this.noting = false;
      return this.versioned(loop, [noted, this.op("bytes.pageFlush", [], loop.loc)]);
    }
    if (!inside || this.lending || !this.lends(loop)) return [this.stmt(loop)];
    this.lending = true;
    const lent = this.stmt(loop);
    this.lending = false;
    return this.lent([lent], loop.loc);
  }

  /** `noted`, for a loop that writes copies of page arrays, beside `loop` as it was for one that writes none: a loop
   * without a call in it is the one the engine optimizes. Only where the arrays it writes can be asked for before it. */
  private versioned(loop: IrStmt, noted: IrStmt[]): IrStmt[] {
    const { loc } = loop, changed = writtenIn([loop]), arrays = new Map<string, IrExpr>();
    let askable = true;
    const held = (e: IrExpr): boolean => e.kind === "varRef" || (e.kind === "fieldGet" && e.obj.kind === "varRef" && this.fn.params[0]?.name === "this" && e.obj.localId === this.fn.params[0].localId);
    const written = (arr: IrExpr): void => {
      if (this.own.own(arr, this.fn)) return;
      if (held(arr.kind === "recordGet" ? arr.obj : arr) && disjoint(reads(arr), changed) && !(arr.kind === "recordGet" && changed.has(`.${arr.field}`))) arrays.set(keyOf(arr), arr); else askable = false;
    };
    everyStmt(loop, { stmt: (s) => { if (s.kind === "bytesSet") written(s.arr); return true; }, expr: (e) => { if (e.kind === "bytesIntrinsic" && WRITES.has(e.method)) written(e.receiver); return true; } });
    if (!askable) return noted;
    const copy = this.renamed(noted, loop);
    const any = [...arrays.values()].flatMap((a): IrExpr[] => [...(a.kind === "recordGet" ? [this.ofPage(a, true)] : []), { kind: "libCall", fn: "bytes.isPageCopy", args: [a], type: BOOL, loc }]).reduce((left, right) => ({ kind: "logical", op: "||", left, right, type: BOOL, loc }));
    return [{ kind: "if", cond: any, then: copy, else_: [loop], loc }];
  }
  /** A copy of `stmts`, which stand for `loop`, with variables of its own for those declared in the loop and read nowhere else. */
  private renamed(stmts: IrStmt[], loop: IrStmt): IrStmt[] {
    const count = (list: IrStmt[]): Map<string, number> => {
      const out = new Map<string, number>(), add = (n: object): void => { const id = (n as { localId?: unknown }).localId; if (typeof id === "string") out.set(id, (out.get(id) ?? 0) + 1); };
      everyStmtList(list, { stmt: (s) => (add(s), true), expr: (e) => (add(e), true) });
      return out;
    };
    const all = count(this.fn.body), inside = count([loop]), names = new Map<string, string>();
    everyStmt(loop, { expr: () => true, stmt: (s) => {
      const local = s.kind === "varDecl" ? this.fn.locals.find((l) => l.id === s.localId) : undefined;
      if (local && !names.has(local.id) && all.get(local.id) === inside.get(local.id)) { const id = `${local.id}%page${this.added.length}`; names.set(local.id, id); this.added.push({ ...local, id }); }
      return true;
    } });
    const copy = structuredClone(stmts), rename = (n: object): boolean => { const at = n as { localId?: string }, to = at.localId === undefined ? undefined : names.get(at.localId); if (to !== undefined) at.localId = to; return true; };
    everyStmtList(copy, { stmt: rename, expr: rename });
    return copy;
  }

  /** Neighbouring writes from `stmts[from]` on that together write every element from one index to another, at a common
   * index plus constants: how many there are, and the one sync after them. Their values run nothing, the first changes
   * nothing the array or the index is read from, and the others change nothing and cannot throw. */
  private runFrom(stmts: IrStmt[], from: number): { length: number; sync: IrStmt } | null {
    const first = stmts[from] as IrStmt & { kind: "bytesSet" }, base = this.indexParts(first.index);
    if (!steady(first.arr) || !base) return null;
    const arr = keyOf(first.arr), needs = reads(first.arr), at = new Set<number>();
    if (base.from) reads(base.from, needs);
    let length = 0, known = new Set<string>();
    for (let n = 0, s = stmts[from]; s?.kind === "bytesSet" && steady(s.arr) && keyOf(s.arr) === arr; s = stmts[from + n]) {
      const part = this.indexParts(s.index), value = asStmt(s.value), changed = writtenIn([value]);
      if (!part || part.key !== base.key || !everyExpr(s.value, this.quiet) || !this.writesNothing(s.value) || !disjoint(needs, changed)) break;
      if (n === 0) known = present([asStmt(first.arr), asStmt(first.index), value], changed).add(arr);
      else if (changed.size || [...derefs([value]).keys()].some((k) => !known.has(k))) break;
      n++;
      at.add(part.add);
      // The longest start of the run that writes every element between its lowest and its highest.
      if (Math.max(...at) - Math.min(...at) + 1 === at.size) length = n;
    }
    if (length < 2) return null;
    const written = stmts.slice(from, from + length).map((s) => this.indexParts((s as typeof first).index)!.add), low = Math.min(...written), high = Math.max(...written) + 1, { loc } = first;
    if (base.from) return { length, sync: this.span(first.arr, this.plus(base.from, low), this.plus(base.from, high)) };
    return { length, sync: this.noting ? this.span(first.arr, this.num(low, loc), this.num(high, loc)) : this.range(first.arr, this.num(low, loc), this.num(high - low, loc)) };
  }
  /** An index as a steady expression (null: none) plus a constant. */
  private indexParts(e: IrExpr): { key: string; from: IrExpr | null; add: number } | null {
    let add = 0;
    for (; e.kind === "bin" && (e.op === "+" || e.op === "-") && e.right.kind === "numLit"; e = e.left) add += e.op === "+" ? e.right.value : -e.right.value;
    if (e.kind === "numLit") return { key: "", from: null, add: add + e.value };
    return steadyNumber(e) ? { key: keyOf(e), from: e, add } : null;
  }
  /** Whether `e` writes no typed array that may be the page's (the sync of that write would go with its own). */
  private writesNothing(e: IrExpr): boolean {
    return everyExpr(e, { expr: (x) => !(x.kind === "bytesIntrinsic" && WRITES.has(x.method)), stmt: (s) => s.kind !== "bytesSet" });
  }

  /** `e` for use both in a write and after it: itself where nothing evaluated in between (`rest`) can change it, else a
   * local that holds it over the write (its declaration goes to `before`). */
  private held(e: IrExpr, rest: readonly IrExpr[], before: IrStmt[]): IrExpr {
    if (e.kind === "numLit") return e;
    if (steady(e)) {
      const changed = writtenIn(rest.map(asStmt));
      if (disjoint(reads(e), changed) && (rest.every((x) => everyExpr(x, this.quiet)) || (e.kind === "varRef" && this.fixed.has(e.localId)))) return e;
    }
    const at = this.temp(e.type, e.loc);
    before.push(this.keep(at, e));
    return at;
  }

  /** Whether the object `field` is read from is the page's (`missing`: the answer where there is none). */
  private ofPage(field: IrExpr & { kind: "recordGet" }, missing = false): IrExpr { return { kind: "libCall", fn: "bytes.isPageField", args: [field, this.num(missing ? 1 : 0, field.loc)], type: BOOL, loc: field.loc }; }
  /** An array a record holds, for one use where the record may be a page object: whether it is (`page`), and then the
   * page's own array (`theirs`), which that use reads and writes in place; else the program's (`ours`). */
  private fieldArray(field: IrExpr & { kind: "recordGet" }, ours?: string): { before: IrStmt[]; page: IrExpr; theirs: IrExpr; ours: IrExpr } {
    const { loc } = field, before: IrStmt[] = [], obj = this.held(this.expr(field.obj), [], before), at = { ...field, obj };
    const page = this.temp(BOOL, loc), theirs = this.temp(JSVAL, loc), kept: IrExpr & { kind: "varRef" } = ours === undefined ? this.temp(field.type, loc) : { kind: "varRef", localId: ours, type: field.type, loc };
    before.push(this.keep(page, this.ofPage(at)), { kind: "varDecl", localId: theirs.localId, init: null, loc }, { kind: "varDecl", localId: kept.localId, init: null, loc },
      { kind: "if", cond: page, then: [{ kind: "assign", localId: theirs.localId, value: { kind: "libCall", fn: "bytes.pageField", args: [at], type: JSVAL, loc }, loc }], else_: [{ kind: "assign", localId: kept.localId, value: at, loc }], loc });
    return { before, page, theirs, ours: kept };
  }
  private readonly crossed = (value: IrExpr): IrExpr => ({ kind: "jsMarshal", value, type: JSVAL, loc: value.loc });
  private fieldElement(s: IrStmt & { kind: "bytesSet" }, field: IrExpr & { kind: "recordGet" }): IrStmt[] {
    const { loc } = s, { before, page, theirs, ours } = this.fieldArray(field);
    const index = this.held(this.expr(s.index), [s.value], before), value = this.held(this.expr(s.value), [], before);
    return [...before, this.elementOf(page, theirs, { ...s, arr: ours, index, value, loc })];
  }
  /** The write `s` to the program's array, or the same to the page's. */
  private elementOf(page: IrExpr, theirs: IrExpr, s: IrStmt & { kind: "bytesSet" }): IrStmt {
    const { loc } = s;
    return { kind: "if", cond: page, then: [{ kind: "exprStmt", expr: { kind: "jsOp", op: "setIdx", args: [theirs, this.crossed(s.index), this.crossed(s.value)], type: VOID, loc }, loc }], else_: [s, this.element(s.arr, s.index)], loc };
  }
  /** `fill`, `set` and `copyWithin` of such an array, whose result nothing takes. */
  private fieldMethod(e: IrExpr & { kind: "bytesIntrinsic" }, field: IrExpr & { kind: "recordGet" }): IrStmt[] {
    const { loc } = e, { before, page, theirs, ours } = this.fieldArray(field), args = e.args.map((a, k) => this.held(this.expr(a), e.args.slice(k + 1), before)), name = FIELD_METHODS.get(e.method)!;
    return [...before, { kind: "if", cond: page, then: [{ kind: "exprStmt", expr: { kind: "jsOp", op: "callMethod", name, calleeName: name, args: [theirs, ...args.map(this.crossed)], type: JSVAL, loc }, loc }],
      else_: [{ kind: "exprStmt", expr: this.method({ ...e, receiver: ours, args }), loc }], loc }];
  }
  /** `o.data[i] += v`, which holds the array in a variable of its own between the read and the write. */
  private fieldCompound(e: IrExpr & { kind: "seqExpr" }): IrExpr | null {
    const [first, ...rest] = e.stmts;
    if (first?.kind !== "varDecl" || first.init?.kind !== "recordGet" || first.init.type.kind !== "bytes" || !first.localId.startsWith("%compound")) return null;
    const { localId } = first, is = (x: IrExpr): boolean => x.kind === "varRef" && x.localId === localId;
    let uses = 0, known = 0;
    const count = { expr: (x: IrExpr): boolean => { if (is(x)) uses++; else if (x.kind === "bytesIntrinsic" && x.method === "get" && is(x.receiver)) known++; return true; }, stmt: (x: IrStmt): boolean => { if (x.kind === "bytesSet" && is(x.arr)) known++; return true; } };
    everyStmtList(rest, count); everyExpr(e.result, count);
    if (uses !== known || !rest.some((x) => x.kind === "bytesSet" && is(x.arr))) return null;
    const { before, page, theirs, ours } = this.fieldArray(first.init, localId);
    const expr = (x: IrExpr): IrExpr => {
      if (x.kind !== "bytesIntrinsic" || !is(x.receiver)) return mapExprChildren(x, expr, (y) => mapStmtChildren(y, expr, (z) => z));
      const theirsAt: IrExpr = { kind: "jsExit", value: { kind: "jsOp", op: "getIdx", args: [theirs, this.crossed(x.args[0]!)], type: JSVAL, loc: x.loc }, type: F64, loc: x.loc };
      return { kind: "ternary", cond: page, then: theirsAt, else_: x, type: x.type, loc: x.loc };
    };
    const stmts = rest.flatMap((x): IrStmt[] => {
      if (x.kind !== "bytesSet" || !is(x.arr)) return this.list([mapStmtChildren(x, expr, (y) => y)]);
      const after: IrStmt[] = [], index = this.held(this.expr(expr(x.index)), [x.value], after), value = this.held(this.expr(expr(x.value)), [], after);
      return [...after, this.elementOf(page, theirs, { ...x, arr: ours, index, value })];
    });
    return { ...e, stmts: [...before, ...stmts], result: this.expr(expr(e.result)) };
  }

  private oneSet(s: IrStmt & { kind: "bytesSet" }): IrStmt[] {
    const before: IrStmt[] = [], value = this.expr(s.value);
    const arr = this.held(this.expr(s.arr), [s.index, s.value], before), index = this.held(this.expr(s.index), [s.value], before);
    return [...before, { ...s, arr, index, value }, this.element(arr, index)];
  }

  /** Where a counted loop writes, each time it runs, every element of one stretch per array and nothing else that may be
   * the page's (`for (let i = a; i < b; i++) x[i] = …`, or several per step that leave no gap), the syncs that go after
   * it, so that the loop itself is as it was. Nothing in it may throw once an element is written: only objects it has
   * read from before. */
  private denseSpans(loop: IrStmt): IrStmt[] | null {
    if (loop.kind !== "for" || !loop.init || !loop.update || loop.cond?.kind !== "bin" || (loop.cond.op !== "<" && loop.cond.op !== "<=") || loop.cond.left.kind !== "varRef") return null;
    const { cond, update, body, init, loc } = loop, i = (cond.left as IrExpr & { kind: "varRef" }).localId, limit = cond.right;
    const step = update.kind === "assign" && update.localId === i && update.value.kind === "bin" && update.value.op === "+" && update.value.left.kind === "varRef" && update.value.left.localId === i && update.value.right.kind === "numLit" ? update.value.right.value
      : update.kind === "exprStmt" && update.expr.kind === "incDec" && update.expr.localId === i && update.expr.op === "+" ? 1 : 0;
    const starts = (init.kind === "block" ? init.body : [init]).filter((s): s is IrStmt & { kind: "varDecl" | "assign" } => (s.kind === "varDecl" || s.kind === "assign") && s.localId === i);
    const from = starts.length === 1 ? starts[0]!.kind === "varDecl" ? starts[0]!.init : starts[0]!.value : null;
    if (!Number.isInteger(step) || step < 1 || !from || !steadyNumber(from) || !steadyNumber(limit)) return null;
    const changed = writtenIn(body);
    if (changed.has(i)) return null;
    changed.add(i);
    // Every element write in the loop is a statement of its body, evaluated each time round.
    const writes = body.flatMap((s) => (s.kind === "block" && !(s as { labels?: string[] }).labels ? s.body : [s])).filter((s): s is IrStmt & { kind: "bytesSet" } => s.kind === "bytesSet" && !this.own.own(s.arr, this.fn));
    let all = 0, jumps = false;
    everyStmtList(body, {
      stmt: (s) => { if (s.kind === "bytesSet" && !this.own.own(s.arr, this.fn)) all++; else if (s.kind === "break" || s.kind === "continue") jumps = true; return true; },
      expr: (e) => { if (e.kind === "bytesIntrinsic" && WRITES.has(e.method) && !this.own.own(e.receiver, this.fn)) all = NaN; return true; },
    });
    if (all !== writes.length || jumps || !disjoint(reads(from), changed) || !disjoint(reads(limit), changed)) return null;
    const [first] = writes, at = body.findIndex((s) => s === first || (s.kind === "block" && s.body.includes(first!)));
    const known = present([asStmt(cond), ...body.slice(0, at), ...[first!.arr, first!.index, first!.value].map(asStmt)], changed);
    known.add(keyOf(first!.arr));
    if ([...derefs(body).keys()].some((k) => !known.has(k))) return null;
    const stretches = new Map<string, { arr: IrExpr; by: number; rest: IrExpr[]; at: Set<number> }>();
    for (const w of writes) {
      const parts = linear(w.index, i);
      if (!steady(w.arr) || !disjoint(reads(w.arr), changed) || !parts || !parts.rest.every((r) => disjoint(reads(r), changed))) return null;
      const key = keyOf(w.arr), one = stretches.get(key), text = parts.rest.map(keyOf).join();
      if (!one) stretches.set(key, { arr: w.arr, by: parts.by, rest: parts.rest, at: new Set([parts.add]) });
      else if (one.by === parts.by && one.rest.map(keyOf).join() === text) one.at.add(parts.add);
      else return null;
    }
    const out: IrStmt[] = [];
    for (const { arr, by, rest, at } of stretches.values()) {
      const low = Math.min(...at), each = by * step;
      if (!(by > 0) || !Number.isInteger(low) || at.size !== each || Math.max(...at) - low + 1 !== each) return null;
      const math = (fn: string, e: IrExpr): IrExpr => ({ kind: "libCall", fn, args: [e], type: F64, loc }), bin = (op: "-" | "*" | "/", left: IrExpr, right: IrExpr): IrExpr => ({ kind: "bin", op, left, right, type: F64, loc });
      const scaled = by === 1 ? from : bin("*", from, this.num(by, loc)), start = this.plus(rest.reduce((sum, r) => this.plus(sum, r), scaled), low);
      const zero = from.kind === "numLit" && from.value === 0, length = zero ? limit : bin("-", limit, from), steps = step === 1 ? length : bin("/", length, this.num(step, loc));
      const times = cond.op === "<" ? math("math.ceil", steps) : this.plus(math("math.floor", steps), 1), end = this.plus(start, each === 1 ? times : bin("*", times, this.num(each, loc)));
      const sync = this.span(arr, start, end);
      // A loop that ran no time has not read the array: what holds it may be missing.
      out.push(arr.kind === "varRef" ? sync : { kind: "if", cond: { ...cond, left: from }, then: [sync], else_: null, loc });
    }
    return out;
  }

  private readonly stmt = (s: IrStmt): IrStmt => {
    switch (s.kind) {
      case "if": return { ...s, cond: this.expr(s.cond), then: this.list(s.then), else_: s.else_ ? this.list(s.else_) : null };
      case "while": return { ...s, cond: this.expr(s.cond), body: this.list(s.body) };
      case "doWhile": return { ...s, body: this.list(s.body), cond: this.expr(s.cond) };
      case "for": return { ...s, init: s.init ? this.single(s.init) : null, cond: s.cond ? this.expr(s.cond) : null, update: s.update ? this.single(s.update) : null, body: this.list(s.body) };
      case "forOf": return { ...s, iterable: this.expr(s.iterable), body: this.list(s.body) };
      case "switch": return { ...s, disc: this.expr(s.disc), cases: s.cases.map((c) => ({ test: c.test ? this.expr(c.test) : null, body: this.list(c.body) })) };
      case "block": return { ...s, body: this.list(s.body) };
      case "tryCatch": return { ...s, tryBody: this.list(s.tryBody), catchBody: s.catchBody ? this.list(s.catchBody) : null, finallyBody: s.finallyBody ? this.list(s.finallyBody) : null };
      default: return mapStmtChildren(s, this.expr, this.stmt);
    }
  };
  private single(s: IrStmt): IrStmt {
    const list = this.list([s]);
    return list.length === 1 ? list[0]! : { kind: "block", body: list, loc: s.loc };
  }

  private readonly expr = (e: IrExpr): IrExpr => {
    if (e.kind === "seqExpr") return (this.noting ? null : this.fieldCompound(e)) ?? { ...e, stmts: this.list(e.stmts), result: this.expr(e.result) };
    const next = mapExprChildren(e, this.expr, this.stmt);
    switch (next.kind) {
      case "bytesIntrinsic": return this.method(next);
      case "libCall": if (LIB_WRITES.test(next.fn)) return this.library(next); break;
      case "call": { const stored = this.vectorStore(next); if (stored) return stored; }
    }
    if (AWAITS(e)) return this.awaited(e, next);
    return !this.lending && this.handsOver(next) ? this.handedOver(next) : next;
  };

  /** `write` between `before` and `after`, as one expression with its value. */
  private around(before: IrStmt[], write: IrExpr, after: (IrStmt & { kind: "exprStmt" })[]): IrExpr {
    const { type, loc } = write, last = after[after.length - 1]!;
    if (type.kind === "void") return { kind: "seqExpr", stmts: [...before, { kind: "exprStmt", expr: write, loc }, ...after.slice(0, -1)], result: last.expr, type, loc };
    const result = this.temp(type, loc);
    return { kind: "seqExpr", stmts: [...before, this.keep(result, write), ...after], result, type, loc };
  }
  /** An index as typed-array methods take it (ToIntegerOrInfinity). */
  private integer(e: IrExpr): IrExpr { return e.kind === "numLit" && Number.isInteger(e.value) ? e : { kind: "libCall", fn: "math.trunc", args: [e], type: F64, loc: e.loc }; }

  private method(e: IrExpr & { kind: "bytesIntrinsic" }): IrExpr {
    const { loc } = e;
    if (!WRITES.has(e.method) || this.own.own(e.receiver, this.fn)) return e;
    const before: IrStmt[] = [], receiver = this.held(e.receiver, e.args, before), bytes = VIEW_SETTERS.get(e.method);
    if (bytes !== undefined) {
      const from = this.held(e.args[0]!, e.args.slice(1), before);
      return this.around(before, { ...e, receiver, args: [from, ...e.args.slice(1)] }, [this.range(receiver, this.integer(from), this.num(bytes, loc))]);
    }
    const args = e.args.map((a, k) => (a.kind === "closure" ? a : this.held(a, e.args.slice(k + 1), before)));
    switch (e.method) {
      case "setFrom": {
        const count: IrExpr = { kind: "bytesIntrinsic", method: "length", receiver: args[0]!, args: [], type: F64, loc };
        return this.around(before, { ...e, receiver, args }, [this.range(receiver, args[1] ? this.integer(args[1]) : this.num(0, loc), count)]);
      }
      case "fillNum": case "fillElem": return this.around(before, { ...e, receiver, args }, [this.op("bytes.pageSyncFill", [receiver, args[1] ?? this.num(0, loc), args[2] ?? this.num(END, loc)])]);
      case "copyWithin": return this.around(before, { ...e, receiver, args }, [this.op("bytes.pageSyncMove", [receiver, args[0] ?? this.num(0, loc), args[1] ?? this.num(0, loc), args[2] ?? this.num(END, loc)])]);
      default: return this.around([...before, this.load(receiver)], { ...e, receiver, args }, [this.range(receiver, this.num(0, loc), this.num(END, loc))]);
    }
  }

  private library(e: IrExpr & { kind: "libCall" }): IrExpr {
    const arr = e.args[0], { loc } = e;
    if (arr?.type.kind !== "bytes" || this.own.own(arr, this.fn)) return e;
    const before: IrStmt[] = [], target = this.held(arr, e.args.slice(1), before);
    if (e.fn.startsWith("atomics.") || e.fn === "bigint.dataViewSet") {
      const from = this.held(e.args[1]!, e.args.slice(2), before);
      return this.around(before, { ...e, args: [target, from, ...e.args.slice(2)] }, [this.range(target, this.integer(from), this.num(e.fn === "bigint.dataViewSet" ? 8 : 1, loc))]);
    }
    const args = e.args.slice(1).map((a, k) => (a.kind === "closure" ? a : this.held(a, e.args.slice(k + 2), before)));
    return this.around([...before, this.load(target)], { ...e, args: [target, ...args] }, [this.range(target, this.num(0, loc), this.num(END, loc))]);
  }

  /** A call of an intrinsic library that the backend lowers to stores of its own: the simd library's stores, the math3d
   * library's products (16 elements from the offset on, or a batch) and the f16 library's packing. */
  private vectorStore(e: IrExpr & { kind: "call" }): IrExpr | null {
    const lib = this.libraries.find((l) => isIntrinsicMember(l, e.callee));
    if (!lib) return null;
    const [group, member] = intrinsicMemberName(lib, e.callee).split(".static:"), before: IrStmt[] = [];
    const count = lib.library === "simd" ? (group === "v128" ? VECTOR_STORES[member ?? ""] : undefined) : lib.library === "math3d" && /^mulF/.test(group!) ? 16 : undefined;
    if (count !== undefined) {
      if (this.own.own(e.args[0]!, this.fn)) return e;
      const arr = this.held(e.args[0]!, e.args.slice(1), before), from = this.held(e.args[1]!, e.args.slice(2), before);
      return this.around(before, { ...e, args: [arr, from, ...e.args.slice(2)] }, [this.range(arr, from, this.num(count, e.loc))]);
    }
    if (lib.library === "simd") return e;
    const arrays = e.args.filter((a) => a.type.kind === "bytes" && !this.own.own(a, this.fn));
    // The library's own loops write through locals; the ones the backend takes over need plain arguments anyway.
    if (!arrays.length || !arrays.every((a) => a.kind === "varRef")) return e;
    return this.around(arrays.map((a) => this.load(a)), e, arrays.map((a) => this.range(a, this.num(0, e.loc), this.num(END, e.loc))));
  }

  /** Whether `e` calls the page or untyped code with an array that may be the page's, by itself or in a literal. */
  private handsOver(e: IrExpr): boolean {
    if (!HANDS_OVER.has(e.kind) || (e.kind === "jsOp" && e.op !== "construct" && !e.op.startsWith("call"))) return false;
    const carries = (a: IrExpr): boolean => {
      if (CROSSINGS.has(a.kind)) return carries((a as IrExpr & { value: IrExpr }).value);
      if (a.kind === "recordLit") return a.fields.some((f) => carries(f.value));
      if (a.kind === "bytesIntrinsic" && a.method === "buffer") return !this.own.own(a.receiver, this.fn);
      return a.type.kind === "bytes" && !this.own.own(a, this.fn);
    };
    return ((e as { args?: IrExpr[] }).args ?? []).some((a) => (CROSSINGS.has(a.kind) || a.kind === "bytesIntrinsic" && a.method === "buffer") && carries(a));
  }
  /** Such a call. It gets the page's own array, so what it writes is where it belongs; the copy is read again when it
   * returns or throws. */
  private handedOver(e: IrExpr): IrExpr {
    const { type, loc } = e, before: IrStmt[] = [];
    let call = e as IrExpr & { args: IrExpr[]; callee?: IrExpr | string; receiver?: IrExpr; recv?: IrExpr };
    if (!everyExpr(e, { expr: (x) => !AWAITS(x) && x.kind !== "yieldExpr", stmt: () => true })) {
      // What an argument waits for is waited for first; the arguments before it are evaluated ahead of it.
      if (![call.callee, call.receiver, call.recv].every((x) => x === undefined || typeof x === "string" || everyExpr(x, this.quiet.idle))) return e;
      const value = (a: IrExpr): IrExpr => {
        if (a.kind === "closure" || a.kind === "numLit" || a.kind === "strLit") return a;
        if (CROSSINGS.has(a.kind)) return { ...a, value: value((a as IrExpr & { value: IrExpr }).value) } as IrExpr;
        const at = this.temp(a.type, a.loc);
        before.push(this.keep(at, a));
        return at;
      };
      call = { ...call, args: call.args.map(value) };
    }
    if (type.kind === "void") return { kind: "seqExpr", stmts: [...before, ...this.lent([{ kind: "exprStmt", expr: call, loc }], loc)], result: this.op("bytes.pageFlush", [], loc).expr, type, loc };
    const result = this.temp(type, loc);
    return { kind: "seqExpr", stmts: [...before, { kind: "varDecl", localId: result.localId, init: null, loc }, ...this.lent([{ kind: "assign", localId: result.localId, value: call, loc }], loc)], result, type, loc };
  }
  /** `stmts` with what they hand to the page read back at their end, however they end. */
  private lent(stmts: IrStmt[], loc: IrExpr["loc"]): IrStmt[] {
    const mark = this.temp(F64, loc);
    return [this.keep(mark, { kind: "libCall", fn: "bytes.pageLend", args: [], type: F64, loc }), { kind: "tryCatch", tryBody: stmts, catchBody: null, catchLocalId: null, finallyBody: [this.op("bytes.pageReturn", [mark], loc)], loc }];
  }
  /** Whether a loop hands arrays to the page and itself reads no element one of them may hold: they are read back once,
   * after it. */
  private lends(loop: IrStmt): boolean {
    let some = false;
    return everyStmt(loop, {
      stmt: (s) => this.quiet.passesOver(s),
      expr: (e) => {
        if (this.handsOver(e)) some = true;
        const called = e.kind === "dynCall" ? e.callee : e.kind === "dynInvoke" ? e.recv : null;
        return called !== null ? called.kind === "dynFromJsval" : this.quiet.seesNoPageArray(e, this.own, this.fn);
      },
    }) && some;
  }
  /** `next`, which waits for what a call of the page's answers: an array the call was given is read again when it is. */
  private awaited(e: IrExpr, next: IrExpr): IrExpr {
    const arrays = new Map<string, IrExpr & { kind: "varRef" }>();
    everyExpr(e, { stmt: () => true, expr: (x) => {
      if (HANDS_OVER.has(x.kind)) for (const a of (x as { args?: IrExpr[] }).args ?? []) {
        const v = CROSSINGS.has(a.kind) ? (a as IrExpr & { value: IrExpr }).value : a;
        if (v.kind === "varRef" && v.type.kind === "bytes" && this.fixed.has(v.localId) && !this.own.own(v, this.fn)) arrays.set(v.localId, v);
      }
      return true;
    } });
    return arrays.size ? this.around([], next, [...arrays.values()].map((a) => this.op("bytes.pageLoad", [a]))) : next;
  }
}

/** `mod` with the writes that may hit a page array's copy sent on to the page's array. `notes`: whether a loop leaves some
 * of them to the flush after it, which a throw on the way out has to do instead (backend/wasmgc/bytes.ts). */
export function syncPageArrayWrites(mod: IrModule): { mod: IrModule; notes: boolean } {
  const own = new OwnArrays(mod), constants = new Set((mod.globals ?? []).filter((g) => !g.mutable).map((g) => g.id));
  const libraries = (mod.intrinsics ?? []).filter((l) => intrinsicModule(mod, l.library) === l), quiet = new Quiet(mod, own, libraries);
  let changed = false, notes = false;
  const functions = mod.functions.map((fn) => {
    const rewriter = new Rewriter(fn, own, quiet, constants, libraries), body = rewriter.list(fn.body);
    if (!rewriter.synced) return fn;
    changed = true;
    if (!notes) everyStmtList(body, { stmt: () => !notes, expr: (e) => { if (e.kind === "libCall" && e.fn.startsWith("bytes.pageNote")) notes = true; return !notes; } });
    return { ...fn, body, locals: [...fn.locals, ...rewriter.added] };
  });
  return changed ? { mod: { ...mod, functions }, notes } : { mod, notes };
}
