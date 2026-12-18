/* Untyped JavaScript on the native page lane (native any): an expression whose inferred type has no typed lowering runs as
 * JavaScript runs it, on checked-dynamic values.
 *
 * The checker infers types for JavaScript from what it sees assigned (`let starts = cond ? [0] : new Uint32Array(1)`), and
 * a method or member read on such a union has no typed form. The value itself is fine: every operand has an untyped form.
 * So when the typed lowering of a method call, a call, a member read or a member write refuses, the same operation is lowered over the
 * operands' untyped values. If that refuses too, the first refusal stands. */
import * as ts from "../../ts7/adapter.js";
import { BOOL, DYN, VOID, isUnitType, type IrExpr, type IrStmt } from "../../../ir/ir.js";
import { dynUndefinedExpr, strLit, varRef } from "../../../ir/build.js";
import { llvmLaneTarget, nativeAnyEnabled, tsUntyped } from "../../browser-target.js";
import { isJsSourceFile, locOf } from "../../program.js";
import type { ScrDiagnostic } from "../../../diagnostics/diagnostic.js";
import { isConstAssertionTypeNode } from "../../type-mapper.js";
import { PoisonError, type Lowerer } from "../lowerer.js";
import { checkedIterableSpread } from "../checked-iterable-spread.js";
import { checkedPromiseAll } from "../checked-promise-all.js";
import { dynCallArgs } from "../lower-calls.js";
import { lowerDynObjectLiteral } from "./object-literals.js";
import { isNarrowedCollection, isUntypedVariable, untypedVariablesOf } from "../untyped-slots.js";
import { isTested } from "./tested.js";
import { isAssertingCall } from "../generic-results.js";
import { goesToHeldSlot } from "../null-slots.js";
import { lowerSpreadArgsCall } from "../call-arguments.js";

const isUpdate = (n: ts.Node | undefined): n is ts.PrefixUnaryExpression | ts.PostfixUnaryExpression =>
  n !== undefined && (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken);

/** The member an assignment, a compound assignment or an update writes, or null. */
function writtenMember(expr: ts.Expression): ts.PropertyAccessExpression | ts.ElementAccessExpression | null {
  let target = ts.isBinaryExpression(expr) && ts.isAssignmentOperator(expr.operatorToken.kind) ? expr.left : isUpdate(expr) ? expr.operand as ts.Expression : null;
  while (target && ts.isParenthesizedExpression(target)) target = target.expression;
  return target && (ts.isElementAccessExpression(target) || ts.isPropertyAccessExpression(target) && ts.isIdentifier(target.name)) ? target : null;
}

const enabledFor = (node: ts.Node): boolean => llvmLaneTarget() && nativeAnyEnabled() && (tsUntyped() || isJsSourceFile(node.getSourceFile()));

/** The nodes refused both ways inside the outermost attempt, so that nested retries do not multiply. */
const refused = new Map<ts.Node, ScrDiagnostic[]>();
let depth = 0;

/** `(x as Toggle).condition` where it is tested, over a value that need not be a Toggle: the member is read from the value
 * as it is, and can be missing. Null for any other expression. */
function probedMember(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
  if (!ts.isPropertyAccessExpression(expr) || !ts.isIdentifier(expr.name) || expr.questionDotToken || !isTested(expr)) return null;
  let value: ts.Expression = expr.expression, asserted = false;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isTypeAssertion(value)) { asserted ||= !ts.isParenthesizedExpression(value); value = value.expression; }
  if (!asserted) return null;
  const from = lowerer.typeOf(value), held = lowerer.mapTypeOf(from);
  if (!held || !(held.kind === "dyn" || held.kind === "union" || held.kind === "object" || held.kind === "record") ||
      (from.flags & ts.TypeFlags.Any) === 0 && lowerer.checker.isTypeAssignableTo(from, lowerer.typeOf(expr.expression))) return null;
  const untyped = untypedValue(lowerer, value), loc = locOf(expr);
  return untyped && { kind: "dynKeyGet", value: untyped, key: strLit(expr.name.text, loc), type: DYN, loc };
}

/** `allowed.indexOf(value as T)` with `value` unknown: a value of any kind is looked for, so the assertion checks nothing.
 * Null for any other call. */
