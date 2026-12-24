/** Closures that nothing keeps are not made (WasmGC).
 *
 * A closure costs two objects each time the expression that creates it runs: the function value and the struct holding
 * the bindings it captures. Often nothing can tell whether they exist:
 *
 * 1. A local function the program only calls (`const length = (n, size) => …; … length(4, 1)`). Its body becomes a plain
 *    function that takes the captured bindings as leading parameters, and each call passes their values.
 * 2. A closure passed straight to a function that only calls it (`items.find((x) => x.id === id)`,
 *    `this.run((c) => c.draw(n))`). The call goes to a copy of that function made for this closure, which takes the
 *    captured values in the closure's place and calls the closure's body directly. Where the function also hands the
 *    closure on at one place outside a loop (`recording.push(command)`), the copy makes the closure there.
 * 3. Closures that are needed, over bindings nothing changes any more. They capture copies declared once, before the
 *    first statement that makes one of them, so a call that leaves earlier, or takes another branch, makes no
 *    environment.
 *
 * Every other use of a function value keeps it as it was: its identity, its untyped calls and its lifetime are the
 * program's to see.
 *
 * Soundness. A captured value is read where the call is made, not where the body reads the binding. The two agree when
 * the binding is initialized by then and nothing writes it before the call returns. The creating function itself waits
 * in the call, so only closures over the binding could: none of them writes it (CaptureFlow.closuresLeave), or, for a
 * binding the creating function captured itself, nothing ever does (stableCapture). A binding with a temporal dead zone
 * qualifies when no code can read it early (orderedTdz). For 2 with a remaining use, for 3, and for a capture the body
 * itself makes a closure over, a closure may outlive the call, so nothing may write the binding after its initialization
 * (stableOrigin). A body that reads the ambient
 * `this`, an async function or a generator, and a binding whose type the emitter treats specially stay as they are.
 *
 * Copies are bounded by size (MAX_COPIED_NODES), and an original nothing refers to any more is dropped by the emitter,
 * which starts from what the program reaches. SCRIPTC_WASMGC_NO_DIRECT_CLOSURES=1 turns the pass off;
 * SCRIPTC_WASMGC_CLOSURE_STATS=1 prints what it did. */
import { CaptureFlow, type CaptureFactsCache } from "./capture-values-wasmgc.js";
import { typeEquals, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrParam, type IrStmt } from "./ir.js";
import { reparseStmt } from "./serialize.js";
import { everyExpr, everyExprChild, everyStmtChild, everyStmtList, mapExprChildren, mapStmtChildren, withStructureSharing } from "./traverse.js";

/** Largest function (IR nodes) copied while its original stays in use. */
const MAX_COPIED_NODES = 160;
/** Passes over the module: a copy often passes the closure's values on to another function that can take them. */
const MAX_ROUNDS = 4;

type Closure = IrExpr & { kind: "closure" };
type Call = IrExpr & { kind: "call" };

/** How a function uses one of its parameters that holds a function. */
interface ParamUse {
  /** Calls of it. */
  calls: number;
  /** The one other read, when it can make the closure itself: the statement of a list to put the copies before. */
  keeps: { statement: IrStmt } | null;
}

export function callClosuresDirectly(mod: IrModule, cache: CaptureFactsCache): IrModule {
  let functions = mod.functions;
  const stats = { locals: 0, passed: 0, passedKept: 0, moved: 0, lifted: 0, copies: 0, copiedNodes: 0 };
  const taken = new Set(functions.map((f) => f.name));
  if (taken.size !== functions.length) return mod;
  // Facts verified for a function's locals by name (IrContracts) would not follow a body to its copy.
  const contracted = new Set([...(mod.contracts?.int32Locals ?? []), ...(mod.contracts?.int32Params ?? [])].map((key) => key.split("\0")[0]!));
  const work: Shared = { mod, contracted, taken, stats, lifted: new Map(), copies: new Map(), sizes: new WeakMap(), reads: new WeakMap() };
  withStructureSharing(() => {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const next = new Round(functions, cache, work).run();
      if (next === functions) break;
      functions = next;
    }
  });
  if (typeof process !== "undefined" && process.env["SCRIPTC_WASMGC_CLOSURE_STATS"] === "1") console.error("closures: " + JSON.stringify(stats));
  return functions === mod.functions ? mod : { ...mod, functions };
}

