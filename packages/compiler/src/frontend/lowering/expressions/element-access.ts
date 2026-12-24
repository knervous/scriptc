// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Element reads and writes (`a[i]`, `a[i] = v`), compound element updates, and keyed record reads. */
import { OBJECT_PROTOTYPE_MEMBERS } from "../../shape-inference/domain.js";
import { lowerUnionFieldWrite, lowerUnionTupleRead } from "./union-fields.js";
import { keptLayoutTypeOf, refuseCopiedStore } from "../structural-instances.js";
import { constituentTypes } from "../../ts7/checker.js";
import { withoutParenthesesAssertionsSatisfies } from "../../outer-expressions.js";
import * as ts from "../../ts7/adapter.js";
import { declaredTupleRestStart } from "../tuple-rest.js";
import {
  lowerOptionalIndex,
  splitTypedArrayRead,
  splitUndefinedIndex,
  typedArrayHoldsUndefinedKey,
  undefinedTypedArrayKeyRead,
  undefinedTypedArrayKeyStore,
} from "../undefined-index.js";
import { callableBox, isCallableTableValue } from "../callable-properties.js";
import { type Lowerer, jsFuncNameOf, neverTaintedJsType } from "../lowerer.js";
import { convertingUseOf, lowerDynMemberKey, bigintCompoundValue } from "../lower-exprs.js";
import {
  BOOL,
  DYN,
  F64,
  type IrExpr,
  type IrRecordShape,
  type IrStmt,
  type IrType,
  NULL_T,
  STRING,
  type SrcLoc,
  UNDEFINED_T,
  VOID,
  JSVAL,
  canBoxFuncIntoDyn,
  canDynCheckTo,
  isDynTypedRefType,
  isUnitType,
  recordTextCodecClass,
  shapeHasAccessorSlots,
  typeEquals,
  sortArms,
  typeKey,
  unionContainerArmsOk,
  type IrJsOp,
} from "../../../ir/ir.js";
import { importMetaField, importMetaValue, isImportMeta } from "../import-meta.js";
import { boxedHandleReceiver, lowerHandlePropertyWrite } from "../handle-properties.js";
import { heldEnvValueType } from "../builtins/environment.js";
import { hasOptionalChainGuard, isOptionalChainTail, lowerChainTailRead } from "./optional-chains.js";
import { lowerEnumAccess } from "../lower-enums.js";
import {
  fenceNodeModuleMutation,
  isModuleClassValue,
  lowerModuleClassDynamicStatic,
  lowerRequireCacheElement,
  withModuleClassReceiverLoad,
} from "../lower-node-module.js";
import { lowerModuleNamespaceElement } from "../module-namespace-elements.js";
import { exactGlobalObjectMember, nodeGlobalObjectOf } from "../node-value-reads.js";
import { type CompoundOp, stdlibGlobalNameOf } from "../surfaces.js";
import { jsGlobalValueByName } from "../global-values.js";
import { globalSymbolKey } from "./global-symbols.js";
import {
  HOST_GLOBAL_PROTOTYPE_MEMBERS,
  HOST_GLOBAL_VALUE_MEMBERS,
  isNodeGlobalWithoutNative,
  hostAbsentInstall,
  hostGlobalCallTarget,
  hostGlobalNameOfElement,
  hostGlobalNameOfRead,
  hostGlobalPrototypeOf,
  isGlobalObjectRead,
} from "../host-globals.js";
import { hostGlobalValue } from "../host-global-values.js";
import { withCycleBindingRead } from "./typeof.js";
import { isJsSourceFile, keyReadChecksBinding, locOf, untypedPageJs } from "../../program.js";
import { MUTABLE_BUFFER_MEMBERS } from "../buffers.js";
import { lowerGlobalObjectValue } from "../lower-global-value.js";
import { constructorStaticValue } from "../builtin-statics.js";
import { defineRefusingFunction, refusingFunctionRef } from "../builtin-function-fences.js";
import { unsupportedDiag } from "../../../diagnostics/diagnostic.js";
import { fenceExpandoRead } from "../lower-expando.js";
import {
  assertedElementKeepsUndefined,
  compoundUnsupported,
  concatOperand,
  dynCompoundValue,
  hasClassPayload,
  lowerDynMemberAssignment,
  lowerOptionalArrayIndexRead,
  lowerOptionalNumber,
  assertedReadObservesUndefined,
  builtinModuleBinding,
  islandElementRead,
  recordKeyResultOk,
  representedClassFieldTarget,
  runtimeOptionalElementKey,
  symbolFieldTarget,
  tsArgumentsRead,
} from "../lower-exprs.js";
import { hasRuntimeStatics } from "../class-runtime-statics.js";
import {
  classMemberNameOf,
  classValueIsExactlyOwn,
  findStaticOn,
  lowerClassStaticRead,
  staticReceiverClass,
  staticShadowBelow,
  type ClassInfo,
} from "../lower-classes.js";
import { usesStaticReceiver } from "../static-this.js";
import { classSymbolKeyOf, symbolFieldDisplayName } from "../symbol-fields.js";
import { literalRegistrySlot } from "../symbol-methods.js";
import { lowerMethodValueSelector } from "../class-method-values.js";
import { tryLowerExpression } from "./try-lower-expression.js";
import {
  assertedMemberRead,
  classFieldTarget,
  erasedDeclareField,
  lowerUnionKeyedRead,
  lowerUnionProperty,
  NUMBER_OPERATORS,
} from "./property-access.js";
import {
  assertedOnlyMemberWrite,
  assertedProbeAccessOf,
  assertedReceiverNode,
  copiedKeyedWrite,
  fenceCopiedKeyedWrite,
  narrowErasedRecordValue,
  nullishMutationMessage,
  probeMemberName,
} from "./asserted-receiver.js";
import {
  arrayNumberRead,
  arrayValueRead,
  arrayValueStore,
  arrayValueType,
  elementMayBeForeign,
  foreignElementThrow,
  lowerSafeBytesRead,
  lowerSafeIndexRead,
  primitiveElement,
  unionArrayValueRead,
  unionArmsIndexRead,
  unionArmsView,
  unaffectedByIndex,
  lowerAssertedIndexRead,
} from "../array-values.js";
import {
  exactStringIndex,
  lowerOptionalStringIndex,
  lowerUnionStringIndex,
  tellsMissingUnit,
} from "../string-index.js";
import { InternalCompilerError } from "../../../errors.js";
import {
  dynUndefinedExpr,
  nodeThrowExpr,
  numLit,
  strLit,
  varRef,
} from "../../../ir/build.js";
import { npmStaticPackageOfPath } from "../../npm-static.js";
import { isSafeToDiscard, isSafeToRepeat } from "./evaluation-safety.js";
import { withInheritedMethods } from "../record-inherited.js";
import { isCompiledPrototypeMember, lowerClassPrototypeComputedAssignment } from "../class-prototypes.js";
import { isClassCallback } from "../class-callbacks.js";
import {
  elementAccessorFieldTarget,
  isKeyedFieldAccess,
  keyedFieldRead,
  keyedFieldWrite,
  sameTypedFieldKeys,
  type KeyedFieldTarget,
} from "./keyed-field-targets.js";
import { lowerFieldCompoundValue } from "./updates.js";
import { readsHeldEvolvingArray } from "../lower-stmts.js";
import {
  type IndexedArm,
  indexedUnionArms,
  lowerIndexedUnionNumberRead,
  lowerIndexedUnionRead,
  lowerIndexedUnionWrite,
} from "../indexed-unions.js";
import { lowerBufferPrototypeMember } from "../containers/bytes.js";
import { refuseDefinedEnvWrite } from "../builtins/environment.js";
import { nullishReadTypeError, throwAfterEach } from "../primitive-throws.js";
import {
  browserTarget,
  llvmLaneTarget,
  nativeAnyEnabled,
  nativeDyn,
  tsUntyped,
  undefinedSlots,
  wasmGcEmitterTarget,
  wasmGcLaneTarget,
} from "../../browser-target.js";
import {
  arrayLikeArms,
  arrayLikeHelper,
  homogeneousTupleIndexWrite,
  keyedWriteCastFence,
  lowerElementIndex,
  narrowedUnionReceiver,
} from "./array-literals.js";
import { liveStaticsClassValue } from "./binary.js";
import { unionRecordKeyRead } from "../union-keyed-reads.js";
import { literalKeyNames, literalKeyRecord, literalKeyWrite, literalKeyRead } from "../literal-key-dispatch.js";
import { isUntypedDeclaration, isUntypedVariable } from "../untyped-slots.js";
import { builtinNamespaceValue } from "../lower-builtin-values.js";

/** The per-arm answer for a presence probe of an element read through an
 * erased assertion (`typeof (u as R)["member"]`), or null when the read is
 * a real use or has no per-arm answer (the assertion then extracts as
 * usual). */
function assertedProbeElementRead(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
): IrExpr | null {
  if (expr.questionDotToken) return null;
  const assertion = assertedReceiverNode(expr.expression);
  if (assertion === null || assertedProbeAccessOf(assertion) !== expr) return null;
  const name = probeMemberName(expr);
  if (name === null) return null;
  // Only a union of arms has a per-arm answer. Check the checker type first:
  // speculatively lowering a receiver that is not a union would leave the
  // helpers it synthesized behind even though the probe declines.
  if ((lowerer.typeOf(assertion.expression).flags & ts.TypeFlags.Union) === 0) return null;
  const recv = tryLowerExpression(lowerer, expr.expression);
  if (recv === null) return null;
  if (recv.type.kind !== "union") return null;
  return assertedMemberRead(lowerer, expr.expression, name, recv, locOf(expr));
}

/** `a[i]` reads. Only f64 indices into array receivers are modeled; JS
 * string-key element access (`a["length"]`) and string indexing (`s[0]`
 * typechecks against the lib's index signature; use .charAt) stay out. */
/** The answer of a keyed read of a class instance's checked-dynamic view.
 * A read its index signature answers is a JavaScript property read: a
 * missing property answers undefined, so the read keeps the value type armed
 * with undefined (Lowerer.classIndexSignatureRead), as a record's
 * index-signature read does. Other reads narrow to the checker's type. */
function classKeyedReadResult(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
  read: IrExpr,
): IrExpr {
  const declared = declaredMemberRead(lowerer, expr, read);
  if (declared !== null) return declared;
  const indexValue = lowerer.classIndexSignatureRead(expr);
  const optional = indexValue ? lowerer.withUndefinedArmOf(indexValue) : null;
  return optional ? lowerer.coerceInto(expr, read, optional) : lowerer.maybeNarrow(read, expr);
}

/** A bracket read whose LITERAL key names a declared member (`list["length"]`,
 * `list["item"]`) reads that member at its own type, not the index
 * signature's value type; null for any other key. */
function declaredMemberRead(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
  read: IrExpr,
): IrExpr | null {
  const literalKey = lowerer.foldedStringKeyOf(expr.argumentExpression);
  if (literalKey === null) return null;
  const receiverType = lowerer.checker.getNonNullableType(lowerer.typeOf(expr.expression));
  return lowerer.checker.getPropertyOfType(receiverType, literalKey) !== undefined
    ? lowerer.maybeNarrow(read, expr)
    : null;
}

/** The value type of the receiver's checker-type index signature(s), if it
 * declares one. A checked-dynamic receiver built from such a type (a
 * Proxy-backed interface, say) answers a missing key with undefined, so the
 * read keeps the value type armed with undefined instead of forcing the
 * checker's present-key type (which would throw for a missing index). */
function receiverIndexValueType(
  lowerer: Lowerer,
  receiver: ts.Expression,
  key: ts.Expression,
): IrType | null {
  const info = lowerer.indexSignatureForRead(lowerer.typeOf(receiver), key);
  return info === undefined ? null : lowerer.mapTypeOf(info.type);
}

/** The well-known symbols `Symbol[name]` answers. */
const SYMBOL_WELL_KNOWN_NAMES = [
  "asyncIterator",
  "hasInstance",
  "isConcatSpreadable",
  "iterator",
  "match",
  "matchAll",
  "replace",
  "search",
  "species",
  "split",
  "toPrimitive",
  "toStringTag",
  "unscopables",
  "dispose",
  "asyncDispose",
];

/** The members `computedConstructorMemberValue` answers for a bare builtin
 * constructor global, in the order its property spellings lower them. The
 * lists are per owner: a name is a static of the constructor that has it, so
 * a key one list answers is not answered for the other. */
const COMPUTED_CONSTRUCTOR_MEMBERS: Readonly<Record<"Symbol" | "Array", readonly string[]>> = {
  Symbol: ["for", "keyFor", ...SYMBOL_WELL_KNOWN_NAMES, "name", "length"],
  Array: ["isArray", "from", "fromAsync", "of", "name", "length", "prototype"],
};

/** The members of `owner` whose computed read keeps a refusing function, with
 * Node's length for it: Array's statics the property spelling has no compiled
 * value for. Symbol has none — every name Node's `Symbol` does not define is
 * absent from the constructor, so its read answers the constructor value's
 * own property (undefined, or the value the program stored there). */
const COMPUTED_CONSTRUCTOR_REFUSALS: Readonly<
  Record<"Symbol" | "Array", Readonly<Record<string, number>>>
> = {
  Symbol: {},
  Array: { fromAsync: 1, of: 0 },
};

/** The value `member` of the builtin constructor global `owner` reads: the
 * compiler's own value for the statics and well-known symbols, the
 * constructor's `name` and `length`, and Array's `prototype`. Null for a
 * member no compiled value is produced for, which the caller reads off the
 * constructor value itself. */
function computedConstructorMemberValue(
  lowerer: Lowerer,
  owner: "Symbol" | "Array",
  member: string,
  loc: SrcLoc,
): IrExpr | null {
  if (member === "name") return { kind: "strLit", value: owner, type: STRING, loc };
  if (member === "length")
    return { kind: "numLit", value: owner === "Array" ? 1 : 0, type: F64, loc };
  if (owner === "Array" && member === "prototype")
    return { kind: "libCall", fn: "dyn.arrayPrototype", args: [], type: DYN, loc };
  const value = constructorStaticValue(lowerer, owner, member, loc);
  if (value !== null) return value;
  const refusals = COMPUTED_CONSTRUCTOR_REFUSALS[owner];
  const refusedLength = Object.hasOwn(refusals, member) ? refusals[member] : undefined;
  if (refusedLength === undefined) return null;
  // The array constructor's members without a compiled value keep the
  // refusal their property spelling has, as a function of Node's name and
  // length.
  const lifted = `%globalComputed.${owner}.${member}`;
  const diag = unsupportedDiag("SC1090", loc, `${owner}.${member} through a computed member read`);
  defineRefusingFunction(lowerer, lifted, diag, `${diag.message} [SC1090]`, loc);
  return refusingFunctionRef(lifted, member, refusedLength, loc);
}

/** Reads the member `key` of the builtin constructor global `owner` for a
 * key the compiler cannot fold, evaluating `key` once. The members the
 * property spelling produces answer their compiled values; every other key
 * is read off the constructor value itself, which is where the program's
 * own members live (`Array.customProp = 1`, a custom symbol key). For
 * `Array`, a `Symbol.species` key with no own value answers the
 * constructor, as the property's getter does. */
function computedConstructorKeyedRead(
  lowerer: Lowerer,
  owner: "Symbol" | "Array",
  receiver: IrExpr,
  key: IrExpr,
  loc: SrcLoc,
): IrExpr {
  const name = `%computedGlobalRead.${owner}`;
  if (lowerer.liftedFnNamed(name) === undefined) {
    const value = varRef("value", DYN, loc);
    const keyRef = varRef("key", DYN, loc);
    const body: IrStmt[] = [];
    const symbolKey: IrExpr = {
      kind: "dynTest",
      test: "symbol",
      value: keyRef,
      type: BOOL,
      loc,
    };
    if (owner === "Array") {
      const member = varRef("member", DYN, loc);
      body.push({
        kind: "if",
        cond: symbolKey,
        then: [
          {
            kind: "varDecl",
            localId: "member",
            init: { kind: "dynKeyGet", value, key: keyRef, type: DYN, loc },
            loc,
          },
          {
            kind: "if",
            cond: {
              kind: "logical",
              op: "&&",
              left: {
                kind: "dynScalarEq",
                left: keyRef,
                right: lowerer.coerceToExpected(
                  {
                    kind: "libCall",
                    fn: "sym.wellKnown",
                    args: [{ kind: "strLit", value: "species", type: STRING, loc }],
                    type: { kind: "symbol" },
                    loc,
                  },
                  DYN,
                ),
                type: BOOL,
                loc,
              },
              right: { kind: "dynTest", test: "undefined", value: member, type: BOOL, loc },
              type: BOOL,
              loc,
            },
            then: [{ kind: "return", value, loc }],
            else_: null,
            loc,
          },
          { kind: "return", value: member, loc },
        ],
        else_: null,
        loc,
      });
    } else {
      body.push({
        kind: "if",
        cond: symbolKey,
        then: [
          {
            kind: "return",
            value: { kind: "dynKeyGet", value, key: keyRef, type: DYN, loc },
            loc,
          },
        ],
        else_: null,
        loc,
      });
    }
    for (const member of COMPUTED_CONSTRUCTOR_MEMBERS[owner]) {
      const valueExpr = computedConstructorMemberValue(lowerer, owner, member, loc);
      if (valueExpr === null) continue;
      body.push({
        kind: "if",
        cond: {
          kind: "dynScalarEq",
          left: keyRef,
          right: lowerer.coerceToExpected(
            { kind: "strLit", value: member, type: STRING, loc },
            DYN,
          ),
          type: BOOL,
          loc,
        },
        then: [{ kind: "return", value: lowerer.coerceToExpected(valueExpr, DYN), loc }],
        else_: null,
        loc,
      });
    }
    body.push({
      kind: "return",
      value: { kind: "dynKeyGet", value, key: keyRef, type: DYN, loc },
      loc,
    });
    const locals = [
      { id: "value", name: "value", type: DYN, mutable: false },
      { id: "key", name: "key", type: DYN, mutable: false },
    ];
    if (owner === "Array") locals.push({ id: "member", name: "member", type: DYN, mutable: false });
    lowerer.liftedFns.push({
      name,
      params: [
        { localId: "value", name: "value", type: DYN },
        { localId: "key", name: "key", type: DYN },
      ],
      locals,
      returnType: DYN,
      body,
      loc,
    });
  }
  return { kind: "call", callee: name, args: [receiver, key], type: DYN, loc };
}

export function lowerElementAccess(lowerer: Lowerer, expr: ts.ElementAccessExpression): IrExpr {
  const read = elementRead(lowerer, expr);
  // A key taken from the type of an import cycle's binding still reads the binding, which may not be initialized yet.
  return lowerer.cycleInitFlags.size > 0 && keyReadChecksBinding(expr) ? withCycleBindingRead(lowerer, expr.argumentExpression, read, locOf(expr)) : read;
}

