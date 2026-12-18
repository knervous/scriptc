import * as ts from "../ts7/adapter.js";
import {
  BOOL,
  type IrExpr,
  type IrStmt,
  type IrType,
  isUnitType,
  type SrcLoc,
  STRING,
  typeEquals,
  UNDEFINED_T,
} from "../../ir/ir.js";
import { nativePageWithoutEngine } from "../browser-target.js";
import { varRef } from "../../ir/build.js";
import { isJsSourceFile, locOf } from "../program.js";
import type { Lowerer } from "./lowerer.js";
import { tryLowerExpression } from "./expressions/try-lower-expression.js";
import { fieldTargetOnValue } from "./lower-exprs.js";
import { fenceSymbolFieldCopy } from "./symbol-fields.js";

/** `Object.assign(target, ...sources)` in TypeScript where every type is known: the target a class instance or a closed
 * record, each source an object literal, a closed record, or an instance of a class without subclasses (a subclass's
 * own fields would be copied too). Every argument is evaluated, then each source's fields are written in order through
 * the target's field or setter. A record's optional field that holds undefined counts as left out (mayBeLeftOut).
 * Null when a source has a field the target lacks. */
export function lowerObjectAssignSources(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  const [targetNode, ...sources] = call.arguments.nodes, loc = locOf(call);
  if (!targetNode || sources.length === 0 || call.arguments.nodes.some(ts.isSpreadElement) || isJsSourceFile(call.getSourceFile())) return null;
  const closed = (type: IrType | undefined): { name: string; type: IrType }[] | null => {
    if (type?.kind === "record") {
      const shape = lowerer.shapes.get(type.shapeId);
      return !shape || shape.tuple || shape.indexValue || shape.fields.some((f) => f.name.startsWith("%")) ? null : shape.fields;
    }
    const info = type?.kind === "object" ? lowerer.classes.get(type.className) : undefined;
    if (!info?.decl || info.def.runtime || info.subclasses.length > 0) return null;
    return [...info.fields].filter(([name]) => !/^[#%]/.test(name)).map(([name, fieldType]) => ({ name, type: fieldType }));
  };
  let bare: ts.Expression = targetNode;
  while (ts.isParenthesizedExpression(bare)) bare = bare.expression;
  const probe = tryLowerExpression(lowerer, targetNode);
  if (ts.isObjectLiteralExpression(bare) || !probe || probe.type.kind !== "object" && (probe.type.kind !== "record" || !closed(probe.type))) return null;
  // Decided before anything is lowered for good: every source's fields have a place on the target.
  const targetType = probe.type;
  for (const source of sources) {
    const from = tryLowerExpression(lowerer, source);
    const fields = closed(from?.type);
    if (!from || !fields) return null;
    fenceSymbolFieldCopy(lowerer, source, from.type);
    for (const field of fields) {
      const to = fieldTargetOnValue(lowerer, targetNode, probe, field.name);
      const wanted = to && lowerer.fieldWriteType(to);
      const unit = unitProperty(lowerer, source, field.name);
      if (!wanted || !fits(lowerer, unit ?? field.type, wanted) && !(from.type.kind === "record" && mayBeLeftOut(lowerer, source, field.name) && present(lowerer, field.type) && fits(lowerer, present(lowerer, field.type)!, wanted))) return null;
    }
  }
  const stmts: IrStmt[] = [];
  const hold = (value: IrExpr, name: string): IrExpr => {
    const local = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
    return varRef(local.id, value.type, loc);
  };
  const target = hold(lowerer.lowerExpr(targetNode), "%assignTarget");
  const held = sources.map((source) => hold(lowerer.lowerExpr(source), "%assignSource"));
  for (const [i, from] of held.entries()) {
    for (const field of closed(from.type)!) {
      const unit = unitProperty(lowerer, sources[i]!, field.name);
      if (unit) {
        const to = fieldTargetOnValue(lowerer, targetNode, target, field.name)!;
        stmts.push(lowerer.fieldSetStmt(to, lowerer.coerceToExpected({ kind: "unitLit", unit: unit.kind === "nullT" ? "null" : "undefined", type: unit, loc }, lowerer.fieldWriteType(to)), loc, call));
        continue;
      }
      const read: IrExpr = from.type.kind === "record" ? { kind: "recordGet", obj: from, shapeId: from.type.shapeId, field: field.name, type: field.type, loc }
        : { kind: "fieldGet", obj: from, className: (from.type as IrType & { kind: "object" }).className, field: field.name, type: field.type, loc };
      const value = hold(read, "%assignValue"), to = fieldTargetOnValue(lowerer, targetNode, target, field.name)!;
      const absent = from.type.kind === "record" && field.type.kind === "union" && mayBeLeftOut(lowerer, sources[i]!, field.name) ? lowerer.armTag(field.type.unionId, UNDEFINED_T) : -1;
      const wanted = lowerer.fieldWriteType(to), only = fits(lowerer, field.type, wanted) ? null : present(lowerer, field.type)!;
      const given: IrExpr = only === null ? value : { kind: "unionNarrow", unionId: (field.type as IrType & { kind: "union" }).unionId, tag: lowerer.armTag((field.type as IrType & { kind: "union" }).unionId, only), value, type: only, loc };
      const write = lowerer.fieldSetStmt(to, lowerer.coerceToExpected(given, wanted), loc, call);
      const untypedPresent = absent < 0 && from.type.kind === "record" && mayBeUnset(lowerer, sources[i]!, field) ? untypedFieldPresent(value, loc) : null;
      if (untypedPresent) stmts.push({ kind: "if", cond: untypedPresent, then: [write], else_: null, loc });
      else stmts.push(absent < 0 ? write : { kind: "if", cond: { kind: "unionIsTag", unionId: (field.type as IrType & { kind: "union" }).unionId, tag: absent, negated: true, value, type: BOOL, loc }, then: [write], else_: null, loc });
    }
  }
  return { kind: "seqExpr", stmts, result: target, type: targetType, loc };
}

/** Whether `source` can lack the property: its type declares it optional (`k?: T`). A record does not remember whether an
 * optional field was left out or set to undefined, so undefined counts as left out. `k: T | undefined` is always there. */
export function mayBeLeftOut(lowerer: Lowerer, source: ts.Expression, name: string): boolean {
  const property = lowerer.checker.getPropertyOfType(lowerer.typeOf(source), name);
  return !property || (property.flags & ts.SymbolFlags.Optional) !== 0;
}

/** The same on a native page, where a required number may be missing from the data (backend/llvm/missing-numbers.ts). */
export function mayBeUnset(lowerer: Lowerer, source: ts.Expression, field: { name: string; type: IrType }): boolean {
  return nativePageWithoutEngine() && (field.type.kind === "f64" || mayBeLeftOut(lowerer, source, field.name));
}

/** Whether a field held untyped, as a page value or as a number holds something: its unset slot is undefined, so an explicit
 * undefined counts as left out too. Null for other types. */
export function untypedFieldPresent(value: IrExpr, loc: SrcLoc): IrExpr | null {
  if (value.type.kind === "f64") return { kind: "unary", op: "!", operand: { kind: "libCall", fn: "num.isUndefined", args: [value], type: BOOL, loc }, type: BOOL, loc };
  if (value.type.kind === "dyn") return { kind: "dynTest", test: "undefined", negated: true, value, type: BOOL, loc };
  return value.type.kind !== "jsval" ? null : { kind: "strEq", negated: true, left: { kind: "jsOp", op: "typeof", args: [value], type: STRING, loc },
    right: { kind: "strLit", value: "undefined", type: STRING, loc }, type: BOOL, loc };
}

/** `{ floor: undefined }`, or null: a property of that type alone, whose slot in the record is `null | undefined`. */
function unitProperty(lowerer: Lowerer, source: ts.Expression, name: string): (IrType & { kind: "undefinedT" | "nullT" }) | null {
  const property = lowerer.checker.getPropertyOfType(lowerer.typeOf(source), name), type = property && lowerer.checker.getTypeOfSymbol(property);
  return !type || mayBeLeftOut(lowerer, source, name) ? null : type.flags & ts.TypeFlags.Undefined ? { kind: "undefinedT" } : type.flags & ts.TypeFlags.Null ? { kind: "nullT" } : null;
}

/** The one type an optional field holds when it is there. */
function present(lowerer: Lowerer, type: IrType): IrType | null {
  const rest = type.kind === "union" && lowerer.armTag(type.unionId, UNDEFINED_T) >= 0 ? lowerer.stripUndefinedArm(type) : null;
  return rest === null || rest.kind === "union" || isUnitType(rest) ? null : rest;
}

/** Whether a `from` value goes into a `to` field as it is: no conversion that would copy an object. */
function fits(lowerer: Lowerer, from: IrType, to: IrType): boolean {
  const arms = (type: IrType): readonly IrType[] => (type.kind === "union" ? lowerer.unions.get(type.unionId)!.arms : [type]);
  return typeEquals(from, to) || from.kind === "object" && to.kind === "object" && lowerer.isSubclassOf(from.className, to.className) ||
    to.kind === "union" && arms(from).every((arm) => arms(to).some((held) => typeEquals(arm, held)));
}
