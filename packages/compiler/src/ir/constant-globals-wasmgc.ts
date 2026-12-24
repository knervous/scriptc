import type { IrExpr, IrFunction, IrGlobal, IrModule, IrStmt } from "./ir.js";
import { everyStmtList, transformStmtList } from "./traverse.js";

// Ported from upstream scriptc (vercel-labs/scriptc b552bc1354 "Read module constants as their literal values" and
// 6ee5463186 "Read module let/var bindings that only their declaration writes as constants"), without upstream's node
// index: the fork walks the bodies with traverse.ts. The fork spells upstream's `initFlag` as `tdzFlag`.

type Literal = (IrExpr & { kind: "numLit" }) | (IrExpr & { kind: "boolLit" });

/** Every node of every function body that names a binding: `visit(id, node)` for each write (a read is a `varRef`;
 * every other node with a `localId` writes it: assignments, declarations, loop bindings, updates; a catch binding
 * writes its `catchLocalId`), and `read(id, fn)` for each `varRef`. Erring toward a write only keeps a global as it is. */
function eachBinding(mod: IrModule, write: (id: string, node: IrExpr | IrStmt) => void, read?: (id: string, fn: IrFunction) => void): void {
  for (const fn of mod.functions) {
    const visit = (node: IrExpr | IrStmt): boolean => {
      const n = node as { kind: string; localId?: unknown; catchLocalId?: unknown };
      if (n.kind === "varRef") read?.((node as IrExpr & { kind: "varRef" }).localId, fn);
      else if (typeof n.localId === "string") write(n.localId, node);
      if (n.kind === "tryCatch" && typeof n.catchLocalId === "string") write(n.catchLocalId, node);
      return true;
    };
    everyStmtList(fn.body, { expr: visit, stmt: visit });
  }
}

/** Module `let`/`var` bindings that only their declaration writes become immutable globals.
 *
 * A source binding whose one write in the whole program is a top-level `assign` of a guarded, synchronous module
 * initializer holds that value for every later read, exactly like a `const`; reads that can run before the store
 * carry a TDZ sentinel or flag, and those globals are left alone. Marking the global immutable hands it to the
 * analyses that already serve `const` (constant folding below, the emitter's pure initializers, proven reads and
 * closure globals) without changing its storage or initialization order. Compiler-internal globals (init guards,
 * caches) have no source binding and are never touched. Library builds keep their globals: a host may reset or
 * observe them between entries. */
export function freezeInitOnlyGlobals(mod: IrModule): IrModule {
  if (mod.lib || !mod.globals?.length) return mod;
  const candidates = new Map<string, IrGlobal>();
  for (const g of mod.globals) if (g.mutable && g.source && g.tdz !== true && g.tdzFlag !== true) candidates.set(g.id, g);
  if (candidates.size === 0) return mod;
  for (const cls of mod.classes ?? []) for (const id of classCaptureIds(cls)) candidates.delete(id);
  for (const fn of mod.functions) for (const id of functionCaptureIds(fn)) candidates.delete(id);

  const writes = new Map<string, number>();
  eachBinding(mod, (id, node) => {
    if ((node as { kind: string }).kind === "closure") return;
    if (candidates.has(id)) writes.set(id, (writes.get(id) ?? 0) + 1);
  });
  for (const fn of mod.functions) {
    const visit = (node: IrExpr | IrStmt): boolean => {
      const n = node as { kind: string; captures?: unknown };
      if ((n.kind === "closure" || n.kind === "classRef") && Array.isArray(n.captures)) for (const id of n.captures) candidates.delete(id);
      return true;
    };
    everyStmtList(fn.body, { expr: visit, stmt: visit });
  }

  const frozen = new Set<string>();
  for (const fn of mod.functions) {
    if (!isGuardedInitializer(fn, mod)) continue;
    const readBefore = new Set<string>();
    const noteReads = (s: IrStmt): void => {
      everyStmtList([s], {
        stmt: () => true,
        expr: (e: IrExpr) => {
          if (e.kind === "varRef" && candidates.has(e.localId)) readBefore.add(e.localId);
          return true;
        },
      });
    };
    // Unlabeled blocks run unconditionally and in order, like the statements around them; a labeled block can
    // `break` past a write, and any other compound statement may skip or repeat one.
    const scan = (list: readonly IrStmt[]): void => {
      for (const s of list) {
        if (s.kind === "block" && !(s as { labels?: string[] }).labels?.length) {
          scan((s as IrStmt & { kind: "block" }).body);
          continue;
        }
        // The statement's own reads count first: `var X = X + 1` reads X before its store (stricter than upstream).
        noteReads(s);
        if (s.kind === "assign" && candidates.has(s.localId) && writes.get(s.localId) === 1 && !readBefore.has(s.localId)) frozen.add(s.localId);
      }
    };
    scan(fn.body);
  }
  if (frozen.size === 0) return mod;
  return { ...mod, globals: mod.globals.map(g => (frozen.has(g.id) ? { ...g, mutable: false } : g)) };
}

