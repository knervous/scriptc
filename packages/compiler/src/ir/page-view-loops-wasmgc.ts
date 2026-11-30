import { BOOL, DYN, FORK_BYTES_ELEMENT_NAME, VOID, type IrBytesElem, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt, type IrType } from "./ir.js";

/** Page view loops (WasmGC, experimentalPageBuffersStayPage).
 *
 * With the option, a page typed array held untyped stays a page value, so each `v[i]` in a loop is one host call. A
 * loop that runs no page code can read and write a compiled copy instead: JavaScript is single-threaded, so between
 * the copy and the loop's last access nothing but the loop itself can read or write, detach or resize the page's
 * buffer, and the copy holds the very values the page view would answer. Copied back when the loop exits (normally,
 * by break, or by a throw), the loop's writes are the view's.
 *
 * A loop qualifies when every node of it is one this pass knows runs no page code: locals, number and boolean
 * arithmetic, comparisons and branches, nested loops, and element reads and writes `r[i]` (the native index
 * dispatchers) whose receiver `r` is a local the loop never assigns, with a number index. A written element's value
 * must be a number or another element read (a typed array converts it with no call). Any other call, property read,
 * conversion of an untyped value, await, yield, return or throw keeps the loop as it is.
 *
 * The loop is then versioned behind a run-time guard, per receiver: a compiled typed array (whose elements no code
 * reaches) or a page typed array of an unshared, attached buffer that is not compiled storage
 * (`dyn.pageLoopOk`); and no page view the loop writes shares its buffer with another receiver (`dyn.pageViewsAlias`),
 * whose copy would not see the write. Under the guard each page view is read through its copy
 * (`dyn.pageLoopCopyIn`), and each written one is copied back in a finally (`dyn.pageLoopCopyOut`); otherwise the
 * loop runs as it is.
 *
 * A receiver whose declaration names one element kind (a page `new Uint8Array(buffer)`, a compiled
 * `new Uint8ClampedArray(n)`) has a likelier kind: when every such copy is of its named kind (an exact test of the
 * copy), the loop reads and writes them as typed arrays of that kind, the element accesses each typed array takes in
 * place; a copy of another kind takes the loop over untyped copies. SCRIPTC_WASMGC_NO_PAGE_VIEW_LOOPS=1 turns the pass
 * off; SCRIPTC_WASMGC_PAGE_VIEW_LOOPS_UNTYPED=1 keeps only the loop over untyped copies. */

const INDEX_GET = new Set(["%dyn.class.index.get", "%dyn.class.index.getOptional"]);
const INDEX_SET = "%dyn.class.index.set";
/** Untyped operators whose operands, when numbers (or undefined), are converted with no call: ToPrimitive of a
 * primitive runs nothing. */
const NUMERIC_OPS = new Set(["dyn.compare", "dyn.arithmetic"]);
/** Type tests that read no property and call nothing (ToBoolean, typeof). */
const PURE_TESTS = new Set(["truthy", "number", "string", "boolean", "undefined", "null", "nullish", "symbol", "bigint"]);

type LoopStmt = IrStmt & { kind: "for" | "while" | "doWhile" };
const isLoop = (s: IrStmt): s is LoopStmt => s.kind === "for" || s.kind === "while" || s.kind === "doWhile";
const scalar = (e: IrExpr): boolean => e.type.kind === "f64" || e.type.kind === "bool";

/** What one loop does with its receivers, or null when the loop may run page code. */
interface LoopFacts { receivers: Set<string>; written: Set<string>; aliases: Map<string, string>; numbers: Set<string> }

