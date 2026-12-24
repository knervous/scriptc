// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, F64, STRING, UNDEFINED_T, VOID, type IrExpr, type IrStmt, type SrcLoc } from "../../ir/ir.js";
import { numLit, varRef } from "../../ir/build.js";
import type { Lowerer } from "./lowerer.js";
import { lowerOptionalNumber } from "./lower-exprs.js";
import { keyedHelperName } from "./stable-names.js";
import { llvmLaneTarget, undefinedSlots, wasmGcEmitterTarget, wasmGcLaneTarget } from "../browser-target.js";

/** An element index the checker types as a number can be undefined at run
 * time (an element read from a holey array). JavaScript then names the
 * property "undefined", not "NaN". */

/** The array element index `operand` (the lowered index of `node`) as a
 * number. An undefined index is the runtime's "undefined" key
 * (`array.undefinedKey`, a NaN the array's property table spells
 * "undefined"); other values convert with ToNumber, as lowerOptionalNumber
 * does. */
export function lowerOptionalIndex(
  lowerer: Lowerer,
  operand: IrExpr,
  loc: SrcLoc,
  node: ts.Expression,
): IrExpr {
  // The WasmGC emitter has no "undefined" key (array.undefinedKey is the LLVM runtime's NaN its property tables spell
  // "undefined"): an undefined index is the number ToNumber makes of it, NaN, which names no element, as the fork
  // lowered every optional index (lowerOptionalNumber). So it is in a native page program (splitUndefinedIndex).
  if (wasmGcLaneTarget()) return lowerOptionalNumber(lowerer, operand, loc, node);
  const split = splitUndefinedIndex(lowerer, operand, node, loc);
  if (split === null) return lowerOptionalNumber(lowerer, operand, loc, node);
  return {
    kind: "seqExpr",
    stmts: split.stmts,
    result: {
      kind: "ternary",
      cond: split.isUndefined,
      then: { kind: "libCall", fn: "array.undefinedKey", args: [], type: F64, loc },
      else_: split.index,
      type: F64,
      loc,
    },
    type: F64,
    loc,
  };
}

/** A typed-array element index that can be undefined: `stmts` evaluate it
 * once, `isUndefined` tests it, and `index` is the number a defined index
 * converts to. */
export interface SplitIndex {
  stmts: IrStmt[];
  isUndefined: IrExpr;
  index: IrExpr;
}

/** Splits `raw`, the lowered index of `node`, when it is a number that can
 * be undefined; null otherwise. Null too in a native page program, which keeps
 * the fork's typed-array index: an undefined one is NaN and names no element,
 * so `ta[undefined]` reads undefined and a store there stores nothing, where
 * the LLVM lane's refusal would throw in the middle of a frame. */
export function splitUndefinedIndex(
  lowerer: Lowerer,
  raw: IrExpr,
  node: ts.Expression,
  loc: SrcLoc,
): SplitIndex | null {
  if (raw.type.kind !== "union" || (wasmGcLaneTarget() && llvmLaneTarget())) return null;
  const undefinedTag = lowerer.armTag(raw.type.unionId, UNDEFINED_T);
  if (undefinedTag < 0) return null;
  const local = lowerer.declareHiddenLocal("%elementIndex", raw.type);
  const stable = varRef(local.id, raw.type, loc);
  const index = lowerOptionalNumber(lowerer, stable, loc, node);
  if (index.type.kind !== "f64") return null;
  return {
    stmts: [{ kind: "varDecl", localId: local.id, init: raw, loc }],
    isUndefined: {
      kind: "unionIsTag",
      unionId: raw.type.unionId,
      tag: undefinedTag,
      negated: false,
      value: stable,
      type: BOOL,
      loc,
    },
    index,
  };
}

/* A typed array's "undefined" property on the WasmGC emitter.
 *
 * `ta[k]` with `k` undefined names the property "undefined": not an element
 * (CanonicalNumericIndexString("undefined") is undefined, so the key is an
 * ordinary one), but an own property of the typed array, which a store
 * creates and later reads see. The WasmGC emitter's typed arrays hold their
 * own properties in the checked-dynamic tree (a typed array enters dyn as
 * itself, so `(ta as any).p = v` and a JavaScript caller's `t[k] = v` keep
 * theirs), so a store through an undefined index sets that property and a
 * read through one answers it, as Node does. Each is a shared helper the
 * undefined branch calls: the element branch is the plain one. The LLVM
 * lane keeps upstream's forms (array.undefinedKey for arrays, the refusal
 * below for typed arrays). */

/** Whether a typed array's "undefined" property lowers as the own property
 * it is (the WasmGC emitter), not the run-time refusal. */
export function typedArrayHoldsUndefinedKey(): boolean {
  return wasmGcEmitterTarget();
}

const UNDEFINED_KEY = "undefined";

