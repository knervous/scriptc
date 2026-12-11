// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Imports TypeScript's emit drops: an import whose names the file never uses as values has no module edge at run time,
 * unless the project keeps imports as written (`verbatimModuleSyntax`, `isolatedModules`) or writes its types into
 * decorator metadata as values (`emitDecoratorMetadata`). Such an import is respelled
 * `import type`, which the checker, the module order and the lowering already erase. The test is by name and
 * scope, as esbuild's is: a name read anywhere outside a type keeps its import, unless a parameter or local of that name
 * hides it there, so a kept import is at worst one tsc would drop. */
import type * as ts from "./ts7/adapter.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "ts" | "tsx" | "js" | "jsx") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; forEachChild?(cb: (n: AnyNode) => void): void; readonly [field: string]: any }

/** The names a function's parameters, a block's statements or a catch clause declare for everything inside the node. */
function localNames(n: AnyNode): string[] {
  const out: string[] = [];
  const bind = (name: AnyNode | undefined): void => {
    if (name?.kind === SyntaxKind.Identifier) out.push(name.getText());
    else if (name !== undefined) name.forEachChild?.((e) => { if (e.kind === SyntaxKind.BindingElement) bind(e.name); });
  };
  for (const p of Array.from((n.parameters ?? []) as Iterable<AnyNode>)) bind(p.name);
  if (n.kind === SyntaxKind.CatchClause) bind(n.variableDeclaration?.name);
  if (n.kind === SyntaxKind.Block) {
    for (const stmt of Array.from(n.statements as Iterable<AnyNode>)) {
      if (stmt.kind === SyntaxKind.VariableStatement) for (const d of Array.from(stmt.declarationList.declarations as Iterable<AnyNode>)) bind(d.name);
      else if (stmt.kind === SyntaxKind.ClassDeclaration) bind(stmt.name);
    }
  }
  return out;
}

/** A name that reads no variable: `x.name`, `{ name: value }`, a class member's or an enum member's own name. */
const namesMember = (n: AnyNode): boolean => n.parent !== undefined && n.parent.name === n && (n.parent.kind === SyntaxKind.PropertyAccessExpression ||
  n.parent.kind === SyntaxKind.PropertyAssignment || n.parent.kind === SyntaxKind.PropertyDeclaration || n.parent.kind === SyntaxKind.MethodDeclaration ||
  n.parent.kind === SyntaxKind.GetAccessor || n.parent.kind === SyntaxKind.SetAccessor || n.parent.kind === SyntaxKind.EnumMember);

/** The file's text with its type-only imports respelled, or null when it has none (or is not TypeScript). */
export function rewriteTypeOnlyImports(fileName: string, text: string, parse: Parse): string | null {
  const ext = /\.(tsx|[cm]?ts)$/.exec(fileName)?.[1];
  if (ext === undefined || /\.d\.[cm]?ts$/.test(fileName) || !/\bimport\b/.test(text)) return null;
  const file = parse(fileName, text, ext === "tsx" ? "tsx" : "ts") as unknown as AnyNode;
  const values = new Set<string>();
  const hidden = new Map<string, number>();
  const visit = (n: AnyNode): void => {
    if (n.kind === SyntaxKind.ImportDeclaration || n.kind === SyntaxKind.InterfaceDeclaration || n.kind === SyntaxKind.TypeAliasDeclaration) return;
    // A type, except a class's `extends C<T>`, whose expression is a value.
    if (n.kind >= SyntaxKind.FirstTypeNode && n.kind <= SyntaxKind.LastTypeNode && n.kind !== SyntaxKind.ExpressionWithTypeArguments) return;
    if (n.kind === SyntaxKind.HeritageClause && n.token === SyntaxKind.ImplementsKeyword) return;
    if (n.kind === SyntaxKind.Identifier) {
      if (!namesMember(n) && !hidden.get(n.getText())) values.add(n.getText());
      return;
    }
    // A parameter's decorators are read outside the function.
    const locals = localNames(n);
    if (locals.length > 0) n.forEachChild?.((c) => { if (c.kind === SyntaxKind.Parameter) for (const m of Array.from((c.modifiers ?? []) as Iterable<AnyNode>)) visit(m); });
    for (const name of locals) hidden.set(name, (hidden.get(name) ?? 0) + 1);
    n.forEachChild?.(visit);
    for (const name of locals) hidden.set(name, hidden.get(name)! - 1);
  };
  file.forEachChild?.(visit);
  const at: number[] = [];
  for (const stmt of Array.from(file.statements as Iterable<AnyNode>)) {
    const clause = stmt.kind === SyntaxKind.ImportDeclaration ? (stmt.importClause as AnyNode | undefined) : undefined;
    if (clause === undefined || clause.phaseModifier !== undefined && clause.phaseModifier !== SyntaxKind.Unknown) continue;
    const bindings = clause.namedBindings as AnyNode | undefined;
    const named = bindings?.kind === SyntaxKind.NamedImports ? Array.from(bindings.elements as Iterable<AnyNode>) : undefined;
    // `import type D, { N }` is not a form, and `import type { type N }` is an error.
    if (clause.name !== undefined && bindings !== undefined || named?.some((e) => e.isTypeOnly) || named?.length === 0) continue;
    const names = clause.name !== undefined ? [clause.name] : named !== undefined ? named.map((e) => e.name) : [bindings!.name];
    if (names.every((n: AnyNode) => !values.has(n.getText()))) at.push(stmt.getStart() + "import".length);
  }
  if (at.length === 0) return null;
  let out = "", from = 0;
  for (const p of at) { out += `${text.slice(from, p)} type`; from = p; }
  return out + text.slice(from);
}