function analyze(loop: LoopStmt): LoopFacts | null {
  const receivers = new Set<string>(), written = new Set<string>(), assigned = new Set<string>(), declared = new Set<string>();
  /** Untyped locals the loop declares and the values given to them: an element read or a boxed number is a number
   * (or undefined, past the end), never an object whose conversion calls back. */
  const dynValues = new Map<string, IrExpr[]>();
  /** Untyped locals the loop declares as another local's value (the lowering's `%setReceiver` temporaries). */
  const aliasInit = new Map<string, string>();
  const used: { local: string; write: boolean }[] = [];
  const pendingNumbery: IrExpr[] = [];
  let ok = true;
  const elementRead = (e: IrExpr): boolean => e.kind === "call" && INDEX_GET.has(e.callee);
  const numberyDirect = (e: IrExpr): boolean => scalar(e) || elementRead(e) || (e.kind === "dynFrom" && scalar(e.value));
  /** Untyped locals from before the loop, which the loop never assigns, that it uses as numbers: the guard checks each is one. */
  const numbers = new Set<string>();
  const receiver = (e: IrExpr): string | null => e.kind === "varRef" && e.type.kind === "dyn" ? e.localId : null;
  const expr = (e: IrExpr): void => {
    if (!ok) return;
    switch (e.kind) {
      case "numLit": case "boolLit": case "varRef": return;
      case "bin": if (!scalar(e) || !scalar(e.left) || !scalar(e.right)) { ok = false; return; } expr(e.left); expr(e.right); return;
      case "unary": if (!scalar(e) || !scalar(e.operand)) { ok = false; return; } expr(e.operand); return;
      case "logical": if (!scalar(e)) { ok = false; return; } expr(e.left); expr(e.right); return;
      case "ternary": if (e.cond.type.kind !== "bool") { ok = false; return; } expr(e.cond); expr(e.then); expr(e.else_); return;
      case "assignExpr": if (!scalar(e)) { ok = false; return; } assigned.add(e.localId); expr(e.value); return;
      case "incDec": if (e.type.kind !== "f64") { ok = false; return; } assigned.add(e.localId); return;
      case "dynFrom": if (!scalar(e.value)) { ok = false; return; } expr(e.value); return;
      // A type check throws at most a TypeError; a pure type test reads nothing.
      case "dynCheck": if (!scalar(e)) { ok = false; return; } expr(e.value); return;
      case "dynTest": if (!PURE_TESTS.has(e.test)) { ok = false; return; } expr(e.value); return;
      case "libCall": {
        if (!NUMERIC_OPS.has(e.fn)) { ok = false; return; }
        const operands = e.args.filter((a) => a.kind !== "strLit");
        if (operands.length !== e.args.length - 1 || e.args[e.args.length - 1]!.kind !== "strLit") { ok = false; return; }
        for (const a of operands) { expr(a); pendingNumbery.push(a); }
        return;
      }
      case "seqExpr": stmts(e.stmts); expr(e.result); return;
      case "call": {
        if (INDEX_GET.has(e.callee) && e.args.length === 2) {
          const r = receiver(e.args[0]!);
          if (r === null || e.args[1]!.type.kind !== "f64") { ok = false; return; }
          used.push({ local: r, write: false }); expr(e.args[1]!); return;
        }
        if (e.callee === INDEX_SET && e.args.length === 3) {
          const r = receiver(e.args[0]!);
          if (r === null || e.args[1]!.type.kind !== "f64") { ok = false; return; }
          used.push({ local: r, write: true }); expr(e.args[1]!); expr(e.args[2]!); pendingNumbery.push(e.args[2]!); return;
        }
        ok = false; return;
      }
      default: ok = false;
    }
  };
  const stmt = (s: IrStmt): void => {
    if (!ok) return;
    switch (s.kind) {
      case "varDecl":
        declared.add(s.localId);
        if (s.init) {
          expr(s.init);
          if (s.init.type.kind === "dyn") (dynValues.get(s.localId) ?? dynValues.set(s.localId, []).get(s.localId)!).push(s.init);
          if (s.init.kind === "varRef" && s.init.type.kind === "dyn") aliasInit.set(s.localId, s.init.localId);
        }
        return;
      case "assign":
        assigned.add(s.localId); expr(s.value);
        if (s.value.type.kind === "dyn") (dynValues.get(s.localId) ?? dynValues.set(s.localId, []).get(s.localId)!).push(s.value);
        return;
      case "exprStmt": expr(s.expr); return;
      case "if": expr(s.cond); if (s.cond.type.kind !== "bool") { ok = false; return; } stmts(s.then); if (s.else_) stmts(s.else_); return;
      case "block": stmts(s.body); return;
      case "break": case "continue": return;
      case "for": if (s.init) stmt(s.init); if (s.cond) { expr(s.cond); if (s.cond.type.kind !== "bool") ok = false; } if (s.update) stmt(s.update); stmts(s.body); return;
      case "while": case "doWhile": expr(s.cond); if (s.cond.type.kind !== "bool") ok = false; stmts(s.body); return;
      default: ok = false;
    }
  };
  const stmts = (list: IrStmt[]): void => { for (const s of list) stmt(s); };
  stmt(loop);
  if (!ok) return null;
  // An element's receiver is a local declared before the loop, or a temporary the loop declares as one and never
  // assigns (which then reads the copy too).
  const aliases = new Map<string, string>();
  for (const { local, write } of used) {
    let r = local;
    if (declared.has(r)) {
      const outer = aliasInit.get(r);
      if (outer === undefined || assigned.has(r)) return null;
      aliases.set(r, outer);
      r = outer;
    }
    receivers.add(r);
    if (write) written.add(r);
  }
  if (receivers.size === 0) return null;
  // A receiver is the same value through the whole loop.
  for (const r of receivers) if (assigned.has(r) || declared.has(r)) return null;
  // Each written element's value is a number or undefined: directly, or through untyped locals the loop declares and
  // gives only such values.
  const numbery = (e: IrExpr, seen: Set<string>): boolean => {
    if (numberyDirect(e)) return true;
    if (e.kind === "libCall" && e.fn === "dyn.arithmetic") return e.args.every((a) => a.kind === "strLit" || numbery(a, seen));
    if (e.kind === "varRef" && e.type.kind === "dyn" && !declared.has(e.localId)) {
      if (assigned.has(e.localId)) return false;
      numbers.add(e.localId);
      return true;
    }
    if (e.kind !== "varRef" || e.type.kind !== "dyn" || !declared.has(e.localId)) return false;
    if (seen.has(e.localId)) return true;
    seen.add(e.localId);
    const values = dynValues.get(e.localId) ?? [];
    return values.length > 0 && values.every((v) => numbery(v, seen));
  };
  if (!pendingNumbery.every((v) => numbery(v, new Set()))) return null;
  // A receiver is never also a number the guard checks (it is an array).
  for (const r of receivers) if (numbers.has(r)) return null;
  return { receivers, written, aliases, numbers };
}

