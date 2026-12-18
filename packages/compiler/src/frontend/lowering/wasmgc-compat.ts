/* Upstream IR forms on the WasmGC emitter.
 *
 * The rebased front end emits some IR that upstream's runtime answers and
 * the WasmGC emitter has no case for. Where the fork's model gives the same
 * program a meaning with forms that emitter has, this pass rewrites the
 * finished module into them, for the WasmGC emitter only
 * (wasmGcEmitterTarget); the native lanes keep upstream's IR.
 *
 * Record presence. Upstream gives a record field slot an ABSENT state
 * (fieldAbsent: an omitted or deleted optional property) that presence
 * tests observe (recordHas), and a null-prototype flag on index-signature
 * records (recordNullProto). On the WasmGC emitter a record keeps the
 * fork's model, where an undefined-armed field holding undefined is a
 * missing property (SEMANTICS.md 36) and a record always has
 * Object.prototype:
 *
 *   fieldAbsent            -> the slot's undefined (the union's undefined
 *                             arm, or the dyn undefined)
 *   recordHas(r, f)        -> r.f is not undefined (true for a field whose
 *                             type cannot hold undefined)
 *   recordNullProto(r)     -> false
 *
 * Checked-dynamic objects:
 *
 *   dyn.in, dyn.definePropertyShapes, dyn.definePropsShapes,
 *   dyn.isExtensibleQuery, dyn.isSealedQuery, dyn.destructureRest,
 *   dyn.collectionGetPrototype
 *                          -> the fork's call of the same operands
 *                             (WASMGC_LIB_NAMES)
 *   dyn.objKeyStrings(v)   -> the checked conversion of dyn.objKeys(v) to
 *                             string[] (Object.keys as a native array)
 *   dyn.objValueList(v)    -> the checked conversion of dyn.objValues(v)
 *
 * Dyn methods: dyn.valueOf(x, name) -> the dynInvoke of valueOf (the fork's
 * call: the receiver's own or the page's).
 *
 * Caught values: caughtTest "dynamic" (upstream's second payload kind, a
 * value thrown as unknown) -> false: the WasmGC emitter's caught value is
 * one kind, which its native tests answer.
 *
 * Collections: a Map or Set walk's iterStart (the first live index) -> 0.
 *
 * Integrity: record.isFrozen(r), array.isFrozen(a) -> dyn.isFrozen of the
 * boxed value (the fork's Object.isFrozen).
 *
 * String cursors: upstream walks a string's code points (for-of, yield*,
 * iterator adapters) with a byte cursor over its WTF-8 data (cpAtByte,
 * byteLength); the WasmGC emitter's strings are UTF-16, and the fork's walk
 * is the same loop over code units: cpAtByte -> cpAt, a string's
 * byteLength -> length. Both only ever appear together in those cursor
 * loops. The code-point split, str.codePoints(s) (Array.from(s), [...s]),
 * is the fork's %str.chars helper: that same loop as a function. A
 * matchAll whose rows are only read by element (matchAllCaptures) is the
 * full matchAll.
 *
 * TextDecoder: a decoder's streaming state starts as the fork's empty dyn
 * object (text.decoderState() -> {}), a literal option's conversion
 * (text.decoderFlagValue) is ToBoolean (toBool), and upstream's input conversion of a
 * non-byte input, text.decoderInput(input, encoding, state, stream), is the
 * fork's bytes.bufferSource(input) (the other operands are reads the
 * decoder's call makes again). */
import { dynUndefinedExpr, helperLoc, varRef } from "../../ir/build.js";
import {
  arrayOf,
  BOOL,
  DYN,
  F64,
  STRING,
  UNDEFINED_T,
  type IrExpr,
  type IrFunction,
  type IrStmt,
  type SrcLoc,
  type IrModule,
  type IrRecordShape,
  type IrUnionDef,
} from "../../ir/ir.js";
import { assignLegacyTiers } from "../../ir/tiers.js";
import { transformStmtList } from "../../ir/traverse.js";
import type { IrLibFn } from "../../ir/builtin-signatures.js";

