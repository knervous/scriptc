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
 * The built-in keyed collections take the same path (owner decision 12-09, option R): @radix-ui/react-collection's
 * `OrderedDict extends Map` makes real Maps whose prototype is the class's, so the Map constructor's adder runs the
 * class's own `set`, and Map's methods still work on them.
 *
 * The shape this covers: a class expression outside functions, in JavaScript under native dyn, whose members are its
 * constructor (or none), plain methods and `#private` fields, the constructor with plain parameters and one top-level
 * `super(...)` statement without spreads, no `return`, and no `this` or `super` before it. The base is a page
 * constructor (a global the DOM library declares, directly or as a branch of a binding's conditional initializer), the
 * language's Map or Set, or another such class. The methods go on the class's prototype, as the methods of a JavaScript
 * class do, and `super.name(...)` in them (and in the constructor after `super(...)`) calls the base's member on `this`
 * (`js.pageSuper`): @dnd-kit/abstract's ActivationController overrides AbortController's abort and calls it.
 *
 * A `#private` field is one WeakMap per field, keyed by the instance: its initializer runs right after `super(...)`
 * returns, and reading, writing or testing it on an object without it is JavaScript's brand-check TypeError. Each use
 * of a private name must be a form lowered here (a read, an assignment, a compound or logical assignment, `++`/`--`, a
 * call, `#x in o`); any other (a destructuring target, an optional chain) keeps the class refused. */
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, F64, STRING, VOID, type IrExpr, type IrFunction, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { dynUndefinedExpr, nodeThrowExpr, varRef } from "../../ir/build.js";
import { browserTarget, isPageOwnedDecl, nativeDyn } from "../browser-target.js";
import { isJsSourceFile, locOf } from "../program.js";
import { newFnCtx } from "./function-context.js";
import { bindingNeverReassigned } from "./lower-calls.js";
import { lowerCompoundValueToTarget } from "./lower-exprs.js";
import type { Lowerer } from "./lowerer.js";
import { COMPOUND_ASSIGN_OPS } from "./surfaces.js";

const pageBases = new WeakMap<ts.Node, boolean>();

/** The built-in constructors a class over the page may extend besides the page's own: the keyed collections, whose
 * instances are the runtime's own collections with the class's prototype in front. */
const BUILTIN_BASES: ReadonlySet<string> = new Set(["Map", "Set"]);

function strip(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

/** `super.name(...)`: a call of a member of the base. */
function superMemberCall(n: ts.Node): boolean {
  return ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n && ts.isIdentifier(n.parent.name) &&
    ts.isCallExpression(n.parent.parent) && n.parent.parent.expression === n.parent;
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
  // No return, no other super call, no `this` or `super.name(...)` before the super statement, and nothing a nested
  // function would need of this body's frame beyond what a closure captures.
  // (A `return` inside an arrow function returns from the arrow: @dnd-kit/dom's ResizeNotifier passes super() a callback
  // that returns early.)
  const visit = (n: ts.Node, before: boolean, inArrow = false): boolean => {
    if (ts.isReturnStatement(n) && !inArrow) return false;
    if (n.kind === ts.SyntaxKind.SuperKeyword && !(ts.isCallExpression(n.parent) && n.parent.expression === n &&
        ts.isExpressionStatement(n.parent.parent) && statements.indexOf(n.parent.parent) === at) && (before || !superMemberCall(n))) return false;
    if (before && n.kind === ts.SyntaxKind.ThisKeyword) return false;
    if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || (ts.isClassDeclaration(n) || ts.isClassExpression(n))) return true;
    const arrow = inArrow || ts.isArrowFunction(n);
    return ts.forEachChild(n, (c) => visit(c, before, arrow) ? undefined : true) === undefined;
  };
  for (let i = 0; i < statements.length; i++) if (!visit(statements[i]!, i < at)) return null;
  return found;
}

/** Whether `e` names a page constructor: a global the DOM library declares, the language's Map or Set, or a binding whose
 * initializer is one (or a conditional with one as a branch, Tabster's
 * `typeof CustomEvent !== "undefined" ? CustomEvent : function () {}`), or a binding of another page-based class
 * expression. */
function isPageConstructor(lowerer: Lowerer, e: ts.Expression, depth: number): boolean {
  e = strip(e);
  if (depth > 8) return false;
  if (ts.isConditionalExpression(e)) return isPageConstructor(lowerer, e.whenTrue, depth + 1) || isPageConstructor(lowerer, e.whenFalse, depth + 1);
  if (ts.isClassExpression(e)) return isPageClassBase(lowerer, e, depth + 1);
  if (!ts.isIdentifier(e)) return false;
  if (BUILTIN_BASES.has(e.text) && lowerer.isStdlibGlobal(e, e.text)) return true;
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

/** Whether the base can be a built-in collection (Map, Set), through the same bindings isPageConstructor follows. */
function reachesBuiltinBase(lowerer: Lowerer, e: ts.Expression, depth = 0): boolean {
  e = strip(e);
  if (depth > 8) return false;
  if (ts.isConditionalExpression(e)) return reachesBuiltinBase(lowerer, e.whenTrue, depth + 1) || reachesBuiltinBase(lowerer, e.whenFalse, depth + 1);
  if (ts.isClassExpression(e)) {
    const heritage = e.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
    return heritage !== undefined && reachesBuiltinBase(lowerer, heritage.expression, depth + 1);
  }
  if (!ts.isIdentifier(e)) return false;
  if (BUILTIN_BASES.has(e.text) && lowerer.isStdlibGlobal(e, e.text)) return true;
  const symbol = lowerer.resolveValueSymbol(e);
  const decls = symbol ? lowerer.checker.declarationsOf(symbol) : [];
  const d = decls.length === 1 ? decls[0]! : null;
  return d !== null && ts.isVariableDeclaration(d) && d.initializer !== undefined && reachesBuiltinBase(lowerer, d.initializer, depth + 1);
}

/** A method the class's prototype can hold as a plain function: named by an identifier or a string, with a body, neither
 * static, async nor a generator. */
function plainMethod(m: ts.ClassElement): m is ts.MethodDeclaration {
  return ts.isMethodDeclaration(m) && !!m.body && !m.asteriskToken && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) &&
    !ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword || x.kind === ts.SyntaxKind.AsyncKeyword);
}

