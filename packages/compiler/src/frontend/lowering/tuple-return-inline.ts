/* Scalar replacement of a fresh tuple destructured at once.
 *
 *   const [a, b, c, d] = f(x, y, z);   // f: decls, then `return [e0, e1, e2, e3]`
 *
 * over a dyn source lowers to a call that builds an array literal (one box per number element), a pack of its first
 * positions (dynIterN: a second array), and one index read per binding. When f is a plain module function whose body
 * is only declarations followed by one array-literal return, this pass evaluates f's body in the caller instead: its
 * arguments into temps (in order), its declarations under fresh locals, its elements into locals of their own types,
 * and each binding reads its element directly. The array literal is never built, so no iterator can observe it.
 *
 * Exact only while the array iteration protocol is the engine's own: a page could replace
 * Array.prototype[Symbol.iterator]. Each site therefore tests that first (dyn.isPristineArrayIterable of an empty
 * literal, which the emitter answers without allocating) and otherwise builds the literal from the same element
 * values and runs the original pack and reads.
 *
 * Runs on lowered functions before class dispatch rewrites their index reads. Only the frontend-lowered statement
 * shape `varDecl %destr = call f(...)`, `varDecl %dpack = dynIterN(...)` is recognized; anything else is left alone. */
import type { IrExpr, IrFunction, IrLocal, IrStmt, IrType } from "../../ir/ir.js";
import { everyStmtList, transformExpr, transformStmtList } from "../../ir/traverse.js";

const MAX_INLINE_NODES = 400;
const DYN: IrType = { kind: "dyn" };
const BOOL: IrType = { kind: "bool" };

interface TupleFn {
  fn: IrFunction;
  decls: (IrStmt & { kind: "varDecl" })[];
  elems: IrExpr[];
  /** A typed array literal (`number[]`): the callee was typed, and its callers read the array through safe index reads. */
  typed: boolean;
}

function tupleShape(fn: IrFunction): TupleFn | null {
  if (fn.async || fn.generator || fn.captures !== undefined || fn.classCaptures?.length || fn.paramModes !== undefined) return null;
  if (fn.locals.some((l) => l.boxed || l.tdz)) return null;
  const body = fn.body;
  if (body.length === 0) return null;
  const last = body[body.length - 1]!;
  if (last.kind !== "return" || !last.value) return null;
  const lit = last.value;
  const typed = lit.kind === "arrayLit" && !lit.spreads?.length && lit.type.kind === "array";
  if ((lit.kind !== "dynArrLit" && !typed) || (lit as { elems: IrExpr[] }).elems.length === 0) return null;
  const decls: (IrStmt & { kind: "varDecl" })[] = [];
  for (let i = 0; i < body.length - 1; i++) {
    const s = body[i]!;
    if (s.kind !== "varDecl" || s.init === null) return null;
    decls.push(s);
  }
  let nodes = 0, ok = true;
  everyStmtList(body, {
    expr: (e) => {
      nodes++;
      // No receiver, arguments object, closure, suspension or nested statement lists.
      if (e.kind === "closure" || e.kind === "seqExpr" || e.kind === "awaitExpr" || e.kind === "awaitUnionExpr" || e.kind === "yieldExpr") ok = false;
      if (e.kind === "libCall" && (e.fn === "dyn.this" || e.fn === "dyn.generatorThis" || e.fn.startsWith("dyn.arguments"))) ok = false;
      return ok && nodes <= MAX_INLINE_NODES;
    },
    stmt: () => { nodes++; return ok && nodes <= MAX_INLINE_NODES; },
  });
  if (!ok || nodes > MAX_INLINE_NODES) return null;
  if (JSON.stringify(fn.body).includes('"arguments')) return null;
  return { fn, decls, elems: (lit as { elems: IrExpr[] }).elems, typed };
}

const sameType = (a: IrType, b: IrType): boolean => JSON.stringify(a) === JSON.stringify(b);