function askedForAny(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
  if (!ts.isCallExpression(expr) || expr.questionDotToken || !ts.isPropertyAccessExpression(expr.expression) || expr.expression.questionDotToken || expr.arguments.nodes.length !== 1) return null;
  const { name, expression: list } = expr.expression;
  if (!/^(indexOf|lastIndexOf|includes|has)$/.test(name.text)) return null;
  let value: ts.Expression = expr.arguments.nodes[0]!, asserted = false;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isTypeAssertion(value)) { asserted ||= !ts.isParenthesizedExpression(value); value = value.expression; }
  const kind = asserted && lowerer.mapTypeOf(lowerer.typeOf(value))?.kind === "dyn" ? lowerer.mapTypeOf(lowerer.typeOf(list))?.kind : undefined;
  if (kind !== "array" && kind !== "set" && kind !== "map") return null;
  const recv = untypedValue(lowerer, list), arg = untypedValue(lowerer, value), result = lowerer.mapTypeOf(lowerer.typeOf(expr)), loc = locOf(expr);
  return recv && arg && result && lowerer.coerceToExpected({ kind: "dynInvoke", recv, method: name.text, calleeName: expr.expression.getText(), args: [arg], type: DYN, loc }, result);
}

/** `this.editor.getSelections().length` after `hasModel()`: the class's method can answer null, the interface the guard
 * narrowed to says it doesn't. Where a member, a call, a spread or a loop needs the value, null throws as it does in JavaScript. */