/** An instance field with a private name (`#keys;`, `#count = 0;`): no modifiers or decorators. */
function privateField(m: ts.ClassElement): m is ts.PropertyDeclaration & { name: ts.PrivateIdentifier } {
  return ts.isPropertyDeclaration(m) && ts.isPrivateIdentifier(m.name) && !(m as { modifiers?: readonly ts.Node[] }).modifiers?.length &&
    !m.questionToken && !m.exclamationToken;
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

/** Whether a use of a private name is one of the forms lowered here. */
function privateUseCovered(id: ts.PrivateIdentifier): boolean {
  const p = id.parent;
  if (ts.isBinaryExpression(p) && p.left === id) return p.operatorToken.kind === ts.SyntaxKind.InKeyword;
  if (!ts.isPropertyAccessExpression(p) || p.name !== id) return false;
  if (p.questionDotToken || (p.flags & ts.NodeFlags.OptionalChain) !== 0) return false;
  // Climb parentheses and literals: an access inside an array or object literal that is a destructuring target is a
  // write this module does not lower.
  let top: ts.Node = p;
  let literal = false;
  for (;;) {
    const up = top.parent;
    if (ts.isParenthesizedExpression(up)) { top = up; continue; }
    if (ts.isArrayLiteralExpression(up) || ts.isObjectLiteralExpression(up) || ts.isSpreadElement(up) || ts.isSpreadAssignment(up) ||
        ts.isShorthandPropertyAssignment(up) || (ts.isPropertyAssignment(up) && up.initializer === top)) {
      literal = true;
      top = up;
      continue;
    }
    break;
  }
  const up = top.parent;
  const target = (ts.isBinaryExpression(up) && up.left === top && isAssignmentOperator(up.operatorToken.kind)) ||
    ((ts.isForOfStatement(up) || ts.isForInStatement(up)) && up.initializer === top);
  if (literal) return !target;
  const update = (ts.isPrefixUnaryExpression(up) || ts.isPostfixUnaryExpression(up)) &&
    (up.operator === ts.SyntaxKind.PlusPlusToken || up.operator === ts.SyntaxKind.MinusMinusToken);
  const callee = ts.isCallExpression(up) && up.expression === top;
  // A parenthesized access is lowered only as a read.
  if (top !== p) return !target && !update && !callee;
  if (callee) return !(up as ts.CallExpression).questionDotToken && !(up as ts.CallExpression).arguments.some(ts.isSpreadElement);
  return true;
}

/** Whether every use of the class's private names is a form lowered here, and none sits in a nested class. */
function privateUsesCovered(decl: ts.ClassExpression, names: ReadonlySet<string>): boolean {
  if (names.size === 0) return true;
  let ok = true;
  const visit = (n: ts.Node, nested: boolean): void => {
    if (!ok) return;
    if (ts.isPrivateIdentifier(n) && names.has(n.text) && !(ts.isPropertyDeclaration(n.parent) && n.parent.name === n)) {
      if (nested || !privateUseCovered(n)) { ok = false; return; }
    }
    ts.forEachChild(n, (c) => visit(c, nested || ts.isClassExpression(c) || ts.isClassDeclaration(c)));
  };
  for (const m of decl.members) visit(m, false);
  return ok;
}

/** Whether a class expression is one this module lowers: its base a page constructor, its shape the covered one. */
export function isPageClassBase(lowerer: Lowerer, decl: ts.ClassLikeDeclaration, depth = 0): boolean {
  const known = pageBases.get(decl);
  if (known !== undefined) return known;
  pageBases.set(decl, false); // a cycle answers no
  let answer = false;
  if (nativeDyn() && browserTarget() && ts.isClassExpression(decl) && isJsSourceFile(decl.getSourceFile()) &&
      !decl.typeParameters && decl.members.every((m) => ts.isConstructorDeclaration(m) || plainMethod(m) || privateField(m)) &&
      decl.members.filter(ts.isConstructorDeclaration).length <= 1) {
    let outside = true;
    for (let p: ts.Node | undefined = decl.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) if (ts.isFunctionLike(p) || ts.isClassDeclaration(p) || (ts.isClassExpression(p) && p !== decl)) outside = false;
    const heritage = decl.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
    const ctor = decl.members.find(ts.isConstructorDeclaration);
    const fields = decl.members.filter(privateField);
    const names = new Set(fields.map((f) => f.name.text));
    // Fields initialize after the constructor's super(...): a class with fields needs a constructor of its own.
    answer = outside && heritage !== undefined && !heritage.typeArguments && superStatement(ctor) !== null &&
      (fields.length === 0 || ctor !== undefined) && names.size === fields.length && privateUsesCovered(decl, names) &&
      isPageConstructor(lowerer, heritage.expression, depth + 1);
  }
  pageBases.set(decl, answer);
  return answer;
}

/** The class value: the host's page subclass of the lowered base, over the compiled constructor body, its methods on
 * its prototype. */
export function lowerPageClassBase(lowerer: Lowerer, decl: ts.ClassExpression, name: string): IrExpr {
  const loc = locOf(decl);
  const heritage = decl.heritageClauses!.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)!.types[0]!;
  const methods = decl.members.filter(plainMethod);
  const fields = decl.members.filter(privateField);
  const ctor = decl.members.find(ts.isConstructorDeclaration);
  // Over Map or Set the runtime's builder makes real collections (js.builtinSubclass, js.builtinSuper): a program with no
  // such class links none of it.
  const builtin = reachesBuiltinBase(lowerer, heritage.expression);
  if (builtin) lowerer.pageClassBuiltinBase = true;
  const prefix = `%g.${lowerer.qualify(decl.getSourceFile(), `%pageclass.${decl.getStart()}`)}`;
  const stmts: IrStmt[] = [];
  // The base, held for the super member calls of the methods and the constructor.
  const superInCtor = ctor !== undefined && hasSuperMemberCall(ctor);
  const baseId = methods.length || superInCtor ? `${prefix}.base` : null;
  let base = lowerer.coerceToExpected(lowerer.lowerExpr(heritage.expression), DYN);
  if (baseId) {
    lowerer.globalsList.push({ id: baseId, name: `${name || "<anonymous>"} base`, type: DYN, mutable: true });
    stmts.push({ kind: "assign", localId: baseId, value: base, loc });
    base = varRef(baseId, DYN, loc);
  }
  // One WeakMap per private field.
  if (fields.length) {
    const stores = new Map<string, string>();
    for (const field of fields) {
      const id = `${prefix}.${field.name.text}`;
      lowerer.globalsList.push({ id, name: `${name || "<anonymous>"} ${field.name.text}`, type: DYN, mutable: true });
      stores.set(field.name.text, id);
      const weakMap: IrExpr = { kind: "libCall", fn: "dyn.construct", type: DYN, loc, args: [
        { kind: "libCall", fn: "dyn.collectionCtor", args: [{ kind: "strLit", value: "WeakMap", type: STRING, loc }], type: DYN, loc },
        { kind: "dynArrLit", elems: [], type: DYN, loc },
        { kind: "strLit", value: "WeakMap", type: STRING, loc },
      ] };
      stmts.push({ kind: "assign", localId: id, value: weakMap, loc });
    }
    lowerer.pageClassPrivates.set(decl, stores);
  }
  // The class's own name inside its body (`new _OrderedDict(...)` in a method) reads the class value.
  const selfId = decl.name ? `${prefix}.self` : null;
  if (selfId) {
    const self = { id: selfId, name: decl.name!.text, type: DYN, mutable: true };
    lowerer.globalsList.push(self);
    lowerer.globalsByDeclNode.set(decl, self);
  }
  const init = ctor ? lowerer.coerceToExpected(lowerInit(lowerer, decl, ctor, name, baseId, fields, builtin), DYN) : null;
  const args: IrExpr[] = [base, init ?? dynUndefinedExpr(loc), { kind: "strLit", value: name, type: STRING, loc }];
  const made: IrExpr = { kind: "libCall", fn: builtin ? "js.builtinSubclass" : "js.pageSubclass", args, type: DYN, loc };
  if (stmts.length === 0 && !selfId && !methods.length) return made;
  const cls = lowerer.declareHiddenLocal("%pageclass", DYN);
  stmts.push({ kind: "varDecl", localId: cls.id, init: made, loc });
  if (selfId) stmts.push({ kind: "assign", localId: selfId, value: varRef(cls.id, DYN, loc), loc });
  const dynOf = (value: IrExpr): IrExpr => lowerer.coerceToExpected(value, DYN);
  const yes = dynOf({ kind: "boolLit", value: true, type: BOOL, loc });
  for (const method of methods) {
    const methodName = (method.name as ts.Identifier | ts.StringLiteral).text;
    const value = withPageSuper(lowerer, baseId!, builtin, () => lowerer.lowerLambda(method));
    const descriptor: IrExpr = { kind: "dynObjLit", type: DYN, loc, fields: [
      { key: { kind: "strLit", value: "value", type: STRING, loc }, value: dynOf(value) },
      { key: { kind: "strLit", value: "writable", type: STRING, loc }, value: yes },
      { key: { kind: "strLit", value: "configurable", type: STRING, loc }, value: yes },
    ] };
    const prototype: IrExpr = { kind: "dynKeyGet", value: varRef(cls.id, DYN, loc), key: { kind: "strLit", value: "prototype", type: STRING, loc }, type: DYN, loc };
    stmts.push({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.defineProperty", args: [prototype,
      dynOf({ kind: "strLit", value: methodName, type: STRING, loc }), descriptor], type: DYN, loc }, loc });
  }
  return { kind: "seqExpr", stmts, result: varRef(cls.id, DYN, loc), type: DYN, loc };
}