function countRefs(stmts: IrStmt[], id: string): number {
  let n = 0;
  everyStmtList(stmts, {
    expr: (e) => { if (e.kind === "varRef" && e.localId === id) n++; return true; },
    stmt: (s) => { if ((s.kind === "assign" || s.kind === "varDecl") && s.localId === id) n += 1000; return true; },
  });
  return n;
}

const keyIndex = (e: IrExpr, pack: string): number => {
  if (e.kind === "libCall" && e.fn === "dyn.arrAt" && e.args[0]!.kind === "varRef" && e.args[0]!.localId === pack && e.args[1]!.kind === "numLit") return e.args[1]!.value;
  if (e.kind !== "dynKeyGet" || e.key.kind !== "strLit" || e.value.kind !== "varRef" || e.value.localId !== pack) return -1;
  const k = e.key.value;
  return /^(0|[1-9][0-9]?)$/.test(k) ? Number(k) : -1;
};

/** A safe index read of `arr` at a constant position (lower-containers.ts lowerSafeIndexRead's helper call). */
const safeIndex = (e: IrExpr, arr: string): number => {
  if (e.kind !== "call" || !e.callee.startsWith("%arr.idxOr.") || e.args.length !== 2) return -1;
  const [a, k] = e.args;
  if (a!.kind !== "varRef" || a!.localId !== arr || k!.kind !== "numLit" || !Number.isInteger(k!.value) || k!.value < 0) return -1;
  return k!.value;
};

export class TupleReturnInliner {
  private done = new WeakSet<IrFunction>();
  private shapes = new Map<string, TupleFn | null>();
  private counter = 0;
  sites = 0;

  /** `armTag(unionId, arm)`: the union's tag of an arm (the lowerer's registry). */
  constructor(private readonly armTag: (unionId: string, arm: IrType) => number) {}

  process(functions: readonly IrFunction[]): void {
    const byName = new Map<string, IrFunction>();
    for (const f of functions) byName.set(f.name, f);
    for (const f of functions) {
      if (this.done.has(f)) continue;
      this.done.add(f);
      const locals = new Map(f.locals.map((l) => [l.id, l]));
      const added: IrLocal[] = [];
      const visitList = (list: IrStmt[]): IrStmt[] => {
        for (let i = 0; i < list.length; i++) {
          const rewritten = this.site(list, i, byName, locals, added);
          // The rest of the list is rewritten with the site; later sites of the list are found on the next pass.
          if (rewritten) return visitList([...list.slice(0, i), ...rewritten]);
        }
        // Nested statement lists.
        let changed = false;
        const out = list.map((s) => { const n = this.nested(s, visitList); if (n !== s) changed = true; return n; });
        return changed ? out : list;
      };
      const body = visitList(f.body);
      if (body !== f.body) f.body = body;
      if (added.length) f.locals.push(...added);
    }
  }

  private nested(s: IrStmt, visit: (list: IrStmt[]) => IrStmt[]): IrStmt {
    switch (s.kind) {
      case "if": { const t = visit(s.then), e = s.else_ ? visit(s.else_) : null; return t === s.then && e === s.else_ ? s : { ...s, then: t, else_: e }; }
      case "block": case "while": case "doWhile": case "for": case "forOf": { const b = visit(s.body); return b === s.body ? s : { ...s, body: b } as IrStmt; }
      case "tryCatch": { const t = visit(s.tryBody); return t === s.tryBody ? s : { ...s, tryBody: t }; }
      default: return s;
    }
  }

  private shapeOf(name: string, byName: Map<string, IrFunction>): TupleFn | null {
    if (this.shapes.has(name)) return this.shapes.get(name)!;
    const fn = byName.get(name);
    if (!fn) return null; // not lowered yet: ask again later
    const shape = tupleShape(fn);
    this.shapes.set(name, shape);
    return shape;
  }

