/** Number clones of functions with untyped parameters (number paths, ir/js-number-paths.ts; browser native dyn).
 *
 * A JavaScript method the frontend instantiated for untyped arguments (`set(x, y, z, w)` called with values it holds as
 * dyn) stores each argument into a dyn class field: `this._x = x`. When the argument is a number, that store keeps a
 * box, and the field's number shadow (number-shadows.ts) never sees an f64 write. This pass gives such a function F a
 * copy F%num whose selected parameters (dyn parameters that some field store takes directly, never written, captured or
 * named by anything but a read) are f64, each read of one being `dynFrom(<the f64>)`: exactly the value F sees when the
 * argument is a number, and an f64 store where F stored the box.
 *
 * A call statement of F then evaluates its arguments in order into fresh locals, and calls F%num with the numbers when
 * every selected argument is a number at run time (`dynTest number`: a number box or a small integer), else F with the
 * values as they are. The choice converts nothing and calls nothing (an object with a valueOf is not a number, and goes
 * to F), and F stays the complete function every other caller gets. A selected argument the compiler already holds as
 * an f64 (`dynFrom(<f64>)`) needs no test. */
import { BOOL, DYN, F64, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt } from "./ir.js";
import { transformStmtList } from "./traverse.js";

/** Setters and small methods: a clone of a large body costs more code than its stores save. */
const MAX_FUNCTION_NODES = 400;
export const NUMBER_CLONE_SUFFIX = "%num";

function walk(root: unknown, visit: (v: any, key: string | null, parent: any) => void, key: string | null = null, parent: any = null): void {
  if (root === null || typeof root !== "object") return;
  if (Array.isArray(root)) { for (const v of root) walk(v, visit, key, parent); return; }
  visit(root, key, parent);
  for (const k in root) { const v = (root as Record<string, unknown>)[k]; if (v !== null && typeof v === "object") walk(v, visit, k, root); else visit(v, k, root); }
}

/** The dyn parameters of `fn` a clone takes as f64, by index; empty when the function does not qualify. */
function selectedParams(fn: IrFunction, entry: string): number[] {
  if (fn.name === entry || fn.async || fn.generator || fn.captures !== undefined || fn.classCaptures?.length) return [];
  // Only required parameters (no rest, arguments object or omittable slots).
  if (fn.paramModes?.some(mode => mode !== "required")) return [];
  if (fn.name.endsWith(NUMBER_CLONE_SUFFIX)) return [];
  // JavaScript's own functions and methods only, never the runtime's generated helpers (class dispatchers and the like).
  if ((fn as { tier?: string }).tier !== "dynamic" || fn.name.startsWith("%dyn.")) return [];
  const candidates = new Map<string, number>();
  fn.params.forEach((p, i) => {
    const local = fn.locals.find(l => l.id === p.localId);
    if (p.type.kind === "dyn" && local && !local.boxed && !local.tdz) candidates.set(p.localId, i);
  });
  if (candidates.size === 0) return [];
  let nodes = 0;
  const stored = new Set<string>();
  const bad = new Set<string>();
  walk(fn.body, (v, key, parent) => {
    if (v !== null && typeof v === "object") {
      nodes++;
      if (v.kind === "fieldSet" && v.value?.kind === "varRef" && candidates.has(v.value.localId)) stored.add(v.value.localId);
      return;
    }
    // Every mention of a candidate's id must be a read (a varRef's localId).
    if (typeof v === "string" && candidates.has(v) && !(key === "localId" && parent?.kind === "varRef")) bad.add(v);
  });
  if (nodes > MAX_FUNCTION_NODES) return [];
  return [...candidates].filter(([id]) => stored.has(id) && !bad.has(id)).map(([, i]) => i);
}

function cloneOf(fn: IrFunction, selected: number[]): IrFunction {
  const ids = new Set(selected.map(i => fn.params[i]!.localId));
  const body = transformStmtList(fn.body, {
    stmt: (s) => s,
    expr: (e) => e.kind === "varRef" && ids.has(e.localId) && e.type.kind === "dyn"
      ? { kind: "dynFrom", value: { ...e, type: F64 }, type: DYN, loc: e.loc } as IrExpr
      : e,
  });
  const out: IrFunction = {
    ...fn,
    name: fn.name + NUMBER_CLONE_SUFFIX,
    params: fn.params.map(p => ids.has(p.localId) ? { ...p, type: F64 } : p),
    locals: fn.locals.map(l => ids.has(l.id) ? { ...l, type: F64 } : l),
    body,
  };
  // The clone is never a value.
  delete (out as { ownsPrototype?: unknown }).ownsPrototype;
  return out;
}

