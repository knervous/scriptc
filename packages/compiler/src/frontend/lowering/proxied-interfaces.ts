import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";

/* experimentalTsUntyped: interfaces whose values may be proxies.
 *
 * A container that makes its services on first use answers `<T>new Proxy(Object.create(null), { get … })`, and hands that to
 * the constructors that ask for a service with a parameter decorator (`constructor(@IClock private readonly clock: IClock)`).
 * A proxy is no instance and no record, so the interfaces of such parameters, and those they extend, are untyped.
 *
 * The container's own `get<T>(id: ServiceIdentifier<T>): T` hands out the same proxies (`accessor.get(IOutline)`): when the
 * function that makes the proxy takes a key whose type has the type parameter among its arguments, every interface the
 * program makes such a key for (`const IOutline = createDecorator<IOutline>("outline")`) is untyped too. */

const within = (node: ts.Node): ts.Node => ts.isParenthesizedExpression(node.parent) || ts.isAsExpression(node.parent) || ts.isTypeAssertion(node.parent) ? within(node.parent) : node;

/** The constructor parameter a legacy decorator's call is for: `IClock(View, undefined, 0);` after the class, or
 * `IClock(this, undefined, 0)` in its static block (legacy-decorators.ts). */
function decorated(checker: ts.TypeChecker, node: ts.Node): ts.ParameterDeclaration | undefined {
  if (!ts.isCallExpression(node) || node.arguments.nodes.length !== 3 || !ts.isExpressionStatement(node.parent)) return undefined;
  const [target, key, index] = node.arguments.nodes as readonly [ts.Expression, ts.Expression, ts.Expression];
  if (!ts.isNumericLiteral(index) || !ts.isIdentifier(key) || key.text !== "undefined") return undefined;
  const block = node.parent.parent?.parent, symbol = ts.isIdentifier(target) ? checker.getSymbolAtLocation(target) : undefined;
  const made: ts.Node | undefined = symbol ? checker.valueDeclarationOf(symbol) : block && ts.isClassStaticBlockDeclaration(block) ? block.parent : undefined;
  if (!made || !ts.isClassDeclaration(made) && !ts.isClassExpression(made)) return undefined;
  for (const member of made.members.nodes) if (ts.isConstructorDeclaration(member) && member.body) return member.parameters.nodes[Number(index.text)];
  return undefined;
}

export function proxiedInterfaces(files: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<ts.Symbol> {
  const found = new Set<ts.Symbol>();
  let proxied = false;
  // The generic types of the keys a proxy is made for, with the place of its type parameter among their arguments.
  const keys = new Map<ts.Symbol, number>();
  for (const file of files) {
    if (file.text.includes("new Proxy(")) ts.walkPreorder(file, (node) => {
      if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "Proxy") return undefined;
      const type = checker.getTypeAtLocation(within(node)), parameter = type.getSymbol();
      if ((type.flags & ts.TypeFlags.TypeParameter) === 0) return undefined;
      proxied = true;
      const made = parameter && checker.declarationsOf(parameter)[0]?.parent;
      if (made && ts.isFunctionLike(made)) for (const given of made.parameters.nodes) {
        const key = given.type && checker.getTypeFromTypeNode(given.type), generic = key?.getSymbol();
        const at = key && (key.flags & ts.TypeFlags.Object) !== 0 ? checker.getTypeArguments(key as ts.TypeReference).findIndex((argument) => argument.getSymbol() === parameter) : -1;
        if (generic && at >= 0) keys.set(generic, at);
      }
      return undefined;
    });
  }
  if (!proxied) return found;
  const add = (type: ts.Type): void => {
    const symbol = type.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0 || found.has(symbol)) return;
    found.add(symbol);
    for (const base of checker.getBaseTypes(type as ts.InterfaceType)) add(base);
  };
  for (const file of files) ts.walkPreorder(file, (node) => {
    const parameter = decorated(checker, node);
    if (parameter?.type) add(checker.getTypeFromTypeNode(parameter.type));
    if (keys.size > 0 && ts.isVariableDeclaration(node) && node.initializer && ts.isCallExpression(node.initializer)) {
      const type = checker.getTypeAtLocation(node.name), generic = type.getSymbol(), at = generic && keys.get(generic);
      const given = at !== undefined ? checker.getTypeArguments(type as ts.TypeReference)[at] : undefined;
      if (given) for (const part of given.isUnionType() ? ts.constituentTypes(given) : [given]) add(part);
    }
    return undefined;
  });
  return found;
}

/** The interfaces behind a public API.
 *
 * `registerProvider: <any>registerProvider` in a literal of the API's type: the function's own `Provider` has a required member
 * that the API's `Provider` lacks, and the program passes literals of the API's. Those are no records of the inner interface,
 * which is untyped. (An interface whose values only the program's classes make, such as a model, has no such literal.) */