/** Module constants such as `const DOT = 0x2e` read as their literal.
 *
 * A module-level binding is a global the module initializer stores once; every other function loads it, which hides
 * the value from switch dispatch, integer ranges and Binaryen's and V8's constant folding. When the global is
 * immutable, has exactly one write in the program and that write stores a number or boolean literal (or a numeric
 * expression of literals, evaluated here), every read sees that literal: reads that could run before the store carry a
 * TDZ sentinel or flag, and those globals are left alone. The store stays, so namespace views and debuggers still find the value. Library builds keep their globals. */
export function foldConstantGlobals(mod: IrModule): IrModule {
  if (mod.lib || !mod.globals?.length) return mod;
  const candidates = new Set<string>();
  for (const g of mod.globals)
    if (!g.mutable && g.tdz !== true && g.tdzFlag !== true && (g.type.kind === "f64" || g.type.kind === "bool")) candidates.add(g.id);
  if (candidates.size === 0) return mod;

  const writes = new Map<string, number>(), values = new Map<string, Literal>();
  const readsByFunction = new Map<IrFunction, Set<string>>();
  eachBinding(
    mod,
    (id, node) => {
      if (!candidates.has(id)) return;
      writes.set(id, (writes.get(id) ?? 0) + 1);
      const n = node as { kind: string; value?: IrExpr; init?: IrExpr | null };
      const value = n.kind === "assign" ? n.value : n.kind === "varDecl" ? n.init : null;
      const literal = value ? constantLiteral(value) : null;
      if (literal) values.set(id, literal);
      else values.delete(id);
    },
    (id, fn) => {
      if (!candidates.has(id)) return;
      let set = readsByFunction.get(fn);
      if (!set) readsByFunction.set(fn, (set = new Set()));
      set.add(id);
    },
  );
  const constants = new Map<string, Literal>();
  for (const [id, value] of values) if (writes.get(id) === 1) constants.set(id, value);
  if (constants.size === 0) return mod;

  const transform = {
    expr: (e: IrExpr): IrExpr => {
      if (e.kind !== "varRef") return e;
      const value = constants.get(e.localId);
      return value ? ({ ...value, type: e.type, loc: e.loc } as IrExpr) : e;
    },
    stmt: (s: IrStmt): IrStmt => s,
  };
  let changed = false;
  const functions = mod.functions.map((fn): IrFunction => {
    const read = readsByFunction.get(fn);
    if (!read || ![...read].some(id => constants.has(id))) return fn;
    changed = true;
    return { ...fn, body: transformStmtList(fn.body, transform) };
  });
  return changed ? { ...mod, functions } : mod;
}

/** The fields of a constant object read as their literals: `const Op = { NONE: 0, MOVE: 41 } as const`, read as `Op.MOVE`.
 *
 * The object is a module constant's literal, stored once, with no read that could run before (as foldConstantGlobals asks), and the whole
 * program only ever reads fields of it (by name or by key): it is never stored, spread or written, and nothing but function bodies
 * names the global (a module namespace would hand the object out). A local that only its declaration writes may stand for it
 * (`const O = Op`), and a function may be given it whose parameter is only read in the same way (`Object.entries(Op)` is a call of
 * such a function). So no one can change it, and each read of a field that the literal gives a number, boolean or string literal is
 * that literal. The object itself stays for the reads by key. */