interface Shared {
  mod: IrModule;
  contracted: Set<string>;
  taken: Set<string>;
  stats: { locals: number; passed: number; passedKept: number; moved: number; lifted: number; copies: number; copiedNodes: number };
  /** By closure function: its plain form, or null when it has none. */
  lifted: Map<string, IrFunction | null>;
  /** By function, parameter and closure function: the copy that takes the closure's values. */
  copies: Map<string, IrFunction | null>;
  sizes: WeakMap<IrFunction, number>;
  reads: WeakMap<IrFunction, boolean>;
}

class Round {
  private readonly flow: CaptureFlow;
  private readonly byName: Map<string, IrFunction>;
  private readonly added: IrFunction[] = [];
  /** Direct calls and other mentions of each function, over the module as the round found it. */
  private mentions: Map<string, number> | null = null;

  constructor(private readonly functions: readonly IrFunction[], cache: CaptureFactsCache, private readonly shared: Shared) {
    this.flow = new CaptureFlow(functions, cache);
    this.byName = new Map(functions.map((f) => [f.name, f]));
  }

  run(): IrFunction[] {
    let changed = false;
    const out = this.functions.map((fn) => {
      const next = this.rewrite(fn);
      if (next !== fn) changed = true;
      return next;
    });
    if (!changed) return this.functions as IrFunction[];
    return this.added.length ? [...out, ...this.added] : out;
  }

  private size(fn: IrFunction): number {
    let n = this.shared.sizes.get(fn);
    if (n === undefined) {
      n = 0;
      everyStmtList(fn.body, { stmt: () => { n!++; return true; }, expr: () => { n!++; return true; } });
      this.shared.sizes.set(fn, n);
    }
    return n;
  }

  /** Whether a body reads the ambient `this` a call of a function value sets. */
  private readsThis(fn: IrFunction): boolean {
    let known = this.shared.reads.get(fn);
    if (known === undefined) {
      known = !everyStmtList(fn.body, { stmt: () => true, expr: (e) => !(e.kind === "libCall" && (e.fn === "dyn.this" || e.fn === "dyn.generatorThis")) });
      this.shared.reads.set(fn, known);
    }
    return known;
  }

  /** The mentions of a function by name: calls, closures over it, and the fields that name one. */
  private mentionsOf(name: string): number {
    if (this.mentions === null) {
      const all = this.mentions = new Map<string, number>();
      const add = (n: unknown): void => { if (typeof n === "string") all.set(n, (all.get(n) ?? 0) + 1); };
      for (const fn of this.functions) {
        add(fn.jsEntry);
        everyStmtList(fn.body, { stmt: () => true, expr: (e) => {
          if (e.kind === "call") add(e.callee);
          else if (e.kind === "closure") add(e.fnName);
          return true;
        } });
      }
    }
    return this.mentions.get(name) ?? 0;
  }

  /** The closure's function when its calls can go to a plain function: checked once per function. `self` is the capture
   * that holds the function itself (a recursive local function), if any. */
  private liftable(name: string): { fn: IrFunction; self: number } | null {
    const fn = this.byName.get(name);
    if (fn === undefined || !fn.captures?.length || fn.classCaptures?.length || fn.async || fn.generator || this.shared.contracted.has(name)) return null;
    if (new Set(fn.captures.map((c) => c.localId)).size !== fn.captures.length || this.readsThis(fn) || !this.selfOnlyCalled(fn)) return null;
    const facts = this.flow.factsOf(fn);
    let self = -1;
    for (const [i, c] of fn.captures.entries()) {
      if (c.type.kind === "classval" || c.type.kind === "moduleNs") return null;
      // Every place that creates the closure passes the binding the closure is assigned to: the capture is the function.
      const own = c.type.kind === "func" && (facts.reads.get(c.localId) ?? 0) > 0 && this.flow.unchanged(name, c.localId) && this.holdsItself(name, i);
      if (own && self < 0 && !facts.edges.has(c.localId) && this.onlyCalled(fn, c.localId, name)) { self = i; continue; }
      if (!this.flow.unchanged(name, c.localId)) return null;
    }
    return { fn, self };
  }

  /** Whether every mention of the running function itself (`selfRef`) calls it. */
  private selfOnlyCalled(fn: IrFunction): boolean {
    let mentions = 0, calls = 0;
    everyStmtList(fn.body, { stmt: () => true, expr: (e) => {
      if (e.kind === "selfRef") mentions++;
      else if (e.kind === "callValue" && e.callee.kind === "selfRef" && this.matches(e, fn)) calls++;
      return true;
    } });
    return mentions === calls;
  }

