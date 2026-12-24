// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { hasNoContextualType } from "./contextual-position.js";
import { SyntaxKind } from "./enums.js";
import { forEachChild, isExpression } from "./ast.js";
import type { Node, SourceFile } from "./ast-types.js";
import { ts7Executable } from "./rpc-api.js";
import { Ts7RpcClient } from "./rpc-client.js";
import { spawnTs7Wire } from "./rpc-process.js";
import type { SemanticChecker } from "./semantic-checker.js";
import { Ts7Session } from "./session.js";
import { ts7TestServers } from "./test-servers.js";

// Every kind of position the rule names, in TypeScript and in JavaScript with JSDoc types.
const TYPESCRIPT = `
import * as all from "./other.js";
import { value as renamed } from "./other.js";
export { renamed as again };
interface Shape { size: number; next?: Shape; run?: (n: number) => string }
declare const pair: [number, string];
declare function take(shape: Shape, ...rest: (number | string)[]): Shape;
declare function spread(...all: [Shape, number]): void;
declare const tuple: [Shape, number];
class Base<T> { constructor(public held?: T) {} static of = (n: number) => n; own: Shape = { size: 1 }; get seen() { return this.own; } }
const Named = class extends Base<Shape> { static start: Shape = { size: 2 }; method(at = 1, { size = 3 }: Shape = { size: 4 }) { return at + size; } };
let shape: Shape = { size: 1, next: { size: 2 }, run: (n) => String(n) };
const [first = 7, second] = pair, { size: inner = 5, ...others } = shape;
shape = (take({ size: first }, 1, "a"));
(shape) = renamed ? { size: 1 } : (shape && { size: 2 });
shape ||= { size: 3 }; shape = shape ?? { size: 4 }; shape = (1, { size: 5 });
spread(...tuple); (spread)(...tuple); new Named(...[shape] as const);
const made = new Base({ size: 6 }), member = made.held!.size, element = pair[0];
if (first === inner && !(second in all) || typeof shape === "object") throw new Error(\`no \${first} \${{ size: 1 }.size}\`);
for (let i = 0; i < 3; i++, first - inner) { void (i % 2 ** 1); }
for (const key in shape) delete (shape as any)[key];
for (const item of [shape, { size: 7 }]) switch (item.size) { case (inner | 1): break; default: do { others.next; } while (made instanceof Base); }
while (~first & 1) { (first as number) << 1; -inner; +inner >>> 2; }
async function* flow(this: Shape, n: Shape = { size: 8 }): AsyncGenerator<Shape> { yield { size: 9 }; await take(n); return { size: 10 } as any; }
export default { shape, [\`k\${first}\`]: { size: 11 }, method() { return element; } } satisfies object;
`;
const JAVASCRIPT = `
/** @typedef {{ size: number, next?: Shape }} Shape */
/** @type {Shape} */
let shape = { size: 1 };
shape = /** @type {Shape} */ ({ size: 2, next: ({ size: 3 }) });
const cast = /** @type {(n: number) => Shape} */ ((n) => ({ size: n }));
class Store { constructor() { /** @type {Shape | undefined} */ this.held = undefined; this.held = { size: 4 }; } }
function make(/** @type {Shape} */ at = { size: 5 }) { return (at.size + 1, { size: at.size }); }
module.exports = { shape, cast, Store, make, sum: (shape.size + cast(1).size) * 2 };
`;

function check(checker: SemanticChecker, file: SourceFile): { decided: Map<SyntaxKind, number>; asked: number; typed: number } {
  const decided = new Map<SyntaxKind, number>();
  let asked = 0, typed = 0;
  const visit = (node: Node): void => {
    if (isExpression(node)) {
      const type = checker.getContextualType(node as never);
      if (type !== undefined) typed++;
      if (hasNoContextualType(node)) {
        const parent = node.parent!.kind;
        expect(type, `${file.fileName}: ${node.getText()} in ${SyntaxKind[parent]}`).toBeUndefined();
        decided.set(parent, (decided.get(parent) ?? 0) + 1);
      } else asked++;
    }
    forEachChild(node, visit);
  };
  visit(file);
  return { decided, asked, typed };
}

const servers = [{ name: "the default checker", executable: ts7Executable() }, ...ts7TestServers()]
  .filter((server, i, all) => all.findIndex((other) => other.executable === server.executable) === i);

for (const server of servers)
  test(`a position the rule decides has no contextual type in the checker (${server.name})`, () => {
    const dir = mkdtempSync(join(process.platform === "win32" ? tmpdir() : "/tmp", "scriptc-contextual-"));
    const path = (name: string) => join(dir, name).replaceAll("\\", "/");
    writeFileSync(join(dir, "main.ts"), TYPESCRIPT);
    writeFileSync(join(dir, "old.js"), JAVASCRIPT);
    writeFileSync(join(dir, "other.ts"), "export const value: number = 1;\n");
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, target: "esnext", module: "esnext", allowJs: true, checkJs: true, noEmit: true, types: [] }, files: ["main.ts", "old.js", "other.ts"] }));
    const session = new Ts7Session(new Ts7RpcClient(spawnTs7Wire(server.executable, ["--api", "--cwd", dir])));
    try {
      const project = session.updateSnapshot({ openProjects: [path("tsconfig.json")] }).getProjects()[0]!;
      const typescript = check(project.checker, project.program.getSourceFile(path("main.ts"))!);
      const javascript = check(project.checker, project.program.getSourceFile(path("old.js"))!);
      for (const kind of [
        SyntaxKind.PropertyAccessExpression, SyntaxKind.ElementAccessExpression, SyntaxKind.PrefixUnaryExpression, SyntaxKind.TypeOfExpression,
        SyntaxKind.VoidExpression, SyntaxKind.DeleteExpression, SyntaxKind.ExpressionStatement, SyntaxKind.IfStatement, SyntaxKind.DoStatement,
        SyntaxKind.WhileStatement, SyntaxKind.ForStatement, SyntaxKind.ForInStatement, SyntaxKind.ForOfStatement, SyntaxKind.SwitchStatement,
        SyntaxKind.CaseClause, SyntaxKind.ThrowStatement, SyntaxKind.FunctionDeclaration, SyntaxKind.MethodDeclaration, SyntaxKind.ClassDeclaration,
        SyntaxKind.ImportSpecifier, SyntaxKind.ExportSpecifier, SyntaxKind.VariableDeclaration, SyntaxKind.Parameter, SyntaxKind.PropertyDeclaration,
        SyntaxKind.BindingElement, SyntaxKind.CallExpression, SyntaxKind.NewExpression, SyntaxKind.BinaryExpression, SyntaxKind.ConditionalExpression,
      ]) expect(typescript.decided.get(kind) ?? 0, SyntaxKind[kind]).toBeGreaterThan(0);
      expect(javascript.decided.size).toBeGreaterThan(5);
      // What it leaves to the checker holds every type the checker gave.
      expect(typescript.typed).toBeGreaterThan(30);
      expect(javascript.typed).toBeGreaterThan(5);
    } finally {
      session.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
