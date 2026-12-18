import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";

/* experimentalTsUntyped: `getValue<T>(key: string): T`, where T is only in the result.
 *
 * The caller names the type, and nothing makes it true: a missing setting answers undefined. Such a call is an assertion, so
 * its value is checked where a type is needed and not where it comes out: a test sees undefined, a slot that takes undefined
 * gets it, a field or parameter it is stored in holds it (null-slots.ts), and a variable keeps it (untyped-slots.ts).
 * An overload that leaves out its implementation's `false` is the same (`if (value = this.accept(kind, true))`). */

const answers = new WeakMap<ts.Node, boolean>();

/** The names of the program's functions and methods declared so: their calls are worth a question to the checker. */
export function assertingNames(files: readonly ts.SourceFile[]): Set<string> {
  const names = new Set<string>();
  for (const file of files) ts.walkPreorder(file, (node) => {
    if (ts.isFunctionLike(node) && (node as ts.SignatureDeclaration).typeParameters && declaresIt(node as ts.SignatureDeclaration)) {
      const { name } = node as ts.MethodDeclaration;
      if (name && ts.isIdentifier(name)) names.add(name.text);
    }
    return undefined;
  });
  return names;
}

/** The name a call's function is called by. */
export function calledName(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  return ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
}

/** Whether a declared function's result is a type parameter that no parameter mentions. */
function declaresIt(declaration: ts.SignatureDeclaration): boolean {
  const { type, typeParameters } = declaration;
  if (!type || !typeParameters || !ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName) || type.typeArguments) return false;
  const name = type.typeName.text;
  if (!typeParameters.nodes.some((parameter) => parameter.name.text === name)) return false;
  let mentioned = false;
  for (const parameter of declaration.parameters.nodes) ts.walkPreorder(parameter, (node) => {
    mentioned ||= ts.isIdentifier(node) && node.text === name && ts.isTypeReferenceNode(node.parent);
    return undefined;
  });
  return !mentioned;
}

/** Whether an expression is such a call. */
export function isAssertingCall(lowerer: Lowerer, expr: ts.Node): expr is ts.CallExpression {
  if (!ts.isCallExpression(expr)) return false;
  const signature = lowerer.checker.getResolvedSignature(expr), declaration = signature && lowerer.checker.signatureDeclaration(signature);
  if (!declaration || !ts.isFunctionLike(declaration) || declaration.getSourceFile().isDeclarationFile) return false;
  let known = answers.get(declaration);
  if (known === undefined) answers.set(declaration, known = declaresIt(declaration as ts.SignatureDeclaration) || hidesNothing(lowerer.checker, declaration as ts.SignatureDeclaration));
  return known;
}

/** `accept(kind: Kind, value: true): string;` over `accept(kind: Kind, value?: boolean): boolean | string { ... return false; }`:
 * an overload that leaves out the false, null or undefined its implementation answers with. */
function hidesNothing(checker: ts.TypeChecker, overload: ts.SignatureDeclaration): boolean {
  if ((overload as ts.FunctionDeclaration).body || !overload.name || !(ts.isFunctionDeclaration(overload) || ts.isMethodDeclaration(overload)) || overload.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)) return false;
  const symbol = checker.getSymbolAtLocation(overload.name), body = symbol && checker.declarationsOf(symbol).find((d) => (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) && d.body !== undefined);
  const own = checker.getSignatureFromDeclaration(overload as ts.MethodDeclaration), whole = body && checker.getSignatureFromDeclaration(body as ts.MethodDeclaration);
  if (!own || !whole) return false;
  const nothing = ts.TypeFlags.BooleanLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined, open = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Void | ts.TypeFlags.Never | ts.TypeFlags.Instantiable;
  const parts = (type: ts.Type): readonly ts.Type[] => type.isUnionType() ? ts.constituentTypes(type) : [type];
  const declared = parts(checker.getReturnTypeOfSignature(own));
  return !declared.some((part) => (part.flags & (nothing | open)) !== 0) && parts(checker.getReturnTypeOfSignature(whole)).some((part) => (part.flags & nothing) !== 0);
}