function elementRead(lowerer: Lowerer, expr: ts.ElementAccessExpression): IrExpr {
  // The bracket spelling of the mutableBuffers fact (`b["transfer"]()`,
  // buffers.ts, t262-dc §2.4).
  if (isJsSourceFile(ts.getSourceFileOfNode(expr))) {
    const key = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (key !== null && MUTABLE_BUFFER_MEMBERS.has(key)) lowerer.buffersMutable = true;
  }
  if (isImportMeta(expr.expression)) {
    const name = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (name !== null) return importMetaField(lowerer, expr, name);
    // The browser target's import.meta is the host's object (importMetaField):
    // the fork refuses a runtime key there rather than read upstream's
    // metadata object, which the page does not have.
    if (browserTarget())
      lowerer.unsupported(
        "SC1090",
        expr,
        "import.meta with a runtime-computed key (use a statically-known metadata field)",
      );
    /* A runtime key reads the metadata object, as Node's object does. */
    return {
      kind: "dynKeyGet",
      value: importMetaValue(lowerer, expr),
      key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN),
      type: DYN,
      loc: locOf(expr),
    };
  }

  // A member of the object require() returned, in the bracket spelling
  // (`a["first"]`): a binding that holds a partial-cycle capture reads the
  // member off THAT object, as the dot spelling does, because a later
  // `module.exports = …` does not change what require answered.
  if (expr.questionDotToken === undefined) {
    let recvExpr: ts.Expression = expr.expression;
    while (ts.isParenthesizedExpression(recvExpr) || ts.isNonNullExpression(recvExpr))
      recvExpr = recvExpr.expression;
    const key = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (key !== null && ts.isIdentifier(recvExpr)) {
      const raw = (() => {
        try {
          return lowerer.checker.getSymbolAtLocation(recvExpr);
        } catch {
          return undefined;
        }
      })();
      const binding = lowerer.resolveValueSymbol(recvExpr);
      const capture =
        (raw === undefined ? undefined : lowerer.cjsPartialRequireObjects.get(raw)) ??
        (binding === null ? undefined : lowerer.cjsPartialRequireObjects.get(binding));
      if (capture !== undefined) {
        const loc = locOf(expr);
        return {
          kind: "dynKeyGet",
          key: { kind: "strLit", value: key, type: STRING, loc },
          value: { kind: "varRef", localId: capture.object.id, type: DYN, loc },
          type: DYN,
          loc,
        };
      }
    }
  }

  // `Module["isBuiltin"]` / `Module[name]`: the class's statics are the
  // module surface, identical to the namespace's exports.
  if (expr.questionDotToken === undefined && isModuleClassValue(lowerer, expr.expression)) {
    const name = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (name !== null) {
      const value = lowerer.lowerBuiltinMemberDynValue("module", name, locOf(expr));
      if (value) return withModuleClassReceiverLoad(lowerer, expr.expression, value, locOf(expr));
    }
    const dynamic = lowerModuleClassDynamicStatic(lowerer, expr);
    if (dynamic) return dynamic;
  }

  // `a?.[i]`: the guard lowers as an optional-chain step around the
  // plain element read below.
  if (expr.questionDotToken && !lowerer.chainHandled.has(expr)) {
    return lowerer.lowerOptionalChain(expr);
  }
  // A member read on the tail of a chain guarded by an optional call
  // (`f?.()[i]`): the read runs on the call's result inside the callee
  // guard, so an absent callee short-circuits and a present callee's
  // undefined result reaches the required element.
  if (!expr.questionDotToken) {
    const chainRead = lowerChainTailRead(lowerer, expr);
    if (chainRead) return chainRead;
  }
  // `a?.b[i]` — the tail of a chain whose token sits deeper: the whole
  // tail short-circuits with the guard.
  if (!expr.questionDotToken && isOptionalChainTail(lowerer, expr)) {
    return lowerer.lowerOptionalChain(expr);
  }
  {
    const argumentsRead = tsArgumentsRead(lowerer, expr);
    if (argumentsRead) return argumentsRead;
  }
  // A PRESENCE PROBE of a member read through an erased assertion in the
  // bracket spelling (`typeof (u as R)["member"]`, `(u as R)["member"] !==
  // undefined`): the dot spelling's twin. Node reads the member off the
  // value actually stored, so the assertion's checked extraction must not
  // run first — it would trap on the very arm the probe exists to detect.
  // A real use keeps the extraction (lowerAsExpression only defers it for
  // a probe).
  {
    const probe = assertedProbeElementRead(lowerer, expr);
    if (probe) return probe;
  }
  // Enum accesses in element clothing — `E["A"]` forward reads and
  // `E[0]` reverse-mapping reads — fold to constants (lower-enums.ts),
  // claimed before any receiver-kind dispatch can see the enum object.
  {
    const en = lowerEnumAccess(lowerer, expr);
    if (en) return en;
  }
  const bufferMember = lowerBufferPrototypeMember(lowerer, expr);
  if (bufferMember) return bufferMember;
  const cachedModule = lowerRequireCacheElement(lowerer, expr);
  if (cachedModule) return cachedModule;
  const namespaceElement = lowerModuleNamespaceElement(lowerer, expr);
  if (namespaceElement) return namespaceElement;
  // Native Web handles use the same supported surface for bracket and dot
  // spellings. Fence a statically-known unsupported key before the generic
  // checked-dynamic element-read path can turn it into a runtime missing
  // member.
  lowerer.fenceStaticAbortControllerMemberRead(expr);
  lowerer.fenceStaticResponseMember(expr, "read");
  lowerer.fenceStaticHeadersMember(expr, "read");
  lowerer.fenceStaticReadableStreamMember(expr, "read");
  {
    const staticResponse = lowerer.lowerStaticResponseRead(expr);
    if (staticResponse !== null) return staticResponse;
  }
  // Computed global reads share the stored global object's custom
  // properties. Symbol keys retain their identity-indexed store.
  // `globalThis["WebSocket"]` is the same read as `globalThis.WebSocket`
  // and answers the constructor Node has (host-global-values.ts); the
  // dynamic path below answers undefined for names it does not know.
  // Checked before the receiver test because a cast receiver
  // (`(globalThis as T)["X"]`) is not the bare global spelling that test
  // resolves.
  {
    const hostGlobal = hostGlobalNameOfElement(lowerer, expr);
    if (hostGlobal !== null) {
      if (hostGlobalCallTarget(expr)) lowerer.hostGlobalFence(hostGlobal, expr);
      return hostGlobalValue(lowerer, hostGlobal, expr);
    }
  }
  // `globalThis.WebSocket["OPEN"]`, `globalThis.FormData["prototype"]["append"]`:
  // a member read off the value, which carries the function intrinsics only,
  // or off its prototype, which carries the constructor link (see
  // HOST_GLOBAL_VALUE_MEMBERS and HOST_GLOBAL_PROTOTYPE_MEMBERS).
  {
    const hostGlobal = hostGlobalNameOfRead(lowerer, expr.expression);
    const key = expr.argumentExpression;
    if (hostGlobal !== null) {
      if (ts.isStringLiteralLike(key) && !HOST_GLOBAL_VALUE_MEMBERS.has(key.text))
        lowerer.hostGlobalFence(hostGlobal, expr);
    } else {
      const prototypeOf = hostGlobalPrototypeOf(lowerer, expr.expression);
      if (
        prototypeOf !== null &&
        ts.isStringLiteralLike(key) &&
        !HOST_GLOBAL_PROTOTYPE_MEMBERS.has(key.text)
      )
        lowerer.hostGlobalFence(prototypeOf, expr);
    }
  }
  // A computed key over the global object: the runtime answers from its own
  // table, which cannot tell that a name is Node's. Reading a Node global the
  // native runtime does not implement must not answer undefined, so the
  // derived host-global set is armed before the read (host-globals.ts). A
  // static string key never needs it (the fence above decides those), and a
  // symbol key keeps its identity-indexed store.
  const globalName = expr.questionDotToken ? null : stdlibGlobalNameOf(lowerer, expr.expression);
  const plainGlobalRead = globalName === "globalThis";
  // The alias/cast spellings (`const scope = globalThis as T`) resolve to no
  // global name at all, which is what keeps them out of the check above.
  const aliasGlobalRead =
    !plainGlobalRead &&
    globalName === null &&
    !expr.questionDotToken &&
    isGlobalObjectRead(lowerer, expr.expression, undefined, globalName);
  // A key the checker spells as one literal (a literal, an enum member, a
  // `const` of one, a template of those — the same fold property keys take)
  // is decided here rather than at run time, so a static key arms nothing
  // unless it IS one of the derived globals: the fence above cannot see that
  // one, because the key is not a string literal (`const key: "FormData" =
  // "FormData"; globalThis[key]`). Every other static key keeps its read.
  const foldedKey = expr.questionDotToken
    ? null
    : lowerer.foldedStringKeyOf(expr.argumentExpression);
  const foldedHostGlobal = foldedKey !== null && isNodeGlobalWithoutNative(foldedKey);
  const dynamicKey =
    foldedKey === null &&
    lowerer.mapTypeOf(lowerer.typeOf(expr.argumentExpression))?.kind !== "symbol";
  if (plainGlobalRead || (aliasGlobalRead && (dynamicKey || foldedHostGlobal))) {
    const symbol = globalSymbolKey(lowerer, expr.expression, expr.argumentExpression);
    if (symbol)
      return {
        kind: "libCall",
        fn: "dyn.globalSymbolGet",
        args: [symbol],
        type: DYN,
        loc: locOf(expr),
      };
    const key = lowerer.lowerExpr(expr.argumentExpression);
    const name: IrExpr =
      key.type.kind === "string"
        ? key
        : {
            kind: "libCall",
            fn: "dyn.toStringCoerce",
            args: [lowerer.coerceInto(expr.argumentExpression, key, DYN)],
            type: STRING,
            loc: locOf(expr),
          };
    const loc = locOf(expr);
    const read: IrExpr = {
      kind: "dynKeyGet",
      // The receiver is the global object however this spelling reached it,
      // so its name table is the `globalThis` one, not the read's own type.
      value: lowerGlobalObjectValue(lowerer, expr.expression, locOf(expr.expression)),
      key: name,
      type: DYN,
      loc,
    };
    // Only a key the compiler cannot resolve, or a folded one that names a
    // derived global, needs the runtime's set; the other static keys keep the
    // read exactly as they had it.
    if (!dynamicKey && !foldedHostGlobal) return read;
    return {
      kind: "seqExpr",
      stmts: [{ kind: "exprStmt", expr: hostAbsentInstall(loc), loc }],
      result: read,
      type: DYN,
      loc,
    };
  }
  // A computed member read on a bare builtin global whose members are values
  // the compiler produces: Symbol's statics and well-known symbols, Array's
  // statics and function metadata. A folded key that names one of them reads
  // the value its property spelling lowers to. Every other key reads the
  // constructor value the property spelling reads (the object the program's
  // own members live on); a key the compiler cannot fold is dispatched by its
  // runtime value, evaluated once.
  if (!expr.questionDotToken && (globalName === "Symbol" || globalName === "Array")) {
    const loc = locOf(expr);
    const owner = globalName;
    // The constructor value the property spelling reads, lowered only when a
    // key needs it: a folded member the compiler answers with its own value
    // reads that value directly (this is the only path in a library build,
    // which installs no runtime statics lookup).
    const receiver = (): IrExpr =>
      lowerer.coerceToExpected(
        jsGlobalValueByName(lowerer, owner, loc, false) ?? {
          kind: "libCall",
          fn: owner === "Array" ? "dyn.arrayConstructor" : "dyn.globalConstructor",
          args: owner === "Array" ? [] : [{ kind: "strLit", value: owner, type: STRING, loc }],
          type: DYN,
          loc,
        },
        DYN,
      );
    const folded = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (folded !== null) {
      const member = computedConstructorMemberValue(lowerer, owner, folded, loc);
      if (member !== null) return member;
      return {
        kind: "dynKeyGet",
        value: receiver(),
        key: { kind: "strLit", value: folded, type: STRING, loc },
        type: DYN,
        loc,
      };
    }
    const key = lowerer.lowerExpr(expr.argumentExpression);
    const keyExpr = lowerer.coerceInto(expr.argumentExpression, key, DYN);
    return computedConstructorKeyedRead(lowerer, owner, receiver(), keyExpr, loc);
  }
  // `req.headers["x-name"]` — the computed twin of `req.headers.host`
  // (the server spoke owns both; the envGet precedent).
  {
    const header = lowerer.lowerHttpHeadersElement(expr);
    if (header) return lowerer.maybeNarrow(header, expr);
  }
  // `process.env[expr]` — the computed twin of `process.env.NAME`; both
  // lower to the ONE process.envGet intrinsic. The read narrows like any
  // union-typed expression when the checker narrowed this occurrence.
  if (lowerer.isProcessEnv(expr.expression)) {
    const get: IrExpr = {
      kind: "libCall",
      fn: envGetFn(lowerer, expr.argumentExpression),
      args: [envKeyArg(lowerer, expr.argumentExpression)],
      type: lowerer.envValueType(),
      loc: locOf(expr),
    };
    return lowerer.maybeNarrow(get, expr);
  }
  // `held[expr]` for a value HELD from process.env (`const env =
  // process.env`): the hold aliases the live table, so the read is the same
  // getenv the direct spelling uses.
  {
    const live = heldEnvValueType(lowerer, expr.expression);
    if (live !== null) {
      const get: IrExpr = {
        kind: "libCall",
        fn: envGetFn(lowerer, expr.argumentExpression),
        args: [envKeyArg(lowerer, expr.argumentExpression)],
        type: live,
        loc: locOf(expr),
      };
      return lowerer.maybeNarrow(get, expr);
    }
  }
  // A constant-key member read of a Node global object in a JavaScript
  // source answers what the exact global-member table has (`process.type` is
  // undefined, `process["debugPort"]` is 9229). The object is always
  // defined, so the optional step of `process?.["type"]` cannot
  // short-circuit. A member the table does not answer exactly falls through
  // to the ordinary member read below, so a function the receiver object
  // carries at run time (`crypto.subtle["digest"]`) is that function rather
  // than a refusing value.
  if (
    (expr.questionDotToken === undefined || lowerer.chainHandled.has(expr)) &&
    isJsSourceFile(ts.getSourceFileOfNode(expr))
  ) {
    const object = nodeGlobalObjectOf(lowerer, expr.expression);
    const key = lowerer.foldedStringKeyOf(expr.argumentExpression);
    if (object !== null && key !== null) {
      const value = exactGlobalObjectMember(lowerer, object, key, expr, locOf(expr));
      if (value !== null) return value;
    }
  }
  // Expando function members in element clothing (`foo[strMem]`,
  // `foo[_private]` where foo is a module-level function/callable const
  // and the key folds or is a unique-symbol const): only the source-order
  // fence lives here (lower-expando.ts); the read itself is the ordinary
  // element read of the closure's own-property table.
  fenceExpandoRead(lowerer, expr);
  // Symbol-keyed property READS (`this[kLimit]`): when the key is a
  // statically-resolvable symbol declared as a field of the receiver's
  // class (classSymbolKeyOf — the countdown.js/OpenTUI idioms), the
  // read IS an ordinary field read of the hidden slot. Every other
  // symbol key stays fenced: record shapes, runtime-identity keys
  // (symbol parameters, reassigned bindings), and keys no class declares
  // — the layouts are compile-time field lists.
  if (lowerer.mapTypeOf(lowerer.typeOf(expr.argumentExpression))?.kind === "symbol") {
    const target = symbolFieldTarget(lowerer, expr);
    if (target) return lowerer.maybeNarrow(lowerer.fieldGetExpr(target, locOf(expr), expr), expr);
    // Reading a symbol-keyed METHOD as a value (`const f = obj[Symbol.for(x)]`)
    // answers the same method value the string spelling does.
    {
      const receiverType = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
      if (receiverType?.kind === "object") {
        const methodInfo = lowerer.classes.get(receiverType.className);
        const key = classSymbolKeyOf(lowerer, expr.argumentExpression);
        const slot = key?.fieldName ?? literalRegistrySlot(lowerer, expr.argumentExpression);
        if (methodInfo && slot !== null && lowerer.findMethodOn(methodInfo, slot) !== null) {
          // The selector dispatches on the instance's class, so an override
          // answers (a classMethodValue of the static class would not).
          const methodValue = lowerMethodValueSelector(
            lowerer,
            expr.argumentExpression,
            expr.expression,
            methodInfo,
            slot,
            locOf(expr),
          );
          // The selector evaluates the receiver once; a side-effecting
          // receiver (a call or a getter) must not run twice.
          if (methodValue !== null) return lowerer.maybeNarrow(methodValue, expr);
        }
      }
    }
    let receiver = lowerer.lowerExpr(expr.expression);
    // TextEncoder and TextDecoder define Symbol.toStringTag on their
    // prototypes as the class name.
    const codec =
      receiver.type.kind === "record"
        ? recordTextCodecClass(lowerer.shapes.get(receiver.type.shapeId)!)
        : null;
    const key = expr.argumentExpression;
    if (
      codec !== null &&
      ts.isPropertyAccessExpression(key) &&
      key.name.text === "toStringTag" &&
      lowerer.isStdlibGlobal(key.expression, "Symbol")
    ) {
      const loc = locOf(expr);
      return {
        kind: "seqExpr",
        stmts: [{ kind: "exprStmt", expr: receiver, loc }],
        result: { kind: "strLit", value: codec, type: STRING, loc },
        type: STRING,
        loc,
      };
    }
    const classInfo =
      receiver.type.kind === "classval" ? lowerer.classes.get(receiver.type.className) : undefined;
    // A symbol-keyed STATIC member read through a class value
    // (`C[kError]`): the nearest declaration decides where the value lives —
    // the lowering's own module global or function, or a runtime-statics
    // class's constructor property table — and a subclass's declaration
    // overrides an inherited one in either storage. A class-value BINDING can
    // hold a subclass, so a redeclaration below it is dispatched by the
    // runtime class exactly as a named static read through a value is.
    if (classInfo !== undefined) {
      const keyInfo = classSymbolKeyOf(lowerer, expr.argumentExpression);
      if (keyInfo !== null) {
        const name = keyInfo.fieldName;
        const exactReceiver = staticReceiverClass(lowerer, expr.expression) !== null;
        if (!exactReceiver && staticShadowBelow(classInfo, name))
          lowerer.unsupported(
            "SC1090",
            expr,
            `reading the symbol-keyed static '${symbolFieldDisplayName(name)}' through a class value (a subclass of '${classInfo.def.name.replace(/^%|^%m\d+\./, "")}' redeclares it, so the runtime class decides which declaration answers)`,
          );
        let storage: "module" | "table" | "declared" | null = null;
        let accessor = false;
        let declarer: ClassInfo | null = null;
        for (let owner: ClassInfo | null = classInfo; owner !== null; owner = owner.base) {
          const ownerAccessor =
            owner.staticMethods?.has(`get:${name}`) === true ||
            owner.staticMethods?.has(`set:${name}`) === true;
          if (
            owner.staticFields.some((field) => field.name === name) ||
            owner.staticMethods?.has(name) === true ||
            ownerAccessor
          ) {
            storage = "module";
            accessor = ownerAccessor;
            break;
          }
          const inTable = (owner.runtimeStatics ?? []).some((member) => {
            const memberName = (member as { name?: ts.PropertyName }).name;
            return memberName !== undefined && classMemberNameOf(lowerer, memberName) === name;
          });
          if (inTable) {
            storage = "table";
            declarer = owner;
            break;
          }
          // The class declares the member but nothing lowered it: Node's
          // class object has the property, so answering `undefined` would be
          // a silent wrong value (an authorization getter, for instance).
          if (owner.declaredStatics?.has(name) === true) {
            storage = "declared";
            break;
          }
        }
        if (
          storage === "module" &&
          accessor &&
          !classValueIsExactlyOwn(lowerer, expr.expression, classInfo)
        ) {
          // Only a getter that reads the static receiver differs between a
          // class and its subclasses; a constant getter answers the same
          // value through every receiver, exactly as the named read does.
          const getter = findStaticOn(lowerer, classInfo, `get:${name}`);
          if (getter?.method && usesStaticReceiver(getter.method.member))
            lowerer.unsupported(
              "SC1090",
              expr,
              "receiver-dependent symbol-keyed static accessors through a polymorphic class value",
            );
        }
        if (storage === "module") {
          const staticRead = lowerClassStaticRead(lowerer, classInfo, name, expr.expression, expr);
          if (staticRead !== null) return lowerer.maybeNarrow(staticRead, expr);
        }
        // Declared, but the lowering has no storage for it: refuse by name
        // rather than answer a value Node does not.
        if (storage === "declared")
          lowerer.unsupported(
            "SC1090",
            expr,
            `reading the symbol-keyed static '${symbolFieldDisplayName(name)}' the class declares but the lowering cannot represent (the read would answer a value Node does not)`,
          );
        // A class that keeps its statics in the constructor's property table
        // keys the member by the SYMBOL; and a key no class DECLARES may
        // still be installed at run time (`Object.defineProperty(A, k, …)`).
        // Both answers come from the class value's own property table, which
        // answers undefined for a key nobody installed — Node's answer. A
        // class value that could carry properties set outside the
        // declaration (a callable base) keeps its fence instead of guessing.
        if (storage === "table") {
          // The table answers a method as a bare function: calling it drops
          // the class receiver a `this`-reading body needs, so refuse by name.
          const method = (declarer?.runtimeStatics ?? []).find((member) => {
            const memberName = (member as { name?: ts.PropertyName }).name;
            return (
              memberName !== undefined &&
              ts.isMethodDeclaration(member) &&
              classMemberNameOf(lowerer, memberName) === name &&
              member.body !== undefined &&
              usesStaticReceiver(member)
            );
          });
          if (method !== undefined)
            lowerer.unsupported(
              "SC1090",
              expr,
              "receiver-dependent symbol-keyed static methods on a class whose statics live in its property table",
            );
        }
        if (storage === "table" || (storage === null && !classInfo.callableBase)) {
          // The RECEIVER's class object answers — the value the expression
          // holds, which may be a subclass of the static class (a class-value
          // binding) and carries its own run-time-installed properties.
          return lowerer.maybeNarrow(
            {
              kind: "dynKeyGet",
              value: lowerer.coerceToExpected(receiver, DYN),
              key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN),
              type: DYN,
              loc: locOf(expr),
            },
            expr,
          );
        }
      }
    }
    if (
      receiver.type.kind === "func" ||
      receiver.type.kind === "generator" ||
      ((receiver.type.kind === "array" ||
        receiver.type.kind === "string" ||
        receiver.type.kind === "bytes") &&
        lowerer.dynConvertible(receiver.type)) ||
      (receiver.type.kind === "object" && lowerer.dynConvertible(receiver.type)) ||
      isDynTypedRefType(receiver.type) ||
      (classInfo &&
        (classInfo.callableBase ||
          hasRuntimeStatics(classInfo) ||
          isJsSourceFile(ts.getSourceFileOfNode(expr)))) ||
      ((receiver.type.kind === "map" || receiver.type.kind === "set") &&
        lowerer.dynConvertible(receiver.type))
    ) {
      const fnName = jsFuncNameOf(expr.expression, lowerer);
      receiver = {
        kind: "dynFrom",
        value: receiver,
        type: DYN,
        loc: locOf(expr),
        ...(fnName !== null ? { fnName } : {}),
      };
    }
    // A page value (the page's `window`): its own symbol-keyed property, read through the untyped value.
    if (receiver.type.kind === "jsval" && nativeDyn()) receiver = lowerer.coerceToExpected(receiver, DYN);
    if (receiver.type.kind === "dyn") {
      const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
      return lowerer.maybeNarrow(
        { kind: "dynKeyGet", value: receiver, key, type: DYN, loc: locOf(expr) },
        expr,
      );
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      "symbol-keyed property access outside class fields keyed by a stable module-level literal Symbol()/Symbol.for() (other static shapes have no symbol-keyed storage)",
    );
  }
  // A never-tainted JS receiver type (neverTaintedJsType — `cmd[1]` on
  // `const cmd = ['pwd', []]`, whose binding lowered checked-dynamic)
  // dispatches as unmapped so the dyn-receiver branch below reads
  // through the checked-dynamic tree instead of dynChecking into never's f64 residue.
  let receiverIr = neverTaintedJsType(lowerer, expr.expression, lowerer.typeOf(expr.expression))
    ? null
    : lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
  if (isJsSourceFile(ts.getSourceFileOfNode(expr))) {
    const receiver = tryLowerExpression(lowerer, expr.expression);
    if (receiver?.type.kind === "dyn") {
      const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
      const optional = hasOptionalChainGuard(expr.expression, lowerer);
      return lowerer.maybeNarrow(
        {
          kind: "dynKeyGet",
          value: receiver,
          key,
          ...(optional ? { optional: true as const } : {}),
          type: DYN,
          loc: locOf(expr),
        },
        expr,
      );
    }
    if (receiver?.type.kind === "func" && lowerer.dynConvertible(receiver.type)) {
      const loc = locOf(expr);
      const fnName = jsFuncNameOf(expr.expression, lowerer);
      const boxed: IrExpr = {
        kind: "dynFrom",
        value: receiver,
        type: DYN,
        loc,
        ...(fnName !== null ? { fnName } : {}),
      };
      const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
      return lowerer.maybeNarrow({ kind: "dynKeyGet", key, value: boxed, type: DYN, loc }, expr);
    }
    if (
      receiver &&
      (receiver.type.kind === "set" || receiver.type.kind === "map") &&
      lowerer.dynConvertible(receiver.type)
    ) {
      // `new Set()[name]` / `m[k]` on a Set or Map instance: JavaScript
      // reads the property the key names (size, a method object, or
      // undefined) — never a collection entry. The checker's Set/Map type
      // describes no such result, so the read stays checked-dynamic: the
      // native collection boxes into the checked-dynamic tree as a handle
      // that answers member reads (and fences a method value that has no
      // lowering).
      //
      // The key keeps its VALUE for a dynamic, symbol or dyn-convertible
      // union key: the checked-dynamic computed-key read applies
      // ToPropertyKey itself (a symbol reads its symbol property, the
      // well-known symbols answer as the collection's prototype does), so
      // stringifying the key here would make `s[key]` throw on a symbol
      // instead of reading the property JavaScript names.
      const loc = locOf(expr);
      const rawKey = lowerer.lowerExpr(expr.argumentExpression);
      const key =
        rawKey.type.kind === "dyn" ||
        rawKey.type.kind === "symbol" ||
        (rawKey.type.kind === "union" && lowerer.dynConvertible(rawKey.type))
          ? lowerer.coerceToExpected(rawKey, DYN)
          : lowerRecordPropertyKey(lowerer, rawKey, expr.argumentExpression);
      return lowerer.maybeNarrow(
        {
          kind: "dynKeyGet",
          value: lowerer.coerceInto(expr.expression, receiver, DYN),
          key,
          type: DYN,
          loc,
        },
        expr,
      );
    }
    if (receiver?.type.kind === "array" || receiver?.type.kind === "bytes")
      receiverIr = receiver.type;
    if (receiver?.type.kind === "union") {
      const present = lowerer.stripUndefinedArm(receiver.type);
      if (present.kind === "array" || present.kind === "bytes") receiverIr = present;
      // A union of sequences the VALUE holds while the checker still names
      // one (`any` for a closure-captured `var`): each arm answers its own
      // element read, dispatched on the tag.
      else if (indexedUnionArms(lowerer, receiver.type) !== null) receiverIr = receiver.type;
    }
  }
  // A readonly tuple union under Array.isArray is checker-typed as an
  // intersection with any[], whose structural mapping is not the tuple
  // shape. maybeNarrow on the receiver uses the runtime tag proof to
  // extract the one array-valued arm; dispatch element access from that
  // lowered representation, like the existing any[] array-method path.
  const checkerArray = lowerer.checkerArrayValue(expr.expression);
  if (checkerArray) receiverIr = checkerArray.type;
  if (receiverIr?.kind === "object") {
    const key =
      recordKeyLiteralText(expr.argumentExpression) ??
      recordKeyTypeLiteralText(lowerer, expr.argumentExpression);
    if (key !== null) {
      const target = classFieldTarget(lowerer, expr.expression, receiverIr, key);
      if (target) return lowerer.maybeNarrow(lowerer.fieldGetExpr(target, locOf(expr), expr), expr);
    }
    if (receiverIr.className === "%Error" || isDynTypedRefType(receiverIr)) {
      const receiver = lowerer.coerceToExpected(lowerer.lowerExpr(expr.expression), DYN);
      const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
      return classKeyedReadResult(lowerer, expr, {
        kind: "dynKeyGet",
        value: receiver,
        key,
        type: DYN,
        loc: locOf(expr),
      });
    }
  }

  // An element read of a union of typed arrays and number arrays: each
  // arm's own read, dispatched on the tag (indexed-unions.ts). In a
  // JavaScript source the checker spells the receiver the way its JSDoc
  // declares it (`Array.<number>`, `Int32Array`) while the value holds the
  // union the calling function's argument bound: the arm dispatch asks the
  // lowered VALUE what storage it holds, so a JS sequence receiver takes
  // this path even when the checker names one storage only.
  const jsSource = isJsSourceFile(ts.getSourceFileOfNode(expr));
  const indexedArms = receiverIr ? indexedUnionArms(lowerer, receiverIr) : null;
  const jsSequenceReceiver =
    jsSource &&
    receiverIr !== null &&
    (receiverIr.kind === "array" || receiverIr.kind === "bytes" || receiverIr.kind === "union");
  // The WasmGC emitter keeps the fork's read of a TypeScript union (`%arraylike.get`, below), which its union-arm
  // loop versions read (ir/union-arm-loops-wasmgc.ts).
  if (receiverIr !== null && ((indexedArms !== null && !jsSource && !wasmGcEmitterTarget()) || jsSequenceReceiver)) {
    let recv = lowerer.lowerExpr(expr.expression);
    if (recv.type.kind === "dyn") recv = lowerer.coerceInto(expr.expression, recv, receiverIr);
    const arms = indexedUnionArms(lowerer, recv.type);
    if (arms) {
      const index = lowerOptionalNumber(
        lowerer,
        lowerer.lowerExpr(expr.argumentExpression),
        locOf(expr.argumentExpression),
        expr.argumentExpression,
      );
      if (index.type.kind !== "f64")
        lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
      if (
        (ts.isNonNullExpression(expr.parent) && expr.parent.expression === expr) ||
        lowerer.nanCodedReads?.isNumericRead(expr) === true
      )
        return lowerIndexedUnionNumberRead(lowerer, recv, arms, index, locOf(expr));
      return lowerIndexedUnionRead(lowerer, recv, arms, index, locOf(expr));
    }
  }
  if (receiverIr?.kind === "jsval") {
    // Dispatch follows the RUNTIME world (383(d)): a checker-'any'
    // receiver whose value LOWERED checked-dynamic (`bag.list[0]` where
    // bag.list is a routed keyed read off a wrapped island value) takes
    // the dyn keyed read below — the routed JSVAL arm reads the real
    // engine element; a jsval-lowered receiver keeps the island read.
    const recv = lowerer.lowerExpr(expr.expression);
    if (recv.type.kind !== "dyn") return islandElementRead(lowerer, expr, recv);
    const rawKey = lowerer.lowerExpr(expr.argumentExpression);
    const key: IrExpr | null =
      rawKey.type.kind === "string"
        ? rawKey
        : rawKey.type.kind === "f64"
          ? { kind: "toString", operand: rawKey, type: STRING, loc: rawKey.loc }
          : null;
    if (key) {
      const opt = hasOptionalChainGuard(expr.expression, lowerer);
      return lowerer.maybeNarrow(
        {
          kind: "dynKeyGet",
          key,
          ...(opt ? { optional: true as const } : {}),
          value: recv,
          type: DYN,
          loc: locOf(expr),
        },
        expr,
      );
    }
  }
  // Typed-array element read `b[i]` — like arrayGet with a scalar
  // result; any invalid index traps (the array discipline; JS would
  // read undefined — divergence 4's policy).
  if (receiverIr?.kind === "bytes") {
    let recv = lowerer.lowerExpr(expr.expression);
    if (recv.type.kind === "dyn") recv = lowerer.coerceInto(expr.expression, recv, receiverIr);
    if (recv.type.kind === "union" && lowerer.armTag(recv.type.unionId, UNDEFINED_T) >= 0) {
      const present = lowerer.stripUndefinedArm(recv.type);
      const helper =
        present.kind === "bytes"
          ? lowerer.narrowedArmHelper(recv.type.unionId, present, locOf(expr.expression))
          : null;
      recv = helper
        ? lowerer.checkedNarrowCall(helper, recv, present, locOf(expr.expression))
        : lowerer.maybeNarrow(recv, expr.expression);
    }
    // A typed-array .d.ts surface whose VALUE is an island handle
    // (`data()[0]` on a declared Uint8Array return — call results only
    // exit primitives eagerly): the engine element read, exiting at the
    // declared number type.
    if (recv.type.kind === "jsval") return islandElementRead(lowerer, expr, recv);
    // A possibly-missing number key (an array or for-of element) reads like
    // the array path's: undefined misses exactly as NaN does; a page number
    // indexes as a number (lowerElementIndex).
    // An index that can be undefined at run time (a holey array's element, a `number | undefined` local the checker
    // narrowed) names the typed array's "undefined" property there: on the WasmGC emitter the read answers that
    // property, and a defined index reads the element (undefined-index.ts).
    const splitRead =
      typedArrayHoldsUndefinedKey() && recv.type.kind === "bytes" && !isJsSourceFile(ts.getSourceFileOfNode(expr));
    const rawIndex = splitRead ? lowerer.lowerExpr(expr.argumentExpression) : null;
    const split =
      rawIndex !== null
        ? splitUndefinedIndex(lowerer, rawIndex, expr.argumentExpression, locOf(expr.argumentExpression))
        : null;
    if (split !== null) {
      const loc = locOf(expr);
      const held = lowerer.declareHiddenLocal("%indexedBytes", recv.type);
      const heldRef = (): IrExpr => varRef(held.id, recv.type, loc);
      return {
        kind: "seqExpr",
        stmts: [{ kind: "varDecl", localId: held.id, init: recv, loc }, ...split.stmts],
        result: {
          kind: "ternary",
          cond: split.isUndefined,
          then: undefinedTypedArrayKeyRead(lowerer, heldRef(), loc),
          else_: {
            kind: "bytesIntrinsic",
            method: "get",
            receiver: heldRef(),
            args: [split.index],
            type: F64,
            loc,
            invalidNaN: true,
          },
          type: F64,
          loc,
        },
        type: F64,
        loc,
      };
    }
    // (lowerElementIndex, over the index already lowered.)
    const optionalIndex =
      rawIndex !== null
        ? lowerOptionalNumber(lowerer, rawIndex, locOf(expr.argumentExpression), expr.argumentExpression)
        : null;
    const index =
      optionalIndex === null
        ? lowerElementIndex(lowerer, expr.argumentExpression)
        : optionalIndex.type.kind === "jsval"
          ? lowerer.coerceToExpected(optionalIndex, F64)
          : optionalIndex;
    if (isJsSourceFile(ts.getSourceFileOfNode(expr)) && recv.type.kind === "bytes") {
      return {
        kind: "dynKeyGet",
        value: lowerer.coerceInto(expr.expression, recv, DYN),
        key:
          index.type.kind === "f64"
            ? { kind: "toString", operand: index, type: STRING, loc: locOf(expr) }
            : lowerer.coerceToExpected(index, DYN),
        type: DYN,
        loc: locOf(expr),
      };
    }
    if (index.type.kind === "dyn" && recv.type.kind === "bytes") {
      return {
        kind: "dynKeyGet",
        value: lowerer.coerceInto(expr.expression, recv, DYN),
        key: index,
        type: DYN,
        loc: locOf(expr),
      };
    }
    if (index.type.kind !== "f64") {
      lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
    }
    // `t[i]!` performs no runtime check, but its static type is a number:
    // it takes the numeric element read (NaN when invalid), except where
    // the value reaches a use that tells undefined from NaN (an equality, a
    // string conversion, `typeof`, an array element), which reads undefined
    // for an invalid index like `t[i]`. Every other read answers undefined
    // for an invalid index, like Node.
    // A read whose every consumer treats undefined like NaN (see
    // nan-coded-reads.ts) is the same plain numeric read.
    // On the WasmGC emitter every read is the plain one (the fork's): an
    // f64 slot holds undefined there, so an invalid index reads undefined.
    if (
      wasmGcEmitterTarget() ||
      (ts.isNonNullExpression(expr.parent) &&
        expr.parent.expression === expr &&
        !assertedReadObservesUndefined(lowerer, expr.parent)) ||
      lowerer.nanCodedReads?.isNumericRead(expr) === true
    ) {
      return {
        kind: "bytesIntrinsic",
        method: "get",
        receiver: recv,
        args: [index],
        type: F64,
        loc: locOf(expr),
        invalidNaN: true,
      };
    }
    return lowerSafeBytesRead(lowerer, recv, index, locOf(expr));
  }
  // Tuple element read `t[0]`: a positional-field read of the tuple's
  // record shape — LITERAL indices only (the checker's per-index types
  // are what make the read honest; a dynamic index over a heterogeneous
  // shape has no single element type). Narrows like any field read.
  if (receiverIr?.kind === "record") {
    const shape = lowerer.shapes.get(receiverIr.shapeId);
    if (shape?.tuple) {
      let obj = lowerer.lowerExpr(expr.expression);
      // A tuple-typed .d.ts surface whose VALUE is an island handle
      // (`pair()[0]` on a declared `[number, string]` return — the
      // anonymous tuple type has no npm symbol, so the checker maps it
      // structurally while the call result stays an engine array): the
      // read rides engine ops, exiting at the declared per-index type
      // like the array path.
      if (obj.type.kind === "jsval") return islandElementRead(lowerer, expr, obj);
      if (obj.type.kind === "dyn") {
        // Object.entries over a checked value stores each pair in the
        // dynamic tree even when the checker names a tuple type.
        const key = lowerRecordPropertyKey(
          lowerer,
          lowerer.lowerExpr(expr.argumentExpression),
          expr.argumentExpression,
        );
        const optional = hasOptionalChainGuard(expr.expression, lowerer);
        return lowerer.maybeNarrow(
          {
            kind: "dynKeyGet",
            value: obj,
            key,
            ...(optional ? { optional: true as const } : {}),
            type: DYN,
            loc: locOf(expr),
          },
          expr,
        );
      }
      if (obj.type.kind === "union" && lowerer.armTag(obj.type.unionId, UNDEFINED_T) >= 0) {
        // The checker sees the outer `arrays[i]` as a tuple when
        // noUncheckedIndexedAccess is disabled, but the lowered read is
        // still tuple | undefined. A nested tuple field must validate the
        // outer tag before recordGet; an unchecked unionNarrow would let a
        // missing outer element reach the record backend as a bad pointer.
        const present = lowerer.stripUndefinedArm(obj.type);
        const helper =
          present.kind === "record"
            ? lowerer.narrowedArmHelper(obj.type.unionId, present, locOf(expr.expression))
            : null;
        obj = helper
          ? lowerer.checkedNarrowCall(helper, obj, present, locOf(expr.expression))
          : lowerer.maybeNarrow(obj, expr.expression);
      }
      const idx = tupleLiteralIndex(expr.argumentExpression);
      // A union of tuples asserted to one tuple view (`(r as readonly
      // [boolean, T | E])[0]`) still holds the union.
      if (idx !== null && obj.type.kind === "union") {
        const element = lowerUnionTupleRead(lowerer, obj, idx, locOf(expr));
        if (element) return lowerer.maybeNarrow(element, expr);
      }
      // A union the checker has narrowed to the tuple (`typeof x.scale === "number"` returned early; the chain's non-nullish
      // type): the read goes through the tuple arm, not the union value.
      if (obj.type.kind === "union") obj = lowerer.maybeNarrow(obj, expr.expression);
      // A union of tuples with one element type (`readonly [number, number, number] | readonly [number, number, number,
      // number]`) is stored as an array, which a length test narrows to one of them.
      if (obj.type.kind === "array") {
        const index = lowerer.coerceToExpected(lowerer.lowerExpr(expr.argumentExpression), F64);
        return lowerer.maybeNarrow({ kind: "arrayGet", arr: obj, index, type: obj.type.elem, loc: locOf(expr) }, expr);
      }
      const shapeId = obj.type.kind === "record" ? obj.type.shapeId : receiverIr.shapeId;
      const actualShape = lowerer.shapes.get(shapeId) ?? shape;
      if (idx === null) {
        // A RUNTIME index over a fixed-shape tuple: the positional dispatch
        // answers the element at an integer index in [0, arity) and
        // undefined for anything else — exactly Node's array-like tuple
        // read, out-of-range and fractional indices included.
        if (obj.type.kind !== "record") {
          lowerer.unsupported(
            "SC1090",
            expr.argumentExpression,
            "tuple indexing with a non-literal index on a value that is a union of tuples (narrow it to one tuple first)",
          );
        }
        return lowerTupleIndexRead(lowerer, expr, obj, shapeId, actualShape, locOf(expr));
      }
      const fieldType = actualShape.fields.find((f) => f.name === String(idx))?.type;
      if (fieldType === undefined) lowerer.badType(expr, lowerer.typeOf(expr)); // OOB smuggled past tsc
      const get: IrExpr = {
        kind: "recordGet",
        obj,
        shapeId,
        field: String(idx),
        type: fieldType,
        loc: locOf(expr),
      };
      return lowerer.isRuntimeOptionalField(shapeId, String(idx))
        ? get
        : lowerer.maybeNarrow(get, expr);
    }
    if (shape && !shape.tuple) {
      // A record-typed .d.ts surface whose VALUE is an island handle
      // (`headers()["x-id"]` on a declared `Record<string, string>`
      // return — the stdlib alias maps structurally while the call
      // result stays an engine object): the read rides engine ops with
      // the declared-value exit, never a recordKeyGet over a jsval.
      const obj = lowerer.lowerExpr(expr.expression);
      if (obj.type.kind === "jsval") return islandElementRead(lowerer, expr, obj);
      return lowerer.lowerRecordKeyRead(expr, receiverIr.shapeId, shape);
    }
  }
  // `pkg["k"]` / `scripts[name]` / `scopeMatch[1]` on a dyn receiver (a
  // JSON.parse result): the dyn keyed read, exactly the dot form.
  // NUMBER-typed indices convert through ToString first — JS property
  // keys are strings, and the canonical number text answers array
  // indices in the helper (fractions, negatives, and NaN read as
  // absent keys, exactly JS). An UNMAPPABLE checker type takes the
  // same path when the receiver LOWERS dyn
  // (`pkg.workspaces.packages["0"]` — the lowering world types the
  // unknown-rooted chain `any`); a non-dyn lowering falls through to
  // the fences below (re-lowering is pure IR construction).
  // A receiver the checker types null or undefined alone (`ref.current[name]` after an untyped useRef(void 0): undefined
  // maps to void here), or never (the same read after `ref.current !== undefined &&`), that lowered as a page value: the page's own keyed
  // read, as the record and tuple forms above take it. The type says what inference saw first; the page stored an
  // object there since. (Re-lowering below is pure IR construction.)
  if (
    (receiverIr !== null && (isUnitType(receiverIr) || receiverIr.kind === "void")) ||
    (lowerer.typeOf(expr.expression).flags & ts.TypeFlags.Never) !== 0
  ) {
    const lowered = lowerer.lowerExpr(expr.expression);
    if (lowered.type.kind === "jsval") return islandElementRead(lowerer, expr, lowered);
  }
  if (receiverIr?.kind === "dyn" || receiverIr?.kind === "union" || receiverIr === null) {
    const lowered = lowerer.lowerExpr(expr.expression);
    const obj =
      (receiverIr?.kind === "dyn" ? pageValueReceiver(lowerer, expr.expression, lowered) : null) ??
      lowered;
    // The same for a receiver typed by a union of units, or by nothing mappable.
    if (receiverIr?.kind !== "dyn" && obj.type.kind === "jsval")
      return islandElementRead(lowerer, expr, obj);
    // A generic mapped type can stay unresolved at this body use even
    // though its instantiated parameter has a concrete record ABI.
    // Dispatch from that stored shape, as the array fallback below does.
    // A UNION checker type does the same where the lowering stored a
    // record: the regex named-groups projection is typed `{ [key: string]:
    // string } | undefined` by the checker but lowers to one record (its
    // helper throws Node's TypeError for the unit arms), so a keyed read
    // reads that record rather than refusing.
    if ((receiverIr === null || receiverIr.kind === "union") && obj.type.kind === "record") {
      const shape = lowerer.shapes.get(obj.type.shapeId);
      const index = tupleLiteralIndex(expr.argumentExpression);
      const field =
        shape?.tuple && index !== null
          ? shape.fields.find((field) => field.name === String(index))
          : null;
      if (field)
        return lowerer.maybeNarrow(
          {
            kind: "recordGet",
            obj,
            shapeId: obj.type.shapeId,
            field: field.name,
            type: field.type,
            loc: locOf(expr),
          },
          expr,
        );
      if (shape && !shape.tuple) {
        return lowerer.lowerRecordKeyRead(expr, obj.type.shapeId, shape);
      }
    }
    // A view cast to a dynamic-keyed type (`(item as Record<string, unknown> | null)?.[key]`)
    // is erased: the VALUE is still the record (or class instance, or a
    // union of them with unit arms), and the keyed read goes through the
    // dyn representation of that value, exactly as `Object` property
    // lookup does on the object.
    const viewOfStatic =
      receiverIr?.kind === "dyn" &&
      !isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
      (obj.type.kind === "record" || obj.type.kind === "union" || obj.type.kind === "object") &&
      lowerer.dynConvertible(obj.type);
    if (
      obj.type.kind === "dyn" ||
      (obj.type.kind === "object" && obj.type.className === "%Error") ||
      isDynTypedRefType(obj.type) ||
      viewOfStatic
    ) {
      const rawKey = lowerer.lowerExpr(expr.argumentExpression);
      // Number, bool, and DYN keys stringify (ToPropertyKey) — the
      // dyn-keyed read `catchWarning[warning.name]` where the property
      // chain itself lowered dyn.
      const key =
        rawKey.type.kind === "dyn" ||
        rawKey.type.kind === "symbol" ||
        (rawKey.type.kind === "union" && lowerer.dynConvertible(rawKey.type))
          ? lowerer.coerceToExpected(rawKey, DYN)
          : lowerRecordPropertyKey(lowerer, rawKey, expr.argumentExpression);
      if (key.type.kind === "string" || key.type.kind === "dyn") {
        const opt = hasOptionalChainGuard(expr.expression, lowerer);
        const read: IrExpr = {
          kind: "dynKeyGet",
          key,
          ...(opt ? { optional: true as const } : {}),
          value: lowerer.coerceToExpected(obj, DYN),
          type: DYN,
          loc: locOf(expr),
        };
        if (obj.type.kind === "object") return classKeyedReadResult(lowerer, expr, read);
        // A literal key naming a DECLARED member (`list["length"]`,
        // `list["item"]`) reads that member at its own type; only keys the
        // index signature answers take the index value type.
        const declared = declaredMemberRead(lowerer, expr, read);
        if (declared !== null) return declared;
        // An interface with an index signature answers a missing key with
        // undefined; keep the value type armed with undefined, as a class
        // instance's checked-dynamic view does. A non-null assertion is the
        // explicit proven-present form (`record[key]!`): `!` performs no
        // check, so a numeric consumer coerces the direct read (ToNumber
        // answers NaN for undefined, as Node computes), while a use that
        // lets the value escape keeps the index value's undefined arm.
        const assertion =
          ts.isNonNullExpression(expr.parent) && expr.parent.expression === expr
            ? expr.parent
            : null;
        if (assertion !== null && convertingUseOf(lowerer, assertion) === "number")
          return lowerer.maybeNarrow(read, expr);
        const indexValue = receiverIndexValueType(
          lowerer,
          expr.expression,
          expr.argumentExpression,
        );
        // A container index value behind `!` takes the assertion as the
        // presence proof: escaping it as the record/class/array itself is
        // what the program asked for, and the store paths below have no
        // union receiver. Scalar values keep the missing-key arm, which is
        // what a numeric, string or typeof consumer observes in Node.
        const container =
          indexValue !== null &&
          (indexValue.kind === "record" ||
            indexValue.kind === "object" ||
            indexValue.kind === "array");
        const optional =
          indexValue !== null && !(assertion !== null && container)
            ? lowerer.withUndefinedArmOf(indexValue)
            : null;
        return optional !== null
          ? lowerer.coerceInto(expr, read, optional)
          : lowerer.maybeNarrow(read, expr);
      }
    }
    // A checker-`any` receiver that LOWERS to a static ARRAY
    // (`pm.split("@")[0]` — the dyn-receiver string machinery answers
    // string[]): the element read rides the ordinary array path on the
    // lowered value (invalid indices trap, divergence 4's policy).
    if (obj.type.kind === "array") {
      const index = lowerer.lowerExpr(expr.argumentExpression);
      if (index.type.kind === "f64") {
        const safe = lowerSafeIndexRead(lowerer, obj, index, locOf(expr));
        if (safe) return safe;
        return lowerer.maybeNarrow(
          { kind: "arrayGet", arr: obj, index, type: obj.type.elem, loc: locOf(expr) },
          expr,
        );
      }
    }
  }
  // `env[key]` on a UNION of record shapes (`ProcessEnv | Record<string,
  // string>` — the env-bag parameter pattern): the per-arm keyed read,
  // joined exactly like the dot form (lowerUnionProperty's keyed path).
  if (receiverIr?.kind === "union") {
    const value = narrowedUnionReceiver(
      lowerer,
      expr.expression,
      lowerer.lowerExpr(expr.expression),
      receiverIr,
    );
    if (value.type.kind === "union") {
      let key = lowerer.lowerExpr(expr.argumentExpression);
      // A loop's number over an array is stored with the hole's undefined arm; the checker calls it a number.
      if (arrayLikeArms(lowerer, value.type.unionId))
        key = lowerOptionalNumber(lowerer, key, locOf(expr.argumentExpression));
      // `ArrayLike<number>` element read, per arm.
      if (key.type.kind === "f64" && arrayLikeArms(lowerer, value.type.unionId)) {
        return {
          kind: "call",
          callee: arrayLikeHelper(lowerer, value.type.unionId, "get", locOf(expr)),
          args: [value, key],
          type: F64,
          loc: locOf(expr),
        };
      }
      if (key.type.kind === "f64") {
        const def = lowerer.unions.get(value.type.unionId);
        const presentArms = def?.arms.filter((arm) => !isUnitType(arm)) ?? [];
        if (presentArms.length === 1 && presentArms[0]?.kind === "string") {
          const property = runtimeOptionalElementKey(expr.argumentExpression);
          const receiver =
            property === null
              ? null
              : lowerer.runtimeOptionalPropertyReceiver(expr.expression, value, STRING, property);
          if (receiver !== null) {
            return {
              kind: "strIntrinsic",
              method: "charAt",
              receiver,
              args: [key],
              type: STRING,
              loc: locOf(expr),
            };
          }
        }
      }
      if (key.type.kind === "f64" && ts.isNumericLiteral(expr.argumentExpression)) {
        const element = lowerUnionTupleRead(
          lowerer,
          value,
          Number(expr.argumentExpression.text),
          locOf(expr),
        );
        if (element) return lowerer.maybeNarrow(element, expr);
      }
      if (key.type.kind === "f64") {
        const optional = optionalArmIndexRead(lowerer, value, key, locOf(expr));
        if (optional) return lowerer.maybeNarrow(optional, expr);
        const safe = lowerOptionalArrayIndexRead(lowerer, expr, value, key);
        if (safe) return safe;
      }
      if (key.type.kind === "string" || key.type.kind === "f64") {
        const lit = ts.isStringLiteral(expr.argumentExpression)
          ? expr.argumentExpression.text
          : null;
        // `entry[0]` / `entry["0"]` over a union of record layouts (one
        // interface whose optional fields gave two runtime layouts) with
        // numeric-named properties: a literal key is the property key's
        // canonical text, exactly the dotted read of that field.
        const literalKey =
          lit ??
          (ts.isNumericLiteral(expr.argumentExpression)
            ? String(Number(expr.argumentExpression.text))
            : null);
        if (literalKey !== null) {
          const arms = lowerer.unions.get(value.type.unionId)?.arms ?? [];
          if (
            arms.length > 0 &&
            arms.every(
              (arm) =>
                arm.kind === "record" &&
                !lowerer.shapes.get(arm.shapeId)?.tuple &&
                lowerer.shapes.get(arm.shapeId)?.fields.some((f) => f.name === literalKey),
            )
          ) {
            const dotted = lowerUnionProperty(lowerer, expr, literalKey);
            if (dotted) return lowerer.maybeNarrow(dotted, expr);
          }
        }
        const keyed = lowerUnionKeyedRead(lowerer, expr, value.type.unionId, value, key, lit);
        // JavaScript: an element the checker types as present (a regular expression match's group, `string`) can
        // still read undefined (a group that did not participate); the read keeps its undefined arm, never an
        // unchecked narrowing to the present type.
        if (
          keyed &&
          isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
          keyed.type.kind === "union" &&
          lowerer.armTag(keyed.type.unionId, UNDEFINED_T) >= 0
        )
          return keyed;
        if (keyed) return lowerer.maybeNarrow(keyed, expr);
      }
    }
  }
  if (receiverIr?.kind !== "array") {
    // JavaScript under native dyn: a computed read on a standard global object (Vue's reactivity, `Symbol[key]` for
    // every name Object.getOwnPropertyNames(Symbol) lists) reads the page's own global, as untyped code reads it.
    if (
      isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
      nativeDyn() &&
      browserTarget() &&
      ts.isIdentifier(expr.expression) &&
      ["Symbol", "Math", "Reflect", "Object", "Number", "JSON", "Intl"].some((name) =>
        lowerer.isStdlibGlobal(expr.expression as ts.Identifier, name),
      )
    ) {
      const global: IrExpr = {
        kind: "jsOp",
        op: "globalGet",
        name: expr.expression.text,
        args: [],
        type: JSVAL,
        loc: locOf(expr.expression),
      };
      const key = lowerRecordPropertyKey(
        lowerer,
        lowerer.lowerExpr(expr.argumentExpression),
        expr.argumentExpression,
      );
      return lowerer.maybeNarrow(
        {
          kind: "dynKeyGet",
          value: lowerer.coerceToExpected(global, DYN),
          key,
          type: DYN,
          loc: locOf(expr),
        },
        expr,
      );
    }
    const receiver = tryLowerExpression(lowerer, expr.expression);
    {
      // (A number or boolean receiver in JavaScript too: the else branch of `typeof value === "number"` in a
      // specialization for numbers, Babylon Lite's setUniformValue, where the slot can only hold undefined. The
      // untyped read throws for undefined and answers undefined for a number, as JavaScript does.)
      if (
        receiver?.type.kind === "dyn" ||
        (receiver &&
          isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
          (receiver.type.kind === "union" ||
            receiver.type.kind === "bytes" ||
            receiver.type.kind === "f64" ||
            receiver.type.kind === "bool") &&
          lowerer.dynConvertible(receiver.type)) ||
        (receiver && liveStaticsClassValue(lowerer, receiver.type, expr))
      ) {
        const rawKey = lowerer.lowerExpr(expr.argumentExpression);
        // (`list["1" as any]`: the key is a page value, which the untyped read converts.)
        const key =
          rawKey.type.kind === "jsval" && nativeDyn()
            ? lowerer.coerceToExpected(rawKey, DYN)
            : lowerRecordPropertyKey(lowerer, rawKey, expr.argumentExpression);
        return lowerer.maybeNarrow(
          {
            kind: "dynKeyGet",
            value: lowerer.coerceInto(expr.expression, receiver, DYN),
            key,
            type: DYN,
            loc: locOf(expr),
          },
          expr,
        );
      }
      if (
        receiver?.type.kind === "func" &&
        canBoxFuncIntoDyn(
          receiver.type,
          (id) => lowerer.shapes.get(id),
          (id) => lowerer.unions.get(id),
        )
      ) {
        const key = lowerRecordPropertyKey(
          lowerer,
          lowerer.lowerExpr(expr.argumentExpression),
          expr.argumentExpression,
        );
        if (key.type.kind === "string") {
          const boxed: IrExpr = {
            kind: "dynFrom",
            value: receiver,
            type: DYN,
            loc: locOf(expr.expression),
          };
          return lowerer.maybeNarrow(
            { kind: "dynKeyGet", key, value: boxed, type: DYN, loc: locOf(expr) },
            expr,
          );
        }
      }
    }
    // A checker-`any` receiver that lowers to a string (an implicit-any
    // package parameter specialized for a string argument) indexes the
    // string the same way. A string parameter's storage may be a union the
    // checker declares as `string` (runtime-optional storage widens a
    // parameter so a missing argument holds undefined); the lowered value
    // narrows back to string, and it indexes like any string receiver.
    if (receiverIr?.kind === "string" || receiver?.type.kind === "string") {
      // An indexed string property is absent for non-integer and missing
      // indexes. charAt has different coercion and out-of-range semantics.
      const recv = lowerer.lowerExpr(expr.expression);
      const rawIndex = lowerer.lowerExpr(expr.argumentExpression);
      // A checked-dynamic index (an untyped JavaScript parameter, a parsed
      // value) reads the property its key names, as JavaScript does: a code
      // unit for an integer index, the length for "length", else undefined.
      // The checker's string type does not describe those results, so the
      // value stays checked-dynamic and consumers convert it.
      if (rawIndex.type.kind === "dyn" && lowerer.dynConvertible(recv.type)) {
        const key = lowerRecordPropertyKey(lowerer, rawIndex, expr.argumentExpression);
        return {
          kind: "dynKeyGet",
          value: lowerer.coerceInto(expr.expression, recv, DYN),
          key,
          type: DYN,
          loc: locOf(expr),
        };
      }
      const index = lowerOptionalNumber(
        lowerer,
        rawIndex,
        locOf(expr.argumentExpression),
        expr.argumentExpression,
      );
      if (index.type.kind === "f64" && recv.type.kind === "string") {
        // The WasmGC and browser lanes without undefined slots (the native
        // page lane, the browser target on LLVM, where they are off; a WasmGC
        // build that turns them off) keep charAt's "" for a `string`-typed read
        // whose index cannot be undefined, unless the use tells "" from
        // undefined and SCRIPTC_EXACT_STRING_INDEX asks for the exact read.
        if (
          wasmGcLaneTarget() &&
          !undefinedSlots() &&
          rawIndex.type.kind === "f64" &&
          lowerer.mapTypeOf(lowerer.typeOf(expr))?.kind === "string" &&
          !untypedPageJs(expr) &&
          !(exactStringIndex() && tellsMissingUnit(expr))
        )
          return {
            kind: "strIntrinsic",
            method: "charAt",
            receiver: recv,
            args: [index],
            type: STRING,
            loc: locOf(expr),
          };
        // A proven in-bounds integer index always names a code unit, where
        // charAt and the property read agree.
        if (lowerer.stringIndexBounds.inBounds(expr))
          return {
            kind: "strIntrinsic",
            method: "charAt",
            receiver: recv,
            args: [index],
            type: STRING,
            loc: locOf(expr),
          };
        return lowerOptionalStringIndex(
          lowerer,
          recv,
          index,
          lowerer.withUndefinedArm(STRING),
          locOf(expr),
        );
      }
      // A stored string | undefined receiver whose read the bounds proof
      // covers: the guard that proved the index is in bounds also read the
      // receiver's length, so a read that is reached has the string arm and
      // names a code unit. Read it directly: no union wrapper, bounds test,
      // integrality test or unit-arm throw remains in the loop.
      if (
        index.type.kind === "f64" &&
        recv.type.kind === "union" &&
        lowerer.stringIndexBounds.inBounds(expr)
      ) {
        const tag = lowerer.armTag(recv.type.unionId, STRING);
        const present = lowerer.unions
          .get(recv.type.unionId)
          ?.arms.filter((arm) => !isUnitType(arm));
        if (tag >= 0 && present?.length === 1 && present[0]?.kind === "string") {
          const text: IrExpr = {
            kind: "unionNarrow",
            unionId: recv.type.unionId,
            tag,
            value: recv,
            type: STRING,
            loc: locOf(expr.expression),
          };
          return {
            kind: "strIntrinsic",
            method: "charAt",
            receiver: text,
            args: [index],
            type: STRING,
            loc: locOf(expr),
          };
        }
      }
      // The checker narrowed the receiver to string, but its stored value
      // is still the union (an array-derived binding, a typeof guard).
      if (index.type.kind === "f64") {
        const read = lowerUnionStringIndex(
          lowerer,
          recv,
          index,
          lowerer.withUndefinedArm(STRING),
          locOf(expr),
        );
        if (read) return read;
      }
      lowerer.unsupported(
        "SC1090",
        expr,
        "string indexing with this index/result shape (expected a number index and a string or string | undefined result)",
      );
    }
    // A NULLISH receiver (`(null)["k"]`): Node's RequireObjectCoercible
    // TypeError at the read, after the key's own expression. The message
    // needs only the key's spelling, which a runtime key cannot supply
    // without V8's no-side-effect renderer, so that form keeps a written
    // refusal instead of a runtime fence.
    if (receiver && isUnitType(receiver.type)) {
      const key = lowerer.foldedStringKeyOf(expr.argumentExpression);
      if (key === null)
        lowerer.unsupported(
          "SC1090",
          expr,
          "reading a member of a nullish value with a runtime key (Node throws before it converts the key)",
        );
      const unit = receiver.type.kind === "nullT" ? "null" : "undefined";
      return throwAfterEach(
        [receiver],
        nullishReadTypeError(
          unit,
          key,
          lowerer.mapTypeOf(lowerer.typeOf(expr)) ?? F64,
          locOf(expr),
        ),
        locOf(expr),
      );
    }
    const held = unionRecordKeyRead(lowerer, expr, {
      loc: locOf(expr),
      key: (key, node) => lowerRecordPropertyKey(lowerer, key, node),
      readable: (shapeId, type) => recordKeyResultOk(lowerer, lowerer.shapes.get(shapeId)!, type),
      keys: literalUnionKeyTexts(lowerer, expr.argumentExpression),
      chain: (record, shapeId, key, keys, type) =>
        literalKeyChain(lowerer, expr, record, shapeId, key, keys, type),
    });
    if (held) return lowerer.maybeNarrow(held, expr);
    // A builtin module's binding read by a computed key (`viaRequire[name]`): its object's read.
    if (ts.isIdentifier(expr.expression)) {
      const bound = builtinModuleBinding(lowerer, expr.expression);
      const object =
        bound && builtinNamespaceValue(lowerer, bound.module, bound.form, locOf(expr.expression));
      if (object)
        return {
          kind: "dynKeyGet",
          value: object,
          key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN),
          type: DYN,
          loc: locOf(expr),
        };
    }
    // Package JavaScript reading a module namespace by a computed key (`core.regexes[format]`): the namespace object's read.
    if (
      nativeDyn() &&
      isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
      ((lowerer.typeOf(expr.expression).getSymbol()?.flags ?? 0) & ts.SymbolFlags.ValueModule) !== 0
    ) {
      const namespace = lowerer.lowerExpr(expr.expression);
      const object =
        namespace.type.kind === "dyn"
          ? namespace
          : namespace.type.kind === "moduleNs"
            ? lowerer.coerceToExpected(namespace, DYN)
            : null;
      if (object?.type.kind === "dyn")
        return {
          kind: "dynKeyGet",
          value: object,
          key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN),
          type: DYN,
          loc: locOf(expr),
        };
    }
    lowerer.unsupported("SC1090", expr, "element access on non-array values");
  }
  let arr = lowerer.lowerExpr(expr.expression);
  const runtimeOptionalSource = lowerer.runtimeOptionalSourceValue(expr.expression, arr);
  if (
    runtimeOptionalSource?.kind === "varRef" &&
    runtimeOptionalSource.type.kind === "union" &&
    arr.type.kind === "array"
  ) {
    // lowerer.lowerElementAccess has already recognized a captured
    // array | undefined receiver and supplied its checked extraction as
    // the expression override. Rebuild that check here so a missing
    // receiver throws the member-access error Node exposes, rather than
    // the generic target-union narrowing error. The stored receiver is a
    // varRef, so both the tag test and extraction read the same value
    // without repeating an effect.
    const stored = runtimeOptionalSource;
    if (stored.type.kind !== "union")
      throw new InternalCompilerError("runtime-optional array source lost its union storage");
    const unionId = stored.type.unionId;
    const undefTag = lowerer.armTag(unionId, UNDEFINED_T);
    const valueTag = lowerer.armTag(unionId, arr.type);
    const property = runtimeOptionalElementKey(expr.argumentExpression);
    if (undefTag >= 0 && valueTag >= 0 && property !== null) {
      arr = {
        kind: "ternary",
        cond: {
          kind: "unionIsTag",
          unionId,
          tag: undefTag,
          negated: false,
          value: stored,
          type: BOOL,
          loc: locOf(expr.expression),
        },
        then: nodeThrowExpr(
          1,
          "",
          `Cannot read properties of undefined (reading '${property}')`,
          arr.type,
          locOf(expr.expression),
        ),
        else_: {
          kind: "unionNarrow",
          unionId,
          tag: valueTag,
          value: stored,
          type: arr.type,
          loc: locOf(expr.expression),
        },
        type: arr.type,
        loc: locOf(expr.expression),
      };
    }
  }
  if (
    arr.type.kind === "union" &&
    lowerer.armTag(arr.type.unionId, UNDEFINED_T) >= 0 &&
    receiverIr.kind === "array"
  ) {
    // As with tuple receivers above, an unchecked outer read can be
    // undefined even when the checker reports an array. Extract the
    // present array arm with a runtime tag check before arrayGet or the
    // safe indexed-read helper runs.
    const present = lowerer.stripUndefinedArm(arr.type);
    const helper =
      present.kind === "array"
        ? lowerer.narrowedArmHelper(arr.type.unionId, present, locOf(expr.expression))
        : null;
    arr = helper
      ? lowerer.checkedNarrowCall(helper, arr, present, locOf(expr.expression))
      : lowerer.maybeNarrow(arr, expr.expression);
  }
  // The checker sees an array but the VALUE is an island handle (an
  // array-typed .d.ts surface: `parts()[0]` on a declared `string[]`
  // return, `issue.path[0]` on a declared member — arrays never exit
  // eagerly, so the call/member read stays jsval): the read rides
  // engine ops with the declared-element exit, never a static arrayGet
  // over a jsval (the validator ICE).
  if (arr.type.kind === "jsval") return islandElementRead(lowerer, expr, arr);

  // A union of tuples and arrays the checker reads as one array: the
  // position is read in the value itself once the index is known
  // (unionArmsView), below.
  const armsView = unionArmsView(lowerer, expr.expression, arr, receiverIr, locOf(expr.expression));
  // Any other union the checker has narrowed to the array (`typeof x === "function" ? x(i) : x?.[i]` over `string[] |
  // ((i) => string) | undefined`; the optional chain's present arms): the read goes through the array arm.
  if (armsView === null && arr.type.kind === "union" && receiverIr.kind === "array")
    arr = lowerer.maybeNarrow(arr, expr.expression);

  // An alias or container of an evolving array whose reads disagree
  // (`rows[0]` after `const rows = [xs]`) holds elements the checker's type
  // does not list, so its element read stays checked-dynamic.
  const heldEvolving = arr.type.kind === "dyn" && readsHeldEvolvingArray(lowerer, expr.expression);
  // The checker sees an array but the VALUE lowered checked-dynamic (a
  // jsdoc-typed default export from a .js module — signature 14): the
  // read rides the dynCheck boundary when the array shape is one the checked-dynamic tree
  // can validate, and fences by name when it is not — an arrayGet over a
  // dyn receiver is never emitted (the validator ICE).
  if (arr.type.kind === "dyn" && !heldEvolving) {
    if (
      canDynCheckTo(
        receiverIr,
        (id) => lowerer.shapes.get(id),
        (id) => lowerer.unions.get(id),
      )
    ) {
      arr = { kind: "dynCheck", value: arr, type: receiverIr, loc: locOf(expr) };
    } else {
      lowerer.unsupported(
        "SC1090",
        expr,
        `element access on checked-dynamic values with '${lowerer.fmt(receiverIr)}' elements`,
      );
    }
  }
  // Array reads can themselves supply an index. A missing numeric value
  // is undefined, which names the array's "undefined" property
  // (undefined-index.ts).
  let index = lowerOptionalIndex(
    lowerer,
    lowerer.lowerExpr(expr.argumentExpression),
    locOf(expr.argumentExpression),
    expr.argumentExpression,
  );
  // A page number indexes as a number (lowerElementIndex).
  if (index.type.kind === "jsval") index = lowerer.coerceToExpected(index, F64);
  // An array that cannot box to dyn (island elements) reads by a checked
  // numeric index: a dyn key that is not a number is a TypeError, not a
  // property lookup.
  if (arr.type.kind === "array" && index.type.kind === "dyn" && !lowerer.dynConvertible(arr.type)) {
    index = lowerer.coerceToExpected(index, F64);
  }
  if (heldEvolving)
    return {
      kind: "dynKeyGet",
      value: arr,
      key: lowerer.coerceToExpected(index, DYN),
      type: DYN,
      loc: locOf(expr),
    };
  if (
    arr.type.kind === "array" &&
    (index.type.kind === "dyn" ||
      (isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
        index.type.kind !== "f64" &&
        lowerer.dynConvertible(index.type)))
  ) {
    return {
      kind: "dynKeyGet",
      value: lowerer.coerceToExpected(arr, DYN),
      // A non-f64 key (a JavaScript file's `arr[true]`, an `any` index) is a
      // dynamic key: the property read below the IR is dynamic, and the
      // class member dispatch helpers take a dynamic key — never the bool or
      // record value the checker typed here.
      key: lowerer.coerceToExpected(index, DYN),
      type: DYN,
      loc: locOf(expr),
    };
  }
  if (index.type.kind !== "f64") {
    lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
  }
  if (armsView) {
    // Like every array read, the answer keeps its undefined: an index past
    // the arm's end reads it whatever the checker's type says.
    const read = unionArmsIndexRead(lowerer, armsView, index, locOf(expr));
    if (read) return read;
    lowerer.unsupported(
      "SC1090",
      expr,
      `indexing a union of tuples and arrays read as '${lowerer.fmt(receiverIr)}' whose elements have no common representation (narrow it to one arm first)`,
    );
  }
  // The LOWERED receiver's element type wins over the checker's when
  // both are arrays: a spoke result can be more precise than the
  // declared surface (emitter.listeners() answers the event's tuple
  // signature where the .d.ts says Function[], which would flatten the
  // element to a zero-parameter closure).
  const elemT = arr.type.kind === "array" ? arr.type.elem : receiverIr.elem;
  // Every ordinary array read is a JavaScript property read: an invalid
  // index answers undefined, even when the checker was built without
  // noUncheckedIndexedAccess. Keep the explicit optional union in the IR
  // so it can flow through templates, locals, calls, returns, operators,
  // and narrowing. The helper performs one length/proof check and then
  // uses the dense getter for the proven-present path, so this does not
  // change the storage representation or the low-level getter itself.
  // Consumers decide the operation from the CHECKER's type: a member call
  // on a read the checker types as present resolves its receiver through
  // checkerTypedReceiver (lower-calls.ts), which throws Node's member-read
  // TypeError for this undefined arm and lowers the present arm statically.
  if (arr.type.kind === "array") {
    // A non-null assertion is the explicit proven-present form. Preserve
    // the dense getter's established bounds trap where the asserted value
    // must be the element type (library ABI checks and the catchable
    // RangeError contract for an out-of-bounds assert). Where undefined is
    // representable, the assertion keeps JavaScript's unchecked read.
    // A declared `(T | undefined)[]` element (stored as T) keeps its
    // optional read: the assertion then narrows it with a catchable
    // TypeError, as for a union element.
    const declaredOptional = arr.type.optionalElements === true;
    const provenPresent =
      ts.isNonNullExpression(expr.parent) &&
      expr.parent.expression === expr &&
      !declaredOptional &&
      !assertedElementKeepsUndefined(lowerer, expr.parent);
    // On the WasmGC lanes an index past the end reads what JavaScript reads (or throws a catchable TypeError where
    // the element type cannot hold undefined), never the bounds trap.
    if (provenPresent && wasmGcLaneTarget()) {
      const asserted = lowerAssertedIndexRead(lowerer, arr, index, locOf(expr));
      if (asserted) return lowerer.maybeNarrow(asserted, expr);
    }
    if (provenPresent) {
      return lowerer.maybeNarrow(
        { kind: "arrayGet", arr, index, type: elemT, loc: locOf(expr) },
        expr,
      );
    }
    const safe = lowerSafeIndexRead(lowerer, arr, index, locOf(expr));
    if (safe) return safe;
  }
  // --npm-static package files retain the original slice-specific route
  // for compatibility with package-source inference.
  if (
    arr.type.kind === "array" &&
    arr.kind === "arrIntrinsic" &&
    arr.method === "slice" &&
    npmStaticPackageOfPath(ts.getSourceFileOfNode(expr).fileName) !== null
  ) {
    const safe = lowerSafeIndexRead(lowerer, arr, index, locOf(expr));
    if (safe) return safe;
  }
  // A union-element read narrows like an identifier when the checker has
  // narrowed THIS occurrence (`if (a[0] !== undefined) use(a[0])` — tsc
  // narrows literal-index element accesses).
  return lowerer.maybeNarrow({ kind: "arrayGet", arr, index, type: elemT, loc: locOf(expr) }, expr);
}

