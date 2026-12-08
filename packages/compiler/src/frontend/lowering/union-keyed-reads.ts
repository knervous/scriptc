import * as ts from "../ts7/adapter.js";
import { BOOL, STRING, UNDEFINED_T, type IrExpr, type IrType, isUnitType, shapeHasAccessorSlots } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import type { Lowerer } from "./lowerer.js";

/**
 * `r[key]` where `r` holds one of several closed records: a lookup table typed `Partial<Record<Key, string>>` that
 * literals with some keys set flow into (interfaceClassArms gives each literal's own record an arm). The key is read
 * from whichever record is held. Null when an arm is no closed record, a field does not read at the access's type, or
 * the arms' keys differ and that type has no undefined for a missing one. A key typed as a union of literals every arm
 * declares (`entry[i]`, `i: 0 | 1 | 2`) reads those fields alone.
 */
export function unionRecordKeyRead(lowerer: Lowerer, expr: ts.ElementAccessExpression, of: {
  key: (key: IrExpr, node: ts.Expression) => IrExpr;
  readable: (shapeId: string, type: IrType) => boolean;
  keys: readonly string[] | null;
  chain: (record: IrExpr, shapeId: string, key: IrExpr, keys: readonly string[], type: IrType) => IrExpr;
  loc: IrExpr["loc"];
}): IrExpr | null {
  const { loc } = of;
  const declared = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
  const result = lowerer.mapTypeOf(lowerer.typeOf(expr));
  if (!declared || !result) return null;
  const missable = result.kind === "union" && lowerer.armTag(result.unionId, UNDEFINED_T) >= 0;
  const declares = (arm: IrType, names: readonly string[]): boolean => arm.kind === "record" &&
    names.every((name) => lowerer.shapes.get(arm.shapeId)?.fields.some((f) => f.name === name));
  const { keys: names } = of;
  const literal = names !== null && declared.kind === "union" &&
    (lowerer.unions.get(declared.unionId)?.arms ?? []).every((arm) => isUnitType(arm) || declares(arm, names)) ? names : null;
  const closed = (type: IrType): boolean => {
    const arms = type.kind === "union" ? (lowerer.unions.get(type.unionId)?.arms ?? []).filter((arm) => !isUnitType(arm)) : [];
    const keys = arms.map((arm) => {
      const shape = arm.kind === "record" ? lowerer.shapes.get(arm.shapeId) : undefined;
      return !shape || shape.tuple || shape.indexValue || shape.fields.length === 0 || shapeHasAccessorSlots(shape)
        ? null : shape.fields.map((f) => f.name).sort().join("\n");
    });
    return keys.length > 0 && keys.every((k) => k !== null && (literal !== null || missable || k === keys[0]));
  };
  if (!closed(declared)) return null;
  const held = lowerer.maybeNarrow(lowerer.lowerExpr(expr.expression), expr.expression);
  if (held.type.kind !== "union" || !closed(held.type)) return null;
  const { unionId } = held.type;
  const arms = lowerer.unions.get(unionId)!.arms;
  if (!arms.every((arm) => isUnitType(arm) || arm.kind === "record" && (literal !== null ? declares(arm, literal) : of.readable(arm.shapeId, result)))) return null;
  const key = of.key(lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
  if (key.type.kind !== "string") return null;
  const obj = lowerer.declareHiddenLocal("%kobj", held.type);
  const name = lowerer.declareHiddenLocal("%kkey", STRING);
  const objRef = (): IrExpr => varRef(obj.id, held.type, loc);
  // The checker has ruled the null and undefined arms out, or an optional chain has.
  let read: IrExpr | null = null;
  for (const [tag, arm] of arms.entries()) {
    if (arm.kind !== "record") continue;
    const record: IrExpr = { kind: "unionNarrow", unionId, tag, value: objRef(), type: arm, loc };
    const own: IrExpr = literal !== null ? of.chain(record, arm.shapeId, varRef(name.id, STRING, loc), literal, result)
      : { kind: "recordKeyGet", obj: record, shapeId: arm.shapeId, key: varRef(name.id, STRING, loc), type: result, loc };
    read = read === null ? own : { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: objRef(), type: BOOL, loc },
      then: own, else_: read, type: result, loc };
  }
  return {
    kind: "seqExpr",
    stmts: [{ kind: "varDecl", localId: obj.id, init: held, loc }, { kind: "varDecl", localId: name.id, init: key, loc }],
    result: read!, type: result, loc,
  };
}