/** Whether the constructor calls a member of the base (`super.keys()`). */
function hasSuperMemberCall(ctor: ts.ConstructorDeclaration): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (n.kind === ts.SyntaxKind.SuperKeyword && superMemberCall(n)) found = true;
    else ts.forEachChild(n, visit);
  };
  visit(ctor);
  return found;
}

/** `lower()` with `super.name(...)` calling the base's member on `this` (the base held in `baseId`; `builtin`: the base
 * can be Map or Set). */
function withPageSuper<T>(lowerer: Lowerer, baseId: string, builtin: boolean, lower: () => T): T {
  const previous = lowerer.pageClassSuper;
  lowerer.pageClassSuper = (call, access) => {
    const loc = locOf(call);
    if (call.arguments.some(ts.isSpreadElement)) lowerer.unsupported("SC1090", call, "spread arguments of a super method call in a class over a page constructor");
    const local = lowerer.resolveThis();
    const self: IrExpr = local ? lowerer.coerceToExpected(varRef(local.id, local.type, loc), DYN) : { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc };
    return { kind: "libCall", fn: builtin ? "js.builtinSuper" : "js.pageSuper", type: DYN, loc, args: [varRef(baseId, DYN, loc), self,
      lowerer.coerceToExpected({ kind: "strLit", value: access.name.text, type: STRING, loc }, DYN),
      { kind: "dynArrLit", elems: call.arguments.map((a) => lowerer.lowerExprExpecting(a, DYN)), type: DYN, loc }] };
  };
  try {
    return lower();
  } finally {
    lowerer.pageClassSuper = previous;
  }
}