/** A record receiver that an outer keyed read left optional
 * (`nested[a][b]`, where `nested[a]` can miss). The receiver evaluates
 * once into `stmts`; `present` is its record arm, valid only once the
 * access has tested `stable` against the undefined (or, for reads, null)
 * arm. */
interface OptionalRecordReceiver {
  stmts: IrStmt[];
  stable: IrExpr;
  present: IrExpr;
  unionId: string;
  undefTag: number;
  nullish: "undefined" | "null";
}

function optionalRecordReceiver(
  lowerer: Lowerer,
  value: IrExpr,
  loc: SrcLoc,
  allowNull = false,
): OptionalRecordReceiver | null {
  if (value.type.kind !== "union") return null;
  const unionId = value.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (arms?.length !== 2) return null;
  let undefTag = lowerer.armTag(unionId, UNDEFINED_T);
  let nullish: OptionalRecordReceiver["nullish"] = "undefined";
  // A null-initialized slot assigned a record later (iconv-lite's
  // `encodings = null` table, filled on first use): the checker narrows
  // the read to the record, the storage keeps the null arm.
  if (undefTag < 0 && allowNull) {
    undefTag = lowerer.armTag(unionId, NULL_T);
    nullish = "null";
  }
  if (undefTag < 0) return null;
  const record = arms[1 - undefTag]!;
  if (record.kind !== "record") return null;
  const stmts: IrStmt[] = [];
  const stable = stabilized(lowerer, value, "%recordReceiver", stmts);
  const present: IrExpr = {
    kind: "unionNarrow",
    unionId,
    tag: lowerer.armTag(unionId, record),
    value: stable,
    type: record,
    loc,
  };
  return { stmts, stable, present, unionId, undefTag, nullish };
}

