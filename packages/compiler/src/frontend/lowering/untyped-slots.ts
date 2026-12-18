import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";
import { isConstAssertionTypeNode } from "../type-mapper.js";
import { isJsSourceFile } from "../program.js";
import { isTested } from "./expressions/tested.js";
import { isAssertingCall } from "./generic-results.js";

/* experimentalTsUntyped: variables that are untyped although their type has a layout.
 *
 * `let env: IProcess; env = { get platform() { ... } }`: the record has a plain slot for `platform`, and the object has a
 * getter. The variable holds the object itself.
 *
 * `const error = typeof e === "string" ? new SubError(e) : e`, with `e` an Error: the checker says SubError, which adds no
 * member to Error, and the value may be any Error. A local variable whose declaration is refused is declared untyped.
 *
 * `const made = { id: 1 } as Full`, with the other fields written later: the record has no slot that is missing. The same for
 * `let made: Full = Object.create(null)`.
 *
 * `const kind = Array.isArray(type) ? type[0] : <string>type`, with `type` a string, a list or undefined: the checker says
 * string, and undefined goes on to a `switch`.
 *
 * `const keys: { [code: number]: Key } = new Array(230)`: an array behind a map by number.
 *
 * `const thing = obj as Options`, where the function answers `obj is Options`, or where `obj` is unknown and `thing` is then
 * tested: the program is finding out what the value is. The same for `let node: List = this; while (node.kind === Kind.List)
 * node = node.last() as List`: the types say the test is always true.
 *
 * `const handler = { get: (target, name) => … }; return new Proxy(Object.create(null), handler)`: a Proxy's handler.
 *
 * `abstract children: Map<string, Tree>` in a base class, and `children = new Map<string, Leaf>()` in a subclass: a Map, a
 * Set or a list has one element type, so no typed view shares the subclass's collection with the base. The base's field is
 * untyped, and calls and member reads on it are untyped on the same object. The same for a collection field the program
 * assigns a collection of another type (`this.children = this.groups`, a map of groups into a map of groups and leaves). */

const untyped = new WeakMap<Lowerer, Set<ts.Symbol>>();
export function untypedVariablesOf(lowerer: Lowerer): Set<ts.Symbol> {
  let set = untyped.get(lowerer);
  if (!set) untyped.set(lowerer, set = new Set());
  return set;
}

/** Whether the variable a name declares is untyped for one of these reasons. */
export function isUntypedVariable(lowerer: Lowerer, name: ts.Node): boolean {
  if (!ts.isIdentifier(name) || !name.parent) return false;
  // A class field, `readonly environment: IEnvironment = Object.create(null)`, or a collection a subclass narrows.
  if (ts.isPropertyDeclaration(name.parent)) return name.parent.name === name && (name.parent.initializer !== undefined && isObjectCreate(name.parent.initializer) && hasRequired(lowerer.checker, lowerer.checker.getTypeAtLocation(name)) ||
    narrowedCollections(lowerer).has(name.parent));
  if (ts.isParameter(name.parent)) return name.parent.name === name && onlyPassedOn(lowerer, name.parent, name);
  if (!ts.isVariableDeclaration(name.parent) || name.parent.name !== name) return false;
  // `let list: [] | undefined`, then `list = JSON.parse(text)`: a list with elements.
  const declared = name.parent.type, empty = (type: ts.TypeNode): boolean => ts.isTupleTypeNode(type) && type.elements.nodes.length === 0;
  if (declared && (empty(declared) || ts.isUnionTypeNode(declared) && declared.types.nodes.some(empty))) return true;
  const refused = untypedVariablesOf(lowerer), symbol = refused.size > 0 ? lowerer.checker.getSymbolAtLocation(name) : undefined;
  return symbol !== undefined && refused.has(symbol) || holdsOwnLiteral(lowerer, name);
}

const COLLECTIONS = new Set(["Map", "Set", "ReadonlyMap", "ReadonlySet", "Array", "ReadonlyArray"]);
/** Whether two collections of one kind hold other elements (`Map<string, Leaf>` and `Map<string, Tree>`). A list and a
 * readonly list of the same elements hold the same ones. */
function otherElements(checker: ts.TypeChecker, a: ts.Type, b: ts.Type): boolean {
  const of = (type: ts.Type) => checker.getTypeArguments(type as ts.TypeReference);
  const x = of(a), y = of(b);
  return x.length !== y.length || x.some((argument, i) => argument !== y[i]);
}