function receiver(lowerer: Lowerer, expr: ts.Expression, value: IrExpr): IrExpr {
  if (value.type.kind !== "union" || !(ts.isCallExpression(expr) || ts.isPropertyAccessExpression(expr))) return value;
  const arms = lowerer.unions.get(value.type.unionId)?.arms ?? [], rest = arms.filter((arm) => !isUnitType(arm));
  if (rest.length !== 1 || !arms.some((arm) => arm.kind === "nullT")) return value;
  let node: ts.Node = expr;
  while (node.parent && ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const { parent } = node;
  if (!parent || !((ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent) || ts.isCallExpression(parent)) && parent.expression === node && !parent.questionDotToken ||
      ts.isSpreadElement(parent) || ts.isForOfStatement(parent) && parent.expression === node)) return value;
  const type = lowerer.typeOf(expr);
  if ((type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 || [type, ...ts.constituentTypes(type)].some((part) => (part.flags & ts.TypeFlags.Null) !== 0)) return value;
  const helper = lowerer.narrowedArmHelper(value.type.unionId, rest[0]!, value.loc);
  return helper ? { kind: "call", callee: helper, args: [value], type: rest[0]!, loc: value.loc } : value;
}

export function lowerOrUntyped(lowerer: Lowerer, expr: ts.Expression, typed: () => IrExpr): IrExpr {
  const value = eitherWay(lowerer, expr, typed);
  return tsUntyped() && !isJsSourceFile(expr.getSourceFile()) ? receiver(lowerer, expr, assertedResult(lowerer, expr, value)) : value;
}

/** `settings.getValue<number>("delay")` (generic-results.ts) where undefined can go: the value before its check. */
function assertedResult(lowerer: Lowerer, expr: ts.Expression, value: IrExpr): IrExpr {
  // (An overload's result is extracted from the implementation's union.)
  const raw = value.kind === "dynCheck" && value.value.type.kind === "dyn" ? value.value : value.kind === "call" && value.callee.startsWith("%union.narrow") && value.args.length === 1 ? value.args[0]! : null;
  if (!raw || !isAssertingCall(lowerer, expr)) return value;
  let outer: ts.Expression = expr;
  while (outer.parent && (ts.isParenthesizedExpression(outer.parent) || ts.isConditionalExpression(outer.parent) && outer.parent.condition !== outer || ts.isBinaryExpression(outer.parent) && outer.parent.right === outer &&
      (outer.parent.operatorToken.kind === ts.SyntaxKind.BarBarToken || outer.parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken))) outer = outer.parent as ts.Expression;
  const to = ts.isBinaryExpression(outer.parent) && outer.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && outer.parent.right === outer && ts.isIdentifier(outer.parent.left) ? lowerer.resolveValueSymbol(outer.parent.left) : null;
  const variable = to && lowerer.checker.valueDeclarationOf(to);
  if (variable && ts.isVariableDeclaration(variable) && isUntypedVariable(lowerer, variable.name)) return raw;
  const context = lowerer.checker.getContextualType(outer), takes = ts.TypeFlags.Undefined | ts.TypeFlags.Any | ts.TypeFlags.Unknown;
  return isTested(expr) || ts.isVariableDeclaration(outer.parent) || goesToHeldSlot(lowerer, outer) ||
    context && (context.isUnionType() ? ts.constituentTypes(context) : [context]).some((part) => (part.flags & takes) !== 0) ? raw : value;
}

/** `this.tags.add(tag)`, `container.children.get(id)`, `this.shapes.length`: a call or member read on a collection field that a
 * subclass narrows (untyped-slots.ts). The collection may be the subclass's, of another element type. */
function onNarrowedCollection(lowerer: Lowerer, expr: ts.Expression): boolean {
  const target = ts.isCallExpression(expr) ? expr.expression : expr;
  if (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) return false;
  let receiver = target.expression;
  while (ts.isParenthesizedExpression(receiver) || ts.isNonNullExpression(receiver)) receiver = receiver.expression;
  if (!ts.isPropertyAccessExpression(receiver)) return false;
  const symbol = lowerer.checker.getSymbolAtLocation(receiver.name), declaration = symbol && lowerer.checker.valueDeclarationOf(symbol);
  return declaration !== undefined && isNarrowedCollection(lowerer, declaration);
}

function eitherWay(lowerer: Lowerer, expr: ts.Expression, typed: () => IrExpr): IrExpr {
  if (tsUntyped() && !isJsSourceFile(expr.getSourceFile())) {
    const probed = probedMember(lowerer, expr) ?? askedForAny(lowerer, expr);
    if (probed) return probed;
    if (llvmLaneTarget() && nativeAnyEnabled() && onNarrowedCollection(lowerer, expr)) {
      const value = untyped(lowerer, expr);
      if (value) return value;
    }
  }
  // An assertion between types without a conversion: the untyped value, checked as the asserted type.
  if (tsUntyped() && (ts.isAsExpression(expr) || ts.isTypeAssertion(expr)) && !isJsSourceFile(expr.getSourceFile()) && !isConstAssertionTypeNode(expr.type)) {
    return retrying(lowerer, expr, typed, () => {
      const value = untypedValue(lowerer, expr.expression), target = lowerer.mapTypeOf(lowerer.typeOf(expr));
      return value && target && target.kind !== "void" ? lowerer.coerceInto(expr, value, target) : value;
    });
  }
  // `{ ...(typeof o === "function" ? o() : o), target }`
  if (tsUntyped() && ts.isObjectLiteralExpression(expr) && expr.properties.nodes.some(ts.isSpreadAssignment) && !isJsSourceFile(expr.getSourceFile())) return retrying(lowerer, expr, typed, () => lowerDynObjectLiteral(lowerer, expr));
  const operands = tsUntyped() ? untypedOperands(expr) : [];
  if (operands.length > 0) return retrying(lowerer, expr, typed, () => withUntyped(lowerer, operands, typed));
  if (!enabledFor(expr) || !(ts.isCallExpression(expr) || ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr) || writtenMember(expr))) return typed();
  return retrying(lowerer, expr, typed, () => {
    if (writtenMember(expr)) return untypedWrite(lowerer, expr, typed);
    // `Object.defineProperty(typed, …)`, `Object.assign(typed, …)`: the library's function over the untyped arguments.
    if (tsUntyped() && ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) &&
        (lowerer.stdlibGlobalMember(expr.expression, "Object") ?? lowerer.stdlibGlobalMember(expr.expression, "Reflect")) !== null) {
      return withUntyped(lowerer, expr.arguments.nodes.filter((a) => !ts.isSpreadElement(a) && !ts.isFunctionLike(a)), typed);
    }
    return untyped(lowerer, expr);
  });
}