/** `value`, evaluated once at this point of `out`. */
function stabilized(lowerer: Lowerer, value: IrExpr, name: string, out: IrStmt[]): IrExpr {
  if (isSafeToRepeat(value)) return value;
  // `null` and `undefined` carry no payload to hold: the value runs once for
  // its effects, and its literal stands in for it afterwards.
  if (value.type.kind === "nullT" || value.type.kind === "undefinedT") {
    if (!isSafeToDiscard(value)) out.push({ kind: "exprStmt", expr: value, loc: value.loc });
    return {
      kind: "unitLit",
      unit: value.type.kind === "nullT" ? "null" : "undefined",
      type: value.type,
      loc: value.loc,
    };
  }
  const tmp = lowerer.declareHiddenLocal(name, value.type);
  out.push({ kind: "varDecl", localId: tmp.id, init: value, loc: value.loc });
  return varRef(tmp.id, value.type, value.loc);
}

function undefinedReceiver(receiver: OptionalRecordReceiver, loc: SrcLoc): IrExpr {
  return {
    kind: "unionIsTag",
    unionId: receiver.unionId,
    tag: receiver.undefTag,
    negated: false,
    value: receiver.stable,
    type: BOOL,
    loc,
  };
}

/** Node's TypeError for a keyed read or write on an undefined (or null)
 * receiver. */
function undefinedReceiverThrow(
  key: IrExpr,
  action: "read" | "set",
  type: IrType,
  loc: SrcLoc,
  nullish: OptionalRecordReceiver["nullish"] = "undefined",
): IrExpr {
  const head = `Cannot ${action} properties of ${nullish} (${action === "read" ? "reading" : "setting"} '`;
  const message: IrExpr = {
    kind: "strConcat",
    left: {
      kind: "strConcat",
      left: { kind: "strLit", value: head, type: STRING, loc },
      right: key,
      type: STRING,
      loc,
    },
    right: { kind: "strLit", value: "')", type: STRING, loc },
    type: STRING,
    loc,
  };
  return {
    kind: "libCall",
    fn: "error.nodeThrow",
    args: [numLit(1, loc), { kind: "strLit", value: "", type: STRING, loc }, message],
    type,
    loc,
  };
}

/** The receiver and key of a keyed access whose receiver can be undefined,
 * evaluated in order into `stmts`, with the receiver's record arm and the
 * key's property-name string. Null when the receiver is not optional. */
function guardedRecordAccess(
  lowerer: Lowerer,
  access: ts.ElementAccessExpression,
  rawObj: IrExpr,
  allowNull = false,
): { receiver: OptionalRecordReceiver; key: IrExpr; name: IrExpr } | null {
  const receiver = optionalRecordReceiver(lowerer, rawObj, locOf(access.expression), allowNull);
  if (!receiver) return null;
  const keyNode = access.argumentExpression;
  const litKey = recordKeyLiteralText(keyNode) ?? recordKeyTypeLiteralText(lowerer, keyNode);
  const key =
    litKey !== null
      ? ({ kind: "strLit", value: litKey, type: STRING, loc: locOf(keyNode) } satisfies IrExpr)
      : stabilized(lowerer, lowerer.lowerExpr(keyNode), "%recordKey", receiver.stmts);
  // A symbol key names no string property; its message spelling is not
  // modeled.
  const name =
    key.type.kind === "symbol"
      ? ({ kind: "strLit", value: "Symbol()", type: STRING, loc: locOf(keyNode) } satisfies IrExpr)
      : lowerRecordPropertyKey(lowerer, key, keyNode);
  return { receiver, key, name };
}

/** `nested[a][b] = v` where `nested[a]` can miss: the receiver, the key and
 * the value evaluate in order, then an undefined receiver throws Node's
 * TypeError and a present one takes the write. Only member and identifier
 * receivers are probed, since a probe that finds no optional receiver
 * lowers the receiver again. */
function lowerGuardedRecordWrite(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  target: ts.ElementAccessExpression,
): IrStmt | null {
  let receiverNode: ts.Expression = target.expression;
  while (ts.isParenthesizedExpression(receiverNode)) receiverNode = receiverNode.expression;
  if (
    lowerer.chainRecvByNode.has(target.expression) ||
    !(
      ts.isElementAccessExpression(receiverNode) ||
      ts.isPropertyAccessExpression(receiverNode) ||
      ts.isIdentifier(receiverNode)
    )
  )
    return null;
  const guarded = guardedRecordAccess(lowerer, target, lowerer.lowerExpr(target.expression));
  if (!guarded) return null;
  const { receiver, key, name } = guarded;
  const loc = locOf(expr);
  const value = stabilized(lowerer, lowerer.lowerExpr(expr.right), "%recordValue", receiver.stmts);
  const write = lowerer.withExpressionOverride(target.expression, receiver.present, () =>
    lowerer.withExpressionOverride(target.argumentExpression, key, () =>
      lowerer.withExpressionOverride(expr.right, value, () => lowerer.lowerElementWrite(expr)),
    ),
  );
  return {
    kind: "block",
    body: [
      ...receiver.stmts,
      {
        kind: "if",
        cond: undefinedReceiver(receiver, loc),
        then: [{ kind: "exprStmt", expr: undefinedReceiverThrow(name, "set", VOID, loc), loc }],
        else_: [write],
        loc,
      },
    ],
    loc,
  };
}

/** `b[i] = v` where the checker's flow type of `b` is a typed array but
 * its storage is wider. A hoisted JavaScript `var` (or a field written
 * after construction) holds `bytes | undefined`: the receiver, index and
 * value evaluate in order, then an undefined receiver throws Node's
 * TypeError and a present one takes the typed store. Any other storage (a
 * `var` later reassigned a string, a checked-dynamic value) takes the
 * checked-dynamic store, which applies whatever value the receiver holds. */
function lowerWiderBytesWrite(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  target: ts.ElementAccessExpression,
  recv: IrExpr,
): IrStmt {
  const loc = locOf(expr);
  if (recv.type.kind === "union") {
    const unionId = recv.type.unionId;
    const arms = lowerer.unions.get(unionId)?.arms;
    const undefTag = lowerer.armTag(unionId, UNDEFINED_T);
    const bytes = arms?.length === 2 && undefTag >= 0 ? arms[1 - undefTag]! : null;
    const keyType = lowerer.mapTypeOf(lowerer.typeOf(target.argumentExpression));
    const index =
      bytes?.kind === "bytes" && keyType?.kind === "f64"
        ? lowerer.lowerExpr(target.argumentExpression)
        : null;
    // An index stored wider than a number (a hoisted `var` counter) keeps
    // the checked-dynamic store below, which converts the key exactly.
    if (bytes?.kind === "bytes" && index?.type.kind === "f64") {
      const stmts: IrStmt[] = [];
      const stable = stabilized(lowerer, recv, "%bytesReceiver", stmts);
      const key = stabilized(lowerer, index, "%bytesIndex", stmts);
      const value = stabilized(
        lowerer,
        lowerer.lowerExprExpecting(expr.right, F64),
        "%bytesValue",
        stmts,
      );
      const name = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
      const present: IrExpr = {
        kind: "unionNarrow",
        unionId,
        tag: 1 - undefTag,
        value: stable,
        type: bytes,
        loc,
      };
      return {
        kind: "block",
        body: [
          ...stmts,
          {
            kind: "if",
            cond: {
              kind: "unionIsTag",
              unionId,
              tag: undefTag,
              negated: false,
              value: stable,
              type: BOOL,
              loc,
            },
            then: [{ kind: "exprStmt", expr: undefinedReceiverThrow(name, "set", VOID, loc), loc }],
            else_: [{ kind: "bytesSet", arr: present, index: key, value, loc }],
            loc,
          },
        ],
        loc,
      };
    }
  }
  if (!lowerer.dynConvertible(recv.type)) {
    lowerer.unsupported(
      "SC1090",
      target.expression,
      `typed-array element writes through '${lowerer.fmt(recv.type)}' storage`,
    );
  }
  return {
    kind: "exprStmt",
    expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceInto(target.expression, recv, DYN)),
    loc,
  };
}

/** `r[k]` over a (non-tuple) record shape. A LITERAL key naming a declared
 * field is the bracket spelling of field access (the ONLY spelling tsc
 * permits for signature-declared fields under
 * noPropertyAccessFromIndexSignature) — an ordinary recordGet. Everything
 * else is a runtime-keyed read (recordKeyGet): declared fields answer
 * first via an emitted string-switch, index-signature shapes fall through
 * to the overflow map. The result type is the index signature's value type
 * armed with undefined (dyn for `unknown`): a missing key reads undefined,
 * as in JavaScript, whatever noUncheckedIndexedAccess says. Every declared
 * field must be able to SURFACE as that type (equal, an arm of it, or —
 * for dyn results — JSON-safe for the dyn conversion); shapes mixing in
 * fields outside that stay fenced. Declared-only shapes support reads
 * whose key type proves membership (tsc's keyof check): all fields must
 * share the result type, and a smuggled miss traps. */
