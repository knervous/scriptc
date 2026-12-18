import * as ts from "../ts7/adapter.js";
import { arrayOf, BOOL, F64, type IrExpr, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import type { Lowerer } from "./lowerer.js";
import { keyedHelperName } from "./stable-names.js";
import { arrayLikeArms } from "./expressions/array-literals.js";

/** The numbers of a `number[] | Float32Array` value (any mix of typed arrays): the array itself, or a copy of the typed
 * array's. Null for another type. */
export function arrayLikeNumbers(lowerer: Lowerer, value: IrExpr, loc: SrcLoc): IrExpr | null {
  const numbers = arrayOf(F64), type = value.type;
  const arms = type.kind === "union" ? arrayLikeArms(lowerer, type.unionId) : null;
  if (type.kind !== "union" || !arms) return null;
  const key = `arraylike:numbers:${type.unionId}`;
  let name = lowerer.arrHofHelpers.get(key);
  if (!name) {
    name = keyedHelperName(lowerer, "%arraylike.numbers", key);
    lowerer.arrHofHelpers.set(key, name);
    const given = varRef("u.0", type, loc);
    const answer = (arm: IrType, tag: number): IrStmt => {
      const held: IrExpr = { kind: "unionNarrow", unionId: type.unionId, tag, value: given, type: arm, loc };
      return { kind: "return", value: arm.kind === "bytes" ? { kind: "bytesIntrinsic", method: "toArray", receiver: held, args: [], type: numbers, loc } : held, loc };
    };
    const last = arms.length - 1;
    lowerer.liftedFns.push({ name, params: [{ localId: "u.0", name: "u", type }], returnType: numbers, locals: [{ id: "u.0", name: "u", type, mutable: false }], loc,
      body: [...arms.slice(0, last).map((arm, tag): IrStmt => ({ kind: "if", cond: { kind: "unionIsTag", unionId: type.unionId, tag, negated: false, value: given, type: BOOL, loc }, then: [answer(arm, tag)], else_: null, loc })),
        answer(arms[last]!, last)] });
  }
  return { kind: "call", callee: name, args: [value], type: numbers, loc };
}

/** `.every` and the other searches over such a value, with a callback that does not take the array itself. */
export function searchesNumbers(call: ts.CallExpression, method: string): method is "some" | "every" | "find" | "findIndex" | "findLast" | "findLastIndex" {
  const callback = call.arguments.nodes[0];
  return ["some", "every", "find", "findIndex", "findLast", "findLastIndex"].includes(method) && call.arguments.nodes.length === 1 &&
    callback !== undefined && ts.isArrowFunction(callback) && callback.parameters.nodes.length < 3 && !callback.parameters.nodes.some((p) => p.dotDotDotToken);
}