/** The module with number clones added and the qualifying call statements rewritten; the input is not changed. */
export function planNumberClones(mod: IrModule): IrModule {
  return planClosureClones(planMethodClones(planDispatcherClones(mod)));
}

function planMethodClones(mod: IrModule): IrModule {
  const entry = (mod as { entry?: string }).entry ?? "";
  const byName = new Map(mod.functions.map(f => [f.name, f]));
  const selection = new Map<string, number[]>();
  const selectedOf = (name: string): number[] => {
    let s = selection.get(name);
    if (s === undefined) { const f = byName.get(name); s = f ? selectedParams(f, entry) : []; selection.set(name, s); }
    return s;
  };
  const used = new Set<string>();
  let seq = 0;
  const created = new WeakSet<object>();
  const functions = mod.functions.map((fn) => {
    const added: IrLocal[] = [];
    const body = transformStmtList(fn.body, {
      expr: (e) => e,
      stmt: (s) => {
        if (created.has(s) || s.kind !== "exprStmt" || s.expr.kind !== "call") return s;
        const call = s.expr;
        const sel = selectedOf(call.callee);
        if (sel.length === 0 || call.args.length !== byName.get(call.callee)!.params.length) return s;
        // Selected arguments the compiler holds as dyn are tested; one held as an f64 passes as it is.
        const tested = sel.filter(i => !(call.args[i]!.kind === "dynFrom" && (call.args[i] as IrExpr & { value: IrExpr }).value.type.kind === "f64"));
        if (tested.length === 0 && sel.length === 0) return s;
        const n = seq++;
        const loc = call.loc;
        const decls: IrStmt[] = [];
        const refs = call.args.map((a, i) => {
          const isNum = sel.includes(i) && !tested.includes(i);
          const value = isNum ? (a as IrExpr & { value: IrExpr }).value : a;
          const id = `%numArg${i}.${n}`;
          added.push({ id, name: `numArg${i}`, type: value.type, mutable: false });
          decls.push({ kind: "varDecl", localId: id, init: value, loc });
          return { kind: "varRef", localId: id, type: value.type, loc } as IrExpr;
        });
        const original = call.args.map((a, i) => sel.includes(i) && !tested.includes(i) ? { kind: "dynFrom", value: refs[i]!, type: DYN, loc } as IrExpr : refs[i]!);
        const numbers = call.args.map((_, i) => !sel.includes(i) ? refs[i]! : tested.includes(i) ? { kind: "dynCheck", value: refs[i]!, type: F64, loc } as IrExpr : refs[i]!);
        const test = tested.map(i => ({ kind: "dynTest", test: "number", value: refs[i]!, type: BOOL, loc }) as IrExpr)
          .reduce<IrExpr | null>((acc, t) => acc ? { kind: "logical", op: "&&", left: acc, right: t, type: BOOL, loc } as IrExpr : t, null);
        used.add(call.callee);
        const fast: IrStmt = { kind: "exprStmt", expr: { ...call, callee: call.callee + NUMBER_CLONE_SUFFIX, args: numbers }, loc: s.loc };
        const slow: IrStmt = { kind: "exprStmt", expr: { ...call, args: original }, loc: s.loc };
        created.add(fast); created.add(slow);
        const choice: IrStmt = test ? { kind: "if", cond: test, then: [fast], else_: [slow], loc: s.loc } : fast;
        created.add(choice);
        const out: IrStmt = { kind: "block", body: [...decls, choice], loc: s.loc };
        created.add(out);
        return out;
      },
    });
    return body === fn.body ? fn : { ...fn, body, locals: [...fn.locals, ...added] };
  });
  if (used.size === 0) return mod;
  for (const name of used) functions.push(cloneOf(byName.get(name)!, selectedOf(name)));
  return { ...mod, functions };
}

