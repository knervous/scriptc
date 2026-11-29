/* Value sources: a demand-driven question about one expression, "which allocation sites can this value come from?",
 * answered by walking backward from it through the program, without solving the whole program (ir/points-to.ts does
 * that, and on a module as large as three.js compiled in it does not finish in 12 GB).
 *
 * Sources: an object literal (`lit:<n>`, its node in `literal`), an array literal (`arr:<n>`), a function value
 * (`fn:<name>`), a constructed object (`new:<class>`), a primitive kind (`num`, `str`, `bool`, `null`, `undef`), or
 * `U`: a value the walk does not follow (a page value, an unmodeled operation, a budget cut). A set holding `U` proves
 * nothing; the answer is a prediction for guarded code, which keeps its generic path.
 *
 * Followed backward:
 *   - a local or captured binding: its definitions in every function that names it (captures share the local's id);
 *   - a parameter: the arguments at the function's call sites (direct calls, calls through a value whose sources
 *     include the function), and the element (and index) an array method passes its callback (sort, forEach, map, …);
 *   - a call's value: the callee's return values; a number-keyed element read: the values written into the arrays its
 *     receiver comes from (`index.set`, `push`, `unshift`, literal elements), and so does a computed-key read of an
 *     array; a constant-key property read: the values
 *     that literal sites among its receiver's sources give the key, and every write of that key (name-based);
 *   - pass-through forms (conversions, `||`, `&&`, `?:`, sequences);
 *   - a weak map (`weakMap.new`, `map:<n>`): `get` gives the values `set` stored in it;
 *   - a constructed object: `new C` calls C's constructor (or its nearest base's) with `new:C` as `this`; its fields
 *     are the typed field writes and keyed writes through receivers that can be it (a getter, a prototype method of
 *     the key, or a computed-key or `Object.assign` write into the object gives `U`);
 *   - a method dispatcher (`%dyn.class.protoCall.*`, `%dyn.class.call.*`) at each call site, as the method call it
 *     makes on that site's receiver (its own body merges every site's receiver), and a method call on an object whose
 *     field holds a function, as a call of that function.
 * Cycles (an element read of an array that the same value is written into) are iterated to a fixpoint; a budget cut
 * leaves `U` in every value it left unfinished. */
import type { IrExpr, IrFunction, IrModule, IrStmt } from "./ir.js";

export type Source = string;
export interface ValueSources {
  /** The sources of `e`, an expression of function `fn`. */
  of(fn: string, e: IrExpr): ReadonlySet<Source>;
  /** The object literal a `lit:<n>` source names. */
  literal(source: Source): (IrExpr & { kind: "dynObjLit" }) | undefined;
  /** Work done so far (nodes evaluated) and whether the budget cut anything. */
  stats(): { evaluations: number; cut: boolean };
}

const CALLBACKS: Record<string, { elem?: number; index?: number; acc?: number }> = {
  sort: { elem: 0 }, forEach: { elem: 0, index: 1 }, map: { elem: 0, index: 1 }, filter: { elem: 0, index: 1 },
  some: { elem: 0, index: 1 }, every: { elem: 0, index: 1 }, find: { elem: 0, index: 1 }, findIndex: { elem: 0, index: 1 },
  findLast: { elem: 0, index: 1 }, findLastIndex: { elem: 0, index: 1 }, flatMap: { elem: 0, index: 1 }, reduce: { elem: 1, index: 2 },
  reduceRight: { elem: 1, index: 2 },
};
const PASS = new Set(["dynFrom", "jsMarshal", "dynFromJsval", "upcast", "downcast", "dynCheck", "unionNarrow", "nonNull"]);