  private namesItself(fn: IrFunction): boolean {
    return !everyStmtList(fn.body, { stmt: () => true, expr: (e) => e.kind !== "selfRef" });
  }

  /** Whether capture `index` of the closure function `name` always is the binding that closure is assigned to. */
  private holdsItself(name: string, index: number): boolean {
    const sites = this.flow.creations(name);
    return sites.length > 0 && sites.every((c) => { const source = c.captures[index]; return source !== undefined && this.boundClosure(this.byName.get(c.owner)!, source)?.fnName === name; });
  }

  /** The closure literal a local of `fn` always holds: one `const` declaration, or a hoisted function's one assignment. */
  private boundClosure(fn: IrFunction, id: string): Closure | null {
    const facts = this.flow.factsOf(fn), local = facts.locals.get(id), declared = facts.declarations.get(id);
    if (local === undefined || declared?.count !== 1 || facts.captureIndex.has(id) || facts.params.has(id) || facts.classCaptured.has(id)) return null;
    if (declared.closure !== null && (facts.writes.get(id) ?? 0) === 0) return this.closureIn(fn, id);
    if ((facts.writes.get(id) ?? 0) !== 1) return null;
    const init = facts.tdzInits.get(id), assign = facts.hoisted.get(id) ?? (local.tdz === true && this.flow.orderedTdz(fn, id) ? init?.body[init.initialized] : undefined);
    return assign?.kind === "assign" && assign.value.kind === "closure" ? assign.value : null;
  }

  private closureIn(fn: IrFunction, id: string): Closure | null {
    let found: Closure | null = null;
    everyStmtList(fn.body, { expr: () => found === null, stmt: (s) => {
      if (s.kind === "varDecl" && s.localId === id && s.init?.kind === "closure") found = s.init;
      return found === null;
    } });
    return found;
  }

  /** The signature `callValue` uses is the function's own, so a direct call passes and returns the same values. */
  private matches(call: IrExpr & { kind: "callValue" }, target: IrFunction): boolean {
    const ft = call.callee.type;
    return call.receiver === undefined && call.untyped === undefined && ft.kind === "func" && ft.rest === undefined
      && target.params.length === call.args.length && ft.params.length === call.args.length && typeEquals(target.returnType, call.type)
      && target.params.every((p, i) => typeEquals(p.type, ft.params[i]!));
  }

  /** Whether every read of `id` in `fn` calls it with the signature of closure function `name`. */
  private onlyCalled(fn: IrFunction, id: string, name: string): boolean {
    const target = this.byName.get(name)!;
    let calls = 0;
    const ok = everyStmtList(fn.body, { stmt: () => true, expr: (e) => {
      if (e.kind !== "callValue" || e.callee.kind !== "varRef" || e.callee.localId !== id) return true;
      calls++;
      return this.matches(e, target);
    } });
    return ok && calls === (this.flow.factsOf(fn).reads.get(id) ?? 0);
  }

  /** Whether binding `id` of `fn` can be passed by value to a call that is made now. */
  private passable(fn: IrFunction, id: string): boolean {
    const facts = this.flow.factsOf(fn), local = facts.locals.get(id);
    if (local === undefined || facts.classCaptures.has(id) || facts.classCaptured.has(id)) return false;
    if (facts.captureIndex.has(id)) return this.flow.stableCapture(fn.name, id);
    if (local.tdz === true) return this.flow.stableOrigin(fn, id);
    // Declared empty and assigned later (not a hoisted function): a read before that has the emitter's own rules.
    const declared = facts.declarations.get(id);
    if (declared !== undefined && !facts.params.has(id) && !declared.initialized && !facts.hoisted.has(id)) return false;
    return this.flow.closuresLeave(fn, id);
  }

  /** Whether binding `id` of `fn`, one of its own, keeps its value from where a closure over it is made. */
  private settled(fn: IrFunction, id: string): boolean {
    return this.flow.stableOrigin(fn, id);
  }

  private name(base: string): string {
    let name = base;
    for (let k = 1; this.shared.taken.has(name); k++) name = `${base}${k}`;
    this.shared.taken.add(name);
    return name;
  }