/** Upstream library calls whose operands and answer are those of a call
 * the WasmGC emitter has (upstream split them off for a runtime-only
 * distinction the fork's model does not draw there). */
const WASMGC_LIB_NAMES: Readonly<Record<string, IrLibFn>> = {
  // `in` with a runtime key: the fork's own-or-inherited test.
  "dyn.in": "dyn.hasKey",
  // A descriptor built by an expression: the emitter's defineProperty reads
  // any object.
  "dyn.definePropertyShapes": "dyn.defineProperty",
  "dyn.definePropsShapes": "dyn.defineProps",
  // Object.isExtensible / isSealed of a value known only at run time.
  "dyn.isExtensibleQuery": "dyn.isExtensible",
  "dyn.isSealedQuery": "dyn.isSealed",
  // An array pattern with a rest element over a dyn source: the fork packs
  // the whole iteration (the rest slices the pack).
  "dyn.destructureRest": "dyn.iterPack",
  // Object.getPrototypeOf of a Map, Set or weak collection: the page's.
  "dyn.collectionGetPrototype": "dyn.getPrototype",
};

/** A read or literal whose evaluation can be dropped. */
function pureOperand(e: IrExpr): boolean {
  switch (e.kind) {
    case "varRef":
    case "numLit":
    case "boolLit":
    case "strLit":
    case "unitLit":
      return true;
    case "recordGet":
      return pureOperand(e.obj);
    case "dynFrom":
      return pureOperand(e.value);
    default:
      return false;
  }
}

