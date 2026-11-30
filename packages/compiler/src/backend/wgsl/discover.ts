/* Kernel discovery (opt-in: the compile option experimentalKernelDiscovery). It lists every loop of a lowered program
 * and says whether its body has a data-parallel form a WGSL kernel could compute: one invocation per iteration of a
 * counted loop, reading typed arrays at indices affine in the induction variable and writing only its own iteration's
 * elements. Otherwise it gives the first reason why not. It reads the IR after lowering, so a library compiled in is
 * seen as it was compiled. An untyped JavaScript loop shows the untyped operations the frontend left in it, and that
 * is the point: the reasons tell the other passes what would unlock a loop. Nothing is lowered.
 *
 * With "count", every loop also reports its trips to the page at run time (globalThis.__kernelDiscovery: enter(site,
 * bound, start, inclusive, step) once per entry of a counted loop whose bound can be read again, step(site) once per
 * iteration of any other loop). The report then carries trips per frame. */
import type { IrExpr, IrFunction, IrModule, IrStmt, IrType, SrcLoc } from "../../ir/ir.js";

export const DISCOVERY_REFUSAL_CODE = "SC3020";
export type DiscoveryMode = "report" | "count";

/** What blocks a loop, coarsely, so that the totals say what would unlock the most loops. */
export type RefusalCategory =
  | "shape" | "untyped" | "call" | "allocation" | "js-array" | "object" | "control" | "carried"
  | "gather" | "scatter" | "dependence" | "storage" | "other";

export interface DiscoveredLoop {
  site: number;
  function: string;
  file: string;
  line: number;
  form: "for" | "while" | "doWhile" | "forOf";
  /** Loops around it in its function. */
  depth: number;
  verdict: "accept" | "refuse";
  code?: typeof DISCOVERY_REFUSAL_CODE;
  category?: RefusalCategory;
  reason?: string;
  /** Accepted loops: "exact" when the body only copies, compares and does integer work, else "relaxed". */
  precision?: "exact" | "relaxed";
  reads: string[];
  writes: string[];
  /** Numbers the body reads from outside the loop: the kernel's uniforms. */
  uniforms: string[];
  /** Accepted loops: the locals the loop folds (a reduction each iteration contributes to in any order), with the
   * fold and its precision. */
  reductions?: { name: string; op: "sum" | "min" | "max" | "or" | "and" | "xor"; precision: "exact" | "relaxed" }[];
  /** Accepted loops: what a run must check before it can take the kernel (an untyped loop's types, and that written
   * arrays do not overlap read ones). A run whose check fails runs the loop. */
  guards?: string[];
  /** How the count mode measures its trips. */
  counted: "entry" | "iteration";
}

export interface DiscoveryReport {
  schema: "scriptw-kernel-discovery/1";
  loops: DiscoveredLoop[];
  summary: { loops: number; accepted: number; refused: Partial<Record<RefusalCategory, number>> };
}

export interface DiscoveryOptions {
  /** 1-based line of a source position, when the source text is known. */
  lineOf?: (loc: SrcLoc) => number;
  /** How a file is named in the report (relative to the program, say). */
  fileName?: (file: string) => string;
  /** Each loop statement with its entry, as found (a lowering keys its sites by the statement). */
  onLoop?: (loop: IrStmt, entry: DiscoveredLoop) => void;
}

class Refusal extends Error {
  constructor(readonly category: RefusalCategory, message: string) { super(message); }
}
const refuse = (category: RefusalCategory, message: string): never => { throw new Refusal(category, message); };

/** A local's display name: IR ids are `<name>.<n>`. */
const nameOf = (id: string): string => id.replace(/\.\d+$/, "");
/** A function's display name: `%m0.<name>%<hash>` for a module function of a compiled-in package. */
export const functionName = (name: string): string => name.replace(/^%m\d+\./, "").replace(/%[0-9a-f]{6,}$/, "");

const isNumeric = (t: IrType | undefined): boolean => t !== undefined && (t.kind === "f64" || t.kind === "bool");
const typeOf = (e: IrExpr): IrType | undefined => (e as { type?: IrType }).type;
const untypedKind = (t: IrType | undefined): boolean => t !== undefined && (t.kind === "dyn" || t.kind === "jsval");

/** Pure Math members: deterministic, no program code. Integer-exact ones keep a loop exact. */
const PURE_MATH = new Set(["abs", "acos", "acosh", "asin", "asinh", "atan", "atan2", "atanh", "cbrt", "ceil", "clz32", "cos", "cosh", "exp",
  "expm1", "floor", "fround", "hypot", "imul", "log", "log10", "log1p", "log2", "max", "min", "pow", "round", "sign", "sin", "sinh", "sqrt",
  "tan", "tanh", "trunc"]);
const EXACT_MATH = new Set(["abs", "ceil", "clz32", "floor", "fround", "imul", "max", "min", "round", "sign", "trunc"]);
const FLOAT_OPS = new Set(["+", "-", "*", "/", "%", "**"]);
const INT_ELEMS = new Set(["u8", "u8c", "i8", "u16", "i16", "u32", "i32"]);
const NARROW_ELEMS = new Set(["u8", "u8c", "i8", "u16", "i16", "f16"]);
/** DataView accesses of one 32-bit word, and the word's kind. */
const DV_WORDS: Record<string, string> = { dvGetFloat32: "f32", dvSetFloat32: "f32", dvGetInt32: "i32", dvSetInt32: "i32", dvGetUint32: "u32", dvSetUint32: "u32" };

/** An index as `scale * i + [min, max]`, with `symbolic` when an invariant number is added in, and `inner` when an inner
 * loop's variable with no literal range is (the index then varies within one iteration). */
export interface Affine { scale: number; min: number; max: number; symbolic: boolean; inner?: boolean; symScale?: boolean }
const constAff = (v: number): Affine => ({ scale: 0, min: v, max: v, symbolic: false });

interface Access { array: string; index: Affine; text: string }

/** The facts about one loop the classifier collects on its walk. */
class LoopFacts {
  readonly reads: Access[] = [];
  readonly writes: Access[] = [];
  readonly uniforms = new Set<string>();
  float = false;
  /** An untyped loop's run-time checks, in the order found. */
  readonly guards = new Set<string>();
  /** The arrays held in locals, by local id, and the numbers read from outside the loop, by local id: what a
   * lowering binds. */
  readonly arrays = new Map<string, PlanArray>();
  readonly scalars = new Map<string, PlanScalar>();
  readonly reductions: NonNullable<DiscoveredLoop["reductions"]> = [];
  /** Reduction updates by statement: the local folded, the fold, and the values folded in. */
  readonly updates = new Map<IrStmt, { id: string; op: Fold; values: IrExpr[] }>();
  constructor(readonly induction: string, readonly step: number, readonly outerWrites: Set<string>, readonly fieldWrites: Set<string>,
    readonly module: ModuleFacts, readonly locals: ReadonlyMap<string, IrExpr>, readonly fn: IrFunction | null = null) {}
}

/** Every local a statement list assigns or declares, and every field name it writes, at any depth. */
function writesOf(stmts: IrStmt[]): { locals: Set<string>; declared: Set<string>; fields: Set<string> } {
  const locals = new Set<string>(), declared = new Set<string>(), fields = new Set<string>();
  const visit = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    const o = n as { kind?: string; localId?: string; field?: string; name?: string };
    if ((o.kind === "assign" || o.kind === "assignExpr" || o.kind === "incDec") && o.localId) locals.add(o.localId);
    if (o.kind === "varDecl" && o.localId) declared.add(o.localId);
    if ((o.kind === "fieldSet" || o.kind === "recordSet") && (o.field ?? o.name)) fields.add(String(o.field ?? o.name));
    for (const v of Object.values(n)) if (v && typeof v === "object") visit(v);
  };
  visit(stmts);
  return { locals, declared, fields };
}

/** The first statement-order access of `id` in `stmts` at the top level: a write (the body sets it before using it) or
 * anything else. */
function writtenFirst(stmts: IrStmt[], id: string): boolean {
  const mentions = (n: unknown): boolean => {
    if (!n || typeof n !== "object") return false;
    if (Array.isArray(n)) return n.some(mentions);
    const o = n as { localId?: string };
    if (o.localId === id) return true;
    return Object.values(n).some((v) => v && typeof v === "object" && mentions(v));
  };
  for (const s of stmts) {
    if (s.kind === "assign" && s.localId === id) return !mentions(s.value);
    if (mentions(s)) return false;
  }
  return false;
}

/** A short source-like text of an expression, for messages. */
function exprText(e: IrExpr): string {
  switch (e.kind) {
    case "numLit": return String(e.value);
    case "varRef": return nameOf(e.localId);
    case "bin": return `${exprText(e.left)} ${e.op} ${exprText(e.right)}`;
    case "fieldGet": case "recordGet": return `${exprText((e as IrExpr & { obj: IrExpr }).obj)}.${(e as IrExpr & { field: string }).field}`;
    case "bytesIntrinsic": return e.method === "get" ? `${exprText(e.receiver!)}[${exprText(e.args[0]!)}]` : `${exprText(e.receiver!)}.${e.method}`;
    case "call": {
      const callee = String((e as { callee?: unknown }).callee), args = (e as IrExpr & { args: IrExpr[] }).args;
      // An untyped property read or element read the frontend routes through a class dispatcher.
      if (callee.startsWith("%dyn.class.property.") && args.length === 1) return `${exprText(args[0]!)}.<property>`;
      if (callee === "%dyn.class.index.get" && args.length === 2) return `${exprText(args[0]!)}[${exprText(args[1]!)}]`;
      return `${functionName(callee)}(…)`;
    }
    case "libCall": return e.fn === "dyn.compare" && e.args[2]?.kind === "strLit" ? `${exprText(e.args[0]!)} ${(e.args[2] as IrExpr & { value: string }).value} ${exprText(e.args[1]!)}` : `${e.fn}(…)`;
    case "dynFrom": return exprText((e as IrExpr & { value: IrExpr }).value);
    case "unary": return `${e.op}${exprText((e as IrExpr & { operand: IrExpr }).operand)}`;
    default: return e.kind;
  }
}
const stmtText = (s: IrStmt | null): string => !s ? "none" : s.kind === "assign" ? `${nameOf(s.localId)} = ${exprText(s.value)}` : s.kind === "exprStmt" ? exprText(s.expr) : s.kind;

