import { BOOL, isUnitType, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt, type IrType, type IrUnionDef } from "./ir.js";
import { copyWithFreshLocals } from "./fresh-locals.js";
import { passedTest, ruledOut } from "./narrowed-locals-wasmgc.js";
import { everyStmt, everyStmtList, mapExprChildren, mapStmtChildren } from "./traverse.js";

/** Fields of a union value read once per arm (WasmGC).
 *
 * `function add(v: { x: number; y: number })` takes every class and record of that shape, so `v` is a union, and each of
 * `v.x`, `v.y` tests which arm it holds; under a narrowing (`"x" in v`) the value goes through a helper that tests the
 * arms once more. This pass splits the statements that read such a value: one test per arm, then a copy of the
 * statements in which the value is that arm, its fields read directly and its own tests answered. A read's code holds
 * a chain with one read per arm, a copy only its own, so the copies together grow by what they hold besides the reads.
 *
 * The value is a local nothing assigns after its declaration (a parameter, a const). The statements are the smallest
 * run of one list that holds its reads and can be copied: no closure, class value, `try`, `await` or `yield`. The last
 * branch is the statements as they are, for the arms without a copy (null, undefined, a value of another kind), unless
 * the split arms are all the union has. An `if` whose condition starts with the arms' own tests (`"x" in v && ...`)
 * splits by those tests and keeps only its `else` for the others. */

/** The fewest reads of one value that split a run of statements. */
const MIN_READS = 2;
/** The most arms a run is copied for. */
const MAX_ARMS = 8;
/** How many nodes the copies may add: for every read they answer, and for one function. */
const GROWTH_PER_READ = 24, MAX_GROWTH = 640;
/** The values of one function that are split, one after the other (each in the copies of the ones before). */
const MAX_VALUES = 4;

interface Retag { from: string; to: string; tags: ReadonlyMap<number, number> }
interface Context {
  unions: ReadonlyMap<string, IrUnionDef>;
  retags: ReadonlyMap<string, Retag>;
  used: Set<string>;
  added: IrLocal[];
  budget: number;
  next: number;
  /** The values already split: the statements kept for the other arms still read them. */
  done: Set<string>;
}

export function splitUnionFieldReads(mod: IrModule): IrModule {
  if ((mod.unions?.length ?? 0) === 0) return mod;
  const unions = new Map((mod.unions ?? []).map((u) => [u.id, u])), retags = new Map<string, Retag>();
  for (const fn of mod.functions) { const r = retagOf(fn); if (r !== null) retags.set(fn.name, r); }
  let changed = false;
  const functions = mod.functions.map((fn) => {
    if (retags.has(fn.name)) return fn;
    const context: Context = { unions, retags, used: new Set(), added: [], budget: MAX_GROWTH, next: 0, done: new Set() };
    let current = fn;
    for (let n = 0; n < MAX_VALUES; n++) {
      const next = splitOne(current, context);
      if (next === null) break;
      current = next;
    }
    if (current !== fn) changed = true;
    return current;
  });
  return changed ? { ...mod, functions } : mod;
}

/** The arms a helper from one union to another passes on as they are (`%union.retag.N`, `%union.class.N`), read from its
 * body: `if (value is arm a) return value's arm a as arm b`. An arm it converts or refuses is not in the map. */
function retagOf(fn: IrFunction): Retag | null {
  const type = fn.locals.find((l) => l.id === fn.params[0]?.localId)?.type;
  if (fn.params.length !== 1 || type?.kind !== "union" || fn.returnType.kind !== "union" || fn.async || fn.generator || !fn.name.startsWith("%union.")) return null;
  const from = type.unionId, to = fn.returnType.unionId, param = fn.params[0]!.localId, tags = new Map<number, number>();
  const isParam = (e: IrExpr): boolean => e.kind === "varRef" && e.localId === param;
  for (const s of fn.body) {
    if (s.kind !== "if") break;
    const test = s.cond;
    if (test.kind !== "unionIsTag" || test.negated || test.unionId !== from || !isParam(test.value) || s.else_ !== null) return null;
    const result = s.then.length === 1 && s.then[0]!.kind === "return" ? s.then[0]!.value : null;
    if (result?.kind === "unionWrap" && result.unionId === to && result.value.kind === "unionNarrow" && result.value.unionId === from
      && result.value.tag === test.tag && isParam(result.value.value)) tags.set(test.tag, result.tag);
  }
  return tags.size > 0 ? { from, to, tags } : null;
}

