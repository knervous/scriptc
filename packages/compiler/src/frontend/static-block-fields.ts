/* TypeScript and esbuild compile a class's static field, under `useDefineForClassFields: false`, into a static block of
 * its own that assigns it:
 *
 *   class Trace { static { this._totals = 0; } stop() { Trace._totals += 1; } }
 *
 * On the native page lane such a block is read as the field it came from (`static _totals = 0;`), which the class then
 * declares. A block that holds anything else stays as it is. Lines keep their numbers.
 *
 * The same compilers put a class with such statics in place as an argument (`register(class A extends B { static { ... } })`).
 * Where that call is a statement of the module, the class moves to a constant before it; the function being called is a
 * plain name, so evaluating the class first changes nothing. So does a class constructed in place by a module's variable
 * (`const reader = new class Reader { static { ... } }()`).
 *
 * A TypeScript namespace compiles to a function, and a class in it may be used by a function above it. A class
 * declaration inside a function whose name appears earlier in its block becomes a constant (`const A = class { }`,
 * which still names itself A), which such a function and its own members capture; a use that runs before the class is an error either way. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "js") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
interface Edit { start: number; end: number; text: string }

const blank = (text: string): string => text.replace(/[^\n\r]/g, " ");

const hasStatics = (cls: AnyNode): boolean => Array.from(cls.members.nodes as Iterable<AnyNode>).some((m) => m.kind === SyntaxKind.ClassStaticBlockDeclaration ||
  m.kind === SyntaxKind.PropertyDeclaration && Array.from((m.modifiers?.nodes ?? []) as Iterable<AnyNode>).some((x) => x.kind === SyntaxKind.StaticKeyword));

/** The file's text with its static fields restored and its argument classes named, or null when it has none. */
export function rewriteStaticBlockFields(fileName: string, text: string, parse: Parse): string | null {
  if (!/\bstatic\s*(?:\{|[\w$]+\s*=)/.test(text) && !/^[ \t]+class\b/m.test(text)) return null;
  const file = parse(fileName, text, "js") as unknown as AnyNode;
  const edits: Edit[] = [];
  walkPreorder(file as unknown as ts.Node, (n) => {
    const node = n as unknown as AnyNode;
    if (node.kind !== SyntaxKind.ClassStaticBlockDeclaration) return undefined;
    const statements = Array.from(node.body.statements.nodes as Iterable<AnyNode>);
    const only = statements.length === 1 && statements[0]!.kind === SyntaxKind.ExpressionStatement ? statements[0]!.expression as AnyNode : null;
    if (only?.kind !== SyntaxKind.BinaryExpression || only.operatorToken.kind !== SyntaxKind.EqualsToken) return undefined;
    const target = only.left as AnyNode;
    if (target.kind !== SyntaxKind.PropertyAccessExpression || target.expression.kind !== SyntaxKind.ThisKeyword || target.name.kind !== SyntaxKind.Identifier) return undefined;
    // Names a static field may not take.
    if (["prototype", "constructor", "name", "length"].includes(target.name.getText())) return undefined;
    // A declared static has a typed slot, which holds nothing until its initializer is done. One that runs code
    // (`static None = new Node()`) keeps its block if an instance of the class could read the field meanwhile.
    const runs = /[(`]|\bnew\b/.test(only.right.getText());
    const readsIt = new RegExp(`\\.${target.name.getText().replace(/\$/g, "\\$")}(?![\\w$])`);
    if (runs && Array.from(node.parent!.members.nodes as Iterable<AnyNode>).some((m) => m.kind !== SyntaxKind.ClassStaticBlockDeclaration &&
      !Array.from((m.modifiers?.nodes ?? []) as Iterable<AnyNode>).some((x) => x.kind === SyntaxKind.StaticKeyword) && readsIt.test(m.getText()))) return undefined;
    const start = node.getStart(), name = target.name.getStart() as number;
    edits.push({ start, end: name, text: `static ${blank(text.slice(start + 7, name))}` });
    edits.push({ start: only.end, end: node.end, text: `;${blank(text.slice(only.end, node.end - 1))}` });
    return undefined;
  });
  walkPreorder(file as unknown as ts.Node, (n) => {
    const node = n as unknown as AnyNode;
    if (node.kind !== SyntaxKind.ClassDeclaration || !node.name || node.parent?.kind !== SyntaxKind.Block) return undefined;
    const start = node.getStart(), name = node.name.getText() as string;
    if (!new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`).test(text.slice(node.parent.getStart(), start))) return undefined;
    const at = node.name.getStart() as number;
    edits.push({ start, end: start, text: `const ${name} = ` }, { start: at, end: at + name.length, text: "" }, { start: node.end, end: node.end, text: ";" });
    return undefined;
  });
  let classes = 0;
  for (const statement of Array.from(file.statements.nodes as Iterable<AnyNode>)) {
    const declared = statement.kind === SyntaxKind.VariableStatement ? Array.from(statement.declarationList.declarations.nodes as Iterable<AnyNode>) : [];
    const made = declared.length === 1 ? declared[0]!.initializer as AnyNode | undefined : undefined;
    if (made?.kind === SyntaxKind.NewExpression && made.expression.kind === SyntaxKind.ClassExpression && hasStatics(made.expression)) {
      const name = `$newClass${classes++}`, start = statement.getStart(), from = made.expression.getStart() as number;
      edits.push({ start, end: from, text: `const ${name} = ` });
      edits.push({ start: made.expression.end, end: made.expression.end, text: `; ${text.slice(start, from)}${name}` });
      continue;
    }
    const call = statement.kind === SyntaxKind.ExpressionStatement ? statement.expression as AnyNode : null;
    if (call?.kind !== SyntaxKind.CallExpression || call.expression.kind !== SyntaxKind.Identifier) continue;
    const args = Array.from(call.arguments.nodes as Iterable<AnyNode>);
    const cls = args[0];
    if (cls?.kind !== SyntaxKind.ClassExpression || !hasStatics(cls)) continue;
    const name = `$argumentClass${classes++}`;
    const start = call.getStart(), from = cls.getStart();
    edits.push({ start, end: from, text: `const ${name} = ${blank(text.slice(start, from)).replace(/[^\n\r]+/g, "")}` });
    edits.push({ start: cls.end, end: cls.end, text: `; ${text.slice(start, from)}${name}` });
  }
  if (edits.length === 0) return null;
  const order = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.start - b.e.start || a.i - b.i);
  let out = "", at = 0;
  for (const { e } of order) { if (e.start < at) return null; out += text.slice(at, e.start) + e.text; at = e.end; }
  return out + text.slice(at);
}