export type Fold = "sum" | "sum32" | "min" | "max" | "or" | "and" | "xor";
const sameExpr = (a: IrExpr, b: IrExpr): boolean => JSON.stringify(a, (k, v) => (k === "loc" ? undefined : v)) === JSON.stringify(b, (k, v) => (k === "loc" ? undefined : v));
const isRef = (e: IrExpr | undefined, id: string): boolean => !!e && unwrap(e).kind === "varRef" && (unwrap(e) as IrExpr & { localId: string }).localId === id;
const strOf = (e: IrExpr | undefined): string => (e?.kind === "strLit" ? (e as IrExpr & { value: string }).value : "");

/** One update of a local the loop folds, `id = id ⊕ value` (or `Math.min/max(id, value)`, or `if (value < id) id =
 * value`): the fold and the value, or null. */
function foldUpdate(s: IrStmt, id: string): { op: Fold; values: IrExpr[] } | null {
  const bitwise: Record<string, Fold> = { "|": "or", "&": "and", "^": "xor" };
  const binary = (v: IrExpr): { op: string; a: IrExpr; b: IrExpr } | null => {
    const x = unwrap(v);
    if (x.kind === "bin") return { op: x.op as string, a: x.left, b: x.right };
    if (x.kind === "libCall" && (x.fn === "dyn.arithmetic" || x.fn === "dyn.bitwise") && x.args.length === 3) return { op: strOf(x.args[2]), a: x.args[0]!, b: x.args[1]! };
    if (x.kind === "libCall" && x.fn === "dyn.add" && x.args.length === 2) return { op: "+", a: x.args[0]!, b: x.args[1]! };
    return null;
  };
  if (s.kind === "assign" && s.localId === id) {
    const v = unwrap(s.value);
    // `(id + value) | 0`: an int32 sum.
    const t = binary(v);
    if (t && t.op === "|" && unwrap(t.b).kind === "numLit" && (unwrap(t.b) as IrExpr & { value: number }).value === 0) {
      const inner = binary(t.a);
      if (inner?.op === "+" && isRef(inner.a, id) && !mentions(inner.b, id)) return { op: "sum32", values: [inner.b] };
      if (inner?.op === "+" && isRef(inner.b, id) && !mentions(inner.a, id)) return { op: "sum32", values: [inner.a] };
    }
    if (t && (t.op === "+" || bitwise[t.op])) {
      const op: Fold = t.op === "+" ? "sum" : bitwise[t.op]!;
      if (isRef(t.a, id) && !mentions(t.b, id)) return { op, values: [t.b] };
      if (isRef(t.b, id) && !mentions(t.a, id)) return { op, values: [t.a] };
    }
    if (v.kind === "libCall" && (v.fn === "math.min" || v.fn === "math.max") && v.args.length === 2) {
      const [a, b] = v.args as [IrExpr, IrExpr];
      const op: Fold = v.fn === "math.min" ? "min" : "max";
      if (isRef(a, id) && !mentions(b, id)) return { op, values: [b] };
      if (isRef(b, id) && !mentions(a, id)) return { op, values: [a] };
    }
    return null;
  }
  // `if (value < id) id = value;` (or >, <=, >=, either side): a min or a max with JavaScript's comparison.
  if (s.kind === "if" && !s.else_?.length && s.then.length === 1 && s.then[0]!.kind === "assign" && s.then[0]!.localId === id) {
    const set = unwrap((s.then[0] as IrStmt & { value: IrExpr }).value);
    const c = binary(s.cond) ?? (() => { const x = unwrap(s.cond); return x.kind === "libCall" && x.fn === "dyn.compare" ? { op: strOf(x.args[2]), a: x.args[0]!, b: x.args[1]! } : null; })();
    if (!c || !["<", "<=", ">", ">="].includes(c.op) || mentions(set, id)) return null;
    const lt = c.op === "<" || c.op === "<=";
    if (isRef(c.b, id) && sameExpr(unwrap(c.a), set)) return { op: lt ? "min" : "max", values: [set] };
    if (isRef(c.a, id) && sameExpr(unwrap(c.b), set)) return { op: lt ? "max" : "min", values: [set] };
  }
  return null;
}
function mentions(n: unknown, id: string): boolean { return JSON.stringify(n).includes(`"localId":"${id}"`); }

/** The locals the body only folds: every mention of each is inside its updates, all with one fold. */
function findReductions(body: IrStmt[], ids: Iterable<string>): Map<string, { op: Fold; updates: Map<IrStmt, IrExpr[]> }> {
  const out = new Map<string, { op: Fold; updates: Map<IrStmt, IrExpr[]> }>();
  for (const id of ids) {
    const updates = new Map<IrStmt, IrExpr[]>();
    let op: Fold | null = null, ok = true;
    const visit = (list: IrStmt[]): void => {
      for (const st of list) {
        const u = foldUpdate(st, id);
        if (u) { if (op && op !== u.op) ok = false; op = u.op; updates.set(st, u.values); continue; }
        if (st.kind === "if") { if (mentions(st.cond, id)) ok = false; visit(st.then); if (st.else_) visit(st.else_); continue; }
        if (st.kind === "block") { visit((st as IrStmt & { body: IrStmt[] }).body); continue; }
        // An inner counted loop folding the same local: still a fold of the outer iteration's values.
        if (st.kind === "for" && !mentions([st.init, st.cond, st.update], id)) { visit(st.body); continue; }
        if (mentions(st, id)) ok = false;
      }
    };
    visit(body);
    if (ok && op && updates.size) out.set(id, { op, updates });
  }
  return out;
}

/** An array a lowering binds: keyed by its local's id, or `field:<text>` for one read from a field (`r.view`), with the
 * expression the call passes. `word`: accessed as 32-bit words through a DataView. */
export interface PlanArray { name: string; elem: string; untyped: boolean; read: boolean; written: boolean; expr?: IrExpr; word?: boolean }
/** A number a lowering passes: a local (by id), a field (`field:<text>`, with its expression), or an array's length
 * (`len:<array key>`). */
export interface PlanScalar { name: string; untyped: boolean; expr?: IrExpr; lengthOf?: string }

/** Typed-array constructors by global name, and their element kinds. */
const ELEM_OF_CTOR: Record<string, string> = { Float32Array: "f32", Float64Array: "f64", Int32Array: "i32", Uint32Array: "u32", Int16Array: "i16",
  Uint16Array: "u16", Int8Array: "i8", Uint8Array: "u8", Uint8ClampedArray: "u8c", BigInt64Array: "i64", BigUint64Array: "u64", Float16Array: "f16" };
const CTOR_OF_ELEM: Record<string, string> = Object.fromEntries(Object.entries(ELEM_OF_CTOR).map(([c, e]) => [e, c]));

/** What the whole program says about untyped properties that hold typed arrays: for each property key, the element
 * kind of every typed array stored under it (from object literals, assignments and the frontend's property helpers),
 * or null when the stores disagree or store something else. An untyped loop's guard checks the kind at run time; this
 * only says which kind to compile for. */
export class ModuleFacts {
  /** `%dyn.class.property.<hash>` helpers: the key each reads or writes. */
  private readonly helperKeys = new Map<string, { key: string; setter: boolean }>();
  /** Module globals holding a typed-array constructor (`var F32 = Float32Array`). */
  private readonly ctorGlobals = new Map<string, string>();
  private readonly keyKinds = new Map<string, string | null>();
  /** The program's functions by name, for inlining small callees into a loop. */
  readonly functions: ReadonlyMap<string, IrFunction>;
  /** Each function's call sites (caller and arguments), and functions referenced other than as a callee. */
  private readonly callSites = new Map<string, { f: IrFunction; args: IrExpr[] }[]>();
  private readonly asValue = new Set<string>();