export function lowerRecordKeyRead(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
  shapeId: string,
  shape: IrRecordShape,
  includeUndefined = false,
): IrExpr {
  const loc = locOf(expr);
  const keyNode = expr.argumentExpression;
  // Literal declared keys are plain field reads (narrowing included).
  // NUMERIC literals are their canonical string spelling — JS object keys
  // ARE strings (`r[1]` reads `r["1"]`), so `b[1]` hits a declared field
  // named "1" (a mapped type over a numeric enum) exactly like `b["1"]`.
  // A key IDENTIFIER whose type proves one literal (a literal-typed
  // const, a keyof-constrained type parameter bound to a literal inside
  // a generic instance) is the same static read — identifier evaluation
  // is pure, so skipping it matches JS exactly.
  const litKey = recordKeyLiteralText(keyNode) ?? recordKeyTypeLiteralText(lowerer, keyNode);
  // An outer keyed read can leave the receiver undefined: evaluate the
  // receiver and the key, then throw Node's TypeError or read the present
  // record.
  // The receiver lowers FIRST (both branches below read it, and JS
  // evaluates the receiver before the key).
  let obj = lowerer.lowerExpr(expr.expression);
  // A record-typed value the page holds (a parameter of a callback the page calls, as page React's
  // state updaters): the page's own keyed read, as on any page value.
  if (obj.type.kind === "jsval") return islandElementRead(lowerer, expr, obj);
  {
    // A null arm is guarded only for string and number keys: other keys
    // already take the checked-dynamic read, which handles null itself.
    // Only a receiver with a null arm asks about the key.
    let allowNull = false;
    if (obj.type.kind === "union" && lowerer.armTag(obj.type.unionId, NULL_T) >= 0) {
      const keyType = litKey !== null ? STRING : lowerer.mapTypeOf(lowerer.typeOf(keyNode));
      allowNull = keyType?.kind === "string" || keyType?.kind === "f64";
    }
    const guarded = guardedRecordAccess(lowerer, expr, obj, allowNull);
    if (guarded) {
      const { receiver, key, name } = guarded;
      const read = lowerer.withExpressionOverride(expr.expression, receiver.present, () =>
        litKey !== null
          ? lowerRecordKeyRead(lowerer, expr, shapeId, shape, includeUndefined)
          : lowerer.withExpressionOverride(keyNode, key, () =>
              lowerRecordKeyRead(lowerer, expr, shapeId, shape, includeUndefined),
            ),
      );
      return {
        kind: "seqExpr",
        stmts: receiver.stmts,
        result: {
          kind: "ternary",
          cond: undefinedReceiver(receiver, loc),
          then: undefinedReceiverThrow(name, "read", read.type, loc, receiver.nullish),
          else_: read,
          type: read.type,
          loc,
        },
        type: read.type,
        loc,
      };
    }
  }
  // A union the checker has narrowed to this record (`typeof x === "function" ? x(k) : x?.[k]` over `Record<string, V> | ((k) => V) | undefined`):
  // the keyed read goes through the record arm.
  if (obj.type.kind === "union") obj = lowerer.maybeNarrow(obj, expr.expression);
  // A record-mapped CHECKER type over a VALUE living in the checked-dynamic tree (a JS
  // file-scope object-literal global): the checked-dynamic keyed read —
  // dynKeyGet against the runtime keys (a missing key answers the checked-dynamic tree
  // undefined, exactly JS); consumers validate (dynCheck) where a
  // static type is required, the member-read discipline.
  if (obj.type.kind === "dyn") {
    let dk =
      litKey !== null
        ? ({ kind: "strLit", value: litKey, type: STRING, loc: locOf(keyNode) } satisfies IrExpr)
        : lowerer.lowerExpr(keyNode);
    // Number AND checked-dynamic keys ride the JS-exact formatter —
    // property keys ARE strings (o[k] is o[String(k)] in JS), and a dyn
    // key (agent.sockets[agent.getName(...)]) stringifies the same way.
    if (dk.type.kind === "union" && lowerer.dynConvertible(dk.type))
      dk = lowerer.coerceToExpected(dk, DYN);
    if (dk.type.kind !== "symbol" && dk.type.kind !== "dyn")
      dk = lowerRecordPropertyKey(lowerer, dk, keyNode);
    if (dk.type.kind !== "string" && dk.type.kind !== "symbol" && dk.type.kind !== "dyn") {
      lowerer.unsupported("SC1090", keyNode, "indexing records with non-string or non-number keys");
    }
    const read: IrExpr = { kind: "dynKeyGet", key: dk, value: obj, type: DYN, loc };
    // Absence probes must keep the checked-dynamic undefined produced by
    // a missing key. The ordinary read narrows to the checker's declared
    // index value (and therefore validates it); ===/!==, ||, and ?? need
    // to observe the missing value instead of throwing during that check.
    return includeUndefined || dynTupleRestReadMayBeAbsent(lowerer, expr)
      ? read
      : lowerer.maybeNarrow(read, expr);
  }
  if (litKey !== null) {
    const nominal = representedClassFieldTarget(lowerer, expr.expression, litKey, obj);
    if (nominal) {
      const read = lowerer.fieldGetExpr(nominal, loc, expr);
      return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
    }
  }
  if (hasClassPayload(lowerer, obj.type)) {
    lowerer.unsupported(
      "SC1090",
      expr,
      "computed property reads through structural views of class instances (use a declared literal key)",
    );
  }
  // Predicates can strengthen optional fields without changing the
  // receiver's stored layout. Use that layout for bracket reads just as
  // fieldTarget does for the corresponding dot reads.
  if (obj.type.kind === "record") {
    const actualShape = lowerer.shapes.get(obj.type.shapeId);
    if (!actualShape)
      throw new InternalCompilerError("record receiver is missing its stored shape");
    shapeId = obj.type.shapeId;
    shape = actualShape;
  }
  if (litKey !== null) {
    const field = shape.fields.find((f) => f.name === litKey);
    if (field) {
      const get: IrExpr = {
        kind: "recordGet",
        obj,
        shapeId,
        field: field.name,
        type: field.type,
        loc,
      };
      return lowerer.maybeNarrow(get, expr);
    }
    // A literal key the shape does not declare, on a shape without an index
    // signature, names no own property of any of its values: the read
    // answers undefined, as Node's does. The checker's key check cannot vouch
    // for it here, since the receiver can be typed from a package's
    // JavaScript while the checker read its declarations. Object.prototype
    // members keep the keyed read below.
    if (shape.indexValue === undefined && !OBJECT_PROTOTYPE_MEMBERS.has(litKey)) {
      return {
        kind: "seqExpr",
        stmts: [{ kind: "exprStmt", expr: obj, loc }],
        result: dynUndefinedExpr(loc),
        type: DYN,
        loc,
      };
    }
  }
  let key =
    litKey !== null
      ? ({ kind: "strLit", value: litKey, type: STRING, loc: locOf(keyNode) } satisfies IrExpr)
      : lowerer.lowerExpr(keyNode);
  // Optional string/number keys need ToPropertyKey, not a boxed copy of
  // the receiver. Keep record reads on their native storage so nested
  // references retain identity across index-signature reads.
  if (
    key.type.kind === "union" &&
    !lowerer.unions
      .get(key.type.unionId)
      ?.arms.some((arm) => arm.kind === "symbol" || arm.kind === "dyn")
  ) {
    key = lowerRecordPropertyKey(lowerer, key, keyNode);
  }
  if (
    (key.type.kind === "symbol" || key.type.kind === "dyn" || key.type.kind === "union") &&
    lowerer.dynConvertible(key.type) &&
    lowerer.dynConvertible(obj.type)
  ) {
    const read: IrExpr = {
      kind: "dynKeyGet",
      value: lowerer.coerceToExpected(obj, DYN),
      key: lowerer.coerceToExpected(key, DYN),
      type: DYN,
      loc,
    };
    return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
  }
  // Runtime NUMBER keys ride the JS-exact formatter (o[n] is o[String(n)]
  // in JS — the number-keyed-signature access path).
  key = lowerRecordPropertyKey(lowerer, key, keyNode);
  // A dynamic key into a string-keyed record (React Compiler strips the
  // annotations that typed it): o[k] is o[String(k)] for every non-symbol
  // key. A symbol key reads a string-keyed record's "Symbol(...)" entry
  // instead of undefined; such keys never occur on these records.
  if (key.type.kind === "jsval")
    key = { kind: "dynFromJsval", value: key, type: DYN, loc: locOf(keyNode) } as IrExpr;
  if (key.type.kind === "dyn")
    key = {
      kind: "libCall",
      fn: "dyn.stringConstructor",
      args: [key],
      type: STRING,
      loc: locOf(keyNode),
    };
  if (key.type.kind !== "string") {
    lowerer.unsupported("SC1090", keyNode, "indexing records with non-string or non-number keys");
  }
  if (shape.fields.length === 0 && shape.indexValue === undefined) {
    const result = dynUndefinedExpr(loc);
    return {
      kind: "seqExpr",
      stmts: [
        { kind: "exprStmt", expr: obj, loc },
        { kind: "exprStmt", expr: key, loc },
      ],
      result,
      type: DYN,
      loc,
    };
  }
  refuseUnnamedTemplateKey(lowerer, expr, keyNode, shape, shapeId);
  // The result type of the access — the index signature's value type
  // armed with undefined, or the declared fields' one common type on
  // signature-free shapes (tsc's keyof check proved membership; a
  // smuggled miss traps). On signature-free shapes the checker may have
  // NARROWED this occurrence (assignment CFA on literal keys) — maybeNarrow
  // bridges to the narrowed arm exactly like a field read.
  let declared: IrType | null = null;
  // An index-signature read is a JavaScript property read: a missing key
  // answers undefined even without noUncheckedIndexedAccess. The read keeps
  // that explicit optional union, as an ordinary array read does.
  let optionalRead = false;
  // A read whose every consumer treats undefined like NaN (see
  // nan-coded-reads.ts) is a plain number that is NaN for a missing key.
  const nanCoded =
    !includeUndefined &&
    shape.indexValue?.kind === "f64" &&
    lowerer.nanCodedReads?.isNumericRead(expr) === true;
  if (shape.indexValue) {
    declared = shape.indexValue;
    if (declared.kind !== "dyn" && !nanCoded) {
      declared = lowerer.withUndefinedArmOf(declared);
      if (!declared) lowerer.badType(expr, lowerer.typeOf(expr));
      optionalRead = true;
    }
  } else if (
    shape.fields.length > 0 &&
    shape.fields.every((f) => typeEquals(f.type, shape.fields[0]!.type))
  ) {
    declared = shape.fields[0]!.type;
  } else if (shape.fields.length > 0) {
    // Fields of different types (`row[key]` with `key: keyof Row`): the
    // checker types the read as the union of the field types the key can
    // name. When every declared field surfaces in that union (an arm, or a
    // union that widens into it), the per-field dispatch wraps each hit
    // into its arm.
    const read = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (read !== null && read.kind === "union" && recordKeyResultOk(lowerer, shape, read))
      declared = read;
    else if (!isCalledAccess(expr)) {
      // A key type that is a FINITE union of literal keys names a subset of
      // the declared fields (`filter[resourceType]` over a settings record
      // whose other members have their own types). The answer joins only
      // the reachable fields' types — the checker's own answer type — and
      // the read dispatches over those keys; a key the type system does not
      // admit is a smuggled miss, which reads undefined as a missing
      // property does (the join must hold the arm to say so).
      // A key spelled by a template (`row[\`min-${axis}\`]`) names only the
      // declared fields its text can spell (templateKeyDomain).
      const literalDomain = literalKeyDomain(lowerer, keyNode);
      const domain =
        literalDomain ??
        (shape.indexValue === undefined ? templateKeyDomain(lowerer, keyNode, shape) : null);
      const reachable =
        domain === null ? [] : shape.fields.filter((field) => domain.includes(field.name));
      // A template may spell every declared field (`flags[\`--${name}\`]`
      // beside members that are all flags): the read then dispatches over
      // all of them. A literal domain that names every field keeps the
      // refusal it had.
      if (
        domain !== null &&
        reachable.length > 0 &&
        (literalDomain === null || reachable.length < shape.fields.length)
      ) {
        // A template's text may spell a name that is no declared field, so
        // its answer holds undefined whatever the reachable fields declare.
        const joined = joinedFieldType(lowerer, reachable);
        const join =
          joined !== null && literalDomain === null ? lowerer.withUndefinedArmOf(joined) : joined;
        if (
          join !== null &&
          join.kind === "union" &&
          lowerer.armTag(join.unionId, UNDEFINED_T) >= 0 &&
          recordKeyResultOk(lowerer, { ...shape, fields: reachable }, join)
        ) {
          return lowerFiniteKeyedRead(
            lowerer,
            obj,
            shapeId,
            shape,
            domain,
            key,
            join,
            loc,
            includeUndefined,
            expr,
          );
        }
      }
    }
  }
  // Fields of different types answer a checked-dynamic value where nothing
  // typed the read: in JavaScript, and where the checker types it 'any'
  // (an object literal of a package's JavaScript indexed by a runtime key,
  // such as a numeric enum's reverse mapping).
  if (
    !declared &&
    (isJsSourceFile(ts.getSourceFileOfNode(expr)) ||
      (lowerer.typeOf(expr).flags & ts.TypeFlags.Any) !== 0) &&
    recordKeyResultOk(lowerer, shape, DYN)
  )
    declared = DYN;
  // A `keyof` read over a record that holds an 'unknown' member: the
  // checker's answer collapses to 'unknown' (the union of every field
  // type absorbs into it), so there is no typed join to dispatch into.
  // Each declared field still reads through its checked-dynamic slot —
  // the very value the checker's 'unknown' can hold — so dispatch per
  // declared key and answer a checked-dynamic read. The key type is the
  // record's own `keyof`, so the answer is present whenever the read is.
  if (
    !declared &&
    (lowerer.typeOf(expr).flags & ts.TypeFlags.Unknown) !== 0 &&
    !shape.indexValue &&
    recordKeyResultOk(lowerer, shape, DYN)
  )
    declared = DYN;
  // A key whose literal type names only declared fields of one type, on a
  // record whose other fields have other types, reads the field it names.
  // A called access (`r[key]()`) reads it too: the call carries the holder
  // as its receiver where the member can hold a function that reads it
  // (member-call-receivers.ts), exactly like the dot spelling.
  const named = !declared && litKey === null ? sameTypedFieldKeys(lowerer, shape, keyNode) : null;
  if (named) {
    const stmts: IrStmt[] = [];
    const settle = (value: IrExpr, name: string, force = false): IrExpr => {
      if (!force && isSafeToRepeat(value)) return value;
      const temp = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: temp.id, init: value, loc });
      return varRef(temp.id, temp.type, loc);
    };
    const receiver = settle(obj, "%keyedReceiver", !isSafeToDiscard(key));
    const target: KeyedFieldTarget = {
      container: "recordKeyed",
      obj: receiver,
      shapeId,
      field: named.keys[0]!,
      keys: named.keys,
      key: settle(key, "%keyedKey"),
      fieldType: named.fieldType,
    };
    const get = keyedFieldRead(lowerer, target, loc, true);
    const read: IrExpr =
      stmts.length === 0 ? get : { kind: "seqExpr", stmts, result: get, type: get.type, loc };
    return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
  }
  // A `keyof` read whose checker answer COLLAPSES to the checked-dynamic
  // representation (the union of the field types carries an
  // 'object'/'unknown'-flavored arm, so the union rule maps it to dyn):
  // there is no typed join to dispatch into, exactly like the 'unknown'
  // answer above, and each declared field still reads through its
  // checked-dynamic slot. Dispatch per declared key and answer dyn.
  if (!declared) {
    const answer = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (answer?.kind === "dyn" && !shape.indexValue && recordKeyResultOk(lowerer, shape, DYN))
      declared = DYN;
  }
  // A key whose checker type is a UNION of literals, each a declared field
  // (`f[key]` with `key: "_fragmentSlots" | "_vertexSlots"`, or `entry[i]`
  // with `i: 0 | 1 | 2`): the read is one of those fields (literalKeyChain),
  // so the other fields never constrain it.
  if (!declared && !shape.indexValue) {
    const unionKeys = literalUnionKeyTexts(lowerer, keyNode);
    const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (
      unionKeys &&
      resultT &&
      key.type.kind === "string" &&
      unionKeys.every((k) => shape.fields.some((f) => f.name === k))
    ) {
      const objLocal = lowerer.declareHiddenLocal("%kobj", obj.type);
      const keyLocal = lowerer.declareHiddenLocal("%kkey", STRING);
      const objRef: IrExpr = { kind: "varRef", localId: objLocal.id, type: obj.type, loc };
      const keyRef: IrExpr = { kind: "varRef", localId: keyLocal.id, type: STRING, loc };
      const chain = literalKeyChain(lowerer, expr, objRef, shapeId, keyRef, unionKeys, resultT);
      return {
        kind: "seqExpr",
        stmts: [
          { kind: "varDecl", localId: objLocal.id, init: obj, loc },
          { kind: "varDecl", localId: keyLocal.id, init: key, loc },
        ],
        result: chain,
        type: resultT,
        loc,
      };
    }
  }
  // Fields of differing types read at the access's own type when each reads as it (a UI renderer's timeline:
  // `start.transform[key]!` over a transform of `number` and `number | undefined` fields, key a union of their names).
  if (!declared && !shape.indexValue) {
    const access = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (access && recordKeyResultOk(lowerer, shape, access)) declared = access;
  }
  if (!declared) {
    lowerer.unsupported(
      "SC1090",
      expr,
      `dynamic keyed reads of '${lowerer.fmt({ kind: "record", shapeId })}' (the declared fields have no one common type)`,
    );
  }
  // A LITERAL key naming no declared field can only hit the overflow:
  // the declared-field surfacing constraint doesn't apply.
  const overflowOnly = litKey !== null && !!shape.indexValue;
  if (!recordKeyResultOk(lowerer, overflowOnly ? { ...shape, fields: [] } : shape, declared)) {
    lowerer.unsupported(
      "SC1090",
      expr,
      `dynamic keyed reads of '${lowerer.fmt({ kind: "record", shapeId })}' as '${lowerer.fmt(declared)}' (every declared field must be readable at that type)`,
    );
  }
  const read: IrExpr = {
    kind: "recordKeyGet",
    obj,
    shapeId,
    key,
    ...(overflowOnly ? { overflowOnly: true as const } : {}),
    ...(nanCoded ? { missNaN: true as const } : {}),
    type: declared,
    loc,
  };
  if (nanCoded) return read;
  const answered = withInheritedMethods(lowerer, read, litKey, isCalledAccess(expr));
  return includeUndefined || optionalRead ? answered : lowerer.maybeNarrow(answered, expr);
}

/** The access is the callee of a call (`o[k](…)`, `o[k]?.(…)`, `o[k]!(…)`),
 * which passes the object as `this`. */
function isCalledAccess(node: ts.Expression): boolean {
  let child: ts.Expression = node;
  while (ts.isParenthesizedExpression(child.parent) || ts.isNonNullExpression(child.parent))
    child = child.parent;
  return ts.isCallExpression(child.parent) && child.parent.expression === child;
}

/** A numeric read from a tuple-typed binding at a rest position (or from a
 * rest parameter) can be absent even when the checker types the element:
 * the checked-dynamic read must keep undefined instead of validating it
 * into the declared element type. The checker's semantic tuple carries no
 * element flags, so the annotation's rest marker decides. */
function dynTupleRestReadMayBeAbsent(lowerer: Lowerer, expr: ts.ElementAccessExpression): boolean {
  const key = expr.argumentExpression;
  if (!ts.isNumericLiteral(key)) return false;
  let receiver = expr.expression;
  while (ts.isParenthesizedExpression(receiver)) receiver = receiver.expression;
  if (!ts.isIdentifier(receiver)) return false;
  const decl = lowerer.checker.getSymbolAtLocation(receiver)?.valueDeclaration;
  if (decl === undefined || (!ts.isVariableDeclaration(decl) && !ts.isParameter(decl)))
    return false;
  if (ts.isParameter(decl) && decl.dotDotDotToken !== undefined) return true;
  const rest = declaredTupleRestStart(lowerer, receiver);
  return rest !== null && Number(key.text) >= rest;
}

/** ToPropertyKey for represented record keys. Missing array-derived string
 * values remain real undefined values, whose JavaScript property spelling
 * is the string "undefined". */
export function lowerRecordPropertyKey(lowerer: Lowerer, key: IrExpr, node: ts.Expression): IrExpr {
  if (key.type.kind === "union" && lowerer.dynConvertible(key.type)) {
    // A key whose arms all have a static ToString (a runtime-optional
    // string gains an undefined arm, an array element read gains one too)
    // converts through the per-union formatter instead of the dynamic
    // tier. Object/array arms still need the runtime's ToPropertyKey.
    const arms = lowerer.unions.get(key.type.unionId)?.arms ?? [];
    const staticArms = arms.every(
      (arm) =>
        arm.kind === "string" ||
        arm.kind === "f64" ||
        arm.kind === "bool" ||
        arm.kind === "bigint" ||
        isUnitType(arm),
    );
    if (!staticArms)
      return {
        kind: "libCall",
        fn: "dyn.toStringCoerce",
        args: [lowerer.coerceInto(node, key, DYN)],
        type: STRING,
        loc: key.loc,
      };
    return lowerer.ensureString(key, node);
  }
  if (
    key.type.kind === "f64" ||
    key.type.kind === "bool" ||
    key.type.kind === "dyn" ||
    lowerer.runtimeOptionalWidening(key.type, STRING) !== null
  ) {
    return lowerer.ensureString(key, node);
  }
  return key;
}


  /** `(u as Arm).member` where the assertion narrows a union to some of its arms: the member read from the value u
   * holds, as dyn (a typed record answers its field, another arm's missing member undefined), as JavaScript does.
   * Null when the shape does not apply or u cannot cross into dyn. */
  export function assertedUnionMemberRead(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
    let member = node;
    while (ts.isParenthesizedExpression(member)) member = member.expression;
    if (!ts.isPropertyAccessExpression(member) || member.questionDotToken) return null;
    let assertion = member.expression;
    while (ts.isParenthesizedExpression(assertion)) assertion = assertion.expression;
    if (!ts.isAsExpression(assertion) && !ts.isTypeAssertion(assertion)) return null;
    let inner = assertion.expression;
    while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
    const from = lowerer.mapTypeOf(lowerer.typeOf(inner));
    const to = lowerer.mapTypeOf(lowerer.typeOf(assertion));
    if (from?.kind !== "union" || !to || typeEquals(from, to)) return null;
    const loc = locOf(member);
    // A binding is read as it is stored (the union): an ordinary read of it here is already narrowed to the asserted
    // arm, and that narrowing is what throws when it holds another.
    const local = ts.isIdentifier(inner) ? lowerer.resolveLocal(inner) : null;
    const value: IrExpr = local && local.type.kind === "union" ? varRef(local.id, local.type, loc) : lowerer.lowerExpr(inner);
    if (value.type.kind !== "union" || !lowerer.dynConvertible(value.type)) return null;
    return { kind: "dynKeyGet", key: { kind: "strLit", value: member.name.text, type: STRING, loc }, value: lowerer.coerceInto(inner, value, DYN), type: DYN, loc };
  }

  function isNamespaceReference(lowerer: Lowerer, expr: ts.Expression): boolean {
    const name = ts.isIdentifier(expr) ? expr : ts.isPropertyAccessExpression(expr) && isNamespaceReference(lowerer, expr.expression) ? expr.name : null;
    const symbol = name && (name === expr ? lowerer.resolveValueSymbol(expr as ts.Identifier) : lowerer.checker.getSymbolAtLocation(name));
    return !!symbol && (symbol.flags & ts.SymbolFlags.ValueModule) !== 0 && (symbol.flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Function | ts.SymbolFlags.Enum | ts.SymbolFlags.Variable)) === 0;
  }

  /** Whether an expression is in a function that answers `x is T`: `(<Editor>thing).getType() === "diff"` asks any editor. */
  export function inTypeGuard(expr: ts.Node): boolean {
    let at: ts.Node | undefined = expr.parent;
    while (at && !ts.isFunctionLike(at)) at = at.parent;
    const result = at && (at as ts.SignatureDeclaration).type;
    return result !== undefined && ts.isTypePredicateNode(result);
  }

  /** Whether an expression is an operand of an operator that makes numbers of its operands (`+` aside, which also joins text). */
  function isNumberOperand(expr: ts.Expression): boolean {
    let node: ts.Node = expr;
    while (node.parent && ts.isParenthesizedExpression(node.parent)) node = node.parent;
    return node.parent !== undefined && ts.isBinaryExpression(node.parent) && NUMBER_OPERATORS.has(node.parent.operatorToken.kind) && (node.parent.right === node || !ts.isAssignmentOperator(node.parent.operatorToken.kind));
  }

  /** The number of a `number | undefined`, or NaN. */
  function missingAsNaN(lowerer: Lowerer, value: IrExpr, loc: SrcLoc): IrExpr {
    const { unionId } = value.type as IrType & { kind: "union" }, tag = lowerer.armTag(unionId, F64), held = lowerer.declareHiddenLocal("%number", value.type), read = varRef(held.id, value.type, loc);
    if (tag < 0 || lowerer.armTag(unionId, NULL_T) >= 0) return value;
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: value, loc }], type: F64, loc, result: {
      kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: read, type: BOOL, loc }, then: { kind: "unionNarrow", unionId, tag, value: read, type: F64, loc }, else_: numLit(NaN, loc), type: F64, loc } };
  }

  /** Whether an expression's value is only read for a member. */
  export function isReceiver(expr: ts.Expression): boolean {
    let node: ts.Node = expr;
    while (node.parent && ts.isParenthesizedExpression(node.parent)) node = node.parent;
    return node.parent !== undefined && ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node;
  }

  /** An untyped variable (untyped-slots.ts), or a member read through one, before the check against the declared type: the
   * object may lack it. */
  export function rawUntypedRead(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
    if (!tsUntyped()) return null;
    let root: ts.Expression = expr, field = false;
    while (!field && (ts.isPropertyAccessExpression(root) || ts.isNonNullExpression(root) || ts.isParenthesizedExpression(root))) {
      const symbol = ts.isPropertyAccessExpression(root) ? lowerer.checker.getSymbolAtLocation(root.name) : undefined, declaration = symbol && lowerer.checker.valueDeclarationOf(symbol);
      field = declaration !== undefined && ts.isPropertyDeclaration(declaration) && isUntypedVariable(lowerer, declaration.name);
      root = root.expression;
    }
    if (!field) {
      if (!ts.isIdentifier(root)) return null;
      const symbol = lowerer.resolveValueSymbol(root), declaration = symbol && (lowerer.checker.valueDeclarationOf(symbol) ?? lowerer.checker.declarationsOf(symbol)[0]);
      if (!declaration || !isUntypedDeclaration(lowerer, declaration)) return null;
    }
    const read = lowerer.lowerExpr(expr);
    return read.kind === "dynCheck" && read.value.type.kind === "dyn" ? read.value : read;
  }

/** The compile-time string spelling of a record key literal: a string
 * literal's text, or a NON-NEGATIVE numeric literal's canonical JS
 * spelling (`1` → "1", `1e21` → "1e+21" — String(Number(text)), which is
 * exactly the key JS derives; negative/computed keys stay runtime
 * expressions and canonicalize through ensureString instead). Null for
 * everything else. */
export function recordKeyLiteralText(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return String(Number(node.text));
  return null;
}

  /** `record[key]` where the key is one of `keys`, each a declared field: a comparison chain, each field read at the
   * access's own type. tsc proved membership; a smuggled other key throws the catchable TypeError (the signature-free
   * miss). */
  function literalKeyChain(lowerer: Lowerer, expr: ts.ElementAccessExpression, record: IrExpr, shapeId: string, key: IrExpr, keys: readonly string[], resultT: IrType): IrExpr {
    const loc = locOf(expr), shape = lowerer.shapes.get(shapeId)!;
    let chain: IrExpr = nodeThrowExpr(1, "", `a key outside its declared literal type ('${keys.join("' | '")}') read a record`, resultT, loc);
    for (const k of [...keys].reverse()) {
      const get: IrExpr = { kind: "recordGet", obj: record, shapeId, field: k, type: shape.fields.find((f) => f.name === k)!.type, loc };
      chain = {
        kind: "ternary",
        cond: { kind: "strEq", negated: false, left: key, right: { kind: "strLit", value: k, type: STRING, loc }, type: BOOL, loc },
        then: lowerer.coerceInto(expr, get, resultT),
        else_: chain,
        type: resultT,
        loc,
      };
    }
    return chain;
  }

  /** The property names a key's checker type is a union of (2..32 string
   * literals, or whole numbers from 0), or null. */
  function literalUnionKeyTexts(lowerer: Lowerer, node: ts.Expression): string[] | null {
    const t = lowerer.typeOf(node);
    if (!t.isUnionType()) return null;
    const parts = ts.constituentTypes(t);
    const texts: string[] = [];
    for (const part of parts) {
      if (part.isNumberLiteralType() && Number.isInteger(part.value) && part.value >= 0) texts.push(String(part.value));
      else if (part.isStringLiteralType()) texts.push(part.value);
      else return null;
    }
    return texts.length >= 2 && texts.length <= 32 ? texts : null;
  }

  /** The compile-time key an IDENTIFIER's TYPE proves: a key variable whose
   * (narrowed) type is one string/number literal — `const k: "a" = …; o[k]`,
   * and the generic-body form where k's type is a keyof-constrained
   * parameter bound to a literal (`pick(o, "a")`'s instance reads `o[k]`
   * with K = "a", resolved through typeParamTsBindings). Identifier reads
   * are pure, so the static field read may skip evaluating the key exactly
   * like a syntactic literal. Null anywhere the type keeps more than one
   * key. */
  function recordKeyTypeLiteralText(lowerer: Lowerer, node: ts.Expression): string | null {
    if (!ts.isIdentifier(node)) return null;
    let t: ts.Type = lowerer.typeOf(node);
    if (t.flags & ts.TypeFlags.TypeParameter) {
      const bound = lowerer.typeParamTsResolver(t);
      if (!bound) return null;
      t = bound;
    }
    if (t.isStringLiteralType()) return t.value;
    if (t.isNumberLiteralType()) {
      const n = t.value;
      return Number.isFinite(n) && n >= 0 ? String(n) : null;
    }
    return null;
  }

/** The FINITE key domain a key type proves: the canonical property spelling
 * of each string/number literal arm of a union-typed key, or of a key type
 * that IS one literal. Null when the type keeps any arm that is not a
 * literal (a widened string, a template, a symbol) — such a key can name
 * any field, so no finite dispatch exists. */
function literalKeyDomain(lowerer: Lowerer, node: ts.Expression): string[] | null {
  let t: ts.Type = lowerer.typeOf(node);
  if (t.flags & ts.TypeFlags.TypeParameter) {
    const bound = lowerer.typeParamTsResolver(t);
    if (!bound) return null;
    t = bound;
  }
  const arms = (t.flags & ts.TypeFlags.Union) !== 0 ? constituentTypes(t) : [t];
  const domain: string[] = [];
  for (const arm of arms) {
    if (arm.isStringLiteralType()) {
      domain.push(arm.value);
      continue;
    }
    if (arm.isNumberLiteralType()) {
      const n = arm.value;
      if (!Number.isFinite(n) || n < 0) return null;
      domain.push(String(n));
      continue;
    }
    return null;
  }
  return domain.length > 0 ? domain : null;
}

/** The template a key expression spells, looked for through parentheses,
 * assertions (`as const`) and a `const` binding initialized with one
 * (`const key = \`min-${axis}\` as const; row[key]`). Null for any other
 * key. */
function keyTemplateOf(
  lowerer: Lowerer,
  node: ts.Expression,
  depth = 0,
): ts.TemplateExpression | null {
  const key = withoutParenthesesAssertionsSatisfies(node);
  if (ts.isTemplateExpression(key)) return key;
  if (!ts.isIdentifier(key) || depth > 4) return null;
  const decl = lowerer.checker.getSymbolAtLocation(key)?.valueDeclaration;
  if (
    decl === undefined ||
    !ts.isVariableDeclaration(decl) ||
    decl.initializer === undefined ||
    !ts.isVariableDeclarationList(decl.parent) ||
    (decl.parent.flags & ts.NodeFlags.Const) === 0
  )
    return null;
  return keyTemplateOf(lowerer, decl.initializer, depth + 1);
}

/** The declared fields a TEMPLATE-spelled key can name: the fields whose
 * names the template's text spells, with each interpolation standing for
 * any string unless its type is one literal. A template's value always has
 * that form, whatever its interpolations hold, so no other declared field
 * can be the one read; a spelled name that is no declared field reads
 * undefined, as a missing property does. Null when the key is no template
 * or its text fits no declared field. */
function templateKeyDomain(
  lowerer: Lowerer,
  node: ts.Expression,
  shape: IrRecordShape,
): string[] | null {
  const template = keyTemplateOf(lowerer, node);
  if (template === null) return null;
  const quote = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let pattern = `^${quote(template.head.text)}`;
  for (const span of template.templateSpans.nodes) {
    // An interpolation whose own type is one literal spells it; any other
    // (a string, a type parameter whatever this instance binds it to) is
    // any text.
    const t = lowerer.typeOf(span.expression);
    const literal = t.isStringLiteralType()
      ? t.value
      : t.isNumberLiteralType()
        ? String(t.value)
        : null;
    pattern += (literal === null ? "[\\s\\S]*" : quote(literal)) + quote(span.literal.text);
  }
  const spelled = new RegExp(`${pattern}$`);
  const names = shape.fields.filter((field) => spelled.test(field.name)).map((f) => f.name);
  return names.length > 0 ? names : null;
}

/** Inside a generic instance, a key spelled by a template of a type
 * parameter on a record none of whose declared members the template can
 * spell. The members such a key reads are the ones a mapped type names
 * through the parameter, and the record lists them only in an instance for
 * a call that passes a literal; an instance for any string has no member
 * for them, so a read there would answer undefined for a property the
 * object holds. Refused by name. */
function refuseUnnamedTemplateKey(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
  keyNode: ts.Expression,
  shape: IrRecordShape,
  shapeId: string,
): void {
  const bindings = lowerer.typeParamBindings;
  if (bindings === null || shape.indexValue !== undefined) return;
  const template = keyTemplateOf(lowerer, keyNode);
  if (template === null) return;
  // Only an instance that binds the parameter to `string`: the instance a
  // function used as a value gets (its parameters unknown) keeps the
  // lowering it has.
  const ofParameter = template.templateSpans.nodes.some((span) => {
    const type = lowerer.typeOf(span.expression);
    if ((type.flags & ts.TypeFlags.TypeParameter) === 0) return false;
    const symbol = type.getSymbol();
    return symbol !== undefined && bindings.get(symbol)?.kind === "string";
  });
  if (!ofParameter || templateKeyDomain(lowerer, keyNode, shape) !== null) return;
  lowerer.unsupported(
    "SC1090",
    expr,
    `a read keyed by a template of a type parameter where no declared member of '${lowerer.fmt({ kind: "record", shapeId })}' has such a name (the members the parameter names are listed only for a call that passes a literal)`,
  );
}

/* The interned join of the given fields' types, deduped and sorted (the
 * canonical union form). Null when an arm has no value representation (a
 * bare 'void', a generator, a caught value) — the caller keeps its fence. */