/** The operands an operator can take untyped when their types have no typed form of it. */
function untypedOperands(expr: ts.Expression): ts.Expression[] {
  if (ts.isDeleteExpression(expr)) {
    let target = expr.expression;
    while (ts.isParenthesizedExpression(target) || ts.isNonNullExpression(target)) target = target.expression;
    return (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) && !target.questionDotToken ? [target.expression] : [];
  }
  if (ts.isAwaitExpression(expr)) return [expr.expression];
  if (!ts.isBinaryExpression(expr)) return [];
  switch (expr.operatorToken.kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken: case ts.SyntaxKind.BarBarToken: case ts.SyntaxKind.QuestionQuestionToken: return [expr.left, expr.right];
    case ts.SyntaxKind.InKeyword: return ts.isPrivateIdentifier(expr.left) ? [] : [expr.right];
    case ts.SyntaxKind.InstanceOfKeyword: return [expr.left];
    case ts.SyntaxKind.EqualsEqualsEqualsToken: case ts.SyntaxKind.ExclamationEqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsToken: case ts.SyntaxKind.ExclamationEqualsToken: return [expr.left, expr.right];
    // An operand can be more than its checked type says (a class's `getTop(): number | null` behind an interface that a
    // guard narrowed to `getTop(): number`).
    case ts.SyntaxKind.PlusToken: case ts.SyntaxKind.MinusToken: case ts.SyntaxKind.AsteriskToken: case ts.SyntaxKind.SlashToken: case ts.SyntaxKind.PercentToken:
    case ts.SyntaxKind.LessThanToken: case ts.SyntaxKind.LessThanEqualsToken: case ts.SyntaxKind.GreaterThanToken: case ts.SyntaxKind.GreaterThanEqualsToken: return [expr.left, expr.right];
    default: return [];
  }
}

/** `typed` run again with the untyped values of `operands` in their places, or null when one has none. */
function withUntyped<T>(lowerer: Lowerer, operands: readonly ts.Expression[], typed: () => T): T | null {
  const taken = operands.filter((node) => !lowerer.exprSubstitutions.has(node));
  if (taken.length === 0) return null;
  const values = taken.map((node) => untypedValue(lowerer, node));
  if (values.some((value) => value === null)) return null;
  taken.forEach((node, i) => lowerer.exprSubstitutions.set(node, () => values[i]!));
  try { return typed(); } finally { for (const node of taken) lowerer.exprSubstitutions.delete(node); }
}

/** A statement that is an assignment to a member, whose statement form the lowering handles apart from its value form. */
export function lowerStmtOrUntyped<S>(lowerer: Lowerer, stmt: ts.Statement, typed: () => S): S | IrStmt {
  if (ts.isVariableStatement(stmt) && tsUntyped() && !isJsSourceFile(stmt.getSourceFile())) {
    const boxes = new Map(lowerer.ctx.tdzPredeclared);
    return retrying<S | IrStmt>(lowerer, stmt, typed, () => untypedVariables(lowerer, stmt, typed, boxes));
  }
  if (ts.isForInStatement(stmt) && tsUntyped() && !isJsSourceFile(stmt.getSourceFile())) return retrying(lowerer, stmt, typed, () => withUntyped(lowerer, [stmt.expression], typed));
  if (!ts.isExpressionStatement(stmt) || !enabledFor(stmt)) return typed();
  let expr = stmt.expression;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (ts.isDeleteExpression(expr) && tsUntyped()) return retrying(lowerer, stmt, typed, () => withUntyped(lowerer, untypedOperands(expr), typed));
  if (!writtenMember(expr)) return typed();
  return retrying<S | IrStmt>(lowerer, stmt, typed, () => {
    const value = untypedWrite(lowerer, expr, typed);
    return value && typeof value === "object" && "type" in value ? { kind: "exprStmt", expr: value as IrExpr, loc: locOf(stmt) } : value;
  });
}

/** `typed`, or when it refuses, `fallback` (null when there is none); a second refusal restores the first one's report. */
export function retrying<T>(lowerer: Lowerer, node: ts.Node, typed: () => T, fallback: () => T | null): T {
  const sink = lowerer.diagSink ?? lowerer.diags;
  const known = refused.get(node);
  if (known) { sink.push(...known); throw new PoisonError(); }
  const before = sink.length, flushed = lowerer.flushMark, helpers = lowerer.helperMark();
  depth++;
  try {
    try {
      return typed();
    } catch (error) {
      if (!(error instanceof PoisonError) || sink.length < before) throw error;
      const first = sink.splice(before);
      lowerer.forgetHelpersSince(helpers);
      // An internal compiler error is never worked around.
      if (!first.some((d) => d.code === "SC9001")) {
        try {
          const out = fallback();
          if (out !== null) {
            // The refused declarations this site named are reported by the next site that needs them.
            if (sink.length === before) lowerer.unflushSince(flushed);
            return out;
          }
        } catch (again) {
          if (!(again instanceof PoisonError)) throw again;
        }
      }
      lowerer.forgetHelpersSince(helpers);
      sink.splice(before);
      sink.push(...first);
      refused.set(node, first);
      throw error;
    }
  } finally {
    if (--depth === 0) refused.clear();
  }
}