export function foldConstantRecords(mod: IrModule): IrModule {
  if (mod.lib || !mod.globals?.length) return mod;
  const candidates = new Map<string, Map<string, IrExpr> | null>();
  for (const g of mod.globals) if (!g.mutable && g.tdz !== true && g.tdzFlag !== true && g.type.kind === "record") candidates.set(g.id, null);
  if (candidates.size === 0) return mod;
  const elsewhere = (v: unknown): void => {
    if (typeof v === "string") { candidates.delete(v); return; }
    if (v === null || typeof v !== "object") return;
    for (const x of Array.isArray(v) ? v : Object.values(v)) elsewhere(x);
  };
  for (const [key, value] of Object.entries(mod)) if (key !== "functions" && key !== "globals") elsewhere(value);
  const readBy = new Map<IrFunction, Set<string>>();
  const aliases = new Map<IrFunction, Map<string, string>>();
  // `const A = Definitions` between two such constants: one object under two names, constant only if both are.
  const renames = new Map<string, string>(), rename = (id: string): string => { let at = id; for (let n = 0; n < 8 && renames.has(at); n++) at = renames.get(at)!; return at; };
  const onlyRead = readOnlyParameters(mod);
  const literalOf = (value: IrExpr): Map<string, IrExpr> | null => {
    if (value.kind !== "recordLit") return null;
    const fields = new Map<string, IrExpr>(), seen = new Set<string>();
    for (const f of value.fields) {
      const literal = seen.has(f.name) || f.overflow || f.drop ? null : f.value.kind === "strLit" ? f.value : constantLiteral(f.value);
      seen.add(f.name);
      if (literal) fields.set(f.name, literal); else fields.delete(f.name);
    }
    return fields;
  };
  for (const fn of mod.functions) {
    const reads = new Set<string>();
    // Per global, the references that only read it less the references there are (counted, not marked: one IR node may stand in two
    // places, `o.n += 1` reads and writes through the same reference).
    const balance = new Map<string, number>();
    const tally = (ref: IrExpr & { kind: "varRef" }, by: number): void => { const id = alias.get(ref.localId) ?? ref.localId; if (candidates.has(id)) balance.set(id, (balance.get(id) ?? 0) + by); };
    const name = (n: { localId?: unknown; catchLocalId?: unknown; captures?: unknown }): void => {
      for (const id of [n.localId, n.catchLocalId, ...(Array.isArray(n.captures) ? n.captures as unknown[] : [])]) if (typeof id === "string") candidates.delete(id);
    };
    for (const id of functionCaptureIds(fn)) candidates.delete(id);
    const alias = aliasesOf(fn, candidates);
    if (alias.size) aliases.set(fn, alias);
    everyStmtList(fn.body, {
      stmt: (s) => {
        if (s.kind === "varDecl" && s.init?.kind === "varRef" && alias.has(s.localId)) tally(s.init, 1);
        else if (s.kind === "assign" && candidates.has(s.localId)) {
          // (a second write drops it)
          if (s.value.kind === "varRef" && candidates.get(s.localId) === null && !renames.has(s.localId) && candidates.has(s.value.localId)) { renames.set(s.localId, s.value.localId); tally(s.value, 1); }
          else if (renames.has(s.localId)) candidates.delete(s.localId);
          else if (candidates.get(s.localId) === null) candidates.set(s.localId, literalOf(s.value) ?? new Map()); else candidates.delete(s.localId);
        } else name(s as never);
        return true;
      },
      expr: (e) => {
        if ((e.kind === "recordGet" || e.kind === "recordKeyGet") && e.obj.kind === "varRef") {
          const id = alias.get(e.obj.localId) ?? e.obj.localId;
          tally(e.obj, 1);
          if (e.kind === "recordGet" && candidates.has(id)) reads.add(id);
        } else if (e.kind === "varRef") tally(e, -1);
        else {
          name(e as never);
          if (e.kind === "call") e.args.forEach((a, i) => { if (a.kind === "varRef" && candidates.has(alias.get(a.localId) ?? a.localId) && onlyRead(e.callee, i)) tally(a, 1); });
        }
        return true;
      },
    });
    for (const [id, n] of balance) if (n !== 0) candidates.delete(id);
    if (reads.size) readBy.set(fn, reads);
  }
  for (const id of renames.keys()) {
    const of = rename(id);
    if (!candidates.has(id) || !candidates.has(of)) { candidates.delete(id); candidates.delete(of); }
  }
  for (const id of renames.keys()) if (candidates.has(id)) candidates.set(id, candidates.get(rename(id)) ?? null);
  const constants = new Map([...candidates].filter((c): c is [string, Map<string, IrExpr>] => c[1] !== null && c[1].size > 0));
  if (constants.size === 0) return mod;
  let changed = false, alias: Map<string, string> | undefined;
  const transform = {
    expr: (e: IrExpr): IrExpr => {
      if (e.kind !== "recordGet" || e.obj.kind !== "varRef") return e;
      const literal = constants.get(alias?.get(e.obj.localId) ?? e.obj.localId)?.get(e.field);
      return literal && literal.type.kind === e.type.kind ? ({ ...literal, type: e.type, loc: e.loc } as IrExpr) : e;
    },
    stmt: (s: IrStmt): IrStmt => s,
  };
  const functions = mod.functions.map((fn): IrFunction => {
    if (![...readBy.get(fn) ?? []].some((id) => constants.has(id))) return fn;
    changed = true;
    alias = aliases.get(fn);
    return { ...fn, body: transformStmtList(fn.body, transform) };
  });
  return changed ? { ...mod, functions } : mod;
}