/** The union value `e` stands for: the local itself or a local copied from it, straight or through a retag helper. */
interface View { root: string; unionId: string; tags: ReadonlyMap<number, number> | null }
type Aliases = ReadonlyMap<string, View>;

function viewOf(e: IrExpr, aliases: Aliases, context: Context): View | null {
  if (e.type.kind !== "union") return null;
  if (e.kind === "varRef") return aliases.get(e.localId) ?? { root: e.localId, unionId: e.type.unionId, tags: null };
  if (e.kind !== "call" || e.args.length !== 1) return null;
  const retag = context.retags.get(e.callee), inner = retag === undefined ? null : viewOf(e.args[0]!, aliases, context);
  if (retag === undefined || inner === null || inner.unionId !== retag.from) return null;
  return { root: inner.root, unionId: retag.to, tags: inner.tags === null ? retag.tags
    : new Map([...inner.tags].flatMap(([a, b]) => retag.tags.has(b) ? [[a, retag.tags.get(b)!] as const] : [])) };
}

interface Facts { stable: (id: string) => boolean; aliases: Aliases; locals: ReadonlyMap<string, IrLocal> }

function factsOf(fn: IrFunction, context: Context): Facts {
  const written = new Set<string>(), declared = new Map<string, number>(), inits = new Map<string, IrExpr>();
  everyStmtList(fn.body, {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") written.add(e.localId); return true; },
    stmt: (s) => {
      if (s.kind === "assign" || s.kind === "forOf" || s.kind === "rethrow") written.add(s.localId);
      else if (s.kind === "tryCatch" && s.catchLocalId !== null) written.add(s.catchLocalId);
      else if (s.kind === "varDecl") { declared.set(s.localId, (declared.get(s.localId) ?? 0) + 1); if (s.init !== null && s.init !== undefined) inits.set(s.localId, s.init); }
      return true;
    },
  });
  const locals = new Map(fn.locals.map((l) => [l.id, l])), params = new Set(fn.params.map((p) => p.localId));
  const stable = (id: string): boolean => {
    const l = locals.get(id);
    return l !== undefined && !written.has(id) && l.boxed !== true && l.tdz !== true && (declared.get(id) ?? 0) === (params.has(id) ? 0 : 1);
  };
  // In declaration order, so a copy of a copy names the value it all comes from.
  const aliases = new Map<string, View>();
  for (const [id, init] of inits) {
    if (!stable(id) || locals.get(id)!.type.kind !== "union") continue;
    const view = viewOf(init, aliases, context);
    if (view !== null && view.root !== id && stable(view.root) && (view.tags !== null || locals.get(id)!.type.kind === "union")) aliases.set(id, view);
  }
  return { stable, aliases, locals };
}

/** What the statements read of each union value: how often its arms are dispatched on, and the arms some read answers. */
interface Reads { count: number; arms: Set<number> }

function readsOf(region: readonly IrStmt[], facts: Facts, context: Context): Map<string, Reads> {
  const out = new Map<string, Reads>(), tested = new Set<string>();
  const note = (view: View, unionId: string, count: number): void => {
    if (!facts.stable(view.root) || view.unionId !== unionId) return;
    const type = facts.locals.get(view.root)!.type;
    if (type.kind !== "union") return;
    let r = out.get(view.root);
    if (r === undefined) out.set(view.root, (r = { count: 0, arms: new Set() }));
    r.count += count;
    const arms = context.unions.get(type.unionId)?.arms ?? [];
    for (let tag = 0; tag < arms.length; tag++) if ((arms[tag]!.kind === "record" || arms[tag]!.kind === "object") && (view.tags === null || view.tags.has(tag))) r.arms.add(tag);
  };
  const expr = (e: IrExpr): boolean => {
    if (e.kind === "unionDisc") { const v = viewOf(e.value, facts.aliases, context); if (v !== null) note(v, e.unionId, 1); }
    // `const t = v; t is A ? t.a : t is B ? ...`: one read, however many arms the chain asks about.
    else if (e.kind === "unionNarrow" && e.value.kind === "varRef" && facts.aliases.has(e.value.localId) && !tested.has(e.value.localId)) {
      tested.add(e.value.localId); note(facts.aliases.get(e.value.localId)!, e.unionId, 1);
    }
    return true;
  };
  for (const s of region) everyStmt(s, { expr, stmt: () => true });
  return out;
}

