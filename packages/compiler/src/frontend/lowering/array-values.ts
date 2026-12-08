// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { BOOL, F64, type IrExpr, type IrStmt, type IrType, JSVAL, type SrcLoc, UNDEFINED_T, typeEquals, typeKey, sortArms, unionContainerArmsOk } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import type { Lowerer } from "./lowerer.js";
import { dynUndefinedExpr } from "./lowerer.js";
import { browserTarget } from "../browser-target.js";
import { STRING } from "../../ir/ir.js";

/** Test whether one array index contains a value rather than a hole. */
export function arrayIndexPresent(arr: IrExpr, index: IrExpr, loc: SrcLoc): IrExpr {
  return {
    kind: "arrayHas",
    arr,
    index,
    type: BOOL,
    loc,
  };
}

/** Test the conventional `a.0[i.0]` slot used by synthesized array loops. */
export function currentArrayIndexPresent(arrType: IrType, loc: SrcLoc): IrExpr {
  return arrayIndexPresent(
    varRef("a.0", arrType, loc),
    varRef("i.0", F64, loc),
    loc,
  );
}

/** The value yielded by a JavaScript array read, independent of its slot's storage type. */
export function arrayValueType(lowerer: Lowerer, elem: IrType): IrType {
  if (elem.kind === "jsval" || elem.kind === "dyn") return elem;
  return elem.kind === "union" ? lowerer.withUndefinedArmOf(elem) ?? elem : lowerer.withUndefinedArm(elem);
}

/** Read one stabilized receiver/index pair. Both a hole and present undefined yield undefined. */
export function arrayValueRead(lowerer: Lowerer, arr: IrExpr, index: IrExpr, elem: IrType, loc: SrcLoc): IrExpr {
  const type = arrayValueType(lowerer, elem);
  const read: IrExpr = { kind: "arrayGet", arr, index, type: elem, loc };
  const missing: IrExpr = type.kind === "jsval"
    ? { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }
    : type.kind === "dyn" ? dynUndefinedExpr(loc) : lowerer.wrappedUndefined(type, loc)!;
  return {
    kind: "ternary",
    cond: {
      kind: "bin",
      op: "===",
      left: { kind: "arrayState", arr, index, type: F64, loc },
      right: { kind: "numLit", value: 1, type: F64, loc },
      type: BOOL,
      loc,
    },
    then: typeEquals(elem, type) ? read : lowerer.coerceToExpected(read, type),
    else_: missing,
    type, loc,
  };
}

/** Whether every type is an array or a fixed tuple, as the arms of `[A] | [A, B] | A[]` are. */
export function allSequences(lowerer: Lowerer, types: readonly IrType[]): boolean {
  return types.length > 0 && types.every((type) => type.kind === "array" || fixedTuple(lowerer, type) !== null);
}

/** A union of such arms. */
export function unionOfSequences(lowerer: Lowerer, type: IrType): boolean {
  return type.kind === "union" && allSequences(lowerer, lowerer.unions.get(type.unionId)?.arms ?? []);
}

function fixedTuple(lowerer: Lowerer, type: IrType) {
  const shape = type.kind === "record" ? lowerer.shapes.get(type.shapeId) : undefined;
  return type.kind === "record" && shape?.tuple && !shape.indexValue ? { shapeId: type.shapeId, fields: shape.fields } : null;
}

/** Read one position of a stabilized union of native arrays and fixed tuples without copying either the
 * receiver or its elements. An array arm contributes its missing-value case, and a tuple arm too short
 * for the position (a literal one) reads undefined. */
export function unionArrayValueRead(lowerer: Lowerer, value: IrExpr, index: IrExpr, loc: SrcLoc): IrExpr | null {
  if (value.type.kind !== "union") return null;
  const unionId = value.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms?.length) return null;
  // Keep the collection's IrType union layout and narrow each element at
  // its use; an inferred array predicate changes the collection's ABI.
  const positions: (IrExpr | null)[] = [];
  const answers = new Map<string, IrType>();
  for (const [tag, arm] of arms.entries()) {
    const tuple = fixedTuple(lowerer, arm);
    if (arm.kind !== "array" && (tuple === null || index.kind !== "numLit")) return null;
    const field = tuple?.fields.find((f) => index.kind === "numLit" && f.name === String(index.value));
    positions.push(tuple && field ? { kind: "recordGet", obj: { kind: "unionNarrow", unionId, tag, value, type: arm, loc }, shapeId: tuple.shapeId, field: field.name, type: field.type, loc } : null);
    const answer = arm.kind === "array" ? arrayValueType(lowerer, arm.elem) : field?.type ?? UNDEFINED_T;
    const parts = answer.kind === "union" ? lowerer.unions.get(answer.unionId)!.arms : [answer];
    for (const part of parts) answers.set(typeKey(part), part);
  }
  const joined = sortArms([...answers.values()]);
  if (joined.length > 1 && (!unionContainerArmsOk(joined) ||
      joined.some((arm) => arm.kind === "dyn" || arm.kind === "jsval" || arm.kind === "generator" || arm.kind === "caught"))) return null;
  const type: IrType = joined.length === 1 ? joined[0]! : { kind: "union", unionId: lowerer.unions.intern(joined) };
  let result: IrExpr | null = null;
  for (let tag = arms.length - 1; tag >= 0; tag--) {
    const arm = arms[tag]!;
    const receiver: IrExpr = { kind: "unionNarrow", unionId, tag, value, type: arm, loc };
    const read = lowerer.coerceToExpected(arm.kind === "array" ? arrayValueRead(lowerer, receiver, index, arm.elem, loc)
      : positions[tag] ?? { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type);
    result = result === null ? read : {
      kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, value, negated: false, type: BOOL, loc },
      then: read, else_: result, type, loc,
    };
  }
  return result;
}

/** Store a stabilized value without changing the array's element ABI. */
export function arrayValueStore(lowerer: Lowerer, arr: IrExpr, index: IrExpr, value: IrExpr, elem: IrType, loc: SrcLoc): IrStmt {
  if (typeEquals(value.type, elem)) return { kind: "arraySet", arr, index, value, loc };
  if (value.type.kind === "union" && lowerer.armTag(value.type.unionId, UNDEFINED_T) >= 0) {
    // The tag test and the VALUE arm extraction both consume the value. Keep
    // an arbitrary expression (especially an array read or call) single
    // evaluated before branching; this also gives the native emitters one
    // owned union temporary to release on every path.
    const unionId = value.type.unionId;
    let stable = value;
    let prefix: IrStmt[] = [];
    if (value.kind !== "varRef") {
      const temp = lowerer.declareHiddenLocal("%arrayValue", value.type);
      prefix = [{ kind: "varDecl", localId: temp.id, init: value, loc }];
      stable = varRef(temp.id, temp.type, loc);
    }
    const write: IrStmt = {
      kind: "if",
      cond: { kind: "unionIsTag", unionId, tag: lowerer.armTag(unionId, UNDEFINED_T), negated: false, value: stable, type: BOOL, loc },
      then: [{ kind: "arraySetUndefined", arr, index, loc }],
      else_: [{ kind: "arraySet", arr, index, value: lowerer.coerceToExpected(stable, elem), loc }],
      loc,
    };
    if (prefix.length > 0) return { kind: "block", body: [...prefix, write], loc };
    return write;
  }
  return { kind: "arraySet", arr, index, value: lowerer.coerceToExpected(value, elem), loc };
}
