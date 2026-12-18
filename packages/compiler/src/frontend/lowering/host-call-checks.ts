/* Build-time checks of host methods a native host serves only for some arguments (CompileBaseOptions.hostCallChecks):
 * a native page program (`--browser` on the LLVM lane) has no JavaScript engine, so a method that takes JavaScript
 * source (Electron's `executeJavaScript`) is served only for the forms its host answers. A call whose first argument is
 * not a string literal of such a form is refused here, at build time, rather than rejected when it runs. */
import { hostCallRefusedDiag } from "../../diagnostics/diagnostic.js";
import { browserTarget, hostCallChecks, llvmLaneTarget } from "../browser-target.js";
import { packageNameOfPath } from "../npm.js";
import { locOf } from "../program.js";
import * as ts from "../ts7/adapter.js";
import { PoisonError, type Lowerer } from "./lowerer.js";

/** Refuses `expr` (SC2020) when it calls a checked host method with a first argument the check does not admit. */
export function checkHostCall(lowerer: Lowerer, expr: ts.CallExpression): void {
  const checks = hostCallChecks();
  if (checks.length === 0 || !browserTarget() || !llvmLaneTarget()) return;
  let callee: ts.Expression = expr.expression;
  while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
  if (!ts.isPropertyAccessExpression(callee)) return;
  const relevant = checks.filter((c) => c.method === callee.name.text);
  if (relevant.length === 0) return;
  const symbol = lowerer.checker.getSymbolAtLocation(callee.name);
  if (symbol === undefined) return;
  const owners = new Set(lowerer.checker.declarationsOf(symbol).map((d) => packageNameOfPath(d.getSourceFile().fileName)));
  for (const check of relevant) {
    if (!owners.has(check.module)) continue;
    const first = expr.arguments.nodes[0];
    const text = first !== undefined && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) ? first.text : null;
    if (text !== null && new RegExp(check.source).test(text)) continue;
    lowerer.pushDiag(hostCallRefusedDiag(expr.getText(), check.message, check.hint, locOf(expr)));
    throw new PoisonError();
  }
}