/** The locals of `fn` that only their declaration writes, from one of `globals` as it stands (`const O = Op`), and that no
 * closure captures: each to its global. */
function aliasesOf(fn: IrFunction, globals: ReadonlyMap<string, unknown>): Map<string, string> {
  const out = new Map<string, string>(), writes = new Map<string, number>(), captured = new Set<string>();
  const seen = (n: { kind: string; localId?: unknown; catchLocalId?: unknown; captures?: unknown }): boolean => {
    for (const id of [n.kind === "varRef" ? undefined : n.localId, n.catchLocalId]) if (typeof id === "string") writes.set(id, (writes.get(id) ?? 0) + 1);
    if (Array.isArray(n.captures)) for (const id of n.captures as unknown[]) if (typeof id === "string") captured.add(id);
    return true;
  };
  everyStmtList(fn.body, { expr: (e) => seen(e as never), stmt: (s) => {
    if (s.kind === "varDecl" && s.init?.kind === "varRef" && globals.has(s.init.localId)) out.set(s.localId, s.init.localId);
    return seen(s as never);
  } });
  const boxed = new Set(fn.locals.filter((l) => l.boxed || l.tdz).map((l) => l.id));
  for (const id of [...out.keys()]) if (writes.get(id) !== 1 || captured.has(id) || boxed.has(id)) out.delete(id);
  return out;
}

/** Whether argument `index` of a direct call of `name` is only read: the parameter is used as the receiver of field and key
 * reads, or handed on to such a parameter, and nothing writes or captures it. */
function readOnlyParameters(mod: IrModule): (name: string, index: number) => boolean {
  const functions = new Map(mod.functions.map((f) => [f.name, f])), known = new Map<string, boolean>();
  const only = (name: string, index: number): boolean => {
    const key = `${index} ${name}`, was = known.get(key);
    if (was !== undefined) return was;
    const fn = functions.get(name), id = fn?.params[index]?.localId;
    if (!fn || id === undefined || fn.async || fn.generator || functionCaptureIds(fn).includes(id)) { known.set(key, false); return false; }
    known.set(key, false); // (one that hands the argument back to itself is not worth following)
    // (counted, as in foldConstantRecords)
    let ok = true, balance = 0;
    const tally = (e: IrExpr, by: number): void => { if (e.kind === "varRef" && e.localId === id) balance += by; };
    const visit = (n: { kind: string; localId?: unknown; catchLocalId?: unknown; captures?: unknown }): boolean => {
      if (n.localId === id || n.catchLocalId === id || (Array.isArray(n.captures) && (n.captures as unknown[]).includes(id))) ok = false;
      return ok;
    };
    everyStmtList(fn.body, { stmt: (s) => {
      // `if (record.hasSrc(p)) return Object.entries(<the page's own object>)`: a literal of the program's stands for no page object.
      if (s.kind === "if" && s.cond.kind === "libCall" && s.cond.fn === "record.hasSrc" && s.cond.args[0]?.kind === "varRef" && s.cond.args[0].localId === id) {
        tally(s.cond.args[0], 1);
        everyStmtList(s.then, { stmt: () => true, expr: (e) => {
          tally(e, 1);
          // (what the walk below allows by itself is not allowed twice)
          if ((e.kind === "recordGet" || e.kind === "recordKeyGet") && e.obj.kind === "varRef") tally(e.obj, -1);
          if (e.kind === "call") e.args.forEach((a, i) => { if (a.kind === "varRef" && a.localId === id && only(e.callee, i)) tally(a, -1); });
          return true;
        } });
      }
      return visit(s as never);
    }, expr: (e) => {
      if ((e.kind === "recordGet" || e.kind === "recordKeyGet") && e.obj.kind === "varRef") tally(e.obj, 1);
      if (e.kind === "call") e.args.forEach((a, i) => { if (a.kind === "varRef" && a.localId === id && only(e.callee, i)) tally(a, 1); });
      if (e.kind !== "varRef") return visit(e as never);
      tally(e, -1);
      return true;
    } });
    ok = ok && balance === 0;
    known.set(key, ok);
    return ok;
  };
  return only;
}