const copyable = (region: readonly IrStmt[]): boolean => region.every((s) => everyStmt(s, {
  expr: (e) => e.kind !== "closure" && e.kind !== "classRef" && e.kind !== "yieldExpr" && e.kind !== "awaitExpr" && e.kind !== "awaitUnionExpr",
  stmt: (n) => n.kind !== "tryCatch",
}));

function nodesOf(region: readonly IrStmt[]): number {
  let n = 0;
  const count = (): boolean => (n++, true);
  for (const s of region) everyStmt(s, { expr: count, stmt: count });
  return n;
}

/** Whether the function dispatches on the arms of union values often enough to look closer. */
function readsFields(fn: IrFunction): boolean {
  let reads = 0;
  return !everyStmtList(fn.body, { expr: (e) => !(e.kind === "unionDisc" || (e.kind === "unionNarrow" && e.value.kind === "varRef")) || ++reads < MIN_READS, stmt: () => true });
}

/** One value of the function split where it is read, or null when none qualifies. */
function splitOne(fn: IrFunction, context: Context): IrFunction | null {
  if (fn.async || fn.generator || !readsFields(fn)) return null;
  const facts = factsOf(fn, context), reads = readsOf(fn.body, facts, context);
  const ids = [...reads].filter(([id, r]) => !context.done.has(id) && r.count >= MIN_READS && r.arms.size >= 2 && r.arms.size <= MAX_ARMS).sort((a, b) => b[1].count - a[1].count).map(([id]) => id);
  for (const id of ids) {
    context.done.add(id);
    for (const l of fn.locals) context.used.add(l.id);
    const before = context.added.length, body = splitList(fn.body, id, new Set(), fn, facts, context);
    if (body !== null) { const added = context.added.slice(before); return { ...fn, body, locals: [...fn.locals, ...added] }; }
  }
  return null;
}

/** `list` with the runs of statements that read value `id` split by its arms, or null when none is. `given`: the arms it cannot hold there. */
function splitList(list: IrStmt[], id: string, given: ReadonlySet<number>, fn: IrFunction, facts: Facts, context: Context): IrStmt[] | null {
  const type = facts.locals.get(id)!.type, arms = type.kind === "union" ? context.unions.get(type.unionId)!.arms : [];
  // The arms the value cannot hold here: what the tests around the list and before a statement rule out.
  let excluded = given;
  const without = (tags: ReadonlySet<number>): ReadonlySet<number> => tags.size === 0 ? excluded : new Set([...excluded, ...tags]);
  const readsIn = (region: readonly IrStmt[]): Reads => readsOf(region, facts, context).get(id) ?? { count: 0, arms: new Set() };
  const beyond = (s: IrStmt): ReadonlySet<number> => { const test = passedTest(s); return test === null ? excluded : without(ruledOut(test.cond, test.truth, id, arms)); };
  // A statement that declares the value somewhere in it (a loop over a list of them) is split inside, never around.
  const declares = (s: IrStmt): boolean => !everyStmt(s, { expr: () => true, stmt: (n) => n.kind !== "varDecl" || n.localId !== id });
  const each = list.map((s) => ({ reads: readsIn([s]).count, declares: s.kind === "varDecl" && s.localId === id, copyable: copyable([s]) && !declares(s) }));
  const out: IrStmt[] = [];
  let changed = false;
  for (let i = 0; i < list.length;) {
    const s = each[i]!;
    const past = list[i]!;
    if (s.reads === 0 || s.declares) {
      out.push(past); i++;
      excluded = beyond(past);
      continue;
    }
    // The run from this read to the last one that can be copied with it, shorter while the copies cost too much.
    let end = i;
    if (s.copyable) for (let j = i; j < list.length && each[j]!.copyable; j++) if (each[j]!.reads > 0) end = j + 1;
    let split: IrStmt[] | null = null;
    // Values computed from the reads (`const dx = a.x - b.x`) stay declared once where their readers fit in the copies too.
    const whole = extended(list, i, end, each);
    if (whole > end) { const region = list.slice(i, whole); split = splitRegion(region, id, readsIn(region), excluded, fn, facts, context); if (split !== null) end = whole; }
    // Half the run at a time: what is left of it is looked at next.
    for (; split === null && end > i; end = i + ((end - i) >> 1)) {
      while (each[end - 1]!.reads === 0) end--;
      const region = list.slice(i, end), reads = readsIn(region);
      if (reads.count < MIN_READS) break;
      if (region.length === 1 && narrower(list[i]!, readsIn, reads.count)) break;
      split = splitRegion(region, id, reads, excluded, fn, facts, context);
      if (split !== null) break;
    }
    if (split !== null) { out.push(...split); changed = true; i = end; continue; }
    const inner = mapStmtLists(past, (l, within) => splitList(l, id, within === null ? excluded : without(ruledOut(within.cond, within.truth, id, arms)), fn, facts, context));
    if (inner !== null) { out.push(inner); changed = true; } else out.push(past);
    excluded = beyond(past);
    i++;
  }
  return changed ? out : null;
}