/** Local variables whose declaration was refused, declared again as untyped ones (or a pattern's, read from the untyped
 * value); null when there is none to change. `boxes`: the variables that functions above the statement captured. */
function untypedVariables<S>(lowerer: Lowerer, stmt: ts.VariableStatement, typed: () => S, boxes: Lowerer["ctx"]["tdzPredeclared"]): S | IrStmt | null {
  const taken = stmt.declarationList.declarations.nodes.filter((d) => !ts.isIdentifier(d.name) && d.initializer);
  if (taken.length > 0) return withUntyped(lowerer, taken.map((d) => d.initializer!), typed);
  let changed = false;
  for (const { name } of stmt.declarationList.declarations.nodes) {
    if (!ts.isIdentifier(name) || lowerer.globalOf(name)) return null;
    const symbol = lowerer.checker.getSymbolAtLocation(name), box = symbol && boxes.get(symbol);
    if (box) {
      // Those functions read the variable by its type: its value is checked as that type.
      const decl = stmt.declarationList.declarations.nodes[0]!, init = decl.initializer, value = init && stmt.declarationList.declarations.nodes.length === 1 ? untypedValue(lowerer, init) : null;
      return value && { kind: "assign", localId: box.id, value: lowerer.coerceInto(init!, value, box.type), initializes: true, loc: locOf(decl) };
    }
    if (symbol && !untypedVariablesOf(lowerer).has(symbol)) {
      untypedVariablesOf(lowerer).add(symbol); changed = true;
      // A function in its own initializer captured the typed variable: it captures the untyped one now.
      lowerer.ctx.tdzPredeclared.delete(symbol);
      for (const scope of lowerer.ctx.scopes) if (scope.get(symbol)?.tdz) scope.delete(symbol);
    }
  }
  return changed ? typed() : null;
}

/** A write to a member of the receiver's untyped value. A plain assignment is built here; a compound assignment or an
 * update runs its own lowering again over the untyped receiver. */
function untypedWrite<T>(lowerer: Lowerer, expr: ts.Expression, typed: () => T): T | IrExpr | null {
  const target = writtenMember(expr)!;
  if (target.questionDotToken || target.expression.kind === ts.SyntaxKind.SuperKeyword) return null;
  const receiver = untypedValue(lowerer, target.expression);
  if (receiver === null) return null;
  const loc = locOf(expr);
  if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) {
    lowerer.exprSubstitutions.set(target.expression, () => receiver);
    try { return typed(); } finally { lowerer.exprSubstitutions.delete(target.expression); }
  }
  const stmts: IrStmt[] = [];
  const save = (value: IrExpr, name: string): IrExpr => {
    const local = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
    return varRef(local.id, value.type, loc);
  };
  const object = save(receiver, "%writeReceiver");
  let key: IrExpr | null;
  if (ts.isPropertyAccessExpression(target)) key = strLit(target.name.text, loc);
  else if ((key = untypedValue(lowerer, target.argumentExpression)) === null) return null;
  else key = save(key, "%writeKey");
  const value = save(lowerer.lowerExprExpecting(expr.right, DYN), "%writeValue");
  if (value.type.kind !== "dyn") return null;
  stmts.push({ kind: "exprStmt", expr: { kind: "libCall", fn: key.kind === "strLit" ? "dyn.keySet" : "dyn.keySetComputed", args: [object, key, value], type: VOID, loc }, loc });
  return { kind: "seqExpr", stmts, result: value, type: DYN, loc };
}

