import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";
import { type IrType } from "../../ir/ir.js";
import { isJsSourceFile } from "../program.js";

/** `const mesh = object as { isSkinnedMesh?: boolean; material?: T }` over a class instance, with every use of `mesh` a
 * `mesh.member`: the binding holds the instance, so each use lowers as `(object as {...}).member` does. The record the
 * view's type maps to would be a copy: a member only a subclass has would read undefined there, and a write would be lost. */
export function classViewBinding(lowerer: Lowerer, decl: ts.VariableDeclaration, init: IrType, declared: IrType | null): IrType | null {
  if (declared?.kind !== "record" || init.kind !== "object" || decl.type || !decl.initializer || !ts.isIdentifier(decl.name) || isJsSourceFile(decl.getSourceFile())) return null;
  let value = decl.initializer;
  while (ts.isParenthesizedExpression(value)) value = value.expression;
  const list: ts.Node | undefined = decl.parent, scope: ts.Node | undefined = list?.parent?.parent;
  if (!ts.isAssertionExpression(value) || !list || !scope || !ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.Const) === 0 || ts.isSourceFile(scope)) return null;
  const name = decl.name, symbol = lowerer.checker.getSymbolAtLocation(name);
  const viewed = (node: ts.Node): boolean => {
    if (ts.isIdentifier(node) && node !== name && node.text === name.text && lowerer.checker.getSymbolAtLocation(node) === symbol) {
      return ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node;
    }
    // A shorthand's symbol is the property's, so any `{ mesh }` in the scope counts as a use.
    if (ts.isShorthandPropertyAssignment(node) && node.name.text === name.text) return false;
    return ts.forEachChild(node, (child) => (viewed(child) ? undefined : true)) === undefined;
  };
  return symbol !== undefined && viewed(scope) ? init : null;
}