/** The end of the run `list[from, to)` with the later statements that read locals it declares, when they can be copied; else `to`. */
function extended(list: readonly IrStmt[], from: number, to: number, each: readonly { copyable: boolean }[]): number {
  if (to <= from) return to;
  const declared = new Set<string>();
  let end = to;
  for (let i = from; i < end; i++) {
    if (!each[i]!.copyable) return to;
    everyStmt(list[i]!, { expr: () => true, stmt: (s) => { if (s.kind === "varDecl") declared.add(s.localId); return true; } });
    for (let j = list.length - 1; j >= end; j--) {
      const names = (n: IrExpr | IrStmt): boolean => !declared.has((n as { localId?: string }).localId ?? "");
      if (!everyStmt(list[j]!, { expr: names, stmt: names })) { end = j + 1; break; }
    }
  }
  return end;
}

/** Whether every read of a statement sits in one of its lists: the split belongs there. A loop is split around, not in. */
function narrower(s: IrStmt, readsIn: (region: readonly IrStmt[]) => Reads, count: number): boolean {
  if (s.kind === "if") return readsIn(s.then).count === count || (s.else_ !== null && readsIn(s.else_).count === count);
  return s.kind === "block" && readsIn(s.body).count === count;
}

/** A statement with its own statement lists rewritten, or null when none changed; an `if`'s lists with its condition. */
function mapStmtLists(s: IrStmt, list: (l: IrStmt[], within: { cond: IrExpr; truth: boolean } | null) => IrStmt[] | null): IrStmt | null {
  if (s.kind === "if") {
    const then = list(s.then, { cond: s.cond, truth: true }), else_ = s.else_ === null ? null : list(s.else_, { cond: s.cond, truth: false });
    return then === null && else_ === null ? null : { ...s, then: then ?? s.then, else_: else_ ?? s.else_ };
  }
  if (s.kind === "block" || s.kind === "for" || s.kind === "while" || s.kind === "doWhile" || s.kind === "forOf") {
    const body = list(s.body, null);
    return body === null ? null : { ...s, body };
  }
  return null;
}

/** The arms an `if` tests before anything else (`v is A || v is B`, and what follows `&&`), and the rest of its condition. */
function leadingTests(cond: IrExpr, id: string, unionId: string): { tags: Set<number>; rest: IrExpr | null } | null {
  const tagsOf = (e: IrExpr, into: Set<number>): boolean => {
    if (e.kind === "unionIsTag") { if (e.negated || e.unionId !== unionId || e.value.kind !== "varRef" || e.value.localId !== id) return false; into.add(e.tag); return true; }
    return e.kind === "logical" && e.op === "||" && tagsOf(e.left, into) && tagsOf(e.right, into);
  };
  const tags = new Set<number>();
  if (tagsOf(cond, tags)) return { tags, rest: null };
  if (cond.kind !== "logical" || cond.op !== "&&" || cond.type.kind !== "bool") return null;
  const left = leadingTests(cond.left, id, unionId);
  return left === null ? null : { tags: left.tags, rest: left.rest === null ? cond.right : { ...cond, left: left.rest } };
}

