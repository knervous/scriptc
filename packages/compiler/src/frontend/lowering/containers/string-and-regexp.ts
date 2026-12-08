// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { keyedHelperName } from "../stable-names.js";
import * as ts from "../../ts7/adapter.js";
import { browserTarget, llvmLaneTarget, nativeDyn, nativePageWithoutEngine, wasmGcLaneTarget } from "../../browser-target.js";
import { BOOL, DYN, F64, type IrExpr, type IrFunction, type IrStmt, type IrType, STRING, type SrcLoc, UNDEFINED_T, arrayOf, isUnitType, typeEquals, typeKey } from "../../../ir/ir.js";
import { numLit, strLit, varRef } from "../../../ir/build.js";
import { locOf } from "../../program.js";
import type { Lowerer } from "../lowerer.js";
import { nodeThrowExpr, own } from "../lowerer.js";
import { isRequireMainFilename } from "../expressions/optional-chains.js";
import { templateSpanString } from "../lower-exprs.js";
import { STRING_INDEX_METHODS, STRING_REPLACE_METHODS, STR_METHODS } from "../surfaces.js";
import { lowerStringReplacement } from "./string-replacement.js";
import { coerceStringSearchValue, defaultAfterUndefined, lowerOptionalArgument, lowerPositionArgument, lowerStaticallyUndefinedArgument, lowerStringSearchArgument, positionNumber } from "../optional-arguments.js";

function lowerSplitLimitArg(lowerer: Lowerer, node: ts.Expression | undefined, loc: SrcLoc): IrExpr {
  const defaultValue: IrExpr = { kind: "numLit", value: 4294967295, type: F64, loc };
  return node ? lowerOptionalArgument(lowerer, node, F64, defaultValue) : defaultValue;
}

/** Split evaluates its arguments before converting the receiver, limit, and
 * separator, in that order. An undefined separator returns the whole string
 * unless ToUint32(limit) is zero; the string-separator intrinsic handles the
 * remaining split loop. */