  /** The callee's body in the caller: its arguments into temps (in order), its declarations under fresh locals, and
   * each element in a local of its own type (a boxed number's number). Answers the statements and each element's read. */
  private inline(shape: TupleFn, args: IrExpr[], loc: IrStmt["loc"], locals: Map<string, IrLocal>, added: IrLocal[]): { stmts: IrStmt[]; elems: { ref: () => IrExpr; boxed: boolean; type: IrType }[] } {
    const n = this.counter++;
    const rename = new Map<string, string>();
    const declare = (id: string, type: IrType, name: string, mutable: boolean): string => {
      const local: IrLocal = { id, name, type, mutable };
      added.push(local); locals.set(id, local);
      return id;
    };
    for (const p of shape.fn.params) rename.set(p.localId, declare(`${p.localId}%tuple${n}`, p.type, p.name, true));
    for (const l of shape.fn.locals) if (!rename.has(l.id)) rename.set(l.id, declare(`${l.id}%tuple${n}`, l.type, l.name, true));
    const copy = (e: IrExpr): IrExpr => transformExpr(structuredClone(e), {
      expr: (x) => x.kind === "varRef" && rename.has(x.localId) ? { ...x, localId: rename.get(x.localId)! } : x,
      stmt: (x) => x,
    });
    const stmts: IrStmt[] = [];
    shape.fn.params.forEach((p, k) => stmts.push({ kind: "varDecl", localId: rename.get(p.localId)!, init: args[k]!, loc }));
    for (const d of shape.decls) stmts.push({ kind: "varDecl", localId: rename.get(d.localId)!, init: copy(d.init!), loc: d.loc });
    const elems = shape.elems.map((e, k) => {
      const boxed = e.kind === "dynFrom";
      const inner = e.kind === "dynFrom" ? e.value : e;
      const id = declare(`%tupleElem${k}%tuple${n}`, inner.type, `tupleElem${k}`, false);
      stmts.push({ kind: "varDecl", localId: id, init: copy(inner), loc });
      const ref = (): IrExpr => ({ kind: "varRef", localId: id, type: inner.type, loc });
      return { ref: (): IrExpr => (boxed ? { kind: "dynFrom", value: ref(), type: DYN, loc } : ref()), boxed, type: inner.type };
    });
    return { stmts, elems };
  }

  /** The site at list[i], rewritten together with the rest of the list (whose element reads it replaces), or null. */
  private site(list: IrStmt[], i: number, byName: Map<string, IrFunction>, locals: Map<string, IrLocal>, added: IrLocal[]): IrStmt[] | null {
    const s0 = list[i]!;
    if (s0.kind !== "varDecl" || !s0.localId.startsWith("%destr") || s0.init?.kind !== "call") return null;
    const call = s0.init;
    const tmp = locals.get(s0.localId);
    if (!tmp || tmp.boxed) return null;
    const shape = this.shapeOf(call.callee, byName);
    if (!shape || call.args.length !== shape.fn.params.length) return null;
    if (call.args.some((a, k) => !sameType(a.type, shape.fn.params[k]!.type))) return null;
    return shape.typed ? this.typedSite(list, i, shape, locals, added) : this.dynSite(list, i, shape, locals, added);
  }

  /** `const [a, b] = f()` over a typed array: safe index reads of the temp, at positions the literal holds. */
  private typedSite(list: IrStmt[], i: number, shape: TupleFn, locals: Map<string, IrLocal>, added: IrLocal[]): IrStmt[] | null {
    const s0 = list[i]! as IrStmt & { kind: "varDecl" };
    const call = s0.init as IrExpr & { kind: "call" };
    if (!sameType(locals.get(s0.localId)!.type, shape.fn.returnType)) return null;
    const rest = list.slice(i + 1);
    let reads = 0, ok = true;
    everyStmtList(rest, { expr: (e) => { const k = safeIndex(e, s0.localId); if (k >= 0) { if (k < shape.elems.length && this.readable(e.type, shape.elems[k]!.type)) reads++; else ok = false; } return true; }, stmt: () => true });
    if (!ok || reads === 0 || countRefs(rest, s0.localId) !== reads) return null;
    const { stmts, elems } = this.inline(shape, call.args, s0.loc, locals, added);
    const replaced = transformStmtList(rest, {
      expr: (x) => {
        const k = safeIndex(x, s0.localId);
        if (k < 0) return x;
        const el = elems[k]!, ref = el.ref();
        if (sameType(x.type, el.type)) return ref;
        const unionId = (x.type as IrType & { kind: "union" }).unionId;
        return { kind: "unionWrap", unionId, tag: this.armTag(unionId, el.type), value: ref, type: x.type, loc: x.loc } as IrExpr;
      },
      stmt: (x) => x,
    });
    this.sites++;
    return [...stmts, ...replaced];
  }