/* ── Closure clones ───────────────────────────────────────────────────
 * A capturing function F that a known-target call reaches (dynCall.knownTarget: a binding that always holds F's
 * closure; or the one setter an object literal's accessor key defines, which a write of a number takes) gets a
 * clone F%num with the same captures, so the backend calls it with F's own closure environment. Its selected
 * parameters are f64; each read is `dynFrom(<the f64>)`, the value F sees when the argument is a number. The backend's
 * known-target call picks F%num when every selected argument is a number (statically, or a number at run time) and F
 * otherwise; F stays the complete function the closure value runs.
 *
 * A parameter is selected when it is never written and every read of it is a place where a number pays unboxed: a
 * store into a captured binding (its scope struct keeps an f64 beside it, scope-env.ts) or a class field, a checked
 * number conversion, an operand of untyped arithmetic or `===` under such a conversion, the initializer of a local only
 * read in those places, or an argument another closure clone selects (a fixpoint). A read anywhere else would box
 * again where F reused the caller's box. Functions that create closures are not cloned (their creation sites decide
 * the closures' environment layouts). */

/** The functions a known-target call or a literal accessor reaches, by name. */
function closureTargetsOf(mod: IrModule): Set<string> {
  const out = new Set<string>();
  const unwrap = (e: any): any => { while (e?.kind === "dynFrom") e = e.value; return e; };
  for (const f of mod.functions) walk(f.body, (v) => {
    if (v === null || typeof v !== "object") return;
    if (v.kind === "dynCall" && typeof v.knownTarget === "string") out.add(v.knownTarget);
    // Literal setters: with number paths on (this pass runs only then), a write of a number takes them.
    if (v.kind === "call" && v.callee === "%dyn.class.defineProperty" && v.args?.length === 3 && v.args[2]?.kind === "dynObjLit") {
      for (const field of v.args[2].fields ?? []) {
        const which = unwrap(field.key), value = unwrap(field.value);
        if (which?.kind === "strLit" && which.value === "set" && value?.kind === "closure") out.add(value.fnName);
      }
    }
  });
  return out;
}

interface ClosureCandidate { fn: IrFunction; params: Map<string, number>; aliases: Map<string, string> }

/** A capturing function's clone candidates: its untyped, never-written required parameters, and the locals that only
 * copy one of them (`let rx = x`). Null when the function cannot be cloned. */
function closureCandidate(fn: IrFunction): ClosureCandidate | null {
  if (!fn.captures?.length || fn.async || fn.generator || fn.classCaptures?.length || fn.name.endsWith(NUMBER_CLONE_SUFFIX)) return null;
  if ((fn as { tier?: string }).tier !== "dynamic" || fn.paramModes?.some(mode => mode !== "required")) return null;
  let nodes = 0, creates = false;
  const locals = new Map(fn.locals.map(l => [l.id, l]));
  const writes = new Map<string, number>(), decls = new Map<string, IrExpr | null>(), other = new Set<string>();
  walk(fn.body, (v, key, parent) => {
    if (v !== null && typeof v === "object") {
      nodes++;
      if (v.kind === "closure" || v.kind === "classRef" || v.kind === "classDecl") creates = true;
      if (v.kind === "varDecl" && typeof v.localId === "string") { decls.set(v.localId, decls.has(v.localId) ? null : v.init ?? null); }
      if ((v.kind === "assign" || v.kind === "assignExpr" || v.kind === "incDec") && typeof v.localId === "string") writes.set(v.localId, (writes.get(v.localId) ?? 0) + 1);
      return;
    }
    if (typeof v === "string" && key === "localId" && parent && !["varRef", "varDecl", "assign", "assignExpr", "incDec"].includes(parent.kind)) other.add(v);
  });
  if (creates || nodes > MAX_FUNCTION_NODES) return null;
  const plain = (id: string): boolean => { const l = locals.get(id); return !!l && l.type.kind === "dyn" && !l.boxed && !l.tdz && !writes.has(id) && !other.has(id); };
  const params = new Map<string, number>();
  fn.params.forEach((p, i) => { if (p.type.kind === "dyn" && plain(p.localId) && !decls.has(p.localId)) params.set(p.localId, i); });
  if (params.size === 0) return null;
  const aliases = new Map<string, string>();
  for (const [id, init] of decls) if (init?.kind === "varRef" && params.has(init.localId) && plain(id) && !params.has(id)) aliases.set(id, init.localId);
  return { fn, params, aliases };
}

