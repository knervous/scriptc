// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "./ts7/adapter.js";

/** Whether an identifier in a function body reads the runtime arguments object. */
export function isArgumentsRead(id: ts.Identifier): boolean {
  const parent = id.parent;
  // A shorthand object property reads its value, but other `name` positions
  // declare a binding or spell a property (including `o.arguments`).
  if (ts.isShorthandPropertyAssignment(parent)) return true;
  if ((parent as ts.Node & { name?: ts.Node }).name === id) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === id) return false;
  if (ts.isLabeledStatement(parent) && parent.label === id) return false;
  if ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) && parent.label === id)
    return false;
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

/** Whether an expression is assigned, updated or deleted. */
export function isWritten(expr: ts.Node): boolean {
  let node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isBinaryExpression(parent))
    return (
      parent.left === node &&
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    );
  if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent))
    return (
      parent.operator === ts.SyntaxKind.PlusPlusToken ||
      parent.operator === ts.SyntaxKind.MinusMinusToken
    );
  if (ts.isForInStatement(parent) || ts.isForOfStatement(parent))
    return parent.initializer === node;
  if (
    ts.isArrayLiteralExpression(parent) ||
    ts.isSpreadElement(parent) ||
    ts.isShorthandPropertyAssignment(parent) ||
    (ts.isPropertyAssignment(parent) && parent.initializer === node)
  )
    return isWritten(parent);
  if (ts.isObjectLiteralExpression(parent) || ts.isSpreadAssignment(parent))
    return isWritten(parent);
  return ts.isDeleteExpression(parent);
}

/** Whether an identifier assigns its binding where it declares it: a
 * `var` with an initializer or in a for-in/for-of head, a destructured
 * element, or a function declaration's name. A redeclared parameter keeps
 * its binding, so each of these writes the parameter. */
function isDeclarationWrite(id: ts.Identifier): boolean {
  const parent = id.parent;
  if (ts.isVariableDeclaration(parent) && parent.name === id) {
    if (parent.initializer !== undefined) return true;
    const head = parent.parent?.parent;
    return (
      (ts.isForInStatement(head) || ts.isForOfStatement(head)) && head.initializer === parent.parent
    );
  }
  if (ts.isBindingElement(parent)) return parent.name === id;
  return ts.isFunctionDeclaration(parent) && parent.name === id;
}

/** Whether sloppy-mode `arguments` in `fn`'s own body behaves exactly like
 * an unmapped copy of the call's arguments. A mapped arguments object
 * aliases the named parameters, so it differs from a copy only when one
 * side is written after the other is read: reading `arguments.length`
 * never observes the aliasing, and element reads cannot observe it while
 * nothing writes an element or a parameter. The object itself must not
 * escape, since another holder could write through it. */
export function argumentsAliasingUnobservable(
  fn: ts.SignatureDeclaration,
  /** A use that only READS the object without letting another holder keep
   * it (Function.prototype.apply's argumentsList): the receiver cannot
   * write through it, so aliasing with the parameters stays unobservable. */
  isReadOnlyUse?: (id: ts.Identifier) => boolean,
): boolean {
  if (fn.body === undefined) return false;
  let elementReads = false;
  let escapes = false;
  ts.walkPreorder(fn.body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node) && node !== fn) return "skip";
    if (!ts.isIdentifier(node) || node.text !== "arguments" || !isArgumentsRead(node))
      return undefined;
    const parent = node.parent;
    if (
      ts.isPropertyAccessExpression(parent) &&
      parent.expression === node &&
      parent.name.text === "length" &&
      !isWritten(parent)
    )
      return undefined;
    if (ts.isElementAccessExpression(parent) && parent.expression === node && !isWritten(parent)) {
      elementReads = true;
      return undefined;
    }
    if (isReadOnlyUse?.(node)) {
      // A forwarding use reads every element (apply walks the list), so it
      // counts like an indexed read: the parameter-write check below must
      // still run, because a mapped arguments object would carry a written
      // parameter's new value into the callee and the copy would not.
      elementReads = true;
      return undefined;
    }
    escapes = true;
    return "stop";
  });
  if (escapes) return false;
  if (!elementReads) return true;
  const names = new Set<string>();
  for (const p of fn.parameters.nodes) {
    if (!ts.isIdentifier(p.name)) return false;
    names.add(p.name.text);
  }
  // Any write to a parameter's name, including from nested closures and
  // shadowing bindings, conservatively counts as a parameter write.
  let paramWritten = false;
  ts.walkPreorder(fn.body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (
      ts.isIdentifier(node) &&
      names.has(node.text) &&
      (isWritten(node) || isDeclarationWrite(node))
    ) {
      paramWritten = true;
      return "stop";
    }
    return undefined;
  });
  return !paramWritten;
}