  constructor(mod: IrModule) {
    this.functions = new Map(mod.functions.map((f) => [f.name, f]));
    for (const f of mod.functions) {
      const walk = (n: unknown): void => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        const o = n as { kind?: string; callee?: string; args?: IrExpr[] };
        if (o.kind === "call" && o.callee && this.functions.has(o.callee)) this.callSites.set(o.callee, [...(this.callSites.get(o.callee) ?? []), { f, args: o.args ?? [] }]);
        for (const [k, v] of Object.entries(n)) {
          if (typeof v === "string" && k !== "callee" && k !== "name" && this.functions.has(v)) this.asValue.add(v);
          if (v && typeof v === "object") walk(v);
        }
      };
      walk(f.body);
    }
    const strKey = (e: IrExpr | undefined): string | null => (e?.kind === "strLit" ? (e as IrExpr & { value: string }).value : null);
    for (const f of mod.functions) {
      if (!f.name.startsWith("%dyn.class.property.")) continue;
      let found: { key: string; setter: boolean } | null = null;
      const look = (n: unknown): void => {
        if (found || !n || typeof n !== "object") return;
        if (Array.isArray(n)) { for (const x of n) look(x); return; }
        const o = n as { kind?: string; fn?: string; key?: IrExpr; args?: IrExpr[] };
        if (o.kind === "dynKeyGet" && strKey(o.key) !== null) found = { key: strKey(o.key)!, setter: false };
        else if (o.kind === "libCall" && o.fn === "dyn.keySet" && strKey(o.args?.[1]) !== null) found = { key: strKey(o.args![1])!, setter: true };
        else for (const v of Object.values(n)) if (v && typeof v === "object") look(v);
      };
      look(f.body);
      if (found) this.helperKeys.set(f.name, found);
    }
    // A local the function declares once and never assigns again: a value stored from it is its initializer (an
    // untyped `const next = new F64(n); this._anchor = next`). A wrong kind costs only a failed guard at run time.
    let defs: ReadonlyMap<string, IrExpr> = new Map();
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { for (const x of n) walk(x); return; }
      const o = n as { kind?: string; localId?: string; value?: IrExpr; fn?: string; args?: IrExpr[]; callee?: string; fields?: { key: IrExpr; value: IrExpr }[] };
      if (o.kind === "assign" && o.localId?.startsWith("%g.") && o.value?.kind === "libCall" && o.value.fn === "bytes.constructor") {
        const name = strKey(o.value.args[0]);
        if (name && ELEM_OF_CTOR[name]) this.ctorGlobals.set(o.localId, ELEM_OF_CTOR[name]!);
      }
      if (o.kind === "dynObjLit") for (const fl of o.fields ?? []) { const k = strKey(fl.key); if (k !== null) this.store(k, fl.value, defs); }
      if (o.kind === "libCall" && o.fn === "dyn.keySet" && strKey(o.args?.[1]) !== null) this.store(strKey(o.args![1])!, o.args![2]!, defs);
      if (o.kind === "call" && o.callee && o.args?.length === 2) { const h = this.helperKeys.get(o.callee); if (h?.setter) this.store(h.key, o.args[1]!, defs); }
      for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
    };
    // (A property helper's own dyn.keySet forwards its parameter: its callers' values are the stores.)
    for (const f of mod.functions) {
      if (f.name.startsWith("%dyn.class.property.")) continue;
      const all = localDefinitions(f.body), assigned = new Set<string>();
      const scan = (n: unknown): void => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) { for (const x of n) scan(x); return; }
        const o = n as { kind?: string; localId?: string };
        if (o.kind === "assign" && o.localId) assigned.add(o.localId);
        for (const v of Object.values(n)) if (v && typeof v === "object") scan(v);
      };
      scan(f.body);
      defs = new Map([...all].filter(([id]) => !assigned.has(id)));
      walk(f.body);
    }
  }

  private store(key: string, value: IrExpr, defs: ReadonlyMap<string, IrExpr>): void {
    let v = unwrap(value);
    for (let hops = 0; v.kind === "varRef" && typeOf(v)?.kind !== "bytes" && defs.has(v.localId) && hops < 3; hops++) v = unwrap(defs.get(v.localId)!);
    if (v.kind === "unitLit" || (v.kind as string) === "nullLit") return;
    const k = this.elemOf(v), prev = this.keyKinds.get(key);
    this.keyKinds.set(key, prev === undefined ? k : prev === k ? k : null);
  }

  /** The element kind of a value that is a typed array, or null. */
  elemOf(e: IrExpr): string | null {
    const v = unwrap(e), t = typeOf(v);
    if (t?.kind === "bytes") return (t as IrType & { elem: string }).elem;
    if (v.kind === "jsOp" && v.op === "construct" && v.args[0]?.kind === "jsOp" && v.args[0].op === "globalGet") return ELEM_OF_CTOR[v.args[0].name ?? ""] ?? null;
    if (v.kind === "call" && String(v.callee).startsWith("%class.construct:") && v.args[0]?.kind === "varRef") return this.ctorGlobals.get(v.args[0].localId) ?? null;
    return null;
  }

  /** The element kind every caller passes as parameter `k` of `fnName`, or null (a caller passes something else, or
   * the function is used as a value and its callers are not all visible). */
  paramKind(fnName: string, k: number, depth = 0): string | null {
    if (depth > 2 || this.asValue.has(fnName)) return null;
    const sites = this.callSites.get(fnName) ?? [];
    if (sites.length === 0) return null;
    let kind: string | null = null;
    for (const { f, args } of sites) {
      const a = args[k];
      if (!a) return null;
      const v = unwrap(a);
      let here: string | null = typeOf(v)?.kind === "bytes" ? (typeOf(v) as IrType & { elem: string }).elem : null;
      if (!here && v.kind === "varRef") {
        const init = localDefinitions(f.body).get(v.localId);
        const p = f.params.findIndex((q) => q.localId === v.localId);
        here = init ? this.readKind(init) : p >= 0 ? this.paramKind(f.name, p, depth + 1) : null;
      } else if (!here) here = this.readKind(v);
      if (!here || (kind && kind !== here)) return null;
      kind = here;
    }
    return kind;
  }

  /** The key a property helper reads or writes, or null for any other function. */
  helperKey(name: string): { key: string; setter: boolean } | null { return this.helperKeys.get(name) ?? null; }

  /** The key an untyped property read reads: a getter helper's call or a dynKeyGet of a literal key. */
  readKey(e: IrExpr): string | null {
    const v = unwrap(e);
    if (v.kind === "call" && (v as IrExpr & { args: IrExpr[] }).args.length === 1) { const h = this.helperKeys.get(String(v.callee)); return h && !h.setter ? h.key : null; }
    if (v.kind === "dynKeyGet" && (v as IrExpr & { key: IrExpr }).key.kind === "strLit") return ((v as IrExpr & { key: IrExpr }).key as IrExpr & { value: string }).value;
    return null;
  }

  /** The element kind stored under the key an untyped property read reads (a helper call or a dynKeyGet), or null. */
  readKind(e: IrExpr): string | null {
    const v = unwrap(e);
    if (v.kind === "call" && (v as IrExpr & { args: IrExpr[] }).args.length === 1) {
      const h = this.helperKeys.get(String(v.callee));
      return h && !h.setter ? this.keyKinds.get(h.key) ?? null : null;
    }
    if (v.kind === "dynKeyGet" && (v as IrExpr & { key: IrExpr }).key.kind === "strLit") return this.keyKinds.get(((v as IrExpr & { key: IrExpr }).key as IrExpr & { value: string }).value) ?? null;
    return this.elemOf(v);
  }
}

/** The size of an IR subtree, in nodes. */
function sizeOf(n: unknown): number {
  if (!n || typeof n !== "object") return 0;
  if (Array.isArray(n)) return n.reduce((a: number, x) => a + sizeOf(x), 0);
  let k = (n as { kind?: unknown }).kind ? 1 : 0;
  for (const [key, v] of Object.entries(n)) if (key !== "loc" && key !== "type" && v && typeof v === "object") k += sizeOf(v);
  return k;
}

/** A copy of a loop in which each call of a small function or method (one `return <value>` or one statement, no loop,
 * at most 80 nodes, not async) is its body, with each parameter bound to its argument (a fresh local unless the
 * argument is a local or a literal). Inlined bodies are inlined again, three deep. The classifier then sees through
 * view accessors (`ps.getVy(i)`), wrappers (`sqrt(v)`) and the like; anything the body does is judged as if written in
 * the loop. */
export function inlineCalls(loop: IrStmt, functions: ReadonlyMap<string, IrFunction>): IrStmt {
  let fresh = 0;
  /** One statement; or local work (declarations and assignments of its own locals and parameters) then `return
   * <value>`. No loop, at most 80 nodes, not async. */
  const inlinable = (name: string): IrFunction | null => {
    const f = functions.get(name);
    if (!f || (f as unknown as { async?: unknown }).async || (f as unknown as { generator?: unknown }).generator || f.body.length === 0) return null;
    if (sizeOf(f.body) > 80 || JSON.stringify(f.body).includes('"kind":"for"') || JSON.stringify(f.body).includes('"kind":"while"')) return null;
    const last = f.body[f.body.length - 1]!;
    if (f.body.length === 1) return (last.kind === "return" && last.value) || last.kind === "exprStmt" ? f : null;
    if (last.kind !== "return" || !last.value) return null;
    const own = new Set([...f.params.map((p) => p.localId), ...f.body.filter((st) => st.kind === "varDecl").map((st) => (st as IrStmt & { localId: string }).localId)]);
    return f.body.slice(0, -1).every((st) => (st.kind === "varDecl" || st.kind === "assign") && own.has((st as IrStmt & { localId: string }).localId)) ? f : null;
  };
  /** A multi-statement body's locals and assigned parameters, renamed to fresh ids so two inlined copies never share one. */
  const renameLocals = (f: IrFunction, tag: number): Map<string, string> => {
    const ids = new Map<string, string>();
    for (const st of f.body) if (st.kind === "varDecl" || st.kind === "assign") { const id = (st as IrStmt & { localId: string }).localId; ids.set(id, `%inl${tag}.${id}`); }
    return ids;
  };
  const renamed = (n: unknown, ids: Map<string, string>): unknown => {
    if (!n || typeof n !== "object") return n;
    if (Array.isArray(n)) return n.map((x) => renamed(x, ids));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) out[k] = k === "localId" && typeof v === "string" && ids.has(v) ? ids.get(v) : k === "loc" || k === "type" ? v : renamed(v, ids);
    return out;
  };
  const substitute = (n: unknown, params: Map<string, IrExpr>): unknown => {
    if (!n || typeof n !== "object") return n;
    if (Array.isArray(n)) return n.map((x) => substitute(x, params));
    const o = n as { kind?: string; localId?: string };
    if (o.kind === "varRef" && o.localId && params.has(o.localId)) return structuredClone(params.get(o.localId)!);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) out[k] = k === "loc" || k === "type" ? v : substitute(v, params);
    return out;
  };
  /** The callee's parameters bound to `args`: the declarations of the arguments that need a local, and the map. */
  const bind = (f: IrFunction, args: IrExpr[], loc: SrcLoc): { decls: IrStmt[]; params: Map<string, IrExpr> } => {
    const decls: IrStmt[] = [], params = new Map<string, IrExpr>();
    const tag = fresh++;
    f.params.forEach((p, k) => {
      const a = args[k] ?? ({ kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc } as IrExpr);
      if (a.kind === "varRef" || a.kind === "numLit" || a.kind === "boolLit") { params.set(p.localId, a); return; }
      const id = `%inl${tag}.${p.name}.0`;
      decls.push({ kind: "varDecl", localId: id, init: a, loc } as IrStmt);
      params.set(p.localId, { kind: "varRef", localId: id, type: a.type, loc } as IrExpr);
    });
    return { decls, params };
  };
  const rewrite = (n: unknown, depth: number): unknown => {
    if (!n || typeof n !== "object") return n;
    if (Array.isArray(n)) return n.map((x) => rewrite(x, depth));
    const o = n as { kind?: string; callee?: string; args?: IrExpr[]; expr?: IrExpr; loc?: SrcLoc; type?: IrType };
    // A call as a statement: the callee's statement (or its value, dropped) in a block.
    if (o.kind === "exprStmt" && o.expr?.kind === "call" && depth < 3) {
      const call = o.expr as IrExpr & { callee: string; args: IrExpr[] };
      const f = inlinable(call.callee);
      if (f && f.body.length === 1) {
        const args = rewrite(call.args, depth) as IrExpr[];
        const { decls, params } = bind(f, args, o.loc!);
        const only = f.body[0]!;
        const body = only.kind === "return" ? { kind: "exprStmt", expr: only.value, loc: o.loc } : only;
        return { kind: "block", body: [...decls, rewrite(substitute(body, params), depth + 1)], loc: o.loc };
      }
    }
    // A call as a value: the callee's returned value, after its arguments' declarations (and its own local work).
    if (o.kind === "call" && o.callee && depth < 3) {
      const f = inlinable(o.callee);
      if (f && f.body.length === 1 && f.body[0]!.kind === "return") {
        const args = rewrite(o.args, depth) as IrExpr[];
        const { decls, params } = bind(f, args, o.loc!);
        const value = rewrite(substitute((f.body[0] as IrStmt & { value: IrExpr }).value, params), depth + 1) as IrExpr;
        return decls.length ? { kind: "seqExpr", stmts: decls, result: value, type: o.type, loc: o.loc } : value;
      }
      if (f && f.body.length > 1) {
        // Each parameter is a fresh local holding its argument (the body may assign it); its locals are renamed.
        const args = rewrite(o.args, depth) as IrExpr[];
        const tag = fresh++, ids = renameLocals(f, tag);
        const decls: IrStmt[] = f.params.map((p, k) => {
          const id = `%inl${tag}.${p.localId}`;
          ids.set(p.localId, id);
          return { kind: "varDecl", localId: id, init: args[k] ?? ({ kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc: o.loc } as IrExpr), loc: o.loc } as IrStmt;
        });
        const body = renamed(f.body, ids) as IrStmt[];
        const value = (body[body.length - 1] as IrStmt & { value: IrExpr }).value;
        return rewrite({ kind: "seqExpr", stmts: [...decls, ...body.slice(0, -1)], result: value, type: o.type, loc: o.loc }, depth + 1);
      }
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) out[k] = k === "loc" || k === "type" ? v : rewrite(v, depth);
    return out;
  };
  return rewrite(loop, 0) as IrStmt;
}

