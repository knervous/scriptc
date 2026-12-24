/* Copies where JavaScript has one object.
 *
 * A value seen as another type is the same object in JavaScript (`const named: Named[] = items`, `row.tags as string[]`).
 * A compiled program sometimes converts it: untyped data into a record or array of the type, one record layout or array
 * type into another. The conversion is a copy, so a write through the view never reaches the value it was read from, the
 * two are not `===`, and nothing throws. This census names each conversion of a value that is still held elsewhere (a
 * binding, or a member or element read from one) by what the program does with the copy:
 *
 *   written    a write through it, here or in the function it is passed to
 *   compared   an operand of === or !==
 *   kept       stored in a field, a record, an array or a module binding: later changes of either side stay apart
 *   read       none of these (passed on to a function that does not write it, or read at once)
 *
 * A converted call result has no other holder and is left out. A callee known only at run time counts as reading.
 *
 * SCRIPTC_VIEW_COPIES=1 prints the first three kinds to stderr on a native build (=all: every one). It changes no code. */
import { readFileSync } from "node:fs";
import type { IrExpr, IrFunction, IrModule, IrType, SrcLoc } from "./ir.js";

export type CopyUse = "written" | "compared" | "kept" | "read";
export interface ViewCopy { loc: SrcLoc; fn: string; use: CopyUse; what: string; from: "untyped data" | "another layout" }
type Node = Record<string, unknown> & { kind: string };

/** Statements that write into the value they name. */
const WRITES = new Map<string, string>([
  ["recordSet", "obj"], ["recordKeySet", "obj"], ["arraySet", "arr"], ["arraySetLength", "arr"], ["arraySetUndefined", "arr"], ["arrayDelete", "arr"],
]);
const MUTATORS = new Set(["push", "pushSpread", "unshift", "unshiftSpread", "pop", "shift", "splice", "reverse", "fill", "sortPrimitive", "sortDense", "copyWithin", "set", "add", "delete", "clear"]);
/** Reads of a member or element, by the operand that holds it, and forms that answer their operand itself. */
const MEMBERS = new Map<string, string>([["recordGet", "obj"], ["recordKeyGet", "obj"], ["fieldGet", "obj"], ["arrayGet", "arr"], ["dynKeyGet", "value"]]);
const SAME = new Map<string, string>([["unionNarrow", "value"], ["unionWrap", "value"], ["upcast", "value"], ["dynFrom", "value"], ["nullish", "left"]]);
/** The compiler's reads of a member or an element of untyped data and of an array's element. */
const READERS = /^%(dyn\.class\.(property\.|index\.get)|arr\.idx)/;
/** The compiler's conversions from one layout to another, and its re-tags of a union, which copy where an arm needs one. */
const CONVERTERS = /^%(rec\.(width|capture)|arr\.width|tup\.arr|map\.width|set\.width)\./;
const RETAGS = /^%union\./;
/** The compiler's own functions, whose conversions are part of one of these (the program's lambdas and module bodies also start with %). */
const OWN = /^%(rec|arr|tup|map|set|union|dyn|obj|json|lib|idx|jsin|clone|downcast|list\.as|fn\.(adapt|width))\./;
const isBinding = (at: Node): boolean => at.kind === "varRef" || at.kind === "globalRef" || at.kind === "thisRef";
const copied = (t: IrType): boolean => t.kind === "record" || t.kind === "array" || t.kind === "map" || t.kind === "set";

/** Whether some binding holds the value: the binding itself, or a member or element read from one. */
const holders = new WeakMap<Node, boolean>();
function held(e: Node): boolean {
  let known = holders.get(e);
  if (known === undefined) {
    const next = isBinding(e) ? null : source(e);
    holders.set(e, known = next ? held(next.of) : isBinding(e));
  }
  return known;
}

/** What an expression's value is, or is read from: `member` when it is a member or element of it. Null for a fresh value. */
function source(at: Node): { of: Node; member: boolean } | null {
  const member = MEMBERS.get(at.kind), same = SAME.get(at.kind);
  if (member) return { of: at[member] as Node, member: true };
  if (same) return { of: at[same] as Node, member: false };
  if (at.kind === "seqExpr") return { of: (at["result"] ?? at["value"]) as Node, member: false };
  // (`for (const x of list)` reads its element so: present, or undefined)
  if (at.kind === "ternary") return { of: (held(at["else_"] as Node) ? at["else_"] : at["then"]) as Node, member: false };
  if (at.kind === "jsOp" && (at["op"] === "getProp" || at["op"] === "getIndex")) return { of: (at["args"] as Node[])[0]!, member: true };
  if (at.kind !== "call" || !(at["args"] as Node[])[0]) return null;
  const callee = at["callee"] as string;
  return READERS.test(callee) || RETAGS.test(callee) ? { of: (at["args"] as Node[])[0]!, member: READERS.test(callee) } : null;
}

