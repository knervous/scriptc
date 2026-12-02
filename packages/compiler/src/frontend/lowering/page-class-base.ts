/* JavaScript classes whose base is a page class (owner decision 12-01): Tabster's
 *
 *   var CustomEvent_ = typeof CustomEvent !== "undefined" ? CustomEvent : function () {};
 *   var TabsterCustomEvent = class extends CustomEvent_ { constructor(type, detail) { super(type, {...}); this.details = detail; } };
 *   var TabsterFocusInEvent = class extends TabsterCustomEvent { constructor(detail) { super(FocusIn, detail); } };
 *
 * Instances must be the page's own objects (dispatchEvent takes only real events), so such a class is no program
 * class: its value is a page subclass the host builds (`js.pageSubclass`), whose constructor runs the compiled
 * constructor body as `init(superCall, ...args)`. `super(...)` in that body calls superCall, which runs the page base's
 * constructor (`super(...s)` inside the host's own constructor) and answers the new object, the body's `this` from then
 * on. Instances and the class value are dyn.
 *
 * The shape this covers: a class expression outside functions, in JavaScript under native dyn, whose only member is
 * its constructor (or none), with plain parameters and one top-level `super(...)` statement without spreads, no
 * `return`, and no `this` before it. The base is a page constructor (a global the DOM library declares, directly or as
 * a branch of a binding's conditional initializer) or another such class. */
import * as ts from "../ts7/adapter.js";
import { DYN, STRING, VOID, type IrExpr, type IrFunction, type IrStmt, type IrType } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { browserTarget, isPageOwnedDecl, nativeDyn } from "../browser-target.js";
import { isJsSourceFile, locOf } from "../program.js";
import { newFnCtx } from "./function-context.js";
import { bindingNeverReassigned } from "./lower-calls.js";
import type { Lowerer } from "./lowerer.js";

const pageBases = new WeakMap<ts.Node, boolean>();

function strip(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

/** The constructor's `super(...)` statement, when the constructor has the covered shape. */
function superStatement(ctor: ts.ConstructorDeclaration | undefined): { index: number; call: ts.CallExpression } | null | undefined {
  if (!ctor) return undefined;
  if (!ctor.body || ctor.parameters.some((p) => !ts.isIdentifier(p.name) || p.dotDotDotToken || p.initializer)) return null;
  let found: { index: number; call: ts.CallExpression } | null = null;
  let bad = false;
  const statements = ctor.body.statements;
  statements.forEach((stmt, index) => {
    const e = ts.isExpressionStatement(stmt) ? strip(stmt.expression) : null;
    if (e && ts.isCallExpression(e) && e.expression.kind === ts.SyntaxKind.SuperKeyword) {
      if (found || e.arguments.some(ts.isSpreadElement)) bad = true;
      found = { index, call: e };
    }
  });
  if (!found || bad) return null;
  const at = (found as { index: number }).index;
  // No return, no other super, no `this` before the super statement, and nothing a nested function would need of
  // this body's frame beyond what a closure captures.
  const visit = (n: ts.Node, before: boolean): boolean => {
    if (ts.isReturnStatement(n)) return false;
    if (n.kind === ts.SyntaxKind.SuperKeyword && !(ts.isCallExpression(n.parent) && n.parent.expression === n &&
        ts.isExpressionStatement(n.parent.parent) && statements.indexOf(n.parent.parent) === at)) return false;
    if (before && n.kind === ts.SyntaxKind.ThisKeyword) return false;
    if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || (ts.isClassDeclaration(n) || ts.isClassExpression(n))) return true;
    return ts.forEachChild(n, (c) => visit(c, before) ? undefined : true) === undefined;
  };
  for (let i = 0; i < statements.length; i++) if (!visit(statements[i]!, i < at)) return null;
  return found;
}

/** Whether `e` names a page constructor: a global the DOM library declares, or a binding whose initializer is one
 * (or a conditional with one as a branch, Tabster's `typeof CustomEvent !== "undefined" ? CustomEvent : function () {}`),
 * or a binding of another page-based class expression. */
function isPageConstructor(lowerer: Lowerer, e: ts.Expression, depth: number): boolean {
  e = strip(e);
  if (depth > 8) return false;
  if (ts.isConditionalExpression(e)) return isPageConstructor(lowerer, e.whenTrue, depth + 1) || isPageConstructor(lowerer, e.whenFalse, depth + 1);
  if (ts.isClassExpression(e)) return isPageClassBase(lowerer, e, depth + 1);
  if (!ts.isIdentifier(e)) return false;
  const symbol = lowerer.resolveValueSymbol(e);
  const decls = symbol ? lowerer.checker.declarationsOf(symbol) : [];
  if (decls.length === 0) return false;
  // (Node's own declarations of web globals, `@types/node/web-globals/*.d.ts`, describe the same constructor: a Node
  // project's `CustomEvent`.)
  const webGlobal = (d: ts.Node): boolean => /[\\/]@types[\\/]node[\\/]web-globals[\\/][^\\/]+\.d\.ts$/.test(d.getSourceFile().fileName);
  if (decls.every((d) => isPageOwnedDecl(d) || webGlobal(d))) {
    return lowerer.checker.getConstructSignatures(lowerer.typeOf(e)).length > 0;
  }
  if (decls.length !== 1) return false;
  const d = decls[0]!;
  if (!ts.isVariableDeclaration(d) || !d.initializer || !isJsSourceFile(d.getSourceFile())) return false;
  const list = d.parent;
  // A binding nothing reassigns: `var` and `let` only when no assignment names them (the class value is fixed).
  if (ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) === 0 && ts.isIdentifier(d.name) &&
      !bindingNeverReassigned(lowerer, lowerer.resolveValueSymbol(d.name)!, d)) return false;
  return isPageConstructor(lowerer, d.initializer, depth + 1);
}

