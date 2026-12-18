import * as ts from "../ts7/adapter.js";
import type { IrType } from "../../ir/ir.js";
import type { Lowerer } from "./lowerer.js";

/* experimentalTsUntyped: `const hook = { event, listener: null }; this.hooks.push(hook); this.start(hook)`.
 *
 * The literal's own type has `listener: null`, and the list and the method want `listener: Disposable | null`: two layouts,
 * so each would get a copy, and the list would not know the hook again. A variable without a type whose literal goes to
 * places of one other record type is made as that record, when the record has every property of the literal. */

const unit = ts.TypeFlags.Null | ts.TypeFlags.Undefined, open = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter;

export function layoutOfUses(lowerer: Lowerer, declaration: ts.VariableDeclaration): (IrType & { kind: "record" }) | null {
  let literal = declaration.initializer;
  while (literal && ts.isParenthesizedExpression(literal)) literal = literal.expression;
  const { name } = declaration, { checker } = lowerer;
  if (!literal || !ts.isObjectLiteralExpression(literal) || literal.properties.nodes.length === 0 || declaration.type || !ts.isIdentifier(name)) return null;
  const own = lowerer.mapTypeOf(lowerer.typeOf(name)), symbol = checker.getSymbolAtLocation(name);
  if (own?.kind !== "record" || !symbol) return null;
  let scope: ts.Node = declaration, wanted: (IrType & { kind: "record" }) | null = null, several = false;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  ts.walkPreorder(scope, (use) => {
    if (several || !ts.isIdentifier(use) || use === name || use.text !== name.text || checker.getSymbolAtLocation(use) !== symbol) return undefined;
    if (ts.isPropertyAccessExpression(use.parent) || ts.isElementAccessExpression(use.parent) && use.parent.expression === use || ts.isSpreadAssignment(use.parent) || ts.isSpreadElement(use.parent)) return undefined;
    const context = checker.getContextualType(use), parts = context ? (context.isUnionType() ? ts.constituentTypes(context) : [context]).filter((part) => (part.flags & unit) === 0) : [];
    if (parts.length !== 1 || (parts[0]!.flags & open) !== 0) return undefined;
    const mapped = lowerer.mapTypeOf(parts[0]!);
    if (mapped?.kind !== "record" || mapped.shapeId === own.shapeId) return undefined;
    several = wanted !== null && wanted.shapeId !== mapped.shapeId;
    wanted = mapped;
    return undefined;
  });
  const to = wanted as (IrType & { kind: "record" }) | null, shape = to && !several ? lowerer.shapes.get(to.shapeId) : undefined;
  if (!to || !shape || shape.tuple || shape.indexValue) return null;
  const fields = new Set(shape.fields.map((field) => field.name)), made = new Set(lowerer.shapes.get(own.shapeId)?.fields.map((field) => field.name));
  const leftOut = (type: IrType): boolean => type.kind === "dyn" || type.kind === "union" && lowerer.armTag(type.unionId, { kind: "undefinedT" }) >= 0;
  return [...made].every((name) => fields.has(name)) && shape.fields.every((field) => made.has(field.name) || leftOut(field.type)) ? to : null;
}