  /** The plain form of a closure's function: its captures (without itself) are its leading parameters. */
  private lift(name: string): IrFunction | null {
    const known = this.shared.lifted.get(name);
    if (known !== undefined) return known;
    this.shared.lifted.set(name, null);
    const l = this.liftable(name);
    if (l === null) return null;
    const { fn, self } = l;
    if (this.flow.factsOf(fn).created.some((c) => c.fnName === name)) return null;
    const captures = fn.captures!.filter((_, i) => i !== self), direct = this.name(`${name}.direct`);
    const edges = this.flow.factsOf(fn).edges, ids = new Set(captures.map((c) => c.localId)), own = self < 0 ? null : fn.captures![self]!.localId;
    const locals = fn.locals.filter((l) => l.id !== own).map((l) => {
      if (!ids.has(l.id)) return l;
      const { tdz: _tdz, boxed: _boxed, ...plain } = l;
      return edges.has(l.id) ? { ...plain, boxed: true as const } : plain;
    });
    const expr = (e: IrExpr): IrExpr => {
      const next = mapExprChildren(e, expr, stmt);
      return next.kind === "callValue" && (next.callee.kind === "selfRef" || own !== null && next.callee.kind === "varRef" && next.callee.localId === own)
        ? { kind: "call", callee: direct, args: [...captures.map((c) => read(c.localId, c.type, next.loc)), ...next.args], type: next.type, loc: next.loc } : next;
    };
    const stmt = (s: IrStmt): IrStmt => mapStmtChildren(s, expr, stmt);
    const { captures: _captures, jsEntry: _jsEntry, boxesSource: _boxesSource, ownsPrototype: _ownsPrototype, ...rest } = fn;
    const lifted: IrFunction = { ...rest, name: direct, sourceName: fn.sourceName ?? fn.name, params: [...captures.map(({ localId, name: n, type }): IrParam => ({ localId, name: n, type })), ...fn.params], locals,
      body: fn.body.map((s) => stmt(reparseStmt(s))) };
    this.shared.lifted.set(name, lifted);
    this.shared.stats.lifted++;
    this.added.push(lifted);
    return lifted;
  }

  /** The values a direct call of `closure` passes first, read in `fn`: null when one of them could differ from what the
   * body would have read. */
  private captured(fn: IrFunction, closure: Closure, lasting: boolean): { args: string[]; lifted: IrFunction } | null {
    if (closure.adapts && lasting) return null;
    const l = this.shared.lifted.get(closure.fnName) === null ? null : this.liftable(closure.fnName);
    if (l === null) return null;
    const edges = this.flow.factsOf(l.fn).edges, args: string[] = [];
    for (const [i, id] of closure.captures.entries()) {
      if (i === l.self) continue;
      // The body makes a closure over this capture, which may outlive the call: so must the value.
      const kept = lasting || edges.has(l.fn.captures![i]!.localId);
      if (!this.passable(fn, id) || (kept && !this.flow.factsOf(fn).captureIndex.has(id) && !this.settled(fn, id))) return null;
      args.push(id);
    }
    const lifted = this.lift(closure.fnName);
    return lifted === null ? null : { args, lifted };
  }

  /** How `fn` uses its parameter `id`, a function called with `target`'s signature; null when a copy cannot serve it. */
  private paramUse(fn: IrFunction, id: string, target: IrFunction): ParamUse | null {
    const facts = this.flow.factsOf(fn);
    if ((facts.writes.get(id) ?? 0) !== 0 || facts.declarations.has(id) || facts.edges.has(id) || facts.classCaptured.has(id)) return null;
    if (facts.locals.get(id)?.boxed === true) return null;
    let calls = 0, matching = true;
    everyStmtList(fn.body, { stmt: () => true, expr: (e) => {
      if (e.kind === "callValue" && e.callee.kind === "varRef" && e.callee.localId === id) { calls++; matching &&= this.matches(e, target); }
      return matching;
    } });
    const reads = facts.reads.get(id) ?? 0;
    if (!matching || calls === 0 || reads - calls > 1) return null;
    if (reads === calls) return { calls, keeps: null };
    const statement = otherRead(fn.body, id);
    return statement === null ? null : { calls, keeps: { statement } };
  }

