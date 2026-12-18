// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import {
  BOOL,
  F64,
  STRING,
  isUnitType,
  type IrExpr,
  type IrStmt,
  type IrType,
  type SrcLoc,
} from "../../ir/ir.js";
import { numLit, strLit, varRef } from "../../ir/build.js";
import { throwTypeError } from "./primitive-throws.js";
import type { Lowerer } from "./lowerer.js";
import { llvmLaneTarget } from "../browser-target.js";
import * as ts from "../ts7/adapter.js";

/** Whether a direct use of `s[i]` gives another answer for `undefined`, which JavaScript reads past the end, than for the
 * "" charAt reads there. A truth test doesn't, and neither does a comparison with a text that is not empty, except `<` and
 * `<=`: undefined is below nothing. */
export function tellsMissingUnit(expr: ts.Expression): boolean {
  let node = expr;
  while (ts.isParenthesizedExpression(node.parent!) || ts.isNonNullExpression(node.parent!) || ts.isAsExpression(node.parent!)) node = node.parent as ts.Expression;
  const use = node.parent!;
  if (ts.isTypeOfExpression(use) || ts.isTemplateSpan(use)) return true;
  if ((ts.isPropertyAccessExpression(use) || ts.isElementAccessExpression(use)) && use.expression === node) return true;
  if (!ts.isBinaryExpression(use)) return false;
  const left = use.left === node, other = left ? use.right : use.left, text = ts.isStringLiteral(other) && other.text !== "";
  switch (use.operatorToken.kind) {
    case ts.SyntaxKind.PlusToken: return true;
    case ts.SyntaxKind.QuestionQuestionToken: return left;
    case ts.SyntaxKind.EqualsEqualsToken: case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken: case ts.SyntaxKind.ExclamationEqualsEqualsToken: return !text;
    case ts.SyntaxKind.LessThanToken: case ts.SyntaxKind.LessThanEqualsToken: return left || !text;
    case ts.SyntaxKind.GreaterThanToken: case ts.SyntaxKind.GreaterThanEqualsToken: return !left || !text;
    default: return false;
  }
}

/** Whether `s[i]` reads its undefined past the end in its direct uses. SCRIPTC_EXACT_STRING_INDEX=1, native code only, until it is measured. */
export const exactStringIndex = (): boolean => process.env["SCRIPTC_EXACT_STRING_INDEX"] === "1" && llvmLaneTarget();

/** `s[i] <= "9"`: the code units compared as numbers, where a missing one is NaN and below nothing, as undefined is. Null for
 * any other comparison. */
export function lowerUnitRelation(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
  const op = ({ [ts.SyntaxKind.LessThanToken]: "<", [ts.SyntaxKind.LessThanEqualsToken]: "<=", [ts.SyntaxKind.GreaterThanToken]: ">", [ts.SyntaxKind.GreaterThanEqualsToken]: ">=" } as const)[expr.operatorToken.kind as number];
  if (!op || !exactStringIndex()) return null;
  const left = ts.isElementAccessExpression(expr.left), read = left ? expr.left : expr.right, text = left ? expr.right : expr.left;
  if (!ts.isElementAccessExpression(read) || read.questionDotToken || !ts.isStringLiteral(text) || text.text.length !== 1 ||
      lowerer.mapTypeOf(lowerer.typeOf(read.expression))?.kind !== "string" || lowerer.mapTypeOf(lowerer.typeOf(read.argumentExpression))?.kind !== "f64") return null;
  const receiver = lowerer.maybeNarrow(lowerer.lowerExpr(read.expression), read.expression), index = lowerer.lowerExpr(read.argumentExpression);
  if (receiver.type.kind !== "string" || index.type.kind !== "f64") return null;
  const unit: IrExpr = { kind: "strIntrinsic", method: "charCodeAt", receiver, args: [index], type: F64, loc }, code = numLit(text.text.charCodeAt(0), loc);
  return { kind: "bin", op, left: left ? unit : code, right: left ? code : unit, type: BOOL, loc };
}

/** A number-keyed string property read whose declared result includes
 * undefined. Unlike charAt, property lookup does not truncate fractions or
 * convert NaN to zero. Capture both operands before testing the index: even
 * a plain receiver variable can be reassigned while evaluating the key. */
