import { isUnitType, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt, type IrType } from "./ir.js";
import { everyExpr, everyStmt, everyStmtList, mapStmtChildren, transformStmt } from "./traverse.js";

/** An optional object narrowed once (WasmGC).
 *
 * `if (!a) return 0;` or `if (last && ...)` leaves `a: Float32Array | null` one kind of value, yet each `a[i]` after it still
 * takes the value out of the union: a test and a cast per read, and a receiver the bounds pass (typed-array-bounds.ts) does
 * not know as an array, so a loop over it checks every index. Where the tests around a statement list leave a local one
 * object arm, this pass declares a local of that arm at the head of the list and the reads go through it.
 *
 * The local is one nothing assigns after its declaration (a parameter, a const) and no closure shares, so what a test
 * found stays true. The declaration narrows where the program's own test has already answered: it cannot trap. */

/** Kinds that are objects at run time: always truthy, held by reference. */
const OBJECTS: ReadonlySet<string> = new Set(["record", "object", "array", "bytes", "map", "set"]);

/** The arms value `id` cannot hold where `cond` is `truth`: a test of one arm, of being an object at all, and their `!`, `&&` and `||`. */
export function ruledOut(cond: IrExpr, truth: boolean, id: string, arms: readonly IrType[]): Set<number> {
  const isValue = (e: IrExpr): boolean => e.kind === "varRef" && e.localId === id && e.type.kind === "union";
  const where = (test: (arm: IrType, tag: number) => boolean): Set<number> => new Set(arms.flatMap((arm, tag) => test(arm, tag) ? [tag] : []));
  if (cond.kind === "unary" && cond.op === "!") return ruledOut(cond.operand, !truth, id, arms);
  if (cond.kind === "toBool" && isValue(cond.operand)) return where((arm) => truth ? isUnitType(arm) : OBJECTS.has(arm.kind));
  if (cond.kind === "unionIsTag" && isValue(cond.value)) return where((_, tag) => (tag === cond.tag) !== (truth !== cond.negated));
  if (cond.kind === "logical" && cond.type.kind === "bool" && (cond.op === "&&") === truth)
    return new Set([...ruledOut(cond.left, truth, id, arms), ...ruledOut(cond.right, truth, id, arms)]);
  return new Set();
}

/** Whether control never passes the end of the statements. */
function leaves(list: readonly IrStmt[]): boolean {
  const last = list[list.length - 1];
  if (last === undefined) return false;
  if (last.kind === "return" || last.kind === "throw" || last.kind === "break" || last.kind === "continue") return true;
  return last.kind === "if" && last.else_ !== null && leaves(last.then) && leaves(last.else_);
}

/** What the condition of `s` was where control passes it: an `if` one of whose branches leaves. */
export function passedTest(s: IrStmt): { cond: IrExpr; truth: boolean } | null {
  if (s.kind !== "if") return null;
  return leaves(s.then) ? { cond: s.cond, truth: false } : s.else_ !== null && leaves(s.else_) ? { cond: s.cond, truth: true } : null;
}

type Excluded = ReadonlyMap<string, ReadonlySet<number>>;

export function bindNarrowedLocals(mod: IrModule): IrModule {
  if ((mod.unions?.length ?? 0) === 0) return mod;
  const unions = new Map((mod.unions ?? []).map((u) => [u.id, u.arms]));
  let changed = false;
  const functions = mod.functions.map((fn) => {
    const next = bindIn(fn, unions);
    if (next !== fn) changed = true;
    return next;
  });
  return changed ? { ...mod, functions } : mod;
}