  /** The copy of `callee` for a closure of `lifted`'s body in place of parameter `index`. */
  private copyFor(callee: IrFunction, index: number, closure: Closure, lifted: IrFunction): IrFunction | null {
    const key = `${callee.name}\0${index}\0${closure.fnName}`, known = this.shared.copies.get(key);
    if (known !== undefined) return known;
    this.shared.copies.set(key, null);
    const param = callee.params[index]!, target = this.byName.get(closure.fnName)!, use = this.paramUse(callee, param.localId, target);
    if (use === null) return null;
    const size = this.size(callee);
    if (size > MAX_COPIED_NODES && this.mentionsOf(callee.name) > 1) return null;
    if (use.keeps !== null && this.size(target) > MAX_COPIED_NODES) return null;
    const ids = new Set(callee.locals.map((l) => l.id)), passed = lifted.params.slice(0, lifted.params.length - target.params.length);
    const fresh = (base: string): string => { let id = base; for (let k = 1; ids.has(id); k++) id = `${base}%${k}`; ids.add(id); return id; };
    const params = passed.map((p): IrParam => ({ localId: fresh(p.localId), name: p.name, type: p.type }));
    const added: IrLocal[] = params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false }));
    const kept = new Map<string, string>();
    const expr = (e: IrExpr): IrExpr => {
      if (e.kind === "callValue" && e.callee.kind === "varRef" && e.callee.localId === param.localId)
        return { kind: "call", callee: lifted.name, args: [...params.map((p) => read(p.localId, p.type, e.loc)), ...e.args.map(expr)], type: e.type, loc: e.loc };
      if (e.kind === "varRef" && e.localId === param.localId) return { ...closure, captures: params.map((p) => kept.get(p.localId)!), loc: e.loc };
      return mapExprChildren(e, expr, stmt);
    };
    const stmt = (s: IrStmt): IrStmt => {
      if (use.keeps === null || s !== use.keeps.statement) return mapStmtChildren(s, expr, stmt);
      return withCopies(s, params.map((p) => ({ from: p.localId, name: p.name, type: p.type })), fresh, added, kept, (inner) => mapStmtChildren(inner, expr, stmt));
    };
    const body = callee.body.map(stmt).map(reparseStmt);
    const { ownsPrototype: _ownsPrototype, paramModes: _paramModes, jsEntry: _jsEntry, ...rest } = callee;
    const name = this.name(`${callee.name}.with`);
    const copy: IrFunction = { ...rest, name, sourceName: callee.sourceName ?? callee.name, params: [...callee.params.slice(0, index), ...params, ...callee.params.slice(index + 1)],
      locals: [...callee.locals.filter((l) => l.id !== param.localId), ...added], body };
    this.shared.copies.set(key, copy);
    this.shared.stats.copies++; this.shared.stats.copiedNodes += size;
    this.added.push(copy);
    return copy;
  }

  /** The function a closure argument of `call` can be passed to as values: the copy, and the closure it is made for. */
  private passClosure(fn: IrFunction, call: Call, closureOf: (e: IrExpr) => Closure | null): { copy: IrFunction; index: number; args: string[]; keeps: boolean } | null {
    const callee = this.byName.get(call.callee);
    if (callee === undefined || callee.async || callee.generator || callee.captures?.length || callee.classCaptures?.length || callee.name === this.shared.mod.entry
      || callee.params.length !== call.args.length || this.shared.contracted.has(callee.name) || callee.fastRead || !call.args.some((a) => closureOf(a)?.captures.length) || this.namesItself(callee)) return null;
    for (const [index, arg] of call.args.entries()) {
      const closure = closureOf(arg);
      if (closure === null || !closure.captures.length || callee.params[index]!.type.kind !== "func") continue;
      const target = this.byName.get(closure.fnName);
      if (target === undefined || !typeEquals(callee.params[index]!.type, closure.type)) continue;
      const use = this.paramUse(callee, callee.params[index]!.localId, target);
      if (use === null) continue;
      const values = this.captured(fn, closure, use.keeps !== null);
      if (values === null || (use.keeps !== null && values.args.length !== closure.captures.length)) continue;
      const copy = this.copyFor(callee, index, closure, values.lifted);
      if (copy !== null) return { copy, index, args: values.args, keeps: use.keeps !== null };
    }
    return null;
  }

  private rewrite(fn: IrFunction): IrFunction {
    const facts = this.flow.factsOf(fn);
    if (!facts.created.some((c) => c.captures.length)) return fn;
    // Local functions every use of which is a call, or an argument a callee only calls.
    const locals = new Map<string, { closure: Closure; args: string[]; lifted: IrFunction }>();
    for (const [id, declared] of facts.declarations) {
      if (facts.locals.get(id)?.type.kind !== "func" || (declared.closure === null && !facts.hoisted.has(id) && !facts.tdzInits.has(id))) continue;
      const closure = this.boundClosure(fn, id);
      if (closure === null || !closure.captures.length || (declared.closure !== null && !declared.splittable)) continue;
      if ((facts.edges.get(id) ?? []).some((edge) => edge.target !== closure.fnName) || (facts.reads.get(id) ?? 0) === 0) continue;
      if (!this.onlyCalled(fn, id, closure.fnName)) continue;
      const values = this.captured(fn, closure, false);
      if (values !== null && !values.args.includes(id)) locals.set(id, { closure, ...values });
    }
    let passed = false;
    const closureOf = (e: IrExpr): Closure | null => e.kind === "closure" ? e : null;
    const expr = (e: IrExpr): IrExpr => {
      if (e.kind === "callValue" && e.callee.kind === "varRef") {
        const local = locals.get(e.callee.localId);
        if (local !== undefined) return { kind: "call", callee: local.lifted.name, args: [...local.args.map((id, i) => read(id, local.lifted.params[i]!.type, e.loc)), ...e.args.map(expr)], type: e.type, loc: e.loc };
      }
      if (e.kind === "call") {
        const to = this.passClosure(fn, e, closureOf);
        if (to !== null) {
          passed = true;
          if (to.keeps) this.shared.stats.passedKept++; else this.shared.stats.passed++;
          const values = to.args.map((id, i) => read(id, to.copy.params[to.index + i]!.type, e.loc));
          return { ...e, callee: to.copy.name, args: [...e.args.slice(0, to.index).map(expr), ...values, ...e.args.slice(to.index + 1).map(expr)] };
        }
      }
      return mapExprChildren(e, expr, single);
    };
    const single = (s: IrStmt): IrStmt => mapStmtChildren(s, expr, single);
    // The declaration of a function no longer made goes.
    const kept = locals.size ? mapLists(fn.body, (s) => (s.kind === "varDecl" || s.kind === "assign") && locals.has(s.localId) ? [] : [s]) : fn.body;
    let body = kept.map(single), all = fn.locals;
    if (!locals.size && !passed) {
      const move = this.movable(fn);
      if (move === null) return fn;
      this.shared.stats.moved++;
      const added: IrLocal[] = [], kept = new Map<string, string>(), ids = new Set(fn.locals.map((l) => l.id));
      const fresh = (base: string): string => { let id = base; for (let k = 1; ids.has(id); k++) id = `${base}%${k}`; ids.add(id); return id; };
      const swap = (e: IrExpr): IrExpr => e.kind === "closure" && e.captures.some((id) => kept.has(id)) ? { ...e, captures: e.captures.map((id) => kept.get(id) ?? id) } : mapExprChildren(e, swap, swapIn);
      const swapIn = (s: IrStmt): IrStmt => mapStmtChildren(s, swap, swapIn);
      const tail = (list: IrStmt[], k: number): IrStmt[] => {
        const copies = copiesOf(move.ids.map((id) => { const l = facts.locals.get(id)!; return { from: id, name: l.name, type: l.type }; }), fresh, added, kept, list[k]!.loc);
        return [...list.slice(0, k), { kind: "block", body: [...copies, ...list.slice(k).map(swapIn)], loc: list[k]!.loc }];
      };
      const down = (list: IrStmt[], path: readonly Step[]): IrStmt[] => {
        const [step, ...rest] = path;
        return step === undefined ? tail(list, move.at) : list.map((s, i) => i === step.index ? { ...s, [step.key]: down((s as unknown as Record<string, IrStmt[]>)[step.key]!, rest) } as IrStmt : s);
      };
      body = down(fn.body, move.path);
      all = [...all, ...added];
    }
    this.shared.stats.locals += locals.size;
    return this.unboxed(fn, all.filter((l) => !locals.has(l.id)), body);
  }

  /** Where the environment of the closures `fn` makes can be made, when that is later than on entry and changes nothing else: the statement
   * list all of them are made in (`path` from the body), the first statement that makes one, and the bindings from outside it to copy there. */
  private movable(fn: IrFunction): { path: Step[]; at: number; ids: string[] } | null {
    const facts = this.flow.factsOf(fn);
    if (fn.async || fn.generator || facts.classCaptured.size || this.shared.contracted.has(fn.name)) return null;
    const path: Step[] = [];
    let list = fn.body, at = -1;
    for (;;) {
      const making = list.flatMap((s, i) => makesClosure(s) ? [i] : []);
      if (!making.length) return null;
      at = making[0]!;
      const inner = making.length === 1 ? listMaking(list[at]!) : null;
      if (inner === null) break;
      path.push({ index: at, key: inner });
      list = (list[at] as unknown as Record<string, IrStmt[]>)[inner]!;
    }
    const captured = [...new Set(facts.created.flatMap((c) => c.captures))].filter((id) => !facts.captureIndex.has(id));
    // Bindings filled before it, parameters and plain declarations, that nothing writes again are copied; one that changes is
    // the closures' own, so the environment starts at its declaration.
    const copied = (id: string): boolean => (facts.params.has(id) || facts.declarations.get(id)?.initialized === true && facts.locals.get(id)?.tdz !== true) && this.settled(fn, id);
    for (;;) {
      // Made on every path: nothing to gain.
      if (!path.length && !list.slice(0, at).some(leaves)) return null;
      const declared = new Set<string>();
      everyStmtList(list.slice(at), { expr: () => true, stmt: (s) => { if (s.kind === "varDecl" || s.kind === "forOf") declared.add(s.localId); return true; } });
      const ids = captured.filter((id) => !declared.has(id)), changing = ids.filter((id) => !copied(id));
      if (!changing.length) return ids.length && !ids.every((id) => id.includes("%kept")) ? { path, at, ids } : null;
      const from = Math.min(...changing.map((id) => list.findIndex((s) => s.kind === "varDecl" && s.localId === id)));
      if (from < 0 || from >= at) return null;
      at = from;
    }
  }

  /** `fn` with `body`: bindings no closure captures any more are ordinary locals. */
  private unboxed(fn: IrFunction, locals: IrLocal[], body: IrStmt[]): IrFunction {
    const captured = new Set<string>(), facts = this.flow.factsOf(fn);
    everyStmtList(body, { stmt: () => true, expr: (e) => {
      if (e.kind === "closure" || e.kind === "classRef") for (const id of e.captures ?? []) captured.add(id);
      return true;
    } });
    const own = new Set([...(fn.captures ?? []), ...(fn.classCaptures ?? [])].map((c) => c.localId)), inits = new Set<string>();
    const next = locals.map((l) => {
      if (l.boxed !== true || own.has(l.id) || captured.has(l.id) || !facts.edges.has(l.id)) return l;
      if (l.tdz === true) { if (!this.flow.orderedTdz(fn, l.id)) return l; inits.add(l.id); }
      const { boxed: _boxed, tdz: _tdz, ...plain } = l;
      return plain;
    });
    if (!inits.size) return { ...fn, locals: next, body };
    // A binding declared empty and initialized further down its list is declared where it is initialized.
    return { ...fn, locals: next, body: mapLists(body, (s) => s.kind === "varDecl" && s.init === null && inits.has(s.localId) ? []
      : [s.kind === "assign" && s.initializes === true && inits.has(s.localId) ? { kind: "varDecl", localId: s.localId, init: s.value, loc: s.loc } : s]) };
  }
}

