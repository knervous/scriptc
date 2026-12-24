/* Shared scope environments (closure conversion layout).
 *
 * The frontend boxes every variable a nested function captures, and the
 * backend gave each such variable a cell of its own ({value, init}) and
 * every closure an environment struct of cell references: a scope with k
 * captured variables and c closures cost k + c objects besides the closures.
 * V8 keeps one Context per scope instead, which its closures share.
 *
 * Here, in a synchronous function, the captured variables that one
 * statement list declares (the boxed parameters join the body's top list)
 * share one scope struct, one mutable field each. The list's first such
 * declaration allocates it (the prologue, for the top list), so every
 * execution of the list - each loop iteration - gets a fresh one; later
 * declarations of the list write their field. A closure's environment
 * lists the distinct carriers its captures live in (scope structs, or the
 * cells that remain); with a single carrier, the carrier itself is the
 * environment and no environment struct is allocated.
 *
 * Allocating at the first declaration instead of at list entry is exact for
 * the bindings grouped: a closure can capture a lexical binding before its
 * declaration runs only as a forward capture, which the frontend marks TDZ,
 * and TDZ bindings keep their cells (the cell's init flag is their TDZ
 * state); `var` bindings are declared at the function's top.
 *
 * Kept as cells: TDZ bindings; bindings declared anywhere but one plain
 * varDecl in a statement list (catch, for-in/of and for-header bindings,
 * whose per-iteration copies re-box them; switch-case lists, which share one
 * scope across cases); and every variable that reaches, directly or through
 * enclosing closures, an async function (its frame stores cell references)
 * or a function created from more than one function (its environment layout
 * must not depend on the creator). Profiled call arms recognize a closure's
 * function by its environment type, so the functions a call profile names
 * keep an environment struct of their own.
 *
 * SCRIPTC_WASMGC_NO_SCOPE_GROUPS=1 turns the whole layout off (A/B).
 *
 * Chained scopes (on by default; SCRIPTC_NO_WASMGC_SHARED_ENVS=1 turns them off): V8 gives each scope context a parent pointer, and a closure holds
 * only its innermost context. Here a scope struct may end in an immutable `up` field holding its function's own
 * incoming environment (the function's root), written by the struct.new that makes it. A closure whose captures are
 * members of one scope struct of its creator plus captures of the creator itself runs on that scope struct (walking
 * `up` for the rest); one that captures only its creator's captures runs on the creator's root. Neither allocates
 * an environment struct. Single-member scopes are scope structs too, so they can carry `up`. The callee loads each
 * carrier once at entry by its path of hops from its root; `up` never changes, so the loads are exact. */
import type { IrExpr, IrFunction, IrLocal, IrStmt, IrType } from "../../ir/ir.js";
import type { SiteProfileIndex } from "./site-profile.js";
import { numberValueOf } from "./number-shadows.js";

/** The suffix of a closure's number clone (ir/number-clones-wasmgc.ts): it runs with its function's environment. */
const CLONE_SUFFIX = "%num";

export interface ScopeGroup {
  /** The struct type's key: the member types (groups with the same member types share a type). */
  key: string;
  fn: string;
  /** Members in field order: boxed parameters first (top group), then declarations in list order. */
  members: string[];
  types: IrType[];
  /** The body's top list: allocated by the prologue (with the parameters' values). */
  top: boolean;
  /** The statement list declaring the members (the body for the top group). */
  list: readonly IrStmt[];
  params: Set<string>;
  /** Number shadows (number paths, ir/js-number-paths.ts): per shadowed member's field, its f64 and state companions' fields
   * (appended after the members, so `types` is longer than `members`). */
  shadows?: Map<number, GroupShadow>;
  /** Chained scopes: the type slot of the declaring function's root, held in a trailing immutable field (after
   * `types`); set when a closure laid over this struct also needs the function's captures. */
  up?: UpRef;
}

/** The type of a scope struct's `up` field: a scope struct (by key), a cell, or a function's environment struct. */
export type UpRef = { kind: "group"; key: string } | { kind: "box"; type: IrType } | { kind: "env"; fn: string };

/** A captured dyn binding's number companions in its scope struct: `num` holds the number while the state `st` is 1
 * (the dyn field is stale) or 2 (the dyn field caches its box); 0, the struct's default, means the dyn field holds the
 * value. The same protocol as class fields' number shadows (number-shadows.ts). */
export interface GroupShadow { num: number; st: number }