/** The library collection a type is (Map, Set, a list), or null. */
function collectionOf(checker: ts.TypeChecker, type: ts.Type): string | null {
  const symbol = type.getAliasSymbol() ? undefined : type.getSymbol();
  return symbol && COLLECTIONS.has(symbol.name) && checker.declarationsOf(symbol).every((d) => d.getSourceFile().isDeclarationFile) ? symbol.name.replace("Readonly", "") : null;
}

const narrowed = new WeakMap<Lowerer, Set<ts.Node>>();
/** Whether a class field is a collection that a subclass narrows, or that is assigned a collection of another type. */
export function isNarrowedCollection(lowerer: Lowerer, declaration: ts.Node): boolean {
  return ts.isPropertyDeclaration(declaration) && narrowedCollections(lowerer).has(declaration);
}

/** The class fields that a subclass declares again as a collection of the same kind with another type (`children: Map<string,
 * Leaf>` over `abstract children: Map<string, Tree>`), or that an assignment gives one (`this.children = this.groups`). One
 * scan of the program's classes that extend another, and of its assignments to members. */
function narrowedCollections(lowerer: Lowerer): Set<ts.Node> {
  let found = narrowed.get(lowerer);
  if (found) return found;
  narrowed.set(lowerer, found = new Set());
  const { checker } = lowerer;
  for (const file of lowerer.program.getSourceFiles()) {
    if (file.isDeclarationFile || isJsSourceFile(file) || !/\bextends\b/.test(file.text)) continue;
    ts.walkPreorder(file, (node) => {
      if (!ts.isClassDeclaration(node) && !ts.isClassExpression(node) || !node.heritageClauses?.nodes.some((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)) return undefined;
      const fields = node.members.nodes.filter((member): member is ts.PropertyDeclaration => ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name));
      if (fields.length === 0) return undefined;
      const bases = checker.getBaseTypes(checker.getTypeAtLocation(node) as ts.InterfaceType);
      for (const field of fields) {
        const own = checker.getTypeAtLocation(field.name), kind = collectionOf(checker, own);
        if (!kind) continue;
        for (const base of bases) {
          const inherited = checker.getPropertyOfType(base, (field.name as ts.Identifier).text), declaration = inherited && checker.valueDeclarationOf(inherited);
          if (!declaration || !ts.isPropertyDeclaration(declaration) || declaration.getSourceFile().isDeclarationFile || isJsSourceFile(declaration.getSourceFile())) continue;
          const theirs = checker.getTypeOfSymbol(inherited!);
          if (collectionOf(checker, theirs) === kind && otherElements(checker, theirs, own)) found!.add(declaration);
        }
      }
      return undefined;
    });
  }
  for (const file of lowerer.program.getSourceFiles()) {
    if (file.isDeclarationFile || isJsSourceFile(file)) continue;
    ts.walkPreorder(file, (node) => {
      if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isPropertyAccessExpression(node.left)) return undefined;
      const symbol = checker.getSymbolAtLocation(node.left.name), declaration = symbol && checker.valueDeclarationOf(symbol);
      if (!declaration || !ts.isPropertyDeclaration(declaration) || found!.has(declaration) || declaration.getSourceFile().isDeclarationFile) return undefined;
      const field = checker.getTypeOfSymbol(symbol!), kind = collectionOf(checker, field), given = kind && checker.getTypeAtLocation(node.right);
      // (`this.list = []` and `new Map()` without type arguments are no narrower collections.)
      const open = (type: ts.Type): boolean => checker.getTypeArguments(type as ts.TypeReference).some((argument) => (argument.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) !== 0);
      if (given && collectionOf(checker, given) === kind && !open(given) && otherElements(checker, given, field)) found!.add(declaration);
      return undefined;
    });
  }
  return found;
}

/** Whether a declaration is such a variable, or `export default` of one. */
export function isUntypedDeclaration(lowerer: Lowerer, declaration: ts.Node): boolean {
  if (ts.isVariableDeclaration(declaration)) return isUntypedVariable(lowerer, declaration.name);
  if (!ts.isExportAssignment(declaration) || !ts.isIdentifier(declaration.expression)) return false;
  const symbol = lowerer.resolveValueSymbol(declaration.expression), named = symbol && lowerer.checker.valueDeclarationOf(symbol);
  return named != null && ts.isVariableDeclaration(named) && isUntypedVariable(lowerer, named.name);
}

