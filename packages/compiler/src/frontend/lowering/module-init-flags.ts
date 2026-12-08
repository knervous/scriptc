/* Native form of the early module bindings module-tdz.ts finds (IrGlobal.tdzFlag).
 *
 * The WasmGC emitter checks a tdzFlag global itself. The LLVM backend implements the initialization-flag form instead: a BOOL
 * global (IrGlobal.initFlag) that the declaring store, an `assign` marked `initializes`, sets, and the module.tdzCheck intrinsic
 * that throws Node's ReferenceError ("Cannot access 'x' before initialization") while the flag is false. This pass rewrites one
 * into the other after lowering:
 * - the declaring module's %init: the first store to the binding is its declaration (TypeScript rejects a direct access before
 *   it, and code that runs earlier lives in other functions); the flag is set right after it, and the statements before the one
 *   that sets it keep their checks;
 * - every other function checks each access: a read before it reads, a write after it evaluates the stored value (PutValue).
 *
 * A class some code can use before its declaration ran gets a flag on both lanes (classInitFlagId): the class statement's place
 * in its module's %init sets it, after the static initializers. A class has no storage of its own, so its references are found
 * by source location: the IR built for a reference to the class outside its own body (construction, the class value,
 * `instanceof`, a static member) checks the flag. Compiler-generated dispatch that names the class keeps working unchecked. */
import { BOOL, STRING, VOID, type IrExpr, type IrFunction, type IrModule, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { recordsEvaluationError } from "../../ir/initializer-bindings.js";
import { everyStmt, mapExprChildren, mapStmtChildren } from "../../ir/traverse.js";

interface Flag {
  flagId: string;
  name: string;
}

/** An early class: its flag, and the source references that check it, by file, with the name each spells. */
export interface ClassInitFlag {
  flagId: string;
  className: string;
  references: ReadonlyMap<string, readonly { start: number; end: number; name: string }[]>;
}

export const classInitFlagId = (className: string): string => `%g.class.${className}%initialized`;

/** The check of an initialization flag: Node's ReferenceError naming the binding while it is false. */
export function initCheck(flagId: string, name: string, loc: SrcLoc): IrStmt {
  return {
    kind: "exprStmt",
    expr: {
      kind: "intrinsic", name: "module.tdzCheck",
      args: [{ kind: "varRef", localId: flagId, type: BOOL, loc }, { kind: "strLit", value: name, type: STRING, loc }],
      type: VOID, loc,
    },
    loc,
  };
}

export const setInitFlag = (flagId: string, loc: SrcLoc): IrStmt => ({
  kind: "assign", localId: flagId, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc,
});

export function lowerEarlyBindingFlags(
  mod: IrModule, initOfFile: ReadonlyMap<string, string>, lexical: boolean, classes: readonly ClassInitFlag[],
): void {
  const globals = mod.globals ?? [];
  if (classes.length > 0) {
    for (const c of classes) globals.push({ id: c.flagId, name: "%initialized", type: BOOL, mutable: true });
    globals.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const fn of mod.functions) rewriteClassReferences(fn, classes);
  }
  if (!lexical) return;
  const flags = new Map<string, Flag>();
  /** The flagged bindings each module %init declares. */
  const declaredIn = new Map<string, string[]>();
  for (const g of globals) {
    if (g.tdzFlag !== true) continue;
    const flagId = `${g.id}%initialized`;
    flags.set(g.id, { flagId, name: g.name });
    delete g.tdzFlag;
    g.initFlag = flagId;
    const init = g.source === undefined ? undefined : initOfFile.get(g.source.loc.file);
    if (init !== undefined) declaredIn.set(init, [...(declaredIn.get(init) ?? []), g.id]);
  }
  if (flags.size === 0) return;
  for (const flag of flags.values()) globals.push({ id: flag.flagId, name: "%initialized", type: BOOL, mutable: true });
  globals.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const fn of mod.functions) {
    const own = declaredIn.get(fn.name);
    if (own !== undefined) for (const id of own) markDeclaration(fn, id, flags.get(id)!);
    rewriteFunction(fn, flags, own ?? []);
  }
}

const setFlag = (flag: Flag, loc: SrcLoc): IrStmt => setInitFlag(flag.flagId, loc);

