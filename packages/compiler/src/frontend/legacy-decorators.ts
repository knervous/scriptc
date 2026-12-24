/* TypeScript's legacy decorators (`"experimentalDecorators": true`) in compiled programs: rewritten into ordinary calls
 * before the checker reads the file, at the points where TypeScript's own emit (`__decorate`, `__param`) runs them.
 * The checker and the lowering then see plain classes and calls. A project without the option keeps standard
 * decorators, which the lowering handles itself.
 *
 *   class Panel { constructor(@ILog private log: ILog, @IStore s: IStore) { ... } }
 *   class Panel { constructor(      private log: ILog,         s: IStore) { ... } } IStore(Panel, undefined, 1); ILog(Panel, undefined, 0);
 *
 * - A constructor parameter's decorators run once the class is defined, last parameter first, with the class, undefined
 *   and the parameter's index. A class expression runs them in a static block at its end, where the class is `this`.
 * - A class's, method's, accessor's or property's own decorators are left as written, for the lowering to take or refuse
 *   as standard decorators.
 *
 * The removed text becomes spaces and the calls go on the line where the class ends, so every line keeps its number.
 *
 * Only on the WasmGC and browser lanes (withSyntaxRewritten): a native build leaves constructor parameter decorators to
 * upstream's lowering (lower-classes.ts), which applies them in `__decorate` order and refuses what it cannot run. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "ts" | "tsx" | "js" | "jsx") => ts.SourceFile;
/** The node fields the rewrite reads, loosely: classes, members, parameters and their modifiers. */
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
interface Edit { start: number; end: number; text: string }

const blank = (text: string): string => text.replace(/[^\n\r]/g, " ");
const decoratorsOf = (n: AnyNode): AnyNode[] => Array.from((n.modifiers?.nodes ?? []) as Iterable<AnyNode>).filter((m) => m.kind === SyntaxKind.Decorator);

/** Whether some constructor parameter of the text may have a decorator: false where no `@` can be one, so that a file is not
 * parsed for its JSDoc tags and scoped package names. A parameter's decorator follows its constructor's name, and what
 * stands before it is `(`, `,`, another decorator, a modifier or a comment. */
export function mayDecorateParameter(text: string): boolean {
  // (An escape can spell the name, `\u0063onstructor`.)
  const from = text.includes("\\u") ? 0 : text.indexOf("constructor");
  if (from < 0) return false;
  for (const match of text.slice(from).matchAll(/@[\w$(]/g)) {
    const at = from + match.index, before = text[at - 1];
    // A string that starts with it: `"@scope/package"`.
    if (before === '"' || before === "'" || before === "`") continue;
    const line = text.slice(text.lastIndexOf("\n", at) + 1, at);
    // A comment's tag: the first thing on a line but for the comment's own `*`, or after `/**` or `//` (`// @ts-ignore`).
    if (/^\s*\*+\s*$/.test(line) || /\/(?:\*+|\/+)\s*$/.test(line)) continue;
    return true;
  }
  return false;
}

/** The file's text with its legacy decorators rewritten, or null when it has none (or is not TypeScript). */
export function rewriteLegacyDecorators(fileName: string, text: string, parse: Parse): string | null {
  const ext = /\.(tsx|[cm]?ts)$/.exec(fileName)?.[1];
  if (ext === undefined || /\.d\.[cm]?ts$/.test(fileName) || !mayDecorateParameter(text)) return null;
  const file = parse(fileName, text, ext === "tsx" ? "tsx" : "ts");
  const edits: Edit[] = [];
  walkPreorder(file, (node) => {
    if (node.kind === SyntaxKind.ClassDeclaration || node.kind === SyntaxKind.ClassExpression) rewriteClass(text, node as unknown as AnyNode, edits);
    return undefined;
  });
  if (edits.length === 0) return null;
  // A class inside another ends before it, so edits never overlap; at one place, the first made comes first.
  const order = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.start - b.e.start || a.i - b.i);
  let out = "", at = 0;
  for (const { e } of order) { out += text.slice(at, e.start) + e.text; at = e.end; }
  return out + text.slice(at);
}

function rewriteClass(text: string, cls: AnyNode, edits: Edit[]): void {
  const members = Array.from(cls.members.nodes as Iterable<AnyNode>);
  const name: string | undefined = cls.name?.getText();
  const inStaticBlock = cls.kind === SyntaxKind.ClassExpression || name === undefined;
  const self = inStaticBlock ? "this" : name!;
  const calls: string[] = [];
  const remove = (d: AnyNode): string => {
    edits.push({ start: d.getStart(), end: d.end, text: blank(text.slice(d.getStart(), d.end)) });
    return (d.expression as AnyNode).getText();
  };
  for (const member of members) {
    if (member.kind !== SyntaxKind.Constructor) continue;
    Array.from(member.parameters.nodes as Iterable<AnyNode>).forEach((p, index) => {
      for (const d of decoratorsOf(p)) calls.unshift(`${remove(d)}(${self}, undefined, ${index});`);
    });
  }
  if (calls.length === 0) return;
  if (inStaticBlock) edits.push({ start: cls.end - 1, end: cls.end - 1, text: ` static { ${calls.join(" ")} } ` });
  else edits.push({ start: cls.end, end: cls.end, text: ` ${calls.join(" ")}` });
}