/** `init(superCall, ...params)`: the constructor body, with `super(args)` binding `this` to `superCall(...args)`, then
 * the private fields' initializers. */
function lowerInit(lowerer: Lowerer, decl: ts.ClassExpression, ctor: ts.ConstructorDeclaration, name: string, baseId: string | null,
  fields: readonly (ts.PropertyDeclaration & { name: ts.PrivateIdentifier })[], builtin: boolean): IrExpr {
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
    const rest = (): IrStmt[] => {
      // The fields, in declaration order, as soon as super(...) returns: each initializer's value, then the brand.
      const initialized: IrStmt[] = [];
      const stores = lowerer.pageClassPrivates.get(decl);
      for (const field of fields) {
        const at = locOf(field);
        const value = field.initializer ? lowerer.lowerExprExpecting(field.initializer, DYN) : dynUndefinedExpr(at);
        const v = lowerer.declareHiddenLocal("%privateInit", DYN);
        const store = stores!.get(field.name.text)!;
        const me = (): IrExpr => varRef(self.id, DYN, at);
        initialized.push({ kind: "varDecl", localId: v.id, init: value, loc: at },
          { kind: "if", cond: weakHas(store, me(), at), then: [{ kind: "exprStmt", expr: nodeThrowExpr(1, "", `Cannot initialize ${field.name.text} twice on the same object`, VOID, at), loc: at }], else_: null, loc: at },
          { kind: "exprStmt", expr: weakCall(store, "set", [me(), varRef(v.id, DYN, at)], at), loc: at });
      }
      return [...initialized, ...lowerer.lowerStmts(statements.slice(found.index + 1))];
    };
    const after = baseId ? withPageSuper(lowerer, baseId, builtin, rest) : rest();
    const body: IrStmt[] = [...prologue, { kind: "varDecl", localId: self.id, init: dynUndefinedExpr(loc), loc }, ...before, bind, ...after];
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

/* ── #private fields ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** The WeakMap global of a private name a class over a page constructor declares (the nearest class that declares the
 * name, as JavaScript scopes private names), or null. */
export function pagePrivateStore(lowerer: Lowerer, priv: ts.PrivateIdentifier): string | null {
  if (lowerer.pageClassPrivates.size === 0) return null;
  for (let n: ts.Node | undefined = priv.parent; n; n = n.parent) {
    if (!ts.isClassDeclaration(n) && !ts.isClassExpression(n)) continue;
    const declares = n.members.some((m) => m.name !== undefined && ts.isPrivateIdentifier(m.name) && m.name.text === priv.text);
    if (!declares) continue;
    return lowerer.pageClassPrivates.get(n)?.get(priv.text) ?? null;
  }
  return null;
}

function weakCall(store: string, method: "get" | "set" | "has", args: IrExpr[], loc: SrcLoc): IrExpr {
  return { kind: "dynInvoke", recv: varRef(store, DYN, loc), method, calleeName: `WeakMap.prototype.${method}`, args, type: DYN, loc };
}

function weakHas(store: string, value: IrExpr, loc: SrcLoc): IrExpr {
  return { kind: "dynTest", test: "truthy", value: weakCall(store, "has", [value], loc), type: BOOL, loc };
}

/** `then` for an `o` that has the private member, else JavaScript's TypeError (`type`: the replaced expression's). */
function brandChecked(store: string, priv: string, o: () => IrExpr, mode: "read" | "write", then: IrExpr, type: IrType, loc: SrcLoc): IrExpr {
  const fail = (message: string): IrExpr => nodeThrowExpr(1, "", message, type, loc);
  const nullish = (unit: "null" | "undefined"): IrExpr =>
    fail(mode === "write" ? `Cannot set properties of ${unit} (setting '${priv}')` : `Cannot read properties of ${unit} (reading '${priv}')`);
  const brand = mode === "write" ? `Cannot write private member ${priv} to an object whose class did not declare it`
    : `Cannot read private member ${priv} from an object whose class did not declare it`;
  return {
    kind: "ternary", cond: weakHas(store, o(), loc), then, type, loc,
    else_: { kind: "ternary", cond: { kind: "dynTest", test: "null", value: o(), type: BOOL, loc }, then: nullish("null"), type, loc,
      else_: { kind: "ternary", cond: { kind: "dynTest", test: "undefined", value: o(), type: BOOL, loc }, then: nullish("undefined"), else_: fail(brand), type, loc } },
  };
}

type PrivateAccess = ts.PropertyAccessExpression & { name: ts.PrivateIdentifier };

function pageAccess(lowerer: Lowerer, e: ts.Expression): { access: PrivateAccess; store: string } | null {
  if (!ts.isPropertyAccessExpression(e) || !ts.isPrivateIdentifier(e.name)) return null;
  const store = pagePrivateStore(lowerer, e.name);
  return store ? { access: e as PrivateAccess, store } : null;
}

/** The receiver, evaluated once into a local. */
function receiverLocal(lowerer: Lowerer, access: PrivateAccess, loc: SrcLoc): { stmts: IrStmt[]; o: () => IrExpr } {
  const r = lowerer.declareHiddenLocal("%privateRecv", DYN);
  return { stmts: [{ kind: "varDecl", localId: r.id, init: lowerer.coerceToExpected(lowerer.lowerExpr(access.expression), DYN), loc }], o: () => varRef(r.id, DYN, loc) };
}

/** `o.#x`. */
export function lowerPagePrivateRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
  const found = pageAccess(lowerer, expr);
  if (!found) return null;
  const loc = locOf(expr);
  const { stmts, o } = receiverLocal(lowerer, found.access, loc);
  const read = brandChecked(found.store, found.access.name.text, o, "read", weakCall(found.store, "get", [o()], loc), DYN, loc);
  return { kind: "seqExpr", stmts, result: read, type: DYN, loc };
}

