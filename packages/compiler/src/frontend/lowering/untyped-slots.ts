import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";

/* experimentalTsUntyped: variables that are untyped although their type has a layout.
 *
 * `let env: IProcess; env = { get platform() { ... } }`: the record has a plain slot for `platform`, and the object has a
 * getter. The variable holds the object itself.
 *
 * `const error = typeof e === "string" ? new SubError(e) : e`, with `e` an Error: the checker says SubError, which adds no
 * member to Error, and the value may be any Error. A local variable whose declaration is refused is declared untyped.
 *
 * `const made = { id: 1 } as Full`, with the other fields written later: the record has no slot that is missing. */

const untyped = new WeakMap<Lowerer, Set<ts.Symbol>>();
export function untypedVariablesOf(lowerer: Lowerer): Set<ts.Symbol> {
  let set = untyped.get(lowerer);
  if (!set) untyped.set(lowerer, set = new Set());
  return set;
}

/** Whether the variable a name declares is untyped for one of these reasons. */
export function isUntypedVariable(lowerer: Lowerer, name: ts.Node): boolean {
  if (!ts.isIdentifier(name) || !ts.isVariableDeclaration(name.parent) || name.parent.name !== name) return false;
  const refused = untypedVariablesOf(lowerer), symbol = refused.size > 0 ? lowerer.checker.getSymbolAtLocation(name) : undefined;
  return symbol !== undefined && refused.has(symbol) || holdsOwnLiteral(lowerer, name);
}

const scanned = new WeakMap<ts.SourceFile, Set<ts.Symbol>>();

/** The variable an expression's value is stored in: its declaration's, or an assignment's. */
function storedIn(expr: ts.Expression): ts.Identifier | null {
  let node: ts.Node = expr, parent = node.parent;
  while (ts.isParenthesizedExpression(parent) || ts.isConditionalExpression(parent) && parent.condition !== node) { node = parent; parent = node.parent; }
  if (ts.isVariableDeclaration(parent) && parent.initializer === node && ts.isIdentifier(parent.name)) return parent.name;
  return ts.isBinaryExpression(parent) && parent.right === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(parent.left) ? parent.left : null;
}

/** The object literal an assertion is about, when every property it has is written out. */
function assertedLiteral(node: ts.Node): ts.ObjectLiteralExpression | null {
  if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node)) return null;
  let inner = node.expression;
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
  return ts.isObjectLiteralExpression(inner) && inner.properties.every((p) => p.name !== undefined && !ts.isComputedPropertyName(p.name)) ? inner : null;
}

/** Whether the variable a name declares is given an object literal that its type's record can't hold: one with accessors
 * where the type has plain properties, or one asserted to a type whose required fields it lacks. */
function holdsOwnLiteral(lowerer: Lowerer, name: ts.Identifier): boolean {
  const file = name.getSourceFile();
  let found = scanned.get(file);
  if (!found) {
    scanned.set(file, found = new Set());
    const checker = lowerer.checker;
    ts.walkPreorder(file, (node) => {
      const asserted = assertedLiteral(node);
      if (!asserted && !(ts.isObjectLiteralExpression(node) && node.properties.some(ts.isAccessor))) return undefined;
      const variable = storedIn(node as ts.Expression), symbol = variable && checker.getSymbolAtLocation(variable);
      if (!symbol) return undefined;
      const type = checker.getTypeOfSymbol(symbol);
      if (asserted) {
        const has = new Set(asserted.properties.map((p) => p.name!.getText().replace(/^['"]|['"]$/g, "")));
        const target = checker.getTypeAtLocation(node);
        if ((target.flags & ts.TypeFlags.Object) !== 0 && checker.getPropertiesOfType(target).some((p) =>
          (p.flags & ts.SymbolFlags.Property) !== 0 && (p.flags & ts.SymbolFlags.Optional) === 0 && !has.has(p.name))) found!.add(symbol);
        return undefined;
      }
      const declaration = checker.valueDeclarationOf(symbol);
      if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.type) return undefined;
      if ((node as ts.ObjectLiteralExpression).properties.some((p) => ts.isAccessor(p) && ts.isIdentifier(p.name) &&
          ((checker.getPropertyOfType(type, p.name.text)?.flags ?? ts.SymbolFlags.Accessor) & ts.SymbolFlags.Accessor) === 0)) found!.add(symbol);
      return undefined;
    });
  }
  const symbol = found.size > 0 ? lowerer.checker.getSymbolAtLocation(name) : undefined;
  return symbol !== undefined && found.has(symbol);
}