/** Rewrites the module in place; answers how many nodes it rewrote. */
export function lowerUpstreamFormsForWasmGc(mod: IrModule): number {
  const shapes = new Map<string, IrRecordShape>();
  for (const shape of mod.records ?? []) shapes.set(shape.id, shape);
  const unions = new Map<string, IrUnionDef>();
  for (const union of mod.unions ?? []) unions.set(union.id, union);
  const undefinedTag = (unionId: string): number =>
    unions.get(unionId)?.arms.findIndex((arm) => arm.kind === "undefinedT") ?? -1;
  let rewrites = 0;
  const added = new Map<string, IrFunction>();
  // An assignment statement whose value is a unit literal (a union receiver's
  // field write of `undefined`, which the fork lowered as a statement): its
  // statements alone, since the WasmGC emitter has no bare unit value.
  const stmt = (s: IrStmt): IrStmt => {
    // Upstream's guard for the Node globals the native runtime lacks: the
    // page's global object answers for itself.
    if (s.kind === "exprStmt" && s.expr.kind === "libCall" && s.expr.fn === "global.hostAbsent") {
      rewrites++;
      return { kind: "block", body: [], loc: s.loc };
    }
    if (s.kind === "exprStmt" && s.expr.kind === "seqExpr" && s.expr.result.kind === "unitLit") {
      rewrites++;
      return { kind: "block", body: s.expr.stmts, loc: s.loc };
    }
    return s;
  };
  const expr = (e: IrExpr): IrExpr => {
    switch (e.kind) {
      case "fieldAbsent": {
        rewrites++;
        if (e.unionId !== undefined) {
          const tag = undefinedTag(e.unionId);
          if (tag >= 0)
            return {
              kind: "unionWrap",
              unionId: e.unionId,
              tag,
              value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: e.loc },
              type: e.type,
              loc: e.loc,
            };
        }
        return dynUndefinedExpr(e.loc);
      }
      case "recordHas": {
        rewrites++;
        const field = shapes.get(e.shapeId)?.fields.find((f) => f.name === e.field);
        if (field === undefined) return { kind: "boolLit", value: true, type: BOOL, loc: e.loc };
        const read: IrExpr = {
          kind: "recordGet",
          obj: e.obj,
          shapeId: e.shapeId,
          field: e.field,
          type: field.type,
          loc: e.loc,
        };
        if (field.type.kind === "union") {
          const tag = undefinedTag(field.type.unionId);
          if (tag >= 0)
            return {
              kind: "unionIsTag",
              unionId: field.type.unionId,
              tag,
              negated: true,
              value: read,
              type: BOOL,
              loc: e.loc,
            };
        }
        if (field.type.kind === "dyn")
          return {
            kind: "unary",
            op: "!",
            operand: { kind: "dynTest", test: "undefined", value: read, type: BOOL, loc: e.loc },
            type: BOOL,
            loc: e.loc,
          };
        return { kind: "boolLit", value: true, type: BOOL, loc: e.loc };
      }
      case "strIntrinsic":
        if (e.method === "cpAtByte") {
          rewrites++;
          return { ...e, method: "cpAt" };
        }
        if (e.method === "byteLength") {
          rewrites++;
          return { ...e, method: "length" };
        }
        return e;
      case "regexIntrinsic":
        // matchAll rows a program only reads by element: the full rows.
        if (e.method === "matchAllCaptures") {
          rewrites++;
          return { ...e, method: "matchAll" };
        }
        return e;
      case "recordNullProto":
        rewrites++;
        return { kind: "boolLit", value: false, type: BOOL, loc: e.loc };
      case "caughtTest":
        // Upstream's second caught payload, a value thrown as unknown beside
        // the native one: the WasmGC emitter's caught value is one kind, which
        // the native tests answer (the fork's model), so it never holds one.
        if (e.test === "dynamic") {
          rewrites++;
          return { kind: "boolLit", value: e.negated === true, type: BOOL, loc: e.loc };
        }
        return e;
      case "mapIntrinsic":
      case "setIntrinsic":
        // The first live index is an optimization (a deleted prefix skipped
        // once): from 0 the walk skips the dead entries itself.
        if (e.method === "iterStart") {
          rewrites++;
          const zero: IrExpr = { kind: "numLit", value: 0, type: F64, loc: e.loc };
          return e.receiver.kind === "varRef"
            ? zero
            : {
                kind: "seqExpr",
                stmts: [{ kind: "exprStmt", expr: e.receiver, loc: e.loc }],
                result: zero,
                type: F64,
                loc: e.loc,
              };
        }
        return e;
      case "libCall":
        const renamed = WASMGC_LIB_NAMES[e.fn];
        if (renamed !== undefined) {
          rewrites++;
          return { ...e, fn: renamed };
        }
        if (e.fn === "dyn.objValueList") {
          rewrites++;
          return {
            kind: "dynCheck",
            value: { kind: "libCall", fn: "dyn.objValues", args: e.args, type: DYN, loc: e.loc },
            type: e.type,
            loc: e.loc,
          };
        }
        if ((e.fn === "record.isFrozen" || e.fn === "array.isFrozen") && e.args.length === 1) {
          rewrites++;
          return {
            ...e,
            fn: "dyn.isFrozen",
            args: [{ kind: "dynFrom", value: e.args[0]!, type: DYN, loc: e.loc }],
          };
        }
        // x.valueOf() of a dyn receiver: the fork's method call (the page or
        // the receiver's own valueOf answers).
        if (e.fn === "dyn.valueOf" && e.args.length === 2 && e.args[1]!.kind === "strLit") {
          rewrites++;
          return {
            kind: "dynInvoke",
            recv: e.args[0]!,
            method: "valueOf",
            calleeName: e.args[1]!.value,
            args: [],
            type: DYN,
            loc: e.loc,
          };
        }
        if (e.fn === "str.codePoints" && e.args.length === 1) {
          rewrites++;
          if (!added.has(STR_CHARS) && !mod.functions.some((f) => f.name === STR_CHARS))
            added.set(STR_CHARS, buildStrCharsFn(e.loc));
          return { kind: "call", callee: STR_CHARS, args: [e.args[0]!], type: e.type, loc: e.loc };
        }
        // A literal option's WebIDL boolean conversion: ToBoolean.
        if (e.fn === "text.decoderFlagValue" && e.args.length === 1) {
          rewrites++;
          return { kind: "toBool", operand: e.args[0]!, type: BOOL, loc: e.loc };
        }
        if (e.fn === "text.decoderState" && e.args.length === 0) {
          rewrites++;
          return { kind: "dynObjLit", fields: [], type: DYN, loc: e.loc };
        }
        // The producers pass reads and literals beside the input; anything
        // else stays the emitter's own error.
        if (e.fn === "text.decoderInput" && e.args.length >= 1 && e.args.slice(1).every(pureOperand)) {
          rewrites++;
          return { kind: "libCall", fn: "bytes.bufferSource", args: [e.args[0]!], type: e.type, loc: e.loc };
        }
        if (e.fn === "dyn.objKeyStrings") {
          rewrites++;
          return {
            kind: "dynCheck",
            value: { kind: "libCall", fn: "dyn.objKeys", args: e.args, type: DYN, loc: e.loc },
            type: e.type,
            loc: e.loc,
          };
        }
        return e;
      default:
        return e;
    }
  };
  for (const fn of mod.functions) {
    const before = rewrites;
    const body = transformStmtList(fn.body, { expr, stmt });
    if (rewrites !== before) {
      fn.body = body;
      // A rewrite can put a dynamic operation in a static function (the
      // decoder's empty state): its tier follows its body, as it did in the
      // fork.
      if (fn.tier !== "dynamic") assignLegacyTiers([fn]);
    }
  }
  mod.functions.push(...added.values());
  return rewrites;
}