/** The binding key of an array expression: its local's id, or `field:<text>` for a field read of an invariant object. */
export function arrayKey(e: IrExpr): string | null {
  if (e.kind === "varRef") return e.localId;
  if (e.kind === "fieldGet" || e.kind === "recordGet") return `field:${exprText(e)}`;
  return null;
}

/** A value under the frontend's conversions (dynFrom, dynFromJsval, a checked read, a sequence's result). */
export function unwrap(e: IrExpr): IrExpr {
  let v = e;
  for (;;) {
    if (v.kind === "dynFrom" || v.kind === "dynFromJsval" || v.kind === "dynCheck") v = (v as IrExpr & { value: IrExpr }).value;
    else if (v.kind === "seqExpr") v = (v as IrExpr & { result: IrExpr }).result;
    else return v;
  }
}

/** The classifier of one loop body. It throws a Refusal at the first thing a kernel cannot do. */
class Classifier {
  /** Locals declared in the body whose value is an affine index (`const b = i * 8`). */
  private readonly affineDefs = new Map<string, Affine>();
  /** Inner counted loops' induction variables with a literal range, and those without one. */
  private readonly innerRanges = new Map<string, { min: number; max: number }>();
  private readonly innerSymbolic = new Set<string>();
  /** Body locals holding int32 values (results of JavaScript's bitwise operators), whose arithmetic the GPU's
   * wrapping i32 reproduces once a bitwise operator takes it mod 2^32 again. */
  private readonly intLocals = new Set<string>();
  /** How each array is accessed: by element, or as 32-bit words through a DataView. */
  private readonly accessForm = new Map<string, "element" | "word">();
  private readonly bodyLocals = new Set<string>();

  constructor(private readonly facts: LoopFacts, bodyDeclared: Set<string>) {
    for (const id of bodyDeclared) this.bodyLocals.add(id);
  }

  /** A loop-invariant array: a local the loop does not assign, or a field read of one whose field the loop does not
   * write. Its display name, or a refusal. */
  private arrayRef(e: IrExpr, what: string, access: "read" | "written" | "none" = "none"): { name: string; elem: string } {
    const r = this.arrayRef0(e, what);
    const key = arrayKey(e);
    if (key) {
      const a = this.facts.arrays.get(key) ?? { name: r.name, elem: r.elem, untyped: untypedKind(typeOf(e)), read: false, written: false, ...(e.kind === "varRef" ? {} : { expr: e }) };
      if (access === "read") a.read = true;
      if (access === "written") a.written = true;
      this.facts.arrays.set(key, a);
    }
    return r;
  }

  private arrayRef0(e: IrExpr, what: string): { name: string; elem: string } {
    const t = typeOf(e);
    // An untyped local the loop does not assign: guarded to be a typed array of the kind the program stores in it.
    if (untypedKind(t) && e.kind === "varRef") {
      const name = nameOf(e.localId);
      if (this.facts.outerWrites.has(e.localId) || this.bodyLocals.has(e.localId)) refuse("untyped", `${what} '${name}' is untyped and changes inside the loop`);
      const init = this.facts.locals.get(e.localId);
      const param = this.facts.fn ? this.facts.fn.params.findIndex((p) => p.localId === e.localId) : -1;
      const elem = init ? this.facts.module.readKind(init) : param >= 0 ? this.facts.module.paramKind(this.facts.fn!.name, param) : null;
      if (!elem) refuse("untyped", `${what} '${name}' is untyped and the program stores no single typed-array kind in it`);
      this.facts.guards.add(`'${name}' is a ${CTOR_OF_ELEM[elem!] ?? elem}`);
      return { name, elem: elem! };
    }
    if (untypedKind(t)) refuse("untyped", `${what} is untyped ('${this.text(e)}')`);
    if (t?.kind === "array") refuse("js-array", `${what} is the JS array '${this.text(e)}' (kernels read and write typed arrays)`);
    if (t?.kind !== "bytes") refuse("other", `${what} is '${this.text(e)}' of type ${t?.kind ?? "unknown"}`);
    const elem = (t as IrType & { elem: string }).elem;
    if (e.kind === "varRef") {
      if (this.facts.outerWrites.has(e.localId) || this.bodyLocals.has(e.localId)) refuse("other", `${what} '${nameOf(e.localId)}' changes inside the loop`);
      return { name: nameOf(e.localId), elem };
    }
    if (e.kind === "fieldGet" || e.kind === "recordGet") {
      const f = e as IrExpr & { obj: IrExpr; field: string };
      if (this.facts.fieldWrites.has(f.field)) refuse("object", `${what} '${this.text(e)}' is a field the loop writes`);
      this.invariantReceiver(f.obj, e);
      return { name: this.text(e), elem };
    }
    return refuse("other", `${what} is the expression '${this.text(e)}'`);
  }

  /** `a[index]`: a read of a loop-invariant typed array at an index affine in the induction variable. */
  private form(array: string, form: "element" | "word"): void {
    const had = this.accessForm.get(array);
    if (had && had !== form) refuse("other", `'${array}' is read both by element and through a DataView`);
    this.accessForm.set(array, form);
  }

  /** `view.getFloat32(offset, true)` (or Int32, Uint32; set... for a store): a 32-bit word of the DataView's bytes, at
   * an offset affine in the induction variable and a multiple of 4. */
  private wordIndex(view: IrExpr, args: IrExpr[], what: string): { array: string; index: Affine } {
    const { name: array, elem } = this.arrayRef(view, what, what.includes("written") ? "written" : "read");
    if (elem !== "u8") refuse("other", `'${array}' is not a DataView`);
    const le = args[args.length - 1];
    if (le?.kind !== "boolLit" || le.value !== true) refuse("storage", `a big-endian (or unspecified) DataView access of '${array}' (the GPU is little-endian)`);
    const aff = this.affine(args[0]!);
    if (!aff) refuse("gather", `reads '${array}' at byte '${this.text(args[0]!)}', not affine in '${nameOf(this.facts.induction)}' (a gather)`);
    if (aff!.scale % 4 !== 0 || aff!.min % 4 !== 0 || aff!.max % 4 !== 0) refuse("storage", `a DataView access of '${array}' at a byte offset that is not a multiple of 4`);
    this.form(array, "word");
    const k = arrayKey(view);
    if (k) this.facts.arrays.get(k)!.word = true;
    this.indexExpr(args[0]!);
    return { array, index: { ...aff!, scale: aff!.scale / 4, min: aff!.min / 4, max: aff!.max / 4 } };
  }

  private readElement(arr: IrExpr, index: IrExpr, text: string): void {
    const { name: array, elem } = this.arrayRef(arr, "the array read", "read");
    this.form(array, "element");
    if (elem === "i64" || elem === "u64") refuse("storage", `reads the 64-bit integer array '${array}' (WGSL has no 64-bit integers)`);
    if (elem === "f64") this.facts.float = true;
    const aff = this.affine(index);
    if (!aff) refuse("gather", `reads '${array}' at '${this.text(index)}', not affine in '${nameOf(this.facts.induction)}' (a gather)`);
    this.indexExpr(index);
    this.facts.reads.push({ array, index: aff!, text });
  }

  /** `a[index] = value`: each iteration writes only its own elements of a 32-bit or wider array. */
  private storeElement(arr: IrExpr, index: IrExpr, value: IrExpr): void {
    const { name: array, elem } = this.arrayRef(arr, "the array written", "written");
    this.form(array, "element");
    if (elem === "i64" || elem === "u64") refuse("storage", `writes the 64-bit integer array '${array}' (WGSL has no 64-bit integers)`);
    if (NARROW_ELEMS.has(elem)) refuse("storage", `writes ${elem} elements of '${array}' (WGSL storage is 32-bit words: neighbouring iterations would share a word)`);
    if (elem === "f64") this.facts.float = true;
    const aff = this.affine(index);
    if (!aff) refuse("scatter", `writes '${array}' at '${this.text(index)}', not affine in '${nameOf(this.facts.induction)}' (a scatter)`);
    if (aff!.inner) refuse("scatter", `writes '${array}' at '${this.text(index)}', which an inner loop without a literal range moves (not proven to stay in the iteration's elements)`);
    if (aff!.symScale) refuse("scatter", `writes '${array}' at '${this.text(index)}', a stride the loop's values set (not proven to keep iterations apart)`);
    this.indexExpr(index);
    this.expr(value);
    this.facts.writes.push({ array, index: aff!, text: `${array}[${this.text(index)}]` });
  }