function joinedFieldType(lowerer: Lowerer, fields: readonly { type: IrType }[]): IrType | null {
  const arms: IrType[] = [];
  const seen = new Set<string>();
  const push = (t: IrType): boolean => {
    if (t.kind === "union") {
      const def = lowerer.unions.get(t.unionId);
      if (!def) return false;
      return def.arms.every(push);
    }
    if (t.kind === "void" || t.kind === "generator" || t.kind === "caught") return false;
    const key = typeKey(t);
    if (!seen.has(key)) {
      seen.add(key);
      arms.push(t);
    }
    return true;
  };
  for (const field of fields) if (!push(field.type)) return null;
  if (arms.length === 0) return null;
  sortArms(arms);
  return arms.length === 1 ? arms[0]! : { kind: "union", unionId: lowerer.unions.intern(arms) };
}

/** `r[k]` where the key type is a FINITE union of literal keys naming a
 * subset of `r`'s declared fields (`filter[resourceType]` over a settings
 * record whose remaining members have their own types). The declared
 * fields answer through a chain of key comparisons, each hit wrapped into
 * the joined answer type; a key outside the domain reads undefined, as a
 * missing property does. This is the per-key form of the keyed read the
 * backend emits as a string switch — nothing is emitted for a field the
 * key type cannot name, so the join stays exactly the checker's answer. */
function lowerFiniteKeyedRead(
  lowerer: Lowerer,
  obj: IrExpr,
  shapeId: string,
  shape: IrRecordShape,
  domain: readonly string[],
  key: IrExpr,
  answer: IrType & { kind: "union" },
  loc: SrcLoc,
  includeUndefined: boolean,
  expr: ts.ElementAccessExpression,
): IrExpr {
  const stmts: IrStmt[] = [];
  const settle = (value: IrExpr, name: string, force = false): IrExpr => {
    if (!force && isSafeToRepeat(value)) return value;
    const temp = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: temp.id, init: value, loc });
    return varRef(temp.id, temp.type, loc);
  };
  // JavaScript evaluates the receiver before the key, and an effectful key
  // (`record[key()]`) may reassign the binding the receiver names, so a
  // non-discardable key forces the receiver into a hidden local first.
  const receiver = settle(obj, "%keyedReceiver", !isSafeToDiscard(key));
  const stableKey = settle(key, "%keyedKey");
  let result: IrExpr = {
    kind: "unionWrap",
    unionId: answer.unionId,
    tag: lowerer.armTag(answer.unionId, UNDEFINED_T),
    value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc },
    type: answer,
    loc,
  };
  for (let i = domain.length - 1; i >= 0; i--) {
    const name = domain[i]!;
    const field = shape.fields.find((f) => f.name === name);
    if (!field) continue;
    const get: IrExpr = {
      kind: "recordGet",
      obj: receiver,
      shapeId,
      field: name,
      type: field.type,
      loc,
    };
    result = {
      kind: "ternary",
      cond: {
        kind: "strEq",
        negated: false,
        left: stableKey,
        right: strLit(name, loc),
        type: BOOL,
        loc,
      },
      then: lowerer.coerceToExpected(get, answer),
      else_: result,
      type: answer,
      loc,
    };
  }
  const read: IrExpr =
    stmts.length === 0 ? result : { kind: "seqExpr", stmts, result, type: answer, loc };
  return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
}

/** The literal index of a tuple access, or null when the expression isn't
 * a non-negative integer literal (parentheses tolerated — tsc's own
 * literal-index typing accepts them). */
export function tupleLiteralIndex(node: ts.Expression): number | null {
  let e: ts.Expression = node;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (!ts.isNumericLiteral(e)) return null;
  const n = Number(e.text);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** A receiver the checker reads untyped whose value lowered as a page value, as its untyped value; null for any other.
 * With experimentalPageBuffersStayPage a typed array in JavaScript reads untyped, while one a page call answers
 * (`await blob.bytes()`) lowers as the page's own value: its element reads and writes are the untyped keyed ones. */
export function pageValueReceiver(lowerer: Lowerer, node: ts.Expression, value: IrExpr): IrExpr | null {
  if (value.type.kind !== "jsval" || lowerer.mapTypeOf(lowerer.typeOf(node))?.kind !== "dyn") return null;
  return lowerer.coerceToExpected(value, DYN);
}

/** `t[0] += rhs` on a tuple's number or string element at a written-out index, in JavaScript's order: the tuple, the old
 * element, rhs, then the store. Null for any other receiver or index. */
function lowerTupleCompound(lowerer: Lowerer, expr: ts.BinaryExpression, op: CompoundOp, target: ts.ElementAccessExpression, receiver: IrExpr): IrExpr | null {
  const shapeId = receiver.type.kind === "record" ? receiver.type.shapeId : null;
  const shape = shapeId === null ? undefined : lowerer.shapes.get(shapeId);
  const index = tupleLiteralIndex(target.argumentExpression);
  const type = shape?.tuple && index !== null ? shape.fields.find((f) => f.name === String(index))?.type : undefined;
  if (shapeId === null || (type?.kind !== "f64" && !(type?.kind === "string" && op === "+"))) return null;
  const loc = locOf(expr), field = String(index);
  const tuple = lowerer.declareHiddenLocal("%compoundTuple", receiver.type);
  const old = lowerer.declareHiddenLocal("%compoundOld", type);
  const result = lowerer.declareHiddenLocal("%compoundResult", type);
  const tupleRef = (): IrExpr => varRef(tuple.id, receiver.type, loc);
  const rhs = lowerer.lowerExpr(expr.right), left = varRef(old.id, type, loc);
  let computed: IrExpr;
  if (type.kind === "string") computed = { kind: "strConcat", left, right: lowerer.ensureString(rhs, expr.right), type: STRING, loc };
  else {
    const right = lowerOptionalNumber(lowerer, rhs, loc);
    if (right.type.kind !== "f64") return lowerer.unsupported("SC1043", expr);
    computed = { kind: "bin", op, left, right, type: F64, loc };
  }
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: tuple.id, init: receiver, loc },
      { kind: "varDecl", localId: old.id, init: { kind: "recordGet", obj: tupleRef(), shapeId, field, type, loc: locOf(target) }, loc },
      { kind: "varDecl", localId: result.id, init: computed, loc },
      { kind: "recordSet", obj: tupleRef(), shapeId, field, value: varRef(result.id, type, loc), loc },
    ],
    result: varRef(result.id, type, loc), type, loc,
  };
}

/** `old op rhs` of a compound assignment whose operands include an untyped value, as JavaScript computes it, stored into
 * `slot`: a slot of one type takes only that type, checked (text added into a number field throws, never a silent NaN).
 * Null when neither side is untyped, or where `any` has no compiled form. */
export function untypedCompound(lowerer: Lowerer, op: CompoundOp, old: IrExpr, rhs: IrExpr, slot: IrType, target: ts.Expression, rhsNode: ts.Expression, loc: SrcLoc): IrExpr | null {
  const page = old.type.kind === "jsval" || rhs.type.kind === "jsval";
  const JS_COMPOUND: Record<string, IrJsOp> = { "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod", "**": "pow" };
  const jop = page ? JS_COMPOUND[op] : undefined;
  if (jop !== undefined) {
    return lowerer.coerceInto(target, { kind: "jsOp", op: jop, args: [lowerer.jsvalIn(old, target), lowerer.jsvalIn(rhs, rhsNode)], type: JSVAL, loc }, slot);
  }
  if (page ? !nativeDyn() : old.type.kind !== "dyn" && rhs.type.kind !== "dyn" || !(isJsSourceFile(target.getSourceFile()) || nativeAnyEnabled() || browserTarget())) return null;
  const left = lowerer.coerceToExpected(old, DYN), right = lowerer.coerceToExpected(rhs, DYN);
  const numeric = ["-", "*", "/", "%", "**"].includes(op);
  const value: IrExpr = { kind: "libCall", fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
    args: op === "+" ? [left, right] : [left, right, strLit(op, loc)], type: DYN, loc };
  return lowerer.coerceInto(target, value, slot);
}

/** The entry `counts[word]` names in a record with an index signature, for an update in place: the receiver and the key
 * are saved once (`save`), and a key the record lacks reads undefined, as in JavaScript. Null for any other receiver. */
export function indexedRecordEntry(lowerer: Lowerer, target: ts.ElementAccessExpression, lowered: IrExpr, save: (value: IrExpr, name: string) => IrExpr, loc: SrcLoc): { read: IrExpr; slot: IrType; write: (value: IrExpr) => IrStmt } | null {
  const record = lowered.type.kind === "union" ? lowerer.maybeNarrow(lowered, target.expression) : lowered;
  if (record.type.kind !== "record") return null;
  const { shapeId } = record.type, shape = lowerer.shapes.get(shapeId), keyNode = target.argumentExpression;
  if (!shape?.indexValue || shape.tuple) return null;
  const literal = recordKeyLiteralText(keyNode) ?? recordKeyTypeLiteralText(lowerer, keyNode);
  const field = literal === null ? undefined : shape.fields.find((f) => f.name === literal);
  const slot = field?.type ?? shape.indexValue;
  // (A runtime key may name a declared field: the keyed write's rule.)
  if (literal === null && !shape.fields.every((f) => (slot.kind === "dyn" ? lowerer.dynConvertible(f.type) : typeEquals(f.type, slot)))) return null;
  const obj = save(record, "%compoundReceiver");
  if (field) {
    return { read: { kind: "recordGet", obj, shapeId, field: field.name, type: slot, loc }, slot, write: (value) => ({ kind: "recordSet", obj, shapeId, field: field.name, value, loc }) };
  }
  const key = literal !== null ? strLit(literal, loc) : save(lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(keyNode), keyNode), "%compoundKey");
  if (key.type.kind !== "string") lowerer.unsupported("SC1090", keyNode, "indexing records with non-string or non-number keys");
  lowerer.exprSubstitutions.set(target.expression, () => obj);
  lowerer.exprSubstitutions.set(keyNode, () => key);
  let read: IrExpr;
  try {
    read = lowerRecordKeyRead(lowerer, target, shapeId, shape, true);
  } finally {
    lowerer.exprSubstitutions.delete(target.expression);
    lowerer.exprSubstitutions.delete(keyNode);
  }
  return { read, slot, write: (value) => ({ kind: "recordKeySet", obj, shapeId, key, value: lowerer.intoIndexValueSlot(value, shape.indexValue!, target), ...(literal === null ? {} : { overflowOnly: true as const }), loc }) };
}

/** `t[i]` on a tuple with a RUNTIME index. A tuple is a fixed-shape
 * positional record, so the read is a chain of position comparisons: the
 * element in [0, arity) and undefined for every other index — a fraction,
 * a negative, NaN, Infinity, or one past the end, exactly Node's read of
 * the underlying array. This mirrors the array index read
 * (lowerSafeIndexRead): the result is the join of the element types armed
 * with undefined, so a consumer observes the miss like any other optional
 * element read. The chain stays inline because the arity is a compile-time
 * constant — at most a handful of comparisons per read. */
function lowerTupleIndexRead(
  lowerer: Lowerer,
  expr: ts.ElementAccessExpression,
  obj: IrExpr,
  shapeId: string,
  shape: IrRecordShape,
  loc: SrcLoc,
): IrExpr {
  const index = lowerOptionalNumber(
    lowerer,
    lowerer.lowerExpr(expr.argumentExpression),
    locOf(expr.argumentExpression),
    expr.argumentExpression,
  );
  // An untyped key, or a JavaScript file's non-number key (`t[name]` over
  // the names Object.getOwnPropertyNames answered): the property read is
  // dynamic, as it is for an array receiver. The tuple answers through its
  // checked-dynamic array view: an index, "length", or undefined.
  if (
    index.type.kind === "dyn" ||
    (isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
      index.type.kind !== "f64" &&
      lowerer.dynConvertible(index.type))
  ) {
    const view = lowerer.coerceToExpected(obj, DYN);
    if (view.type.kind === "dyn")
      return {
        kind: "dynKeyGet",
        value: view,
        key: lowerer.coerceToExpected(index, DYN),
        type: DYN,
        loc,
      };
  }
  if (index.type.kind !== "f64") {
    lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
  }
  // The answer type: the join of the element types plus undefined.
  const arms: IrType[] = [];
  const seen = new Set<string>();
  const push = (t: IrType): void => {
    if (t.kind === "union") {
      const def = lowerer.unions.get(t.unionId);
      if (!def) {
        arms.push(t);
        return;
      }
      for (const arm of def.arms) push(arm);
      return;
    }
    const key = typeKey(t);
    if (!seen.has(key)) {
      seen.add(key);
      arms.push(t);
    }
  };
  for (const field of shape.fields) push(field.type);
  push(UNDEFINED_T);
  if (arms.some((a) => a.kind === "void" || a.kind === "generator" || a.kind === "caught")) {
    lowerer.unsupported(
      "SC1090",
      expr,
      `dynamic tuple indexing of '${lowerer.fmt({ kind: "record", shapeId })}' (an element type has no value representation)`,
    );
  }
  sortArms(arms);
  if (arms.length > 1 && !unionContainerArmsOk(arms)) {
    lowerer.unsupported(
      "SC1090",
      expr,
      `dynamic tuple indexing of '${lowerer.fmt({ kind: "record", shapeId })}' (the element types have no one native representation)`,
    );
  }
  const resultT: IrType =
    arms.length === 1 ? arms[0]! : { kind: "union", unionId: lowerer.unions.intern(arms) };
  // Both operands are read once per position: hold the ones that cannot be
  // repeated, receiver first (JavaScript evaluates it before the index).
  const stmts: IrStmt[] = [];
  const settle = (value: IrExpr, name: string, force = false): IrExpr => {
    if (!force && isSafeToRepeat(value)) return value;
    const temp = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: temp.id, init: value, loc });
    return varRef(temp.id, temp.type, loc);
  };
  // A repeated read of the receiver is only equivalent when the index cannot
  // change what it names: an effectful index (`arr[key()]`) may reassign the
  // binding, so the receiver is held in a hidden local first, as JavaScript
  // evaluates it before the key.
  const stableObj = settle(obj, "%tupleReceiver", !isSafeToDiscard(index));
  const stableIndex = settle(index, "%tupleIndex");
  const readAt = (position: number): IrExpr => {
    const field = shape.fields[position]!;
    const get: IrExpr = {
      kind: "recordGet",
      obj: stableObj,
      shapeId,
      field: field.name,
      type: field.type,
      loc,
    };
    return lowerer.coerceToExpected(get, resultT);
  };
  let answer: IrExpr = lowerer.wrappedUndefined(resultT, loc) ?? {
    kind: "unitLit",
    unit: "undefined",
    type: UNDEFINED_T,
    loc,
  };
  for (let position = shape.fields.length - 1; position >= 0; position--) {
    const cond: IrExpr = {
      kind: "bin",
      op: "===",
      left: stableIndex,
      right: numLit(position, loc),
      type: BOOL,
      loc,
    };
    answer = { kind: "ternary", cond, then: readAt(position), else_: answer, type: resultT, loc };
  }
  if (stmts.length === 0) return answer;
  return { kind: "seqExpr", stmts, result: answer, type: resultT, loc };
}