function splitRegion(given: IrStmt[], id: string, reads: Reads, excluded: ReadonlySet<number>, fn: IrFunction, facts: Facts, context: Context): IrStmt[] | null {
  const local = facts.locals.get(id)!;
  if (local.type.kind !== "union" || !copyable(given) || reads.count < MIN_READS || declaresCaptured(given, facts)) return null;
  const unionId = local.type.unionId, arms = context.unions.get(unionId)!.arms, loc = given[0]!.loc;
  let region = given, others: IrStmt[] | null = given, tags = [...reads.arms].filter((t) => !excluded.has(t));
  // `if (v is A || v is B && ...)`: the arms are the condition's own, and every other value takes the `else`.
  const only = given.length === 1 && given[0]!.kind === "if" ? given[0]! : null;
  const lead = only === null ? null : leadingTests(only.cond, id, unionId);
  if (only !== null && lead !== null && [...lead.tags].every((t) => reads.arms.has(t))) {
    tags = [...lead.tags].filter((t) => !excluded.has(t));
    others = only.else_ ?? [];
    region = lead.rest === null ? only.then : [{ ...only, cond: lead.rest }];
  } else if (arms.every((_, t) => reads.arms.has(t) || excluded.has(t))) others = null;
  if (tags.length < 2 || tags.length > MAX_ARMS) return null;
  // Class instances before records: a value a program computes with is an instance more often than a literal.
  tags.sort((a, b) => Number(arms[a]!.kind === "record") - Number(arms[b]!.kind === "record") || a - b);

  const before = context.added.length, ref = (): IrExpr => ({ kind: "varRef", localId: id, type: local.type, loc });
  const branches = tags.map((tag) => {
    const arm = arms[tag]!, binding = freshId(`${local.name}.is`, context);
    context.added.push({ id: binding, name: local.name, type: arm, mutable: false });
    const { copy, added, renames } = copyWithFreshLocals(fn.body, region, facts.locals, context.used, `$is${tag}`);
    context.added.push(...added);
    // The copy's own aliases of the value (`const t = v`), under their names in the copy.
    const aliases = new Map(facts.aliases);
    for (const [from, to] of renames) { const view = facts.aliases.get(from); if (view !== undefined) aliases.set(to, view); }
    const body = specialize(copy, id, tag, binding, arm, aliases, context);
    const bind: IrStmt = { kind: "varDecl", localId: binding, init: { kind: "unionNarrow", unionId, tag, value: ref(), type: arm, loc }, loc };
    return { tag, body: [bind, ...body] };
  });
  const growth = branches.reduce((n, b) => n + nodesOf(b.body) + 3, 0) + (others === null ? 0 : nodesOf(others)) - nodesOf(given);
  if (growth > Math.min(context.budget, reads.count * GROWTH_PER_READ * (1 + tags.length / 4))) { context.added.length = before; return null; }
  context.budget -= Math.max(growth, 0);
  let chain: IrStmt[] = others ?? branches.pop()!.body;
  for (const { tag, body } of branches.reverse())
    chain = [{ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc }, then: body, else_: chain.length > 0 ? chain : null, loc }];
  return chain;
}

/** Whether the statements declare a binding closures share: its box belongs to one declaration. */
function declaresCaptured(region: readonly IrStmt[], facts: Facts): boolean {
  return !region.every((s) => everyStmt(s, { expr: () => true, stmt: (n) => n.kind !== "varDecl" || (facts.locals.get(n.localId)?.boxed !== true && facts.locals.get(n.localId)?.tdz !== true) }));
}

function freshId(base: string, context: Context): string {
  let id: string;
  do id = `${base}${context.next++}`; while (context.used.has(id));
  context.used.add(id);
  return id;
}