export function lowerStringSplitCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  receiver: IrExpr,
  receiverNode: ts.Node,
  argumentNodes: readonly ts.Expression[],
): IrExpr {
  const loc = locOf(call);
  if (argumentNodes.length > 2 || argumentNodes.some(ts.isSpreadElement)) {
    lowerer.noLowering(`.split with ${argumentNodes.length} arguments`, call);
  }
  const separatorNode = argumentNodes[0];
  const undefinedSeparator = separatorNode ? lowerStaticallyUndefinedArgument(lowerer, separatorNode) : null;
  const absent = !separatorNode || undefinedSeparator !== null;
  let separator: IrExpr = absent
    ? undefinedSeparator
      ? defaultAfterUndefined(undefinedSeparator, strLit("undefined", loc))
      : strLit("undefined", loc)
    : lowerer.lowerExpr(separatorNode);
  if (separator.type.kind === "nullT") separator = defaultAfterUndefined(separator, strLit("null", loc));
  // JS functions returning null use a boxed ABI. Recover the nullish
  // value through a checked union; keep object/@@split forms fenced.
  if (separator.type.kind === "dyn" && separatorNode && (lowerer.typeOf(separatorNode).flags & ts.TypeFlags.Null) !== 0) {
    separator = {
      kind: "dynCheck", value: separator,
      type: { kind: "union", unionId: lowerer.unions.intern([{ kind: "nullT" }, UNDEFINED_T]) }, loc,
    };
  }
  if (separator.type.kind === "dyn") {
    separator = {
      kind: "dynCheck", value: separator,
      type: { kind: "union", unionId: lowerer.unions.intern([STRING, F64, BOOL, { kind: "bigint" }, { kind: "nullT" }, UNDEFINED_T]) }, loc,
    };
  }
  const scalar = separator.type.kind === "string" || separator.type.kind === "f64" ||
    separator.type.kind === "bool" || separator.type.kind === "bigint" ||
    (separator.type.kind === "union" && (lowerer.unions.get(separator.type.unionId)?.arms.every((arm) =>
      arm.kind === "string" || arm.kind === "f64" || arm.kind === "bool" ||
      arm.kind === "bigint" || arm.kind === "nullT" || arm.kind === "undefinedT") ?? false));
  if (!scalar) {
    lowerer.unsupported(
      "SC1090",
      separatorNode ?? call,
      `'.split()' on a '${lowerer.fmt(separator.type)}' separator (pass a string, or a regex literal)`,
    );
  }
  const defaultLimit = numLit(4294967295, loc);
  const suppliedLimit = lowerPositionArgument(lowerer, argumentNodes[1], defaultLimit);
  const limit = suppliedLimit.type.kind === "record" && argumentNodes[1]
    ? lowerer.coerceInto(argumentNodes[1], suppliedLimit, DYN) : suppliedLimit;
  const resultType = arrayOf(STRING);
  if (receiver.type.kind === "string" && separator.type.kind === "string" && limit.type.kind === "f64" && !absent) {
    return { kind: "strIntrinsic", method: "split", receiver, args: [separator, limit], type: resultType, loc };
  }
  const key = `str.split:${receiver.type.kind === "union" ? typeKey(receiver.type) : receiver.type.kind}:${typeKey(separator.type)}:${typeKey(limit.type)}:${absent}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%str.split", key);
    const values = [receiver, separator, limit];
    const params = values.map((value, index) => ({ localId: `arg.${index}`, name: `arg${index}`, type: value.type }));
    const rawReceiver = varRef("arg.0", receiver.type, loc);
    const rawSeparator = varRef("arg.1", separator.type, loc);
    const rawLimit = varRef("arg.2", limit.type, loc);
    const stringReceiver = varRef("receiver.0", STRING, loc);
    const numericLimit = varRef("limit.0", F64, loc);
    const stringSeparator = varRef("separator.0", STRING, loc);
    const undefinedTag = separator.type.kind === "union"
      ? lowerer.unions.get(separator.type.unionId)!.arms.findIndex((arm) => arm.kind === "undefinedT") : -1;
    const separatorIsUndefined: IrExpr = absent
      ? { kind: "boolLit", value: true, type: BOOL, loc }
      : undefinedTag >= 0 && separator.type.kind === "union"
        ? { kind: "unionIsTag", unionId: separator.type.unionId, tag: undefinedTag, value: rawSeparator, negated: false, type: BOOL, loc }
        : { kind: "boolLit", value: false, type: BOOL, loc };
    const split: IrExpr = {
      kind: "strIntrinsic", method: "split", receiver: stringReceiver,
      args: [stringSeparator, numericLimit], type: resultType, loc,
    };
    const result: IrExpr = {
      kind: "ternary",
      cond: {
        kind: "bin", op: "===",
        left: { kind: "bin", op: ">>>", left: numericLimit, right: numLit(0, loc), type: F64, loc },
        right: numLit(0, loc), type: BOOL, loc,
      },
      then: { kind: "arrayLit", elems: [], type: resultType, loc },
      else_: {
        kind: "ternary", cond: separatorIsUndefined,
        then: { kind: "arrayLit", elems: [stringReceiver], type: resultType, loc },
        else_: split, type: resultType, loc,
      },
      type: resultType, loc,
    };
    lowerer.widthHelpers.set(key, helper);
    lowerer.liftedFns.push({
      name: helper, params, returnType: resultType,
      locals: [
        ...params.map(param => ({ id: param.localId, name: param.name, type: param.type, mutable: false })),
        { id: "receiver.0", name: "receiver", type: STRING, mutable: false },
        { id: "limit.0", name: "limit", type: F64, mutable: false },
        { id: "separator.0", name: "separator", type: STRING, mutable: false },
      ],
      body: [
        { kind: "varDecl", localId: "receiver.0", init: lowerer.ensureString(rawReceiver, receiverNode), loc },
        { kind: "varDecl", localId: "limit.0", init: positionNumber(lowerer, rawLimit, defaultLimit, argumentNodes[1] ?? call, "string split limit"), loc },
        { kind: "varDecl", localId: "separator.0", init: lowerer.ensureString(rawSeparator, separatorNode ?? call), loc },
        { kind: "return", value: result, loc },
      ],
      loc,
    });
  }
  return { kind: "call", callee: helper, args: [receiver, separator, limit], type: resultType, loc };
}

function lowerRegexSubject(lowerer: Lowerer, node: ts.Expression | undefined, loc: SrcLoc): IrExpr {
  const absent: IrExpr = { kind: "strLit", value: "undefined", type: STRING, loc };
  if (!node) return absent;
  const undefinedArg = lowerStaticallyUndefinedArgument(lowerer, node);
  if (undefinedArg) return defaultAfterUndefined(undefinedArg, absent);
  const value = lowerer.lowerExpr(node);
  if (value.kind === "unitLit") return { kind: "strLit", value: value.unit, type: STRING, loc };
  return lowerer.ensureString(value, node);
}

/** Extract the checker-proven receiver arm from a runtime-optional property
 * read. The receiver is stabilized once before its tag is tested, and a
 * missing value throws the same property-read TypeError Node throws before
 * evaluating method arguments. */
function lowerMethodReceiver(
  lowerer: Lowerer,
  node: ts.Expression,
  expected: IrType,
  member: string,
): IrExpr {
  const lowered = lowerer.lowerExpr(node);
  const optional = lowerer.runtimeOptionalPropertyReceiver(node, lowered, expected, member);
  if (optional) return optional;
  if (typeEquals(lowered.type, expected)) return lowered;
  return lowerer.coerceInto(node, lowered, expected);
}

/** Relative string indexing and code-point decoding over the UTF-16 intrinsics. */
export function lowerStringIndexCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  method: "at" | "codePointAt",
  receiver: IrExpr,
  receiverNode: ts.Node,
  argumentNodes: readonly ts.Expression[],
): IrExpr {
  const loc = locOf(call);
  if (argumentNodes.length > 1 || argumentNodes.some(ts.isSpreadElement)) {
    lowerer.noLowering(`String.prototype.${method} with ${argumentNodes.length} arguments`, call);
  }
  const indexNode = argumentNodes[0];
  let index = lowerPositionArgument(lowerer, indexNode, numLit(0, loc));
  if (indexNode && (index.type.kind === "record" || index.type.kind === "array" || index.type.kind === "func")) {
    index = lowerer.coerceInto(indexNode, index, DYN);
  }
  const valueType = method === "at" ? STRING : F64;
  const resultType = lowerer.withUndefinedArmOf(valueType);
  if (!resultType || resultType.kind !== "union") lowerer.noLowering(`String.prototype.${method} result`, call);
  const undefinedTag = lowerer.armTag(resultType.unionId, UNDEFINED_T);
  const valueTag = lowerer.armTag(resultType.unionId, valueType);
  const key = `str.index:${method}:${typeKey(receiver.type)}:${typeKey(index.type)}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%str.index", key);
    lowerer.widthHelpers.set(key, helper);
    const rawReceiver = varRef("arg.0", receiver.type, loc);
    const rawIndex = varRef("arg.1", index.type, loc);
    const stringReceiver = varRef("receiver.0", STRING, loc);
    const length = varRef("length.0", F64, loc);
    const position = varRef("position.0", F64, loc);
    const first = varRef("first.0", F64, loc);
    const second = varRef("second.0", F64, loc);
    const bin = (op: "<" | ">=" | ">" | "+" | "-" | "*", left: IrExpr, right: IrExpr): IrExpr =>
      ({ kind: "bin", op, left, right, type: op === "<" || op === ">=" || op === ">" ? BOOL : F64, loc });
    const either = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "logical", op: "||", left, right, type: BOOL, loc });
    const wrap = (value: IrExpr): IrExpr => ({ kind: "unionWrap", unionId: resultType.unionId, tag: valueTag, value, type: resultType, loc });
    const miss: IrExpr = {
      kind: "unionWrap", unionId: resultType.unionId, tag: undefinedTag,
      value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: resultType, loc,
    };
    const numeric = positionNumber(lowerer, rawIndex, numLit(0, loc), indexNode ?? call, "string index");
    const numericValue = varRef("numeric.0", F64, loc);
    const body: IrStmt[] = [
      { kind: "varDecl", localId: "receiver.0", init: lowerer.ensureString(rawReceiver, receiverNode), loc },
      { kind: "varDecl", localId: "length.0", init: { kind: "strIntrinsic", method: "length", receiver: stringReceiver, args: [], type: F64, loc }, loc },
      { kind: "varDecl", localId: "numeric.0", init: numeric, loc },
      { kind: "varDecl", localId: "position.0", init: {
        kind: "ternary", cond: { kind: "libCall", fn: "num.isNaN", args: [numericValue], type: BOOL, loc },
        then: numLit(0, loc), else_: { kind: "libCall", fn: "math.trunc", args: [numericValue], type: F64, loc }, type: F64, loc,
      }, loc },
    ];
    if (method === "at") {
      body.push({ kind: "if", cond: bin("<", position, numLit(0, loc)),
        then: [{ kind: "assign", localId: "position.0", value: bin("+", position, length), loc }], else_: null, loc });
    }
    body.push({ kind: "if", cond: either(bin("<", position, numLit(0, loc)), bin(">=", position, length)),
      then: [{ kind: "return", value: miss, loc }], else_: null, loc });
    if (method === "at") {
      body.push({ kind: "return", value: wrap({ kind: "strIntrinsic", method: "charAt", receiver: stringReceiver, args: [position], type: STRING, loc }), loc });
    } else {
      body.push({ kind: "varDecl", localId: "first.0", init: { kind: "strIntrinsic", method: "charCodeAt", receiver: stringReceiver, args: [position], type: F64, loc }, loc });
      body.push({ kind: "if", cond: either(either(bin("<", first, numLit(0xd800, loc)), bin(">", first, numLit(0xdbff, loc))), bin(">=", bin("+", position, numLit(1, loc)), length)),
        then: [{ kind: "return", value: wrap(first), loc }], else_: null, loc });
      body.push({ kind: "varDecl", localId: "second.0", init: { kind: "strIntrinsic", method: "charCodeAt", receiver: stringReceiver, args: [bin("+", position, numLit(1, loc))], type: F64, loc }, loc });
      body.push({ kind: "if", cond: either(bin("<", second, numLit(0xdc00, loc)), bin(">", second, numLit(0xdfff, loc))),
        then: [{ kind: "return", value: wrap(first), loc }], else_: null, loc });
      body.push({ kind: "return", value: wrap(bin("+", bin("+", bin("*", bin("-", first, numLit(0xd800, loc)), numLit(1024, loc)), bin("-", second, numLit(0xdc00, loc))), numLit(0x10000, loc))), loc });
    }
    lowerer.liftedFns.push({
      name: helper,
      params: [{ localId: "arg.0", name: "receiver", type: receiver.type }, { localId: "arg.1", name: "index", type: index.type }],
      returnType: resultType,
      locals: [
        { id: "arg.0", name: "receiver", type: receiver.type, mutable: false },
        { id: "arg.1", name: "index", type: index.type, mutable: false },
        { id: "receiver.0", name: "stringReceiver", type: STRING, mutable: false },
        { id: "length.0", name: "length", type: F64, mutable: false },
        { id: "numeric.0", name: "numeric", type: F64, mutable: false },
        { id: "position.0", name: "position", type: F64, mutable: method === "at" },
        ...(method === "codePointAt" ? [
          { id: "first.0", name: "first", type: F64, mutable: false },
          { id: "second.0", name: "second", type: F64, mutable: false },
        ] : []),
      ],
      body, loc,
    });
  }
  return { kind: "call", callee: helper, args: [receiver, index], type: resultType, loc };
}