  /** Whether an element of type `elem` can answer a read of type `read`: the same type, or an arm of its union. */
  private readable(read: IrType, elem: IrType): boolean {
    if (sameType(read, elem)) return true;
    if (read.kind !== "union") return false;
    try { return this.armTag(read.unionId, elem) >= 0; } catch { return false; }
  }

  /** `const [a, b] = f()` over a dyn value: a dynIterN pack read at constant keys. */
  private dynSite(list: IrStmt[], i: number, shape: TupleFn, locals: Map<string, IrLocal>, added: IrLocal[]): IrStmt[] | null {
    const s0 = list[i]! as IrStmt & { kind: "varDecl" }, s1 = list[i + 1];
    const call = s0.init as IrExpr & { kind: "call" };
    if (s1?.kind !== "varDecl" || !s1.localId.startsWith("%dpack") || s1.init?.kind !== "dynIterN") return null;
    const iterN = s1.init, pack = locals.get(s1.localId);
    if (!pack || pack.boxed || locals.get(s0.localId)!.type.kind !== "dyn" || pack.type.kind !== "dyn") return null;
    if (iterN.count > shape.elems.length) return null;
    const rest = list.slice(i + 2);
    if (countRefs([s1], s0.localId) !== 1 || countRefs(rest, s0.localId) !== 0) return null;
    // The pack is read only at constant positions it holds.
    let reads = 0;
    everyStmtList(rest, { expr: (e) => { const k = keyIndex(e, s1.localId); if (k >= 0 && k < iterN.count) reads++; return true; }, stmt: () => true });
    if (reads === 0 || countRefs(rest, s1.localId) !== reads) return null;
    const loc = s0.loc;
    const { stmts: out, elems } = this.inline(shape, call.args, loc, locals, added);
    const flag = `%tuplePristine%tuple${this.counter - 1}`;
    const flagLocal: IrLocal = { id: flag, name: "tuplePristine", type: BOOL, mutable: false };
    added.push(flagLocal); locals.set(flag, flagLocal);
    out.push({ kind: "varDecl", localId: flag, init: { kind: "libCall", fn: "dyn.isPristineArrayIterable", args: [{ kind: "dynArrLit", elems: [], type: DYN, loc }], type: BOOL, loc }, loc });
    const flagRef = (): IrExpr => ({ kind: "varRef", localId: flag, type: BOOL, loc });
    const undef = (): IrExpr => ({ kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc } as IrExpr, type: DYN, loc });
    // The fallback: the literal from the same values, then the original pack.
    out.push({ kind: "varDecl", localId: s0.localId, init: { kind: "ternary", cond: flagRef(), then: undef(), else_: { kind: "dynArrLit", elems: elems.map((r) => r.ref()), type: DYN, loc }, type: DYN, loc } as IrExpr, loc });
    out.push({ kind: "varDecl", localId: s1.localId, init: { kind: "ternary", cond: flagRef(), then: undef(), else_: iterN, type: DYN, loc } as IrExpr, loc: s1.loc });
    // The rewrite descends into a replacement's children: the fallback read (kept as it was) is not replaced again.
    const kept = new WeakSet<IrExpr>();
    const replaced = transformStmtList(rest, {
      expr: (x) => {
        const k = keyIndex(x, s1.localId);
        if (k < 0 || k >= iterN.count || kept.has(x)) return x;
        kept.add(x);
        return { kind: "ternary", cond: flagRef(), then: elems[k]!.ref(), else_: x, type: DYN, loc: x.loc } as IrExpr;
      },
      stmt: (x) => x,
    });
    this.sites++;
    return [...out, ...replaced];
  }
}
