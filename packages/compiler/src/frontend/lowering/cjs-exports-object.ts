// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* A program CommonJS module's `exports` as a value untyped code holds (`exports.CST = cst`, `Object.keys(lib)` where
 * `lib` is `require("./lib.js")`). The module's exports are storage of their own (the export table lowers to globals), so
 * the object is built on first use and kept: every read of the module as a value gives the same object.
 * - It is an ordinary object (Object.prototype, extensible).
 * - Each export, in the order the module first writes them, is an enumerable, configurable accessor that reads the
 *   export's storage, so a requirer inside a require cycle sees the exports written later, as JavaScript's does.
 * - `__esModule` is a data property: true, not enumerable.
 * The exports are accessors without setters where JavaScript has writable data properties: a write through the value is a
 * TypeError in strict code, and Object.getOwnPropertyDescriptor shows a getter. */
import * as ts from "../ts7/adapter.js";
import { DYN, BOOL, STRING, type IrExpr, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { browserTarget, nativeDyn } from "../browser-target.js";
import { isJsSourceFile, locOf } from "../program.js";
import type { ScrDiagnostic } from "../../diagnostics/diagnostic.js";
import { newFnCtx } from "./function-context.js";
import { PoisonError, type Lowerer } from "./lowerer.js";
import { keyedHelperName } from "./stable-names.js";

/** The exports object of the program CommonJS module `name` is bound to (`const lib = require("./lib.js")`), for
 * JavaScript sources of a browser build; null for anything else. */
export function cjsModuleValue(lowerer: Lowerer, name: ts.Identifier): IrExpr | null {
  if (!browserTarget() || !nativeDyn() || !isJsSourceFile(name.getSourceFile())) return null;
  const source = lowerer.localModuleBindingDepOf(name), object = source ? cjsExportsObject(lowerer, source) : null;
  return object === null ? null : { kind: "call", callee: object, args: [], type: DYN, loc: locOf(name) };
}

/** The function that answers `source`'s exports object, or null when its export table cannot be listed (a module that
 * replaces `module.exports` with a computed value). */
export function cjsExportsObject(lowerer: Lowerer, source: ts.SourceFile): string | null {
  const key = `cjsExports:${source.fileName}`;
  const existing = lowerer.unionCallHelpers.get(key);
  if (existing) return existing;
  const moduleSymbol = lowerer.checker.getSymbolAtLocation(source);
  if (!moduleSymbol) return null;
  const loc = { file: source.fileName, start: 0, end: 0 } as SrcLoc;
  const reads: { name: string; read: () => IrExpr }[] = [];
  let esModule = false;
  for (const exported of lowerer.checker.getExportsOfModule(moduleSymbol)) {
    if (exported.name === "export=") return null;
    if (exported.name === "__esModule") { esModule = true; continue; }
    const target = exported.flags & ts.SymbolFlags.Alias ? lowerer.checker.getAliasedSymbol(exported) : exported;
    const stored = lowerer.globalsBySymbol.get(exported) ?? lowerer.globalsBySymbol.get(target);
    const declaration = lowerer.checker.declarationsOf(exported)[0];
    if (stored) reads.push({ name: exported.name, read: () => ({ kind: "varRef", localId: stored.id, type: stored.type, loc }) });
    else if (declaration && ts.isBinaryExpression(declaration) && ts.isPropertyAccessExpression(declaration.left) && ts.isIdentifier(declaration.left.name)) {
      const name = declaration.left.name;
      reads.push({ name: exported.name, read: () => lowerer.lowerExpr(name) });
    } else return null;
  }
  const name = keyedHelperName(lowerer, "%cjs.exports", key);
  // Registered before the getters are lowered: one that reads this module as a value finds it.
  lowerer.unionCallHelpers.set(key, name);
  const cacheId = `${name.replace(/^%/, "%g.")}.value`, readyId = `${name.replace(/^%/, "%g.")}.ready`;
  lowerer.globalsList.push({ id: cacheId, name: "%cjs.exports", type: DYN, mutable: true }, { id: readyId, name: "%cjs.exports.ready", type: BOOL, mutable: true });
  const dynOf = (value: IrExpr): IrExpr => ({ kind: "dynFrom", value, type: DYN, loc });
  const str = (value: string): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
  const yes: IrExpr = dynOf({ kind: "boolLit", value: true, type: BOOL, loc });
  const object: IrExpr = { kind: "varRef", localId: "o.0", type: DYN, loc };
  const define = (member: string, fields: { key: string; value: IrExpr }[]): IrStmt => ({ kind: "exprStmt", loc, expr: {
    kind: "libCall", fn: "dyn.defineProperty", type: DYN, loc,
    args: [object, dynOf(str(member)), { kind: "dynObjLit", fields: fields.map((f) => ({ key: str(f.key), value: f.value })), type: DYN, loc }],
  } });
  const body: IrStmt[] = [
    { kind: "if", cond: { kind: "varRef", localId: readyId, type: BOOL, loc }, then: [{ kind: "return", value: { kind: "varRef", localId: cacheId, type: DYN, loc }, loc }], else_: null, loc },
    { kind: "varDecl", localId: "o.0", init: { kind: "dynObjLit", fields: [], type: DYN, loc }, loc },
    { kind: "assign", localId: cacheId, value: object, loc },
    { kind: "assign", localId: readyId, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
  ];
  if (esModule) body.push(define("__esModule", [{ key: "value", value: yes }]));
  const getterType: IrType & { kind: "func" } = { kind: "func", params: [], ret: DYN };
  for (const [index, entry] of reads.entries()) {
    const getter = `${name}.get${index}`, ctx = newFnCtx(true, null, getterType, DYN), saved = lowerer.diagSink, captured: ScrDiagnostic[] = [];
    lowerer.fnStack.push(ctx);
    lowerer.diagSink = captured;
    let getterBody: IrStmt[];
    try {
      getterBody = [{ kind: "return", value: lowerer.coerceToExpected(entry.read(), DYN), loc }];
      lowerer.diagSink = saved;
      for (const diagnostic of captured) lowerer.pushDiag(diagnostic);
    } catch (error) {
      if (!(error instanceof PoisonError)) throw error;
      getterBody = [{ kind: "throw", value: { kind: "libCall", fn: "error.new", args: [str(`the export '${entry.name}' has no value untyped code can hold`)], type: { kind: "object", className: "%TypeError" }, loc }, loc }];
    } finally {
      lowerer.diagSink = saved;
      lowerer.fnStack.pop();
    }
    lowerer.liftedFns.push({ name: getter, params: [], returnType: DYN, locals: [...ctx.locals], captures: ctx.captures ?? [], body: getterBody, loc });
    body.push(define(entry.name, [{ key: "get", value: dynOf({ kind: "closure", fnName: getter, captures: [], type: getterType, loc }) }, { key: "enumerable", value: yes }, { key: "configurable", value: yes }]));
  }
  body.push({ kind: "return", value: object, loc });
  lowerer.liftedFns.push({ name, params: [], returnType: DYN, locals: [{ id: "o.0", name: "o", type: DYN, mutable: false }], captures: [], body, loc });
  return name;
}