/** `body` with each statement of its ordinary statement lists (CaptureFlow's splittable ones) replaced by `many(statement)`. */
function mapLists(body: readonly IrStmt[], many: (s: IrStmt) => IrStmt[]): IrStmt[] {
  const list = (b: IrStmt[]): IrStmt[] => mapLists(b, many);
  return body.flatMap((s0) => many(s0).map((s): IrStmt => {
    switch (s.kind) {
      case "block": return { ...s, body: list(s.body) };
      case "if": return { ...s, then: list(s.then), else_: s.else_ === null ? null : list(s.else_) };
      case "while": case "doWhile": case "for": case "forOf": return { ...s, body: list(s.body) };
      case "tryCatch": return { ...s, tryBody: list(s.tryBody), catchBody: s.catchBody === null ? null : list(s.catchBody), finallyBody: s.finallyBody === null ? null : list(s.finallyBody) };
      default: return s;
    }
  }));
}

/** Whether a statement can leave the function. */
function leaves(s: IrStmt): boolean {
  return !everyStmtList([s], { expr: () => true, stmt: (x) => x.kind !== "return" && x.kind !== "throw" });
}

const read = (localId: string, type: IrExpr["type"], loc: IrExpr["loc"]): IrExpr => ({ kind: "varRef", localId, type, loc });