/** Array methods that read the receiver they are called on and keep nothing of it: `Array.prototype.slice.call(arguments, 1)`
 * copies the arguments out and never writes them. Methods taking a callback are left out (the callback is handed the
 * object itself). The fork's (WasmGC emitter). */
const ARGUMENTS_READERS = new Set(["slice", "join", "indexOf", "lastIndexOf", "includes", "at", "toString"]);

const skipParens = (node: ts.Node): ts.Node => {
  let n = node;
  while (n.parent && ts.isParenthesizedExpression(n.parent)) n = n.parent;
  return n;
};

/** Whether this read of `arguments` only reads it: `arguments.length` or `arguments[i]` read (not called: a call through
 * it hands the object over as `this`), or the object handed to one of ARGUMENTS_READERS through
 * `Array.prototype.<method>.call(arguments, ...)` or `[].<method>.call(arguments, ...)`. The fork's. */
function readsArgumentsOnly(id: ts.Identifier): boolean {
  const node = skipParens(id);
  const p = node.parent;
  if (!p) return false;
  if (
    (ts.isPropertyAccessExpression(p) && p.expression === node && p.name.text === "length") ||
    (ts.isElementAccessExpression(p) && p.expression === node)
  ) {
    const access = skipParens(p),
      use = access.parent;
    if (
      use &&
      (ts.isCallExpression(use) || ts.isTaggedTemplateExpression(use)) &&
      (use as { expression?: ts.Node }).expression === access
    )
      return false;
    return !isWritten(p);
  }
  if (
    ts.isCallExpression(p) &&
    p.arguments.nodes[0] === node &&
    ts.isPropertyAccessExpression(p.expression) &&
    p.expression.name.text === "call"
  ) {
    const method = p.expression.expression;
    if (!ts.isPropertyAccessExpression(method) || !ARGUMENTS_READERS.has(method.name.text)) return false;
    const owner = method.expression;
    return (
      (ts.isArrayLiteralExpression(owner) && owner.elements.nodes.length === 0) ||
      (ts.isPropertyAccessExpression(owner) &&
        owner.name.text === "prototype" &&
        ts.isIdentifier(owner.expression) &&
        owner.expression.text === "Array")
    );
  }
  return false;
}

/** The fork's rule (the WasmGC emitter): whether a sloppy-mode function that reads `arguments` behaves as it would in
 * strict mode, so that the strict form (the arguments as a list of their own) is exact for it. A sloppy function with a
 * simple parameter list gets a mapped arguments object, whose elements alias the parameters; the aliasing shows only
 * when a parameter is assigned, or an element of the object is written, here or by code the object is handed to. So:
 * true when the parameter list is not simple (the object is unmapped then), or when no parameter is assigned anywhere
 * in the body (nested functions included), every use of `arguments` only reads it (readsArgumentsOnly), and the body
 * does not name `eval`. Nested non-arrow functions have their own `arguments`. */
export function argumentsAliasUnobservable(fn: ts.SignatureDeclaration): boolean {
  const body = (fn as { body?: ts.Node }).body;
  if (body === undefined) return true;
  const names = new Set<string>();
  for (const param of fn.parameters.nodes) {
    if (!ts.isIdentifier(param.name) || param.initializer !== undefined || param.dotDotDotToken !== undefined) return true;
    if (names.has(param.name.text)) return false;
    names.add(param.name.text);
  }
  let observable = false;
  ts.walkPreorder(body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isIdentifier(node) && (node.text === "eval" || (names.has(node.text) && isWritten(node)))) {
      observable = true;
      return "stop";
    }
    return undefined;
  });
  if (observable) return false;
  ts.walkPreorder(body, (node) => {
    if (ts.isTypeNode(node)) return "skip";
    if (ts.isIdentifier(node) && node.text === "arguments" && isArgumentsRead(node) && !readsArgumentsOnly(node)) {
      observable = true;
      return "stop";
    }
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node) && node !== fn) return "skip";
    return undefined;
  });
  return !observable;
}