/** An expression's untyped value, or null for one that has none. */
export function untypedValue(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  if (node.kind === ts.SyntaxKind.SuperKeyword || node.kind === ts.SyntaxKind.ImportKeyword) return null;
  let inner: ts.Expression = node;
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
  const ownTypes = tsUntyped() && !isJsSourceFile(node.getSourceFile());
  // Each branch of a conditional has an untyped value of its own, and a literal whose members don't fit its context is made untyped.
  const value = ownTypes && ts.isConditionalExpression(inner) ? withUntyped(lowerer, [inner.whenTrue, inner.whenFalse], () => lowerer.lowerExprExpecting(inner, DYN)) ?? lowerer.lowerExpr(node)
    : ownTypes && ts.isObjectLiteralExpression(inner) ? retrying(lowerer, inner, () => lowerer.lowerExpr(node), () => lowerDynObjectLiteral(lowerer, inner as ts.ObjectLiteralExpression)) : lowerer.lowerExpr(node);
  // A call that answers nothing answers undefined.
  if (value.type.kind === "void" && tsUntyped()) return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc: value.loc }], result: dynUndefinedExpr(value.loc), type: DYN, loc: value.loc };
  return value.type.kind === "dyn" ? value : lowerer.dynConvertible(value.type) ? lowerer.coerceInto(node, value, DYN) : null;
}

/** The operation over untyped operands, or null for a form that has none here. */
function untyped(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
  const loc = locOf(expr);
  const dyn = (node: ts.Expression): IrExpr | null => untypedValue(lowerer, node);
  if (ts.isCallExpression(expr)) {
    const callee = expr.expression;
    if ((expr.flags & ts.NodeFlags.OptionalChain) !== 0) return untypedChain(lowerer, expr);
    if (expr.arguments.nodes.some(ts.isSpreadElement)) {
      const member = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name);
      if (!member && !ts.isIdentifier(callee)) return null;
      const object = dyn(member ? callee.expression : callee);
      if (!object) return null;
      if (!member) return lowerSpreadArgsCall(lowerer, expr, object, loc);
      const held = lowerer.declareHiddenLocal("%spreadReceiver", DYN), receiver = varRef(held.id, DYN, loc);
      const call = lowerSpreadArgsCall(lowerer, expr, { kind: "dynKeyGet", value: receiver, key: strLit(callee.name.text, loc), type: DYN, loc }, loc);
      return call?.kind === "dynCall" ? { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: object, loc }], result: { ...call, receiver }, type: DYN, loc } : null;
    }
    if (ts.isPropertyAccessExpression(callee)) {
      if (!ts.isIdentifier(callee.name)) return null;
      // A Promise static over values the typed forms do not take (a thenable, a plain value, an untyped iterable).
      const combinator = lowerer.stdlibGlobalMember(callee, "Promise");
      if (combinator !== null && expr.arguments.nodes.length === 1) {
        const arg = dyn(expr.arguments.nodes[0]!);
        if (arg === null) return null;
        const type = { kind: "promise" as const, inner: DYN }, none = dynUndefinedExpr(loc);
        if (combinator === "resolve") return { kind: "libCall", fn: "dyn.promiseResolve", args: [arg, none], type, loc };
        if (combinator === "all") return checkedPromiseAll(lowerer, arg, loc);
        const fn = combinator === "allSettled" ? "dyn.promiseAllSettled" : combinator === "any" ? "dyn.promiseAny" : combinator === "race" ? "dyn.promiseRace" : null;
        return fn && { kind: "libCall", fn, args: [checkedIterableSpread(lowerer, arg, expr.arguments.nodes[0]!.getText(), loc), none], type, loc };
      }
      const recv = dyn(callee.expression);
      return recv && { kind: "dynInvoke", recv, method: callee.name.text, calleeName: callee.getText(), args: dynCallArgs(lowerer, expr), type: DYN, loc };
    }
    // (`(filter as Filter)(value)`, `make()(value)`; a member behind parentheses still gets its `this` from the typed form.)
    let inner: ts.Expression = callee;
    while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isNonNullExpression(inner)) inner = inner.expression;
    if (ts.isElementAccessExpression(inner) || ts.isPropertyAccessExpression(inner) || ts.isFunctionLike(inner)) return null;
    const fn = dyn(callee);
    return fn && { kind: "dynCall", callee: fn, calleeName: callee.getText(), args: dynCallArgs(lowerer, expr), type: DYN, loc };
  }
  if (!ts.isPropertyAccessExpression(expr) && !ts.isElementAccessExpression(expr)) return null;
  // A member that is called, written or deleted is its parent's operation.
  let use: ts.Node = expr;
  while (ts.isParenthesizedExpression(use.parent)) use = use.parent;
  const parent = use.parent;
  if (ts.isDeleteExpression(parent) ||
      (ts.isCallExpression(parent) && parent.expression === use) ||
      (ts.isBinaryExpression(parent) && parent.left === use && ts.isAssignmentOperator(parent.operatorToken.kind)) || isUpdate(parent)) return null;
  if ((expr.flags & ts.NodeFlags.OptionalChain) !== 0) return untypedChain(lowerer, expr);
  const value = dyn(expr.expression);
  if (value === null) return null;
  if (ts.isPropertyAccessExpression(expr)) {
    return ts.isIdentifier(expr.name) ? { kind: "dynKeyGet", value, key: strLit(expr.name.text, loc), type: DYN, loc } : null;
  }
  const key = dyn(expr.argumentExpression);
  return key && { kind: "dynKeyGet", value, key, type: DYN, loc };
}

