import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import type { Lowerer } from "./lowerer.js";

/* experimentalTsUntyped: two classes of one name and one structure in two modules (`class Decoration` in model.ts and in
 * decoration.ts). The program makes instances of one, and the other is only a type that they are given for. That type is the
 * first class. */

/** Whether an identifier names a class as a value: `new C`, `extends C`, `instanceof C`, not a type, an import or an export. */
function isValueUse(node: ts.Identifier): boolean {
  let at: ts.Node = node;
  while (ts.isPropertyAccessExpression(at.parent) && at.parent.name === at) at = at.parent;
  const parent = at.parent;
  if (ts.isTypeNode(parent) && !ts.isExpressionWithTypeArguments(parent) || ts.isQualifiedName(parent)) return false;
  if (ts.isExpressionWithTypeArguments(parent)) return ts.isHeritageClause(parent.parent) && parent.parent.token === ts.SyntaxKind.ExtendsKeyword && !ts.isInterfaceDeclaration(parent.parent.parent);
  return !(ts.isClassDeclaration(parent) && parent.name === at) && !ts.isImportSpecifier(parent) && !ts.isExportSpecifier(parent) && !ts.isImportClause(parent);
}

function scan(lowerer: Lowerer): Map<ts.Node, ts.ClassDeclaration> {
  const { checker } = lowerer, byName = new Map<string, ts.ClassDeclaration[]>(), twins = new Map<ts.Node, ts.ClassDeclaration>();
  const files = lowerer.program.getSourceFiles().filter((file) => !file.isDeclarationFile && !isJsSourceFile(file));
  for (const file of files) for (const statement of file.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name || statement.typeParameters) continue;
    const known = byName.get(statement.name.text);
    if (known) known.push(statement); else byName.set(statement.name.text, [statement]);
  }
  for (const [name, classes] of byName) if (classes.length < 2) byName.delete(name);
  if (byName.size === 0) return twins;
  const values = new Set<ts.Node>();
  for (const file of files) ts.walkPreorder(file, (node) => {
    if (!ts.isIdentifier(node) || !byName.has(node.text) || !isValueUse(node)) return undefined;
    const symbol = lowerer.resolveValueSymbol(node), declaration = symbol && checker.valueDeclarationOf(symbol);
    if (declaration) values.add(declaration);
    return undefined;
  });
  for (const classes of byName.values()) {
    const made = classes.filter((decl) => values.has(decl));
    for (const decl of classes) {
      if (values.has(decl)) continue;
      const own = checker.getTypeAtLocation(decl.name!);
      const same = made.filter((other) => {
        const type = checker.getTypeAtLocation(other.name!);
        return checker.isTypeAssignableTo(type, own) && checker.isTypeAssignableTo(own, type);
      });
      if (same.length === 1) twins.set(decl, same[0]!);
    }
  }
  return twins;
}

const tables = new WeakMap<Lowerer, Map<ts.Node, ts.ClassDeclaration>>();
/** The class whose instances a class declaration's type stands for: itself, or its twin. */
export function instancesOf(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): ts.ClassLikeDeclaration {
  let table = tables.get(lowerer);
  if (!table) tables.set(lowerer, table = scan(lowerer));
  return table.get(decl) ?? decl;
}

const extended = new WeakMap<Lowerer, Set<ts.Node>>(), described = new WeakMap<ts.Node, boolean>();

/** The class declarations that something extends. */
function extendedClasses(lowerer: Lowerer): Set<ts.Node> {
  let bases = extended.get(lowerer);
  if (bases) return bases;
  extended.set(lowerer, bases = new Set());
  for (const file of lowerer.program.getSourceFiles()) if (!file.isDeclarationFile) ts.walkPreorder(file, (node) => {
    if (!ts.isHeritageClause(node) || node.token !== ts.SyntaxKind.ExtendsKeyword || ts.isInterfaceDeclaration(node.parent)) return undefined;
    for (const { expression } of node.types) {
      const symbol = ts.isIdentifier(expression) ? lowerer.resolveValueSymbol(expression) : undefined, base = symbol && lowerer.checker.valueDeclarationOf(symbol);
      if (base) bases!.add(base);
    }
    return undefined;
  });
  return bases;
}

const modified = (node: ts.Node, ...kinds: ts.SyntaxKind[]): boolean => (node as ts.ClassLikeDeclaration).modifiers?.some((m) => kinds.includes(m.kind)) === true;
const HIDDEN = [ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword];