  /** The frontend's untyped element store, `seq { %setReceiver = a; %setKey = k; %setValue = v; index.set } -> v`:
   * its parts, or null. */
  private static untypedStore(e: IrExpr): { arr: IrExpr; index: IrExpr; value: IrExpr } | null {
    if (e.kind !== "seqExpr") return null;
    const st = (e as IrExpr & { stmts: IrStmt[] }).stmts;
    if (st.length !== 4) return null;
    const [r, k, v, set] = st as [IrStmt, IrStmt, IrStmt, IrStmt];
    const decl = (s: IrStmt, prefix: string) => s.kind === "varDecl" && s.localId.startsWith(prefix) && s.init ? s.init : null;
    const arr = decl(r, "%setReceiver."), index = decl(k, "%setKey."), value = decl(v, "%setValue.");
    if (!arr || !index || !value || set.kind !== "exprStmt" || set.expr.kind !== "call" || set.expr.callee !== "%dyn.class.index.set") return null;
    return { arr, index, value };
  }

  private invariantReceiver(o: IrExpr, whole: IrExpr): void {
    if (o.kind === "varRef") {
      if (this.facts.outerWrites.has(o.localId) || this.bodyLocals.has(o.localId)) refuse("object", `'${this.text(whole)}' reads a field of an object that changes inside the loop`);
      return;
    }
    if (o.kind === "fieldGet" || o.kind === "recordGet") { this.invariantReceiver((o as IrExpr & { obj: IrExpr }).obj, whole); return; }
    if ((o as { kind: string }).kind === "selfRef" || (o as { kind: string }).kind === "thisRef") return;
    refuse("object", `'${this.text(whole)}' reads a field of '${this.text(o)}'`);
  }

  /** `e` as an affine index in the induction variable, or null. */
  affine(e: IrExpr): Affine | null {
    switch (e.kind) {
      case "dynFrom": case "dynCheck": return this.affine((e as IrExpr & { value: IrExpr }).value);
      case "numLit": return Number.isInteger(e.value) ? constAff(e.value) : null;
      case "varRef": {
        if (e.localId === this.facts.induction) return { scale: 1, min: 0, max: 0, symbolic: false };
        const def = this.affineDefs.get(e.localId);
        if (def) return def;
        const inner = this.innerRanges.get(e.localId);
        if (inner) return { scale: 0, min: inner.min, max: inner.max, symbolic: false };
        if (this.innerSymbolic.has(e.localId)) return { scale: 0, min: 0, max: 0, symbolic: true, inner: true };
        if (!this.bodyLocals.has(e.localId) && !this.facts.outerWrites.has(e.localId) && isNumeric(typeOf(e))) {
          this.facts.uniforms.add(nameOf(e.localId));
          this.facts.scalars.set(e.localId, { name: nameOf(e.localId), untyped: false });
          return { scale: 0, min: 0, max: 0, symbolic: true };
        }
        return null;
      }
      case "bin": {
        const op = e.op as string;
        const l = this.affine(e.left), r = this.affine(e.right);
        if (!l || !r) return null;
        const inner = { ...(l.inner || r.inner ? { inner: true } : {}), ...(l.symScale || r.symScale ? { symScale: true } : {}) };
        if (op === "+") return { scale: l.scale + r.scale, min: l.min + r.min, max: l.max + r.max, symbolic: l.symbolic || r.symbolic, ...inner };
        if (op === "-") return r.symbolic ? null : { scale: l.scale - r.scale, min: l.min - r.max, max: l.max - r.min, symbolic: l.symbolic, ...inner };
        if (op === "*") {
          const [k, a] = l.scale === 0 && !l.symbolic && l.min === l.max ? [l.min, r] : r.scale === 0 && !r.symbolic && r.min === r.max ? [r.min, l] : [NaN, l];
          // The induction variable times an invariant number (`y * width`): a stride the loop's values set.
          const bare = (x: Affine) => x.scale === 0 && x.symbolic && !x.inner && x.min === 0 && x.max === 0;
          if (!Number.isFinite(k) && ((bare(l) && r.scale !== 0 && !r.symScale) || (bare(r) && l.scale !== 0 && !l.symScale)))
            return { scale: 1, min: 0, max: 0, symbolic: true, symScale: true };
          if (!Number.isFinite(k)) return null;
          return { scale: a.scale * k, min: Math.min(a.min * k, a.max * k), max: Math.max(a.min * k, a.max * k), symbolic: a.symbolic && k !== 0, ...(a.inner && k !== 0 ? { inner: true } : {}) };
        }
        if ((op === "|" || op === ">>>") && r.scale === 0 && !r.symbolic && r.min === 0 && r.max === 0) return l;
        return null;
      }
      default: return null;
    }
  }

  text(e: IrExpr): string { return exprText(e); }

  expr(e: IrExpr): void {
    switch (e.kind) {
      case "numLit": if (!Number.isInteger(e.value)) this.facts.float = true; return;
      case "boolLit": return;
      case "varRef": {
        const t = typeOf(e);
        if (e.localId === this.facts.induction || this.bodyLocals.has(e.localId) || this.innerRanges.has(e.localId) || this.innerSymbolic.has(e.localId)) return;
        // An untyped number from outside the loop: a uniform, guarded to be a number.
        if (untypedKind(t)) {
          if (this.facts.outerWrites.has(e.localId)) refuse("untyped", `reads the untyped '${nameOf(e.localId)}', which changes inside the loop`);
          this.facts.guards.add(`'${nameOf(e.localId)}' is a number`);
          this.facts.uniforms.add(nameOf(e.localId));
          this.facts.scalars.set(e.localId, { name: nameOf(e.localId), untyped: true });
          return;
        }
        if (t?.kind === "bytes") refuse("other", `uses the typed array '${nameOf(e.localId)}' as a value`);
        if (!isNumeric(t)) refuse("other", `reads '${nameOf(e.localId)}' of type ${t?.kind ?? "unknown"}`);
        this.facts.uniforms.add(nameOf(e.localId));
        this.facts.scalars.set(e.localId, { name: nameOf(e.localId), untyped: false });
        return;
      }
      case "bin": {
        if (FLOAT_OPS.has(e.op as string)) this.floatIfNotInt(e);
        this.expr(e.left); this.expr(e.right);
        return;
      }
      case "unary": this.expr((e as IrExpr & { operand: IrExpr }).operand); return;
      case "ternary": this.expr(e.cond); this.expr(e.then); this.expr(e.else_); return;
      case "logical": this.expr((e as IrExpr & { left: IrExpr }).left); this.expr((e as IrExpr & { right: IrExpr }).right); return;
      case "toBool": this.expr((e as IrExpr & { operand: IrExpr }).operand); return;
      case "fieldGet": case "recordGet": {
        const t = typeOf(e);
        if (untypedKind(t)) refuse("untyped", `reads the untyped field '${this.text(e)}'`);
        if (!isNumeric(t)) refuse("object", `reads the field '${this.text(e)}' of type ${t?.kind ?? "unknown"}`);
        const f = e as IrExpr & { obj: IrExpr; field: string };
        if (this.facts.fieldWrites.has(f.field)) refuse("object", `reads the field '${this.text(e)}', which the loop writes`);
        this.invariantReceiver(f.obj, e);
        this.facts.uniforms.add(this.text(e));
        this.facts.scalars.set(`field:${this.text(e)}`, { name: this.text(e), untyped: false, expr: e });
        return;
      }
      case "bytesIntrinsic": {
        if (e.method === "length") {
          const name = this.arrayRef(e.receiver!, "the array").name, key = arrayKey(e.receiver!);
          this.facts.uniforms.add(`${name}.length`);
          if (key) this.facts.scalars.set(`len:${key}`, { name: `${name}.length`, untyped: false, lengthOf: key });
          return;
        }
        if (DV_WORDS[e.method] && e.method.startsWith("dvGet")) {
          const w = this.wordIndex(e.receiver!, e.args, "the DataView read");
          if (DV_WORDS[e.method] === "f32") this.facts.float = true;
          this.facts.reads.push({ array: w.array, index: w.index, text: this.text(e) });
          return;
        }
        if (e.method !== "get") refuse("call", `calls '${this.text(e)}'`);
        this.readElement(e.receiver!, e.args[0]!, this.text(e));
        return;
      }
      case "libCall": {
        const fn = e.fn as string;
        // Untyped arithmetic and comparisons whose operands the guards make numbers: the number operations.
        const opOf = (a: IrExpr | undefined) => (a?.kind === "strLit" ? (a as IrExpr & { value: string }).value : "");
        if (fn === "dyn.arithmetic" && e.args.length === 3 && FLOAT_OPS.has(opOf(e.args[2]))) {
          this.expr({ kind: "bin", op: opOf(e.args[2]), left: e.args[0]!, right: e.args[1]!, type: { kind: "f64" }, loc: e.loc } as IrExpr);
          return;
        }
        if (fn === "dyn.add" && e.args.length === 2) {
          this.expr({ kind: "bin", op: "+", left: e.args[0]!, right: e.args[1]!, type: { kind: "f64" }, loc: e.loc } as IrExpr);
          return;
        }
        if (fn === "dyn.compare" && e.args.length === 3 && ["<", "<=", ">", ">="].includes(opOf(e.args[2]))) { this.expr(e.args[0]!); this.expr(e.args[1]!); return; }
        if (fn.startsWith("dyn.")) refuse("untyped", `an untyped operation (${fn})`);
        if (fn.startsWith("math.") && PURE_MATH.has(fn.slice(5))) {
          if (!EXACT_MATH.has(fn.slice(5))) this.facts.float = true;
          for (const a of e.args) this.expr(a);
          return;
        }
        return refuse("call", `calls the builtin ${fn}`);
      }
      case "call": {
        const callee = String((e as { callee?: unknown }).callee);
        const args = (e as IrExpr & { args: IrExpr[] }).args;
        if (callee === "%dyn.class.index.get" && args.length === 2) { this.readElement(args[0]!, args[1]!, this.text(e)); return; }
        // `a.length` of an array the loop binds: a uniform.
        const h = this.facts.module.helperKey(callee);
        if (h && !h.setter && h.key === "length" && args.length === 1 && unwrap(args[0]!).kind === "varRef") {
          const arr = unwrap(args[0]!), name = this.arrayRef(arr, "the array").name;
          this.facts.uniforms.add(`${name}.length`);
          this.facts.scalars.set(`len:${(arr as IrExpr & { localId: string }).localId}`, { name: `${name}.length`, untyped: false, lengthOf: (arr as IrExpr & { localId: string }).localId });
          return;
        }
        if (callee.startsWith("%dyn.")) refuse("untyped", `an untyped operation (${callee.replace(/^%/, "")})`);
        return refuse("call", `calls '${functionName(callee)}'`);
      }
      case "seqExpr": {
        const s = e as IrExpr & { stmts: IrStmt[]; result: IrExpr };
        this.stmts(s.stmts);
        this.expr(s.result);
        return;
      }
      case "arrayGet": return refuse("js-array", `reads the JS array '${this.text((e as IrExpr & { arr: IrExpr }).arr)}' (kernels read typed arrays)`);
      // A number boxed for an untyped slot, or checked back to a number: the number.
      case "dynFrom": case "dynCheck": this.expr((e as IrExpr & { value: IrExpr }).value); return;
      case "dynFromJsval": case "dynKeyGet": case "dynHasKey": case "jsOp": case "jsMarshal": case "jsExit":
        return refuse("untyped", `an untyped value (${e.kind})`);
      case "strLit": case "strConcat": case "strEq": case "strCmp": case "toString": case "templateStrings":
        return refuse("other", "uses strings");
      case "new": case "arrayNewLen": case "bytesNew": case "mapNew": case "setNew": case "dynArrLit": case "dynObjLit": case "closure": case "newValue":
        return refuse("allocation", `allocates (${e.kind})`);
      case "arrayHas": case "arrIntrinsic": case "arrayState":
        return refuse("js-array", `uses a JS array (${e.kind})`);
      default:
        if (e.kind.startsWith("dyn")) return refuse("untyped", `an untyped operation (${e.kind})`);
        return refuse("other", `uses ${e.kind}`);
    }
  }