/** `e` with each read of a receiver local as an element receiver replaced by its copy's local. */
function replaceReceivers(list: IrStmt[], copies: Map<string, string>, aliases: Map<string, string>, typed?: Map<string, IrExpr>): IrStmt[] {
  // A receiver (or a temporary standing for one) reads its copy: the typed one where there is one, so the element access
  // at the site sees the typed array itself.
  const swap = (e: IrExpr): IrExpr => {
    if (e.kind !== "varRef") return e;
    const r = aliases.get(e.localId) ?? e.localId;
    return typed?.has(r) ? typed.get(r)! : copies.has(r) ? { ...e, localId: copies.get(r)! } : e;
  };
  const ex = (e: IrExpr): IrExpr => {
    switch (e.kind) {
      case "bin": return { ...e, left: ex(e.left), right: ex(e.right) };
      case "unary": return { ...e, operand: ex(e.operand) };
      case "logical": return { ...e, left: ex(e.left), right: ex(e.right) };
      case "ternary": return { ...e, cond: ex(e.cond), then: ex(e.then), else_: ex(e.else_) };
      case "assignExpr": return { ...e, value: ex(e.value) };
      case "dynFrom": return { ...e, value: ex(e.value) };
      case "dynCheck": return { ...e, value: ex(e.value) };
      case "dynTest": return { ...e, value: ex(e.value) };
      case "libCall": return { ...e, args: e.args.map(ex) };
      case "seqExpr": return { ...e, stmts: e.stmts.map(st), result: ex(e.result) };
      case "call": return INDEX_GET.has(e.callee) || e.callee === INDEX_SET ? { ...e, args: [swap(e.args[0]!), ...e.args.slice(1).map(ex)] } : e;
      default: return e;
    }
  };
  const st = (s: IrStmt): IrStmt => {
    switch (s.kind) {
      case "varDecl": return !s.init ? s : aliases.has(s.localId) ? { ...s, init: swap(s.init) } : { ...s, init: ex(s.init) };
      case "assign": return { ...s, value: ex(s.value) };
      case "exprStmt": return { ...s, expr: ex(s.expr) };
      case "if": return { ...s, cond: ex(s.cond), then: s.then.map(st), else_: s.else_ ? s.else_.map(st) : null };
      case "block": return { ...s, body: s.body.map(st) };
      case "for": return { ...s, init: s.init ? st(s.init) : null, cond: s.cond ? ex(s.cond) : null, update: s.update ? st(s.update) : null, body: s.body.map(st) };
      case "while": case "doWhile": return { ...s, cond: ex(s.cond), body: s.body.map(st) };
      default: return s;
    }
  };
  return list.map(st);
}