export type Carrier = { kind: "box"; type: IrType } | { kind: "group"; group: ScopeGroup };

/** One step from a value toward a carrier: a scope struct's `up` field (to its function's root), or a field of a
 * function's environment struct (one carrier per field). */
export type Hop = { kind: "up"; group: ScopeGroup } | { kind: "env"; fn: string; field: number };

export interface EnvLayout {
  /** Distinct carriers, in environment field order. */
  carriers: Carrier[];
  /** Per capture (callee captures[] order): its carrier, and its field in that carrier (0 for a cell). */
  slot: number[];
  field: number[];
  /** One carrier, which is the environment itself. */
  direct: boolean;
  /** Chained scopes: the environment is `root` (a scope struct of the creator), or the creator's own root when
   * null; carrier k is reached from it by paths[k]. No environment struct of the function's own. */
  chain?: { root: Carrier | null; creator: string; paths: Hop[][] };
}

export interface ScopeEnvironments {
  groups: ScopeGroup[];
  /** Per function: its grouped variables, their group and field. */
  members: Map<string, Map<string, { group: ScopeGroup; field: number }>>;
  layouts: Map<string, EnvLayout>;
}

const typeKey = (t: IrType): string => JSON.stringify(t);

/** Every IR node object under `root` (statements and expressions), with the array directly holding it. */
function walk(root: unknown, visit: (node: Record<string, unknown>, container: unknown[] | null) => void): void {
  const go = (v: unknown, container: unknown[] | null): void => {
    if (Array.isArray(v)) { for (const x of v) go(x, v); return; }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (typeof o["kind"] === "string") visit(o, container);
    for (const k in o) if (k !== "type" && k !== "loc") { const x = o[k]; if (x && typeof x === "object") go(x, null); }
  };
  go(root, null);
}

export function scopeEnvironments(emitted: readonly IrFunction[], functions: ReadonlyMap<string, IrFunction>, profile?: SiteProfileIndex, numberShadows = false): ScopeEnvironments {
  const chained = sharedEnvsOn();
  if (!chained) return layoutPass(emitted, functions, profile, numberShadows, null, true);
  // Chained scopes: a single captured variable becomes a scope struct only where a closure runs on it (its chain's
  // root); elsewhere it keeps its cell, as without chaining. The first pass finds those roots.
  const first = layoutPass(emitted, functions, profile, numberShadows, "all", false);
  const roots = new Set<string>();
  for (const l of first.layouts.values()) if (l.chain?.root?.kind === "group" && l.chain.root.group.members.length === 1) roots.add(singleKey(l.chain.root.group.fn, l.chain.root.group.members[0]!));
  return layoutPass(emitted, functions, profile, numberShadows, roots, true);
}

/** Chained scopes are on unless SCRIPTC_NO_WASMGC_SHARED_ENVS=1. */
export const sharedEnvsOn = (): boolean => !(typeof process !== "undefined" && process.env?.["SCRIPTC_NO_WASMGC_SHARED_ENVS"] === "1");

const singleKey = (fn: string, id: string): string => `${fn}\0${id}`;

/** One layout: `single` says which single-variable scopes become scope structs (null: none, "all", or by
 * singleKey); `report` prints SCRIPTC_WASMGC_SCOPE_REPORT. */