  /** An index expression's own reads (`idx[i]` inside `a[idx[i]]` is refused before this). */
  private indexExpr(e: IrExpr): void {
    if (e.kind === "varRef" || e.kind === "numLit") return;
    if (e.kind === "bin") { this.indexExpr(e.left); this.indexExpr(e.right); return; }
    this.expr(e);
  }

  /** Arithmetic on a value that may be fractional makes the loop relaxed: the GPU computes it in f32. */
  private floatIfNotInt(e: IrExpr & { kind: "bin" }): void {
    const intLike = (x: IrExpr): boolean => x.kind === "numLit" ? Number.isInteger(x.value)
      : x.kind === "varRef" ? (x.localId === this.facts.induction || this.affineDefs.has(x.localId) || this.innerRanges.has(x.localId) || this.intLocals.has(x.localId))
      : x.kind === "libCall" ? x.fn === "math.imul" || x.fn === "math.clz32"
      : x.kind === "bytesIntrinsic" ? x.method === "length" || INT_ELEMS.has((typeOf(x.receiver!) as IrType & { elem?: string })?.elem ?? "")
      : x.kind === "bin" ? (["|", "&", "^", "<<", ">>", ">>>"].includes(x.op as string) || (["+", "-", "*"].includes(x.op as string) && intLike(x.left) && intLike(x.right)))
      : false;
    if (!(intLike(e.left) && intLike(e.right)) || e.op === "/" || e.op === "**") this.facts.float = true;
  }

  /** A value of JavaScript's int32 or uint32 operators (or an integer combination of such values). */
  private int32(e: IrExpr): boolean {
    const x = unwrap(e);
    if (x.kind === "bin") return ["|", "&", "^", "<<", ">>", ">>>"].includes(x.op as string) || (["+", "-"].includes(x.op as string) && this.int32(x.left) && this.int32(x.right));
    if (x.kind === "libCall") return x.fn === "math.imul" || x.fn === "math.clz32";
    if (x.kind === "numLit") return Number.isInteger(x.value) && Math.abs(x.value) < 2 ** 32;
    if (x.kind === "varRef") return this.intLocals.has(x.localId) || x.localId === this.facts.induction;
    // An element of a 32-bit-or-narrower integer array.
    const arr = x.kind === "bytesIntrinsic" && x.method === "get" ? x.receiver : x.kind === "call" && x.callee === "%dyn.class.index.get" ? (x as IrExpr & { args: IrExpr[] }).args[0] : null;
    if (arr) {
      const a = unwrap(arr);
      const elem = typeOf(a)?.kind === "bytes" ? (typeOf(a) as IrType & { elem: string }).elem : a.kind === "varRef" ? this.facts.arrays.get(a.localId)?.elem : undefined;
      return elem !== undefined && INT_ELEMS.has(elem);
    }
    return false;
  }

  stmts(list: IrStmt[]): void { for (const s of list) this.stmt(s); }

  stmt(s: IrStmt): void {
    const update = this.facts.updates.get(s);
    if (update) { for (const v of update.values) this.expr(v); return; }
    switch (s.kind) {
      case "varDecl": {
        this.bodyLocals.add(s.localId);
        this.intLocals.delete(s.localId);
        if (s.init) {
          // An untyped local is fine when its value is number work on guarded values; anything else refuses there.
          try { this.expr(s.init); } catch (err) {
            if (err instanceof Refusal && untypedKind(typeOf(s.init))) refuse(err.category, `'${nameOf(s.localId)}' holds an untyped value (${this.text(s.init)}): ${err.message}`);
            throw err;
          }
          const a = this.affine(s.init);
          if (a) this.affineDefs.set(s.localId, a);
          // (After the value: an untyped array's kind is known once the value has been read.)
          if (this.int32(s.init)) this.intLocals.add(s.localId);
        }
        return;
      }
      case "assign": {
        if (s.localId === this.facts.induction) refuse("shape", `the body writes the induction variable '${nameOf(s.localId)}'`);
        // An inner loop's induction written in its body: its range (literal or not) no longer bounds the indexes.
        if (this.innerRanges.has(s.localId) || this.innerSymbolic.has(s.localId)) refuse("shape", `the body writes the inner loop's induction variable '${nameOf(s.localId)}'`);
        this.affineDefs.delete(s.localId);
        this.expr(s.value);
        if (this.int32(s.value)) this.intLocals.add(s.localId); else this.intLocals.delete(s.localId);
        return;
      }
      case "bytesSet": this.storeElement(s.arr, s.index, s.value); return;
      case "exprStmt": {
        const store = Classifier.untypedStore(s.expr);
        if (store) { this.storeElement(store.arr, store.index, store.value); return; }
        const x = s.expr;
        if (x.kind === "bytesIntrinsic" && DV_WORDS[x.method] && x.method.startsWith("dvSet")) {
          const w = this.wordIndex(x.receiver!, [x.args[0]!, x.args[2]!], "the DataView written");
          if (w.index.inner) refuse("scatter", `writes '${w.array}' at a byte offset an inner loop without a literal range moves`);
          this.expr(x.args[1]!);
          this.facts.writes.push({ array: w.array, index: w.index, text: `${w.array}.${x.method}(${this.text(x.args[0]!)})` });
          return;
        }
        this.expr(s.expr);
        return;
      }
      case "if": this.expr(s.cond); this.stmts(s.then); if (s.else_) this.stmts(s.else_); return;
      case "block": this.stmts((s as IrStmt & { body: IrStmt[] }).body); return;
      case "continue": if (s.label) refuse("control", "continues an outer loop"); return;
      case "for": {
        const inner = countedShape(s);
        if (!inner.ok) refuse("control", `an inner loop that is not counted (${inner.reason})`);
        const { induction, start, bound } = inner as CountedOk;
        this.bodyLocals.add(induction);
        // A literal range is [start, bound - 1] (or [start, bound]) only for integer literals: `k < 2.5` reaches 2, and a
        // start of 0.5 makes every index the inner induction reaches a non-index.
        const literal = (x: IrExpr): number | null => x.kind === "numLit" ? (x as IrExpr & { value: number }).value : null;
        for (const [what, v] of [["starts", literal(start)], ["is bounded", literal(bound)]] as const)
          if (v !== null && !Number.isInteger(v)) refuse("shape", `an inner loop that ${what} at the non-integer ${v} ('${nameOf(induction)}')`);
        if (start.kind === "numLit" && bound.kind === "numLit") {
          this.innerRanges.set(induction, { min: (start as IrExpr & { value: number }).value, max: (bound as IrExpr & { value: number }).value - ((inner as CountedOk).inclusive ? 0 : 1) });
        } else {
          // A range the loop's values set (an invariant bound, a start from the outer index): each invocation runs it.
          if ((inner as CountedOk).untypedBound) refuse("untyped", "an inner loop with an untyped bound");
          this.expr(start);
          this.expr(bound);
          this.innerSymbolic.add(induction);
        }
        this.stmts(s.body);
        return;
      }
      case "arraySet": case "arraySetLength": case "arraySetUndefined": case "arrayDelete":
        return refuse("js-array", `writes the JS array '${this.text((s as IrStmt & { arr: IrExpr }).arr)}' (kernels write typed arrays)`);
      case "break": return refuse("control", "leaves the loop early (break)");
      case "return": return refuse("control", "returns from inside the loop");
      case "throw": return refuse("control", "throws");
      case "while": case "doWhile": case "forOf": return refuse("control", `an inner ${s.kind} loop`);
      default:
        if (s.kind.startsWith("dyn")) return refuse("untyped", `writes through an untyped value (${s.kind})`);
        if (s.kind.startsWith("field") || s.kind.startsWith("record")) return refuse("object", `writes an object (${s.kind})`);
        return refuse("other", `uses ${s.kind}`);
    }
  }
}

