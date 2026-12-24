/** Optional numbers cross direct calls as doubles (WasmGC).
 *
 * A parameter or result of type `number | undefined` (`constructor(x = 0, y = 0, z = 0)`, `write(at?: number)`,
 * `find(name): number | undefined`) is a union, and the emitter's union is a box: every number passed to one, and every
 * number such a function answers, was an object made to be opened again. An f64 holds both: a double has a pattern the
 * runtime reserves for undefined, which the union conversions already honor both ways (`unionWrap` of a number maps it to
 * undefined, `unionNarrow` to the number arm maps undefined to it; backend/wasmgc/optional-number.ts keeps locals so).
 *
 * This pass moves those parameters and results to f64 where the caller is known, in the IR:
 *
 *   f(x: number | undefined)    f(x%n: f64) { let x = wrap(x%n); … }      the local is then an f64 too (optional-number.ts)
 *   f(e)                        f(narrow(e))
 *   : number | undefined        : f64, `return e` answers narrow(e), a call is wrap(f(…))
 *
 * - A function only direct calls name changes in place. One the program also reaches another way (a function value, a
 *   method through its class, an export) keeps its signature as a function that calls the changed one.
 * - A constructor changes in place, in every class alike: `new` and `super(…)` are direct calls, and a construction
 *   through a class value converts its arguments (the emitter's newValue).
 * - Async functions, generators, closures over captured bindings and the helpers the emitter knows by name keep theirs.
 *
 * SCRIPTC_WASMGC_BOXED_OPTIONAL_CALLS=1 keeps the boxes. */
import type { IrExpr, IrFunction, IrModule, IrStmt, IrType } from "./ir.js";
import { exprFunctionReference, isClassMemberName, moduleFunctionReferences } from "./function-references.js";
import { reparseStmt } from "./serialize.js";
import { everyStmtList, mapExprChildren, mapStmtChildren, withStructureSharing } from "./traverse.js";

const F64: IrType = { kind: "f64" };

/** The tags of a union that is exactly number and undefined. */
interface Optional { unionId: string; num: number; undef: number }

interface Changed {
  /** The function calls go to. */
  name: string;
  params: (Optional | null)[];
  result: Optional | null;
}

/** A module's own function (`%m3.name`), one of the entry file (no `%`), or one a pass before made of a closure's body. */
const ORDINARY = /^(?:[^%].*|%m\d+\.[^%]*|%fn\..*\.direct\d*|.*\.with\d*)$/;
/** Helpers whose calls the emitter or optional-number.ts reads by name. */
const KNOWN_HELPER = /^%(?:arr|bytes|union|str|num|dyn|class|regex|map|set)\./;