/** The receiver, the brand check with the read's message, and the old value, for an update of `o.#x`. */
function updateStart(lowerer: Lowerer, found: { access: PrivateAccess; store: string }, loc: SrcLoc): { stmts: IrStmt[]; o: () => IrExpr; old: { id: string; type: IrType } } {
  const { stmts, o } = receiverLocal(lowerer, found.access, loc);
  const old = lowerer.declareHiddenLocal("%privateOld", DYN);
  stmts.push({ kind: "varDecl", localId: old.id, init: brandChecked(found.store, found.access.name.text, o, "read", weakCall(found.store, "get", [o()], loc), DYN, loc), loc });
  return { stmts, o, old: { id: old.id, type: DYN } };
}

/** `o.#x = v` and `o.#x op= v`: the statements, and the assigned value. */
export function lowerPagePrivateWrite(lowerer: Lowerer, expr: ts.BinaryExpression): { stmts: IrStmt[]; value: IrExpr } | null {
  const found = pageAccess(lowerer, expr.left);
  if (!found) return null;
  const loc = locOf(expr);
  if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) {
    const compound = COMPOUND_ASSIGN_OPS[expr.operatorToken.kind];
    // Logical assignment (??=, ||=, &&=) is lowerShortCircuitAssignment's, which takes pagePrivateTarget.
    if (compound === undefined) return null;
    const { stmts, o, old } = updateStart(lowerer, found, loc);
    const computed = lowerer.coerceToExpected(lowerCompoundValueToTarget(lowerer, expr, compound, old), DYN);
    const v = lowerer.declareHiddenLocal("%privateValue", DYN);
    stmts.push({ kind: "varDecl", localId: v.id, init: computed, loc },
      { kind: "exprStmt", expr: weakCall(found.store, "set", [o(), varRef(v.id, DYN, loc)], loc), loc });
    return { stmts, value: varRef(v.id, DYN, loc) };
  }
  // The receiver, then the value, then the brand check and the write, in JavaScript's order.
  const { stmts, o } = receiverLocal(lowerer, found.access, loc);
  const v = lowerer.declareHiddenLocal("%privateValue", DYN);
  stmts.push({ kind: "varDecl", localId: v.id, init: lowerer.lowerExprExpecting(expr.right, DYN), loc });
  stmts.push({ kind: "exprStmt", expr: brandChecked(found.store, found.access.name.text, o, "write",
    weakCall(found.store, "set", [o(), varRef(v.id, DYN, loc)], loc), DYN, loc), loc });
  return { stmts, value: varRef(v.id, DYN, loc) };
}