const passed = new WeakMap<ts.Node, boolean>();
/** `setAction(action: Action) { this.action = compile(action); }` with `compile(action: any)`: no code here depends on the
 * parameter's type, and the program gives it text as well. */
function onlyPassedOn(lowerer: Lowerer, parameter: ts.ParameterDeclaration, name: ts.Identifier): boolean {
  const known = passed.get(parameter);
  if (known !== undefined) return known;
  passed.set(parameter, false);
  const { body, typeParameters } = parameter.parent as ts.FunctionLikeDeclaration & { typeParameters?: unknown }, { checker } = lowerer;
  if (!body || !parameter.type || parameter.initializer || parameter.dotDotDotToken || typeParameters || (checker.getTypeAtLocation(name).flags & ts.TypeFlags.Object) === 0) return false;
  const symbol = checker.getSymbolAtLocation(name);
  let uses = 0, others = 0;
  ts.walkPreorder(body, (use) => {
    if (!ts.isIdentifier(use) || use.text !== name.text || checker.getSymbolAtLocation(use) !== symbol) return undefined;
    const { parent } = use, context = (ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression !== use ? checker.getContextualType(use) : undefined;
    if (context && (context.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) uses++; else others++;
    return undefined;
  });
  passed.set(parameter, uses > 0 && others === 0);
  return uses > 0 && others === 0;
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
  while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner)) inner = inner.expression;
  return ts.isObjectLiteralExpression(inner) && inner.properties.nodes.every((p) => p.name !== undefined && !ts.isComputedPropertyName(p.name)) ? inner : null;
}

/** Whether a node is `Object.create(…)`. */
const isObjectCreate = (node: ts.Node): boolean => ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
  node.expression.name.text === "create" && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === "Object";

const hasRequired = (checker: ts.TypeChecker, type: ts.Type): boolean =>
  checker.getPropertiesOfType(type).some((p) => (p.flags & ts.SymbolFlags.Property) !== 0 && (p.flags & ts.SymbolFlags.Optional) === 0);

/** The interfaces that a value made with `Object.create(…)` is declared as while it lacks their members
 * (`readonly environment: IEnvironment = Object.create(null)`), and those they extend: the value goes on to every place with
 * that type, so they are untyped. */
export function interfacesMadeEmpty(files: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<ts.Symbol> {
  const found = new Set<ts.Symbol>();
  const add = (type: ts.Type): void => {
    const symbol = type.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0 || found.has(symbol) || checker.declarationsOf(symbol).some((d) => d.getSourceFile().isDeclarationFile)) return;
    found.add(symbol);
    for (const base of checker.getBaseTypes(type as ts.InterfaceType)) add(base);
  };
  for (const file of files) if (file.text.includes("Object.create(")) ts.walkPreorder(file, (node) => {
    if (!isObjectCreate(node)) return undefined;
    const asserted = ts.isAsExpression(node.parent) || ts.isTypeAssertion(node.parent) ? checker.getTypeAtLocation(node.parent) : checker.getContextualType(node as ts.Expression);
    if (asserted && hasRequired(checker, asserted)) add(asserted);
    return undefined;
  });
  return found;
}

/** Whether a node asserts that a value which may be missing is text, a number or a boolean. */
function assertedPresent(checker: ts.TypeChecker, node: ts.Node): boolean {
  if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node)) return false;
  const unit = ts.TypeFlags.Undefined | ts.TypeFlags.Null, of = (type: ts.Type) => type.isUnionType() ? ts.constituentTypes(type) : [type];
  const scalar = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike;
  return of(checker.getTypeAtLocation(node)).every((part) => (part.flags & scalar) !== 0) &&
    of(checker.getTypeAtLocation(node.expression)).some((part) => (part.flags & unit) !== 0);
}

/** The variable of `const thing = obj as T` where T is still in doubt: the function around it is a type guard, or `obj` is
 * unknown, T has no null or undefined, and the program tests whether `thing` is there. */