/** The selected parameter ids of each candidate (fixpoint over arguments passed to other candidates). */
function closureSelections(cands: Map<string, ClosureCandidate>): Map<string, Set<string>> {
  const sel = new Map<string, Set<string>>();
  for (const [name, c] of cands) sel.set(name, new Set(c.params.keys()));
  /** Whether the read `stack[stack.length - 1]` (with its ancestors and keys) is a place a number pays unboxed. */
  const friendly = (c: ClosureCandidate, stack: { node: any; key: string | null }[]): boolean | string => {
    let i = stack.length - 1;
    const parentOf = (j: number) => j > 0 ? stack[j - 1]! : null;
    const p = parentOf(i);
    if (!p) return false;
    const node = p.node, key = stack[i]!.key;
    if (node.kind === "assign" && key === "value") return c.fn.captures!.some(x => x.localId === node.localId);
    if (node.kind === "fieldSet" && key === "value") return true;
    if (node.kind === "dynCheck" && node.type?.kind === "f64" && !node.refOnly) return true;
    if (node.kind === "dynScalarEq") return true;
    if (node.kind === "varDecl" && key === "init") return c.aliases.has(node.localId) ? `alias:${node.localId}` : false;
    if (node.kind === "dynCall" && key === "args" && typeof node.knownTarget === "string") {
      const at = node.args.indexOf(stack[i]!.node);
      const t = cands.get(node.knownTarget);
      return !!t && at >= 0 && at < t.fn.params.length && !!sel.get(t.fn.name)?.has(t.fn.params[at]!.localId);
    }
    // Untyped arithmetic whose result a number context takes (its operands then stay unboxed).
    for (let j = i - 1; j >= 0; j--) {
      const a = stack[j]!.node;
      if (a.kind === "libCall" && a.fn === "dyn.arithmetic") continue;
      if (j === i - 1) return false;
      return (a.kind === "dynCheck" && a.type?.kind === "f64" && !a.refOnly) || a.kind === "dynScalarEq";
    }
    return false;
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, c] of cands) {
      const s = sel.get(name)!;
      if (s.size === 0) continue;
      const bad = new Set<string>(), uses = new Set<string>();
      const stack: { node: any; key: string | null }[] = [];
      const go = (v: any, key: string | null): void => {
        if (v === null || typeof v !== "object") return;
        if (Array.isArray(v)) { for (const x of v) go(x, key); return; }
        stack.push({ node: v, key });
        if (v.kind === "varRef") {
          const id = c.aliases.get(v.localId) ?? v.localId;
          if (s.has(id)) {
            uses.add(id);
            const ok = friendly(c, stack);
            if (ok === false) bad.add(id);
          }
        }
        for (const k in v) if (k !== "type" && k !== "loc") go(v[k], k);
        stack.pop();
      };
      go(c.fn.body, null);
      for (const id of s) if (bad.has(id) || !uses.has(id)) { s.delete(id); changed = true; }
    }
  }
  return sel;
}

function closureCloneOf(c: ClosureCandidate, selected: Set<string>): IrFunction {
  const fn = c.fn;
  const ids = new Set<string>(selected);
  for (const [alias, p] of c.aliases) if (selected.has(p)) ids.add(alias);
  const isF64Ref = (e: IrExpr): boolean => e.kind === "varRef" && ids.has(e.localId);
  const body = transformStmtList(fn.body, {
    stmt: (s) => s.kind === "varDecl" && ids.has(s.localId) && s.init?.kind === "varRef" ? { ...s, init: { ...s.init, type: F64 } } as IrStmt : s,
    expr: (e) => {
      // A checked conversion of the number is the number.
      if (e.kind === "dynCheck" && e.type.kind === "f64" && !(e as { refOnly?: true }).refOnly && isF64Ref(e.value)) return { ...e.value, type: F64 } as IrExpr;
      return e.kind === "varRef" && ids.has(e.localId) && e.type.kind === "dyn" ? { kind: "dynFrom", value: { ...e, type: F64 }, type: DYN, loc: e.loc } as IrExpr : e;
    },
  });
  const out: IrFunction = {
    ...fn,
    name: fn.name + NUMBER_CLONE_SUFFIX,
    params: fn.params.map(p => ids.has(p.localId) ? { ...p, type: F64 } : p),
    locals: fn.locals.map(l => ids.has(l.id) ? { ...l, type: F64 } : l),
    body,
  };
  delete (out as { ownsPrototype?: unknown }).ownsPrototype;
  return out;
}