/** `ta[undefined]`: the typed array's own "undefined" property as the read's
 * number (the number slot's undefined when it has none). `receiver` is the
 * typed array, evaluated where the element read evaluates it. */
export function undefinedTypedArrayKeyRead(lowerer: Lowerer, receiver: IrExpr, loc: SrcLoc): IrExpr {
  const key = "index.undefinedKey:get";
  let name = lowerer.arrHofHelpers.get(key);
  if (name === undefined) {
    name = keyedHelperName(lowerer, "%index.undefinedKeyGet", key);
    lowerer.arrHofHelpers.set(key, name);
    const held = varRef("t.0", DYN, loc);
    const value = varRef("v.0", DYN, loc);
    const absent: IrExpr = undefinedSlots()
      ? { kind: "libCall", fn: "num.undefined", args: [], type: F64, loc }
      : { kind: "bin", op: "/", left: numLit(0, loc), right: numLit(0, loc), type: F64, loc };
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "t.0", name: "t", type: DYN }],
      locals: [
        { id: "t.0", name: "t", type: DYN, mutable: false },
        { id: "v.0", name: "v", type: DYN, mutable: false },
      ],
      returnType: F64,
      body: [
        {
          kind: "varDecl",
          localId: "v.0",
          init: { kind: "dynKeyGet", value: held, key: { kind: "strLit", value: UNDEFINED_KEY, type: STRING, loc }, type: DYN, loc },
          loc,
        },
        {
          kind: "if",
          cond: { kind: "dynTest", test: "undefined", value, type: BOOL, loc },
          then: [{ kind: "return", value: absent, loc }],
          else_: null,
          loc,
        },
        // A typed array's own property is whatever was stored there: a number through its
        // number-typed stores, anything through an untyped one (the checked conversion's TypeError).
        { kind: "return", value: lowerer.coerceToExpected(value, F64), loc },
      ],
      loc,
    });
  }
  return { kind: "call", callee: name, args: [lowerer.coerceToExpected(receiver, DYN)], type: F64, loc };
}

/** `ta[undefined] = value`: stores the typed array's own "undefined"
 * property. The property holds the value as the program computed it (no
 * conversion to the element type: `u8[undefined] = 300` keeps 300). Off the
 * WasmGC emitter, the refusal (undefinedTypedArrayKeyFence). */
export function undefinedTypedArrayKeyStore(
  lowerer: Lowerer,
  node: ts.Node,
  receiver: IrExpr,
  value: IrExpr,
  loc: SrcLoc,
): IrStmt {
  if (!typedArrayHoldsUndefinedKey()) return undefinedTypedArrayKeyFence(lowerer, node, loc);
  return {
    kind: "exprStmt",
    expr: {
      kind: "libCall",
      fn: "dyn.keySet",
      args: [
        lowerer.coerceToExpected(receiver, DYN),
        { kind: "strLit", value: UNDEFINED_KEY, type: STRING, loc },
        lowerer.coerceToExpected(value, DYN),
      ],
      type: VOID,
      loc,
    },
    loc,
  };
}

/** The old element of `ta[k] op= v` / `ta[k]++` whose index `split` holds:
 * the "undefined" property when the index is undefined (WasmGC), the element
 * read otherwise. */
export function splitTypedArrayRead(
  lowerer: Lowerer,
  split: SplitIndex | null,
  receiver: IrExpr,
  elementRead: IrExpr,
  loc: SrcLoc,
): IrExpr {
  if (split === null || !typedArrayHoldsUndefinedKey()) return elementRead;
  return {
    kind: "ternary",
    cond: split.isUndefined,
    then: undefinedTypedArrayKeyRead(lowerer, receiver, loc),
    else_: elementRead,
    type: F64,
    loc,
  };
}

/** A typed array has no property named "undefined" to store into: the
 * store throws the catchable SC1090 error when it runs. A call, so that it
 * can sit among an expression's statements. */
export function undefinedTypedArrayKeyFence(lowerer: Lowerer, node: ts.Node, loc: SrcLoc): IrStmt {
  const line = ts.getLineAndCharacterOfPosition(ts.getSourceFileOfNode(node), loc.start).line + 1;
  const message = `typed array properties named 'undefined' (an element index that is undefined) are not supported yet [SC1090 at ${loc.file}:${line}]`;
  const key = `index.undefinedFence:${message}`;
  let name = lowerer.arrHofHelpers.get(key);
  if (name === undefined) {
    name = keyedHelperName(lowerer, "%index.undefinedFence", key);
    lowerer.arrHofHelpers.set(key, name);
    lowerer.liftedFns.push({
      name,
      params: [],
      locals: [],
      returnType: DYN,
      body: [{ kind: "runtimeFence", code: "SC1090", message, loc }],
      loc,
    });
  }
  return { kind: "exprStmt", expr: { kind: "call", callee: name, args: [], type: DYN, loc }, loc };
}