/** `o.#x++` / `--o.#x`: read, ToNumeric, step, write. */
export function lowerPagePrivateIncDec(lowerer: Lowerer, expr: ts.PrefixUnaryExpression | ts.PostfixUnaryExpression, prefix: boolean): IrExpr | null {
  const found = pageAccess(lowerer, expr.operand);
  if (!found) return null;
  const loc = locOf(expr);
  const { stmts, o, old } = updateStart(lowerer, found, loc);
  const n = lowerer.declareHiddenLocal("%privateNumber", F64);
  stmts.push({ kind: "varDecl", localId: n.id, loc, init: { kind: "dynCheck", type: F64, loc,
    value: { kind: "libCall", fn: "dyn.toNumeric", args: [varRef(old.id, DYN, loc)], type: DYN, loc } } });
  const next = lowerer.declareHiddenLocal("%privateNext", F64);
  stmts.push({ kind: "varDecl", localId: next.id, loc, init: { kind: "bin", op: expr.operator === ts.SyntaxKind.PlusPlusToken ? "+" : "-",
    left: varRef(n.id, F64, loc), right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc } },
  { kind: "exprStmt", expr: weakCall(found.store, "set", [o(), lowerer.coerceToExpected(varRef(next.id, F64, loc), DYN)], loc), loc });
  return { kind: "seqExpr", stmts, result: varRef(prefix ? next.id : n.id, F64, loc), type: F64, loc };
}