/** Closure clones added (the module unchanged when there are none). The call sites are the backend's. */
function planClosureClones(mod: IrModule): IrModule {
  const targets = closureTargetsOf(mod);
  if (targets.size === 0) return mod;
  const cands = new Map<string, ClosureCandidate>();
  for (const f of mod.functions) if (targets.has(f.name)) { const c = closureCandidate(f); if (c) cands.set(f.name, c); }
  if (cands.size === 0) return mod;
  const sel = closureSelections(cands);
  const added: IrFunction[] = [];
  for (const [name, c] of cands) if (sel.get(name)!.size) added.push(closureCloneOf(c, sel.get(name)!));
  return added.length ? { ...mod, functions: [...mod.functions, ...added] } : mod;
}

/** A closure clone's selected parameter positions: those the clone takes as f64 where the function takes dyn. */
export function closureCloneParams(fn: IrFunction, clone: IrFunction): number[] {
  return fn.params.flatMap((p, i) => p.type.kind === "dyn" && clone.params[i]?.type.kind === "f64" ? [i] : []);
}

/* ── Dispatcher clones ────────────────────────────────────────────────
 * A typed write of a number to an untyped receiver's property (`mesh.position.z = Math.sin(t)`) calls the class
 * property dispatcher (`%dyn.class.property.<key>(receiver, value)`), which forwards the value to a class's member
 * dispatcher (`%dyn.class.member.<id>`, then the class's setter) or to a dyn property write. The value boxes at the
 * call. A dispatcher whose parameter only ever goes on unchanged - an argument of a call statement the callee's own
 * clone takes as an f64 (method clones above, or another dispatcher's), or the value of a property write - gets a clone
 * with that parameter f64. Dispatchers are only cloned for call statements that pass every such argument as an f64
 * the compiler holds (they are many; a run-time test would not pay). The backend picks the clone at such a call after
 * its own dispatcher fast paths (constructor structs, profiled and static constructor arms) decline it, so the call
 * stays the dispatcher's in the IR; inside the clones, calls of other dispatchers' clones are rewritten here. The dyn
 * property write keeps the number until a path needs its box. */

const isDispatcher = (name: string): boolean => name.startsWith("%dyn.class.property.") || name.startsWith("%dyn.class.member.");
/** A dispatcher clone's name: outside the `%dyn.class.` names, which the backend's dispatcher fast paths recognize by
 * prefix and take for the untyped signature. */
export const dispatcherCloneName = (name: string): string => "%num." + name.slice(1) + NUMBER_CLONE_SUFFIX;

/** A dispatcher clone's f64 parameter positions (where the clone takes f64 and the dispatcher dyn). */
export function dispatcherCloneParams(fn: IrFunction, clone: IrFunction): number[] {
  return fn.params.flatMap((p, i) => p.type.kind === "dyn" && clone.params[i]?.type.kind === "f64" ? [i] : []);
}

/** The argument a dispatcher clone takes as an f64 for `a`: the number when the compiler holds it as one, else null. */
export function dispatcherNumberArg(a: IrExpr): IrExpr | null {
  return a.kind === "dynFrom" && a.value.type.kind === "f64" && a.value.kind !== "dynCheck" ? a.value : null;
}