export function interfacesBehindAnApi(files: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<ts.Symbol> {
  const behind = new Map<ts.Symbol, Set<ts.Symbol>>(), found = new Set<ts.Symbol>();
  const named = (type: ts.Type | undefined): { type: ts.Type; symbol: ts.Symbol } | null => {
    const symbol = type && (type.flags & ts.TypeFlags.Object) !== 0 ? type.getSymbol() : undefined;
    return symbol && (symbol.flags & ts.SymbolFlags.Interface) !== 0 ? { type: type!, symbol } : null;
  };
  for (const file of files) if (/<any>\s*\w|\bas any\b/.test(file.text)) ts.walkPreorder(file, (node) => {
    if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node) || node.type.kind !== ts.SyntaxKind.AnyKeyword || !ts.isIdentifier(node.expression) || !ts.isPropertyAssignment(node.parent)) return undefined;
    const context = checker.getContextualType(node), outer = context && checker.getCallSignatures(context)[0], inner = checker.getCallSignatures(checker.getTypeAtLocation(node.expression))[0];
    if (!outer || !inner) return undefined;
    inner.getParameters().forEach((parameter, i) => {
      const own = named(checker.getTypeOfSymbol(parameter)), given = outer.getParameters()[i], api = given && named(checker.getTypeOfSymbol(given));
      if (own && api && own.symbol !== api.symbol && !checker.isTypeAssignableTo(api.type, own.type)) behind.set(api.symbol, (behind.get(api.symbol) ?? new Set()).add(own.symbol));
    });
    return undefined;
  });
  if (behind.size > 0) for (const file of files) ts.walkPreorder(file, (node) => {
    if (!ts.isObjectLiteralExpression(node) || found.size === behind.size) return undefined;
    const api = named(checker.getContextualType(node));
    for (const symbol of api && behind.get(api.symbol) || []) found.add(symbol);
    return undefined;
  });
  return found;
}

/** The interfaces whose values JavaScript modules of the program make.
 *
 * `setTokensProvider: <any>setTokensProvider` in a literal of the API's type, and a JavaScript module that calls
 * `languages.setTokensProvider(id, { getInitialState: () => new JSONState(), ... })` or passes `new Adapter()`: the provider is
 * the module's own object, and so is the state that its method answers, an instance whose methods read `this`. A record of the
 * interface would copy the methods off the object, and an interface with class arms refuses it. So the interfaces with methods
 * that such an argument is given for are untyped, and so are those with methods that their methods answer, directly or in the
 * fields of what they answer. Interfaces of data stay records, and so do arguments the module only passes on (a model it was
 * given). */