/** `o.#f(args)`: the brand check, then the field's value called with `o` as `this`. */
export function lowerPagePrivateCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.questionDotToken) return null;
  const found = pageAccess(lowerer, call.expression);
  if (!found) return null;
  const loc = locOf(call);
  const { stmts, o } = receiverLocal(lowerer, found.access, loc);
  const callee = brandChecked(found.store, found.access.name.text, o, "read", weakCall(found.store, "get", [o()], loc), DYN, loc);
  const args = call.arguments.map((a) => lowerer.lowerExprExpecting(a, DYN));
  return { kind: "seqExpr", stmts, loc, type: DYN,
    result: { kind: "dynCall", callee, receiver: o(), calleeName: call.expression.getText(), args, type: DYN, loc } };
}

/** `#x in o`: the brand test; a non-object right operand throws JavaScript's TypeError. */
export function lowerPagePrivateIn(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr | null {
  if (!ts.isPrivateIdentifier(expr.left)) return null;
  const store = pagePrivateStore(lowerer, expr.left);
  if (!store) return null;
  const loc = locOf(expr);
  const tmp = lowerer.declareHiddenLocal("%privateIn", DYN);
  const value = (): IrExpr => varRef(tmp.id, DYN, loc);
  const prefix = `Cannot use 'in' operator to search for '${expr.left.text}' in `;
  const test: IrExpr = {
    kind: "ternary", type: BOOL, loc,
    cond: { kind: "logical", op: "&&", left: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "nullish", value: value(), type: BOOL, loc }, type: BOOL, loc },
      right: { kind: "logical", op: "||", left: { kind: "dynTest", test: "object", value: value(), type: BOOL, loc },
        right: { kind: "dynTest", test: "function", value: value(), type: BOOL, loc }, type: BOOL, loc }, type: BOOL, loc },
    then: weakHas(store, value(), loc),
    else_: { kind: "libCall", fn: "error.nodeThrow", type: BOOL, loc, args: [
      { kind: "numLit", value: 1, type: F64, loc }, { kind: "strLit", value: "", type: STRING, loc },
      { kind: "strConcat", left: { kind: "strLit", value: prefix, type: STRING, loc }, right: lowerer.ensureString(value(), expr.left), type: STRING, loc }] },
  };
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: tmp.id, init: lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN), loc }], result: test, type: BOOL, loc };
}

/** The read and the write of `o.#x` for a short-circuit assignment (`o.#x ??= v`): the receiver once and the brand check
 * (the read's message) in `prefix`. Null for any other target. */
export function pagePrivateTarget(lowerer: Lowerer, target: ts.Expression, prefix: IrStmt[]):
  { read: IrExpr; storage: IrType; write: (value: IrExpr) => IrStmt } | null {
  const found = pageAccess(lowerer, target);
  if (!found) return null;
  const loc = locOf(target);
  const { stmts, o, old } = updateStart(lowerer, found, loc);
  prefix.push(...stmts);
  return {
    read: varRef(old.id, DYN, loc),
    storage: DYN,
    write: (value) => ({ kind: "exprStmt", expr: weakCall(found.store, "set", [o(), lowerer.coerceToExpected(value, DYN)], loc), loc }),
  };
}