function paddingFillString(lowerer: Lowerer, value: IrExpr, node: ts.Node): IrExpr {
  const loc = value.loc;
  if (value.type.kind === "undefinedT" || value.type.kind === "void") return strLit(" ", loc);
  if (value.type.kind === "nullT") return strLit("null", loc);
  if (value.type.kind === "dyn") {
    return {
      kind: "ternary",
      cond: { kind: "dynTest", test: "undefined", value, type: BOOL, loc },
      then: strLit(" ", loc),
      else_: { kind: "libCall", fn: "dyn.toStringCoerce", args: [value], type: STRING, loc },
      type: STRING, loc,
    };
  }
  if (value.type.kind === "union") {
    const unionId = value.type.unionId;
    const arms = lowerer.unions.get(unionId)!.arms;
    let result: IrExpr = strLit(" ", loc);
    for (let tag = arms.length - 1; tag >= 0; tag--) {
      const narrowed: IrExpr = { kind: "unionNarrow", unionId, tag, value, type: arms[tag]!, loc };
      const converted = paddingFillString(lowerer, narrowed, node);
      result = tag === arms.length - 1 ? converted : {
        kind: "ternary",
        cond: { kind: "unionIsTag", unionId, tag, value, negated: false, type: BOOL, loc },
        then: converted, else_: result, type: STRING, loc,
      };
    }
    return result;
  }
  return lowerer.ensureString(value, node);
}

/** Pad arguments are evaluated before receiver/length coercion, while fill
 * conversion runs only if padding is needed. One helper keeps that order for
 * member calls and direct String.prototype calls alike. */