/** A statement of a list, and the list inside it to go on in. */
interface Step { index: number; key: "body" | "then" | "else_" | "tryBody" | "catchBody" }

/** Whether a statement makes a closure that captures something, at any depth. */
function makesClosure(s: IrStmt): boolean {
  return !everyStmtList([s], { stmt: () => true, expr: (e) => !(e.kind === "closure" && e.captures.length) });
}

/** The one ordinary list inside `s` that makes all of its capturing closures, when there is one. */
function listMaking(s: IrStmt): Step["key"] | null {
  const lists: Step["key"][] = s.kind === "block" ? ["body"] : s.kind === "if" ? ["then", "else_"] : s.kind === "tryCatch" ? ["tryBody", "catchBody"] : [];
  if (!lists.length || (s.kind === "if" && !everyExpr(s.cond, { stmt: () => true, expr: (e) => !(e.kind === "closure" && e.captures.length) })) || (s.kind === "tryCatch" && s.finallyBody?.some(makesClosure))) return null;
  const making = lists.filter((key) => (s as unknown as Record<string, IrStmt[] | null>)[key]?.some(makesClosure));
  return making.length === 1 ? making[0]! : null;
}

/** Declarations that copy each source into a captured binding of its own. */
function copiesOf(sources: { from: string; name: string; type: IrExpr["type"] }[], fresh: (base: string) => string, added: IrLocal[], kept: Map<string, string>, loc: IrStmt["loc"]): IrStmt[] {
  return sources.map(({ from, name, type }): IrStmt => {
    const id = fresh(`${from}%kept`);
    kept.set(from, id);
    added.push({ id, name, type, mutable: false, boxed: true });
    return { kind: "varDecl", localId: id, init: read(from, type, loc), loc };
  });
}