/** The literal a number or boolean expression of literals evaluates to (`0x9e3779b1 | 0`, `-1 >>> 0`, `1 << 20`), or
 * null. The compiler evaluates it with JavaScript's own operators on the same numbers, so the literal is exactly the
 * value the module initializer computes (a NaN result is not folded: its bits are the engine's). */
function constantLiteral(e: IrExpr): Literal | null {
  if (e.kind === "numLit" || e.kind === "boolLit") return e;
  // A NaN keeps its expression: the bits a folded NaN stores are the engine's to choose (tests/strict-nan pins them).
  const n = constantNumber(e);
  return n === null || n !== n ? null : ({ kind: "numLit", value: n, type: e.type, loc: e.loc } as Literal);
}
function constantNumber(e: IrExpr, depth = 0): number | null {
  if (depth > 16 || e.type.kind !== "f64") return null;
  if (e.kind === "numLit") return e.value;
  if (e.kind === "unary") {
    const x = constantNumber(e.operand, depth + 1);
    if (x === null) return null;
    return e.op === "-" ? -x : e.op === "~" ? ~x : null;
  }
  if (e.kind !== "bin") return null;
  const a = constantNumber(e.left, depth + 1), b = constantNumber(e.right, depth + 1);
  if (a === null || b === null) return null;
  switch (e.op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return a / b;
    case "%": return a % b;
    case "|": return a | b;
    case "&": return a & b;
    case "^": return a ^ b;
    case "<<": return a << b;
    case ">>": return a >> b;
    case ">>>": return a >>> b;
    default: return null;
  }
}

/** `if (loaded) return; loaded = true; ...`: a synchronous module initializer that runs its body at most once, whose
 * guard only it writes. */
function isGuardedInitializer(fn: IrFunction, mod: IrModule): boolean {
  if (fn.async || fn.generator || functionCaptureIds(fn).length) return false;
  const check = fn.body[0], set = fn.body[1];
  if (
    check?.kind !== "if" ||
    check.cond.kind !== "varRef" ||
    (check.else_ !== null && check.else_ !== undefined && check.else_.length !== 0) ||
    check.then.length !== 1 ||
    check.then[0]?.kind !== "return" ||
    check.then[0].value !== null ||
    set?.kind !== "assign" ||
    set.localId !== check.cond.localId ||
    set.value.kind !== "boolLit" ||
    !set.value.value
  )
    return false;
  const guard = mod.globals?.find(g => g.id === set.localId);
  return guard?.type.kind === "bool" && guard.tdz !== true;
}

function functionCaptureIds(fn: IrFunction): string[] {
  const f = fn as { captures?: { localId: string }[]; classCaptures?: { localId: string }[] };
  return [...(f.captures ?? []), ...(f.classCaptures ?? [])].map(c => c.localId);
}

function classCaptureIds(cls: unknown): string[] {
  const c = cls as { localCaptures?: { localId: string }[] };
  return (c.localCaptures ?? []).map(x => x.localId);
}