export function lowerStringPaddingCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  method: "padStart" | "padEnd",
  receiver: IrExpr,
  receiverNode: ts.Node,
  argumentNodes: readonly ts.Expression[],
): IrExpr {
  if (argumentNodes.length > 2) {
    lowerer.noLowering(`.${method} with ${argumentNodes.length} arguments`, call);
  }
  const loc = locOf(call);
  const rawLength = lowerPositionArgument(lowerer, argumentNodes[0], numLit(0, loc));
  const maxLength = (rawLength.type.kind === "record" || rawLength.type.kind === "object") && lowerer.dynConvertible(rawLength.type)
    ? lowerer.coerceToExpected(rawLength, DYN) : rawLength;
  const fillNode = argumentNodes[1];
  const undefinedFill = fillNode ? lowerStaticallyUndefinedArgument(lowerer, fillNode) : null;
  const rawFill = !fillNode ? strLit(" ", loc) : undefinedFill
    ? defaultAfterUndefined(undefinedFill, strLit(" ", loc))
    : lowerer.lowerExpr(fillNode);
  const fill = rawFill.type.kind === "nullT"
    ? defaultAfterUndefined(rawFill, strLit("null", loc))
    : (rawFill.type.kind === "record" || rawFill.type.kind === "object") && lowerer.dynConvertible(rawFill.type)
      ? lowerer.coerceToExpected(rawFill, DYN) : rawFill;
  const values = [receiver, maxLength, fill];
  const key = `str.pad:${method}:${values.map(value => typeKey(value.type)).join(":")}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%str.pad", key);
    const params = values.map((value, index) => ({ localId: `arg.${index}`, name: `arg${index}`, type: value.type }));
    const rawReceiver = varRef("arg.0", receiver.type, loc);
    const convertedReceiver: IrExpr = receiver.type.kind === "dyn" ? {
      kind: "ternary",
      cond: { kind: "dynTest", test: "nullish", value: rawReceiver, type: BOOL, loc },
      then: nodeThrowExpr(1, "", `String.prototype.${method} called on null or undefined`, STRING, loc),
      else_: { kind: "libCall", fn: "dyn.toStringCoerce", args: [rawReceiver], type: STRING, loc },
      type: STRING, loc,
    } : lowerer.ensureString(rawReceiver, receiverNode);
    const stringReceiver = varRef("receiver.0", STRING, loc);
    const length = varRef("length.0", F64, loc);
    const fillValue = varRef("arg.2", fill.type, loc);
    const padded: IrExpr = {
      kind: "strIntrinsic", method, receiver: stringReceiver,
      args: [length, paddingFillString(lowerer, fillValue, fillNode ?? call)], type: STRING, loc,
    };
    const result: IrExpr = {
      kind: "ternary",
      cond: {
        kind: "bin", op: ">=", left: length,
        right: {
          kind: "bin", op: "+",
          left: { kind: "strIntrinsic", method: "length", receiver: stringReceiver, args: [], type: F64, loc },
          right: numLit(1, loc), type: F64, loc,
        },
        type: BOOL, loc,
      },
      then: padded, else_: stringReceiver, type: STRING, loc,
    };
    const body: IrStmt[] = [
      { kind: "varDecl", localId: "receiver.0", init: convertedReceiver, loc },
      { kind: "varDecl", localId: "length.0", init: positionNumber(lowerer, varRef("arg.1", maxLength.type, loc), numLit(0, loc), argumentNodes[0] ?? call, "string padding length"), loc },
      { kind: "return", value: result, loc },
    ];
    lowerer.widthHelpers.set(key, helper);
    lowerer.liftedFns.push({
      name: helper, params, returnType: STRING,
      locals: [
        ...params.map(param => ({ id: param.localId, name: param.name, type: param.type, mutable: false })),
        { id: "receiver.0", name: "receiver", type: STRING, mutable: false },
        { id: "length.0", name: "length", type: F64, mutable: false },
      ],
      body, loc,
    });
  }
  return { kind: "call", callee: helper, args: values, type: STRING, loc };
}

/** Regex method calls, both directions: `re.test(s)` on a regex receiver,
 * and `s.replace(re, tpl)` / `s.replaceAll(re, tpl)` / `s.split(re)` on a
 * string receiver whose FIRST ARGUMENT is a regex (the string-pattern
 * overloads keep their island lowering — the argument's mapped type is
 * what routes here, before lowerIslandMethodCall can claim the name).
 * Null when neither shape matches. */
export function lowerRegexMethodCall(lowerer: Lowerer, call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  dynReceiver?: () => IrExpr,): IrExpr | null {
  // chainBlocked, not a raw token test: an optional-chain re-dispatch
  // (`rawName?.match(re)` — the receiver reads back chain-narrowed)
  // rides the same lowering as the plain spelling.
  if (lowerer.chainBlocked(access, call)) return null;
  // A validated dyn receiver (lowerStringMethodCall's story) is a STRING
  // by construction — the symbol gate doesn't apply to `any` receivers.
  if (dynReceiver === undefined && !lowerer.isStdlibMember(access)) return null;
  const name = access.name.text;
  const receiverKind = dynReceiver ? "string" : lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind;
  const lowerReceiver = (): IrExpr => {
    if (dynReceiver) return dynReceiver();
    if (receiverKind === "string") return lowerMethodReceiver(lowerer, access.expression, STRING, access.name.text);
    if (receiverKind === "regex") return lowerMethodReceiver(lowerer, access.expression, { kind: "regex" }, access.name.text);
    return lowerer.lowerExpr(access.expression);
  };
  const loc = locOf(call);
  if (receiverKind === "regex" && name === "toString") {
    if (call.arguments.length !== 0) {
      lowerer.noLowering("RegExp.prototype.toString with arguments", call);
    }
    return { kind: "regexIntrinsic", method: "toString", receiver: lowerReceiver(), args: [], type: STRING, loc };
  }
  if (receiverKind === "regex" && name === "test") {
    if (call.arguments.length > 1 || call.arguments.some(ts.isSpreadElement)) {
      lowerer.noLowering("RegExp.prototype.test with surplus or spread arguments", call);
    }
    const receiver = lowerReceiver();
    const args = [lowerRegexSubject(lowerer, call.arguments[0], loc)];
    return { kind: "regexIntrinsic", method: "test", receiver, args, type: BOOL, loc };
  }
  // `re.exec(s)` returns the exec-shaped string[] | null slice, with
  // numeric lastIndex state for global/sticky regexes. Nonparticipating
  // captures retain match's present undefined element state.
  if (receiverKind === "regex" && name === "exec") {
    if (call.arguments.length > 1 || call.arguments.some(ts.isSpreadElement)) return null;
    const re = lowerReceiver();
    const subject = lowerRegexSubject(lowerer, call.arguments[0], loc);
    const resultT: IrType = { kind: "union", unionId: lowerer.unions.intern([arrayOf(STRING), { kind: "nullT" }]) };
    // The shared match intrinsic takes the string first; preserve exec's
    // receiver-before-subject evaluation order before swapping operands.
    const saved = lowerer.declareHiddenLocal("%execReceiver", re.type);
    const result: IrExpr = { kind: "regexIntrinsic", method: "exec", receiver: subject, args: [varRef(saved.id, re.type, loc)], type: resultT, loc };
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: saved.id, init: re, loc }], result, type: resultT, loc };
  }
  // `s.match(re)` returns all whole matches under /g, otherwise the
  // exec-shaped slice [whole match, ...captures], or null. Non-global /y
  // uses exec's lastIndex transitions. `.groups` reads
  // desugar at their access sites when the regex is statically known
  // (lowerMatchGroupsRead).
  // `s.match(re)` also claims a NULLABLE string receiver (string + unit
  // arms — `process.versions.openssl.match(...)`, the Dict<string>
  // member the node suite's crypto helper reads): the checked
  // extraction narrows to the string arm and a unit value throws the
  // catchable TypeError at the read, where Node's own member read
  // throws — tsc only admits the spelling in JS sources.
  const nullableStringRecv =
    receiverKind === "union" &&
    name === "match" &&
    (() => {
      const t = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
      if (t?.kind !== "union") return false;
      const arms = lowerer.unions.get(t.unionId)?.arms ?? [];
      return arms.some((a) => a.kind === "string") && arms.every((a) => a.kind === "string" || isUnitType(a));
    })();
  if ((receiverKind === "string" || nullableStringRecv) && name === "match") {
    const arg0 = call.arguments[0];
    if (!arg0 || lowerer.mapTypeOf(lowerer.typeOf(arg0))?.kind !== "regex") return null; // string-pattern match: the SC2020 fence
    if (call.arguments.length !== 1) return null;
    const receiver = nullableStringRecv
      ? lowerMethodReceiver(lowerer, access.expression, STRING, access.name.text)
      : lowerReceiver();
    const re = lowerer.lowerExprExpecting(arg0, { kind: "regex" });
    // RegExpMatchArray | null maps to the string[] | null union by
    // itself; intern it directly when the checker's spelling doesn't —
    // or when it maps to something WIDER (an optional-chain call node
    // types `s?.match(re)` with the chain's `| undefined`; the intrinsic
    // itself answers string[] | null, and the chain wrapper widens).
    const exactT: IrType = { kind: "union", unionId: lowerer.unions.intern([arrayOf(STRING), { kind: "nullT" }]) };
    const mapped = lowerer.mapTypeOf(lowerer.typeOf(call));
    const resultT: IrType = mapped && typeEquals(mapped, exactT) ? mapped : exactT;
    return { kind: "regexIntrinsic", method: "match", receiver, args: [re], type: resultT, loc };
  }
  // `s.matchAll(re)` — the every-match iterator drained EAGERLY into a
  // string[][] (one honest match slice per row — match's rule). Lazy vs
  // eager is unobservable here: strings are immutable, and the spec
  // clones the regex at the call, so nothing can perturb the drain. The
  // eager array IS what the two lowered consumers see anyway (the
  // immediate [...spread] and the for-of walk); a stored iterator's
  // .next() fences as an array member like any other. Non-global
  // regexes throw Node's exact TypeError at runtime, catchably
  // (replaceAll's stance).
  if (receiverKind === "string" && name === "matchAll") {
    const arg0 = call.arguments[0];
    if (!arg0 || lowerer.mapTypeOf(lowerer.typeOf(arg0))?.kind !== "regex") return null; // string-pattern form: the SC2020 fence
    if (call.arguments.length !== 1) return null;
    const receiver = lowerReceiver();
    const re = lowerer.lowerExprExpecting(arg0, { kind: "regex" });
    return {
      kind: "regexIntrinsic",
      method: "matchAll",
      receiver,
      args: [re],
      type: arrayOf(arrayOf(STRING)),
     
      loc,
    };
  }
  // `s.search(re)` — the first match's UTF-16 index, or -1. No g/y fence
  // (unlike test/match): Symbol.search neither reads nor writes lastIndex
  // — a fresh exec from position 0, so /g is irrelevant and /y anchors at
  // 0, exactly Node. Never throws.
  if (receiverKind === "string" && name === "search") {
    const arg0 = call.arguments[0];
    if (!arg0 || lowerer.mapTypeOf(lowerer.typeOf(arg0))?.kind !== "regex") return null; // string-pattern form: the SC2020 fence
    if (call.arguments.length !== 1) return null;
    const receiver = lowerReceiver();
    const re = lowerer.lowerExprExpecting(arg0, { kind: "regex" });
    return { kind: "regexIntrinsic", method: "search", receiver, args: [re], type: F64, loc };
  }
  if (
    receiverKind === "string" &&
    (name === "replace" || name === "replaceAll" || name === "split")
  ) {
    const arg0 = call.arguments[0];
    if (!arg0 || lowerer.mapTypeOf(lowerer.typeOf(arg0))?.kind !== "regex") return null;
    const receiver = lowerReceiver();
    // Split's omitted or undefined limit is 2^32-1. Complete it here so
    // the LLVM backend and runtime have one required (regex, limit)
    // shape; an optional-number value selects the default at runtime.
    const args = name === "split"
      ? [lowerer.lowerExprExpecting(arg0, { kind: "regex" }), lowerSplitLimitArg(lowerer, call.arguments[1], loc)]
      : call.arguments.map((a, index) => index === 0 ? lowerer.lowerExprExpecting(a, { kind: "regex" }) : lowerer.lowerExpr(a));
    if (name !== "split") {
      const replacement = args[1];
      const templateType = (type: IrType): boolean => type.kind === "union"
        ? lowerer.unions.get(type.unionId)!.arms.every(templateType)
        : type.kind === "string" || type.kind === "f64" || type.kind === "bool" ||
          type.kind === "bigint" || isUnitType(type);
      // A function replacement (browser, native dyn): matched and called in
      // the module (replaceFn), with (match, ...captures, offset, string,
      // [groups]) and its result ToString'd; lodash's stringToPath, a shader
      // template's slot injection. It once went to the page's String.prototype.replace
      // with the callback crossing as a page function, and the native host,
      // which cannot call back into a compiled function there, handed the
      // string back unchanged. Receiver, pattern and callback evaluate in
      // source order above.
      if (replacement && browserTarget() && nativeDyn() && !templateType(replacement.type) &&
          (replacement.type.kind === "func" || replacement.type.kind === "dyn" || replacement.type.kind === "jsval")) {
        return {
          kind: "regexIntrinsic", method: name === "replace" ? "replaceFn" : "replaceAllFn", receiver,
          args: [args[0]!, lowerer.coerceToExpected(replacement, DYN)], type: STRING, loc,
        };
      }
      if (!replacement || !templateType(replacement.type)) {
        lowerer.unsupported(
          "SC1120",
          call.arguments[1] ?? call,
          "function replacement values (replacements must be string templates)",
        );
      }
      // Array iteration can carry an explicit undefined even when the
      // checker spells string. RegExp replacement applies ToString once,
      // including when the pattern has no match; it does not call that value.
      args[1] = coerceStringSearchValue(lowerer, replacement, call.arguments[1]!, loc);
    }
    return {
      kind: "regexIntrinsic",
      method: name,
      receiver,
      args,
      type: name === "split" ? arrayOf(STRING) : STRING,
      loc,
    };
  }
  return null;
}

/** `s.concat(a, b, …)`: the receiver joined with each argument's ToString, the conversion a template span takes (a
 * down-levelled template literal is a concat chain, `"<".concat(v, "|")`). The arguments convert in order, as the spans
 * of the template literal it stands for do. Null for a spread argument or a receiver that is not a string. */
function lowerStringConcatCall(lowerer: Lowerer, call: ts.CallExpression, access: ts.PropertyAccessExpression,
  dynReceiver: (() => IrExpr) | undefined, argumentNodes: readonly ts.Expression[]): IrExpr | null {
  if (argumentNodes.some((node) => ts.isSpreadElement(node))) return null;
  if (dynReceiver === undefined) {
    const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    const nullableString = receiverIr?.kind === "union" &&
      (lowerer.unions.get(receiverIr.unionId)?.arms.some((arm) => arm.kind === "string") ?? false) &&
      (lowerer.unions.get(receiverIr.unionId)?.arms.every((arm) => arm.kind === "string" || isUnitType(arm)) ?? false);
    if ((receiverIr?.kind !== "string" && !nullableString) || !lowerer.isStdlibMember(access)) return null;
  }
  const receiver = dynReceiver ? dynReceiver() : lowerMethodReceiver(lowerer, access.expression, STRING, "concat");
  const loc = locOf(call);
  return argumentNodes.reduce<IrExpr>((acc, node) => ({ kind: "strConcat", left: acc, right: templateSpanString(lowerer, node), type: STRING, loc }), receiver);
}

/** `s.substr(start, length)` as `substring` over whole positions: a negative start counts from the end, a negative length
 * is none, and a missing one reaches the end. */
function lowerSubstrCall(lowerer: Lowerer, call: ts.CallExpression, receiver: IrExpr, argumentNodes: readonly ts.Expression[]): IrExpr {
  const loc = locOf(call);
  const defaults: IrExpr[] = [numLit(0, loc), { kind: "bin", op: "/", left: numLit(1, loc), right: numLit(0, loc), type: F64, loc }];
  const args = defaults.map((value, i) => lowerPositionArgument(lowerer, argumentNodes[i], value));
  const key = `str.substr:${args.map((arg) => typeKey(arg.type)).join(":")}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%str.substr", key);
    const params = [receiver, ...args].map((arg, i) => ({ localId: `arg.${i}`, name: `arg${i}`, type: arg.type }));
    const text = varRef("arg.0", STRING, loc), start = varRef("start.0", F64, loc), length = varRef("length.0", F64, loc);
    const add = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "bin", op: "+", left, right, type: F64, loc });
    const whole = (i: 0 | 1): IrStmt[] => {
      const raw = varRef(`raw.${i}`, F64, loc);
      return [
        { kind: "varDecl", localId: `raw.${i}`, init: positionNumber(lowerer, varRef(`arg.${i + 1}`, args[i]!.type, loc), defaults[i]!, argumentNodes[i] ?? call, "string position"), loc },
        { kind: "varDecl", localId: i === 0 ? "start.0" : "length.0", init: {
          kind: "ternary", cond: { kind: "libCall", fn: "num.isNaN", args: [raw], type: BOOL, loc },
          then: numLit(0, loc), else_: { kind: "libCall", fn: "math.trunc", args: [raw], type: F64, loc }, type: F64, loc,
        }, loc },
      ];
    };
    const whenNegative = (localId: string, to: IrExpr): IrStmt => ({ kind: "if",
      cond: { kind: "bin", op: "<", left: varRef(localId, F64, loc), right: numLit(0, loc), type: BOOL, loc }, then: [{ kind: "assign", localId, value: to, loc }], else_: null, loc });
    const body: IrStmt[] = [
      ...whole(0), ...whole(1),
      whenNegative("start.0", add(start, { kind: "strIntrinsic", method: "length", receiver: text, args: [], type: F64, loc })),
      whenNegative("start.0", numLit(0, loc)),
      whenNegative("length.0", numLit(0, loc)),
      { kind: "return", value: { kind: "strIntrinsic", method: "substring", receiver: text, args: [start, add(start, length)], type: STRING, loc }, loc },
    ];
    lowerer.widthHelpers.set(key, helper);
    lowerer.liftedFns.push({ name: helper, params, returnType: STRING, body, loc, locals: [
      ...params.map((param) => ({ id: param.localId, name: param.name, type: param.type, mutable: false })),
      ...["raw.0", "raw.1"].map((id) => ({ id, name: "raw", type: F64, mutable: false })),
      ...["start.0", "length.0"].map((id) => ({ id, name: id.slice(0, -2), type: F64, mutable: true })),
    ] });
  }
  return { kind: "call", callee: helper, args: [receiver, ...args], type: STRING, loc };
}

