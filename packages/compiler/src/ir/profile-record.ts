/* The record build of scriptw project-gen (docs/profile-pipeline.md §1): observation points in the program's own
 * functions, each a site of the profile's site table.
 *
 * - entry: a function was entered (coverage; the explorer steers by it).
 * - param: the value of an untyped parameter at entry.
 * - return: the value an untyped return answers.
 * - operand: each untyped operand of a dynamic operator (`+`, arithmetic, bitwise, comparison).
 * - local: each value stored into an untyped local variable of the program's own, or into one holding a list
 *   (`const xs = []` in JavaScript holds an `any[]`): one site per variable, at its name.
 *
 * A site is `prof.enter(k)` (a statement) or `prof.note(k, v)`, which records the kind of v and answers v unchanged, so
 * a wrapped operand is evaluated once, in its place. Only authored functions get sites (a source name, an own prototype
 * or a class of the program, with a location): the compiler's own helpers are not the program's types. Closures are functions here
 * too: a callback's parameters are observed where it runs, whoever made it. */
import { DYN, VOID, type IrExpr, type IrFunction, type IrModule, type IrStmt, type SrcLoc } from "./ir.js";
import { transformStmtList } from "./traverse.js";

export type ProfileSiteKind = "entry" | "param" | "return" | "operand" | "local";
export interface ProfileSiteInfo {
  kind: ProfileSiteKind;
  /** The function's IR name and its source name. */
  fn: string;
  name?: string;
  file: string;
  start: number;
  end: number;
  /** param: its index and name; operand: the operator and side; local: the variable's name (in `param`). */
  index?: number;
  param?: string;
  op?: string;
  side?: 0 | 1;
}

const OPERATORS = new Set(["dyn.add", "dyn.arithmetic", "dyn.bitwise", "dyn.compare"]);
/** `undefined` as the lowering writes it into an untyped slot (lowerer.ts dynUndefinedExpr), or bare. */
const undefinedLiteral = (e: IrExpr): boolean => {
  const inner = e.kind === "dynFrom" ? (e as IrExpr & { value: IrExpr }).value : e;
  return inner.kind === "unitLit" && (inner as IrExpr & { unit?: string }).unit === "undefined";
};
const num = (value: number, loc: SrcLoc): IrExpr => ({ kind: "numLit", value, type: { kind: "f64" }, loc } as IrExpr);

/** The program's own functions (not the compiler's helpers) and what each is called: a function by its source name, a
 * class's constructor, method or accessor as `Class.member` (its IR name is `%<class>.<member>`). Undefined for a helper. */
export function authoredNames(mod: IrModule): (f: IrFunction) => string | undefined {
  const classes = new Map((mod.classes ?? []).map((c) => [c.name, c.jsName ?? c.name]));
  return (f) => {
    if (!f.loc?.file) return undefined;
    if (f.sourceName !== undefined || f.ownsPrototype === true) return f.sourceName ?? f.name;
    const dot = f.name.startsWith("%") && f.loc.end > f.loc.start ? f.name.lastIndexOf(".") : -1;
    const owner = dot < 0 ? undefined : classes.get(f.name.slice(1, dot));
    return owner === undefined ? undefined : `${owner}.${f.name.slice(dot + 1).replace(/^(get|set|static):/, "$1 ")}`;
  };
}