export function interfacesJavaScriptImplements(files: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<ts.Symbol> {
  const found = new Set<ts.Symbol>();
  const scripts = files.filter((file) => !file.isDeclarationFile && isJsSourceFile(file));
  if (scripts.length === 0) return found;
  // The functions behind the API, by the name the API gives them.
  const inner = new Map<string, ts.Signature>();
  for (const file of files) if (!file.isDeclarationFile && !isJsSourceFile(file) && /<any>\s*\w|\bas any\b/.test(file.text)) ts.walkPreorder(file, (node) => {
    if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node) || node.type.kind !== ts.SyntaxKind.AnyKeyword || !ts.isIdentifier(node.expression) ||
        !ts.isPropertyAssignment(node.parent) || !ts.isIdentifier(node.parent.name)) return undefined;
    const signature = checker.getCallSignatures(checker.getTypeAtLocation(node.expression))[0];
    if (signature) inner.set(node.parent.name.text, signature);
    return undefined;
  });
  if (inner.size === 0) return found;
  const seen = new Set<ts.Type>(), method = ts.SymbolFlags.Method;
  /** An interface of the program, or null for a list, a promise and other declared types. */
  const own = (type: ts.Type): ts.Symbol | null => {
    const symbol = type.getAliasSymbol() ? undefined : type.getSymbol();
    if (!symbol || checker.declarationsOf(symbol).some((d) => d.getSourceFile().isDeclarationFile)) return null;
    return (symbol.flags & ts.SymbolFlags.Interface) !== 0 ? symbol : null;
  };
  const open = (type: ts.Type, symbol: ts.Symbol, depth: number): void => {
    found.add(symbol);
    for (const base of checker.getBaseTypes(type as ts.InterfaceType)) walk(base, depth);
    for (const member of checker.getPropertiesOfType(type)) if ((member.flags & method) !== 0)
      for (const signature of checker.getCallSignatures(checker.getTypeOfSymbol(member))) walk(checker.getReturnTypeOfSignature(signature), depth + 1);
  };
  /** What the module answers: interfaces with methods are opened, and the fields of the others looked into. */
  const walk = (type: ts.Type, depth: number): void => {
    if (depth > 6 || seen.has(type)) return;
    seen.add(type);
    if (type.isUnionType() || type.isIntersectionType()) { for (const part of ts.constituentTypes(type)) walk(part, depth); return; }
    if ((type.flags & ts.TypeFlags.Object) === 0) return;
    const symbol = own(type);
    if (!symbol) {
      if (type.getSymbol() && (type.getSymbol()!.flags & ts.SymbolFlags.Class) !== 0) return;
      for (const argument of checker.getTypeArguments(type as ts.TypeReference)) walk(argument, depth + 1);
      return;
    }
    const members = checker.getPropertiesOfType(type);
    if (members.some((member) => (member.flags & method) !== 0)) { open(type, symbol, depth); return; }
    for (const member of members) walk(checker.getTypeOfSymbol(member), depth + 1);
  };
  /** What the module gives: only interfaces with methods count; a literal of data is copied as data. */
  const given = (type: ts.Type): void => {
    for (const part of type.isUnionType() ? ts.constituentTypes(type) : [type]) {
      const symbol = (part.flags & ts.TypeFlags.Object) !== 0 ? own(part) : null;
      if (symbol) { if (checker.getPropertiesOfType(part).some((member) => (member.flags & method) !== 0)) open(part, symbol, 0); }
      else if ((part.flags & ts.TypeFlags.Object) !== 0 && !(part.getSymbol() && (part.getSymbol()!.flags & ts.SymbolFlags.Class) !== 0))
        for (const argument of checker.getTypeArguments(part as ts.TypeReference)) given(argument);
    }
  };
  const made = (node: ts.Expression): boolean => {
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    if (ts.isObjectLiteralExpression(node) || ts.isNewExpression(node) || ts.isCallExpression(node)) return true;
    if (!ts.isIdentifier(node)) return false;
    const symbol = checker.getSymbolAtLocation(node), declaration = symbol && checker.valueDeclarationOf(symbol);
    return declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined && made(declaration.initializer);
  };
  for (const script of scripts) ts.walkPreorder(script, (node) => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
    const signature = inner.get(node.expression.name.text);
    if (!signature) return undefined;
    const parameters = signature.getParameters();
    node.arguments.nodes.forEach((argument, i) => { if (parameters[i] && made(argument)) given(checker.getTypeOfSymbol(parameters[i]!)); });
    return undefined;
  });
  return found;
}

/** The interfaces given values of a type that a mapped type of the program makes from another.
 *
 * `type Proxied<T> = { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never }`,
 * and `new SyncClient(proxy)` with `proxy: Proxied<EditorWorker>` where the constructor takes an `ISyncServer`: the value is a
 * Proxy for a worker's object, no instance of a class that implements the interface, so the interface is untyped. Only for
 * aliases that change the members' types (not `{ readonly [K in keyof T]: T[K] }`). */
export function interfacesGivenMappedValues(files: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<ts.Symbol> {
  const found = new Set<ts.Symbol>(), aliases = new Set<string>();
  const sources = files.filter((file) => !file.isDeclarationFile && !isJsSourceFile(file));
  for (const file of sources) for (const statement of file.statements.nodes) {
    if (!ts.isTypeAliasDeclaration(statement) || !ts.isMappedTypeNode(statement.type)) continue;
    const template = statement.type.type;
    if (template && !ts.isIndexedAccessTypeNode(template)) aliases.add(statement.name.text);
  }
  if (aliases.size === 0) return found;
  const add = (type: ts.Type): void => {
    const symbol = type.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0 || found.has(symbol) || checker.declarationsOf(symbol).some((d) => d.getSourceFile().isDeclarationFile)) return;
    found.add(symbol);
    for (const base of checker.getBaseTypes(type as ts.InterfaceType)) add(base);
  };
  const names = [...aliases];
  for (const file of sources) if (names.some((name) => file.text.includes(name))) ts.walkPreorder(file, (node) => {
    if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return undefined;
    for (const argument of node.arguments?.nodes ?? []) {
      if (!ts.isIdentifier(argument) && !ts.isPropertyAccessExpression(argument)) continue;
      const alias = checker.getTypeAtLocation(argument).getAliasSymbol();
      if (!alias || !aliases.has(alias.name)) continue;
      const target = checker.getContextualType(argument);
      if (target) for (const part of target.isUnionType() ? ts.constituentTypes(target) : [target]) add(part);
    }
    return undefined;
  });
  return found;
}
