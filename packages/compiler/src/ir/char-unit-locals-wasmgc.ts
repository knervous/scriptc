/** Character locals held as their code unit (ported from upstream scriptc 93d2797bac, ir/char-unit-locals.ts).
 *
 * `const c = s[i]` (or `s.charAt(i)`) followed only by tests such as `c === " "`, `c >= "a" && c <= "z"` or
 * `switch (c) { case "x": ... }` against literals of one UTF-16 code unit builds a one-character string and compares
 * strings (the WasmGC emitter's stringEq / strCompare), though every answer follows from the code unit. Such a local
 * holds `s.charCodeAt(i)` instead, and each test compares numbers:
 * - a one-unit string compares as its unit. The fork's ordinary string order is code-point order, which for two
 *   strings of at most one unit each is the unit order (a lone surrogate's code point is its unit);
 * - charAt reads "" for an index out of range, and charCodeAt reads NaN. "" equals no one-unit literal and is below
 *   each, while NaN equals no unit and fails every ordered comparison, so `c < "x"` becomes `!(c >= 120)`. (The
 *   fork lowers a `string`-typed `s[i]` to charAt, so an out-of-range `s[i]` already reads "" there, not undefined;
 *   the rewrite keeps that. A `string | undefined` read lowers to a union and is not a candidate.)
 *
 * Only immutable unboxed string locals qualify, with one declaration whose initializer is a one-argument charAt, and
 * with no other mention of the local: any string anywhere in the body equal to its id that is not one of the
 * understood forms keeps it a string. */
import { BOOL, F64, type IrExpr, type IrFunction, type IrModule, type IrStmt } from "./ir.js";
import { mapExprChildren, mapStmtChildren } from "./traverse.js";

type UnitUse = IrExpr & { kind: "strEq" | "strCmp" };

export function holdCharLocalsAsUnits(mod: IrModule): IrModule {
  let changed = false;
  const functions = mod.functions.map((fn) => {
    const next = rewriteOptionalFunction(rewriteFunction(fn));
    if (next !== fn) changed = true;
    return next;
  });
  return changed ? { ...mod, functions } : mod;
}

function rewriteFunction(fn: IrFunction): IrFunction {
  const candidates = new Set(fn.locals.filter((l) => !l.mutable && !l.boxed && !l.tdz && l.type.kind === "string").map((l) => l.id));
  for (const p of fn.params) candidates.delete(p.localId);
  for (const p of fn.captures ?? []) candidates.delete(p.localId);
  if (candidates.size === 0) return fn;
  // Every mention of a candidate, in any field, against the mentions the rewrite understands.
  const mentions = new Map<string, number>();
  const understood = new Map<string, number>();
  const declarations = new Map<string, number>();
  const note = (map: Map<string, number>, id: string): void => { map.set(id, (map.get(id) ?? 0) + 1); };
  const count = (value: unknown): void => {
    if (typeof value === "string") {
      if (candidates.has(value)) note(mentions, value);
    } else if (Array.isArray(value)) {
      for (const item of value) count(item);
    } else if (value !== null && typeof value === "object") {
      const node = value as Record<string, unknown>;
      const id = understoodMention(node);
      if (id !== null && candidates.has(id)) {
        note(understood, id);
        if (node["kind"] === "varDecl") note(declarations, id);
      }
      for (const key in node) if (key !== "loc") count(node[key]);
    }
  };
  count(fn.body);
  const held = new Set<string>();
  for (const id of candidates)
    if (declarations.get(id) === 1 && (mentions.get(id) ?? 0) > 0 && mentions.get(id) === understood.get(id)) held.add(id);
  if (held.size === 0) return fn;

  const unitRef = (id: string, loc: IrExpr["loc"]): IrExpr => ({ kind: "varRef", localId: id, type: F64, loc });
  const rewriteExpr = (e: IrExpr): IrExpr => {
    if (e.kind === "strEq" || e.kind === "strCmp") {
      const use = unitUse(e);
      if (use && held.has(use.id)) {
        const code: IrExpr = { kind: "numLit", value: use.code, type: F64, loc: e.loc };
        const c = unitRef(use.id, e.loc);
        if (e.kind === "strEq") return { kind: "bin", op: e.negated ? "!==" : "===", left: c, right: code, type: BOOL, loc: e.loc };
        // The comparison with the local on the left.
        const op = use.left ? e.op : ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" } as const)[e.op];
        if (op === ">" || op === ">=") return { kind: "bin", op, left: c, right: code, type: BOOL, loc: e.loc };
        // `c < x` holds for "" (NaN) too: the negation of the unordered-false `c >= x`.
        const negation: IrExpr = { kind: "bin", op: op === "<" ? ">=" : ">", left: c, right: code, type: BOOL, loc: e.loc };
        return { kind: "unary", op: "!", operand: negation, type: BOOL, loc: e.loc };
      }
    }
    return mapExprChildren(e, rewriteExpr, rewriteStmt);
  };
  const rewriteStmt = (s: IrStmt): IrStmt => {
    if (s.kind === "varDecl" && held.has(s.localId) && s.init?.kind === "strIntrinsic")
      return { ...s, init: { ...s.init, method: "charCodeAt", receiver: rewriteExpr(s.init.receiver), args: s.init.args.map(rewriteExpr), type: F64 } };
    if (s.kind === "switch" && s.disc.kind === "varRef" && held.has(s.disc.localId))
      return {
        ...s,
        disc: unitRef(s.disc.localId, s.disc.loc),
        cases: s.cases.map((c) => ({
          ...c,
          test: c.test?.kind === "strLit" ? { kind: "numLit", value: c.test.value.charCodeAt(0), type: F64, loc: c.test.loc } : c.test,
          body: c.body.map(rewriteStmt),
        })),
      };
    return mapStmtChildren(s, rewriteExpr, rewriteStmt);
  };
  return { ...fn, body: fn.body.map(rewriteStmt), locals: fn.locals.map((l) => (held.has(l.id) ? { ...l, type: F64 } : l)) };
}

