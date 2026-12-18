/* A package that makes its classes with a function may pick the base class when it runs, and declare an empty class on it:
 *
 *   const Parent = params?.Parent ?? Object;
 *   class Definition extends Parent { }
 *   const inst = params?.Parent ? new Definition() : this;
 *
 * Such a class compiles to a struct that holds what its base's constructor returns. With Error as the base, that struct is
 * not an Error: the rest of the program cannot throw, catch or convert it as one. So `new Definition()` constructs the
 * base itself when the base is Error or one of its subclasses, and the class otherwise. The one difference from JavaScript is
 * that such an error's `constructor` is the base.
 *
 * Only for a class declared inside a function, with no members, on a constant of the same block whose value is a choice
 * (`??`, `||` or `? :`), and only when nothing but `new` and Object.defineProperty uses the class. Lines keep their numbers. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "js") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

const list = (nodes: { readonly nodes: readonly AnyNode[] } | undefined): AnyNode[] => nodes ? [...nodes.nodes] : [];

const isChoice = (node: AnyNode | undefined): boolean => {
  while (node?.kind === SyntaxKind.ParenthesizedExpression) node = node.expression as AnyNode;
  return node?.kind === SyntaxKind.ConditionalExpression || node?.kind === SyntaxKind.BinaryExpression &&
    [SyntaxKind.QuestionQuestionToken, SyntaxKind.BarBarToken].includes(node.operatorToken.kind);
};

/** The file's text with such constructions rewritten, or null when it has none. */
export function rewriteComputedErrorBases(fileName: string, text: string, parse: Parse): string | null {
  if (!/\bclass\s+[\w$]+\s+extends\s+[\w$]+\s*\{\s*\}/.test(text)) return null;
  const file = parse(fileName, text, "js") as unknown as AnyNode;
  const edits: { start: number; end: number; text: string }[] = [];
  walkPreorder(file as unknown as ts.Node, (n) => {
    const cls = n as unknown as AnyNode;
    if (cls.kind !== SyntaxKind.ClassDeclaration || !cls.name || list(cls.members).length > 0 || cls.parent?.kind !== SyntaxKind.Block) return undefined;
    const heritage = list(cls.heritageClauses)[0], base = heritage ? list(heritage.types)[0]?.expression as AnyNode | undefined : undefined;
    if (base?.kind !== SyntaxKind.Identifier) return undefined;
    const block = cls.parent, name = cls.name.getText() as string, baseName = base.getText();
    const declared = list(block.statements).filter((s) => s.kind === SyntaxKind.VariableStatement && /^const\b/.test(s.getText()))
      .flatMap((s) => list(s.declarationList.declarations)).find((d) => d.name.kind === SyntaxKind.Identifier && d.name.getText() === baseName);
    if (!declared || !isChoice(declared.initializer)) return undefined;
    const made: AnyNode[] = [];
    let plain = true;
    walkPreorder(block as unknown as ts.Node, (m) => {
      const use = m as unknown as AnyNode;
      if (use.kind !== SyntaxKind.Identifier) return undefined;
      const at = use.parent!, called = use.getText();
      // The base declared again in here (a parameter, another variable): the rewritten text could name that one.
      if (called === baseName && at.name === use && at !== declared && at.kind !== SyntaxKind.PropertyAccessExpression && at.kind !== SyntaxKind.PropertyAssignment) plain = false;
      if (called !== name || use === cls.name || at.kind === SyntaxKind.PropertyAccessExpression && at.name === use) return undefined;
      if (at.kind === SyntaxKind.NewExpression && at.expression === use) made.push(at);
      else if (!(at.kind === SyntaxKind.CallExpression && list(at.arguments)[0] === use && at.expression.getText() === "Object.defineProperty")) plain = false;
      return undefined;
    });
    if (!plain) return undefined;
    for (const made1 of made) {
      const args = list(made1.arguments).map((a) => a.getText()).join(", ");
      // Arguments that hold code of their own would be written twice.
      if (/[{`]|=>|\bfunction\b|\n/.test(args)) continue;
      const start = made1.getStart();
      edits.push({ start, end: start, text: `(${baseName} === Error || ${baseName}?.prototype instanceof Error ? new ${baseName}(${args}) : ` }, { start: made1.end, end: made1.end, text: ")" });
    }
    return undefined;
  });
  if (edits.length === 0) return null;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
