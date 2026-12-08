// Keyed access to a CLOSED record through a key whose type is a union of the record's own field names (a UI renderer's
// timeline: `result[key] = ...` with `key` one of "x" | "y" | "rotation" ...; its runtime: `this.resources[counter]++`
// with `counter` one of two counter names): the access dispatches on the key's value over those fields, each field
// read and written as itself. The declared fields may have differing types (`number` beside `number | undefined`).
import * as ts from "../ts7/adapter.js";
import { BOOL, isUnitType, STRING, typeEquals, type IrExpr, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import type { Lowerer } from "./lowerer.js";

/** The field names `keyNode`'s type spells, when it is a string literal or a union of them, every one a declared field
 * of the closed (no index signature, not a tuple) record shape `shapeId`; null otherwise. */
export function literalKeyNames(lowerer: Lowerer, keyNode: ts.Expression, shapeId: string): string[] | null {
  const shape = lowerer.shapes.get(shapeId);
  if (!shape || shape.indexValue || shape.tuple) return null;
  const type = lowerer.typeOf(keyNode);
  // `keyof T` in a generic instance that binds T to a closed record: every field of that record.
  if (type.isIndexType()) {
    const target = type.getTarget(), of = target === undefined ? null : lowerer.mapTypeOf(target);
    const keys = of?.kind === "record" ? lowerer.shapes.get(of.shapeId) : undefined;
    if (!keys || keys.indexValue || keys.tuple || keys.fields.length === 0) return null;
    return keys.fields.every((k) => shape.fields.some((f) => f.name === k.name)) ? keys.fields.map((k) => k.name) : null;
  }
  const names: string[] = [];
  for (const part of ts.constituentTypes(type)) {
    if (!part.isStringLiteralType()) return null;
    const name = String(part.value);
    if (!shape.fields.some((f) => f.name === name)) return null;
    if (!names.includes(name)) names.push(name);
  }
  return names.length > 0 ? names : null;
}

const keyIs = (key: IrExpr, name: string, loc: SrcLoc): IrExpr =>
  ({ kind: "strEq", negated: false, left: { ...key }, right: { kind: "strLit", value: name, type: STRING, loc }, type: BOOL, loc });

/** The read: a choice over the names, each field read and converted to `type` (the last name answers otherwise). */
export function literalKeyRead(lowerer: Lowerer, node: ts.Node, receiver: IrExpr, key: IrExpr, shapeId: string, names: readonly string[], type: IrType, loc: SrcLoc): IrExpr {
  const shape = lowerer.shapes.get(shapeId)!;
  const fieldRead = (name: string): IrExpr => {
    const field = shape.fields.find((f) => f.name === name)!;
    return lowerer.coerceInto(node, { kind: "recordGet", obj: { ...receiver }, shapeId, field: name, type: field.type, loc }, type);
  };
  let result = fieldRead(names[names.length - 1]!);
  for (let i = names.length - 2; i >= 0; i--) {
    result = { kind: "ternary", cond: keyIs(key, names[i]!, loc), then: fieldRead(names[i]!), else_: result, type, loc };
  }
  return result;
}

/** `value` as a field's type. A value read through `keyof T` has the arms of every field: the field takes its own, and
 * another field's throws a TypeError. */
function fieldValue(lowerer: Lowerer, node: ts.Node, value: IrExpr, type: IrType): IrExpr {
  const from = value.type.kind === "union" && !typeEquals(value.type, type) ? lowerer.unions.get(value.type.unionId) : undefined;
  if (!from || value.type.kind !== "union") return lowerer.coerceInto(node, value, type);
  const own = type.kind === "union" ? lowerer.unions.get(type.unionId)?.arms ?? [] : [type];
  if (!own.every((arm) => isUnitType(arm) || from.arms.some((a) => typeEquals(a, arm)))) return lowerer.coerceInto(node, value, type);
  const loc = value.loc;
  const others = new Set(from.arms.flatMap((arm, tag) => own.some((a) => typeEquals(a, arm)) ? [] : [tag]));
  const helper = type.kind === "union" ? lowerer.unionRetagHelper(value.type.unionId, type.unionId, loc, others)
    : lowerer.narrowedArmHelper(value.type.unionId, type, loc);
  return helper ? { kind: "call", callee: helper, args: [value], type, loc } : lowerer.coerceInto(node, value, type);
}

/** The write: the field the key names takes `value`, converted to its own type. */
export function literalKeyWrite(lowerer: Lowerer, node: ts.Node, receiver: IrExpr, key: IrExpr, shapeId: string, names: readonly string[], value: IrExpr, loc: SrcLoc): IrStmt {
  const shape = lowerer.shapes.get(shapeId)!;
  const fieldWrite = (name: string): IrStmt => {
    const field = shape.fields.find((f) => f.name === name)!;
    return { kind: "recordSet", obj: { ...receiver }, shapeId, field: name, value: fieldValue(lowerer, node, { ...value }, field.type), loc };
  };
  let stmt: IrStmt = fieldWrite(names[names.length - 1]!);
  for (let i = names.length - 2; i >= 0; i--) {
    stmt = { kind: "if", cond: keyIs(key, names[i]!, loc), then: [fieldWrite(names[i]!)], else_: [stmt], loc };
  }
  return stmt;
}

/** The delete (a UI renderer's style compiler: `for (const key of Object.keys(style) as (keyof CompiledStyle)[]) if
 * (style[key] === undefined) delete style[key]`): an optional field takes the undefined arm, as `delete r.f` of one
 * does; a required field cannot leave its record's layout, so deleting it throws a TypeError naming it. (Its type
 * excludes undefined, so the guarded loop above never reaches that arm.) */
export function literalKeyDelete(lowerer: Lowerer, receiver: IrExpr, key: IrExpr, shapeId: string, names: readonly string[], loc: SrcLoc): IrStmt {
  const shape = lowerer.shapes.get(shapeId)!;
  const fieldDelete = (name: string): IrStmt => {
    const field = shape.fields.find((f) => f.name === name)!;
    const absent = lowerer.wrappedUndefined(field.type, loc);
    if (absent) return { kind: "recordSet", obj: { ...receiver }, shapeId, field: name, value: absent, loc };
    return { kind: "exprStmt", expr: { kind: "libCall", fn: "error.nodeThrow", args: [
      { kind: "numLit", value: 1, type: { kind: "f64" }, loc }, { kind: "strLit", value: "", type: STRING, loc },
      { kind: "strLit", value: `deleting the required field '${name}' of a compiled record is not supported yet`, type: STRING, loc }],
      type: { kind: "void" }, loc }, loc };
  };
  let stmt: IrStmt = fieldDelete(names[names.length - 1]!);
  for (let i = names.length - 2; i >= 0; i--) {
    stmt = { kind: "if", cond: keyIs(key, names[i]!, loc), then: [fieldDelete(names[i]!)], else_: [stmt], loc };
  }
  return stmt;
}

/** The closed record a keyed receiver holds: the record itself, or the record arm of a `T | undefined` the receiver's
 * storage keeps (an element read whose array may hold holes), when the key names its fields. Null otherwise. */
export function literalKeyRecord(lowerer: Lowerer, receiver: IrExpr, keyNode: ts.Expression): (IrType & { kind: "record" }) | null {
  const record = receiver.type.kind === "union" ? lowerer.stripUndefinedArm(receiver.type) : receiver.type;
  if (record.kind !== "record" || literalKeyNames(lowerer, keyNode, record.shapeId) === null) return null;
  return record;
}