function doubted(lowerer: Lowerer, node: ts.Node): ts.Identifier | null {
  const { checker } = lowerer;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
    let value = node.initializer, any = false;
    while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isTypeAssertion(value)) {
      any ||= !ts.isParenthesizedExpression(value) && value.type.kind === ts.SyntaxKind.AnyKeyword;
      value = value.expression;
    }
    // `const settings: Settings = <any>json`, and `const delay = settings.getValue<number>("delay")` (generic-results.ts).
    if (any && node.type && (checker.getTypeAtLocation(node.name).flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0 || answersNothing(lowerer, node.initializer)) return node.name;
  }
  if (!ts.isVariableDeclaration(node) || node.type || !ts.isIdentifier(node.name) || !node.initializer || (ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const) === 0) return null;
  let value: ts.Expression = node.initializer, asserted = false, through = false;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isTypeAssertion(value)) {
    if (!ts.isParenthesizedExpression(value)) { asserted = true; through ||= value.type.kind === ts.SyntaxKind.AnyKeyword || value.type.kind === ts.SyntaxKind.UnknownKeyword; }
    value = value.expression;
  }
  if (!asserted || ts.isObjectLiteralExpression(value) || ts.isArrayLiteralExpression(value) || ts.isAsExpression(node.initializer) && isConstAssertionTypeNode(node.initializer.type)) return null;
  let scope: ts.Node | undefined = node.parent;
  while (scope && !ts.isFunctionLike(scope)) scope = scope.parent;
  if (!scope) return null;
  const result = (scope as ts.SignatureDeclaration).type;
  if (result && ts.isTypePredicateNode(result)) return node.name;
  if (!through && (checker.getTypeAtLocation(value).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0) return null;
  const type = checker.getTypeAtLocation(node.name);
  if ([type, ...type.isUnionType() ? ts.constituentTypes(type) : []].some((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0)) return null;
  const { name } = node, symbol = checker.getSymbolAtLocation(name);
  let tested = false;
  ts.walkPreorder(scope, (use) => {
    // (Also `typeof wheel.HORIZONTAL_AXIS`: whether the value has the member.)
    tested ||= ts.isIdentifier(use) && use !== name && use.text === name.text && (isTested(use) || ts.isPropertyAccessExpression(use.parent) && ts.isTypeOfExpression(use.parent.parent)) && checker.getSymbolAtLocation(use) === symbol;
    return undefined;
  });
  return tested ? name : null;
}

/** Whether a value ends in a call that answers more than its type (generic-results.ts). */
function answersNothing(lowerer: Lowerer, node: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (!ts.isBinaryExpression(node)) return isAssertingCall(lowerer, node);
  const kind = node.operatorToken.kind, chosen = kind === ts.SyntaxKind.BarBarToken;
  return (chosen || kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.EqualsToken) && answersNothing(lowerer, node.right) || chosen && answersNothing(lowerer, node.left);
}

/** The variable x of `x.kind === Kind.List` where x's type says it is always so. */
function needlessTest(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken && node.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      !ts.isPropertyAccessExpression(node.left) || !ts.isIdentifier(node.left.expression)) return undefined;
  const variable = checker.getSymbolAtLocation(node.left.expression), declaration = variable && checker.valueDeclarationOf(variable);
  if (!declaration || !ts.isVariableDeclaration(declaration)) return undefined;
  const member = checker.getPropertyOfType(checker.getTypeOfSymbol(variable), node.left.name.text), type = member && checker.getTypeOfSymbol(member);
  return type && (type.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral)) !== 0 && checker.isTypeAssignableTo(checker.getTypeAtLocation(node.right), type) ? variable : undefined;
}

/** A variable declared as a map by number that starts as an array. */
function mapMadeAsArray(checker: ts.TypeChecker, node: ts.Node): ts.Identifier | null {
  if (!ts.isVariableDeclaration(node) || !node.type || !node.initializer || !ts.isIdentifier(node.name)) return null;
  const made = node.initializer;
  if (!ts.isArrayLiteralExpression(made) && !((ts.isNewExpression(made) || ts.isCallExpression(made)) && ts.isIdentifier(made.expression) && made.expression.text === "Array")) return null;
  const type = checker.getTypeAtLocation(node.name);
  return !checker.isArrayLikeType(type) && checker.getIndexInfosOfType(type).length > 0 ? node.name : null;
}