/** The local a node mentions in a form the rewrite handles: the declaration from a one-argument charAt, a one-unit
 * test, or a switch over one-unit cases. */
function understoodMention(node: Record<string, unknown>): string | null {
  const n = node as unknown as IrExpr | IrStmt;
  if (n.kind === "varDecl") return n.init && n.init.kind === "strIntrinsic" && n.init.method === "charAt" && n.init.args.length === 1 ? n.localId : null;
  if (n.kind === "strEq" || n.kind === "strCmp") return unitUse(n)?.id ?? null;
  if (n.kind === "switch") {
    if (n.disc.kind !== "varRef") return null;
    if (!n.cases.some((c) => c.test !== null)) return null;
    const units = n.cases.every((c) => c.test === null || (c.test.kind === "strLit" && c.test.value.length === 1));
    return units ? n.disc.localId : null;
  }
  return null;
}

/** A test between a local and a literal of one code unit. */
function unitUse(e: UnitUse): { id: string; code: number; left: boolean } | null {
  const literalRight = e.right.kind === "strLit";
  const literal = literalRight ? e.right : e.left;
  const other = literalRight ? e.left : e.right;
  if (literal.kind !== "strLit" || literal.value.length !== 1 || other.kind !== "varRef") return null;
  return { id: other.localId, code: literal.value.charCodeAt(0), left: literalRight };
}

/** The same for a `string | undefined` character local (experimentalUndefinedSlots lowers a `string`-typed `s[i]` to
 * JavaScript's value: undefined past the end, at a negative, fractional or NaN index). `const c = s[i]` used only in
 * `c === "x"` / `c !== "x"` (unionEq), ordered tests against a one-unit literal (dyn.compare) and `c === undefined`
 * holds `str.unitAt(s, i)`: the code unit, or NaN where `s[i]` is undefined. NaN equals no unit and fails every
 * ordered test, as undefined does in JavaScript (`undefined < "x"` and `undefined >= "x"` are both false: the
 * comparison converts both sides to numbers, and undefined is NaN). A literal of two or more units keeps the local a
 * union (the general path). */
type OptionalRead = { s: IrExpr; i: IrExpr; undefTag: number; unionId: string };

/** `s[i]` as experimentalUndefinedSlots lowers it: the string and index in hidden locals, then the in-range test
 * choosing charAt (wrapped as the union's string arm) or undefined. */