export function lowerElementCompoundParts(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  op: CompoundOp,
  statement: boolean,
  /** The element target when the caller unwrapped `expr.left` itself (`a[i]! += v`). */
  targetOverride?: ts.ElementAccessExpression,
): { expr: IrExpr | null; stmts: IrStmt[] | null } {
  const target = targetOverride ?? (expr.left as ts.ElementAccessExpression);
  fenceNodeModuleMutation(lowerer, target, "assignment");
  fenceAssertedOnlyKeyedWrite(lowerer, target);
  fenceCopiedKeyedWrite(lowerer, target);
  const loc = locOf(expr);
  // A record through a computed key (`totals[side] += n` with a literal
  // union key, `counts[name] += 1` on an index-signature record): the
  // member compound's receiver, key, old value, rhs, write sequence.
  if (isKeyedFieldAccess(lowerer, target))
    return { expr: lowerFieldCompoundValue(lowerer, target, op, expr.right, loc), stmts: null };
  const lowered = lowerer.lowerExpr(target.expression);
  // A page value's receiver reads as the page object it holds (the fork's pageValueReceiver).
  const checked = pageValueReceiver(lowerer, target.expression, lowered) ?? lowered;
  // `n["x"] op= v` on an accessor property: the bracket spelling of the
  // dot compound — the accessor's getter, then RHS, then setter.
  {
    const accessorTarget = elementAccessorFieldTarget(lowerer, target, checked);
    if (accessorTarget)
      return {
        expr: lowerFieldCompoundValue(lowerer, target, op, expr.right, loc, accessorTarget, () =>
          lowerer.lowerExpr(target.argumentExpression),
        ),
        stmts: null,
      };
  }
  // A typed callable's element is its own-property table entry: the same
  // read-modify-write the checked-dynamic receiver takes, through the
  // identity-preserving box (`fn[k] += 1`, `fn[k] -= 1`).
  const callableElement =
    checked !== null &&
    checked !== undefined &&
    checked.type.kind === "func" &&
    isCallableTableValue(lowerer, target.expression, checked);
  const dynReceiver = callableElement ? callableBox(lowerer, checked) : checked;
  if (
    dynReceiver &&
    (callableElement ||
      (checked?.type.kind === "dyn" &&
        (isJsSourceFile(ts.getSourceFileOfNode(expr)) || nativeAnyEnabled())))
  ) {
    const stmts: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
      return varRef(local.id, value.type, loc);
    };
    const receiver = save(dynReceiver, "%compoundReceiver");
    // The member key as the fork reads it (lowerDynMemberKey): a name key is
    // written with dyn.keySet, a computed one evaluates once.
    const member = lowerDynMemberKey(lowerer, target);
    const saved = member.kind === "name" ? null : save(member.key, "%compoundKey");
    const keyOf = (): IrExpr =>
      saved === null
        ? { ...member.key }
        : member.kind === "number"
          ? { kind: "dynFrom", value: saved, type: DYN, loc }
          : saved;
    const key = keyOf();
    const old = save({ kind: "dynKeyGet", value: receiver, key, type: DYN, loc }, "%compoundOld");
    const rhs = lowerer.lowerExprExpecting(expr.right, DYN);
    const numeric = ["-", "*", "/", "%", "**"].includes(op);
    const value = save(
      {
        kind: "libCall",
        fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
        args: op === "+" ? [old, rhs] : [old, rhs, strLit(op, loc)],
        type: DYN,
        loc,
      },
      "%compoundResult",
    );
    stmts.push({
      kind: "exprStmt",
      expr: {
        kind: "libCall",
        fn: saved === null ? "dyn.keySet" : "dyn.keySetComputed",
        args: [receiver, keyOf(), value],
        type: VOID,
        loc,
      },
      loc,
    });
    return { expr: { kind: "seqExpr", stmts, result: value, type: DYN, loc }, stmts: null };
  }
  const indexedArms = indexedUnionArms(lowerer, checked.type);
  if (indexedArms && !isJsSourceFile(ts.getSourceFileOfNode(expr)))
    return lowerIndexedUnionCompound(lowerer, expr, op, checked, indexedArms);
  // Number fields of a closed record named by a key of literal type
  // (`player.resources[kind] += carry`).
  {
    const keyed = literalKeyRecord(lowerer, checked, target.argumentExpression);
    const keyedNames = keyed && literalKeyNames(lowerer, target.argumentExpression, keyed.shapeId);
    if (
      keyed &&
      keyedNames?.every(
        (name) =>
          lowerer.shapes.get(keyed.shapeId)!.fields.find((f) => f.name === name)!.type.kind ===
          "f64",
      )
    ) {
      const stmts: IrStmt[] = [];
      const save = (value: IrExpr, name: string): IrExpr => {
        const local = lowerer.declareHiddenLocal(name, value.type);
        stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
        return varRef(local.id, value.type, loc);
      };
      const receiver = save(
        lowerer.coerceInto(target.expression, checked, keyed),
        "%compoundReceiver",
      );
      const key = save(
        lowerer.lowerExprExpecting(target.argumentExpression, STRING),
        "%compoundKey",
      );
      const old = save(
        literalKeyRead(lowerer, target, receiver, key, keyed.shapeId, keyedNames, F64, loc),
        "%compoundOld",
      );
      const rhs = lowerOptionalNumber(lowerer, lowerer.lowerExpr(expr.right), loc);
      const value: IrExpr | null =
        rhs.type.kind === "f64"
          ? { kind: "bin", op, left: old, right: rhs, type: F64, loc }
          : untypedCompound(lowerer, op, old, rhs, F64, target, expr.right, loc);
      if (value === null) lowerer.unsupported("SC1043", expr);
      const result = save(value, "%compoundResult");
      stmts.push(literalKeyWrite(lowerer, target, receiver, key, keyed.shapeId, keyedNames, result, loc));
      return { expr: { kind: "seqExpr", stmts, result, type: F64, loc }, stmts: null };
    }
  }
  {
    const tupleResult = lowerTupleCompound(lowerer, expr, op, target, checked);
    if (tupleResult) return { expr: tupleResult, stmts: null };
  }
  {
    const stmts: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
      return varRef(local.id, value.type, loc);
    };
    const entry = indexedRecordEntry(lowerer, target, checked, save, loc);
    if (entry) {
      const old = save(entry.read, "%compoundOld"),
        rhs = save(lowerer.lowerExpr(expr.right), "%compoundRhs");
      const left = lowerOptionalNumber(lowerer, old, loc),
        right = lowerOptionalNumber(lowerer, rhs, loc);
      const value: IrExpr | null =
        op === "+" && entry.slot.kind === "string"
          ? {
              kind: "strConcat",
              left: lowerer.ensureString(old, target),
              right: lowerer.ensureString(rhs, expr.right),
              type: STRING,
              loc,
            }
          : left.type.kind === "f64" && right.type.kind === "f64"
            ? { kind: "bin", op, left, right, type: F64, loc }
            : (bigintCompoundValue(op, old, rhs, loc) ??
              untypedCompound(lowerer, op, left, right, entry.slot, target, expr.right, loc));
      if (value === null) lowerer.unsupported("SC1043", expr);
      const result = save(value, "%compoundResult");
      stmts.push(entry.write(result));
      return { expr: { kind: "seqExpr", stmts, result, type: result.type, loc }, stmts: null };
    }
  }
  // An undefined-armed receiver (a JavaScript field first assigned in a
  // method) stores through its present arm, narrowed below.
  const presentArm =
    checked.type.kind === "union" && lowerer.armTag(checked.type.unionId, UNDEFINED_T) >= 0
      ? lowerer.stripUndefinedArm(checked.type)
      : null;
  const receiverType =
    checked.type.kind === "array" || checked.type.kind === "bytes"
      ? checked.type
      : presentArm?.kind === "array" || presentArm?.kind === "bytes"
        ? presentArm
        : lowerer.mapTypeOf(lowerer.typeOf(target.expression));
  if (receiverType?.kind !== "array" && receiverType?.kind !== "bytes") {
    lowerer.unsupported("SC1090", target, "compound assignment to non-array elements");
  }
  let receiver = checked;
  if (receiver.type.kind === "union" && lowerer.armTag(receiver.type.unionId, UNDEFINED_T) >= 0) {
    const present = lowerer.stripUndefinedArm(receiver.type);
    const helper =
      present.kind === receiverType.kind
        ? lowerer.narrowedArmHelper(receiver.type.unionId, present, locOf(target.expression))
        : null;
    if (helper)
      receiver = lowerer.checkedNarrowCall(helper, receiver, present, locOf(target.expression));
  }
  if (receiver.type.kind !== receiverType.kind) {
    lowerer.unsupported(
      "SC1090",
      target.expression,
      "compound assignment through a non-native array or byte view",
    );
  }
  // An undefined index names the "undefined" property (undefined-index.ts),
  // which a typed array cannot hold.
  const rawIndex = lowerer.lowerExpr(target.argumentExpression);
  const split =
    receiver.type.kind === "bytes"
      ? splitUndefinedIndex(
          lowerer,
          rawIndex,
          target.argumentExpression,
          locOf(target.argumentExpression),
        )
      : null;
  let index =
    split?.index ??
    lowerOptionalIndex(
      lowerer,
      rawIndex,
      locOf(target.argumentExpression),
      target.argumentExpression,
    );
  // A checked-dynamic key (`out[json.slot] += n`), or a page value's (`any` on the browser target, the fork's
  // lowerElementIndex), exits as the number it is declared to be.
  if (index.type.kind === "dyn" || index.type.kind === "jsval") index = lowerer.coerceToExpected(index, F64);
  if (index.type.kind !== "f64")
    lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
  const receiverLocal = lowerer.declareHiddenLocal("%compoundArray", receiver.type);
  const indexLocal = lowerer.declareHiddenLocal("%compoundIndex", F64);
  const receiverRef = (): IrExpr => varRef(receiverLocal.id, receiver.type, loc);
  const indexRef = (): IrExpr => varRef(indexLocal.id, F64, loc);
  const oldValue: IrExpr =
    receiver.type.kind === "array"
      ? receiver.type.elem.kind === "f64" &&
        !(op === "+" && elementMayBeForeign(lowerer, receiver.type.elem))
        ? // Every numeric operator applies ToNumber to the old value, so a
          // missing element is NaN without materializing `number | undefined`.
          arrayNumberRead(receiverRef(), indexRef(), locOf(target))
        : receiver.type.elem.kind === "string" &&
            op === "+" &&
            (statement || !elementMayBeForeign(lowerer, receiver.type.elem))
          ? // The statement form's append reads the element inside its
            // concat, so its operand is a string in every program.
            arrayStringOperand(lowerer, receiverRef(), indexRef(), locOf(target))
          : arrayValueRead(lowerer, receiverRef(), indexRef(), receiver.type.elem, locOf(target))
      : // An invalid index reads undefined in Node, which every numeric
        // compound operator turns into NaN; the write is then ignored. An
        // undefined index reads the typed array's "undefined" property
        // (undefined-index.ts, WasmGC).
        splitTypedArrayRead(
          lowerer,
          split,
          receiverRef(),
          {
            kind: "bytesIntrinsic",
            method: "get",
            receiver: receiverRef(),
            args: [indexRef()],
            type: F64,
            loc: locOf(target),
            invalidNaN: true,
          },
          locOf(target),
        );
  const oldLocal = lowerer.declareHiddenLocal("%compoundOld", oldValue.type);
  const oldRef = (): IrExpr => varRef(oldLocal.id, oldValue.type, loc);
  const rhs = lowerer.lowerExpr(expr.right);
  const elementType = receiver.type.kind === "array" ? receiver.type.elem : F64;
  const valueType =
    elementType.kind === "union" && lowerer.armTag(elementType.unionId, UNDEFINED_T) >= 0
      ? lowerer.stripUndefinedArm(elementType)
      : elementType;
  // An untyped right side of a number array's `+=` can be text: it adds as
  // JavaScript does, and the array takes only a number.
  const untyped =
    rhs.type.kind === "dyn" && (isJsSourceFile(ts.getSourceFileOfNode(expr)) || nativeAnyEnabled());
  const untypedSum =
    untyped && op === "+" && receiver.type.kind === "array" && valueType.kind === "f64";
  const numericRhs =
    untyped && !untypedSum && (receiver.type.kind === "bytes" || valueType.kind === "f64")
      ? { kind: "libCall" as const, fn: "dyn.toNumberCoerce" as const, args: [rhs], type: F64, loc }
      : lowerOptionalNumber(lowerer, rhs, loc);
  if (
    statement &&
    op === "+" &&
    receiver.type.kind === "array" &&
    receiver.type.elem.kind === "string"
  ) {
    // Receiver, index, old element (read inside the concat), rhs, write.
    const appended: IrExpr = {
      kind: "strConcat",
      left: oldValue,
      right: concatOperand(lowerer, rhs, expr.right),
      type: STRING,
      loc,
    };
    return {
      expr: null,
      stmts: [
        { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
        { kind: "varDecl", localId: indexLocal.id, init: index, loc },
        { kind: "arraySet", arr: receiverRef(), index: indexRef(), value: appended, loc },
      ],
    };
  }
  let computed: IrExpr;
  if (op === "+" && valueType.kind === "string") {
    computed = {
      kind: "strConcat",
      left: lowerer.ensureString(oldRef(), target),
      right: concatOperand(lowerer, rhs, expr.right),
      type: STRING,
      loc,
    };
  } else if (valueType.kind === "f64" && numericRhs.type.kind === "f64") {
    computed = {
      kind: "bin",
      op,
      left: lowerOptionalNumber(lowerer, oldRef(), loc),
      right: numericRhs,
      type: F64,
      loc,
    };
  } else if (untypedSum) {
    const sum: IrExpr = {
      kind: "libCall",
      fn: "dyn.add",
      args: [lowerer.coerceToExpected(oldRef(), DYN), rhs],
      type: DYN,
      loc,
    };
    computed = { kind: "dynCheck", value: sum, type: F64, loc };
  } else if (bigintCompoundValue(op, oldRef(), rhs, loc)) {
    computed = bigintCompoundValue(op, oldRef(), rhs, loc)!;
  } else if (valueType.kind === "dyn" && isJsSourceFile(ts.getSourceFileOfNode(expr))) {
    const left = lowerer.coerceToExpected(oldRef(), DYN),
      right = lowerer.coerceToExpected(rhs, DYN);
    computed = dynCompoundValue(op, left, right, loc);
  } else if (
    rhs.type.kind === "dyn" &&
    receiver.type.kind === "array" &&
    lowerer.dynConvertible(oldValue.type) &&
    lowerer.dynConvertible(valueType)
  ) {
    // An untyped right operand: the expanded `a[i] = a[i] op rhs`, checked
    // back into the element type.
    computed = lowerer.coerceInto(
      expr,
      dynCompoundValue(
        op,
        lowerer.coerceToExpected(oldRef(), DYN),
        lowerer.coerceToExpected(rhs, DYN),
        loc,
      ),
      valueType,
    );
  } else {
    // The fork's untyped compound before the refusal.
    const value = untypedCompound(
      lowerer,
      op,
      lowerOptionalNumber(lowerer, oldRef(), loc),
      rhs,
      valueType,
      target,
      expr.right,
      loc,
    );
    if (value === null) compoundUnsupported(lowerer, expr, op, oldValue.type, rhs.type);
    computed = value;
  }
  const resultLocal = lowerer.declareHiddenLocal("%compoundResult", computed.type);
  const resultRef = (): IrExpr => varRef(resultLocal.id, computed.type, loc);
  const store: IrStmt =
    receiver.type.kind === "array"
      ? arrayValueStore(lowerer, receiverRef(), indexRef(), resultRef(), receiver.type.elem, loc)
      : { kind: "bytesSet", arr: receiverRef(), index: indexRef(), value: resultRef(), loc };
  const write: IrStmt = split
    ? {
        kind: "if",
        cond: split.isUndefined,
        then: [undefinedTypedArrayKeyStore(lowerer, target, receiverRef(), resultRef(), loc)],
        else_: [store],
        loc,
      }
    : store;
  return {
    expr: {
      kind: "seqExpr",
      stmts: [
        { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
        ...(split?.stmts ?? []),
        { kind: "varDecl", localId: indexLocal.id, init: index, loc },
        { kind: "varDecl", localId: oldLocal.id, init: oldValue, loc },
        { kind: "varDecl", localId: resultLocal.id, init: computed, loc },
        write,
      ],
      result: resultRef(),
      type: computed.type,
      loc,
    },
    stmts: null,
  };
}

/** `u[i] op= v` on a union of typed arrays and number arrays: the
 * receiver and index evaluate once, the old element reads as a number (NaN
 * for an invalid index, as in the typed-array form), and the result is
 * stored through the union's element write. */
function lowerIndexedUnionCompound(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  op: CompoundOp,
  receiver: IrExpr,
  arms: readonly IndexedArm[],
): { expr: IrExpr | null; stmts: IrStmt[] | null } {
  const target = expr.left as ts.ElementAccessExpression;
  const loc = locOf(expr);
  let index = lowerOptionalIndex(
    lowerer,
    lowerer.lowerExpr(target.argumentExpression),
    locOf(target.argumentExpression),
    target.argumentExpression,
  );
  if (index.type.kind === "jsval") index = lowerer.coerceToExpected(index, F64);
  if (index.type.kind !== "f64")
    lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
  const receiverLocal = lowerer.declareHiddenLocal("%compoundArray", receiver.type);
  const indexLocal = lowerer.declareHiddenLocal("%compoundIndex", F64);
  const receiverRef = (): IrExpr => varRef(receiverLocal.id, receiver.type, loc);
  const indexRef = (): IrExpr => varRef(indexLocal.id, F64, loc);
  const oldValue = lowerIndexedUnionNumberRead(lowerer, receiverRef(), arms, indexRef(), loc);
  const rhs = lowerOptionalNumber(lowerer, lowerer.lowerExpr(expr.right), loc);
  if (rhs.type.kind !== "f64") compoundUnsupported(lowerer, expr, op, F64, rhs.type);
  const computed: IrExpr = { kind: "bin", op, left: oldValue, right: rhs, type: F64, loc };
  const resultLocal = lowerer.declareHiddenLocal("%compoundResult", F64);
  const resultRef = (): IrExpr => varRef(resultLocal.id, F64, loc);
  return {
    expr: {
      kind: "seqExpr",
      stmts: [
        { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
        { kind: "varDecl", localId: indexLocal.id, init: index, loc },
        { kind: "varDecl", localId: resultLocal.id, init: computed, loc },
        lowerIndexedUnionWrite(lowerer, receiverRef(), arms, indexRef(), resultRef(), loc),
      ],
      result: resultRef(),
      type: F64,
      loc,
    },
    stmts: null,
  };
}

/** ToString of one stabilized `string[]` element read for `+=`: a missing
 * element concatenates as "undefined". Where string arrays can hold foreign
 * elements, one throws the checked conversion's TypeError, as the typed
 * read does (arrayValueRead). */
function arrayStringOperand(lowerer: Lowerer, arr: IrExpr, index: IrExpr, loc: SrcLoc): IrExpr {
  const stateIs = (state: number): IrExpr => ({
    kind: "bin",
    op: "===",
    left: { kind: "arrayState", arr, index, type: F64, loc },
    right: { kind: "numLit", value: state, type: F64, loc },
    type: BOOL,
    loc,
  });
  let missing: IrExpr = strLit("undefined", loc);
  if (elementMayBeForeign(lowerer, STRING)) {
    missing = {
      kind: "ternary",
      cond: stateIs(3),
      then: {
        ...foreignElementThrow(lowerer, arr, index, arrayValueType(lowerer, STRING), loc),
        type: STRING,
      },
      else_: missing,
      type: STRING,
      loc,
    };
  }
  return {
    kind: "ternary",
    cond: stateIs(1),
    then: { kind: "arrayGet", arr, index, type: STRING, loc },
    else_: missing,
    type: STRING,
    loc,
  };
}

/** A keyed write of a member only the receiver's asserted type declares
 * (`x["icons"] = v`): refused by name, the write twin of
 * assertedOptionalMemberRead. Node adds the property to the object; the
 * record the binding holds has no slot for it. */
function fenceAssertedOnlyKeyedWrite(lowerer: Lowerer, target: ts.ElementAccessExpression): void {
  const member =
    recordKeyLiteralText(target.argumentExpression) ??
    recordKeyTypeLiteralText(lowerer, target.argumentExpression);
  if (member !== null) assertedOnlyMemberWrite(lowerer, target.expression, member, target);
}

/** `(o as View)["k"] = v` through a record assertion that changes layout:
 * the write of the declared member `k` on the operand itself, as the dotted
 * spelling writes it (fieldTarget's assertedWrite). Null when the key is
 * not one literal, or when the operand's own layout does not hold the
 * member at the asserted type; the caller then refuses by name. */
function lowerErasedKeyedWrite(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  target: ts.ElementAccessExpression,
  copied: NonNullable<ReturnType<typeof copiedKeyedWrite>>,
): IrStmt | null {
  const key =
    recordKeyLiteralText(target.argumentExpression) ??
    recordKeyTypeLiteralText(lowerer, target.argumentExpression);
  if (key === null) return null;
  const stored = lowerer.shapes.get(copied.layout.shapeId);
  const viewed = lowerer.shapes.get(copied.asserted.shapeId);
  if (!stored || stored.tuple || !viewed || viewed.tuple) return null;
  const field = stored.fields.find((f) => f.name === key);
  const assertedField = viewed.fields.find((f) => f.name === key);
  if (!field || !assertedField || !typeEquals(field.type, assertedField.type)) return null;
  const loc = locOf(expr);
  const message = nullishMutationMessage(target, key);
  const operand = lowerer.lowerExpr(copied.operand);
  const inPlace = (obj: IrExpr | null): obj is IrExpr & { type: IrType & { kind: "record" } } =>
    obj !== null && obj.type.kind === "record" && obj.type.shapeId === copied.layout.shapeId;
  if (operand.type.kind !== "union") {
    const obj = narrowErasedRecordValue(lowerer, operand, locOf(copied.operand), message);
    if (!inPlace(obj)) return null;
    const value = lowerer.lowerExprExpecting(expr.right, field.type);
    return { kind: "recordSet", obj, shapeId: obj.type.shapeId, field: key, value, loc };
  }
  // An operand that may be undefined or null: Node evaluates the receiver,
  // then the right-hand side, and only then needs an object to write to, so
  // a nullish receiver throws after the value's side effects ran. The
  // receiver and the value are held in that order, and the check that
  // narrows the receiver to its record runs at the write.
  const receiver = lowerer.declareHiddenLocal("%keyedReceiver", operand.type);
  const obj = narrowErasedRecordValue(
    lowerer,
    varRef(receiver.id, operand.type, loc),
    locOf(copied.operand),
    message,
  );
  if (!inPlace(obj)) return null;
  const value = lowerer.lowerExprExpecting(expr.right, field.type);
  const held = lowerer.declareHiddenLocal("%keyedValue", value.type);
  return {
    kind: "block",
    body: [
      { kind: "varDecl", localId: receiver.id, init: operand, loc },
      { kind: "varDecl", localId: held.id, init: value, loc },
      {
        kind: "recordSet",
        obj,
        shapeId: obj.type.shapeId,
        field: key,
        value: varRef(held.id, value.type, loc),
        loc,
      },
    ],
    loc,
  };
}

export function lowerElementWrite(lowerer: Lowerer, expr: ts.BinaryExpression): IrStmt {
  const prototype = lowerClassPrototypeComputedAssignment(lowerer, expr);
  if (prototype) return { kind: "exprStmt", expr: prototype, loc: locOf(expr) };
  const target = expr.left as ts.ElementAccessExpression;
  fenceNodeModuleMutation(lowerer, target, "assignment");
  fenceAssertedOnlyKeyedWrite(lowerer, target);
  // A keyed write through an assertion that converts the record addresses
  // the operand, like the dotted write and `delete` do; a key or member the
  // operand's own layout cannot take in place is refused instead of being
  // written to the converted copy.
  {
    const copied = copiedKeyedWrite(lowerer, target);
    if (copied !== null) {
      const inPlace = lowerErasedKeyedWrite(lowerer, expr, target, copied);
      if (inPlace) return inPlace;
      fenceCopiedKeyedWrite(lowerer, target);
    }
  }
  const globalKey = globalSymbolKey(lowerer, target.expression, target.argumentExpression);
  if (globalKey) {
    const value = lowerer.lowerExprExpecting(expr.right, DYN);
    const loc = locOf(expr);
    return {
      kind: "exprStmt",
      expr: {
        kind: "libCall",
        fn: "dyn.globalSymbolSet",
        args: [globalKey, value],
        type: VOID,
        loc,
      },
      loc,
    };
  }
  // `process.env[key] = v` — the computed twin of the dotted env write:
  // setenv(3), string keys and string values only. A key write through a
  // value HELD from process.env takes the same path: the hold aliases the
  // live table.
  if (
    !target.questionDotToken &&
    (lowerer.isProcessEnv(target.expression) ||
      heldEnvValueType(lowerer, target.expression) !== null)
  ) {
    const loc = locOf(expr);
    // Node's env proxy ToStrings the key and the value (a Symbol on
    // either side throws); string keys and values keep the fast setenv.
    if (envKeyIsString(lowerer, target.argumentExpression)) {
      const key = lowerEnvironmentKey(lowerer, target.argumentExpression);
      refuseDefinedEnvWrite(lowerer, key, target);
      if (envKeyIsString(lowerer, expr.right)) {
        const value = lowerer.lowerExpr(expr.right);
        return {
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "process.envSet", args: [key, value], type: VOID, loc },
          loc,
        };
      }
      const value = lowerer.lowerExprExpecting(expr.right, DYN);
      return {
        kind: "exprStmt",
        expr: { kind: "libCall", fn: "process.envSetDyn", args: [key, value], type: VOID, loc },
        loc,
      };
    }
    const key = lowerer.lowerExprExpecting(target.argumentExpression, DYN);
    const value = lowerer.lowerExprExpecting(expr.right, DYN);
    return {
      kind: "exprStmt",
      expr: { kind: "libCall", fn: "process.envSetKeyDyn", args: [key, value], type: VOID, loc },
      loc,
    };
  }
  // Symbol-keyed property WRITES (`this[kLimit] = v`): the read path's
  // twin — a statically-resolvable unique-symbol key declared on the
  // receiver's class writes the hidden field slot; everything else keeps
  // the fence (static shapes have no symbol-keyed storage).
  if (lowerer.mapTypeOf(lowerer.typeOf(target.argumentExpression))?.kind === "symbol") {
    const fieldT = symbolFieldTarget(lowerer, target);
    if (fieldT) {
      const value = lowerer.lowerExprExpecting(expr.right, lowerer.fieldWriteType(fieldT));
      return lowerer.fieldSetStmt(fieldT, value, locOf(expr), target);
    }
    const receiver = lowerer.lowerExpr(target.expression);
    if (receiver.type.kind === "dyn")
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(lowerer, expr, receiver),
        loc: locOf(expr),
      };
    // A page value (Radix UI's `window[Symbol.for("radix-ui")] = true`): its own property, written through the untyped value.
    if (receiver.type.kind === "jsval" && nativeDyn()) {
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(receiver, DYN)),
        loc: locOf(expr),
      };
    }
    // `fn[SYMBOL] = v` on a typed callable: a symbol-keyed own property of
    // the closure's table, the computed keyed store the `any` view emits.
    if (isCallableTableValue(lowerer, target.expression, receiver)) {
      const boxed = callableBox(lowerer, receiver);
      if (boxed)
        return {
          kind: "exprStmt",
          expr: lowerDynMemberAssignment(lowerer, expr, boxed),
          loc: locOf(expr),
        };
    }
    if (
      isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
      receiver.type.kind === "object" &&
      lowerer.dynConvertible(receiver.type)
    ) {
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(receiver, DYN)),
        loc: locOf(expr),
      };
    }
    lowerer.unsupported(
      "SC1090",
      target,
      "symbol-keyed property writes outside class fields keyed by a stable module-level literal Symbol()/Symbol.for() (other static shapes have no symbol-keyed storage)",
    );
  }
  const checkedReceiver = tryLowerExpression(lowerer, target.expression);
  // `m[k] = v` over a typed handle in JavaScript: a property table entry
  // of the handle (scr_dyn_handle_props.c).
  {
    const boxed = boxedHandleReceiver(lowerer, checkedReceiver);
    if (boxed)
      return lowerHandlePropertyWrite(
        lowerer,
        boxed,
        lowerer.lowerExprExpecting(target.argumentExpression, DYN),
        expr.right,
        locOf(expr),
      );
  }
  if (checkedReceiver?.type.kind === "dyn") {
    return {
      kind: "exprStmt",
      expr: lowerDynMemberAssignment(lowerer, expr, checkedReceiver),
      loc: locOf(expr),
    };
  }
  // `C[name] = v` on a JS class whose statics are live constructor properties: the class value's own keyed write.
  if (checkedReceiver && liveStaticsClassValue(lowerer, checkedReceiver.type, expr)) {
    return {
      kind: "exprStmt",
      expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(checkedReceiver, DYN)),
      loc: locOf(expr),
    };
  }
  // `fn[k] = v` on a typed callable: the closure's own-property table.
  if (checkedReceiver && isCallableTableValue(lowerer, target.expression, checkedReceiver)) {
    const boxed = callableBox(lowerer, checkedReceiver);
    if (boxed)
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(lowerer, expr, boxed),
        loc: locOf(expr),
      };
  }
  if (checkedReceiver?.type.kind === "object" && isJsSourceFile(ts.getSourceFileOfNode(expr))) {
    const info = lowerer.classes.get(checkedReceiver.type.className);
    const key =
      recordKeyLiteralText(target.argumentExpression) ??
      recordKeyTypeLiteralText(lowerer, target.argumentExpression);
    if (info && key !== null && isClassCallback(lowerer, info, key)) {
      const receiver = lowerer.coerceInto(target.expression, checkedReceiver, DYN);
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(lowerer, expr, receiver),
        loc: locOf(expr),
      };
    }
  }
  // `C["x"] = v` on a static accessor: the bracket spelling of the dot
  // write — the setter runs with the class as `this`.
  if (
    checkedReceiver?.type.kind === "classval" ||
    (checkedReceiver?.type.kind === "union" && hasClassPayload(lowerer, checkedReceiver.type))
  ) {
    const loc = locOf(expr);
    const receiver = checkedReceiver ?? lowerer.lowerExpr(target.expression);
    const accessorTarget = elementAccessorFieldTarget(lowerer, target, receiver);
    if (accessorTarget) {
      /* The receiver, then the computed key (which may have effects, and
       * names the accessor through its type alone), then the value. The
       * target's own object is the one the accessor call dispatches on (it
       * carries the narrowed class view and the present-value check for a
       * `C | undefined` receiver), so hold THAT value, not the raw receiver. */
      const targetObj = accessorTarget.obj;
      const held = lowerer.declareHiddenLocal("%accessorReceiver", targetObj.type);
      accessorTarget.obj = varRef(held.id, targetObj.type, loc);
      const key = lowerer.lowerExpr(target.argumentExpression);
      const value = lowerer.lowerExprExpecting(expr.right, accessorTarget.fieldType);
      return {
        kind: "block",
        body: [
          { kind: "varDecl", localId: held.id, init: targetObj, loc },
          { kind: "exprStmt", expr: key, loc },
          lowerer.fieldSetStmt(accessorTarget, value, loc, target),
        ],
        loc,
      };
    }
  }
  // A binding that kept its initializer's layout stores a different record
  // shape than the checker's type for it: the element write resolves against
  // the layout the receiver really has.
  let receiverIr = lowerer.mapTypeOf(
    keptLayoutTypeOf(lowerer, target.expression) ?? lowerer.typeOf(target.expression),
  );
  if (isJsSourceFile(ts.getSourceFileOfNode(expr)) && checkedReceiver) {
    const represented =
      checkedReceiver.type.kind === "union"
        ? lowerer.stripUndefinedArm(checkedReceiver.type)
        : checkedReceiver.type;
    if (represented.kind === "array" || represented.kind === "bytes") receiverIr = represented;
  }
  // The checker's type may not map where the lowered receiver is exact: a
  // type parameter constrained to a union of indexables (`Out extends
  // Float32Array | Float64Array`) maps to that union, while each
  // instantiation lowers the receiver to its one concrete kind.
  if (receiverIr === null || receiverIr.kind === "dyn" || receiverIr.kind === "union") {
    const receiver = tryLowerExpression(lowerer, target.expression);
    if (
      receiver?.type.kind === "array" ||
      (receiverIr?.kind === "union" && receiver?.type.kind === "bytes")
    )
      receiverIr = receiver.type;
  }
  if (receiverIr?.kind === "jsval") {
    const obj = lowerer.lowerExpr(target.expression);
    // Dispatch follows the RUNTIME world (383(d)): a checker-'any'
    // receiver whose value LOWERED checked-dynamic takes the dyn keyed
    // write — the routed JSVAL arm lands it on the real engine object.
    if (obj.type.kind === "dyn") {
      const loc = locOf(expr);
      const rawKey = lowerer.lowerExpr(target.argumentExpression);
      const key: IrExpr =
        rawKey.type.kind === "f64" || rawKey.type.kind === "bool" || rawKey.type.kind === "dyn"
          ? { kind: "toString", operand: rawKey, type: STRING, loc: rawKey.loc }
          : rawKey;
      if (key.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          target.argumentExpression,
          `'${lowerer.fmt(key.type)}'-typed keys in keyed writes through 'unknown' values`,
        );
      }
      const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
      if (value.type.kind !== "dyn") {
        lowerer.unsupported(
          "SC1100",
          expr.right,
          `assigning '${lowerer.fmt(value.type)}' values through 'unknown' receivers`,
        );
      }
      return {
        kind: "exprStmt",
        expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc },
        loc,
      };
    }
    const key = lowerer.jsvalIn(
      lowerer.lowerExpr(target.argumentExpression),
      target.argumentExpression,
    );
    const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
    const loc = locOf(expr);
    return {
      kind: "exprStmt",
      expr: { kind: "jsOp", op: "setIdx", args: [obj, key, value], type: VOID, loc },
      loc,
    };
  }
  // A checked-dynamic receiver TYPE (`unknown[]` and the collapsed
  // `(string | object)[]` map to DYN wholesale now): the dyn keyed
  // write — dyn.keySet. Number keys canonicalize through the JS-exact
  // formatter; ARR receivers take canonical index keys as element
  // set/extend (undefined-hole padding, JS's length growth exactly),
  // OBJ receivers set the member, and the runtime throws Node's
  // TypeErrors on every other kind. Values convert into the checked-dynamic tree;
  // unconvertible ones fence per site (the dynFrom stance).
  if (receiverIr?.kind === "dyn") {
    const obj = lowerer.lowerExpr(target.expression);
    if (obj.type.kind === "dyn") {
      const loc = locOf(expr);
      const key = lowerRecordPropertyKey(
        lowerer,
        lowerer.lowerExpr(target.argumentExpression),
        target.argumentExpression,
      );
      if (key.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          target.argumentExpression,
          "indexing with non-string or non-number keys",
        );
      }
      const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
      if (value.type.kind !== "dyn") {
        lowerer.unsupported(
          "SC1101",
          expr.right,
          `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic array (the value cannot convert into the checked-dynamic tree)`,
        );
      }
      return {
        kind: "exprStmt",
        expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc },
        loc,
      };
    }
  }
  if (receiverIr?.kind === "object" || receiverIr?.kind === "record") {
    const key =
      recordKeyLiteralText(target.argumentExpression) ??
      recordKeyTypeLiteralText(lowerer, target.argumentExpression);
    if (key !== null) {
      const receiver = lowerer.lowerExpr(target.expression);
      const field = representedClassFieldTarget(lowerer, target.expression, key, receiver);
      if (field) {
        const value = lowerer.lowerExprExpecting(expr.right, lowerer.fieldWriteType(field));
        return lowerer.fieldSetStmt(field, value, locOf(expr), target);
      }
      if (hasClassPayload(lowerer, receiver.type)) {
        if (receiver.type.kind === "object" && receiver.type.className === "%Error") {
          return {
            kind: "exprStmt",
            expr: lowerDynMemberAssignment(
              lowerer,
              expr,
              lowerer.coerceInto(target.expression, receiver, DYN),
            ),
            loc: locOf(expr),
          };
        }
        // `instance["name"] = v` with a literal key the class does not
        // declare is the bracket spelling of the dot write `instance.name =
        // v` (which a class with an index signature admits): the same own
        // property of the instance, through its checked-dynamic view. A
        // `declare` field is such a name too. A declared `stack` on an
        // Error subclass keeps the refusal: the runtime error holds its
        // own stack, and the two spellings must reach one place.
        if (
          isDynTypedRefType(receiver.type) &&
          !(
            key === "stack" &&
            lowerer.isErrorRootedClass(receiver.type.className) &&
            erasedDeclareField(lowerer, receiver.type.className, key)
          )
        ) {
          const info = lowerer.classes.get(receiver.type.className);
          if (
            info &&
            !info.def.runtime &&
            !info.builtinError &&
            !info.builtinEmitter &&
            !info.builtinStream &&
            !isCompiledPrototypeMember(lowerer, info, key)
          ) {
            return {
              kind: "exprStmt",
              expr: lowerDynMemberAssignment(
                lowerer,
                expr,
                lowerer.coerceInto(target.expression, receiver, DYN),
              ),
              loc: locOf(expr),
            };
          }
        }
        lowerer.unsupported(
          "SC1090",
          target,
          "writing undeclared properties through structural views of class instances",
        );
      }
    }
  }
  // Typed-array element write `b[i] = v` — bytesSet: the value is an f64
  // the runtime coerces JS-exactly; invalid indices are ignored.
  if (receiverIr?.kind === "bytes") {
    const recv = lowerer.lowerExpr(target.expression);
    // The write twin: a typed-array .d.ts surface whose VALUE is a
    // handle takes the engine keyed write.
    if (recv.type.kind === "jsval") {
      const key = lowerer.jsvalIn(
        lowerer.lowerExpr(target.argumentExpression),
        target.argumentExpression,
      );
      const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
      const loc = locOf(expr);
      return {
        kind: "exprStmt",
        expr: { kind: "jsOp", op: "setIdx", args: [recv, key, value], type: VOID, loc },
        loc,
      };
    }
    // The checker's flow type is a typed array, but the storage is wider.
    if (recv.type.kind !== "bytes") return lowerWiderBytesWrite(lowerer, expr, target, recv);
    // An index the checker types as a number but whose storage may hold
    // undefined (a hole read) converts with ToNumber, as the reads do; an
    // undefined index names a property the typed array cannot hold.
    const rawIndex = lowerer.lowerExpr(target.argumentExpression);
    const split = splitUndefinedIndex(
      lowerer,
      rawIndex,
      target.argumentExpression,
      locOf(target.argumentExpression),
    );
    let index =
      split?.index ??
      lowerOptionalNumber(
        lowerer,
        rawIndex,
        locOf(target.argumentExpression),
        target.argumentExpression,
      );
    // A page number indexes as a number (lowerElementIndex).
    if (index.type.kind === "jsval") index = lowerer.coerceToExpected(index, F64);
    if (index.type.kind === "dyn" && recv.type.kind === "bytes") {
      return {
        kind: "exprStmt",
        expr: lowerDynMemberAssignment(
          lowerer,
          expr,
          lowerer.coerceInto(target.expression, recv, DYN),
        ),
        loc: locOf(expr),
      };
    }
    if (index.type.kind !== "f64") {
      lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
    }
    const value = lowerer.lowerExprExpecting(expr.right, F64);
    if (split === null) return { kind: "bytesSet", arr: recv, index, value, loc: locOf(expr) };
    const loc = locOf(expr);
    const receiver = lowerer.declareHiddenLocal("%indexedBytes", recv.type);
    const valueLocal = lowerer.declareHiddenLocal("%elementValue", F64);
    return {
      kind: "block",
      body: [
        { kind: "varDecl", localId: receiver.id, init: recv, loc },
        ...split.stmts,
        { kind: "varDecl", localId: valueLocal.id, init: value, loc },
        {
          kind: "if",
          cond: split.isUndefined,
          then: [
            undefinedTypedArrayKeyStore(
              lowerer,
              target,
              varRef(receiver.id, recv.type, loc),
              varRef(valueLocal.id, F64, loc),
              loc,
            ),
          ],
          else_: [
            {
              kind: "bytesSet",
              arr: varRef(receiver.id, recv.type, loc),
              index,
              value: varRef(valueLocal.id, F64, loc),
              loc,
            },
          ],
          loc,
        },
      ],
      loc,
    };
  }
  // Tuple element write `t[0] = v`: a positional-field write (recordSet)
  // — literal indices only, like the read.
  if (receiverIr?.kind === "record") {
    const shape = lowerer.shapes.get(receiverIr.shapeId);
    // A record/tuple-typed .d.ts surface whose VALUE is an island
    // handle: the engine keyed write (the read dispatch's twin), never
    // a recordSet/recordKeySet over a jsval.
    if (shape) {
      const obj = lowerer.lowerExpr(target.expression);
      if (hasClassPayload(lowerer, obj.type)) {
        lowerer.unsupported(
          "SC1090",
          target,
          "computed property writes through structural views of class instances (use a declared literal key)",
        );
      }
      if (obj.type.kind === "jsval") {
        const key = lowerer.jsvalIn(
          lowerer.lowerExpr(target.argumentExpression),
          target.argumentExpression,
        );
        const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
        const loc = locOf(expr);
        return {
          kind: "exprStmt",
          expr: { kind: "jsOp", op: "setIdx", args: [obj, key, value], type: VOID, loc },
          loc,
        };
      }
      // A record-mapped CHECKER type over a VALUE living in the checked-dynamic tree (a
      // JS file-scope object-literal global): the checked-dynamic keyed
      // write — dyn.keySet (later writes win, insertion order; Node's
      // TypeErrors on non-object receivers), the value converting into
      // the checked-dynamic tree. Literal and runtime keys alike: the checked-dynamic tree's key set is
      // open, so no declared-field collision analysis applies.
      if (obj.type.kind === "dyn") {
        const loc = locOf(expr);
        const litKey = recordKeyLiteralText(target.argumentExpression);
        let key: IrExpr =
          litKey !== null
            ? { kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) }
            : lowerer.lowerExpr(target.argumentExpression);
        key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
        if (key.type.kind !== "string") {
          lowerer.unsupported(
            "SC1090",
            target.argumentExpression,
            "indexing records with non-string or non-number keys",
          );
        }
        const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
        if (value.type.kind !== "dyn") {
          lowerer.unsupported(
            "SC1101",
            expr.right,
            `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic object (the value cannot convert into the checked-dynamic tree)`,
          );
        }
        return {
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc },
          loc,
        };
      }
    }
    if (shape?.tuple) {
      const idx = tupleLiteralIndex(target.argumentExpression);
      if (idx === null) {
        const write = homogeneousTupleIndexWrite(lowerer, expr, target, receiverIr);
        if (write) return write;
        lowerer.unsupported(
          "SC1090",
          target.argumentExpression,
          "tuple indexing with a non-literal index (tuples are fixed-shape — use t[0], t[1], ...)",
        );
      }
      const fieldType = shape.fields.find((f) => f.name === String(idx))?.type;
      if (fieldType === undefined) lowerer.badType(target, lowerer.typeOf(target));
      // An element that may be missing (`stack[i][1] = v`) is there, or the write throws.
      const held = lowerer.lowerExpr(target.expression);
      const obj = lowerer.presentReceiver(target.expression, held, receiverIr, String(idx), true) ?? held;
      const value = lowerer.lowerExprExpecting(expr.right, fieldType);
      return {
        kind: "recordSet",
        obj,
        shapeId: receiverIr.shapeId,
        field: String(idx),
        value,
        loc: locOf(expr),
      };
    }
    // Dynamic keyed write `r[k] = v` — index-signature shapes only (a
    // declared-only shape's writable key set is closed; spell the field).
    // A LITERAL declared key is the bracket spelling of a field write.
    // Values flow into the index-value slot (dyn slots convert, typed
    // slots coerce); declared-key collisions at runtime validate against
    // the field's type through the emitted helper (a mismatch throws the
    // catchable TypeError — SEMANTICS.md).
    if (shape && !shape.tuple) {
      const guarded = lowerGuardedRecordWrite(lowerer, expr, target);
      if (guarded) return guarded;
      // Literal keys — string literals AND numeric literals in their
      // canonical string spelling (`b[1] = v` writes field/key "1", JS's
      // own key derivation) — name declared fields directly. A key
      // IDENTIFIER whose TYPE proves one literal (a literal-typed const,
      // a keyof-constrained type parameter bound to a literal inside a
      // generic instance — `set(o, "a", v)`'s body writing `o[k] = v`)
      // is the same static field write.
      const litKey =
        recordKeyLiteralText(target.argumentExpression) ??
        recordKeyTypeLiteralText(lowerer, target.argumentExpression);
      if (litKey !== null) {
        const field = shape.fields.find((f) => f.name === litKey);
        if (field) {
          const held = lowerer.lowerExpr(target.expression);
          const obj = lowerer.presentReceiver(target.expression, held, receiverIr, litKey, true) ?? held;
          const value = lowerer.lowerExprExpecting(expr.right, field.type);
          return {
            kind: "recordSet",
            obj,
            shapeId: receiverIr.shapeId,
            field: litKey,
            value,
            loc: locOf(expr),
          };
        }
      }
      // A key whose literal type names only declared fields of one type
      // writes the field it names. JavaScript evaluates the receiver, then
      // the key, then the value; the dispatch reads the saved receiver and
      // key once per named field. Locals are saved too, because the key or
      // the value can reassign them.
      const named =
        litKey === null ? sameTypedFieldKeys(lowerer, shape, target.argumentExpression) : null;
      if (named && !shape.fields.every((f) => typeEquals(f.type, named.fieldType))) {
        const loc = locOf(expr);
        const body: IrStmt[] = [];
        const save = (value: IrExpr, name: string): IrExpr => {
          const temp = lowerer.declareHiddenLocal(name, value.type);
          body.push({ kind: "varDecl", localId: temp.id, init: value, loc });
          return varRef(temp.id, temp.type, loc);
        };
        const obj = save(lowerer.lowerExpr(target.expression), "%keyedReceiver");
        const rawKey = lowerRecordPropertyKey(
          lowerer,
          lowerer.lowerExpr(target.argumentExpression),
          target.argumentExpression,
        );
        if (rawKey.type.kind !== "string") {
          lowerer.unsupported(
            "SC1090",
            target.argumentExpression,
            "indexing records with non-string or non-number keys",
          );
        }
        const key = save(rawKey, "%keyedKey");
        const value = lowerer.lowerExprExpecting(expr.right, named.fieldType);
        const keyed: KeyedFieldTarget = {
          container: "recordKeyed",
          obj,
          shapeId: receiverIr.shapeId,
          field: named.keys[0]!,
          keys: named.keys,
          key,
          fieldType: named.fieldType,
        };
        body.push(keyedFieldWrite(lowerer, keyed, value, loc));
        return { kind: "block", body, loc };
      }
      // A closed record through a key naming its fields (`result[key] = ...` over a transform, `key` one of its field
      // names): the field the key names takes the value as its own type (literal-key-dispatch.ts). Evaluation order:
      // receiver, key, value.
      if (litKey === null && literalKeyNames(lowerer, target.argumentExpression, receiverIr.shapeId)) {
        const obj = lowerer.lowerExpr(target.expression);
        const keyedRecord = literalKeyRecord(lowerer, obj, target.argumentExpression);
        const names =
          keyedRecord && literalKeyNames(lowerer, target.argumentExpression, keyedRecord.shapeId);
        if (keyedRecord && names) {
          const loc = locOf(expr);
          const receiver = lowerer.declareHiddenLocal("%keyedReceiver", keyedRecord);
          const key = lowerer.declareHiddenLocal("%keyedKey", STRING);
          const valueNode = lowerer.lowerExpr(expr.right);
          const value = lowerer.declareHiddenLocal("%keyedValue", valueNode.type);
          return {
            kind: "block",
            loc,
            body: [
              {
                kind: "varDecl",
                localId: receiver.id,
                init:
                  obj.type.kind === "record"
                    ? obj
                    : lowerer.coerceInto(target.expression, obj, keyedRecord),
                loc,
              },
              {
                kind: "varDecl",
                localId: key.id,
                init: lowerer.coerceInto(
                  target.argumentExpression,
                  lowerer.lowerExpr(target.argumentExpression),
                  STRING,
                ),
                loc,
              },
              { kind: "varDecl", localId: value.id, init: valueNode, loc },
              literalKeyWrite(
                lowerer,
                expr.right,
                { kind: "varRef", localId: receiver.id, type: keyedRecord, loc },
                { kind: "varRef", localId: key.id, type: STRING, loc },
                keyedRecord.shapeId,
                names,
                { kind: "varRef", localId: value.id, type: valueNode.type, loc },
                loc,
              ),
            ],
          };
        }
      }
      if (!shape.indexValue) {
        // A SIGNATURE-FREE shape whose declared fields share ONE type
        // writes through the same per-shape dispatch (the mockable-clock
        // module shape: `mocked[functionality] = implementation` over a
        // table of same-signature closures). A key naming no declared
        // field throws the catchable TypeError — JS would ADD the
        // property, which a monomorphic struct cannot (the SEMANTICS.md
        // keyed-write-miss divergence). Mixed-type and accessor-carrying
        // shapes keep the fence.
        const common =
          shape.fields.length > 0 &&
          !shapeHasAccessorSlots(shape) &&
          shape.fields.every((f) => typeEquals(f.type, shape.fields[0]!.type))
            ? shape.fields[0]!.type
            : null;
        if (!common) {
          lowerer.unsupported(
            "SC1090",
            target,
            "dynamic keyed writes to records without an index signature (declared fields of ONE shared type dispatch by key — spell the field name otherwise)",
          );
        }
        const obj = lowerer.lowerExpr(target.expression);
        if (!typeEquals(obj.type, receiverIr))
          keyedWriteCastFence(lowerer, target.expression, obj.type, receiverIr);
        let key: IrExpr =
          litKey !== null
            ? { kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) }
            : lowerer.lowerExpr(target.argumentExpression);
        // Runtime number/boolean/dyn keys stringify — ToPropertyKey,
        // exactly the index-signature path's rule.
        key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
        if (key.type.kind !== "string") {
          lowerer.unsupported(
            "SC1090",
            target.argumentExpression,
            "indexing records with non-string or non-number keys",
          );
        }
        const value = lowerer.coerceInto(expr.right, lowerer.lowerExpr(expr.right), common);
        if (!typeEquals(value.type, common))
          lowerer.badType(expr.right, lowerer.typeOf(expr.right));
        return {
          kind: "recordKeySet",
          obj,
          shapeId: receiverIr.shapeId,
          key,
          value,
          loc: locOf(expr),
        };
      }
      // A LITERAL key naming no declared field is a pure overflow insert
      // — no collision to validate. Runtime keys must be able to collide
      // with every declared field: dyn slots validate through the
      // dynCheck walker (fields must be dyn-convertible — the same
      // convertibility the read needs); typed slots write through
      // directly, so every field must BE the index-value type.
      const overflowOnly = litKey !== null;
      const writable =
        overflowOnly ||
        (shape.indexValue.kind === "dyn"
          ? shape.fields.every((f) => lowerer.dynConvertible(f.type))
          : shape.fields.every((f) => typeEquals(f.type, shape.indexValue!)));
      if (!writable) {
        lowerer.unsupported(
          "SC1090",
          target,
          `dynamic keyed writes to '${lowerer.fmt(receiverIr)}' (a declared field's type cannot take the index signature's value at runtime)`,
        );
      }
      const obj = lowerer.lowerExpr(target.expression);
      if (!typeEquals(obj.type, receiverIr))
        keyedWriteCastFence(lowerer, target.expression, obj.type, receiverIr);
      let key =
        litKey !== null
          ? ({
              kind: "strLit",
              value: litKey,
              type: STRING,
              loc: locOf(target.argumentExpression),
            } satisfies IrExpr)
          : lowerer.lowerExpr(target.argumentExpression);
      // Runtime NUMBER keys canonicalize through the JS-exact formatter
      // (o[n] = v writes o[String(n)] — the number-keyed-signature path).
      key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
      if (key.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          target.argumentExpression,
          "indexing records with non-string or non-number keys",
        );
      }
      const value = lowerer.intoIndexValueSlot(
        lowerer.lowerExpr(expr.right),
        shape.indexValue,
        expr.right,
      );
      return {
        kind: "recordKeySet",
        obj,
        shapeId: receiverIr.shapeId,
        key,
        value,
        ...(overflowOnly ? { overflowOnly: true as const } : {}),
        loc: locOf(expr),
      };
    }
  }
  // Keyed write `d[k] = v` on a CHECKED-DYNAMIC receiver (a JS `any`
  // dictionary — the Object.create(null) memo-table idiom writes
  // `result[key] = value`): dyn.keySet, exactly the record-mapped dyn
  // arm above — later writes win in insertion order, number keys
  // canonicalize through the JS-exact formatter (ToPropertyKey's string
  // side), index keys on dyn arrays set/extend elements, and non-object
  // receivers throw Node's TypeErrors at runtime. An unmapped checker type
  // probes the receiver's lowered representation: a dyn value takes the same
  // write, anything else falls through to the fences.
  if (receiverIr?.kind === "dyn" || receiverIr?.kind === "object" || receiverIr === null) {
    let lowered =
      receiverIr !== null
        ? lowerer.lowerExpr(target.expression)
        : tryLowerExpression(lowerer, target.expression);
    // A binding stored as a union the checker narrowed to an untyped type (`const view = data ? new Uint32Array(...)
    // : null` under experimentalPageBuffersStayPage, written under `if (view)`): its dyn value, whose keyed write
    // throws on a nullish receiver as JavaScript's does.
    if (
      lowered !== null &&
      receiverIr?.kind === "dyn" &&
      lowered.type.kind === "union" &&
      nativeDyn() &&
      lowerer.dynConvertible(lowered.type)
    ) {
      lowered = lowerer.coerceToExpected(lowered, DYN);
    }
    const obj =
      lowered !== null && receiverIr?.kind === "dyn"
        ? (pageValueReceiver(lowerer, target.expression, lowered) ?? lowered)
        : lowered;
    if (
      obj !== null &&
      (obj.type.kind === "dyn" ||
        (obj.type.kind === "object" && obj.type.className === "%Error") ||
        isDynTypedRefType(obj.type))
    ) {
      const loc = locOf(expr);
      const litKey = recordKeyLiteralText(target.argumentExpression);
      let key: IrExpr =
        litKey !== null
          ? { kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) }
          : lowerer.lowerExpr(target.argumentExpression);
      key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
      if (key.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          target.argumentExpression,
          "indexing checked-dynamic values with non-string or non-number keys",
        );
      }
      const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
      if (value.type.kind !== "dyn") {
        lowerer.unsupported(
          "SC1101",
          expr.right,
          `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic object (the value cannot convert into the checked-dynamic tree)`,
        );
      }
      return {
        kind: "exprStmt",
        expr: {
          kind: "libCall",
          fn: "dyn.keySet",
          args: [lowerer.coerceToExpected(obj, DYN), key, value],
          type: VOID,
          loc,
        },
        loc,
      };
    }
  }
  // The WasmGC emitter keeps the fork's element write into a TypeScript union of number containers (`FloatArray =
  // number[] | Float32Array`): receiver, key and value evaluate once, in order, into hidden locals, then the store
  // dispatches on the receiver's arm. Its union-arm loop versions read the never-written `%storeReceiver` as the
  // receiver (ir/union-arm-loops-wasmgc.ts).
  if (
    wasmGcEmitterTarget() &&
    receiverIr?.kind === "union" &&
    !isJsSourceFile(ts.getSourceFileOfNode(expr))
  ) {
    const arms = lowerer.unions.get(receiverIr.unionId)?.arms ?? [];
    if (arms.length >= 2 && arms.every((a) => a.kind === "bytes" || (a.kind === "array" && a.elem.kind === "f64"))) {
      const loc = locOf(expr);
      const recv = narrowedUnionReceiver(lowerer, target.expression, lowerer.lowerExpr(target.expression), receiverIr);
      const index = lowerer.lowerExpr(target.argumentExpression);
      if (recv.type.kind === "union" && recv.type.unionId === receiverIr.unionId && index.type.kind === "f64") {
        const value = lowerer.lowerExprExpecting(expr.right, F64);
        const r = lowerer.declareHiddenLocal("%storeReceiver", recv.type);
        const k = lowerer.declareHiddenLocal("%storeIndex", F64);
        const v = lowerer.declareHiddenLocal("%storeValue", F64);
        const ref = (id: string, type: IrType): IrExpr => varRef(id, type, loc);
        let dispatch: IrStmt[] | null = null;
        for (let tag = arms.length - 1; tag >= 0; tag--) {
          const arm = arms[tag]!;
          const narrowed: IrExpr = { kind: "unionNarrow", unionId: receiverIr.unionId, tag, value: ref(r.id, recv.type), type: arm, loc };
          const store: IrStmt = arm.kind === "bytes"
            ? { kind: "bytesSet", arr: narrowed, index: ref(k.id, F64), value: ref(v.id, F64), loc }
            : arrayValueStore(lowerer, narrowed, ref(k.id, F64), ref(v.id, F64), F64, loc);
          dispatch = dispatch === null ? [store] : [{
            kind: "if",
            cond: { kind: "unionIsTag", unionId: receiverIr.unionId, tag, negated: false, value: ref(r.id, recv.type), type: BOOL, loc },
            then: [store], else_: dispatch, loc,
          }];
        }
        return { kind: "block", body: [
          { kind: "varDecl", localId: r.id, init: recv, loc },
          { kind: "varDecl", localId: k.id, init: index, loc },
          { kind: "varDecl", localId: v.id, init: value, loc },
          ...dispatch!,
        ], loc };
      }
    }
  }
  // An element write into a union of typed arrays and number arrays
  // (indexed-unions.ts). As for the read above, a JS sequence receiver
  // takes this path on the storage the VALUE holds, even when its checker
  // spelling names one only (`Array.<number>` for an argument bound to a
  // typed array, or the reverse) or names none at all (a captured `var`).
  const jsSource = isJsSourceFile(ts.getSourceFileOfNode(expr));
  const indexedArms = receiverIr ? indexedUnionArms(lowerer, receiverIr) : null;
  // A bytes receiver returned above, so only these remain.
  const receiverType: IrType | null = receiverIr;
  const jsSequenceReceiver =
    jsSource &&
    (receiverType === null || receiverType.kind === "array" || receiverType.kind === "union");
  if ((indexedArms !== null && !jsSource) || jsSequenceReceiver) {
    let recv = lowerer.lowerExpr(target.expression);
    if (recv.type.kind === "dyn" && receiverIr !== null)
      recv = lowerer.coerceInto(target.expression, recv, receiverIr);
    // A binding stored with a nullish arm the checker narrowed away
    // (`if (values === undefined) return; values[at] = v`): the store
    // dispatches over the narrowed union, as the read does.
    if (recv.type.kind === "union" && receiverIr?.kind === "union")
      recv = narrowedUnionReceiver(lowerer, target.expression, recv, receiverIr);
    const arms = indexedUnionArms(lowerer, recv.type);
    if (arms) {
      const index = lowerOptionalNumber(
        lowerer,
        lowerer.lowerExpr(target.argumentExpression),
        locOf(target.argumentExpression),
        target.argumentExpression,
      );
      if (index.type.kind !== "f64")
        lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
      const value = lowerer.lowerExprExpecting(expr.right, F64);
      return lowerIndexedUnionWrite(lowerer, recv, arms, index, value, locOf(expr));
    }
  }
  // A keyed write whose key is statically one name, on a union of record
  // arms (`ui[key] = value`, key bound to a literal): the plain field write
  // on each arm.
  if (receiverIr?.kind === "union") {
    const key =
      recordKeyLiteralText(target.argumentExpression) ??
      recordKeyTypeLiteralText(lowerer, target.argumentExpression);
    if (key !== null) {
      const unionWrite = lowerUnionFieldWrite(lowerer, target, expr.right, key);
      if (unionWrite) return { kind: "exprStmt", expr: unionWrite, loc: locOf(expr) };
    }
  }
  if (receiverIr?.kind !== "array") {
    lowerer.unsupported("SC1090", target, "assignment to non-array elements");
  }
  let arr = lowerer.lowerExpr(target.expression);
  // The write twin of the island element read: an array-typed .d.ts
  // surface whose VALUE is a handle takes the engine keyed write, never
  // a static arraySet over a jsval.
  if (arr.type.kind === "jsval") {
    const key = lowerer.jsvalIn(
      lowerer.lowerExpr(target.argumentExpression),
      target.argumentExpression,
    );
    const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
    const loc = locOf(expr);
    return {
      kind: "exprStmt",
      expr: { kind: "jsOp", op: "setIdx", args: [arr, key, value], type: VOID, loc },
      loc,
    };
  }
  if (
    arr.type.kind === "union" &&
    lowerer.armTag(arr.type.unionId, UNDEFINED_T) >= 0 &&
    receiverIr.kind === "array"
  ) {
    const present = lowerer.stripUndefinedArm(arr.type);
    const helper =
      present.kind === "array"
        ? lowerer.narrowedArmHelper(arr.type.unionId, present, locOf(target.expression))
        : null;
    if (helper) {
      arr = lowerer.checkedNarrowCall(helper, arr, present, locOf(target.expression));
    }
  }
  if (arr.type.kind !== "array") {
    lowerer.unsupported(
      "SC1090",
      target.expression,
      "assignment through a possibly missing nested array receiver",
    );
  }
  let index = lowerOptionalIndex(
    lowerer,
    lowerer.lowerExpr(target.argumentExpression),
    locOf(target.argumentExpression),
    target.argumentExpression,
  );
  // A page number indexes as a number (lowerElementIndex).
  if (index.type.kind === "jsval") index = lowerer.coerceToExpected(index, F64);
  if (index.type.kind === "dyn" && lowerer.dynConvertible(arr.type)) {
    return {
      kind: "exprStmt",
      expr: lowerDynMemberAssignment(
        lowerer,
        expr,
        lowerer.coerceInto(target.expression, arr, DYN),
      ),
      loc: locOf(expr),
    };
  }
  if (index.type.kind !== "f64") {
    lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
  }
  // An element of a kept array rebuilds an assigned existing array into its
  // own element layout, so a later write through the assigned name would
  // reach only the copy (SC2021), like the field store of the same binding.
  refuseCopiedStore(lowerer, target, arr.type.elem, expr.right);
  // Optional array reads carry the source array's payload type plus an
  // undefined arm. arrayValueStore turns that arm into the runtime's
  // UNDEFINED state while keeping number[]/string[] payload storage scalar.
  let literal = expr.right;
  while (ts.isParenthesizedExpression(literal) || ts.isSatisfiesExpression(literal))
    literal = literal.expression;
  const value =
    ts.isObjectLiteralExpression(literal) || ts.isArrayLiteralExpression(literal)
      ? lowerer.lowerExprExpecting(literal, arr.type.elem)
      : lowerer.lowerExpr(expr.right);
  // Validate the payload before emitting a native store. A dormant JS
  // method can contradict its JSDoc element type; retain its call-time
  // refusal instead of leaving invalid IR in a newly reachable method. A
  // checked-dynamic value in a `(T | undefined)[]` slot can hold the
  // present undefined the slot records in its state byte (a member read on
  // an indexed object), so it converts against the optional element type
  // like a union with an undefined arm.
  const expected =
    value.type.kind === "undefinedT" ||
    (value.type.kind === "union" && lowerer.armTag(value.type.unionId, UNDEFINED_T) >= 0) ||
    (value.type.kind === "dyn" && arr.type.optionalElements === true)
      ? arrayValueType(lowerer, arr.type.elem)
      : arr.type.elem;
  const stored = lowerer.coerceInto(expr.right, value, expected);
  // A binding's `T | undefined` value is stored by two writes that both
  // read the index (arrayValueStore). A computed index, such as the key
  // conversion of a union index that declares a temporary, is held once
  // ahead of them. The stores then read the receiver after the index, so
  // an index that can rebind the receiver (`a[(a = b, 0)] = u`) keeps the
  // stores as they are, reading the receiver first.
  if (
    stored.kind === "varRef" &&
    stored.type.kind === "union" &&
    lowerer.armTag(stored.type.unionId, UNDEFINED_T) >= 0 &&
    !typeEquals(stored.type, arr.type.elem) &&
    arr.kind === "varRef" &&
    index.kind !== "varRef" &&
    index.kind !== "numLit" &&
    unaffectedByIndex(lowerer, arr, index)
  ) {
    const loc = locOf(expr);
    const held = lowerer.declareHiddenLocal("%arrayIndex", index.type);
    return {
      kind: "block",
      body: [
        { kind: "varDecl", localId: held.id, init: index, loc },
        arrayValueStore(lowerer, arr, varRef(held.id, held.type, loc), stored, arr.type.elem, loc),
      ],
      loc,
    };
  }
  return arrayValueStore(lowerer, arr, index, stored, arr.type.elem, locOf(expr));
}