/** The fork's code-point split helper (lower-containers.ts strCharsCall):
 *
 *   out = []; i = 0;
 *   while (i < s.length) { ch = cpAt(s, i); i += ch.length; out.push(ch); }
 *   return out;
 */
const STR_CHARS = "%str.chars";
function buildStrCharsFn(at: SrcLoc): IrFunction {
  const loc = helperLoc(at);
  const outT = arrayOf(STRING);
  const sLen = (recv: IrExpr): IrExpr => ({
    kind: "strIntrinsic",
    method: "length",
    receiver: recv,
    args: [],
    type: F64,
    loc,
  });
  return {
    name: STR_CHARS,
    params: [{ localId: "s.0", name: "s", type: STRING }],
    returnType: outT,
    locals: [
      { id: "s.0", name: "s", type: STRING, mutable: true },
      { id: "out.0", name: "out", type: outT, mutable: false },
      { id: "i.0", name: "i", type: F64, mutable: true },
      { id: "ch.0", name: "ch", type: STRING, mutable: false },
    ],
    body: [
      { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
      { kind: "varDecl", localId: "i.0", init: { kind: "numLit", value: 0, type: F64, loc }, loc },
      {
        kind: "while",
        cond: {
          kind: "bin",
          op: "<",
          left: varRef("i.0", F64, loc),
          right: sLen(varRef("s.0", STRING, loc)),
          type: BOOL,
          loc,
        },
        body: [
          {
            kind: "varDecl",
            localId: "ch.0",
            init: {
              kind: "strIntrinsic",
              method: "cpAt",
              receiver: varRef("s.0", STRING, loc),
              args: [varRef("i.0", F64, loc)],
              type: STRING,
              loc,
            },
            loc,
          },
          {
            kind: "assign",
            localId: "i.0",
            value: {
              kind: "bin",
              op: "+",
              left: varRef("i.0", F64, loc),
              right: sLen(varRef("ch.0", STRING, loc)),
              type: F64,
              loc,
            },
            loc,
          },
          {
            kind: "exprStmt",
            expr: {
              kind: "arrIntrinsic",
              method: "push",
              receiver: varRef("out.0", outT, loc),
              args: [varRef("ch.0", STRING, loc)],
              type: F64,
              loc,
            },
            loc,
          },
        ],
        loc,
      },
      { kind: "return", value: varRef("out.0", outT, loc), loc },
    ],
    loc,
  };
}