/** Marks the first store to `id` in the %init as the declaration and sets the flag after it. */
function markDeclaration(fn: IrFunction, id: string, flag: Flag): void {
  let done = false;
  const stmt = (s: IrStmt): IrStmt => {
    if (done) return s;
    if (s.kind === "assign" && s.localId === id) {
      done = true;
      return { kind: "block", body: [{ ...s, initializes: true }, setFlag(flag, s.loc)], loc: s.loc };
    }
    return mapStmtChildren(s, (e) => e, stmt);
  };
  const marked = (list: readonly IrStmt[]): IrStmt[] => {
    const body: IrStmt[] = [];
    for (const s of list) {
      // The whole module behind its recorded evaluation error (lower-modules.ts rememberEvaluationError).
      if (s.kind === "tryCatch" && recordsEvaluationError(s)) {
        body.push({ ...s, tryBody: marked(s.tryBody) });
        continue;
      }
      const out = stmt(s);
      body.push(out);
      // A declaration that stores inside an expression: the flag follows its statement.
      if (!done && !everyStmt(out, { expr: (e) => !(e.kind === "assignExpr" && e.localId === id), stmt: () => true })) {
        done = true;
        body.push(setFlag(flag, s.loc));
      }
    }
    return body;
  };
  fn.body = marked(fn.body);
}

function rewriteFunction(fn: IrFunction, flags: ReadonlyMap<string, Flag>, own: readonly string[]): void {
  const active = new Map(flags);
  let temps = 0;
  const check = (flag: Flag, loc: SrcLoc): IrStmt => initCheck(flag.flagId, flag.name, loc);
  const temp = (type: IrType): string => {
    const id = `%tdzInit.${temps++}`;
    fn.locals.push({ id, name: "%tdzInit", type, mutable: false });
    return id;
  };
  const wrapExpr = (e: IrExpr): IrExpr => {
    if (e.kind !== "varRef" && e.kind !== "incDec" && e.kind !== "assignExpr") return e;
    const flag = active.get(e.localId);
    if (flag === undefined) return e;
    if (e.kind === "assignExpr") {
      const t = temp(e.value.type);
      return {
        kind: "seqExpr",
        stmts: [{ kind: "varDecl", localId: t, init: e.value, loc: e.loc }, check(flag, e.loc)],
        result: { ...e, value: { kind: "varRef", localId: t, type: e.value.type, loc: e.loc } },
        type: e.type, loc: e.loc,
      };
    }
    return { kind: "seqExpr", stmts: [check(flag, e.loc)], result: e, type: e.type, loc: e.loc };
  };
  const wrapStmt = (s: IrStmt): IrStmt => {
    if (s.kind !== "assign" || s.initializes === true) return s;
    const flag = active.get(s.localId);
    if (flag === undefined) return s;
    const t = temp(s.value.type);
    return {
      kind: "block",
      body: [
        { kind: "varDecl", localId: t, init: s.value, loc: s.loc },
        check(flag, s.loc),
        { kind: "assign", localId: s.localId, value: { kind: "varRef", localId: t, type: s.value.type, loc: s.loc }, loc: s.loc },
      ],
      loc: s.loc,
    };
  };
  const names = (): boolean => {
    let found = false;
    for (const s of fn.body) {
      everyStmt(s, {
        expr: (e) => !(found ||= (e.kind === "varRef" || e.kind === "incDec" || e.kind === "assignExpr") && active.has(e.localId)),
        stmt: (x) => !(found ||= x.kind === "assign" && x.initializes !== true && active.has(x.localId)),
      });
      if (found) return true;
    }
    return false;
  };
  if (!names()) return;
  const rewriteExpr = (e: IrExpr): IrExpr => wrapExpr(mapExprChildren(e, rewriteExpr, rewriteStmt));
  const rewriteStmt = (s: IrStmt): IrStmt => wrapStmt(mapStmtChildren(s, rewriteExpr, rewriteStmt));
  if (own.length === 0) {
    fn.body = fn.body.map(rewriteStmt);
    return;
  }
  // The declaring %init: a binding needs no check once the statement that sets its flag completed.
  fn.body = fn.body.map((s) => {
    const out = active.size === 0 ? s : rewriteStmt(s);
    for (const id of own) {
      const flag = flags.get(id)!;
      if (active.has(id) && !everyStmt(out, { expr: () => true, stmt: (x) => !(x.kind === "assign" && x.localId === flag.flagId) })) active.delete(id);
    }
    return out;
  });
}