function optionalRead(init: IrExpr | null | undefined): OptionalRead | null {
  if (!init || init.kind !== "seqExpr" || init.stmts.length !== 2) return null;
  const [a, b] = init.stmts;
  if (a?.kind !== "varDecl" || b?.kind !== "varDecl" || !a.init || !b.init) return null;
  const r = init.result;
  if (r.kind !== "ternary" || r.then.kind !== "unionWrap" || r.else_.kind !== "unionWrap" || r.then.unionId !== r.else_.unionId) return null;
  const read = r.then.value;
  if (read.kind !== "strIntrinsic" || read.method !== "charAt" || read.args.length !== 1) return null;
  if (read.receiver.kind !== "varRef" || read.receiver.localId !== a.localId) return null;
  if (read.args[0]!.kind !== "varRef" || read.args[0]!.localId !== b.localId) return null;
  if (r.else_.value.kind !== "unitLit" || r.else_.value.unit !== "undefined") return null;
  return { s: a.init, i: b.init, undefTag: r.else_.tag, unionId: r.then.unionId };
}

const ORDERED = new Set(["<", "<=", ">", ">="]);
/** A switch case test of one code unit (a bare literal, or the literal as the union's string arm): its code. */
const unitCaseCode = (t: IrExpr): number | null => {
  const lit = t.kind === "unionWrap" ? t.value : t;
  return lit?.kind === "strLit" && lit.value.length === 1 ? lit.value.charCodeAt(0) : null;
};
/** A one-unit literal as the union's string arm, or as a bare literal under dynFrom. */
const unitLiteral = (e: IrExpr): number | null => {
  const lit = e.kind === "unionWrap" || e.kind === "dynFrom" ? e.value : null;
  return lit?.kind === "strLit" && lit.value.length === 1 ? lit.value.charCodeAt(0) : null;
};
const localOf = (e: IrExpr): string | null => {
  const v = e.kind === "dynFrom" ? e.value : e;
  return v.kind === "varRef" ? v.localId : null;
};
/** A test of an optional character local against a one-unit literal, or against undefined. */
function optionalUse(n: IrExpr): { id: string; code: number | null; left: boolean } | null {
  if (n.kind === "unionEq" && !n.sameValue) {
    const lc = unitLiteral(n.right), rc = unitLiteral(n.left);
    if (lc !== null && localOf(n.left) !== null && n.left.kind === "varRef") return { id: n.left.localId, code: lc, left: true };
    if (rc !== null && n.right.kind === "varRef") return { id: n.right.localId, code: rc, left: false };
    return null;
  }
  if (n.kind === "libCall" && n.fn === "dyn.compare" && n.args.length === 3) {
    const op = n.args[2]!;
    if (op.kind !== "strLit" || !ORDERED.has(op.value)) return null;
    const [l, r] = n.args as [IrExpr, IrExpr];
    if (l.kind !== "dynFrom" || r.kind !== "dynFrom") return null;
    const lc = unitLiteral(r), rc = unitLiteral(l);
    if (lc !== null && localOf(l) !== null) return { id: localOf(l)!, code: lc, left: true };
    if (rc !== null && localOf(r) !== null) return { id: localOf(r)!, code: rc, left: false };
    return null;
  }
  if (n.kind === "unionIsTag" && n.value.kind === "varRef") return { id: n.value.localId, code: null, left: true };
  return null;
}

