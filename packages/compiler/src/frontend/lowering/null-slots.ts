import * as ts from "../ts7/adapter.js";
import type { IrType } from "../../ir/ir.js";
import { isJsSourceFile } from "../program.js";
import { withUnitArm } from "../type-mapper.js";
import type { Lowerer } from "./lowerer.js";
import { widePosition } from "./narrowing-stability.js";

/* experimentalTsUntyped: fields, record members and parameters that hold null or undefined although their type has neither.
 *
 * `this.parent = null!` when a node leaves its tree, `new Node(null!)` for a sentinel: Node carries the null until something
 * uses it. Such a slot's type gets the null, which for a class, a record or a list is still one pointer; a read that needs
 * the declared type throws when the null is there. A parameter passes it on to the field it is stored in. */

type Unit = "nullT" | "undefinedT";
/** The units each declared field and parameter holds. */
type Held = Map<ts.Node, Set<Unit>>;
const tables = new WeakMap<Lowerer, Held>();
const ASSERTED = /\b(?:null|undefined)\s*(?:!|\)|as\b)|>\s*(?:null|undefined)\b/;

/** The null or undefined an assertion hides (`null!`, `undefined as any`, `<any>null`). */
export function assertedUnit(node: ts.Expression): Unit | null {
  let inner = node, asserted = false;
  for (;;) {
    if (ts.isParenthesizedExpression(inner)) inner = inner.expression;
    else if (ts.isNonNullExpression(inner) || ts.isAsExpression(inner) || ts.isTypeAssertion(inner)) { inner = inner.expression; asserted = true; }
    else break;
  }
  return !asserted ? null : inner.kind === ts.SyntaxKind.NullKeyword ? "nullT" : ts.isIdentifier(inner) && inner.text === "undefined" ? "undefinedT" : null;
}

/** The declaration of the field or parameter the value of `node` is stored in. */
function destinationOf(lowerer: Lowerer, node: ts.Node): ts.Node | undefined {
  const checker = lowerer.checker;
  let at = node, parent = at.parent;
  while (ts.isParenthesizedExpression(parent) || ts.isNonNullExpression(parent) || ts.isConditionalExpression(parent) && parent.condition !== at) { at = parent; parent = at.parent; }
  if (ts.isPropertyDeclaration(parent)) return parent;
  if (ts.isPropertyAssignment(parent)) {
    const type = checker.getContextualType(parent.parent as ts.ObjectLiteralExpression), member = type && checker.getPropertyOfType(type, parent.name.getText());
    return member && checker.valueDeclarationOf(member);
  }
  if (ts.isBinaryExpression(parent)) return parent.right === at && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(parent.left) ? declarationAt(lowerer, parent.left.name) : undefined;
  if (!ts.isCallExpression(parent) && !ts.isNewExpression(parent)) return undefined;
  const index = parent.arguments?.indexOf(at as ts.Expression) ?? -1, signature = index < 0 ? undefined : checker.getResolvedSignature(parent);
  const declaration = signature && checker.signatureDeclaration(signature), parameter = declaration && ts.isFunctionLike(declaration) ? declaration.parameters[index] : undefined;
  return parameter && !parameter.dotDotDotToken && ts.isIdentifier(parameter.name) ? parameter : undefined;
}

function declarationAt(lowerer: Lowerer, name: ts.Node): ts.Node | undefined {
  const symbol = lowerer.checker.getSymbolAtLocation(name);
  return symbol && lowerer.checker.valueDeclarationOf(symbol);
}

function scan(lowerer: Lowerer): Held {
  const held: Held = new Map();
  const hold = (declaration: ts.Node | undefined, unit: Unit): void => {
    if (!declaration || declaration.getSourceFile().isDeclarationFile || 
        !ts.isPropertyDeclaration(declaration) && !ts.isPropertySignature(declaration) && !ts.isParameter(declaration)) return;
    const units = held.get(declaration) ?? new Set<Unit>();
    if (units.has(unit)) return;
    held.set(declaration, units.add(unit));
    if (!ts.isParameter(declaration)) return;
    const name = declaration.name, body = (declaration.parent as ts.FunctionLikeDeclaration).body;
    if (!body || !ts.isIdentifier(name)) return;
    ts.walkPreorder(body, (node) => {
      if (ts.isIdentifier(node) && node.text === name.text && declarationAt(lowerer, node) === declaration) hold(destinationOf(lowerer, node), unit);
      return undefined;
    });
  };
  for (const file of lowerer.program.getSourceFiles()) {
    if (file.isDeclarationFile || isJsSourceFile(file) || !ASSERTED.test(file.text)) continue;
    ts.walkPreorder(file, (node) => {
      if (!ts.isNonNullExpression(node) && !ts.isAsExpression(node) && !ts.isTypeAssertion(node)) return undefined;
      const unit = assertedUnit(node);
      if (unit) hold(destinationOf(lowerer, node), unit);
      return undefined;
    });
  }
  return held;
}

function tableOf(lowerer: Lowerer): Held {
  let table = tables.get(lowerer);
  if (!table) tables.set(lowerer, table = scan(lowerer));
  return table;
}

function withUnitsOf(lowerer: Lowerer, declaration: ts.Node | undefined, type: IrType): IrType {
  for (const unit of declaration && tableOf(lowerer).get(declaration) || []) type = withUnitArm(type, unit, lowerer.unions) ?? type;
  return type;
}

/** A field's or parameter's type, with the null or undefined the program stores in it past its declared type. */
export function withHeldUnits(lowerer: Lowerer, name: ts.Node, type: IrType): IrType {
  return withUnitsOf(lowerer, name.parent, type);
}

/** The same for a member of a record type. */
export function withHeldMember(lowerer: Lowerer, member: ts.Symbol, type: IrType): IrType {
  return tableOf(lowerer).size > 0 ? withUnitsOf(lowerer, lowerer.checker.valueDeclarationOf(member), type) : type;
}

/** What a read of such a slot may be: `raw` where the stored value itself is tested or stored in a slot that holds the same,
 * `checked` where its declared type is needed. Null for a read of any other slot. */
export function heldRead(lowerer: Lowerer, node: ts.Node): "raw" | "checked" | null {
  const table = tableOf(lowerer), name = ts.isIdentifier(node) ? node : ts.isPropertyAccessExpression(node) ? node.name : null;
  const declaration = table.size > 0 && name ? declarationAt(lowerer, name) : undefined, units = declaration && table.get(declaration);
  if (!units) return null;
  const position = widePosition(node as ts.Expression), stored = table.get(destinationOf(lowerer, node) ?? node);
  return position === "test" || position === "chain" || stored && [...units].every((unit) => stored.has(unit)) ? "raw" : "checked";
}
