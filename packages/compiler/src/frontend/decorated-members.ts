/* Method and accessor decorators in JavaScript that TypeScript or a bundler emitted: a call on the class's prototype after the
 * class, which replaces the member with the descriptor the decorators answer.
 *
 *   class F { get on() { return make(this); } }
 *   __decorateClass([memoize], F.prototype, "on", 1);          (esbuild; TypeScript writes __decorate([...], F.prototype, "on", null))
 *
 * A compiled class calls its members directly, so a member replaced on the prototype would go on running undecorated. The
 * member forwards to the decorated descriptor instead, and the undecorated one keeps its body under a name of its own:
 *
 *   class F { get $undecorated$F$on$k3() { return make(this); }  get on() { return $decorated0.get.call(this); } }
 *   const $decorated0 = ((target, key, d) => { ... })(F.prototype, "on", { get: function () { return this.$undecorated$F$on$k3; }, ... });
 *
 * Every line keeps its number. A static member's decorators and a property's stay as written. */
import { createHash } from "node:crypto";
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";

type Parse = (fileName: string, source: string, kind: "ts" | "tsx" | "js" | "jsx") => ts.SourceFile;
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
interface Edit { start: number; end: number; text: string }

const list = (nodes: { readonly nodes: readonly AnyNode[] } | undefined): AnyNode[] => [...(nodes?.nodes ?? [])];
const isStatic = (member: AnyNode): boolean => list(member.modifiers).some((m) => m.kind === SyntaxKind.StaticKeyword);

/** `helper([...], Class.prototype, "name", 1 | null)`, the statement that decorates a method or an accessor. */
function decoratedMember(statement: AnyNode): { className: string; key: string; decorators: string } | null {
  const call = statement.kind === SyntaxKind.ExpressionStatement ? statement.expression as AnyNode : null;
  if (call?.kind !== SyntaxKind.CallExpression || !/^__decorate(Class)?\d*$/.test((call.expression as AnyNode).getText())) return null;
  const [decorators, target, key, kind, ...rest] = list(call.arguments);
  if (decorators?.kind !== SyntaxKind.ArrayLiteralExpression || target?.kind !== SyntaxKind.PropertyAccessExpression || key?.kind !== SyntaxKind.StringLiteral ||
      rest.length > 0 || kind === undefined || !["1", "null"].includes(kind.getText())) return null;
  const owner = target.expression as AnyNode;
  if (owner.kind !== SyntaxKind.Identifier || (target.name as AnyNode).getText() !== "prototype") return null;
  const name = (key as unknown as { text: string }).text;
  return /^[A-Za-z_$][\w$]*$/.test(name) ? { className: owner.getText(), key: name, decorators: decorators.getText() } : null;
}

/** The file's text with its decorated members rewritten, or null when it has none. */
export function rewriteDecoratedMembers(fileName: string, text: string, parse: Parse): string | null {
  if (!/\b__decorate(Class)?\d*\(\s*\[/.test(text)) return null;
  const file = parse(fileName, text, /x$/.test(fileName) ? "jsx" : "js") as unknown as AnyNode;
  const unique = createHash("sha256").update(fileName).digest("hex").slice(0, 4);
  const edits: Edit[] = [];
  let made = 0;
  const visit = (statements: AnyNode[]): void => {
    const classes = new Map<string, AnyNode>();
    for (const statement of statements) if (statement.kind === SyntaxKind.ClassDeclaration && statement.name) classes.set((statement.name as AnyNode).getText(), statement);
    if (classes.size === 0) return;
    for (const statement of statements) {
      const found = decoratedMember(statement);
      const cls = found ? classes.get(found.className) : undefined;
      if (!found || !cls) continue;
      const members = list(cls.members).filter((m) => !isStatic(m) && (m.name as AnyNode | undefined)?.getText() === found.key &&
        [SyntaxKind.MethodDeclaration, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor].includes(m.kind));
      if (members.length === 0 || members.length !== new Set(members.map((m) => m.kind)).size) continue;
      const kept = `$undecorated$${found.className}$${found.key}$${unique}`, descriptor = `$decorated${made++}`;
      const fields: string[] = [], forwards: string[] = [];
      for (const member of members) {
        const name = member.name as AnyNode;
        edits.push({ start: name.getStart(), end: name.end, text: kept });
        if (member.kind === SyntaxKind.MethodDeclaration) {
          fields.push(`value: function (...args) { return this.${kept}(...args); }, writable: true`);
          forwards.push(`${found.key}(...args) { return ${descriptor}.value.apply(this, args); }`);
        } else if (member.kind === SyntaxKind.GetAccessor) {
          fields.push(`get: function () { return this.${kept}; }`);
          forwards.push(`get ${found.key}() { return ${descriptor}.get.call(this); }`);
        } else {
          fields.push(`set: function (value) { this.${kept} = value; }`);
          forwards.push(`set ${found.key}(value) { ${descriptor}.set.call(this, value); }`);
        }
      }
      edits.push({ start: cls.end - 1, end: cls.end - 1, text: ` ${forwards.join(" ")} ` });
      const lines = text.slice(statement.getStart(), statement.end).split("\n").length - found.decorators.split("\n").length;
      edits.push({ start: statement.getStart(), end: statement.end, text: `const ${descriptor} = ((target, key, d) => { for (const decorate of ${found.decorators}.reverse()) if (decorate) d = decorate(target, key, d) || d; return d; })` +
        `(${found.className}.prototype, "${found.key}", { ${fields.join(", ")}, enumerable: false, configurable: true });${"\n".repeat(Math.max(0, lines))}` });
    }
  };
  walkPreorder(file as unknown as ts.SourceFile, (node) => {
    const statements = (node as unknown as AnyNode).statements;
    if (statements) visit(list(statements));
    return undefined;
  });
  if (edits.length === 0) return null;
  const order = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.start - b.e.start || a.i - b.i);
  let out = "", at = 0;
  for (const { e } of order) { out += text.slice(at, e.start) + e.text; at = e.end; }
  return out + text.slice(at);
}
