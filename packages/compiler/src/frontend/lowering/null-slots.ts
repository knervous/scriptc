import * as ts from "../ts7/adapter.js";
import type { IrType } from "../../ir/ir.js";
import { isJsSourceFile } from "../program.js";
import { withUnitArm } from "../type-mapper.js";
import type { Lowerer } from "./lowerer.js";
import { isDoubtedLater } from "./asserted-variables.js";
import { assertingNames, calledName, isAssertingCall } from "./generic-results.js";
import { isTested } from "./expressions/tested.js";
import { widePosition } from "./narrowing-stability.js";

/* experimentalTsUntyped: fields, record members and parameters that hold null or undefined although their type has neither.
 *
 * `this.parent = null!` when a node leaves its tree, `new Node(null!)` for a sentinel: Node carries the null until something
 * uses it. Such a slot's type gets the null, which for a class, a record or a list is still one pointer; a read that needs
 * the declared type throws when the null is there. A parameter passes it on to the field it is stored in.
 *
 * `private ids!: string[]` passed on before its first assignment, to a method that tests its parameter
 * (`if (!oldIds) oldIds = []`): that parameter holds undefined.
 *
 * `createNode({ element: undefined!, parent: null })` with `createNode(props) { return { ...props, children: [] }; }`: the
 * spread copies the props' member into a record of another type, whose member of the same name holds it too. */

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
  const index = parent.arguments?.nodes.indexOf(at as ts.Expression) ?? -1, signature = index < 0 ? undefined : checker.getResolvedSignature(parent);
  const declaration = signature && checker.signatureDeclaration(signature), parameter = declaration && ts.isFunctionLike(declaration) ? declaration.parameters.nodes[index] : undefined;
  return parameter && !parameter.dotDotDotToken && ts.isIdentifier(parameter.name) ? parameter : undefined;
}

function declarationAt(lowerer: Lowerer, name: ts.Node): ts.Node | undefined {
  const symbol = lowerer.checker.getSymbolAtLocation(name);
  return symbol && lowerer.checker.valueDeclarationOf(symbol);
}

/** Every use of a parameter in its function's body. */
function usesOf(lowerer: Lowerer, parameter: ts.ParameterDeclaration, use: (node: ts.Identifier) => void): void {
  const name = parameter.name, body = (parameter.parent as ts.FunctionLikeDeclaration).body;
  if (body && ts.isIdentifier(name)) ts.walkPreorder(body, (node) => {
    if (ts.isIdentifier(node) && node.text === name.text && declarationAt(lowerer, node) === parameter) use(node);
    return undefined;
  });
}

/** The parameter in the methods that a call of its method can reach: those of the classes that implement its interface or
 * extend its class. */
function implementations(lowerer: Lowerer): (parameter: ts.ParameterDeclaration) => ts.ParameterDeclaration[] {
  let methods: Map<string, ts.MethodDeclaration[]> | undefined;
  return (parameter) => {
    const method = parameter.parent!, owner = method.parent, { checker } = lowerer;
    if (!ts.isMethodSignatureDeclaration(method) && !ts.isMethodDeclaration(method) || !owner || !ts.isInterfaceDeclaration(owner) && !ts.isClassDeclaration(owner) || !owner.name) return [];
    if (!methods) {
      methods = new Map();
      for (const file of lowerer.program.getSourceFiles()) if (!file.isDeclarationFile && !isJsSourceFile(file)) ts.walkPreorder(file, (node) => {
        if (!ts.isMethodDeclaration(node) || !node.body || !ts.isClassDeclaration(node.parent) || !node.parent.name) return undefined;
        const name = node.name.getText(), known = methods!.get(name);
        if (known) known.push(node); else methods!.set(name, [node]);
        return undefined;
      });
    }
    const index = method.parameters.nodes.indexOf(parameter as never), declared = checker.getTypeAtLocation(owner.name);
    return (methods.get(method.name.getText()) ?? []).filter((found) => found !== method && checker.isTypeAssignableTo(checker.getTypeAtLocation((found.parent as ts.ClassDeclaration).name!), declared))
      .flatMap((found) => found.parameters.nodes[index] && !found.parameters.nodes[index]!.dotDotDotToken ? [found.parameters.nodes[index]!] : []);
  };
}

const mayBeUndefined = (type: ts.TypeNode): boolean => type.kind === ts.SyntaxKind.UndefinedKeyword || ts.isUnionTypeNode(type) && type.types.nodes.some(mayBeUndefined);