function planDispatcherClones(mod: IrModule): IrModule {
  const entry = (mod as { entry?: string }).entry ?? "";
  const byName = new Map(mod.functions.map(f => [f.name, f]));
  const methodSel = new Map<string, number[]>();
  const methodSelected = (name: string): number[] => {
    let v = methodSel.get(name);
    if (v === undefined) { const f = byName.get(name); v = f && !isDispatcher(name) ? selectedParams(f, entry) : []; methodSel.set(name, v); }
    return v;
  };
  // Candidates: dispatchers of untyped parameters, small, with the parameter mentioned only as a read.
  type Cand = { fn: IrFunction; sel: Set<number> };
  const cands = new Map<string, Cand>();
  for (const f of mod.functions) {
    if (!isDispatcher(f.name) || f.captures?.length || f.async || f.generator || f.paramModes?.some(m => m !== "required")) continue;
    const ps = new Map<string, number>();
    f.params.forEach((p, i) => { const l = f.locals.find(x => x.id === p.localId); if (p.type.kind === "dyn" && l && !l.boxed && !l.tdz) ps.set(p.localId, i); });
    let nodes = 0;
    const bad = new Set<string>();
    walk(f.body, (v, key, parent) => {
      if (v !== null && typeof v === "object") { nodes++; return; }
      if (typeof v === "string" && ps.has(v) && !(key === "localId" && parent?.kind === "varRef")) bad.add(v);
    });
    if (nodes > MAX_FUNCTION_NODES) continue;
    const sel = new Set([...ps].filter(([id]) => !bad.has(id)).map(([, i]) => i));
    if (sel.size) cands.set(f.name, { fn: f, sel });
  }
  if (cands.size === 0) return mod;
  /** Whether callee `name` takes argument `i` as an f64 in its clone. */
  const takes = (name: string, i: number): boolean => cands.has(name) ? cands.get(name)!.sel.has(i) : methodSelected(name).includes(i);
  // Fixpoint: a parameter stays selected while every read of it is forwarded.
  for (let changed = true; changed;) {
    changed = false;
    for (const c of cands.values()) {
      const ids = new Map([...c.sel].map(i => [c.fn.params[i]!.localId, i]));
      const keep = new Set<number>(), drop = new Set<number>();
      walk(c.fn.body, (v, key, parent) => {
        if (v === null || typeof v !== "object" || v.kind !== "varRef" || !ids.has(v.localId)) return;
        const i = ids.get(v.localId)!;
        if (parent?.kind === "libCall" && parent.fn === "dyn.keySet" && parent.args?.[2] === v) { keep.add(i); return; }
        if (parent?.kind === "call" && key === "args") {
          const at = parent.args.indexOf(v);
          if (at >= 0 && takes(parent.callee, at)) { keep.add(i); return; }
        }
        drop.add(i);
      });
      for (const i of c.sel) if (drop.has(i) || !keep.has(i)) { c.sel.delete(i); changed = true; }
    }
  }
  for (const [name, c] of cands) if (c.sel.size === 0) cands.delete(name);
  if (cands.size === 0) return mod;
  const staticNumber = dispatcherNumberArg;
  /** A call statement's clone form, when every argument the callee's clone selects is an f64 the compiler holds. */
  const rewrite = (call: IrExpr & { kind: "call" }): IrExpr | null => {
    const c = cands.get(call.callee);
    if (!c || call.args.length !== c.fn.params.length) return null;
    const nums = call.args.map((a, i) => c.sel.has(i) ? staticNumber(a) : a);
    if (nums.some(a => a === null)) return null;
    return { ...call, callee: dispatcherCloneName(call.callee), args: nums as IrExpr[] };
  };
  const used = new Set<string>();
  const rewriteBody = (body: IrStmt[]): IrStmt[] => transformStmtList(body, {
    expr: (e) => e,
    stmt: (st) => {
      if (st.kind !== "exprStmt" || st.expr.kind !== "call") return st;
      const r = rewrite(st.expr);
      if (!r) return st;
      used.add(st.expr.callee);
      return { ...st, expr: r };
    },
  });
  // Demand only: the program's own call statements stay as they are (the backend chooses).
  for (const f of mod.functions) rewriteBody(f.body);
  const functions = [...mod.functions];
  // Clones, and the dispatchers their bodies reach (their forwarded arguments are f64s the compiler holds).
  const built = new Set<string>();
  for (let more = true; more;) {
    more = false;
    for (const name of [...used]) {
      if (built.has(name)) continue;
      built.add(name); more = true;
      const c = cands.get(name)!;
      const clone = cloneOf(c.fn, [...c.sel].sort((a, b) => a - b));
      functions.push({ ...clone, name: dispatcherCloneName(name), body: rewriteBody(clone.body) });
    }
  }
  return used.size ? { ...mod, functions } : mod;
}