/** The statements where value `root` holds arm `tag`: its fields read from `binding`, its tests answered. */
function specialize(stmts: IrStmt[], root: string, tag: number, binding: string, arm: IrType, aliases: Aliases, context: Context): IrStmt[] {
  /** The tag the value has in the union `e` is read as, when `e` is the value. */
  const tagIn = (e: IrExpr, unionId: string): number | null => {
    const view = viewOf(e, aliases, context);
    return view === null || view.root !== root || view.unionId !== unionId ? null : view.tags === null ? tag : view.tags.get(tag) ?? null;
  };
  const bound = (loc: IrExpr["loc"]): IrExpr => ({ kind: "varRef", localId: binding, type: arm, loc });
  const bool = (value: boolean, loc: IrExpr["loc"]): IrExpr => ({ kind: "boolLit", value, type: BOOL, loc });
  const expr = (given: IrExpr): IrExpr => {
    const e = mapExprChildren(given, expr, stmt);
    switch (e.kind) {
      case "unionDisc":
        if (tagIn(e.value, e.unionId) === null) return e;
        return arm.kind === "record" ? { kind: "recordGet", obj: bound(e.loc), shapeId: arm.shapeId, field: e.field, type: e.type, loc: e.loc }
          : arm.kind === "object" ? { kind: "fieldGet", obj: bound(e.loc), className: arm.className, field: e.field, type: e.type, loc: e.loc } : e;
      case "unionNarrow":
        return tagIn(e.value, e.unionId) === e.tag ? bound(e.loc) : e;
      case "unionIsTag": {
        const held = tagIn(e.value, e.unionId);
        return held === null ? e : bool((held === e.tag) !== e.negated, e.loc);
      }
      case "toBool":
        return e.operand.type.kind === "union" && tagIn(e.operand, e.operand.type.unionId) !== null && !isUnitType(arm) ? bool(true, e.loc) : e;
      default:
        return fold(e);
    }
  };
  const stmt = (given: IrStmt): IrStmt => {
    const s = mapStmtChildren(given, expr, stmt);
    if (s.kind !== "if") return s;
    const cond = boolOf(s.cond);
    return cond === null ? s : { kind: "block", body: cond ? s.then : s.else_ ?? [], loc: s.loc };
  };
  const kept = (view: View): boolean => view.root === root && (view.tags === null || view.tags.has(tag));
  return dropUnread(stmts.map(stmt), new Set([...aliases].filter(([, view]) => kept(view)).map(([id]) => id)));
}

/** Without the declarations of the value's own copies that nothing reads any more (a retag of an arm it passes on cannot throw). */
function dropUnread(stmts: IrStmt[], copies: ReadonlySet<string>): IrStmt[] {
  const read = new Set<string>();
  everyStmtList(stmts, { expr: (e) => { if (e.kind === "varRef") read.add(e.localId); return true; }, stmt: () => true });
  const dead = (s: IrStmt): boolean => s.kind === "varDecl" && copies.has(s.localId) && !read.has(s.localId);
  const lists = (l: IrStmt[]): IrStmt[] => l.filter((s) => !dead(s)).map(stmt);
  const expr = (given: IrExpr): IrExpr => {
    const e = mapExprChildren(given, expr, stmt);
    if (e.kind !== "seqExpr" || !e.stmts.some(dead)) return e;
    const rest = e.stmts.filter((s) => !dead(s));
    return rest.length > 0 ? { ...e, stmts: rest } : e.result;
  };
  const stmt = (given: IrStmt): IrStmt => {
    const s = mapStmtChildren(given, expr, stmt);
    if (s.kind === "if") return { ...s, then: s.then.filter((n) => !dead(n)), else_: s.else_ === null ? null : s.else_.filter((n) => !dead(n)) };
    if ((s.kind === "block" || s.kind === "for" || s.kind === "while" || s.kind === "doWhile" || s.kind === "forOf") && s.body.some(dead)) return { ...s, body: s.body.filter((n) => !dead(n)) };
    return s;
  };
  return lists(stmts);
}

function boolOf(e: IrExpr): boolean | null {
  return e.kind === "boolLit" ? e.value : null;
}

/** An expression over tests the copy answered. */
function fold(e: IrExpr): IrExpr {
  if (e.kind === "ternary") { const c = boolOf(e.cond); return c === null ? e : c ? e.then : e.else_; }
  if (e.kind === "logical" && e.type.kind === "bool") { const l = boolOf(e.left); return l === null ? e : (e.op === "&&") === l ? e.right : e.left; }
  if (e.kind === "unary" && e.op === "!") { const o = boolOf(e.operand); return o === null ? e : { kind: "boolLit", value: !o, type: BOOL, loc: e.loc }; }
  if (e.kind === "toBool" && e.operand.kind === "boolLit") return e.operand;
  return e;
}