/** Whether a class expression is one this module lowers: its base a page constructor, its shape the covered one. */
export function isPageClassBase(lowerer: Lowerer, decl: ts.ClassLikeDeclaration, depth = 0): boolean {
  const known = pageBases.get(decl);
  if (known !== undefined) return known;
  pageBases.set(decl, false); // a cycle answers no
  let answer = false;
  if (nativeDyn() && browserTarget() && ts.isClassExpression(decl) && isJsSourceFile(decl.getSourceFile()) &&
      !decl.typeParameters && decl.members.every((m) => ts.isConstructorDeclaration(m)) && decl.members.length <= 1) {
    let outside = true;
    for (let p: ts.Node | undefined = decl.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) if (ts.isFunctionLike(p) || ts.isClassDeclaration(p) || (ts.isClassExpression(p) && p !== decl)) outside = false;
    const heritage = decl.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
    const ctor = decl.members[0] as ts.ConstructorDeclaration | undefined;
    answer = outside && heritage !== undefined && !heritage.typeArguments && superStatement(ctor) !== null &&
      isPageConstructor(lowerer, heritage.expression, depth + 1);
  }
  pageBases.set(decl, answer);
  return answer;
}

/** The class value: the host's page subclass of the lowered base, over the compiled constructor body. */
export function lowerPageClassBase(lowerer: Lowerer, decl: ts.ClassExpression, name: string): IrExpr {
  const loc = locOf(decl);
  const heritage = decl.heritageClauses!.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)!.types[0]!;
  const base = lowerer.coerceToExpected(lowerer.lowerExpr(heritage.expression), DYN);
  const ctor = decl.members[0] as ts.ConstructorDeclaration | undefined;
  const init = ctor ? lowerer.coerceToExpected(lowerInit(lowerer, decl, ctor, name), DYN) : null;
  const args: IrExpr[] = [base, init ?? { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc }, type: DYN, loc },
    { kind: "strLit", value: name, type: STRING, loc }];
  return { kind: "libCall", fn: "js.pageSubclass", args, type: DYN, loc };
}

/** `init(superCall, ...params)`: the constructor body, with `super(args)` binding `this` to `superCall(...args)`. */
function lowerInit(lowerer: Lowerer, decl: ts.ClassExpression, ctor: ts.ConstructorDeclaration, name: string): IrExpr {
  const loc = locOf(ctor);
  const found = superStatement(ctor)!;
  const fnName = lowerer.qualify(decl.getSourceFile(), `%pageclass.${decl.getStart()}`);
  const shapes = lowerer.paramShapes(ctor.parameters);
  const fnCtx = newFnCtx(true, null, null, VOID);
  lowerer.fnStack.push(fnCtx);
  try {
    const superCall = lowerer.declareHiddenLocal("%superCall", DYN);
    const { params, prologue } = lowerer.declareParams(ctor.parameters, shapes);
    const self = lowerer.declareThis(DYN);
    self.mutable = true; // bound by the super statement
    const statements = ctor.body!.statements;
    const before = lowerer.lowerStmts(statements.slice(0, found.index));
    const superArgs = found.call.arguments.map((a) => lowerer.lowerExprExpecting(a, DYN));
    const bind: IrStmt = {
      kind: "assign", localId: self.id, loc: locOf(found.call),
      value: { kind: "dynCall", callee: varRef(superCall.id, DYN, loc), calleeName: "super", args: superArgs, type: DYN, loc: locOf(found.call) },
    };
    const after = lowerer.lowerStmts(statements.slice(found.index + 1));
    const undef: IrExpr = { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc }, type: DYN, loc };
    const body: IrStmt[] = [...prologue, { kind: "varDecl", localId: self.id, init: undef, loc }, ...before, bind, ...after];
    const paramTypes: IrType[] = [DYN, ...params.map((p) => p.type)];
    const lifted: IrFunction = {
      name: fnName,
      sourceName: name || "<anonymous>",
      params: [{ localId: superCall.id, name: "%superCall", type: DYN }, ...params],
      returnType: VOID,
      locals: lowerer.ctx.locals,
      captures: lowerer.ctx.captures!,
      body,
      loc,
    };
    lowerer.liftedFns.push(lifted);
    const closure: IrExpr = { kind: "closure", fnName, captures: lowerer.ctx.captureSources, type: { kind: "func", params: paramTypes, ret: VOID }, loc };
    return closure;
  } finally {
    lowerer.fnStack.pop();
  }
}
