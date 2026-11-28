/* `Symbol.metadata`, the key under which standard decorators publish a class's metadata. Engines without decorators
 * (Node 24 among them) have no such property, and code that uses decorators installs it first:
 *
 *   if (!Symbol.metadata) Object.defineProperty(Symbol, "metadata", { configurable: true, writable: true, value: Symbol("Symbol.metadata") });
 *
 * (Babylon.js does exactly this, and TypeScript's emit reads `Symbol.metadata` to decide whether there is metadata.)
 * So the property is one program-wide slot, undefined until that definition (or an assignment) writes it, and every
 * read of `Symbol.metadata` answers the slot. */
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, STRING, type IrExpr, type IrStmt, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { locOf } from "../program.js";
import type { Lowerer } from "./lowerer.js";
import { dynUndefinedExpr } from "./lowerer.js";
import { stdlibGlobalNameOf } from "./surfaces.js";

const VALUE = "%g.%Symbol.metadata", SET = "%g.%Symbol.metadata.set";

function ensureSlot(lowerer: Lowerer): void {
  if (lowerer.globalsList.some((g) => g.id === VALUE)) return;
  lowerer.globalsList.push({ id: VALUE, name: "Symbol.metadata", type: DYN, mutable: true });
  lowerer.globalsList.push({ id: SET, name: "Symbol.metadata.set", type: BOOL, mutable: true });
}

/** `Symbol.metadata` (a read): the slot, or undefined before anything writes it. */
export function lowerSymbolMetadataRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
  if (expr.name.text !== "metadata" || stdlibGlobalNameOf(lowerer, expr.expression) !== "Symbol") return null;
  ensureSlot(lowerer);
  const loc = locOf(expr);
  return { kind: "ternary", cond: varRef(SET, BOOL, loc), then: varRef(VALUE, DYN, loc), else_: dynUndefinedExpr(loc), type: DYN, loc };
}

function write(value: IrExpr, loc: SrcLoc): IrStmt[] {
  return [
    { kind: "assign", localId: VALUE, value, loc },
    { kind: "assign", localId: SET, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
  ];
}

/** `Object.defineProperty(Symbol, "metadata", { ..., value })` as a statement: the slot takes the descriptor's value.
 * An accessor descriptor, or a call whose result is used, declines (the generic path fences it). */
export function lowerSymbolMetadataDefine(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  const [target, key, descriptor] = call.arguments;
  if (!target || !key || !descriptor || call.arguments.length !== 3) return null;
  if (stdlibGlobalNameOf(lowerer, target) !== "Symbol" || !ts.isStringLiteral(key) || key.text !== "metadata") return null;
  if (!ts.isExpressionStatement(call.parent!) || !ts.isObjectLiteralExpression(descriptor)) return null;
  const names = descriptor.properties.map((p) => (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null));
  if (names.some((n) => n === null || n === "get" || n === "set" || n === "__proto__")) return null;
  ensureSlot(lowerer);
  const loc = locOf(call);
  const desc = lowerer.lowerExprExpecting(descriptor, DYN);
  if (desc.type.kind !== "dyn") return null;
  const value: IrExpr = { kind: "dynKeyGet", value: desc, key: { kind: "strLit", value: "value", type: STRING, loc }, type: DYN, loc };
  return { kind: "seqExpr", stmts: write(value, loc), result: dynUndefinedExpr(loc), type: DYN, loc };
}