function layoutPass(emitted: readonly IrFunction[], functions: ReadonlyMap<string, IrFunction>, profile: SiteProfileIndex | undefined, numberShadows: boolean,
  single: ReadonlySet<string> | "all" | null, report: boolean): ScopeEnvironments {
  const out: ScopeEnvironments = { groups: [], members: new Map(), layouts: new Map() };
  if (typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_SCOPE_GROUPS"] === "1") return out;
  const chained = single !== null;
  const emittedNames = new Set(emitted.map(f => f.name));
  // Closure creation sites: the creating function and the creator's ids of the captures.
  const sites = new Map<string, { parent: string; captures: string[] }[]>();
  // Functions a profiled call arm may recognize by environment type.
  const identity = new Set<string>();
  const fnByLoc = profile ? new Map([...functions.values()].filter(f => f.loc?.file).map(f => [`${f.loc.file}\0${f.loc.start}:${f.loc.end}`, f.name])) : null;
  for (const f of emitted) walk(f.body, node => {
    if (node["kind"] === "closure" && (node["captures"] as string[]).length) {
      const list = sites.get(node["fnName"] as string) ?? [];
      list.push({ parent: f.name, captures: node["captures"] as string[] });
      sites.set(node["fnName"] as string, list);
    }
    if (profile && fnByLoc && node["kind"] === "dynCall") for (const site of profile.at((node as unknown as IrExpr).loc, ["call"])) {
      const target = site.call?.targets?.length === 1 ? site.call.targets[0]! : null;
      if (target?.file && target.fn) { const name = fnByLoc.get(`${target.file}\0${target.fn.start}:${target.fn.end}`); if (name) identity.add(name); }
    }
  });
  const captureIndex = (f: IrFunction | undefined, id: string): number => f?.captures?.findIndex(c => c.localId === id) ?? -1;
  const synchronous = (f: IrFunction | undefined): boolean => !!f && !f.async && !f.generator && !f.classCaptures?.length && emittedNames.has(f.name);
  /** A lifted function whose environment can be laid out over its creator's carriers. */
  const laidOut = (g: IrFunction): boolean => {
    const s = sites.get(g.name);
    if (!synchronous(g) || !s?.length || new Set(s.map(x => x.parent)).size !== 1) return false;
    const first = JSON.stringify(s[0]!.captures);
    return s.every(x => JSON.stringify(x.captures) === first) && s[0]!.captures.length === g.captures!.length;
  };
  // Pinned variables keep their cells: everything that reaches a function that is not laid out.
  const pinned = new Set<string>();
  const pin = (fnName: string, id: string, depth = 0): void => {
    if (depth > 64 || pinned.has(`${fnName}\0${id}`)) return;
    pinned.add(`${fnName}\0${id}`);
    const f = functions.get(fnName), i = captureIndex(f, id);
    if (i >= 0) for (const s of sites.get(fnName) ?? []) if (s.captures[i] !== undefined) pin(s.parent, s.captures[i]!, depth + 1);
  };
  // A local class's evaluation keeps the boxes it captures in its class object: they stay cells.
  for (const f of emitted) walk(f.body, node => {
    if (node["kind"] === "classRef" && Array.isArray(node["captures"])) for (const id of node["captures"] as string[]) pin(f.name, id);
  });
  for (const [name, list] of sites) {
    const g = functions.get(name);
    if (g && g.captures?.length && laidOut(g)) continue;
    for (const s of list) for (const id of s.captures) pin(s.parent, id);
  }
  // Groups: per synchronous function, the plainly declared captured variables of each list.
  for (const f of emitted) {
    if (!synchronous(f)) continue;
    const locals = new Map<string, IrLocal>(f.locals.map(l => [l.id, l]));
    const decls = new Map<string, number>(), container = new Map<string, unknown[]>(), excluded = new Set<string>();
    const caseLists = new Set<unknown[]>();
    walk(f.body, (node, list) => {
      const id = node["localId"];
      if (node["kind"] === "varDecl" && typeof id === "string") { decls.set(id, (decls.get(id) ?? 0) + 1); if (list) container.set(id, list); }
      // Reads and writes go through the variable's carrier (localGet/localSet); any other binding form keeps a cell.
      else if (typeof id === "string" && !["varRef", "assign", "incDec", "assignExpr"].includes(node["kind"] as string)) excluded.add(id);
      if (typeof node["catchLocalId"] === "string") excluded.add(node["catchLocalId"] as string);
      if (node["kind"] === "for" && node["init"]) walk(node["init"], n => { if (n["kind"] === "varDecl" && typeof n["localId"] === "string") excluded.add(n["localId"] as string); });
      if (node["kind"] === "switch") for (const c of node["cases"] as { body: IrStmt[] }[]) caseLists.add(c.body);
    });
    const eligible = (l: IrLocal | undefined): l is IrLocal => !!l && !!l.boxed && !l.tdz && !pinned.has(`${f.name}\0${l.id}`) && captureIndex(f, l.id) < 0;
    const params = f.params.map(p => locals.get(p.localId)).filter(eligible).filter(l => !decls.has(l.id) && !excluded.has(l.id));
    const byList = new Map<unknown[], string[]>();
    for (const [id, n] of decls) {
      const l = locals.get(id), list = container.get(id);
      if (n !== 1 || !list || excluded.has(id) || caseLists.has(list) || !eligible(l)) continue;
      const ids = byList.get(list) ?? [];
      ids.push(id);
      byList.set(list, ids);
    }
    if (params.length && !byList.has(f.body)) byList.set(f.body, []);
    for (const [list, ids] of byList) {
      const top = list === f.body;
      // Declaration order within the list.
      const order = new Map((list as IrStmt[]).map((s, i) => [s.kind === "varDecl" ? s.localId : "", i]));
      ids.sort((a, b) => order.get(a)! - order.get(b)!);
      const members = [...(top ? params.map(p => p.id) : []), ...ids];
      if (members.length < 2 && !(members.length === 1 && single && (single === "all" || single.has(singleKey(f.name, members[0]!))))) continue;
      const types = members.map(id => locals.get(id)!.type);
      const group: ScopeGroup = { key: types.map(typeKey).join(","), fn: f.name, members, types, top, list: list as IrStmt[], params: new Set(top ? params.map(p => p.id) : []) };
      out.groups.push(group);
      const map = out.members.get(f.name) ?? new Map();
      members.forEach((id, field) => map.set(id, { group, field }));
      out.members.set(f.name, map);
    }
  }
  // Environment layouts, creators first.
  type Source = { kind: "group"; group: ScopeGroup } | { kind: "outer"; slot: number } | { kind: "cell" };
  const needsUp = new Set<ScopeGroup>();
  const layoutOf = (name: string, depth = 0): EnvLayout | null => {
    if (out.layouts.has(name)) return out.layouts.get(name)!;
    const g = functions.get(name);
    if (!g?.captures?.length || !laidOut(g) || depth > 64) return null;
    const site = sites.get(name)![0]!, parent = functions.get(site.parent)!;
    const parentLayout = parent.captures?.length ? layoutOf(parent.name, depth + 1) : null;
    const carriers: Carrier[] = [], keys: string[] = [], slot: number[] = [], field: number[] = [], sources: Source[] = [];
    site.captures.forEach((id, i) => {
      let key: string, carrier: Carrier, at = 0;
      const member = out.members.get(parent.name)?.get(id), j = captureIndex(parent, id);
      if (member) { key = `g\0${out.groups.indexOf(member.group)}`; carrier = { kind: "group", group: member.group }; at = member.field; }
      else if (j >= 0 && parentLayout) { key = `e\0${parentLayout.slot[j]}`; carrier = parentLayout.carriers[parentLayout.slot[j]!]!; at = parentLayout.field[j]!; }
      else { key = `b\0${id}`; carrier = { kind: "box", type: (parent.locals.find(l => l.id === id) ?? parent.captures?.[j])?.type ?? g.captures![i]!.type }; }
      let k = keys.indexOf(key);
      if (k < 0) {
        k = keys.length; keys.push(key); carriers.push(carrier);
        sources.push(member ? { kind: "group", group: member.group } : j >= 0 && parentLayout ? { kind: "outer", slot: parentLayout.slot[j]! } : { kind: "cell" });
      }
      slot.push(k); field.push(at);
    });
    const layout: EnvLayout = { carriers, slot, field, direct: carriers.length === 1 && !identity.has(name) };
    if (chained && !layout.direct && !identity.has(name)) {
      const chain = chainOf(sources, parent, parentLayout);
      if (chain) layout.chain = chain;
    }
    out.layouts.set(name, layout);
    return layout;
  };
  /** A function's path to its carrier k from its root (its environment as passed). */
  const pathIn = (fnName: string, layout: EnvLayout, k: number): Hop[] =>
    layout.chain ? layout.chain.paths[k]! : layout.direct ? [] : [{ kind: "env", fn: fnName, field: k }];
  /** Chained scopes: the closure's root and paths, when its carriers are at most one scope struct of the creator
   * plus carriers of the creator's own (laid out) environment; null otherwise (a cell of the creator, two scope
   * structs, or a creator without a layout). */
  const chainOf = (sources: readonly Source[], parent: IrFunction, parentLayout: EnvLayout | null): EnvLayout["chain"] | null => {
    let root: ScopeGroup | null = null, outer = false;
    for (const s of sources) {
      if (s.kind === "group") { if (root && root !== s.group) return null; root = s.group; }
      else if (s.kind === "outer" && parentLayout) outer = true;
      else return null;
    }
    const paths = sources.map((s): Hop[] => s.kind === "group" ? [] : [...(root ? [{ kind: "up" as const, group: root }] : []), ...pathIn(parent.name, parentLayout!, (s as { slot: number }).slot)]);
    if (root && outer) needsUp.add(root);
    return { root: root ? { kind: "group", group: root } : null, creator: parent.name, paths };
  };
  for (const f of emitted) if (f.captures?.length && !f.name.endsWith(CLONE_SUFFIX)) layoutOf(f.name);
  // A closure's number clone runs with its function's environment: the same layout.
  for (const f of emitted) if (f.captures?.length && f.name.endsWith(CLONE_SUFFIX)) {
    const base = out.layouts.get(f.name.slice(0, -CLONE_SUFFIX.length));
    if (base) out.layouts.set(f.name, base);
  }
  if (numberShadows) planGroupShadows(out, emitted);
  // Chained scopes: the `up` field's type is the declaring function's root; keys are final once the root's are.
  const done = new Set<ScopeGroup>();
  const finalize = (g: ScopeGroup, depth = 0): void => {
    if (done.has(g) || !needsUp.has(g) || depth > 64) return;
    done.add(g);
    g.up = rootSlot(g.fn, depth + 1);
    g.key += `;up:${JSON.stringify(g.up)}`;
  };
  const carrierSlot = (c: Carrier, depth: number): UpRef => {
    if (c.kind === "box") return { kind: "box", type: c.type };
    finalize(c.group, depth);
    return { kind: "group", key: c.group.key };
  };
  const rootSlot = (fnName: string, depth: number): UpRef => {
    const l = out.layouts.get(fnName)!;
    if (l.chain) return l.chain.root ? carrierSlot(l.chain.root, depth) : rootSlot(l.chain.creator, depth + 1);
    return l.direct ? carrierSlot(l.carriers[0]!, depth) : { kind: "env", fn: fnName };
  };
  for (const g of needsUp) finalize(g);
  // SCRIPTC_WASMGC_SCOPE_REPORT=1: what the layout grouped (debugging).
  if (report && typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_SCOPE_REPORT"]) {
    const layouts = [...out.layouts.values()], lifted = emitted.filter(f => f.captures?.length).length;
    console.error(`scope-env: ${out.groups.length} groups (${out.groups.reduce((n, g) => n + g.members.length, 0)} variables) in ${out.members.size} functions; ` +
      `${layouts.length}/${lifted} capturing functions laid out, ${layouts.filter(l => l.direct).length} with the carrier as environment, ${layouts.filter(l => l.chain).length} chained ` +
      `(${layouts.filter(l => l.chain && !l.chain.root).length} on the creator's root), ${needsUp.size} scope structs with up; ${pinned.size} variables pinned to cells`);
    if (process.env["SCRIPTC_WASMGC_SCOPE_REPORT"] === "2") for (const g of out.groups) console.error(`  group ${g.fn}: ${g.members.join(", ")}${g.top ? " (top)" : ""}`);
  }
  return out;
}

/** Number shadows for the captured dyn bindings of scope structs that some write (in the declaring function or a
 * closure laid out over the struct) gives a value the compiler holds as an f64. Each gets an f64 and a state field
 * appended to its group's struct; the group's key changes with them (groups that share a struct type still agree). */
function planGroupShadows(out: ScopeEnvironments, emitted: readonly IrFunction[]): void {
  const numberWrites = new Map<ScopeGroup, Set<number>>();
  const note = (g: ScopeGroup, field: number) => { let s = numberWrites.get(g); if (!s) numberWrites.set(g, s = new Set()); s.add(field); };
  for (const f of emitted) {
    const ids = new Map<string, { group: ScopeGroup; field: number }>(out.members.get(f.name) ?? []);
    const layout = out.layouts.get(f.name);
    if (layout) f.captures?.forEach((c, i) => {
      const carrier = layout.carriers[layout.slot[i]!]!;
      if (carrier.kind === "group") ids.set(c.localId, { group: carrier.group, field: layout.field[i]! });
    });
    if (!ids.size) continue;
    walk(f.body, node => {
      const id = node["localId"];
      if (typeof id !== "string") return;
      const m = ids.get(id);
      if (!m || m.group.types[m.field]?.kind !== "dyn") return;
      const value = node["kind"] === "assign" ? node["value"] : node["kind"] === "varDecl" ? node["init"] : null;
      if (value && numberValueOf(value as IrExpr) !== null) note(m.group, m.field);
    });
  }
  for (const [g, fields] of numberWrites) {
    const shadows = new Map<number, GroupShadow>();
    const types = [...g.types];
    for (const field of [...fields].sort((a, b) => a - b)) {
      shadows.set(field, { num: types.length, st: types.length + 1 });
      types.push({ kind: "f64" }, { kind: "bool" });
    }
    g.shadows = shadows;
    g.types = types;
    g.key = types.map(typeKey).join(",") + `;shadow:${[...shadows.keys()].join(",")}`;
  }
}