/** The variable of `const handler = { get: … }; new Proxy(target, handler)`: the runtime reads the traps from a plain
 * object, as it does for a handler written in place. */
function proxyHandler(checker: ts.TypeChecker, node: ts.Node): ts.Identifier | null {
  if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "Proxy" || node.arguments?.nodes.length !== 2) return null;
  const handler = node.arguments.nodes[1], variable = ts.isIdentifier(handler) ? checker.getSymbolAtLocation(handler) : undefined;
  const declaration = variable && checker.valueDeclarationOf(variable);
  return declaration && ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) && declaration.initializer &&
    ts.isObjectLiteralExpression(declaration.initializer) ? declaration.name : null;
}

/** Whether the variable a name declares is given an object literal that its type's record can't hold: one with accessors
 * where the type has plain properties, or one asserted to a type whose required fields it lacks (or an array for a map). */
function holdsOwnLiteral(lowerer: Lowerer, name: ts.Identifier): boolean {
  const file = name.getSourceFile();
  let found = scanned.get(file);
  if (!found) {
    scanned.set(file, found = new Set());
    const checker = lowerer.checker, asserted = new Set<ts.Symbol>(), questioned = new Set<ts.Symbol>();
    ts.walkPreorder(file, (node) => {
      // `if (value = this.accept(kind, true))`, and `value = accept(a, true) || accept(b, true)` (generic-results.ts).
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left) && answersNothing(lowerer, node.right)) {
        const variable = checker.getSymbolAtLocation(node.left), declaration = variable && checker.valueDeclarationOf(variable);
        if (declaration && ts.isVariableDeclaration(declaration)) found!.add(variable);
      }
      const question = needlessTest(checker, node), into = ts.isAsExpression(node) || ts.isTypeAssertion(node) ? storedIn(node) : null;
      if (question) questioned.add(question);
      const variable = into && checker.getSymbolAtLocation(into);
      if (variable) asserted.add(variable);
      return undefined;
    });
    for (const symbol of questioned) if (asserted.has(symbol)) found.add(symbol);
    ts.walkPreorder(file, (node) => {
      const map = mapMadeAsArray(checker, node) ?? doubted(lowerer, node) ?? proxyHandler(checker, node), mapped = map && checker.getSymbolAtLocation(map);
      if (mapped) { found!.add(mapped); return undefined; }
      const create = isObjectCreate(node);
      if (create || assertedPresent(checker, node)) {
        const variable = storedIn(node as ts.Expression), symbol = variable && checker.getSymbolAtLocation(variable);
        const declaration = symbol && checker.valueDeclarationOf(symbol);
        if (declaration && ts.isVariableDeclaration(declaration) && (!create || hasRequired(checker, checker.getTypeOfSymbol(symbol)))) found!.add(symbol);
        if (!create) return undefined;
      }
      const asserted = assertedLiteral(node);
      if (!asserted && !(ts.isObjectLiteralExpression(node) && node.properties.nodes.some(ts.isAccessor))) return undefined;
      const variable = storedIn(node as ts.Expression), symbol = variable && checker.getSymbolAtLocation(variable);
      if (!symbol) return undefined;
      const type = checker.getTypeOfSymbol(symbol);
      if (asserted) {
        const has = new Set(asserted.properties.nodes.map((p) => p.name!.getText().replace(/^['"]|['"]$/g, "")));
        const target = checker.getTypeAtLocation(node);
        if ((target.flags & ts.TypeFlags.Object) !== 0 && checker.getPropertiesOfType(target).some((p) =>
          (p.flags & ts.SymbolFlags.Property) !== 0 && (p.flags & ts.SymbolFlags.Optional) === 0 && !has.has(p.name))) found!.add(symbol);
        return undefined;
      }
      const declaration = checker.valueDeclarationOf(symbol);
      if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.type) return undefined;
      if ((node as ts.ObjectLiteralExpression).properties.nodes.some((p) => ts.isAccessor(p) && ts.isIdentifier(p.name) &&
          ((checker.getPropertyOfType(type, p.name.text)?.flags ?? ts.SymbolFlags.Accessor) & ts.SymbolFlags.Accessor) === 0)) found!.add(symbol);
      return undefined;
    });
  }
  const symbol = found.size > 0 ? lowerer.checker.getSymbolAtLocation(name) : undefined;
  return symbol !== undefined && found.has(symbol);
}