interface CountedOk { ok: true; induction: string; start: IrExpr; bound: IrExpr; inclusive: boolean; untypedBound: boolean; step: number }
type Counted = CountedOk | { ok: false; reason: string; category: RefusalCategory };

/** `for (let i = start; i < bound; i++)` (or `<=`; `let i = 0, n = a.length`; an untyped bound compared through
 * dyn.compare, which the loop then refuses as untyped but the count mode can still count at entry). */
function countedShape(s: IrStmt & { kind: "for" }): Counted {
  const c = s.cond;
  if (!c) return { ok: false, reason: "no condition", category: "shape" };
  // The compared variable and bound: `i < n`, or dyn.compare(dynFrom(i), n, "<").
  let left: IrExpr | undefined, bound: IrExpr | undefined, op: string | undefined, untypedBound = false;
  if (c.kind === "bin") { left = c.left; bound = c.right; op = c.op as string; }
  else if (c.kind === "libCall" && c.fn === "dyn.compare" && c.args.length === 3 && c.args[2]!.kind === "strLit") {
    const a0 = c.args[0]!;
    left = a0.kind === "dynFrom" ? (a0 as IrExpr & { value: IrExpr }).value : a0;
    bound = c.args[1]!; op = (c.args[2] as IrExpr & { value: string }).value; untypedBound = true;
  } else if (c.kind === "libCall" && String(c.fn).startsWith("dyn.")) return { ok: false, reason: `the loop's condition is untyped (${c.fn})`, category: "untyped" };
  if (!left || left.kind !== "varRef" || (op !== "<" && op !== "<=")) return { ok: false, reason: `the condition '${exprText(c)}' does not compare an induction variable with a bound ('i < n')`, category: "shape" };
  const induction = left.localId;
  const decls = s.init?.kind === "block" ? (s.init as IrStmt & { body: IrStmt[] }).body : s.init ? [s.init] : [];
  const set = decls.find((d) => (d.kind === "varDecl" || d.kind === "assign") && d.localId === induction);
  const start = set?.kind === "varDecl" ? set.init : set?.kind === "assign" ? set.value : null;
  if (!start) return { ok: false, reason: `'${nameOf(induction)}' is not set before the loop's first test`, category: "shape" };
  // `i++`, or a positive integer stride `i += k`.
  const u = s.update;
  const step = u?.kind === "assign" && u.localId === induction && u.value.kind === "bin" && u.value.op === "+" && u.value.left.kind === "varRef"
    && u.value.left.localId === induction && u.value.right.kind === "numLit" && Number.isInteger(u.value.right.value) && u.value.right.value > 0
    ? u.value.right.value : 0;
  if (!step) return { ok: false, reason: `the update '${stmtText(u)}' is not '${nameOf(induction)}++' or '${nameOf(induction)} += k' with a constant k`, category: "shape" };
  return { ok: true, induction, start, bound: bound!, inclusive: op === "<=", untypedBound, step };
}

/** The counted shape for the count mode (an untyped bound included: it is read again at the first iteration). */
function countableShape(s: IrStmt & { kind: "for" }): CountedOk | null {
  const shape = countedShape(s);
  return shape.ok ? shape : null;
}

/** A bound the count mode can read again at the first iteration without running anything: a local, a literal, a
 * typed array's length or a field of a local. */
const rereadable = (e: IrExpr): boolean => e.kind === "numLit" || e.kind === "varRef"
  || (e.kind === "bytesIntrinsic" && e.method === "length" && e.receiver?.kind === "varRef")
  || (e.kind === "fieldGet" && (e as IrExpr & { obj: IrExpr }).obj.kind === "varRef" && isNumeric(typeOf(e)));

/** What a lowering needs of an accepted loop: its counted shape and the facts the classifier collected. */
export interface LoopPlan {
  induction: string; start: IrExpr; bound: IrExpr; step: number; inclusive: boolean; untypedBound: boolean;
  arrays: ReadonlyMap<string, PlanArray>;
  scalars: ReadonlyMap<string, PlanScalar>;
  /** The loop's reductions: the local, its fold and precision; and its update statements (in the inlined loop). */
  folds: readonly { id: string; name: string; op: Fold; precision: "exact" | "relaxed" }[];
  updates: ReadonlyMap<IrStmt, { id: string; op: Fold; values: IrExpr[] }>;
  reads: readonly { array: string; index: Affine }[];
  writes: readonly { array: string; index: Affine }[];
}
let lastPlan: LoopPlan | null = null;
let lastInlined: IrStmt | null = null;

/** One loop's verdict and, when accepted, its plan (the lowering's entry: backend/wgsl/auto-lower.ts). */
export function analyzeLoop(s: IrStmt, module: ModuleFacts, locals: ReadonlyMap<string, IrExpr>, fn: IrFunction | null = null): { loop: Omit<DiscoveredLoop, "site" | "function" | "file" | "line" | "depth">; plan: LoopPlan | null; inlined: IrStmt } {
  lastPlan = null;
  const { verdict } = classify(s, module, locals, fn);
  return { loop: verdict, plan: verdict.verdict === "accept" ? lastPlan : null, inlined: lastInlined ?? s };
}


/** Each local's definition (its declaration's value) in a statement list, at any depth. */
export function localDefinitions(list: IrStmt[]): Map<string, IrExpr> {
  const locals = new Map<string, IrExpr>();
  const defs = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) defs(x); return; }
    const o = n as { kind?: string; localId?: string; init?: IrExpr | null };
    if (o.kind === "varDecl" && o.localId && o.init) locals.set(o.localId, o.init);
    for (const v of Object.values(n)) if (v && typeof v === "object") defs(v);
  };
  defs(list);
  return locals;
}

