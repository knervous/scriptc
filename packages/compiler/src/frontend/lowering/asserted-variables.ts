import * as ts from "../ts7/adapter.js";
import { isTested } from "./expressions/tested.js";
import type { Lowerer } from "./lowerer.js";

/* experimentalTsUntyped: `const next = queue.dequeue()!` where null or undefined arrives all the same, and goes to a parameter
 * that takes it or to a test. The variable keeps it; a use that needs the value checks it. */

const kept = new WeakMap<ts.Node, boolean>();

/** Whether the variable that `outer` (an assertion `x!`, with its parentheses) initializes is used as more than the value
 * it is asserted to be. */
export function isDoubtedLater(lowerer: Lowerer, outer: ts.Expression): boolean {
  const declaration = outer.parent;
  if (!ts.isVariableDeclaration(declaration) || declaration.initializer !== outer || declaration.type || !ts.isIdentifier(declaration.name)) return false;
  const known = kept.get(declaration);
  if (known !== undefined) return known;
  const { name } = declaration, { checker } = lowerer, symbol = checker.getSymbolAtLocation(name), nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  let scope: ts.Node = declaration, found = false;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  ts.walkPreorder(scope, (use) => {
    if (found || !ts.isIdentifier(use) || use === name || use.text !== name.text || checker.getSymbolAtLocation(use) !== symbol) return undefined;
    const { parent } = use, value = !((ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === use);
    const context = value && !isTested(use) ? checker.getContextualType(use) : undefined;
    found = isTested(use) || context !== undefined && (context.isUnionType() ? ts.constituentTypes(context) : [context]).some((part) => (part.flags & nullish) !== 0);
    return undefined;
  });
  kept.set(declaration, found);
  return found;
}

/** Whether some code asks if a variable is there, or what it is. */
export function isQuestioned(lowerer: Lowerer, name: ts.Node): boolean {
  if (!ts.isIdentifier(name)) return false;
  const symbol = lowerer.checker.getSymbolAtLocation(name);
  let scope: ts.Node = name, found = false;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  ts.walkPreorder(scope, (use) => {
    found ||= ts.isIdentifier(use) && use !== name && use.text === name.text && isTested(use) && lowerer.checker.getSymbolAtLocation(use) === symbol;
    return undefined;
  });
  return found;
}
