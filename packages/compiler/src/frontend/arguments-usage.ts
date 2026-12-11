// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "./ts7/adapter.js";

/** Whether an identifier in a function body reads the runtime arguments object. */
function isArgumentsRead(id: ts.Identifier): boolean {
  const parent = id.parent;
  // A shorthand object property reads its value, but other `name` positions
  // declare a binding or spell a property (including `o.arguments`).
  if (ts.isShorthandPropertyAssignment(parent)) return true;
  if ((parent as ts.Node & { name?: ts.Node }).name === id) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === id) return false;
  if (ts.isLabeledStatement(parent) && parent.label === id) return false;
  if ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) && parent.label === id) return false;
  return true;
}

/** Does this function's own body read `arguments`? Nested plain functions and
 * methods own theirs; arrows inherit the enclosing one. */
export function bodyReadsArguments(fn: ts.Node): boolean {
  if (fn.body === undefined) return false;
  let found = false;
  // Iterative walking preserves the frontend's nesting fence on deep trees.
  ts.walkPreorder(fn.body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isIdentifier(node) && node.text === "arguments" && isArgumentsRead(node)) {
      found = true;
      return "stop";
    }
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node) && node !== fn) {
      return "skip";
    }
    return undefined;
  });
  return found;
}

/** Does this function's own body produce a value on some path: a
 * `return <expr>` statement, or a concise arrow body? Nested functions own
 * their returns. */
export function bodyReturnsValue(fn: ts.Node): boolean {
  if (fn.body === undefined) return false;
  if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return true;
  let found = false;
  ts.walkPreorder(fn.body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isReturnStatement(node) && node.expression) { found = true; return "stop"; }
    if (ts.isFunctionLike(node) && node !== fn) return "skip";
    return undefined;
  });
  return found;
}

/** Array methods that read the receiver they are called on and keep nothing of it: `Array.prototype.slice.call(arguments, 1)`
 * copies the arguments out and never writes them. Methods taking a callback are left out (the callback is handed the
 * object itself). */
const ARGUMENTS_READERS = new Set(["slice", "join", "indexOf", "lastIndexOf", "includes", "at", "toString"]);

const skipParens = (node: ts.Node): ts.Node => {
  let n = node;
  while (n.parent && ts.isParenthesizedExpression(n.parent)) n = n.parent;
  return n;
};

/** Whether `target` (an expression) is written where it stands: an assignment's left side (destructuring patterns
 * included), the operand of ++, -- or delete, or a for-in/for-of target. */
function isWritten(target: ts.Node): boolean {
  let n = skipParens(target);
  // Inside a destructuring pattern: climb to the pattern's top.
  for (;;) {
    const p = n.parent;
    if (!p) return false;
    if (ts.isArrayLiteralExpression(p) || ts.isObjectLiteralExpression(p) || ts.isSpreadElement(p) || ts.isSpreadAssignment(p) ||
        ts.isShorthandPropertyAssignment(p) || (ts.isPropertyAssignment(p) && p.initializer === n) || ts.isParenthesizedExpression(p)) { n = p; continue; }
    break;
  }
  const p = n.parent!;
  if (ts.isBinaryExpression(p)) return p.left === n && ts.isAssignmentOperator(p.operatorToken.kind);
  if (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) {
    return p.operand === n && (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken);
  }
  if (ts.isDeleteExpression(p)) return true;
  if (ts.isForInStatement(p) || ts.isForOfStatement(p)) return p.initializer === n;
  return false;
}

/** Whether this read of `arguments` only reads it: `arguments.length` or `arguments[i]` read (not called: a call through
 * it hands the object over as `this`), or the object handed to one of ARGUMENTS_READERS through
 * `Array.prototype.<method>.call(arguments, ...)` or `[].<method>.call(arguments, ...)`. */
function readsArgumentsOnly(id: ts.Identifier): boolean {
  const node = skipParens(id);
  const p = node.parent;
  if (!p) return false;
  if ((ts.isPropertyAccessExpression(p) && p.expression === node && p.name.text === "length") ||
      (ts.isElementAccessExpression(p) && p.expression === node)) {
    const access = skipParens(p), use = access.parent;
    if (use && (ts.isCallExpression(use) || ts.isTaggedTemplateExpression(use)) && (use as { expression?: ts.Node }).expression === access) return false;
    return !isWritten(p);
  }
  if (ts.isCallExpression(p) && p.arguments[0] === node && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === "call") {
    const method = p.expression.expression;
    if (!ts.isPropertyAccessExpression(method) || !ARGUMENTS_READERS.has(method.name.text)) return false;
    const owner = method.expression;
    return (ts.isArrayLiteralExpression(owner) && owner.elements.length === 0) ||
      (ts.isPropertyAccessExpression(owner) && owner.name.text === "prototype" && ts.isIdentifier(owner.expression) && owner.expression.text === "Array");
  }
  return false;
}

/** Whether a sloppy-mode function that reads `arguments` behaves as it would in strict mode, so that the strict form (the
 * arguments as a list of their own) is exact for it. A sloppy function with a simple parameter list gets a mapped
 * arguments object, whose elements alias the parameters; the aliasing shows only when a parameter is assigned, or an
 * element of the object is written, here or by code the object is handed to. So: true when the parameter list is not
 * simple (the object is unmapped then), or when no parameter is assigned anywhere in the body (nested functions
 * included), every use of `arguments` only reads it (readsArgumentsOnly), and the body does not name `eval`. Nested
 * non-arrow functions have their own `arguments`. */
export function argumentsAliasUnobservable(fn: ts.Node): boolean {
  const { parameters, body } = fn as ts.Node & { parameters?: ts.NodeArray<ts.ParameterDeclaration>; body?: ts.Node };
  if (body === undefined || parameters === undefined) return true;
  const names = new Set<string>();
  for (const param of parameters) {
    if (!ts.isIdentifier(param.name) || param.initializer !== undefined || param.dotDotDotToken !== undefined) return true;
    if (names.has(param.name.text)) return false;
    names.add(param.name.text);
  }
  let observable = false;
  ts.walkPreorder(body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isIdentifier(node) && (node.text === "eval" || (names.has(node.text) && isWritten(node)))) { observable = true; return "stop"; }
    return undefined;
  });
  if (observable) return false;
  ts.walkPreorder(body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isIdentifier(node) && node.text === "arguments" && isArgumentsRead(node) && !readsArgumentsOnly(node)) { observable = true; return "stop"; }
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node) && node !== fn) return "skip";
    return undefined;
  });
  return !observable;
}