function scan(lowerer: Lowerer): Held {
  const held: Held = new Map(), implementing = implementations(lowerer);
  const hold = (declaration: ts.Node | undefined, unit: Unit): void => {
    if (!declaration || declaration.getSourceFile().isDeclarationFile || 
        !ts.isPropertyDeclaration(declaration) && !ts.isPropertySignature(declaration) && !ts.isParameter(declaration)) return;
    const units = held.get(declaration) ?? new Set<Unit>();
    if (units.has(unit)) return;
    held.set(declaration, units.add(unit));
    if (!ts.isParameter(declaration)) return;
    for (const same of implementing(declaration)) hold(same, unit);
    usesOf(lowerer, declaration, (node) => hold(destinationOf(lowerer, node), unit));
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
  // `this.delay = settings.getValue<number>("delay")`: a missing setting (generic-results.ts).
  const own = lowerer.program.getSourceFiles().filter((file) => !file.isDeclarationFile && !isJsSourceFile(file)), names = assertingNames(own);
  if (names.size > 0) for (const file of own) ts.walkPreorder(file, (node) => {
    if (!ts.isCallExpression(node) || !names.has(calledName(node) ?? "") || ts.isExpressionStatement(node.parent)) return undefined;
    const to = destinationOf(lowerer, node);
    if (to && isAssertingCall(lowerer, node)) hold(to, "undefinedT");
    return undefined;
  });
  // `accept(kind?: Kind): boolean;` over `accept(kind: Kind, value?: boolean) { if (kind === undefined ...`: what an overload
  // lets the caller leave out, the implementation gets.
  for (const file of own) ts.walkPreorder(file, (node) => {
    if (!ts.isMethodDeclaration(node) && !ts.isFunctionDeclaration(node) || node.body || !node.name || !node.parameters.nodes.some((p) => p.questionToken || p.type && mayBeUndefined(p.type))) return undefined;
    const symbol = lowerer.checker.getSymbolAtLocation(node.name), body = symbol && lowerer.checker.declarationsOf(symbol).find((d) => (ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) && d.body !== undefined) as ts.MethodDeclaration | undefined;
    node.parameters.nodes.forEach((p, i) => {
      const to = body?.parameters.nodes[i];
      if (to && (p.questionToken || p.type && mayBeUndefined(p.type)) && !to.questionToken && !to.initializer && !to.dotDotDotToken && to.type && !mayBeUndefined(to.type) &&
          (lowerer.checker.getTypeAtLocation(to.name).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0) hold(to, "undefinedT");
    });
    return undefined;
  });
  // A field declared with ! that is passed on.
  const tested = (parameter: ts.ParameterDeclaration): boolean => {
    let found = false;
    usesOf(lowerer, parameter, (node) => { found ||= isTested(node); });
    return found;
  };
  for (const file of lowerer.program.getSourceFiles()) {
    if (file.isDeclarationFile || isJsSourceFile(file) || !/\w!\s*:/.test(file.text)) continue;
    const fields = new Set<string>();
    ts.walkPreorder(file, (node) => {
      if (ts.isPropertyDeclaration(node) && node.postfixToken?.kind === ts.SyntaxKind.ExclamationToken && ts.isIdentifier(node.name)) fields.add(node.name.text);
      return undefined;
    });
    if (fields.size > 0) ts.walkPreorder(file, (node) => {
      if (!ts.isPropertyAccessExpression(node) || node.expression.kind !== ts.SyntaxKind.ThisKeyword || !fields.has(node.name.text)) return undefined;
      const field = declarationAt(lowerer, node.name), to = field && ts.isPropertyDeclaration(field) && field.postfixToken?.kind === ts.SyntaxKind.ExclamationToken ? destinationOf(lowerer, node) : undefined;
      if (to && ts.isParameter(to) && [to, ...implementing(to)].some(tested)) hold(to, "undefinedT");
      return undefined;
    });
  }
  // `{ ...props, children: [] }` in a literal of another record type: each member the spread copies holds what the same
  // member of the spread value holds. Pairs of members first, then the units along them until nothing changes (one spread
  // can feed another).
  if (held.size > 0) {
    const { checker } = lowerer, pairs: [ts.Node, ts.Node][] = [];
    const member = (node: ts.Node | undefined): node is ts.Node => node !== undefined && (ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) && !node.getSourceFile().isDeclarationFile;
    for (const file of own) if (file.text.includes("...")) ts.walkPreorder(file, (node) => {
      if (!ts.isSpreadAssignment(node)) return undefined;
      const to = checker.getContextualType(node.parent as ts.ObjectLiteralExpression);
      if (to) for (const copied of checker.getPropertiesOfType(checker.getTypeAtLocation(node.expression))) {
        const source = checker.valueDeclarationOf(copied), target = checker.getPropertyOfType(to, copied.name), into = target && checker.valueDeclarationOf(target);
        if (member(source) && member(into) && source !== into) pairs.push([source, into]);
      }
      return undefined;
    });
    for (let changed = pairs.length > 0; changed;) {
      changed = false;
      for (const [source, into] of pairs) for (const unit of held.get(source) ?? []) {
        if (held.get(into)?.has(unit)) continue;
        hold(into, unit);
        changed ||= held.get(into)?.has(unit) === true;
      }
    }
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

/** Whether the value of `node` goes to a slot that holds undefined past its declared type. */
export function goesToHeldSlot(lowerer: Lowerer, node: ts.Node): boolean {
  const table = tableOf(lowerer), to = table.size > 0 ? destinationOf(lowerer, node) : undefined;
  return to !== undefined && table.get(to)?.has("undefinedT") === true;
}

/** What a read of such a slot may be: `raw` where the stored value itself is tested or stored in a slot that holds the same,
 * `checked` where its declared type is needed. Null for a read of any other slot. */
export function heldRead(lowerer: Lowerer, node: ts.Node): "raw" | "checked" | null {
  const table = tableOf(lowerer), name = ts.isIdentifier(node) ? node : ts.isPropertyAccessExpression(node) ? node.name : null;
  const declaration = table.size > 0 && name ? declarationAt(lowerer, name) : undefined, units = declaration && table.get(declaration);
  if (!units) return null;
  const position = widePosition(node as ts.Expression), stored = table.get(destinationOf(lowerer, node) ?? node);
  return position === "test" || position === "chain" || stored && [...units].every((unit) => stored.has(unit)) || isDoubtedLater(lowerer, node as ts.Expression) ? "raw" : "checked";
}