/** `s.slice(1, 4)` and friends → strIntrinsic. Null when this isn't an
 * ambient string method call (caller keeps its generic rejection).
 * Complete position defaults and conversions here before code generation. */
export function lowerStringMethodCall(lowerer: Lowerer, call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  dynReceiver?: () => IrExpr,
  argumentNodes: readonly ts.Expression[] = call.arguments,
): IrExpr | null {
  if (lowerer.chainBlocked(access, call)) return null;
  if (dynReceiver === undefined && access.name.text === "localeCompare") return lowerLocaleCompareCall(lowerer, call, access);
  if (access.name.text === "concat") return lowerStringConcatCall(lowerer, call, access, dynReceiver, argumentNodes);
  if (dynReceiver === undefined && access.name.text === "substr" && argumentNodes === call.arguments && stringPrimitiveInvokes(lowerer, access)) {
    return lowerStringPrimitiveInvoke(lowerer, call, access, STRING);
  }
  const entry = own(STR_METHODS, access.name.text);
  const indexMethod = STRING_INDEX_METHODS.has(access.name.text) ? access.name.text as "at" | "codePointAt" : null;
  const replaceMethod = STRING_REPLACE_METHODS.has(access.name.text) ? access.name.text as "replace" | "replaceAll" : null;
  const substr = access.name.text === "substr";
  if (!entry && !indexMethod && !replaceMethod && !substr) return null;
  // A validated dyn receiver (`pkg.name.replace(...)` on a JSON.parse
  // value) arrives pre-extracted through `dynReceiver`; its checker type
  // is `any`, so the type/symbol gates don't apply — the dyn value's
  // methods can only BE the string intrinsics.
  if (dynReceiver === undefined) {
    const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    const nullableString = receiverIr?.kind === "union" &&
      (lowerer.unions.get(receiverIr.unionId)?.arms.some((arm) => arm.kind === "string") ?? false) &&
      (lowerer.unions.get(receiverIr.unionId)?.arms.every((arm) => arm.kind === "string" || isUnitType(arm)) ?? false);
    // `require.main?.filename.startsWith(...)`: the checker types the
    // receiver `string | undefined` (the chain's short-circuit arm), but
    // the entry-module fold lowers it to a compile-time STRING — the
    // suite harness's skip() shape. Everything else keeps the strict
    // string gate.
    if (receiverIr?.kind !== "string" && !nullableString && !isRequireMainFilename(lowerer, access.expression)) return null;
    if (!lowerer.isStdlibMember(access)) return null;
  }
  // The lib declares optional parameters beyond some lowered forms; fence
  // those arities instead of passing arguments the runtime doesn't take.
  if (argumentNodes.length < (entry?.minArgs ?? 0) || argumentNodes.length > (entry?.maxArgs ?? (replaceMethod || substr ? 2 : 1))) {
    lowerer.noLowering(
      `.${access.name.text} with ${argumentNodes.length} argument${argumentNodes.length === 1 ? "" : "s"} on strings`,
      call,
    );
  }
  const receiver = dynReceiver
    ? dynReceiver()
    : lowerMethodReceiver(lowerer, access.expression, STRING, access.name.text);
  const loc = locOf(call);
  if (replaceMethod) return lowerStringReplacement(lowerer, call, replaceMethod, receiver, argumentNodes);
  if (indexMethod) return lowerStringIndexCall(lowerer, call, indexMethod, receiver, access.expression, argumentNodes);
  if (substr) return lowerSubstrCall(lowerer, call, receiver, argumentNodes);
  if (!entry) return null;
  if (entry.method === "normalize") {
    const form = argumentNodes[0];
    const value = form ? lowerOptionalArgument(lowerer, form, STRING, strLit("NFC", loc)) : strLit("NFC", loc);
    return { kind: "strIntrinsic", method: "normalize", receiver, args: [value], type: STRING, loc };
  }
  if (entry.method === "split") return lowerStringSplitCall(lowerer, call, receiver, access.expression, argumentNodes);
  if (entry.method === "padStart" || entry.method === "padEnd") {
    return lowerStringPaddingCall(lowerer, call, entry.method, receiver, access.expression, argumentNodes);
  }
  // IsRegExp: includes/startsWith/endsWith refuse a regex search value with a TypeError, and Symbol.match decides what
  // counts as one. A search value that may be an object (untyped, a regex, any other object) takes the untyped call:
  // the page's own method under engine dyn, the native string method and its IsRegExp test under native dyn.
  if ((entry.method === "includes" || entry.method === "startsWith" || entry.method === "endsWith") && argumentNodes.length >= 1) {
    const needleType = lowerer.mapTypeOf(lowerer.typeOf(argumentNodes[0]!));
    if (needleType && mayHoldObject(lowerer, needleType)) {
      const recv = lowerer.coerceToExpected(receiver, DYN);
      const args = argumentNodes.map((node) => lowerer.coerceToExpected(lowerer.lowerExpr(node), DYN));
      const invoke: IrExpr = { kind: "dynInvoke", recv, method: entry.method, calleeName: `String.prototype.${entry.method}`, args, type: DYN, loc };
      return lowerer.coerceToExpected(invoke, entry.result);
    }
  }
  const searchMethod = entry.method === "indexOf" || entry.method === "includes" ||
    entry.method === "startsWith" || entry.method === "endsWith";
  if (searchMethod && argumentNodes.length < 2) {
    const needle = lowerStringSearchArgument(lowerer, argumentNodes[0], loc);
    return { kind: "strIntrinsic", method: entry.method, receiver, args: [needle], type: entry.result, loc };
  }
  if (searchMethod && argumentNodes.length === 2) {
    const needleNode = argumentNodes[0]!;
    const undefinedArg = lowerStaticallyUndefinedArgument(lowerer, needleNode);
    let needle = undefinedArg
      ? defaultAfterUndefined(undefinedArg, strLit("undefined", loc))
      : lowerer.lowerExpr(needleNode);
    if (isUnitType(needle.type)) needle = coerceStringSearchValue(lowerer, needle, needleNode, loc);
    const scalarUnion = needle.type.kind === "union" &&
      (lowerer.unions.get(needle.type.unionId)?.arms.every((arm) =>
        arm.kind === "string" || arm.kind === "f64" || arm.kind === "bool" || arm.kind === "bigint" || isUnitType(arm)) ?? false);
    const scalarNeedle = needle.type.kind === "f64" || needle.type.kind === "bool" || needle.type.kind === "bigint" || scalarUnion;
    if (needle.type.kind !== "string" && needle.type.kind !== "dyn" && !scalarNeedle) {
      lowerer.noLowering(`.${entry.method} with '${lowerer.fmt(needle.type)}' search values`, call);
    }
    const defaultPosition: IrExpr = entry.method === "endsWith"
      ? { kind: "bin", op: "/", left: numLit(1, loc), right: numLit(0, loc), type: F64, loc }
      : numLit(0, loc);
    const position = lowerPositionArgument(lowerer, argumentNodes[1], defaultPosition);
    if (needle.type.kind === "string" && (position.type.kind === "f64" || position.type.kind === "jsval")) {
      return { kind: "strIntrinsic", method: entry.method, receiver, args: [needle, position], type: entry.result, loc };
    }
    const key = `str.positions:${entry.method}:${typeKey(needle.type)}:${typeKey(position.type)}`;
    let helper = lowerer.widthHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%str.positions", key);
      const params = [receiver, needle, position].map((arg, index) => ({ localId: `arg.${index}`, name: `arg${index}`, type: arg.type }));
      const coerceNeedle = needle.type.kind !== "string";
      const search: IrExpr = coerceNeedle ? varRef("search.0", STRING, loc) : varRef("arg.1", STRING, loc);
      const result: IrExpr = {
        kind: "strIntrinsic", method: entry.method, receiver: varRef("arg.0", STRING, loc),
        args: [
          search,
          positionNumber(lowerer, varRef("arg.2", position.type, loc), defaultPosition, argumentNodes[1]!, "string position"),
        ],
        type: entry.result, loc,
      };
      const locals = params.map(param => ({ id: param.localId, name: param.name, type: param.type, mutable: false }));
      const body: IrStmt[] = [];
      if (coerceNeedle) {
        const value = varRef("arg.1", needle.type, loc);
        const init: IrExpr = needle.type.kind === "dyn"
          ? { kind: "libCall", fn: "dyn.toStringCoerce", args: [value], type: STRING, loc }
          : coerceStringSearchValue(lowerer, value, needleNode, loc);
        locals.push({ id: "search.0", name: "search", type: STRING, mutable: false });
        body.push({ kind: "varDecl", localId: "search.0", init, loc });
      }
      body.push({ kind: "return", value: result, loc });
      lowerer.widthHelpers.set(key, helper);
      lowerer.liftedFns.push({
        name: helper, params, returnType: entry.result,
        locals, body, loc,
      });
    }
    return { kind: "call", callee: helper, args: [receiver, needle, position], type: entry.result, loc };
  }
  if (entry.method === "charAt" || entry.method === "charCodeAt" || entry.method === "slice" || entry.method === "substring" || entry.method === "repeat") {
    const defaults: IrExpr[] = [numLit(0, loc)];
    if (entry.method === "slice" || entry.method === "substring") {
      defaults.push({ kind: "bin", op: "/", left: numLit(1, loc), right: numLit(0, loc), type: F64, loc });
    }
    const args = defaults.map((value, index) => lowerPositionArgument(lowerer, argumentNodes[index], value));
    const subject = entry.method === "repeat" ? "string repeat count" : "string position";
    // Keep ordinary numeric calls on the direct intrinsic path, including the
    // existing boundary validation for island values in numeric slots.
    if (args.every(arg => arg.type.kind === "f64" || arg.type.kind === "jsval")) {
      return { kind: "strIntrinsic", method: entry.method, receiver, args, type: entry.result, loc };
    }
    // A helper evaluates all arguments before conversions can invoke hooks or
    // throw. Its parameters also give owned strings/unions a per-call lifetime
    // when the call occurs in a loop condition or short-circuit expression.
    const key = `str.positions:${entry.method}:${args.map(arg => typeKey(arg.type)).join(":")}`;
    let helper = lowerer.widthHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%str.positions", key);
      const params = [receiver, ...args].map((arg, index) => ({ localId: `arg.${index}`, name: `arg${index}`, type: arg.type }));
      const result: IrExpr = {
        kind: "strIntrinsic", method: entry.method, receiver: varRef("arg.0", STRING, loc),
        args: args.map((arg, index) => positionNumber(lowerer, varRef(`arg.${index + 1}`, arg.type, loc), defaults[index]!, argumentNodes[index] ?? call, subject)),
        type: entry.result, loc,
      };
      lowerer.widthHelpers.set(key, helper);
      lowerer.liftedFns.push({
        name: helper, params, returnType: entry.result,
        locals: params.map(param => ({ id: param.localId, name: param.name, type: param.type, mutable: false })),
        body: [{ kind: "return", value: result, loc }], loc,
      });
    }
    return { kind: "call", callee: helper, args: [receiver, ...args], type: entry.result, loc };
  }
  const args = argumentNodes.map((a) => lowerer.lowerExpr(a));
  return {
    kind: "strIntrinsic",
    method: entry.method,
    receiver,
    args,
    type: entry.result,
    loc: locOf(call),
  };
}