/** Environment property names use ToPrimitive with the string hint, so
 * checked objects must execute their own conversion hooks. */
export function lowerEnvironmentKey(lowerer: Lowerer, node: ts.Expression): IrExpr {
  const key = lowerer.lowerExpr(node);
  if (key.type.kind === "dyn")
    return { kind: "libCall", fn: "dyn.toStringCoerce", args: [key], type: STRING, loc: key.loc };
  return lowerRecordPropertyKey(lowerer, key, node);
}

/** Where the runtime converts an untyped class instance through the class's own toString and valueOf. */
export const untypedConversions = (): boolean => browserTarget() && llvmLaneTarget() && nativeAnyEnabled();

/** Whether an environment key expression is statically a string — the
 * getenv/setenv fast paths that need no conversion. */
function envKeyIsString(lowerer: Lowerer, node: ts.Expression): boolean {
  return lowerer.mapTypeOf(lowerer.typeOf(node))?.kind === "string";
}

/** The key argument of an environment read: the plain string, or the
 * checked-dynamic value whose ToString the runtime runs. Node's proxy
 * answers undefined for a Symbol key (no conversion, no throw), which the
 * dynamic getter mirrors. */
function envKeyArg(lowerer: Lowerer, node: ts.Expression): IrExpr {
  return envKeyIsString(lowerer, node)
    ? lowerEnvironmentKey(lowerer, node)
    : lowerer.lowerExprExpecting(node, DYN);
}

function envGetFn(lowerer: Lowerer, node: ts.Expression): "process.envGet" | "process.envGetDyn" {
  return envKeyIsString(lowerer, node) ? "process.envGet" : "process.envGetDyn";
}

/** A number-keyed read of a union of arrays with a `(T | undefined)[]` arm
 * (stored as T elements, primitiveElement) whose element facts admit
 * missing values: each arm reads its element by its state
 * (unionArrayValueRead), where the keyed read would trap on a present
 * undefined. The receiver and key evaluate once. Null for other unions. */
function optionalArmIndexRead(
  lowerer: Lowerer,
  value: IrExpr,
  key: IrExpr,
  loc: SrcLoc,
): IrExpr | null {
  if (value.type.kind !== "union") return null;
  const arms = lowerer.unions.get(value.type.unionId)?.arms ?? [];
  if (
    !arms.some(
      (arm) =>
        arm.kind === "array" &&
        primitiveElement(arm.elem) &&
        arrayValueType(lowerer, arm.elem).kind === "union",
    )
  )
    return null;
  if (unionArrayValueRead(lowerer, value, key, loc) === null) return null;
  const stmts: IrStmt[] = [];
  const stable = (e: IrExpr, name: string, keep: boolean): IrExpr => {
    if (keep) return e;
    const local = lowerer.declareHiddenLocal(name, e.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: e, loc });
    return varRef(local.id, e.type, loc);
  };
  // A receiver local stays a direct read only when the key cannot assign
  // it (`a[(a = other, 0)]` reads the array `a` held before the key).
  const plainKey = key.kind === "varRef" || key.kind === "numLit";
  const receiver = stable(
    value,
    "%indexReceiver",
    value.kind === "numLit" || (value.kind === "varRef" && plainKey),
  );
  const index = stable(key, "%indexKey", plainKey);
  const read = unionArrayValueRead(lowerer, receiver, index, loc)!;
  return stmts.length === 0 ? read : { kind: "seqExpr", stmts, result: read, type: read.type, loc };
}
