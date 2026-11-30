/* Lazy scope structs (on by default; SCRIPTC_NO_WASMGC_LAZY_SCOPES=1 turns them off; scope-env.ts).
 *
 * A scope struct (a group of captured variables one statement list declares) is made at function entry for the top
 * list, and at the first declaration for any other list, even on the paths that create no closure over it. With this
 * option, a group whose every closure creation is conditional within its list (none is in a statement directly in
 * the list) keeps its members in plain wasm locals until a closure over it is created: that creation makes the
 * struct from the locals' current values (when the struct does not exist yet), and from then on the struct holds the
 * values. Each statement records, per lazy group, what holds the values while it runs:
 *
 *   0 (locals)  no closure over the group can have been created yet in this execution of its list;
 *   1 (struct)  one has been created on every path here;
 *   2 (either)  unknown here: reads and writes test the struct for null.
 *
 * Exactness: before the first creation every access is to the locals, which the creation copies in; after it every
 * access that may follow it goes through the struct (mode 1 or 2), so closures and the function see each other's
 * writes. The list's first declaration resets the struct to null, so every execution of the list (each loop
 * iteration) gets a fresh struct, as eagerly. A statement containing a creation is mode 2 throughout (the creation
 * may come before or after any access in it), its successors mode 1 or 2. Statements the walk does not reach (those
 * inside expressions) have no entry and default to mode 2. Groups with number shadows stay eager. */
import type { IrFunction, IrStmt } from "../../ir/ir.js";
import type { ScopeGroup } from "./scope-env.js";

export type LazyMode = 0 | 1 | 2;

export interface LazyScopes {
  groups: Set<ScopeGroup>;
  /** Per statement: per lazy group, what holds its members' values while the statement runs. */
  modes: Map<IrStmt, Map<ScopeGroup, LazyMode>>;
}

const join = (a: LazyMode, b: LazyMode): LazyMode => (a === b ? a : 2);

/** Whether `node` (not entering nested functions: their bodies are separate IR functions) creates a closure that
 * captures one of `members`. */
function creates(node: unknown, members: ReadonlySet<string>): boolean {
  let found = false;
  const go = (v: unknown): void => {
    if (found || !v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) go(x); return; }
    const o = v as Record<string, unknown>;
    if (o["kind"] === "closure" && Array.isArray(o["captures"]) && (o["captures"] as string[]).some(id => members.has(id))) { found = true; return; }
    for (const [k, x] of Object.entries(o)) if (k !== "type" && k !== "loc" && x && typeof x === "object") go(x);
  };
  go(node);
  return found;
}

/** The statement lists directly nested in a statement (its branches, bodies and handlers). */
function nestedLists(s: IrStmt): IrStmt[][] {
  const o = s as unknown as Record<string, unknown>, out: IrStmt[][] = [];
  for (const k of ["then", "else_", "body", "tryBody", "catchBody", "finallyBody"]) if (Array.isArray(o[k])) out.push(o[k] as IrStmt[]);
  if (s.kind === "switch") for (const c of s.cases) out.push(c.body);
  if (s.kind === "for") for (const x of [s.init, s.update]) if (x) out.push([x]);
  return out;
}

export function lazyScopes(f: IrFunction, groups: readonly ScopeGroup[]): LazyScopes {
  const out: LazyScopes = { groups: new Set(), modes: new Map() };
  for (const g of groups) {
    if (g.fn !== f.name || g.shadows?.size) continue;
    const members = new Set(g.members);
    // Eager when some creation is unconditional in the list (a simple statement of the list creates a closure, or an
    // `if` tests with one: laziness would save nothing there), or there is none.
    const unconditional = (s: IrStmt): boolean => creates(s, members) && (nestedLists(s).length === 0 || (s.kind === "if" && creates(s.cond, members)));
    if (!creates(f.body, members) || g.list.some(unconditional)) continue;
    out.groups.add(g);
    const first = g.top ? null : g.list.find(s => s.kind === "varDecl" && members.has(s.localId)) ?? null;
    const set = (s: IrStmt, mode: LazyMode): void => {
      let m = out.modes.get(s);
      if (!m) out.modes.set(s, m = new Map());
      m.set(g, mode);
    };
    /** The mode after `list` run from `state`, recording each statement's mode. */
    const walk = (list: readonly IrStmt[], state: LazyMode): LazyMode => {
      for (const s of list) {
        if (s === first) state = 0;
        const c = creates(s, members);
        if (s.kind === "if" && !creates(s.cond, members)) {
          set(s, state);
          const a = walk(s.then, state), b = s.else_ ? walk(s.else_, state) : state;
          state = join(a, b);
          continue;
        }
        const mode: LazyMode = c ? (state === 1 ? 1 : 2) : state;
        set(s, mode);
        for (const l of nestedLists(s)) walk(l, mode);
        state = mode;
      }
      return state;
    };
    walk(f.body, 0);
  }
  return out;
}
