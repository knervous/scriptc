/* The receiver of a call through a record's field: JavaScript binds `this` to it for `h.run?.(x)` and `h["run"](x)` as for
 * `h.run(x)`, and an object literal's method may read it (objectLiteralReceiverMethod). Browser target only so far. */
import { DYN, type IrExpr, type IrStmt } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { browserTarget } from "../browser-target.js";
import type { Lowerer } from "./lowerer.js";

/** `callee`, a lowered read of a record's field, with the record held in a local: null for any other callee. */
export function recordReceiver(lowerer: Lowerer, callee: IrExpr): { hold: IrStmt; callee: IrExpr; receiver: IrExpr } | null {
  if (!browserTarget() || callee.kind !== "recordGet" || callee.obj.type.kind !== "record") return null;
  const local = lowerer.declareHiddenLocal("%callReceiver", callee.obj.type), record = varRef(local.id, callee.obj.type, callee.loc);
  const receiver = lowerer.coerceToExpected(record, DYN);
  return receiver.type.kind !== "dyn" ? null : { hold: { kind: "varDecl", localId: local.id, init: callee.obj, loc: callee.loc }, callee: { ...callee, obj: record }, receiver };
}
