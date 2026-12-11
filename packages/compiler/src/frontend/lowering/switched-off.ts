// experimentalTsUntyped: code behind a constant that is false in the source (`const TRACE = false; if (TRACE) …`) is not compiled.
import * as ts from "../ts7/adapter.js";
import { tsUntyped } from "../browser-target.js";

/** A name declared `const X = false`. */
export function switchedOff(checker: ts.TypeChecker, condition: ts.Expression): boolean {
  if (!tsUntyped() || !ts.isIdentifier(condition)) return false;
  let symbol = checker.getSymbolAtLocation(condition);
  if (symbol && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = checker.getAliasedSymbol(symbol);
  const declaration = symbol && checker.valueDeclarationOf(symbol);
  return !!declaration && ts.isVariableDeclaration(declaration) && declaration.initializer?.kind === ts.SyntaxKind.FalseKeyword && (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0;
}

/** The children of `node` that are compiled: a class made only in code that is switched off doesn't exist. */
export function forEachLiveChild(checker: ts.TypeChecker, node: ts.Node, visit: (child: ts.Node) => void): void {
  if (!ts.isIfStatement(node) || !switchedOff(checker, node.expression)) ts.forEachChild(node, visit);
  else if (node.elseStatement) visit(node.elseStatement);
}