/** `a.localeCompare(b)` — the one-argument form only (locales/options
 * select ICU collations that do not exist here). Lowers to an interned
 * synthetic function returning -1/0/1 by CODE-UNIT order — the same
 * ordering as the string relational operators — NOT Node's ICU default
 * collation: a documented divergence (SEMANTICS.md; e.g. Node says
 * "a" < "B" under ICU while code units say "B" < "a"). For same-case
 * ASCII the orders agree. The WasmGC backend replaces calls to this helper
 * with its host's `str.localeCompare` (the page's ICU collation). Null when
 * the receiver isn't a stdlib string (caller keeps its generic rejection). */
/** Whether a string method call with no static lowering can run as an untyped receiver's call does (dynInvoke on the
 * string: the WasmGC backend's primitive-method dispatch), so the method's whole JavaScript behavior applies. */
function stringPrimitiveInvokes(lowerer: Lowerer, access: ts.PropertyAccessExpression, native = false): boolean {
  if (!nativeDyn() || !wasmGcLaneTarget() || (llvmLaneTarget() && !(native && nativePageWithoutEngine())) || !lowerer.isStdlibMember(access)) return false;
  return lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind === "string";
}

/** `s.<method>(...args)` as an untyped receiver's call (stringPrimitiveInvokes), its dyn result converted to `result`. */
function lowerStringPrimitiveInvoke(lowerer: Lowerer, call: ts.CallExpression, access: ts.PropertyAccessExpression, result: IrType): IrExpr {
  const loc = locOf(call);
  const receiver = lowerMethodReceiver(lowerer, access.expression, STRING, access.name.text);
  const args = call.arguments.map((a) => lowerer.lowerExprExpecting(a, DYN));
  const invoke: IrExpr = { kind: "dynInvoke", recv: lowerer.coerceToExpected(receiver, DYN), method: access.name.text,
    calleeName: access.getText(), args, type: DYN, loc };
  return lowerer.coerceToExpected(invoke, result);
}

