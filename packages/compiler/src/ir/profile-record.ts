/* The record build of scriptw project-gen (docs/profile-pipeline.md §1): observation points in the program's own
 * functions, each a site of the profile's site table.
 *
 * - entry: a function was entered (coverage; the explorer steers by it).
 * - param: the value of an untyped parameter at entry.
 * - return: the value an untyped return answers.
 * - operand: each untyped operand of a dynamic operator (`+`, arithmetic, bitwise, comparison).
 * - local: each value stored into an untyped local variable of the program's own, or into one holding a list
 *   (`const xs = []` in JavaScript holds an `any[]`): one site per variable, at its name.
 * - field: each untyped value a function stores into a property of its own `this` (`this.price = p`, an ES5 class's
 *   constructor or method): one site per store, at the assignment (project-gen reads the property's name there).
 * - property: each untyped value an object literal of the program's own gives a key (`{ sku: sku, qty: qty }`): one
 *   site per key, at its value, the key's name in `param`. With the literal's other keys, the object's shape.
 * - element: each untyped value stored by a computed key (`this.items[sku] = plant`, `counts[k] = n`): one site per
 *   store, at the assignment. An object written so is a map; these are its values.
 * - lookup: each value read by a computed key (`this.items[sku]`): one site per read, at the element access. A lookup
 *   that found nothing reads undefined.
 * - member: the receiver of each constant-key property read or write through a property's dispatcher (`fiber.sibling`,
 *   `fiber.sibling.return = x`; not `this`, whose stores are field sites), and of each method call through its name's
 *   (`node.getUpdateType()`): one site per access, at the access (a write's: the assignment; a call's: the call), its key
 *   in `param` and `op` "get", "set" or "call". Its classes say which constructor made the objects the
 *   access met, which the build's guarded arms test for (docs/profile-pipeline.md, guarded fast paths).
 *
 * A site is `prof.enter(k)` (a statement) or `prof.note(k, v)`, which records the kind of v and answers v unchanged, so
 * a wrapped operand is evaluated once, in its place. Only authored functions get sites (a source name, an own prototype
 * or a class of the program, with a location): the compiler's own helpers are not the program's types. Closures are functions here
 * too: a callback's parameters are observed where it runs, whoever made it. */
import { DYN, VOID, type IrExpr, type IrFunction, type IrModule, type IrStmt, type SrcLoc } from "./ir.js";
import { transformStmtList } from "./traverse.js";

