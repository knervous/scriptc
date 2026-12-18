import type { IrType } from "../../ir/ir.js";
import { nativePageWithoutEngine, nodeBuiltinsNativeOn } from "../browser-target.js";
import { canonicalBuiltinModule } from "../program.js";
import * as ts from "../ts7/adapter.js";

type ImportContext = { dynamic: boolean; checker: ts.TypeChecker };

/** The specifier of an `import(...)` call: its string literal, or the literal a `const` holds when that is a Node
 * builtin. Code both Node and a bundler take hides a builtin from the bundler that way (`const fs = "node:fs/promises";
 * await import(fs)`); any other computed name has no module in the graph, so it stays refused. */
export function importCallSpecifier(lowerer: ImportContext, call: ts.CallExpression): ts.StringLiteralLike | null {
  const arg = call.arguments.nodes[0];
  if (arg === undefined || ts.isStringLiteralLike(arg)) return arg ?? null;
  if (!ts.isIdentifier(arg) || !importsBuiltinsNatively(lowerer.dynamic)) return null;
  const symbol = lowerer.checker.getSymbolAtLocation(arg);
  const decl = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
  if (!decl || !ts.isVariableDeclaration(decl) || !ts.isVariableDeclarationList(decl.parent) || (decl.parent.flags & ts.NodeFlags.Const) === 0) return null;
  const init = decl.initializer;
  return init !== undefined && ts.isStringLiteralLike(init) && canonicalBuiltinModule(init.text) !== null ? init : null;
}

/** Whether `import()` of a Node builtin is the compiler's own library here: a static program, and a native page program
 * whose builtins are native. */
export const importsBuiltinsNatively = (dynamic: boolean): boolean => !dynamic || (nativePageWithoutEngine() && nodeBuiltinsNativeOn());

/** The builtin an expression imports (`import("node:fs")`, awaited or not), with the namespace type it gives. */
export function builtinImportCall(
  lowerer: ImportContext,
  expr: ts.Expression,
): { module: string; awaited: boolean; type: IrType } | null {
  if (!importsBuiltinsNatively(lowerer.dynamic)) return null;
  let e = expr, awaited = false;
  while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isAsExpression(e) || ts.isTypeAssertion(e) || ts.isNonNullExpression(e)) {
    awaited ||= ts.isAwaitExpression(e);
    e = e.expression;
  }
  if (!ts.isCallExpression(e) || e.expression.kind !== ts.SyntaxKind.ImportKeyword || e.arguments.nodes.length !== 1) return null;
  const spec = importCallSpecifier(lowerer, e);
  const module = spec ? canonicalBuiltinModule(spec.text) : null;
  if (module === null) return null;
  const ns: IrType = { kind: "moduleNs", moduleId: `builtin:${module}` };
  return { module, awaited, type: awaited ? ns : { kind: "promise", inner: ns } };
}
