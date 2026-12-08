/* A compiled class dispatches its async methods statically, so one of them cannot override a method or be overridden.
 * On the native page lane a JavaScript class's async method keeps its name and parameters and runs its body in an async
 * arrow instead:
 *
 *   async run(x) { await this.save(x); }   ->   run(x) { return (async () => { await this.save(x); })(); }
 *
 * The method is then an ordinary one that returns a promise, and overrides like one. `this` and `super` are the method's
 * own inside an arrow; a body that reads `arguments` stays as it is, and so does a method whose parameters hold code (an
 * error there rejects the promise of an async method). Lines keep their numbers. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "js") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

/** The file's text with its async methods' bodies moved into arrows, or null when there are none to move. */
export function rewriteAsyncMethodBodies(fileName: string, text: string, parse: Parse): string | null {
  if (!/\basync\s+[\w$]+\s*\(/.test(text) || !/\bclass\b/.test(text)) return null;
  const inserts: { at: number; drop: number; text: string }[] = [];
  walkPreorder(parse(fileName, text, "js") as unknown as ts.Node, (n) => {
    const node = n as unknown as AnyNode;
    if (node.kind !== SyntaxKind.MethodDeclaration || !node.body || node.asteriskToken || node.name.kind !== SyntaxKind.Identifier) return undefined;
    if (node.parent?.kind !== SyntaxKind.ClassDeclaration && node.parent?.kind !== SyntaxKind.ClassExpression) return undefined;
    const modifiers = Array.from((node.modifiers ?? []) as Iterable<AnyNode>);
    if (modifiers.length !== 1 || modifiers[0]!.kind !== SyntaxKind.AsyncKeyword) return undefined;
    const params = Array.from(node.parameters as Iterable<AnyNode>);
    if (params.some((p) => p.name.kind !== SyntaxKind.Identifier || p.initializer && /[(`.[]/.test(p.initializer.getText())) || /\barguments\b/.test(node.body.getText())) return undefined;
    const body = node.body as AnyNode;
    inserts.push({ at: modifiers[0]!.getStart(), drop: 5, text: "     " }, { at: body.getStart(), drop: 0, text: "{ return (async () => " }, { at: body.end, drop: 0, text: ")(); }" });
    return undefined;
  });
  if (inserts.length === 0) return null;
  let out = "", at = 0;
  for (const edit of inserts.map((e, i) => ({ ...e, i })).sort((a, b) => a.at - b.at || a.i - b.i)) {
    out += text.slice(at, edit.at) + edit.text;
    at = edit.at + edit.drop;
  }
  return out + text.slice(at);
}