/** Whether a class holds public data only: fields, and a constructor whose parameters are public. */
function publicDataOnly(decl: ts.ClassLikeDeclaration): boolean {
  return !decl.heritageClauses && !decl.typeParameters && decl.members.every((m) => modified(m, ts.SyntaxKind.StaticKeyword) ||
    ts.isPropertyDeclaration(m) && !modified(m, ...HIDDEN) && !ts.isPrivateIdentifier(m.name) ||
    ts.isConstructorDeclaration(m) && m.parameters.every((p) => !modified(p, ...HIDDEN)));
}

const asserted = new WeakMap<Lowerer, Set<ts.Node>>();
/** `class ReplyMessage { readonly type = Kind.Reply; constructor(readonly seq: string, readonly res: unknown) {} }`, with
 * `this.handle(message as Message)` where `message` is unknown and Message a union of such classes: what a worker posts arrives
 * as a plain object with the same fields, and the program also makes instances. Only for a class with nothing but public data
 * that nothing extends; its type is untyped, so both are read by name. */
export function takesPlainObjects(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): boolean {
  let found = asserted.get(lowerer);
  if (!found) {
    asserted.set(lowerer, found = new Set());
    const { checker } = lowerer, open = ts.TypeFlags.Any | ts.TypeFlags.Unknown;
    // (A variable's declared type: after `if (!message) return`, the checker says `{}` for unknown.)
    const declared = (node: ts.Expression): ts.Type => {
      const symbol = ts.isIdentifier(node) ? checker.getSymbolAtLocation(node) : undefined;
      return symbol && (symbol.flags & ts.SymbolFlags.Variable) !== 0 ? checker.getTypeOfSymbol(symbol) : checker.getTypeAtLocation(node);
    };
    for (const file of lowerer.program.getSourceFiles()) if (!file.isDeclarationFile && !isJsSourceFile(file)) ts.walkPreorder(file, (node) => {
      if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node) || (declared(node.expression).flags & open) === 0) return undefined;
      const type = checker.getTypeAtLocation(node);
      for (const part of type.isUnionType() ? ts.constituentTypes(type) : [type]) {
        const symbol = part.getSymbol(), declaration = symbol && (symbol.flags & ts.SymbolFlags.Class) !== 0 ? checker.valueDeclarationOf(symbol) : undefined;
        if (declaration && (ts.isClassDeclaration(declaration) || ts.isClassExpression(declaration)) && !declaration.getSourceFile().isDeclarationFile &&
            checker.getConstructSignatures(part).length === 0 && publicDataOnly(declaration)) found!.add(declaration);
      }
      return undefined;
    });
    if (found.size > 0) for (const base of extendedClasses(lowerer)) found.delete(base);
  }
  return found.has(decl);
}
/** `abstract class Options { static default = { weak: false }; constructor(readonly weak: boolean) {} }` that nothing extends:
 * no value of the type is an instance, and the program passes literals for it. Only for a class with nothing but public
 * data, which a literal can have, and abstract members, which it must (`abstract class Host { static setChannel(...) {...};
 * abstract $request(method: string): Promise<unknown> }`, given a literal or a Proxy). */
export function hasNoInstances(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): boolean {
  const known = described.get(decl);
  if (known !== undefined) return known;
  const has = (node: ts.Node, ...kinds: ts.SyntaxKind[]): boolean => (node as ts.ClassLikeDeclaration).modifiers?.some((m) => kinds.includes(m.kind)) === true;
  const hidden = [ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword], data = (m: ts.Node): boolean => has(m, ts.SyntaxKind.StaticKeyword) ||
    ts.isPropertyDeclaration(m) && !has(m, ...hidden) && !ts.isPrivateIdentifier(m.name) ||
    ts.isConstructorDeclaration(m) && m.parameters.every((p) => !has(p, ...hidden)) ||
    has(m, ts.SyntaxKind.AbstractKeyword) && !has(m, ...hidden) && m.name !== undefined && !ts.isPrivateIdentifier(m.name);
  let answer = has(decl, ts.SyntaxKind.AbstractKeyword) && !decl.heritageClauses && !decl.typeParameters && decl.members.every(data);
  if (answer) answer = !extendedClasses(lowerer).has(decl);
  described.set(decl, answer);
  return answer;
}