/** Whether a value of type `t` may be an object (so a regex, or an object whose Symbol.match says it is one): anything but
 * strings, numbers, booleans, bigints, undefined, null and unions of those. */
function mayHoldObject(lowerer: Lowerer, t: IrType): boolean {
  if (t.kind === "string" || t.kind === "f64" || t.kind === "bool" || t.kind === "bigint" || isUnitType(t)) return false;
  if (t.kind === "union") return (lowerer.unions.get(t.unionId)?.arms ?? []).some((arm) => mayHoldObject(lowerer, arm));
  return true;
}

/** The `str.localeCompareOptions` code of `a.localeCompare(b, locale, options)` when the runtime's root-locale collation
 * answers it: the locale `undefined` or an English one, and an options literal of `numeric: <true|false>` and
 * `sensitivity: "base" | "accent" | "variant"`. Null for anything else, and for the one-argument call. */
function localeCompareOptions(lowerer: Lowerer, call: ts.CallExpression): number | null {
  const [, locale, options] = call.arguments;
  if (locale === undefined || call.arguments.length > 3) return null;
  const absent = (e: ts.Expression): boolean => ts.isIdentifier(e) && e.text === "undefined" && (lowerer.typeOf(e).flags & ts.TypeFlags.Undefined) !== 0;
  if (!absent(locale) && !(ts.isStringLiteral(locale) && /^en(-[A-Z]{2})?$/.test(locale.text))) return null;
  if (options === undefined || absent(options)) return 6;
  if (!ts.isObjectLiteralExpression(options)) return null;
  let numeric = 0, levels = 6;
  for (const property of options.properties) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) return null;
    const value = property.initializer;
    if (property.name.text === "numeric" && (value.kind === ts.SyntaxKind.TrueKeyword || value.kind === ts.SyntaxKind.FalseKeyword)) numeric = value.kind === ts.SyntaxKind.TrueKeyword ? 1 : 0;
    else if (property.name.text === "sensitivity" && ts.isStringLiteral(value) && (value.text === "base" || value.text === "accent" || value.text === "variant")) {
      levels = value.text === "base" ? 2 : value.text === "accent" ? 4 : 6;
    } else return null;
  }
  return numeric + levels;
}