export function valueSources(mod: IrModule, budget = 2_000_000): ValueSources {
  const fns = new Map(mod.functions.map((f) => [f.name, f] as const));
  // Bindings: a captured local is its defining function's (captures keep the local's id).
  const owner = new Map<string, string>(); // `${fn}|${id}` -> owning function
  const literals = new Map<IrExpr, string>(), byId = new Map<string, IrExpr & { kind: "dynObjLit" }>(), literalFn = new Map<string, string>();
  const defs = new Map<string, { fn: string; value: IrExpr }[]>(); // binding -> definitions
  const params = new Map<string, { fn: string; index: number }>(); // binding -> parameter
  const directCalls = new Map<string, { fn: string; args: IrExpr[] }[]>();
  const valueCalls: { fn: string; callee: IrExpr; args: IrExpr[] }[] = [];
  const callbacks: { fn: string; recv: IrExpr; method: string; arg: IrExpr }[] = [];
  const methodCalls: { fn: string; recv: IrExpr; method: string; args: IrExpr[] }[] = [];
  /** Method dispatchers: the method each invokes on its first parameter, and the parameter each argument is. */
  const methodOf = new Map<string, { method: string; args: number[] }>();
  const returns = new Map<string, IrExpr[]>();
  /** Values written into arrays (`into: "arr"`) and weak maps (`into: "map"`), by receiver. */
  const elementWrites: { fn: string; recv: IrExpr; value: IrExpr; into: "arr" | "map" }[] = [];
  /** Writes of keys the walk does not know (a computed key, Object.assign), by receiver. */
  const anyKeyWrites: { fn: string; recv: IrExpr }[] = [];
  const classes = new Map((mod.classes ?? []).map((c) => [c.name, c as { name: string; base?: string }] as const));
  /** A class and its bases, nearest first. */
  const lineage = (name: string): string[] => { const out: string[] = []; for (let c: string | undefined = name; c && !out.includes(c); c = classes.get(c)?.base) out.push(c); return out; };
  const weakMaps = new Map<IrExpr, string>();
  const arrayElems = new Map<IrExpr, { fn: string; elems: IrExpr[] }>();
  const keyWrites = new Map<string, { fn: string; value: IrExpr; recv?: IrExpr }[]>();
  const keyOfDispatcher = new Map<string, { key: string; write: boolean } | null>();
  let literalCount = 0;

  const dispatcherKey = (callee: string): { key: string; write: boolean } | null => {
    if (keyOfDispatcher.has(callee)) return keyOfDispatcher.get(callee)!;
    let out: { key: string; write: boolean } | null = null;
    const f = callee.startsWith("%dyn.class.property.") ? fns.get(callee) : undefined;
    if (f) {
      const keys = new Set<string>();
      const write = f.params.length === 2;
      const scan = (x: unknown): void => {
        if (!x || typeof x !== "object") return;
        if (Array.isArray(x)) { x.forEach(scan); return; }
        const n = x as Record<string, any>;
        if (!write && n["kind"] === "dynKeyGet" && n["key"]?.kind === "strLit") keys.add(n["key"].value);
        if (!write && n["kind"] === "fieldGet" && typeof n["field"] === "string") keys.add(n["field"]);
        if (write && n["kind"] === "fieldSet" && typeof n["field"] === "string") keys.add(n["field"]);
        if (write && n["kind"] === "libCall" && n["fn"] === "dyn.keySet" && n["args"]?.[1]?.kind === "strLit") keys.add(n["args"][1].value);
        for (const k of Object.keys(n)) if (k !== "loc") scan(n[k]);
      };
      scan(f.body);
      if (keys.size === 1) out = { key: [...keys][0]!, write };
    }
    keyOfDispatcher.set(callee, out);
    return out;
  };
  const bindingOf = (fn: string, id: string): string => `${owner.get(`${fn}|${id}`) ?? fn}|${id}`;

  // First: which function owns each captured binding (a closure node's captures, resolved through enclosing captures).
  const closureSites: { fn: string; name: string; captures: string[] }[] = [];
  const walk = (x: unknown, visit: (n: Record<string, any>) => void): void => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) { for (const y of x) walk(y, visit); return; }
    const n = x as Record<string, any>;
    visit(n);
    for (const k in n) if (k !== "loc" && k !== "type") { const v = n[k]; if (v && typeof v === "object") walk(v, visit); }
  };
  for (const f of mod.functions) walk(f.body, (n) => { if (n["kind"] === "closure" && Array.isArray(n["captures"])) closureSites.push({ fn: f.name, name: n["fnName"], captures: n["captures"] }); });
  for (let round = 0; round < 6; round++) {
    let changed = false;
    for (const c of closureSites) for (const id of c.captures) {
      const o = owner.get(`${c.fn}|${id}`) ?? c.fn, key = `${c.name}|${id}`;
      if (owner.get(key) !== o) { owner.set(key, o); changed = true; }
    }
    if (!changed) break;
  }
  for (const f of mod.functions) {
    if (!f.name.startsWith("%dyn.class.protoCall.") && !f.name.startsWith("%dyn.class.call.")) continue;
    const ids = f.params.map((p) => p.localId);
    walk(f.body, (n) => {
      if (n["kind"] !== "dynInvoke" || n["recv"]?.kind !== "varRef" || n["recv"].localId !== ids[0] || methodOf.has(f.name)) return;
      const args = (n["args"] as IrExpr[]).map((a) => a.kind === "varRef" ? ids.indexOf(a.localId) : -1);
      if (args.every((i) => i > 0)) methodOf.set(f.name, { method: n["method"], args });
    });
  }
  const methodCall = (fn: string, recv: IrExpr, method: string, args: IrExpr[]) => {
    methodCalls.push({ fn, recv, method, args });
    if (method === "push" || method === "unshift") for (const a of args) elementWrites.push({ fn, recv, value: a, into: "arr" });
    else if (method === "set" && args[1]) elementWrites.push({ fn, recv, value: args[1], into: "map" });
    else if (CALLBACKS[method] && args[0]) callbacks.push({ fn, recv, method, arg: args[0] });
  };
  // Then the index: definitions, parameters, calls, returns, element and key writes, literals.
  for (const f of mod.functions) {
    const dispatcher = f.name.startsWith("%dyn."), first = f.params[0]?.localId;
    f.params.forEach((p, index) => params.set(bindingOf(f.name, p.localId), { fn: f.name, index }));
    const addDef = (id: string, value: IrExpr) => { const b = bindingOf(f.name, id); const l = defs.get(b); if (l) l.push({ fn: f.name, value }); else defs.set(b, [{ fn: f.name, value }]); };
    walk(f.body, (n) => {
      const e = n as unknown as IrExpr;
      if (n["kind"] === "varDecl" && n["init"]) addDef(n["localId"], n["init"]);
      else if (n["kind"] === "assign") addDef(n["localId"], n["value"]);
      else if (n["kind"] === "return" && n["value"]) { const l = returns.get(f.name); if (l) l.push(n["value"]); else returns.set(f.name, [n["value"]]); }
      else if (e.kind === "dynObjLit") {
        if (!literals.has(e)) { const id = `lit:${literalCount++}`; literals.set(e, id); byId.set(id, e); literalFn.set(id, f.name); }
        for (const fld of e.fields ?? []) if (fld.key.kind === "strLit") { const l = keyWrites.get(fld.key.value); const w = { fn: f.name, value: fld.value }; if (l) l.push(w); else keyWrites.set(fld.key.value, [w]); }
      } else if (e.kind === "dynArrLit") arrayElems.set(e, { fn: f.name, elems: (e as IrExpr & { elems: IrExpr[] }).elems ?? [] });
      else if (e.kind === "call") {
        const lifted = methodOf.get(e.callee);
        if (lifted) methodCall(f.name, e.args[0]!, lifted.method, lifted.args.map((i) => e.args[i]!).filter(Boolean));
        else if (e.callee === "%dyn.class.index.set" && e.args.length === 3) elementWrites.push({ fn: f.name, recv: e.args[0]!, value: e.args[2]!, into: "arr" });
        else if (e.callee.startsWith("%dyn.class.computed.") && e.args.length === 3) anyKeyWrites.push({ fn: f.name, recv: e.args[0]! });
        else if (e.callee.startsWith("%dyn.class.property.") && e.args.length === 2) {
          const k = dispatcherKey(e.callee);
          if (k?.write) { const l = keyWrites.get(k.key); const w = { fn: f.name, value: e.args[1]!, recv: e.args[0]! }; if (l) l.push(w); else keyWrites.set(k.key, [w]); }
        } else if (fns.has(e.callee)) { const l = directCalls.get(e.callee); const c = { fn: f.name, args: e.args }; if (l) l.push(c); else directCalls.set(e.callee, [c]); }
      } else if (e.kind === "callValue" || e.kind === "dynCall") valueCalls.push({ fn: f.name, callee: (e as IrExpr & { callee: IrExpr }).callee, args: e.args });
      // (A dispatcher's own method call on its first parameter is each of its call sites'.)
      else if (e.kind === "dynInvoke") { if (!(dispatcher && e.recv.kind === "varRef" && e.recv.localId === first)) methodCall(f.name, e.recv, e.method, e.args); }
      else if (e.kind === "new") {
        // `new C(...)`: C's constructor (or the nearest base's) runs with the new object as `this`.
        const ctor = lineage(e.className).map((c) => `%${c}.constructor`).find((n) => fns.has(n));
        if (ctor) {
          const c = { fn: f.name, args: [{ kind: "%source", source: `new:${e.className}` } as unknown as IrExpr, ...e.args] }, l = directCalls.get(ctor);
          if (l) l.push(c); else directCalls.set(ctor, [c]);
        }
      } else if (e.kind === "libCall" && (e.fn === "dyn.assign" || e.fn === "dyn.defineProps") && e.args[0]) anyKeyWrites.push({ fn: f.name, recv: e.args[0] });
      // (A dispatcher's own keyed and field writes are each of its call sites', keyed by the dispatcher.)
      else if (dispatcher) return;
      else if (n["kind"] === "fieldSet") {
        const k: string = n["field"], l = keyWrites.get(k), w = { fn: f.name, value: n["value"] as IrExpr, recv: n["obj"] as IrExpr };
        if (l) l.push(w); else keyWrites.set(k, [w]);
      } else if (e.kind === "libCall" && e.fn === "dyn.keySet" && e.args[1]?.kind === "strLit") {
        const k = (e.args[1] as IrExpr & { value: string }).value, l = keyWrites.get(k), w = { fn: f.name, value: e.args[2]!, recv: e.args[0]! };
        if (l) l.push(w); else keyWrites.set(k, [w]);
      }
    });
  }

  // The walk: a worklist over memoized sets that only grow. Evaluating a value reads the current sets of the values it
  // depends on (scheduling any not yet evaluated) and records itself as their dependent; a set that grows schedules its
  // dependents again. No recursion, so a long chain of definitions costs no stack.
  const memo = new Map<unknown, Set<Source>>(), computeOf = new Map<unknown, () => Iterable<Source>>();
  const dependents = new Map<unknown, Set<unknown>>();
  const queue: unknown[] = [], queued = new Set<unknown>();
  let current: unknown = undefined, evaluations = 0, cut = false;
  const uncalled = new Set<string>(); // parameter bindings with no direct caller, checked for other callers at the fixpoint
  const schedule = (key: unknown) => { if (!queued.has(key)) { queued.add(key); queue.push(key); } };
  const join = (key: unknown, compute: () => Iterable<Source>): Set<Source> => {
    let cur = memo.get(key);
    if (!cur) { cur = new Set(); memo.set(key, cur); computeOf.set(key, compute); if (cut) cur.add("U"); else schedule(key); }
    if (current !== undefined) { let d = dependents.get(key); if (!d) dependents.set(key, (d = new Set())); d.add(current); }
    return cur;
  };
  // Watchers see a set's additions as they happen: the indexes below file each call, element write and key write
  // under the functions and objects its callee or receiver comes to hold, and schedule what reads that entry.
  const watchers = new Map<unknown, ((s: Source) => void)[]>();
  const watch = (key: unknown, set: Set<Source>, on: (s: Source) => void) => {
    const l = watchers.get(key);
    if (l) l.push(on); else watchers.set(key, [on]);
    for (const s of [...set]) on(s);
  };
  const outside = (f: () => void) => { const outer = current; current = undefined; try { f(); } finally { current = outer; } };
  const run = () => {
    while (queue.length && !cut) {
      const key = queue.pop()!;
      queued.delete(key);
      if (++evaluations > budget) { cut = true; schedule(key); break; }
      const cur = memo.get(key)!, outer = current, on = watchers.get(key);
      let grew = false;
      current = key;
      try { for (const s of computeOf.get(key)!()) if (!cur.has(s)) { cur.add(s); grew = true; if (on) for (const w of on) w(s); } } finally { current = outer; }
      if (grew) for (const d of dependents.get(key) ?? []) schedule(d);
    }
    if (!cut) return;
    // A budget cut: whatever was left unfinished, and everything that read it, may hold anything.
    const stack = [...queue], seen = new Set<unknown>();
    queue.length = 0; queued.clear();
    while (stack.length) {
      const k = stack.pop()!;
      if (seen.has(k)) continue;
      seen.add(k); memo.get(k)!.add("U");
      for (const d of dependents.get(k) ?? []) stack.push(d);
    }
  };
  const fileUnder = <T>(index: Map<string, T[]>, k: string, entry: T, reader: string) => {
    const l = index.get(k);
    if (l) l.push(entry); else index.set(k, [entry]);
    if (memo.has(reader)) schedule(reader);
  };
  // Element writes by the array they can write into (watched once anything reads an array's elements).
  const writesInto = new Map<string, (typeof elementWrites)[number][]>();
  let writesWatched = false;
  const watchWrites = () => {
    if (writesWatched) return;
    writesWatched = true;
    outside(() => { for (const w of elementWrites) watch(w.recv, expr(w.fn, w.recv), (s) => { if (s.startsWith(`${w.into}:`)) fileUnder(writesInto, s, w, `elems|${s}`); }); });
  };
  const arrayIds = new Map<IrExpr, string>(), arrayLits = new Map<string, { fn: string; elems: IrExpr[] }>();
  const literalId = (node: IrExpr): string => {
    let id = arrayIds.get(node);
    if (!id) { id = `arr:${arrayIds.size}`; arrayIds.set(node, id); const a = arrayElems.get(node); if (a) arrayLits.set(id, a); }
    return id;
  };
  const elements = (array: Source): Set<Source> => join(`elems|${array}`, function* () {
    const lit = arrayLits.get(array);
    if (lit) for (const x of lit.elems) yield* expr(lit.fn, x);
    watchWrites();
    for (const w of writesInto.get(array) ?? []) yield* expr(w.fn, w.value);
  });
  // Calls by the function they can call: through a value, a method field, or an array method's callback.
  type CallEntry = { kind: "value"; c: (typeof valueCalls)[number] } | { kind: "method"; c: (typeof methodCalls)[number] } | { kind: "callback"; c: (typeof callbacks)[number] };
  const callsOf = new Map<string, CallEntry[]>(), paramKeys = new Map<string, Set<string>>();
  let callsWatched = false;
  const watchCalls = () => {
    if (callsWatched) return;
    callsWatched = true;
    const file = (s: Source, entry: CallEntry) => {
      if (!s.startsWith("fn:")) return;
      const f = s.slice(3), l = callsOf.get(f);
      if (l) l.push(entry); else callsOf.set(f, [entry]);
      for (const k of paramKeys.get(f) ?? []) schedule(k);
    };
    outside(() => {
      for (const c of valueCalls) watch(c.callee, expr(c.fn, c.callee), (s) => file(s, { kind: "value", c }));
      for (const c of callbacks) watch(c.arg, expr(c.fn, c.arg), (s) => file(s, { kind: "callback", c }));
      for (const c of methodCalls) watch(c, targets(c), (s) => file(s, { kind: "method", c }));
    });
  };
  const binding = (b: string): Set<Source> => join(`bind|${b}`, function* () {
    for (const d of defs.get(b) ?? []) yield* expr(d.fn, d.value);
    const p = params.get(b);
    if (!p) return;
    watchCalls();
    let keys = paramKeys.get(p.fn);
    if (!keys) paramKeys.set(p.fn, (keys = new Set()));
    keys.add(`bind|${b}`);
    for (const c of directCalls.get(p.fn) ?? []) { const a = c.args[p.index]; yield* a ? expr(c.fn, a) : ["undef"]; }
    for (const entry of callsOf.get(p.fn) ?? []) {
      if (entry.kind !== "callback") { const a = entry.c.args[p.index]; yield* a ? expr(entry.c.fn, a) : ["undef"]; continue; }
      const c = entry.c, spec = CALLBACKS[c.method]!;
      if (p.index === spec.elem || (c.method === "sort" && p.index === 1)) for (const a of expr(c.fn, c.recv)) yield* a.startsWith("arr:") ? elements(a) : ["U"];
      else if (p.index === spec.index) yield "num";
      else yield "U";
    }
    if (!directCalls.get(p.fn)?.length) uncalled.add(b);
  });
  // Key writes by the object they can write into (watched per key once anything reads it).
  const keyWritesInto = new Map<string, { fn: string; value: IrExpr; recv?: IrExpr }[]>(), watchedKeys = new Set<string>();
  const watchKey = (key: string) => {
    if (watchedKeys.has(key)) return;
    watchedKeys.add(key);
    outside(() => {
      for (const w of keyWrites.get(key) ?? []) if (w.recv) watch(w.recv, expr(w.fn, w.recv), (s) => fileUnder(keyWritesInto, `${key}|${s}`, w, `fld|${key}|${s}`));
    });
  };
  // Objects some write of an unknown key can reach (watched once anything reads a field).
  const anyKeyTargets = new Set<string>(), fieldsOf = new Map<string, Set<string>>();
  let anyKeysWatched = false;
  const watchAnyKeys = () => {
    if (anyKeysWatched) return;
    anyKeysWatched = true;
    outside(() => {
      for (const w of anyKeyWrites) watch(w.recv, expr(w.fn, w.recv), (s) => {
        if (anyKeyTargets.has(s)) return;
        anyKeyTargets.add(s);
        for (const k of fieldsOf.get(s) ?? []) schedule(k);
      });
    });
  };
  /** Field `key` of one object: a literal's own field, and every write of the key through a receiver that can be it. */
  const fieldOf = (key: string, obj: Source): Set<Source> => join(`fld|${key}|${obj}`, function* () {
    let l = fieldsOf.get(obj);
    if (!l) fieldsOf.set(obj, (l = new Set()));
    l.add(`fld|${key}|${obj}`);
    watchAnyKeys();
    if (anyKeyTargets.has(obj)) yield "U";
    const lit = byId.get(obj);
    if (lit) for (const f of lit.fields ?? []) if (f.key.kind === "strLit" && f.key.value === key) yield* expr(literalFn.get(obj)!, f.value);
    // A class instance's getter or prototype method of the key.
    if (obj.startsWith("new:") && lineage(obj.slice(4)).some((c) => fns.has(`%${c}.get:${key}`) || fns.has(`%${c}.${key}`))) yield "U";
    watchKey(key);
    for (const w of keyWritesInto.get(`${key}|${obj}`) ?? []) yield* expr(w.fn, w.value);
  });
  const field = function* (key: string, recv: ReadonlySet<Source>): Generator<Source> {
    for (const r of recv) {
      if (r === "U") yield "U";
      else if (r.startsWith("lit:") || r.startsWith("arr:") || r.startsWith("fn:") || r.startsWith("new:") || r.startsWith("map:")) yield* fieldOf(key, r);
    }
  };
  /** The values a method call's receiver holds in the method's field (the functions it calls). */
  const targets = (c: (typeof methodCalls)[number]): Set<Source> => join(c, function* () { yield* field(c.method, expr(c.fn, c.recv)); });
  /** A method call's value: the returns of the functions the receiver's field holds; an array's popped element. */
  const invoke = function* (fn: string, recv: IrExpr, method: string): Generator<Source> {
    const r = expr(fn, recv);
    for (const c of field(method, r)) {
      if (c.startsWith("fn:")) { const name = c.slice(3); for (const v of returns.get(name) ?? []) yield* expr(name, v); }
      else if (c !== "undef") yield "U";
    }
    for (const a of r) {
      if (a.startsWith("map:")) { if (method === "get") { yield* elements(a); yield "undef"; } else yield "U"; continue; }
      if (!a.startsWith("arr:")) { if (!a.startsWith("lit:")) yield "U"; continue; }
      if (method === "pop" || method === "shift" || method === "at") { yield* elements(a); yield "undef"; }
      else yield "U";
    }
  };
  const expr = (fn: string, e: IrExpr): Set<Source> => join(e, function* () {
    const x = e as IrExpr & Record<string, any>;
    if ((x.kind as string) === "%source") { yield x["source"] as Source; return; }
    switch (x.kind) {
      case "varRef": yield* binding(bindingOf(fn, x.localId)); return;
      case "dynObjLit": yield literals.get(x)!; return;
      case "dynArrLit": yield literalId(x); return;
      case "closure": yield `fn:${x.fnName}`; return;
      case "new": yield `new:${x.className}`; return;
      case "fieldGet": yield* field(x.field, expr(fn, x.obj)); return;
      case "numLit": yield "num"; return;
      case "strLit": yield "str"; return;
      case "boolLit": yield "bool"; return;
      case "unitLit": yield x.unit === "undefined" ? "undef" : "null"; return;
      case "logical": yield* expr(fn, x.left); yield* expr(fn, x.right); return;
      case "ternary": yield* expr(fn, x.then); yield* expr(fn, x.else_); return;
      case "seqExpr": yield* expr(fn, x.result); return;
      case "call": {
        // A number-keyed element read, or a computed-key read (an array's element when its receiver is an array).
        if ((x.callee === "%dyn.class.index.get" || x.callee === "%dyn.class.index.getOptional" || x.callee.startsWith("%dyn.class.computed.")) && x.args.length === 2) {
          for (const a of expr(fn, x.args[0]!)) yield* a.startsWith("arr:") ? elements(a) : ["U"];
          yield "undef";
          return;
        }
        const k = x.callee.startsWith("%dyn.class.property.") && x.args.length === 1 ? dispatcherKey(x.callee) : null;
        if (k && !k.write) { yield* field(k.key, expr(fn, x.args[0]!)); return; }
        const lifted = methodOf.get(x.callee);
        if (lifted) { yield* invoke(fn, x.args[0]!, lifted.method); return; }
        if (fns.has(x.callee) && !x.callee.startsWith("%dyn.")) { for (const r of returns.get(x.callee) ?? []) yield* expr(x.callee, r); return; }
        yield "U"; return;
      }
      case "dynInvoke": yield* invoke(fn, x.recv, x.method); return;
      case "dynCall":
      case "callValue": {
        for (const c of expr(fn, x.callee)) {
          if (c.startsWith("fn:")) { const name = c.slice(3); for (const r of returns.get(name) ?? []) yield* expr(name, r); }
          else yield "U";
        }
        return;
      }
      default:
        if (x.kind === "libCall" && x.fn === "weakMap.new") { let id = weakMaps.get(x); if (!id) weakMaps.set(x, (id = `map:${weakMaps.size}`)); yield id; return; }
        if (PASS.has(x.kind) && x.value) { yield* expr(fn, x.value); return; }
        if (x.type?.kind === "f64") { yield "num"; return; }
        if (x.type?.kind === "string") { yield "str"; return; }
        if (x.type?.kind === "bool") { yield "bool"; return; }
        yield "U";
    }
  });
  return {
    of(fn, e) {
      const out = expr(fn, e);
      // A parameter the fixpoint found no caller for may be reached from anywhere (the page, the host): it holds `U`, and
      // so does everything that read it. (Adding `U` gives no function a caller, so one pass per newly reached parameter.)
      for (run(); uncalled.size; run()) {
        const fresh = [...uncalled];
        uncalled.clear();
        for (const b of fresh) {
          const p = params.get(b)!;
          if (callsOf.get(p.fn)?.length) continue;
          const set = memo.get(`bind|${b}`)!;
          if (set.has("U")) continue;
          set.add("U");
          for (const d of dependents.get(`bind|${b}`) ?? []) schedule(d);
        }
      }
      return out;
    },
    literal: (s) => byId.get(s),
    stats: () => ({ evaluations, cut }),
  };
}
export type { IrStmt, IrFunction };
