/* A compiled class dispatches its async methods statically, so one of them cannot override a method or be overridden.
 * On the native page lane a JavaScript class's async method keeps its name and parameters and runs its body in an async
 * arrow instead:
 *
 *   async run(x) { await this.save(x); }   ->   run(x) { return (async () => { await this.save(x); })(); }
 *
 * The method is then an ordinary one that returns a promise, and overrides like one. `this` and `super` are the method's
 * own inside an arrow; a body that reads `arguments` stays as it is, and so does a method whose parameters hold code (an
 * error there rejects the promise of an async method). Lines keep their numbers.
 *
 * In typed source with the untyped fallback, compiled classes have async overrides, except the ones inside functions: those
 * that extend a class are written the same way, the arrow with the method's result type. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "js" | "ts") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

/** Whether a class extends another and stands inside a function. */
const extendsInFunction = (cls: AnyNode): boolean => {
  if (!Array.from((cls.heritageClauses?.nodes ?? []) as Iterable<AnyNode>).some((clause) => clause.token === SyntaxKind.ExtendsKeyword)) return false;
  for (let at = cls.parent; at; at = at.parent) if (functions.has(at.kind)) return true;
  return false;
};
const functions = new Set<number>([SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodDeclaration, SyntaxKind.Constructor, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor]);

/** The file's text with its async methods' bodies moved into arrows, or null when there are none to move. */
export function rewriteAsyncMethodBodies(fileName: string, text: string, parse: Parse, kind: "js" | "ts" = "js"): string | null {
  const typed = kind === "ts";
  if (!/\basync\s+[\w$]+\s*\(/.test(text) || !(typed ? /\bclass\b[^;{]*\bextends\b/ : /\bclass\b/).test(text)) return null;
  const inserts: { at: number; drop: number; text: string }[] = [];
  walkPreorder(parse(fileName, text, kind) as unknown as ts.Node, (n) => {
    const node = n as unknown as AnyNode;
    if (node.kind !== SyntaxKind.MethodDeclaration || !node.body || node.asteriskToken || node.name.kind !== SyntaxKind.Identifier) return undefined;
    if (node.parent?.kind !== SyntaxKind.ClassDeclaration && node.parent?.kind !== SyntaxKind.ClassExpression) return undefined;
    const modifiers = Array.from((node.modifiers?.nodes ?? []) as Iterable<AnyNode>);
    const async = modifiers.find((m) => m.kind === SyntaxKind.AsyncKeyword);
    if (!async || (typed ? modifiers.some((m) => m.kind === SyntaxKind.StaticKeyword || m.kind === SyntaxKind.Decorator) || !extendsInFunction(node.parent) : modifiers.length !== 1)) return undefined;
    const params = Array.from(node.parameters.nodes as Iterable<AnyNode>);
    if (params.some((p) => p.name.kind !== SyntaxKind.Identifier || p.initializer && /[(`.[]/.test(p.initializer.getText())) || /\barguments\b/.test(node.body.getText())) return undefined;
    const body = node.body as AnyNode;
    const result = typed && node.type ? `: ${(node.type.getText() as string).replace(/\s+/g, " ")}` : "";
    inserts.push({ at: async.getStart(), drop: 5, text: "     " }, { at: body.getStart(), drop: 0, text: `{ return (async ()${result} => ` }, { at: body.end, drop: 0, text: ")(); }" });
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