/** Calls `visit` for each node under `v`, after its parent. */
function walk(v: unknown, visit: (at: Node, parent: Node | null, key: string) => void, parent: Node | null = null, key = ""): void {
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) { for (const x of v) walk(x, visit, parent, key); return; }
  const at = v as Node;
  if (at.kind) visit(at, parent, key);
  for (const k in at) if (k !== "loc" && k !== "type") walk(at[k], visit, at.kind ? at : parent, k);
}
/** The receiver a node writes into, if it is a write. */
const written = (at: Node): Node | null => {
  const key = WRITES.get(at.kind);
  if (key) return at[key] as Node;
  return /Intrinsic$/.test(at.kind) && MUTATORS.has(at["method"] as string) && at["receiver"] ? at["receiver"] as Node : null;
};

export function findViewCopies(mod: IrModule): ViewCopy[] {
  const functions = new Map(mod.functions.map((f) => [f.name, f]));
  const globals = new Map((mod.globals ?? []).map((g) => [g.id, g.name]));
  /** Whether a helper's result holds copies of the members too (an array whose elements are converted), and whether a re-tag copies at all. */
  const deep = new Map<string, { copies: boolean; members: boolean }>();
  const helper = (name: string): { copies: boolean; members: boolean } => {
    const known = deep.get(name);
    if (known) return known;
    const own = CONVERTERS.test(name), out = { copies: own, members: false };
    deep.set(name, out);
    walk(functions.get(name)?.body, (at) => {
      if (at.kind !== "call" || !(CONVERTERS.test(at["callee"] as string) || RETAGS.test(at["callee"] as string))) return;
      const inner = helper(at["callee"] as string);
      if (own) out.members ||= inner.copies;
      else { out.copies ||= inner.copies; out.members ||= inner.members; }
    });
    return out;
  };
  const copying = (t: IrType): boolean => copied(t) || (t.kind === "union" && (mod.unions ?? []).some((u) => u.id === t.unionId && u.arms.some(copied)));
  /** The conversion an expression is, when it copies a value still held elsewhere. */
  const conversion = (e: Node): { from: ViewCopy["from"]; members: boolean } | null => {
    if (e.kind === "dynCheck") return copying(e["type"] as IrType) && held(e["value"] as Node) ? { from: "untyped data", members: true } : null;
    if (e.kind !== "call") return null;
    const callee = e["callee"] as string, first = (e["args"] as IrExpr[])[0];
    if (!first || !(CONVERTERS.test(callee) || RETAGS.test(callee)) || !helper(callee).copies || !held(first as unknown as Node)) return null;
    return { from: "another layout", members: helper(callee).members };
  };
  /** What a receiver is reached through: a conversion or a binding, and whether it is a member of that. */
  const root = (e: Node): { at: Node; member: boolean } => {
    for (let at = e, member = false; ;) {
      const next = conversion(at) ? null : source(at);
      if (!next) return { at, member };
      member ||= next.member;
      at = next.of;
    }
  };

  // Which bindings hold what another binding does (`const entry = list[i]`), and which parameters a function writes
  // through, itself or by passing them on.
  type Alias = { id: string; member: boolean };
  const facts = new Map<string, { aliases: Map<string, Alias[]>; writes: { id: string; member: boolean }[]; passes: { id: string; member: boolean; callee: string; index: number }[] }>();
  for (const f of mod.functions) {
    const aliases = new Map<string, Alias[]>(), writes: { id: string; member: boolean }[] = [], passes: { id: string; member: boolean; callee: string; index: number }[] = [];
    walk(f.body, (at) => {
      const value = (at.kind === "varDecl" ? at["init"] : at.kind === "assign" ? at["value"] : at.kind === "forOf" ? at["iterable"] : null) as Node | null;
      if (value) {
        const from = root(value);
        if (from.at.kind === "varRef") aliases.set(at["localId"] as string, [...aliases.get(at["localId"] as string) ?? [], { id: from.at["localId"] as string, member: from.member || at.kind === "forOf" }]);
      }
      const receiver = written(at);
      if (receiver) { const r = root(receiver); if (r.at.kind === "varRef") writes.push({ id: r.at["localId"] as string, member: r.member }); }
      if (at.kind === "call") (at["args"] as Node[]).forEach((arg, index) => { const r = root(arg); if (r.at.kind === "varRef") passes.push({ id: r.at["localId"] as string, member: r.member, callee: at["callee"] as string, index }); });
    });
    facts.set(f.name, { aliases, writes, passes });
  }
  /** `itself` or `members`: what function `fn` writes of the value binding `id` holds. */
  type Wrote = { itself: boolean; members: boolean };
  const params = new Map<string, Wrote>();
  const wrote = (fn: string, id: string): Wrote => {
    const out: Wrote = { itself: false, members: false }, fact = facts.get(fn);
    if (!fact) return out;
    const names = new Map<string, boolean>([[id, false]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [to, from] of fact.aliases) for (const a of from) if (names.has(a.id) && !names.has(to)) { names.set(to, names.get(a.id)! || a.member); grew = true; }
    }
    const add = (member: boolean): void => { if (member) out.members = true; else out.itself = true; };
    for (const w of fact.writes) if (names.has(w.id)) add(names.get(w.id)! || w.member);
    for (const p of fact.passes) {
      const then = names.has(p.id) ? params.get(`${p.callee}#${p.index}`) : undefined;
      if (then?.itself) add(names.get(p.id)! || p.member);
      if (then?.members) out.members = true;
    }
    return out;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const f of mod.functions) f.params.forEach((p, index) => {
      const before = params.get(`${f.name}#${index}`), now = copying(p.type) ? wrote(f.name, p.localId) : null;
      if (now && (now.itself !== (before?.itself ?? false) || now.members !== (before?.members ?? false))) { params.set(`${f.name}#${index}`, now); grew = true; }
    });
  }

  /** What the program writes of the value a module binding holds. */
  const users = new Map<string, Set<string>>();
  for (const [fn, fact] of facts) for (const id of [...fact.writes.map((w) => w.id), ...fact.passes.map((p) => p.id), ...[...fact.aliases.values()].flat().map((a) => a.id)])
    if (globals.has(id)) users.set(id, (users.get(id) ?? new Set()).add(fn));
  const anywhere = (id: string): Wrote => {
    const all = [...users.get(id) ?? []].map((fn) => wrote(fn, id));
    return { itself: all.some((w) => w.itself), members: all.some((w) => w.members) };
  };

  const out: ViewCopy[] = [];
  const inspect = (f: IrFunction): void => {
    const names = new Map((f.locals ?? []).map((l) => [l.id, l.name])), parents = new Map<Node, { at: Node | null; key: string }>();
    walk(f.body, (at, parent, key) => { parents.set(at, { at: parent, key }); });
    for (const at of parents.keys()) {
      const copy = conversion(at);
      if (!copy) continue;
      const lost = (w: Wrote | undefined): boolean => !!w && (w.itself || (w.members && copy.members));
      let use: CopyUse = "read", what = "";
      // Up from the conversion, through the forms that answer it or a member of it, to what uses it.
      for (let child = at, member = false; ;) {
        const up = parents.get(child)!, user = up.at;
        if (!user) break;
        const through = written(user) === child, local = user.kind === "varDecl" || user.kind === "assign" || user.kind === "forOf" ? user["localId"] as string : null;
        if (through) { if (!member || copy.members) { use = "written"; what = user.kind === "recordSet" ? `.${String(user["field"])} =` : /Intrinsic$/.test(user.kind) ? `.${String(user["method"])}()` : "[key] ="; } break; }
        if (source(user)?.of === child) { member ||= source(user)!.member; child = user; continue; }
        if (local !== null) {
          const name = names.get(local) ?? globals.get(local) ?? local, w = globals.has(local) ? anywhere(local) : wrote(f.name, local);
          if (name.startsWith("%")) break;
          if (lost({ itself: w.itself && !member && user.kind !== "forOf", members: w.members || (w.itself && (member || user.kind === "forOf")) })) { use = "written"; what = `through ${name}`; }
          else if (globals.has(local) && !member) { use = "kept"; what = `in ${name}`; }
          break;
        }
        if (member) break;
        if (user.kind === "unionEq" || user.kind === "refEq" || (user.kind === "bin" && /^[!=]==?$/.test(String(user["op"])))) { use = "compared"; break; }
        if (user.kind === "call") {
          const index = (user["args"] as Node[]).indexOf(child);
          if (lost(params.get(`${String(user["callee"])}#${index}`))) { use = "written"; what = `by ${String(user["callee"])}`; }
        } else if ((user.kind === "fieldSet" || user.kind === "recordSet" || user.kind === "arraySet") && up.key === "value") { use = "kept"; what = `in .${String(user["field"] ?? "[]")}`; }
        else if (user.kind === "recordLit" || user.kind === "arrayLit" || (/Intrinsic$/.test(user.kind) && MUTATORS.has(user["method"] as string))) { use = "kept"; what = "in a record or a list"; }
        break;
      }
      out.push({ loc: (at["loc"] ?? f.loc) as SrcLoc, fn: f.name, use, what, from: copy.from });
    }
  };
  for (const f of mod.functions) if (!OWN.test(f.name)) inspect(f);
  return out;
}

/** The census as a native build prints it. */
export function reportViewCopies(mod: IrModule, all = false): void {
  const texts = new Map<string, string>();
  const line = (loc: SrcLoc): number => {
    if (!texts.has(loc.file)) {
      try { texts.set(loc.file, readFileSync(loc.file, "utf8")); } catch { texts.set(loc.file, ""); }
    }
    return texts.get(loc.file)!.slice(0, loc.start).split("\n").length;
  };
  const found = findViewCopies(mod), count = (use: CopyUse): number => found.filter((c) => c.use === use).length;
  for (const c of found) if (all || c.use !== "read") process.stderr.write(`view copy: ${c.use} ${c.what ? `${c.what} ` : ""}at ${c.loc.file}:${line(c.loc)} (${c.from}, in ${c.fn})\n`);
  process.stderr.write(`view copies: ${count("written")} written, ${count("compared")} compared, ${count("kept")} kept, ${count("read")} read\n`);
}