function classify(original: IrStmt, module: ModuleFacts, locals: ReadonlyMap<string, IrExpr>, fn: IrFunction | null = null): { verdict: Omit<DiscoveredLoop, "site" | "function" | "file" | "line" | "depth"> } {
  const s = original.kind === "for" ? inlineCalls(original, module.functions) : original;
  lastInlined = s;
  const form = s.kind as DiscoveredLoop["form"];
  const blank = { reads: [] as string[], writes: [] as string[], uniforms: [] as string[] };
  if (s.kind !== "for") {
    // An untyped for…of is a while loop over the iterator protocol's locals (%dof*): say so.
    const own = s.kind === "while" ? [(s as IrStmt & { cond: IrExpr }).cond, ...s.body.filter((b) => b.kind !== "for" && b.kind !== "while" && b.kind !== "doWhile" && b.kind !== "forOf")] : [];
    const untypedOf = own.some((x) => JSON.stringify(x).includes('"%dof'));
    const what = s.kind === "forOf" ? "a for…of loop (no index to give each invocation)" : untypedOf ? "a for…of loop over an untyped iterable (the iterator protocol)"
      : `a ${s.kind === "while" ? "while" : "do…while"} loop (no induction variable)`;
    return { verdict: { form, verdict: "refuse", code: DISCOVERY_REFUSAL_CODE, category: "shape", reason: what, ...blank, counted: "iteration" } };
  }
  const shape = countedShape(s);
  // The count mode compares the induction variable with its start at the first iteration, so the start must be a number.
  const countable = countableShape(s);
  const numericStart = countable !== null && (countable.start.kind === "numLit" || (countable.start.kind === "varRef" && isNumeric(typeOf(countable.start))));
  const counted: DiscoveredLoop["counted"] = countable !== null && numericStart && rereadable(countable.bound) ? "entry" : "iteration";
  if (!shape.ok) return { verdict: { form, verdict: "refuse", code: DISCOVERY_REFUSAL_CODE, category: shape.category, reason: shape.reason, ...blank, counted } };
  // A non-integer literal start makes every index the induction reaches a non-index (JavaScript reads undefined there).
  // A non-integer literal bound never passes the kernel host's int32 bound guard, so a kernel for it would never run.
  for (const [what, e] of [["starts", shape.start], ["is bounded", shape.bound]] as const)
    if (e.kind === "numLit" && !Number.isInteger((e as IrExpr & { value: number }).value))
      return { verdict: { form, verdict: "refuse", code: DISCOVERY_REFUSAL_CODE, category: "shape", reason: `the induction variable '${nameOf(shape.induction)}' ${what} at the non-integer ${(e as IrExpr & { value: number }).value}`, ...blank, counted } };
  const body = writesOf(s.body);
  const outerWrites = new Set([...body.locals].filter((id) => !body.declared.has(id)));
  outerWrites.delete(shape.induction);
  const facts = new LoopFacts(shape.induction, shape.step, outerWrites, body.fields, module, locals, fn);
  const done = (extra: Partial<DiscoveredLoop>): { verdict: Omit<DiscoveredLoop, "site" | "function" | "file" | "line" | "depth"> } => ({
    verdict: { form, verdict: "refuse", ...(extra.verdict === "accept" ? {} : { code: DISCOVERY_REFUSAL_CODE }), counted,
      reads: [...new Set(facts.reads.map((r) => r.array))], writes: [...new Set(facts.writes.map((w) => w.array))], uniforms: [...facts.uniforms], ...extra } });
  try {
    // A local of the enclosing function the body assigns: carried from one iteration to the next unless the body
    // sets it before reading it (a temporary declared outside the loop).
    // A local the body only folds (sum, min, max, or, and, xor of values that do not depend on it) is a reduction.
    const folds = findReductions(s.body, [...outerWrites].filter((id) => !writtenFirst(s.body, id)));
    for (const id of outerWrites) {
      if (writtenFirst(s.body, id) || folds.has(id)) continue;
      refuse("carried", `carries '${nameOf(id)}' from one iteration to the next (each iteration needs the last one's value: a recurrence or scan, not a reduction)`);
    }
    for (const [id, r] of folds) for (const [st, values] of r.updates) facts.updates.set(st, { id, op: r.op, values });
    const cls = new Classifier(facts, new Set([...body.declared, ...[...outerWrites]]));
    // An untyped bound: the run checks it is an int32 (the loop's trip count), so the kernel's n is exact.
    if (shape.untypedBound) facts.guards.add(`'${exprText(shape.bound)}' is an int32 number`);
    cls.expr(shape.bound);
    cls.expr(shape.start);
    cls.stmts(s.body);
    // Writes: each array at one scale, every iteration its own elements; reads of a written array only there.
    const byArray = new Map<string, Access[]>();
    for (const w of facts.writes) byArray.set(w.array, [...(byArray.get(w.array) ?? []), w]);
    for (const [array, ws] of byArray) {
      const scale = ws[0]!.index.scale;
      if (ws.some((w) => w.index.scale !== scale)) refuse("scatter", `writes '${array}' at different strides`);
      if (scale <= 0) refuse("scatter", `writes '${array}' at '${ws[0]!.text}' from every iteration`);
      // Successive iterations' indices are `scale * step` apart (`i += step`).
      const stride = scale * facts.step;
      const min = Math.min(...ws.map((w) => w.index.min)), max = Math.max(...ws.map((w) => w.index.max));
      if (max - min >= stride) refuse("scatter", `writes ${max - min + 1} elements of '${array}' per iteration at a stride of ${stride}: iterations overlap`);
      for (const r of facts.reads) {
        if (r.array !== array) continue;
        if (r.index.symScale || r.index.inner || r.index.scale !== scale || r.index.min < min || r.index.max > max || r.index.symbolic !== ws[0]!.index.symbolic)
          refuse("dependence", `reads '${r.text}', which another iteration writes`);
      }
    }
    // The kernel reads every input before any output is written, so a written array must not overlap another the
    // loop reads or writes (typed arrays over one buffer can).
    const written = [...byArray.keys()], read = [...new Set(facts.reads.map((r) => r.array))];
    for (const w of written) for (const o of [...read, ...written]) if (o !== w && !(written.includes(o) && o < w)) facts.guards.add(`'${w}' does not overlap '${o}'`);
    // Each reduction's precision: an int32 sum (`(s + x) | 0`), a bitwise fold, and a min or max of f32-exact values
    // (compared as JavaScript compares, so a NaN is never taken) are exact; any other sum is relaxed (f32, tree order).
    for (const [id, r] of folds) {
      const values = [...r.updates.values()].flat();
      const exactValue = (v: IrExpr): boolean => {
        const x = unwrap(v);
        if (x.kind === "numLit") return true;
        if (x.kind === "varRef" && x.localId === shape.induction) return true;
        if (x.kind === "varRef") { const d = localDefinitions(s.body).get(x.localId); return d ? exactValue(d) : false; }
        const arr = x.kind === "bytesIntrinsic" && x.method === "get" ? x.receiver : x.kind === "call" && x.callee === "%dyn.class.index.get" ? (x as IrExpr & { args: IrExpr[] }).args[0] : null;
        if (!arr) return false;
        const a = unwrap(arr);
        const elem = typeOf(a)?.kind === "bytes" ? (typeOf(a) as IrType & { elem: string }).elem : a.kind === "varRef" ? facts.arrays.get(a.localId)?.elem : undefined;
        return elem !== undefined && elem !== "f64";
      };
      // An integer value (int32 by JavaScript's own operators, or an integer element, literal or index): a sum of
      // these is exact in JavaScript's f64 up to 2^53, and on the GPU in a 64-bit accumulator.
      const intValued = (v: IrExpr): boolean => {
        const x = unwrap(v);
        if (x.kind === "numLit") return Number.isInteger(x.value);
        if (x.kind === "bin") return ["|", "&", "^", "<<", ">>", ">>>"].includes(x.op as string) || (["+", "-"].includes(x.op as string) && intValued(x.left) && intValued(x.right));
        if (x.kind === "libCall") return x.fn === "math.imul" || x.fn === "math.clz32" || (x.fn === "dyn.bitwise");
        if (x.kind === "varRef" && x.localId === shape.induction) return true;
        return exactValue(x) && (() => { const arr = x.kind === "bytesIntrinsic" ? x.receiver : x.kind === "call" ? (x as IrExpr & { args: IrExpr[] }).args[0] : null; const a = arr ? unwrap(arr) : null;
          const elem = a && typeOf(a)?.kind === "bytes" ? (typeOf(a) as IrType & { elem: string }).elem : a?.kind === "varRef" ? facts.arrays.get(a.localId)?.elem : undefined;
          return elem !== undefined && elem !== "f32" && elem !== "f64"; })();
      };
      let precision: "exact" | "relaxed";
      if (r.op === "or" || r.op === "and" || r.op === "xor" || r.op === "sum32") precision = "exact";
      else if (r.op === "min" || r.op === "max") precision = values.every(exactValue) ? "exact" : "relaxed";
      else precision = values.every(intValued) ? "exact" : "relaxed";
      if (precision === "relaxed") facts.float = true;
      facts.reductions.push({ name: nameOf(id), op: r.op === "sum32" ? "sum" : r.op, precision });
    }
    if (facts.reductions.some((r) => r.precision === "relaxed")) facts.float = true;
    // An int32 guard covers the same value's number guard.
    const guards = [...facts.guards].filter((g) => !(g.endsWith(" is a number") && facts.guards.has(g.replace(/ is a number$/, " is an int32 number"))));
    lastPlan = { induction: shape.induction, start: shape.start, bound: shape.bound, step: shape.step, inclusive: shape.inclusive, untypedBound: shape.untypedBound,
      arrays: facts.arrays, scalars: facts.scalars, reads: facts.reads, writes: facts.writes, updates: facts.updates,
      folds: [...folds].map(([id, r], k) => ({ id, name: nameOf(id), op: r.op, precision: facts.reductions[k]!.precision })) };
    return done({ verdict: "accept", precision: facts.float ? "relaxed" : "exact", guards, ...(facts.reductions.length ? { reductions: facts.reductions } : {}) });
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    return done({ category: e.category, reason: e.message });
  }
}

/** Every loop of a lowered module, in function order and, within a function, source order. */
export function discoverKernelLoops(mod: IrModule, opts: DiscoveryOptions = {}): DiscoveryReport {
  const loops: DiscoveredLoop[] = [];
  const module = new ModuleFacts(mod);
  const visit = (fn: IrFunction, list: IrStmt[], depth: number): void => {
    // Each local's definition (its declaration's value), for an untyped array's kind.
    const locals = localDefinitions(list);
    const walk = (n: unknown, d: number): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { for (const x of n) walk(x, d); return; }
      const o = n as { kind?: string; loc?: SrcLoc; body?: IrStmt[] };
      const isLoop = o.kind === "for" || o.kind === "while" || o.kind === "doWhile" || o.kind === "forOf";
      if (isLoop && o.loc && Array.isArray(o.body)) {
        const { verdict } = classify(o as IrStmt, module, locals, fn);
        const entry: DiscoveredLoop = { site: loops.length, function: functionName(fn.name), file: opts.fileName ? opts.fileName(o.loc.file) : o.loc.file,
          line: opts.lineOf ? opts.lineOf(o.loc) : 0, depth: d, ...verdict };
        loops.push(entry);
        opts.onLoop?.(o as IrStmt, entry);
      }
      for (const [k, v] of Object.entries(n)) if (k !== "loc" && k !== "type" && v && typeof v === "object") walk(v, isLoop ? d + 1 : d);
    };
    walk(list, depth);
  };
  for (const fn of mod.functions) visit(fn, fn.body, 0);
  const refused: Partial<Record<RefusalCategory, number>> = {};
  for (const l of loops) if (l.verdict === "refuse") refused[l.category!] = (refused[l.category!] ?? 0) + 1;
  return { schema: "scriptw-kernel-discovery/1", loops, summary: { loops: loops.length, accepted: loops.filter((l) => l.verdict === "accept").length, refused } };
}

/* ── count mode ── */

const JSVAL: IrType = { kind: "jsval" };
const BOOL_T: IrType = { kind: "bool" };
const F64_T: IrType = { kind: "f64" };

/** A copy of the module in which every loop the report lists reports its trips to `globalThis.__kernelDiscovery`. The
 * sites are the report's, in the same walk order. */
export function instrumentKernelLoops(mod: IrModule, report: DiscoveryReport): IrModule {
  const copy = structuredClone(mod) as IrModule;
  let site = 0;
  const page = (loc: SrcLoc): IrExpr => ({ kind: "jsOp", op: "globalGet", name: "__kernelDiscovery", args: [], type: JSVAL, loc } as IrExpr);
  const marshal = (value: IrExpr, loc: SrcLoc): IrExpr => ({ kind: "jsMarshal", value, type: JSVAL, loc } as IrExpr);
  const num = (value: number, loc: SrcLoc): IrExpr => ({ kind: "numLit", value, type: F64_T, loc } as IrExpr);
  const call = (method: string, args: IrExpr[], loc: SrcLoc): IrStmt => ({ kind: "exprStmt",
    expr: { kind: "jsOp", op: "callMethod", name: method, args: [page(loc), ...args.map((a) => marshal(a, loc))], type: JSVAL, loc } as IrExpr, loc } as IrStmt);
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    const o = n as { kind?: string; loc?: SrcLoc; body?: IrStmt[] };
    const isLoop = o.kind === "for" || o.kind === "while" || o.kind === "doWhile" || o.kind === "forOf";
    let added: IrStmt | null = null;
    if (isLoop && o.loc && Array.isArray(o.body)) {
      const entry = report.loops[site];
      const loc = o.loc;
      if (entry?.counted === "entry" && o.kind === "for") {
        const shape = countableShape(o as IrStmt & { kind: "for" })!;
        const first: IrExpr = { kind: "bin", op: "===", left: { kind: "varRef", localId: shape.induction, type: F64_T, loc } as IrExpr, right: structuredClone(shape.start), type: BOOL_T, loc } as IrExpr;
        added = { kind: "if", cond: first, then: [call("enter", [num(site, loc), structuredClone(shape.bound), structuredClone(shape.start),
          { kind: "boolLit", value: shape.inclusive, type: BOOL_T, loc } as IrExpr, num(shape.step, loc)], loc)], else_: null, loc } as IrStmt;
      } else {
        added = call("step", [num(site, loc)], loc);
      }
      site++;
    }
    for (const [k, v] of Object.entries(n)) if (k !== "loc" && k !== "type" && v && typeof v === "object") walk(v);
    if (added) o.body!.unshift(added);
  };
  for (const fn of copy.functions) walk(fn.body);
  return copy;
}