/** Checks each class reference's IR: `new K(...)`, the class value, `K.m(...)` and static field accesses read K before anything
 * else they evaluate (a static write evaluates K before the stored value); `x instanceof K` evaluates x first. */
function rewriteClassReferences(fn: IrFunction, classes: readonly ClassInitFlag[]): void {
  const byName = new Map(classes.map((c) => [c.className, c] as const));
  const classOf = (name: string): ClassInitFlag | undefined => {
    const direct = byName.get(name);
    if (direct !== undefined) return direct;
    // A generic class's instantiations (`Box%<hex>`) belong to the family's binding.
    const cut = name.indexOf("%");
    return cut > 0 ? byName.get(name.slice(0, cut)) : undefined;
  };
  /** The class a static member function or static field storage belongs to. */
  const staticOwner = (id: string): ClassInitFlag | undefined => {
    if (id.startsWith("%g.s.")) {
      for (const c of classes) if (id.startsWith(`%g.s.${c.className}.`)) return c;
      return undefined;
    }
    const marker = id.indexOf(".static:");
    return marker > 1 && id.startsWith("%") ? classOf(id.slice(1, marker)) : undefined;
  };
  const covered = (c: ClassInitFlag, loc: SrcLoc): string | undefined => {
    for (const r of c.references.get(loc.file) ?? []) if (loc.start <= r.start && r.end <= loc.end) return r.name;
    return undefined;
  };
  const flagOf = (e: IrExpr): [ClassInitFlag, string] | undefined => {
    let c: ClassInitFlag | undefined;
    switch (e.kind) {
      case "new": case "classRef": case "instanceOf": case "caughtCheck": c = classOf(e.className); break;
      case "call":
        c = e.callee.startsWith("%dyn.class.instanceof:") ? classOf(e.callee.slice("%dyn.class.instanceof:".length)) : staticOwner(e.callee);
        break;
      case "closure": c = staticOwner(e.fnName); break;
      case "varRef": case "incDec": case "assignExpr": c = staticOwner(e.localId); break;
      default: return undefined;
    }
    if (c === undefined) return undefined;
    const name = covered(c, e.loc);
    return name === undefined ? undefined : [c, name];
  };
  let found = false;
  for (const s of fn.body) {
    everyStmt(s, {
      expr: (e) => !(found ||= flagOf(e) !== undefined),
      stmt: (x) => !(found ||= x.kind === "assign" && staticOwner(x.localId) !== undefined),
    });
    if (found) break;
  }
  if (!found) return;
  let temps = 0;
  const temp = (type: IrType): string => {
    const id = `%classInit.${temps++}`;
    fn.locals.push({ id, name: "%classInit", type, mutable: false });
    return id;
  };
  const wrapExpr = (e: IrExpr): IrExpr => {
    const hit = flagOf(e);
    if (hit === undefined) return e;
    const check = initCheck(hit[0].flagId, hit[1], e.loc);
    const left = e.kind === "instanceOf" || e.kind === "caughtCheck" ? e.value
      : e.kind === "call" && e.callee.startsWith("%dyn.class.instanceof:") ? e.args[0] : undefined;
    if (left === undefined || left.kind === "varRef") return { kind: "seqExpr", stmts: [check], result: e, type: e.type, loc: e.loc };
    const t = temp(left.type);
    const value: IrExpr = { kind: "varRef", localId: t, type: left.type, loc: left.loc };
    const test: IrExpr = e.kind === "call" ? { ...e, args: [value, ...e.args.slice(1)] }
      : e.kind === "instanceOf" || e.kind === "caughtCheck" ? { ...e, value } : e;
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: t, init: left, loc: left.loc }, check], result: test, type: e.type, loc: e.loc };
  };
  const wrapStmt = (s: IrStmt): IrStmt => {
    if (s.kind !== "assign") return s;
    const c = staticOwner(s.localId);
    const name = c === undefined ? undefined : covered(c, s.loc);
    return c === undefined || name === undefined ? s : { kind: "block", body: [initCheck(c.flagId, name, s.loc), s], loc: s.loc };
  };
  const rewriteExpr = (e: IrExpr): IrExpr => wrapExpr(mapExprChildren(e, rewriteExpr, rewriteStmt));
  const rewriteStmt = (s: IrStmt): IrStmt => wrapStmt(mapStmtChildren(s, rewriteExpr, rewriteStmt));
  fn.body = fn.body.map(rewriteStmt);
}