function bindIn(fn: IrFunction, unions: ReadonlyMap<string, readonly IrType[]>): IrFunction {
  if (fn.async || fn.generator) return fn;
  const candidates = narrowedLocals(fn, unions);
  if (candidates.size === 0) return fn;
  const used = new Set(fn.locals.map((l) => l.id)), added: IrLocal[] = [];

  /** `env` with what `cond` being `truth` rules out, and the values that leaves one arm. */
  const after = (env: Excluded, test: { cond: IrExpr; truth: boolean } | null): { env: Excluded; narrowed: string[] } => {
    if (test === null) return { env, narrowed: [] };
    const names = new Set<string>(), narrowed: string[] = [];
    everyExpr(test.cond, { expr: (e) => (e.kind === "varRef" && candidates.has(e.localId) && names.add(e.localId), true), stmt: () => true });
    let next: Map<string, ReadonlySet<number>> | null = null;
    for (const id of names) {
      const arms = candidates.get(id)!.arms, before = env.get(id) ?? new Set<number>(), out = ruledOut(test.cond, test.truth, id, arms);
      const all = new Set([...before, ...out]);
      if (all.size === before.size) continue;
      (next ??= new Map(env)).set(id, all);
      if (all.size === arms.length - 1) narrowed.push(id);
    }
    return { env: next ?? env, narrowed };
  };
  /** `list` under `env`, the values in `narrowed` bound at its head. */
  const list = (given: IrStmt[], env: Excluded, narrowed: readonly string[]): IrStmt[] => {
    let rest = bind(given, env, narrowed);
    const out: IrStmt[] = [];
    let same = rest === given;
    while (rest.length > 0) {
      const s = rest[0]!, next = stmt(s, env);
      if (next !== s) same = false;
      out.push(next);
      const passed = after(env, passedTest(s)), tail = rest.slice(1);
      env = passed.env;
      rest = bind(tail, env, passed.narrowed);
      if (rest !== tail) same = false;
    }
    return same ? given : out;
  };
  const stmt = (s: IrStmt, env: Excluded): IrStmt => {
    if (s.kind === "if") {
      const yes = after(env, { cond: s.cond, truth: true }), no = after(env, { cond: s.cond, truth: false });
      const then = list(s.then, yes.env, yes.narrowed), else_ = s.else_ === null ? null : list(s.else_, no.env, no.narrowed);
      return then === s.then && else_ === s.else_ ? s : { ...s, then, else_ };
    }
    if (s.kind === "block" || s.kind === "for" || s.kind === "while" || s.kind === "doWhile" || s.kind === "forOf") {
      const body = list(s.body, env, []);
      return body === s.body ? s : { ...s, body };
    }
    // Any other statement (a try, a switch): each statement in it by itself.
    let changed = false;
    const mapped = mapStmtChildren(s, (e) => e, (n) => { const next = stmt(n, env); if (next !== n) changed = true; return next; });
    return changed ? mapped : s;
  };
  const bind = (given: IrStmt[], env: Excluded, narrowed: readonly string[]): IrStmt[] => {
    let rest = given;
    for (const id of narrowed) {
      const { arms, unionId, local } = candidates.get(id)!, tag = arms.findIndex((_, t) => !env.get(id)!.has(t)), arm = arms[tag]!;
      if (!OBJECTS.has(arm.kind) || narrows(rest, id, tag) < 2) continue;
      let name = `${id}$one`, n = 0;
      while (used.has(name)) name = `${id}$one${++n}`;
      used.add(name);
      added.push({ id: name, name: local.name, type: arm, mutable: false });
      const loc = rest[0]!.loc;
      const through = (e: IrExpr): IrExpr => e.kind === "unionNarrow" && e.tag === tag && e.unionId === unionId && e.value.kind === "varRef" && e.value.localId === id
        ? { kind: "varRef", localId: name, type: arm, loc: e.loc } : e;
      rest = [{ kind: "varDecl", localId: name, init: { kind: "unionNarrow", unionId, tag, value: { kind: "varRef", localId: id, type: local.type, loc }, type: arm, loc }, loc },
        ...rest.map((s) => transformStmt(s, { expr: through, stmt: (n) => n }))];
    }
    return rest;
  };
  const body = list(fn.body, new Map(), []);
  return body === fn.body ? fn : { ...fn, body, locals: [...fn.locals, ...added] };
}

/** How often the statements take arm `tag` out of value `id`; once in a loop counts as often. */
function narrows(region: readonly IrStmt[], id: string, tag: number): number {
  let n = 0;
  const count = (weight: number) => ({
    expr: (e: IrExpr): boolean => { if (e.kind === "unionNarrow" && e.tag === tag && e.value.kind === "varRef" && e.value.localId === id) n += weight; return true; },
    stmt: (s: IrStmt): boolean => { if (weight === 1 && (s.kind === "for" || s.kind === "while" || s.kind === "doWhile" || s.kind === "forOf")) everyStmt(s, count(2)); return true; },
  });
  for (const s of region) everyStmt(s, count(1));
  return n;
}

/** The union locals nothing writes after their declaration and no closure shares, some object arm of which is taken out. */
function narrowedLocals(fn: IrFunction, unions: ReadonlyMap<string, readonly IrType[]>): Map<string, { unionId: string; arms: readonly IrType[]; local: IrLocal }> {
  const out = new Map<string, { unionId: string; arms: readonly IrType[]; local: IrLocal }>(), taken = new Set<string>();
  everyStmtList(fn.body, { expr: (e) => (e.kind === "unionNarrow" && OBJECTS.has(e.type.kind) && e.value.kind === "varRef" && taken.add(e.value.localId), true), stmt: () => true });
  if (taken.size === 0) return out;
  const written = new Set<string>(), declared = new Map<string, number>(), params = new Set(fn.params.map((p) => p.localId));
  everyStmtList(fn.body, {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") written.add(e.localId); return true; },
    stmt: (s) => {
      if (s.kind === "assign" || s.kind === "forOf" || s.kind === "rethrow") written.add(s.localId);
      else if (s.kind === "tryCatch" && s.catchLocalId !== null) written.add(s.catchLocalId);
      else if (s.kind === "varDecl") declared.set(s.localId, (declared.get(s.localId) ?? 0) + 1);
      return true;
    },
  });
  for (const local of fn.locals) {
    if (!taken.has(local.id) || local.type.kind !== "union" || written.has(local.id) || local.boxed === true || local.tdz === true) continue;
    if ((declared.get(local.id) ?? 0) !== (params.has(local.id) ? 0 : 1)) continue;
    out.set(local.id, { unionId: local.type.unionId, arms: unions.get(local.type.unionId) ?? [], local });
  }
  return out;
}