export type ProfileSiteKind = "entry" | "param" | "return" | "operand" | "local" | "field" | "property" | "element" | "lookup" | "member";
export interface ProfileSiteInfo {
  kind: ProfileSiteKind;
  /** The function's IR name and its source name. */
  fn: string;
  name?: string;
  file: string;
  start: number;
  end: number;
  /** param: its index and name; operand: the operator and side; local: the variable's name (in `param`); member: the
   * key (in `param`) and "get" or "set" (in `op`). */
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
  const memberKeys = dispatcherKeys(mod);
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
    // A computed key: not a constant name (a field's or a property's, `o["sku"]`), nor an index the lowering already
    // reads as a list's (`%dyn.class.index`).
    const computedKey = (k: IrExpr | undefined) => k !== undefined && k.kind !== "strLit" && k.kind !== "numLit";
    const computedHelper = (e: IrExpr): boolean => e.kind === "call" && e.callee.startsWith("%dyn.class.computed.");
    // The reads already wrapped (the walk visits a wrapped read again, as the note's argument).
    const lookups = new WeakSet<IrExpr>();
    // `this` read once into a local the function never reassigns (a strict function inside a module wrapper, as esbuild
    // bundles CommonJS): that local is `this`.
    // So is a put chain's hidden receiver (`this.a = this.b = v` holds `this` in a temporary).
    const immutable = new Set(f.locals.filter((l) => !l.mutable).map((l) => l.id)), thisAliases = new Set<string>();
    const isThis = (x: IrExpr | undefined) => x !== undefined && (x.kind === "libCall" && x.fn === "dyn.this" || x.kind === "varRef" && thisAliases.has(x.localId));
    const assigned = new Set<string>();
    const scanAliases = (x: unknown): void => {
      if (x === null || typeof x !== "object") return;
      if (Array.isArray(x)) { x.forEach(scanAliases); return; }
      const n = x as { kind?: string; localId?: string; init?: IrExpr };
      if (n.kind === "assign" && n.localId) assigned.add(n.localId);
      if (n.kind === "varDecl" && n.localId && n.init && isThis(n.init) && (immutable.has(n.localId) || n.localId.startsWith("%"))) thisAliases.add(n.localId);
      for (const k in n) if (k !== "loc" && k !== "type") scanAliases((n as Record<string, unknown>)[k]);
    };
    scanAliases(f.body);
    for (const id of assigned) thisAliases.delete(id);
    // A property's dispatcher: a constant-key read (one argument, a value) or write (two, no value), and the generator
    // protocol's reads (`x.next`, `x.return`, `x.throw`), whose dispatcher a native object's own property goes through.
    const memberAccess = (e: IrExpr): "get" | "set" | "call" | null => {
      if (e.kind !== "call") return null;
      const args = (e as IrExpr & { args: IrExpr[] }).args;
      // A method call through its name's dispatcher (`o.m(...)`): receiver first, then the arguments.
      if (e.callee.startsWith("%dyn.class.call.")) return args.length >= 1 && memberKeys.has(e.callee) ? "call" : null;
      if (e.callee.startsWith("%dyn.generator.get.")) return args.length === 1 && e.type.kind === "dyn" ? "get" : null;
      if (!e.callee.startsWith("%dyn.class.property.")) return null;
      return args.length === 1 && e.type.kind === "dyn" ? "get" : args.length === 2 && e.type.kind === "void" ? "set" : null;
    };
    const keyAt = (e: IrExpr): string | undefined => {
      const m = /^%dyn\.generator\.get\.(next|return|throw)$/.exec((e as IrExpr & { callee: string }).callee);
      return m ? m[1] : memberKeys.get((e as IrExpr & { callee: string }).callee);
    };
    const body = transformStmtList(f.body, {
      expr: (e) => {
        // A store by a computed key: through the class-aware dispatcher (receiver, key, value), or a keyed set.
        if (computedHelper(e) && e.type.kind === "void" && (e as IrExpr & { args: IrExpr[] }).args.length === 3) {
          const args = (e as IrExpr & { args: IrExpr[] }).args;
          if (args[2]!.type.kind === "dyn" && !noted(args[2]!)) return { ...e, args: [args[0]!, args[1]!, note(site({ kind: "element", ...base, ...at(e.loc) }), args[2]!)] } as IrExpr;
        }
        if (e.kind === "libCall" && (e.fn === "dyn.keySetComputed" || e.fn === "dyn.keySet") && e.args.length === 3 && computedKey(e.args[1]) && e.args[2]!.type.kind === "dyn" && !noted(e.args[2]!))
          return { ...e, args: [e.args[0]!, e.args[1]!, note(site({ kind: "element", ...base, ...at(e.loc) }), e.args[2]!)] };
        // A read by a computed key (a probe, `in` or hasOwnProperty, answers a boolean: not a read).
        if (!lookups.has(e) && e.type.kind === "dyn" && e.loc && ((computedHelper(e) && (e as IrExpr & { args: IrExpr[] }).args.length === 2) ||
            (e.kind === "dynKeyGet" && computedKey((e as IrExpr & { key: IrExpr }).key)))) {
          lookups.add(e);
          return note(site({ kind: "lookup", ...base, ...at(e.loc) }), e);
        }
        // A store into a property of the function's own `this`: through a property's dispatcher, or a keyed set.
        const own = isThis;
        if (e.kind === "call" && e.callee.startsWith("%dyn.class.property.") && e.args.length === 2 && own(e.args[0]) && e.args[1]!.type.kind === "dyn" && !noted(e.args[1]!))
          return { ...e, args: [e.args[0]!, note(site({ kind: "field", ...base, ...at(e.loc) }), e.args[1]!)] };
        // A constant-key access through a property's dispatcher: its receiver (not `this`).
        const access = memberAccess(e), key = access ? keyAt(e) : undefined;
        if (access && key !== undefined && e.loc && !isThis((e as IrExpr & { args: IrExpr[] }).args[0]) && !noted((e as IrExpr & { args: IrExpr[] }).args[0]!)) {
          const args = (e as IrExpr & { args: IrExpr[] }).args;
          return { ...e, args: [note(site({ kind: "member", ...base, ...at(e.loc), param: key, op: access }), args[0]!), ...args.slice(1)] } as IrExpr;
        }
        if (e.kind === "libCall" && e.fn === "dyn.keySet" && e.args.length === 3 && own(e.args[0]) && e.args[1]!.kind === "strLit" && e.args[2]!.type.kind === "dyn" && !noted(e.args[2]!))
          return { ...e, args: [e.args[0]!, e.args[1]!, note(site({ kind: "field", ...base, ...at(e.loc), param: (e.args[1] as IrExpr & { value: string }).value }), e.args[2]!)] };
        // An object literal's keys: the kinds of value each holds.
        if (e.kind === "dynObjLit") {
          const lit = e as IrExpr & { fields: { key: IrExpr; value: IrExpr }[] };
          if (lit.fields.every((p) => p.key.kind === "strLit")) return { ...lit, fields: lit.fields.map((p) => p.value.type.kind === "dyn" && !noted(p.value) && p.value.loc
            ? { ...p, value: note(site({ kind: "property", ...base, ...at(p.value.loc), param: (p.key as IrExpr & { value: string }).value }), p.value) } : p) } as IrExpr;
        }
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

/** The key each constant-key property dispatcher (`%dyn.class.property.*`) reads or writes: a read returns
 * `dynKeyGet(recv, "<key>")` (or a ternary whose first arm does), a write ends `dyn.keySet(recv, "<key>", value); return`.
 * A method dispatcher (`%dyn.class.call.*`): the one method name its `dynInvoke`s call. */
export function dispatcherKeys(mod: IrModule): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of mod.functions) {
    if (f.name.startsWith("%dyn.class.call.")) {
      const names = new Set<string>();
      const scan = (x: unknown): void => {
        if (x === null || typeof x !== "object") return;
        if (Array.isArray(x)) { x.forEach(scan); return; }
        const n = x as { kind?: string; method?: unknown };
        if (n.kind === "dynInvoke" && typeof n.method === "string") names.add(n.method);
        for (const k in n) if (k !== "loc" && k !== "type") scan((n as Record<string, unknown>)[k]);
      };
      scan(f.body);
      if (names.size === 1) out.set(f.name, [...names][0]!);
      continue;
    }
    if (!f.name.startsWith("%dyn.class.property.")) continue;
    const tail = f.body[f.body.length - 1], prev = f.body[f.body.length - 2];
    if (f.params.length === 1 && tail?.kind === "return" && tail.value) {
      const v = tail.value as IrExpr & { then?: IrExpr; key?: IrExpr };
      const read = v.kind === "dynKeyGet" ? v : v.kind === "ternary" && v.then?.kind === "dynKeyGet" ? v.then as IrExpr & { key?: IrExpr } : null;
      if (read?.key?.kind === "strLit") out.set(f.name, (read.key as IrExpr & { value: string }).value);
    } else if (f.params.length === 2 && tail?.kind === "return" && !tail.value && prev?.kind === "exprStmt" && prev.expr.kind === "libCall" && prev.expr.fn === "dyn.keySet" && prev.expr.args[1]?.kind === "strLit")
      out.set(f.name, (prev.expr.args[1] as IrExpr & { value: string }).value);
  }
  return out;
}

/** Kinds a value site records, in the order of its counters. A list is "emptyList", "numbers" (every element a number),
 * "numberLists" (every element such a list) or else "array"; an empty list fits either of the two, which the decision
 * joins (project-gen.ts). */
export const VALUE_KINDS = ["undefined", "null", "int32", "number", "string", "boolean", "array", "function", "object", "instance", "other", "emptyList", "numbers", "numberLists"] as const;
/** Per site, for the objects it saw (kinds "object" and "instance"): how many were of the first class it met, of the
 * second, and of any other (or of no class the program declares). A class is a constructor function the program
 * declares (an ES5 class: `new F()` makes an object whose prototype's `constructor` is F) or a class; the module answers
 * which one each site met first and second (`__prof_cls`, `__prof_cls_key`). */
export const CLASS_COUNTS = ["classA", "classB", "otherClass"] as const;
/** Counters per site: the total, then one per kind, then CLASS_COUNTS. */
export const SITE_SLOTS = 1 + VALUE_KINDS.length + CLASS_COUNTS.length;
/** Where a site's CLASS_COUNTS start among its counters. */
export const CLASS_SLOT = 1 + VALUE_KINDS.length;
