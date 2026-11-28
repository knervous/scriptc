// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "./ts7/adapter.js";
import {
  isNodeGlobal,
  isBuiltinMemberImport,
  isBuiltinNamespaceImport,
  staticForkString,
} from "./fork-target.js";
import { canonicalBuiltinModule } from "./builtin-modules.js";
import { resolveWorkerEntrySource } from "./resolve.js";

function strip(expression: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isTypeAssertion(expression) ||
    ts.isNonNullExpression(expression)
  )
    expression = expression.expression;
  return expression;
}

function firstDeclaration(program: ts.Program, expression: ts.Expression): ts.Node | undefined {
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(expression);
  return symbol ? checker.declarationsOf(symbol)[0] : undefined;
}

function constVariable(declaration: ts.Node | undefined): declaration is ts.VariableDeclaration {
  return (
    declaration !== undefined &&
    ts.isVariableDeclaration(declaration) &&
    ts.isVariableDeclarationList(declaration.parent) &&
    (declaration.parent.flags & ts.NodeFlags.Const) !== 0 &&
    declaration.initializer !== undefined
  );
}

function workerNamespace(program: ts.Program, expression: ts.Expression): boolean {
  expression = strip(expression);
  if (
    ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === "require" &&
    isNodeGlobal(program, expression.expression) &&
    expression.arguments.length === 1 &&
    ts.isStringLiteralLike(expression.arguments[0]!)
  )
    return canonicalBuiltinModule(expression.arguments[0]!.text) === "worker_threads";
  if (!ts.isIdentifier(expression)) return false;
  if (isBuiltinNamespaceImport(program, expression, "worker_threads")) return true;
  const declaration = firstDeclaration(program, expression);
  return (
    constVariable(declaration) &&
    ts.isCallExpression(declaration.initializer!) &&
    workerNamespace(program, declaration.initializer!)
  );
}

/** Share constructor provenance between root discovery and lowering. Local
 * classes and shadowed require functions must never add native worker roots. */
export function isWorkerConstructor(program: ts.Program, expression: ts.Expression): boolean {
  expression = strip(expression);
  if (ts.isPropertyAccessExpression(expression))
    return expression.name.text === "Worker" && workerNamespace(program, expression.expression);
  if (!ts.isIdentifier(expression)) return false;
  if (isBuiltinMemberImport(program, expression, "worker_threads", "Worker")) return true;
  const declaration = firstDeclaration(program, expression);
  if (declaration && ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent)) {
    const variable = declaration.parent.parent;
    const member = declaration.propertyName ?? declaration.name;
    return (
      ts.isIdentifier(member) &&
      member.text === "Worker" &&
      constVariable(variable) &&
      workerNamespace(program, variable.initializer!)
    );
  }
  return (
    constVariable(declaration) &&
    ts.isPropertyAccessExpression(declaration.initializer!) &&
    isWorkerConstructor(program, declaration.initializer!)
  );
}

/** The absolute path a Worker filename names at build time: `__filename`, a
 * file URL (`new URL(import.meta.url)`, `new URL("./w.ts", import.meta.url)`)
 * or an absolute path, through the fork-target string evaluator. Null for a
 * computed or cwd-relative entry. */
export function workerModulePath(program: ts.Program, expression: ts.Expression): string | null {
  const current = strip(expression);
  if (ts.isIdentifier(current) && current.text === "__filename" && isNodeGlobal(program, current))
    return resolve(current.getSourceFile().fileName);
  const value = staticForkString(program, current);
  if (value === null) return null;
  try {
    if (value.startsWith("file:")) return fileURLToPath(value);
    // Relative string filenames are resolved against the invocation's cwd in
    // Node. Only absolute paths and source-relative URLs fix the build graph.
    return isAbsolute(value) ? resolve(value) : null;
  } catch {
    return null;
  }
}

/** The compiled source behind a worker entry path (see
 * resolveWorkerEntrySource). An unresolvable path stays as spelled, so
 * program loading reports the missing file. */
export function workerSourcePath(path: string): string {
  return resolveWorkerEntrySource(path) ?? path;
}

/** Source-order Worker entry sources the supplied files construct,
 * deduplicated. Only entries the build can resolve statically become roots;
 * lowering refuses the rest by name. */
export function workerTargetPaths(program: ts.Program, files: readonly ts.SourceFile[]): string[] {
  const targets = new Set<string>();
  for (const source of files) {
    if (source.isDeclarationFile || source.fileName.endsWith(".json")) continue;
    // A constructor spelled Worker appears in the text of every file that can
    // construct one; skipping the rest keeps symbol queries out of programs
    // without workers.
    if (!source.text.includes("Worker")) continue;
    ts.walkPreorder(source, (node) => {
      if (!ts.isNewExpression(node)) return undefined;
      const first = node.arguments?.[0];
      if (first === undefined || !isWorkerConstructor(program, node.expression)) return undefined;
      const path = workerModulePath(program, first);
      if (path !== null) targets.add(workerSourcePath(path));
      return undefined;
    });
  }
  return [...targets];
}