/** The one element kind a declaration's value names (its typed-array types and page typed-array constructors), or null. */
function hintedKind(init: IrExpr): IrBytesElem | null {
  const kinds = new Set<IrBytesElem>();
  const byName = new Map(Object.entries(FORK_BYTES_ELEMENT_NAME).map(([e, n]) => [n, e as IrBytesElem]));
  const visit = (n: unknown): void => {
    if (n === null || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    const o = n as Record<string, unknown>;
    const t = o["type"] as IrType | undefined;
    if (t && t.kind === "bytes" && t.elem in FORK_BYTES_ELEMENT_NAME) kinds.add(t.elem);
    if (o["kind"] === "jsOp" && o["op"] === "globalGet" && typeof o["name"] === "string" && byName.has(o["name"])) kinds.add(byName.get(o["name"])!);
    for (const [k, v] of Object.entries(o)) if (k !== "loc" && k !== "type") visit(v);
  };
  visit(init);
  return kinds.size === 1 ? [...kinds][0]! : null;
}

function rewriteFunction(fn: IrFunction, counter: { n: number }): IrFunction {
  const added: IrLocal[] = [];
  // Each local's single declaration, for the kind it names; a local assigned anywhere has none.
  const declInit = new Map<string, IrExpr | null>();
  const walk = (n: unknown): void => {
    if (n === null || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    const o = n as Record<string, unknown>;
    if (o["kind"] === "varDecl" && typeof o["localId"] === "string") declInit.set(o["localId"], declInit.has(o["localId"]) ? null : (o["init"] as IrExpr | null) ?? null);
    if ((o["kind"] === "assign" || o["kind"] === "assignExpr" || o["kind"] === "incDec") && typeof o["localId"] === "string") declInit.set(o["localId"], null);
    for (const [k, v] of Object.entries(o)) if (k !== "loc" && k !== "type") walk(v);
  };
  walk(fn.body);
  // SCRIPTC_WASMGC_PAGE_VIEW_LOOPS_UNTYPED=1 keeps only the loop over untyped copies (an A/B switch).
  const untypedOnly = typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_PAGE_VIEW_LOOPS_UNTYPED"] === "1";
  const hintOf = (r: string): IrBytesElem | null => { const init = untypedOnly ? null : declInit.get(r); return init ? hintedKind(init) : null; };
  const version = (loop: LoopStmt, facts: LoopFacts): IrStmt => {
    const loc = loop.loc;
    const receivers = [...facts.receivers];
    const copies = new Map(receivers.map((r) => [r, `%pvl.${counter.n++}`]));
    for (const c of copies.values()) added.push({ id: c, name: "pageViewCopy", type: DYN, mutable: false });
    const ref = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: DYN, loc });
    const and = (a: IrExpr, b: IrExpr): IrExpr => ({ kind: "logical", op: "&&", left: a, right: b, type: BOOL, loc });
    let guard: IrExpr = receivers.map((r): IrExpr => ({ kind: "libCall", fn: "dyn.pageLoopOk", args: [ref(r)], type: BOOL, loc })).reduce(and);
    for (const n of facts.numbers) guard = and(guard, { kind: "dynTest", test: "number", value: ref(n), type: BOOL, loc });
    for (const w of facts.written) for (const r of receivers) if (r !== w)
      guard = and(guard, { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.pageViewsAlias", args: [ref(w), ref(r)], type: BOOL, loc }, type: BOOL, loc });
    const copyIn: IrStmt[] = receivers.map((r) => ({ kind: "varDecl", localId: copies.get(r)!, init: { kind: "libCall", fn: "dyn.pageLoopCopyIn", args: [ref(r)], type: DYN, loc }, loc }));
    const copyOut: IrStmt[] = [...facts.written].map((w) => ({ kind: "exprStmt", loc,
      expr: { kind: "libCall", fn: "dyn.pageLoopCopyOut", args: [ref(copies.get(w)!), ref(w)], type: VOID, loc } }));
    const guarded = (list: IrStmt[]): IrStmt[] => copyOut.length ? [{ kind: "tryCatch", tryBody: list, catchBody: null, catchLocalId: null, finallyBody: copyOut, loc }] : list;
    const generic = guarded(replaceReceivers([loop], copies, facts.aliases));
    // The kind-specialized version: each hinted copy, when of its kind, as a typed array of that kind.
    const hints = receivers.map((r) => [r, hintOf(r)] as const).filter((h): h is readonly [string, IrBytesElem] => h[1] !== null);
    if (hints.length === 0) return { kind: "if", cond: guard, then: [...copyIn, ...generic], else_: [loop], loc };
    const typedOf = new Map<string, { id: string; type: IrType }>();
    for (const [r, elem] of hints) {
      const id = `%pvl.${counter.n++}`, type: IrType = { kind: "bytes", elem };
      added.push({ id, name: "pageViewTyped", type, mutable: false });
      typedOf.set(r, { id, type });
    }
    const kindIndex = (elem: IrBytesElem): number => Object.keys(FORK_BYTES_ELEMENT_NAME).indexOf(elem);
    const kindTest = hints.map(([r, elem]): IrExpr => ({ kind: "libCall", fn: "dyn.pageLoopIsKind", type: BOOL, loc,
      args: [ref(copies.get(r)!), { kind: "numLit", value: kindIndex(elem), type: { kind: "f64" }, loc }] })).reduce(and);
    const bindTyped: IrStmt[] = hints.map(([r]) => ({ kind: "varDecl", localId: typedOf.get(r)!.id, loc,
      init: { kind: "dynCheck", value: ref(copies.get(r)!), type: typedOf.get(r)!.type, loc } }));
    const typedReceivers = new Map<string, IrExpr>([...typedOf].map(([r, t]) => [r, { kind: "dynFrom", value: { kind: "varRef", localId: t.id, type: t.type, loc }, type: DYN, loc }]));
    const specialized = guarded(replaceReceivers([loop], copies, facts.aliases, typedReceivers));
    return { kind: "if", cond: guard, then: [...copyIn, { kind: "if", cond: kindTest, then: [...bindTyped, ...specialized], else_: generic, loc }], else_: [loop], loc };
  };
  const visit = (list: IrStmt[]): IrStmt[] => {
    let changed = false;
    const out = list.map((s) => {
      if (isLoop(s)) {
        const facts = analyze(s);
        if (facts) { changed = true; return version(s, facts); }
      }
      const n = nested(s, visit);
      if (n !== s) changed = true;
      return n;
    });
    return changed ? out : list;
  };
  const body = visit(fn.body);
  return body === fn.body ? fn : { ...fn, body, locals: [...fn.locals, ...added] };
}

/** `s` with the statement lists it holds visited (a loop that does not qualify may hold one that does). */
function nested(s: IrStmt, visit: (list: IrStmt[]) => IrStmt[]): IrStmt {
  switch (s.kind) {
    case "if": { const t = visit(s.then), e = s.else_ ? visit(s.else_) : null; return t === s.then && e === s.else_ ? s : { ...s, then: t, else_: e }; }
    case "block": case "while": case "doWhile": case "for": case "forOf": { const b = visit(s.body); return b === s.body ? s : { ...s, body: b } as IrStmt; }
    case "tryCatch": {
      const t = visit(s.tryBody), c = s.catchBody ? visit(s.catchBody) : null, f = s.finallyBody ? visit(s.finallyBody) : null;
      return t === s.tryBody && c === s.catchBody && f === s.finallyBody ? s : { ...s, tryBody: t, catchBody: c, finallyBody: f };
    }
    default: return s;
  }
}

export function copyPageViewLoops(mod: IrModule): IrModule {
  if (!mod.functions.some((f) => JSON.stringify(f.body).includes("%dyn.class.index."))) return mod;
  const counter = { n: 0 };
  let changed = false;
  const functions = mod.functions.map((fn) => { const next = rewriteFunction(fn, counter); if (next !== fn) changed = true; return next; });
  return changed ? { ...mod, functions } : mod;
}