type Link = ts.CallExpression | ts.PropertyAccessExpression | ts.ElementAccessExpression;
const isLink = (n: ts.Node): n is Link => ts.isCallExpression(n) || ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n);

/** An optional chain over untyped values (`listener?.dispose()`, `map.get(k)?.(x).name`): where the value before a `?.` is
 * null or undefined, the rest of the chain is skipped and the answer is undefined. */
function untypedChain(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
  const inChain = (n: ts.Node): boolean => (n.flags & ts.NodeFlags.OptionalChain) !== 0;
  // A link inside a longer chain is its outer link's part.
  const outer = expr.parent;
  if (outer && (isLink(outer) || ts.isNonNullExpression(outer)) && outer.expression === expr && inChain(outer)) return null;
  const links: Link[] = [];
  let root: ts.Expression = expr;
  while (inChain(root) && (isLink(root) || ts.isNonNullExpression(root))) {
    if (ts.isCallExpression(root) && root.arguments.nodes.some(ts.isSpreadElement) || ts.isPropertyAccessExpression(root) && !ts.isIdentifier(root.name)) return null;
    if (isLink(root)) links.unshift(root);
    root = root.expression;
  }
  while (ts.isParenthesizedExpression(root) || ts.isNonNullExpression(root)) root = root.expression;
  // `object.method?.()`: the object is the call's `this`.
  if (links[0] && ts.isCallExpression(links[0]) && !inChain(root) && (ts.isPropertyAccessExpression(root) && ts.isIdentifier(root.name) || ts.isElementAccessExpression(root)) && root.expression.kind !== ts.SyntaxKind.SuperKeyword) {
    links.unshift(root);
    root = root.expression;
  }
  const start = untypedValue(lowerer, root), loc = locOf(expr);
  if (!start || links.length === 0) return null;
  /** The chain from link `i` on, over the value before it; `receiver` is the object that value was read from. */
  const from = (i: number, value: IrExpr, receiver?: IrExpr): IrExpr | null => {
    const link = links[i], next = links[i + 1];
    if (!link) return value;
    const step = (at: IrExpr): IrExpr | null => {
      if (ts.isCallExpression(link)) return from(i + 1, { kind: "dynCall", callee: at, ...(receiver ? { receiver } : {}), calleeName: link.expression.getText(), args: dynCallArgs(lowerer, link), type: DYN, loc });
      if (ts.isPropertyAccessExpression(link) && next && ts.isCallExpression(next) && !next.questionDotToken) {
        return from(i + 2, { kind: "dynInvoke", recv: at, method: link.name.text, calleeName: link.getText(), args: dynCallArgs(lowerer, next), type: DYN, loc });
      }
      const key = ts.isPropertyAccessExpression(link) ? strLit(link.name.text, loc) : untypedValue(lowerer, link.argumentExpression);
      return key && from(i + 1, { kind: "dynKeyGet", value: at, key, type: DYN, loc }, at);
    };
    if (!link.questionDotToken && !(next && ts.isCallExpression(next))) return step(value);
    const local = lowerer.declareHiddenLocal("%chain", value.type), at = varRef(local.id, value.type, loc), rest = step(at);
    if (!rest) return null;
    const result: IrExpr = !link.questionDotToken ? rest
      : { kind: "ternary", cond: { kind: "dynTest", test: "nullish", value: at, type: BOOL, loc }, then: dynUndefinedExpr(loc), else_: rest, type: DYN, loc };
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: value, loc }], result, type: DYN, loc };
  };
  return from(0, start);
}