export function passOptionalNumbers(mod: IrModule, exported: readonly string[] = []): IrModule {
  const optionals = new Map<string, Optional>();
  for (const u of mod.unions ?? []) {
    const num = u.arms.findIndex((a) => a.kind === "f64"), undef = u.arms.findIndex((a) => a.kind === "undefinedT");
    if (u.arms.length === 2 && num >= 0 && undef >= 0) optionals.set(u.id, { unionId: u.id, num, undef });
  }
  if (!optionals.size) return mod;
  const of = (t: IrType): Optional | null => t.kind === "union" ? optionals.get(t.unionId) ?? null : null;
  const classNames = new Set((mod.classes ?? []).map((c) => c.name)), names = new Set<string>();
  for (const fn of mod.functions) { if (names.has(fn.name)) return mod; names.add(fn.name); }
  const isConstructor = (name: string): boolean => name.startsWith("%") && name.endsWith(".constructor") && classNames.has(name.slice(1, -".constructor".length));
  const candidates = mod.functions.filter((fn) => !fn.async && !fn.generator && !fn.captures?.length && fn.name !== mod.entry && !fn.fastRead
    && (isConstructor(fn.name) || ((isClassMemberName(fn.name, classNames) || ORDINARY.test(fn.name)) && !KNOWN_HELPER.test(fn.name)))
    && (fn.params.some((p) => of(p.type)) || of(fn.returnType)));
  if (!candidates.length) return mod;
  // What else names a function: then it keeps its signature for that.
  const referenced = new Set([...moduleFunctionReferences(mod), ...exported]);
  const selfNaming = new Set<string>();
  for (const fn of mod.functions) everyStmtList(fn.body, { stmt: () => true, expr: (e) => {
    const name = exprFunctionReference(e);
    if (name !== undefined) referenced.add(name);
    else if (e.kind === "selfRef") selfNaming.add(fn.name);
    return true;
  } });
  // Constructors change alike or not at all: a class value's construction picks its arms by equal signatures.
  const constructors = !candidates.some((fn) => isConstructor(fn.name) && (referenced.has(fn.name) || selfNaming.has(fn.name)));
  const changed = new Map<string, Changed>(), bodies = new Map<string, IrFunction>();
  const free = (base: string): string => { let name = base; while (names.has(name)) name += "_"; names.add(name); return name; };
  for (const fn of candidates) {
    const constructor = isConstructor(fn.name);
    if (constructor ? !constructors : selfNaming.has(fn.name)) continue;
    const apart = !constructor && (referenced.has(fn.name) || isClassMemberName(fn.name, classNames));
    const c: Changed = { name: apart ? free(`${fn.name}$opt`) : fn.name, params: fn.params.map((p) => of(p.type)), result: constructor ? null : of(fn.returnType) };
    if (!c.result && !c.params.some((p) => p !== null)) continue;
    changed.set(fn.name, c);
    bodies.set(fn.name, fn);
  }
  if (!changed.size) return mod;

  const wrap = (o: Optional, value: IrExpr): IrExpr => ({ kind: "unionWrap", unionId: o.unionId, tag: o.num, value, type: { kind: "union", unionId: o.unionId }, loc: value.loc });
  const undefinedNumber = (o: Optional, loc: IrExpr["loc"]): IrExpr => ({ kind: "unionNarrow", unionId: o.unionId, tag: o.num, type: F64, loc,
    value: { kind: "unionWrap", unionId: o.unionId, tag: o.undef, value: { kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc }, type: { kind: "union", unionId: o.unionId }, loc } });
  /** `e` as an f64: opened where it was just made. */
  const narrow = (o: Optional, e: IrExpr): IrExpr => {
    if (e.kind === "unionWrap" && e.unionId === o.unionId) return e.tag === o.num && e.value.type.kind === "f64" ? e.value : undefinedNumber(o, e.loc);
    if (e.kind === "ternary") return { ...e, then: narrow(o, e.then), else_: narrow(o, e.else_), type: F64 };
    if (e.kind === "seqExpr" && !e.generatorDelegate) return { ...e, result: narrow(o, e.result), type: F64 };
    return { kind: "unionNarrow", unionId: o.unionId, tag: o.num, value: e, type: F64, loc: e.loc };
  };
  const passed = (args: IrExpr[], params: readonly (Optional | null)[]): IrExpr[] => args.map((a, i) => { const o = params[i]; return o ? narrow(o, a) : a; });
  const expr = (e: IrExpr): IrExpr => {
    const next = mapExprChildren(e, expr, stmt);
    if (next.kind === "new") {
      const c = changed.get(`%${next.className}.constructor`);
      return c === undefined || !c.params.some((p) => p !== null) ? next : { ...next, args: passed(next.args, c.params.slice(1)) };
    }
    if (next.kind !== "call") return next;
    const c = changed.get(next.callee);
    if (c === undefined) return next;
    const call: IrExpr = { ...next, callee: c.name, args: passed(next.args, c.params), type: c.result ? F64 : next.type };
    return c.result ? wrap(c.result, call) : call;
  };
  const stmt = (s: IrStmt): IrStmt => {
    const next = mapStmtChildren(s, expr, stmt);
    // An answer nobody reads is not made a union to drop it.
    if (next.kind === "exprStmt" && next.expr.kind === "unionWrap" && next.expr.value.kind === "call" && next.expr.value.type.kind === "f64" && next !== s) return { ...next, expr: next.expr.value };
    return next;
  };

  return withStructureSharing(() => {
    const out: IrFunction[] = [], apart: IrFunction[] = [];
    let any = false;
    for (const fn of mod.functions) {
      const body = fn.body.map(stmt), same = body.every((s, i) => s === fn.body[i]);
      if (!same) any = true;
      const c = changed.get(fn.name);
      if (c === undefined) { out.push(same ? fn : { ...fn, body }); continue; }
      any = true;
      const ids = new Set(fn.locals.map((l) => l.id)), entry: IrStmt[] = [], locals = [...fn.locals];
      const params = fn.params.map((p, i) => {
        const o = c.params[i];
        if (!o) return p;
        let id = `${p.localId}%n`;
        while (ids.has(id)) id += "_";
        ids.add(id);
        locals.push({ id, name: p.name, type: F64, mutable: false });
        entry.push({ kind: "varDecl", localId: p.localId, init: wrap(o, { kind: "varRef", localId: id, type: F64, loc: fn.loc }), loc: fn.loc });
        return { ...p, localId: id, type: F64 };
      });
      const { result } = c;
      const returns = (s: IrStmt): IrStmt => s.kind === "return" ? { ...s, value: s.value === null ? undefinedNumber(result!, s.loc) : narrow(result!, s.value) } : mapStmtChildren(s, inside, returns);
      const inside = (e: IrExpr): IrExpr => mapExprChildren(e, inside, returns);
      const answered: IrStmt[] = result ? [...body.map(returns), { kind: "return", value: undefinedNumber(result, fn.loc), loc: fn.loc }] : body;
      const main: IrFunction = { ...fn, name: c.name, params, locals, body: [...entry, ...answered], ...(result ? { returnType: F64 } : {}) };
      if (c.name === fn.name) { out.push(main); continue; }
      const { ownsPrototype: _p, jsEntry: _j, displayName: _d, sourceText: _t, paramModes: _m, ...plain } = main;
      apart.push({ ...plain, sourceName: fn.sourceName ?? fn.name, body: plain.body.map(reparseStmt) });
      const args = fn.params.map((p): IrExpr => ({ kind: "varRef", localId: p.localId, type: p.type, loc: fn.loc }));
      const call: IrExpr = { kind: "call", callee: c.name, args: passed(args, c.params), type: result ? F64 : fn.returnType, loc: fn.loc };
      const own = new Set(fn.params.map((p) => p.localId));
      out.push({ ...fn, locals: fn.locals.filter((l) => own.has(l.id)).map(({ boxed: _b, tdz: _z, ...l }) => l),
        body: fn.returnType.kind === "void" ? [{ kind: "exprStmt", expr: call, loc: fn.loc }] : [{ kind: "return", value: result ? wrap(result, call) : call, loc: fn.loc }] });
    }
    return any ? { ...mod, functions: [...out, ...apart] } : mod;
  });
}