function rewriteOptionalFunction(fn: IrFunction): IrFunction {
  const candidates = new Map<string, string>();
  for (const l of fn.locals) if (!l.mutable && !l.boxed && !l.tdz && l.type.kind === "union") candidates.set(l.id, l.type.unionId);
  for (const p of fn.params) candidates.delete(p.localId);
  for (const p of fn.captures ?? []) candidates.delete(p.localId);
  if (candidates.size === 0) return fn;
  const reads = new Map<string, OptionalRead>();
  const mentions = new Map<string, number>(), understood = new Map<string, number>(), declarations = new Map<string, number>();
  const note = (map: Map<string, number>, id: string): void => { map.set(id, (map.get(id) ?? 0) + 1); };
  const count = (value: unknown): void => {
    if (typeof value === "string") {
      if (candidates.has(value)) note(mentions, value);
    } else if (Array.isArray(value)) {
      for (const item of value) count(item);
    } else if (value !== null && typeof value === "object") {
      const node = value as Record<string, unknown>;
      const n = node as unknown as IrExpr | IrStmt;
      if (n.kind === "varDecl" && candidates.has(n.localId)) {
        const read = optionalRead(n.init);
        if (read && read.unionId === candidates.get(n.localId)) { reads.set(n.localId, read); note(understood, n.localId); note(declarations, n.localId); }
      } else if (n.kind === "switch" && n.disc.kind === "varRef" && candidates.has(n.disc.localId) && n.cases.some((c) => c.test !== null) &&
          n.cases.every((c) => c.test === null || unitCaseCode(c.test) !== null)) {
        note(understood, n.disc.localId);
      } else if (n.kind === "unionEq" || n.kind === "libCall" || n.kind === "unionIsTag") {
        const use = optionalUse(n as IrExpr);
        if (use && candidates.has(use.id)) {
          // `c === undefined`: the tag test must be of the undefined arm (checked once the declaration is known).
          note(understood, use.id);
        }
      }
      for (const key in node) if (key !== "loc") count(node[key]);
    }
  };
  count(fn.body);
  const held = new Set<string>();
  for (const [id] of candidates)
    if (declarations.get(id) === 1 && reads.has(id) && (mentions.get(id) ?? 0) > 1 && mentions.get(id) === understood.get(id)) held.add(id);
  // A tag test of another arm, or of another union, keeps the local a union.
  const tagOk = (n: unknown): boolean => {
    if (Array.isArray(n)) return n.every(tagOk);
    if (n === null || typeof n !== "object") return true;
    const e = n as IrExpr;
    if (e.kind === "unionIsTag" && e.value.kind === "varRef" && held.has(e.value.localId)) {
      const read = reads.get(e.value.localId)!;
      if (e.unionId !== read.unionId || e.tag !== read.undefTag) { held.delete(e.value.localId); }
    }
    if ((e.kind === "unionEq") && ((e.left.kind === "varRef" && held.has(e.left.localId)) || (e.right.kind === "varRef" && held.has(e.right.localId)))) {
      const id = e.left.kind === "varRef" && held.has(e.left.localId) ? e.left.localId : (e.right as { localId: string }).localId;
      if (e.unionId !== reads.get(id)!.unionId) held.delete(id);
    }
    for (const key in n as object) if (key !== "loc") tagOk((n as Record<string, unknown>)[key]);
    return true;
  };
  tagOk(fn.body);
  if (held.size === 0) return fn;

  const unitRef = (id: string, loc: IrExpr["loc"]): IrExpr => ({ kind: "varRef", localId: id, type: F64, loc });
  const rewriteExpr = (e: IrExpr): IrExpr => {
    const use = e.kind === "unionEq" || e.kind === "libCall" || e.kind === "unionIsTag" ? optionalUse(e) : null;
    if (use && held.has(use.id)) {
      const c = unitRef(use.id, e.loc);
      if (use.code === null) {
        // `c === undefined` / `c !== undefined`: the NaN test.
        const negated = e.kind === "unionIsTag" && e.negated;
        return { kind: "bin", op: negated ? "===" : "!==", left: c, right: unitRef(use.id, e.loc), type: BOOL, loc: e.loc };
      }
      const code: IrExpr = { kind: "numLit", value: use.code, type: F64, loc: e.loc };
      if (e.kind === "unionEq") return { kind: "bin", op: e.negated ? "!==" : "===", left: c, right: code, type: BOOL, loc: e.loc };
      const written = ((e as IrExpr & { kind: "libCall" }).args[2] as { value: "<" | "<=" | ">" | ">=" }).value;
      const op = use.left ? written : ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" } as const)[written];
      return { kind: "bin", op, left: c, right: code, type: BOOL, loc: e.loc };
    }
    return mapExprChildren(e, rewriteExpr, rewriteStmt);
  };
  const rewriteStmt = (s: IrStmt): IrStmt => {
    // `switch (c) { case "x": … }`: the cases compare code units (a missing character, NaN, matches none).
    if (s.kind === "switch" && s.disc.kind === "varRef" && held.has(s.disc.localId))
      return {
        ...s,
        disc: unitRef(s.disc.localId, s.disc.loc),
        cases: s.cases.map((c) => ({
          ...c,
          test: c.test === null ? null : { kind: "numLit", value: unitCaseCode(c.test)!, type: F64, loc: c.test.loc },
          body: c.body.map(rewriteStmt),
        })),
      };
    if (s.kind === "varDecl" && held.has(s.localId)) {
      const read = reads.get(s.localId)!;
      return { ...s, init: { kind: "libCall", fn: "str.unitAt", args: [rewriteExpr(read.s), rewriteExpr(read.i)], type: F64, loc: s.init!.loc } };
    }
    return mapStmtChildren(s, rewriteExpr, rewriteStmt);
  };
  return { ...fn, body: fn.body.map(rewriteStmt), locals: fn.locals.map((l) => (held.has(l.id) ? { ...l, type: F64 } : l)) };
}
