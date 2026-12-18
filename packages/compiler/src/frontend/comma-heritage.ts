/* esbuild's output for a decorated subclass names the base class through a comma list in the `extends` clause, assigning
 * the decorator lists on the way (@dnd-kit's packages, and any TypeScript that esbuild compiles with decorators):
 *
 *   var Position = class extends (_a = import_state.ValueHistory, _delta_dec = [derived], _a) { ... };
 *   _init = __decoratorStart(_a);
 *   __decorateElement(_init, 2, "delta", _delta_dec, Position);
 *
 * The compiler resolves a base it can name (an identifier or a member read), not a comma list, so the class was refused
 * and the assignments were lost with it. Such a statement is rewritten so the assignments run first, as they do when the
 * class evaluates (its heritage is the first thing the statement evaluates), and the class names its base directly:
 *
 *   _a = import_state.ValueHistory, _delta_dec = [derived]; var Position = class extends import_state.ValueHistory { ... };
 *
 * Only for a class declaration, or a class expression that is the initializer of a statement's first variable (esbuild
 * writes both: `class Draggable extends (_a = Entity, _a) {` from 0.28), where the list ends in a variable
 * that an earlier operand of the list assigns a plain read (an identifier or a chain of member names), or ends in such a
 * read itself, and no later operand assigns that variable or the read's first name. The read runs twice, which a plain
 * read allows. A list written over several lines is left alone, so lines keep their numbers. */
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "js") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

const list = (nodes: { readonly nodes: readonly AnyNode[] } | undefined): AnyNode[] => nodes ? [...nodes.nodes] : [];

const unwrap = (node: AnyNode): AnyNode => {
  while (node.kind === SyntaxKind.ParenthesizedExpression) node = node.expression as AnyNode;
  return node;
};

/** The operands of a comma list, in order; a single operand when `node` is not one. */
function operands(node: AnyNode): AnyNode[] {
  node = unwrap(node);
  if (node.kind === SyntaxKind.BinaryExpression && node.operatorToken.kind === SyntaxKind.CommaToken) {
    return [...operands(node.left as AnyNode), ...operands(node.right as AnyNode)];
  }
  return [node];
}

/** The first name of a plain read (`a` of `a.b.c`), or null when `node` is not an identifier or a chain of member names. */
function plainReadRoot(node: AnyNode): string | null {
  node = unwrap(node);
  while (node.kind === SyntaxKind.PropertyAccessExpression && !node.questionDotToken && node.name.kind === SyntaxKind.Identifier) {
    node = unwrap(node.expression as AnyNode);
  }
  return node.kind === SyntaxKind.Identifier ? node.getText() : null;
}

/** The identifier an operand assigns with `=`, or null. */
function assignedName(node: AnyNode): string | null {
  return node.kind === SyntaxKind.BinaryExpression && node.operatorToken.kind === SyntaxKind.EqualsToken &&
    unwrap(node.left as AnyNode).kind === SyntaxKind.Identifier ? unwrap(node.left as AnyNode).getText() : null;
}

/** The file's text with such statements rewritten, or null when it has none. */
export function rewriteCommaHeritage(fileName: string, text: string, parse: Parse): string | null {
  if (!/\bextends\s*\(/.test(text)) return null;
  const file = parse(fileName, text, "js") as unknown as AnyNode;
  const edits: { start: number; end: number; text: string }[] = [];
  walkPreorder(file as unknown as ts.Node, (n) => {
    const cls = n as unknown as AnyNode;
    if (cls.kind !== SyntaxKind.ClassExpression && cls.kind !== SyntaxKind.ClassDeclaration) return undefined;
    const clause = list(cls.heritageClauses).find((c) => c.token === SyntaxKind.ExtendsKeyword);
    const heritage = clause ? list(clause.types)[0]?.expression as AnyNode | undefined : undefined;
    if (!heritage || heritage.kind !== SyntaxKind.ParenthesizedExpression) return undefined;
    const ops = operands(heritage);
    if (ops.length < 2 || /\n/.test(heritage.getText())) return undefined;
    // A class declaration is its own statement (esbuild 0.28 writes `class Draggable extends (_a = Entity, _a) {`); a class
    // expression must be the first variable's initializer of a statement. Either sits directly in a block, a module or a case.
    let statement: AnyNode | undefined = cls;
    if (cls.kind === SyntaxKind.ClassExpression) {
      const declaration = cls.parent;
      if (declaration?.kind !== SyntaxKind.VariableDeclaration || declaration.initializer !== cls) return undefined;
      const declarations = declaration.parent;
      if (declarations?.kind !== SyntaxKind.VariableDeclarationList || list(declarations.declarations)[0] !== declaration) return undefined;
      statement = declarations.parent;
      if (statement?.kind !== SyntaxKind.VariableStatement) return undefined;
    }
    // The assignments go in front of the statement, which needs a statement list around it (not `if (x) var ...`).
    const holder = statement.parent?.kind;
    if (holder !== SyntaxKind.SourceFile && holder !== SyntaxKind.Block && holder !== SyntaxKind.ModuleBlock &&
        holder !== SyntaxKind.CaseClause && holder !== SyntaxKind.DefaultClause) return undefined;
    const tail = ops[ops.length - 1]!, effects = ops.slice(0, -1);
    let base: AnyNode = tail;
    let from = 0;
    if (tail.kind === SyntaxKind.Identifier) {
      const name = tail.getText();
      const at = effects.map(assignedName).lastIndexOf(name);
      if (at >= 0) {
        base = effects[at]!.right as AnyNode;
        from = at + 1;
      }
    }
    const root = plainReadRoot(base);
    if (root === null) return undefined;
    // A later operand that assigns the variable or the read's first name would change what the class extends.
    const tailName = tail.kind === SyntaxKind.Identifier ? tail.getText() : null;
    if (effects.slice(from).some((e) => {
      const assigned = assignedName(e);
      return assigned !== null && (assigned === root || assigned === tailName);
    })) return undefined;
    const start = statement.getStart();
    edits.push({ start, end: start, text: `${effects.map((e) => e.getText()).join(", ")}; ` });
    edits.push({ start: heritage.getStart(), end: heritage.end, text: unwrap(base).getText() });
    return undefined;
  });
  if (edits.length === 0) return null;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
