/* A native page program's `new Worker(new URL("./w.ts", import.meta.url), options?)`: the worker module is a piece of
 * the executable (index.ts buildWorkerPieces), and its constructor is the one a `?worker` import of the same module
 * answers, through the host's page import (`scriptc:page-import`, workers.rs page_import). The page's own `Worker`
 * global stays hidden from the program natively (a decoder that tests `typeof Worker` keeps its main-thread path), so
 * the constructor is not read from it. The arguments are still evaluated, in order, and passed: the URL first. */
import * as ts from "../../ts7/adapter.js";
import { browserTarget, isDomLibFile, llvmLaneTarget } from "../../browser-target.js";
import { locOf } from "../../program.js";
import { JSVAL, STRING, type IrExpr } from "../../../ir/ir.js";
import { isImportMeta } from "../import-meta.js";
import type { Lowerer } from "../lowerer.js";

/** The relative specifier of `new URL("./w.ts", import.meta.url)`, or null. */
function pageWorkerSpecifier(arg: ts.Expression): string | null {
  while (ts.isParenthesizedExpression(arg)) arg = arg.expression;
  if (!ts.isNewExpression(arg) || !ts.isIdentifier(arg.expression) || arg.expression.text !== "URL") return null;
  const [spec, base] = arg.arguments?.nodes ?? [];
  if (spec === undefined || base === undefined || !ts.isStringLiteralLike(spec) || !/^\.{1,2}\//.test(spec.text)) return null;
  if (!ts.isPropertyAccessExpression(base) || base.name.text !== "url" || !isImportMeta(base.expression)) return null;
  return spec.text;
}

export function lowerPageWorkerNew(lowerer: Lowerer, expr: ts.NewExpression): IrExpr | null {
  if (!browserTarget() || !llvmLaneTarget()) return null;
  if (!ts.isIdentifier(expr.expression) || expr.expression.text !== "Worker") return null;
  const symbol = lowerer.checker.getSymbolAtLocation(expr.expression);
  // The lib's Worker (the DOM's), not one the program declares or imports. A package's types may add to its interface
  // (Vite's do: `declare global { interface Worker {} }`).
  const declarations = symbol ? lowerer.checker.declarationsOf(symbol) : [];
  const isLib = (d: ts.Node): boolean => isDomLibFile(d.getSourceFile().fileName) || lowerer.isStdlibFile(d.getSourceFile());
  if (!declarations.some(isLib) || !declarations.every((d) => isLib(d) || ts.isInterfaceDeclaration(d))) return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.length === 0 || args.some(ts.isSpreadElement)) return null;
  const spec = pageWorkerSpecifier(args[0]!);
  if (spec === null) return null;
  const loc = locOf(expr);
  const ctor: IrExpr = {
    kind: "libCall",
    fn: "island.import",
    args: [
      { kind: "strLit", value: "page-worker", type: STRING, loc },
      { kind: "strLit", value: "default", type: STRING, loc },
      { kind: "strLit", value: `${spec}?worker`, type: STRING, loc },
    ],
    type: JSVAL,
    loc,
  };
  return {
    kind: "jsOp",
    op: "construct",
    args: [ctor, ...args.map((argument) => lowerer.jsvalIn(lowerer.lowerExpr(argument), argument))],
    type: JSVAL,
    loc,
  };
}