export function lowerOptionalStringIndex(
  lowerer: Lowerer,
  receiver: IrExpr,
  index: IrExpr,
  type: IrType,
  loc: SrcLoc,
): IrExpr {
  const textLocal = lowerer.declareHiddenLocal("%indexedString", STRING);
  const indexLocal = lowerer.declareHiddenLocal("%stringIndex", F64);
  const text = varRef(textLocal.id, STRING, loc);
  const key = varRef(indexLocal.id, F64, loc);
  const inBounds: IrExpr = {
    kind: "logical",
    op: "&&",
    left: { kind: "bin", op: ">=", left: key, right: numLit(0, loc), type: BOOL, loc },
    right: {
      kind: "bin",
      op: "<",
      left: key,
      right: { kind: "strIntrinsic", method: "length", receiver: text, args: [], type: F64, loc },
      type: BOOL,
      loc,
    },
    type: BOOL,
    loc,
  };
  const integral: IrExpr = {
    kind: "bin",
    op: "===",
    left: key,
    right: { kind: "libCall", fn: "math.floor", args: [key], type: F64, loc },
    type: BOOL,
    loc,
  };
  const read: IrExpr = {
    kind: "strIntrinsic",
    method: "charAt",
    receiver: text,
    args: [key],
    type: STRING,
    loc,
  };
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: textLocal.id, init: receiver, loc },
      { kind: "varDecl", localId: indexLocal.id, init: index, loc },
    ],
    result: {
      kind: "ternary",
      cond: { kind: "logical", op: "&&", left: inBounds, right: integral, type: BOOL, loc },
      then: lowerer.coerceToExpected(read, type),
      else_: lowerer.wrappedUndefined(type, loc)!,
      type,
      loc,
    },
    type,
    loc,
  };
}

/** A number-keyed read of a receiver the checker narrowed to string whose
 * stored value is still a union: an array-derived binding keeps its
 * undefined arm (`const t = tokens[i]`), and a `typeof t === "string"`
 * guard narrows the checker's type without retagging the storage. Both
 * operands are captured first, as for a plain string receiver. A unit arm
 * performs the checked-dynamic keyed read on that unit, which throws Node's
 * "Cannot read properties of undefined (reading '<key>')"; another value
 * arm, which the checker has excluded, fails the checked extraction; the
 * string arm reads like any string receiver. Null when the union has no
 * string arm. */
export function lowerUnionStringIndex(
  lowerer: Lowerer,
  receiver: IrExpr,
  index: IrExpr,
  type: IrType,
  loc: SrcLoc,
): IrExpr | null {
  if (receiver.type.kind !== "union") return null;
  const unionType = receiver.type;
  const unionId = unionType.unionId;
  const def = lowerer.unions.get(unionId);
  const stringTag = lowerer.armTag(unionId, STRING);
  if (!def || stringTag < 0) return null;
  const receiverLocal = lowerer.declareHiddenLocal("%indexedUnion", unionType);
  const indexLocal = lowerer.declareHiddenLocal("%unionStringIndex", F64);
  const stored = (): IrExpr => varRef(receiverLocal.id, unionType, loc);
  const key = (): IrExpr => varRef(indexLocal.id, F64, loc);
  const stmts: IrStmt[] = [
    { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
    { kind: "varDecl", localId: indexLocal.id, init: index, loc },
  ];
  let text: IrExpr;
  if (def.arms.every((arm, tag) => tag === stringTag || isUnitType(arm))) {
    text = { kind: "unionNarrow", unionId, tag: stringTag, value: stored(), type: STRING, loc };
  } else {
    const helper = lowerer.narrowedArmHelper(unionId, STRING, loc);
    if (helper === null) return null;
    text = lowerer.checkedNarrowCall(helper, stored(), STRING, loc);
  }
  let result = lowerOptionalStringIndex(lowerer, text, key(), type, loc);
  for (let tag = def.arms.length - 1; tag >= 0; tag--) {
    const arm = def.arms[tag]!;
    if (!isUnitType(arm)) continue;
    const unit = arm.kind === "nullT" ? "null" : "undefined";
    // Node's RequireObjectCoercible TypeError names the key, which is the
    // index the read captured. The message is ordinary string code: the
    // unit arm needs no dynamic runtime, only the key's number text.
    const keyText: IrExpr = { kind: "toString", operand: key(), type: STRING, loc };
    const thrown: IrExpr = throwTypeError(
      {
        kind: "strConcat",
        left: strLit(`Cannot read properties of ${unit} (reading '`, loc),
        right: {
          kind: "strConcat",
          left: keyText,
          right: strLit("')", loc),
          type: STRING,
          loc,
        },
        type: STRING,
        loc,
      },
      type,
      loc,
    );
    result = {
      kind: "ternary",
      cond: { kind: "unionIsTag", unionId, tag, negated: false, value: stored(), type: BOOL, loc },
      then: thrown,
      else_: result,
      type,
      loc,
    };
  }
  return { kind: "seqExpr", stmts, result, type, loc };
}