function lowerLocaleCompareCall(lowerer: Lowerer, call: ts.CallExpression,
  access: ts.PropertyAccessExpression,): IrExpr | null {
  const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
  if (receiverIr?.kind !== "string") return null;
  if (!lowerer.isStdlibMember(access)) return null;
  const loc = locOf(call);
  // Locales or options under native dyn (WasmGC, and a native page): the string's own method, as an untyped receiver's
  // call runs it (the host's localeCompare, which takes them).
  if (call.arguments.length > 1 && call.arguments.length <= 3 && !call.arguments.some(ts.isSpreadElement) && stringPrimitiveInvokes(lowerer, access, true)) {
    return lowerStringPrimitiveInvoke(lowerer, call, access, F64);
  }
  const options = llvmLaneTarget() ? localeCompareOptions(lowerer, call) : null;
  if (call.arguments.length !== 1 && options === null) {
    lowerer.noLowering(
      `.localeCompare with ${call.arguments.length} arguments`,
      call,
      "the locales/options parameters select ICU collations that have no lowering — " +
        (llvmLaneTarget() ? "pass the comparison string alone, or with no locale or an English one and the constant options numeric and sensitivity" : "pass exactly the comparison string"),
    );
  }
  const receiver = lowerMethodReceiver(lowerer, access.expression, STRING, access.name.text);
  const lowered = lowerer.lowerExpr(call.arguments[0]!);
  // An untyped argument (a field of records JavaScript built from Object.entries) converts as localeCompare's own
  // ToString does.
  const arg = lowered.type.kind === "dyn" ? lowerer.ensureString(lowered, call.arguments[0]!) : lowered;
  if (arg.type.kind !== "string") lowerer.badType(call.arguments[0]!, lowerer.typeOf(call.arguments[0]!));
  // The LLVM lane: the runtime's root-locale collation (scr_str_locale_compare), Node's default with no locales.
  if (llvmLaneTarget() && options !== null && options !== 6) return { kind: "libCall", fn: "str.localeCompareOptions", args: [receiver, arg, numLit(options, loc)], type: F64, loc };
  if (llvmLaneTarget()) return { kind: "libCall", fn: "str.localeCompare", args: [receiver, arg], type: F64, loc };
  const key = "localeCompare";
  let helper = lowerer.arrHofHelpers.get(key);
  if (!helper) {
    helper = `%str.localeCompare`;
    lowerer.arrHofHelpers.set(key, helper);
    lowerer.liftedFns.push(buildLocaleCompareFn(helper, loc));
  }
  return { kind: "call", callee: helper, args: [receiver, arg], type: F64, loc };
}

/** `return a < b ? -1 : a > b ? 1 : 0` over the strCmp primitive (the
 * relational operators' exact machinery — one interned helper, no new IR
 * or runtime surface). */
function buildLocaleCompareFn(name: string, loc: SrcLoc): IrFunction {

  const cmp = (op: "<" | ">"): IrExpr => ({ kind: "strCmp", op, left: varRef("a.0", STRING, loc), right: varRef("b.0", STRING, loc), type: BOOL, loc });
  const body: IrStmt[] = [
    {
      kind: "return",
      value: {
        kind: "ternary",
        cond: cmp("<"),
        then: numLit(-1, loc),
        else_: { kind: "ternary", cond: cmp(">"), then: numLit(1, loc), else_: numLit(0, loc), type: F64, loc },
        type: F64,
        loc,
      },
      loc,
    },
  ];
  return {
    name,
    params: [
      { localId: "a.0", name: "a", type: STRING },
      { localId: "b.0", name: "b", type: STRING },
    ],
    returnType: F64,
    locals: [
      { id: "a.0", name: "a", type: STRING, mutable: true },
      { id: "b.0", name: "b", type: STRING, mutable: true },
    ],
    body,
    loc,
  };
}