export function profileRecordPass(mod: IrModule): { module: IrModule; sites: ProfileSiteInfo[] } {
  const sites: ProfileSiteInfo[] = [];
  const site = (info: ProfileSiteInfo): number => { sites.push(info); return sites.length - 1; };
  const nameOf = authoredNames(mod);
  const functions = mod.functions.map((f) => {
    const name = nameOf(f);
    if (name === undefined) return f;
    const base = { fn: f.name, ...(name && name !== f.name ? { name } : {}) };
    const at = (loc: SrcLoc | undefined) => ({ file: (loc ?? f.loc!).file, start: (loc ?? f.loc!).start, end: (loc ?? f.loc!).end });
    const note = (k: number, value: IrExpr): IrExpr => ({ kind: "libCall", fn: "prof.note", args: [num(k, value.loc ?? f.loc!), value], type: value.type, loc: value.loc ?? f.loc! } as IrExpr);
    const prologue: IrStmt[] = [{ kind: "exprStmt", expr: { kind: "libCall", fn: "prof.enter", args: [num(site({ kind: "entry", ...base, ...at(f.loc) }), f.loc!)], type: VOID, loc: f.loc! } as IrExpr, loc: f.loc! }];
    f.params.forEach((p, index) => {
      if (p.type.kind !== "dyn" || p.name === "this") return;
      const k = site({ kind: "param", ...base, ...at(f.loc), index, param: p.name });
      prologue.push({ kind: "exprStmt", expr: note(k, { kind: "varRef", localId: p.localId, type: DYN, loc: f.loc! } as IrExpr), loc: f.loc! });
    });
    // Locals: an untyped one, or one holding a list, that the source declares (not a parameter or a temporary).
    const paramIds = new Set(f.params.map((p) => p.localId));
    const observed = new Map(f.locals.filter((l) => l.source && !paramIds.has(l.id) && l.name !== "this" && (l.type.kind === "dyn" || l.type.kind === "array")).map((l) => [l.id, l]));
    const localSites = new Map<string, number>();
    const localSite = (id: string): number => {
      let k = localSites.get(id);
      if (k === undefined) { const l = observed.get(id)!; localSites.set(id, k = site({ kind: "local", ...base, ...at(l.source!.loc), param: l.name })); }
      return k;
    };
    const noted = (e: IrExpr | null): boolean => e !== null && e.kind === "libCall" && e.fn === "prof.note";
    const body = transformStmtList(f.body, {
      expr: (e) => {
        if (e.kind !== "libCall" || !OPERATORS.has(e.fn) || e.args.length < 2) return e;
        const op = e.args[2]?.kind === "strLit" ? (e.args[2] as IrExpr & { value: string }).value : e.fn === "dyn.add" ? "+" : "?";
        const args = e.args.map((a, side) => side < 2 && a.type.kind === "dyn" && !(a.kind === "libCall" && a.fn === "prof.note")
          ? note(site({ kind: "operand", ...base, ...at(a.loc ?? e.loc), op, side: side as 0 | 1 }), a) : a);
        return { ...e, args };
      },
      stmt: (s) => {
        // A `var`'s declaration before its first store (the binding hoisted, `undefined` until stored) is not a value the
        // program stores: the stores that follow are. A copy typed from them still has to type-check its own reads.
        if (s.kind === "varDecl" && s.init && observed.has(s.localId) && !noted(s.init) && !undefinedLiteral(s.init)) return { ...s, init: note(localSite(s.localId), s.init) };
        if (s.kind === "assign" && observed.has(s.localId) && !noted(s.value)) return { ...s, value: note(localSite(s.localId), s.value) };
        if (s.kind !== "return" || !s.value || s.value.type.kind !== "dyn" || (s.value.kind === "libCall" && s.value.fn === "prof.note")) return s;
        return { ...s, value: note(site({ kind: "return", ...base, ...at(s.loc) }), s.value) };
      },
    });
    return { ...f, body: [...prologue, ...body] };
  });
  return { module: { ...mod, functions }, sites };
}

/** Kinds a value site records, in the order of its counters. A list is "emptyList", "numbers" (every element a number),
 * "numberLists" (every element such a list) or else "array"; an empty list fits either of the two, which the decision
 * joins (project-gen.ts). */
export const VALUE_KINDS = ["undefined", "null", "int32", "number", "string", "boolean", "array", "function", "object", "instance", "other", "emptyList", "numbers", "numberLists"] as const;
/** Counters per site: the total, then one per kind. */
export const SITE_SLOTS = 1 + VALUE_KINDS.length;