/** `s` in a block that first copies each source into a captured binding of its own. */
function withCopies(s: IrStmt, sources: { from: string; name: string; type: IrExpr["type"] }[], fresh: (base: string) => string, added: IrLocal[], kept: Map<string, string>, map: (s: IrStmt) => IrStmt): IrStmt {
  const copies = copiesOf(sources, fresh, added, kept, s.loc);
  return { kind: "block", body: [...copies, map(s)], loc: s.loc };
}

/** The statement of a list, outside every loop, whose own expressions hold the one read of `id` that is no call of it. */
function otherRead(body: readonly IrStmt[], id: string): IrStmt | null {
  return statementWith(body, (e) => e.kind === "callValue" && e.callee.kind === "varRef" && e.callee.localId === id ? "skip" : e.kind === "varRef" && e.localId === id ? "found" : "walk");
}

/** The innermost statement of an ordinary statement list whose own expressions hold a node `test` finds. Null when the
 * node sits in a loop, a loop's head, a switch case, a finally block or a statement inside an expression. */
function statementWith(body: readonly IrStmt[], test: (e: IrExpr) => "found" | "skip" | "walk"): IrStmt | null {
  const inExpr = (e: IrExpr): boolean => {
    const t = test(e);
    if (t === "found") return true;
    if (t === "skip" && e.kind === "callValue") return e.args.some(inExpr);
    let found = false;
    everyExprChild(e, (x) => { found ||= inExpr(x); return !found; }, () => true);
    return found;
  };
  const own = (s: IrStmt): boolean => {
    let found = false;
    everyStmtChild(s, (x) => { found ||= inExpr(x); return !found; }, () => true);
    return found;
  };
  for (const s of body) {
    let inner: IrStmt | null = null;
    switch (s.kind) {
      case "block": inner = statementWith(s.body, test); break;
      case "if":
        if (inExpr(s.cond)) return s;
        inner = statementWith(s.then, test) ?? (s.else_ === null ? null : statementWith(s.else_, test));
        break;
      case "tryCatch": inner = statementWith(s.tryBody, test) ?? (s.catchBody === null ? null : statementWith(s.catchBody, test)); break;
      case "while": case "doWhile": case "for": case "forOf": case "switch": break;
      default: if (own(s)) return s;
    }
    if (inner !== null) return inner;
  }
  return null;
}
