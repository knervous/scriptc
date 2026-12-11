// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { lowerPageWriteBackCall } from "./lower-island.js";
import { jsDocTagged, jsSpeculativeReturn, jsTypeIsDescription, surelyKindsFor } from "./js-speculative-types.js";
import { TYPED_CLONE_SUFFIX, addTypedClone, checkedJsdocClassParamType, checkedJsdocPlan, checkedJsdocTrustedParam } from "./checked-jsdoc.js";
import { hasNumberArm, numberTaintFor } from "./js-number-taint.js";
import { untypedResult } from "./js-untyped-results.js";
import { threadsImportOf } from "../threads-import.js";
import { keyedHelperName } from "./stable-names.js";
import { widenReducedReturn } from "./reduced-returns.js";
import { lowerHostModuleCall } from "./lower-host-modules.js";
import { checkedArmExtraction } from "./checked-arm-extraction.js";
import { lowerNew } from "./lower-classes.js";
import { allInstancesShared, checkedDowncast } from "./shared-type-params.js";
import { lowerFunctionReturnThis } from "./lower-global-value.js";
import { untypedVariablesOf } from "./untyped-slots.js";
import { browserTarget, pageBuffersStayPageEnabled, jsTypedObjectsEnabled, hostHandlesEnabled, nativeAnyEnabled, nativeDyn, interfaceClassArmsEnabled, isDomLibFile, wasmGcLaneTarget, llvmLaneTarget, nativePageWithoutEngine, tsUntyped } from "../browser-target.js";
import { objectEnumerationReceiver } from "./object-enumeration-receiver.js";
import { InternalCompilerError } from "../../errors.js";
/* Call lowering: the lowerCall dispatch chain, parameter-shape analysis and
 * argument completion (optional/default/rest, explicit-undefined ≡ omission),
 * function/lambda lowering and signature collection, and monomorphizing
 * generic instantiation (chains bounded by MAX_GENERIC_DEPTH). */
import * as ts from "../ts7/adapter.js";
import { AstNode } from "../ts7/ast-node.js";
import { argumentsAliasUnobservable, bodyReadsArguments, bodyReturnsValue } from "../arguments-usage.js";
import { lowerObjectAssignSources, mayBeLeftOut, mayBeUnset, untypedFieldPresent } from "./object-assign.js";
import type { Lowerer } from "./lowerer.js";
import { recordReceiver } from "./record-receivers.js";
import { lowerGenMethodCall } from "./lower-generators.js";
import { lowerClassSymbolMethodCall } from "./symbol-methods.js";
import { errorToStringCall } from "./error-methods.js";
import { lowerClassPrototypeAssign, lowerClassPrototypeDescriptors } from "./class-prototypes.js";
import { funcHiddenParamCount, RUNTIME_ERROR_CLASSES, FORK_BYTES_ELEMENT_NAME, BIGINT_T, BOOL, CAUGHT, DYN, F64, type IrExpr, type IrFunction, type IrLocal, type IrParam, type IrStmt, type IrType, JSVAL, NULL_T, STRING, SYMBOL_T, type SrcLoc, UNDEFINED_T, VOID, arrayOf, canBoxFuncIntoDyn, dynHoldable, canDynCheckTo, canMarshalTypedFuncIntoIsland, ffiClassType, ffiSourceParamTypes, funcOf, isDynTypedRefType, isFfiCallbackParam, isFfiContextParam, isFfiReleaseParam, isUnitType, shapeHasAccessorSlots, typeEquals } from "../../ir/ir.js";
import type { IrFfiCallbackParam, IrFfiCallbackParamClass, IrFfiImport, IrFfiReleaseParam } from "../../ir/ir.js";
import { defersRefusals, isCjsJsFile, isJsSourceFile, isNodeEsmFile, isNodeTypesPath, locOf, requireSpecOf, untypedPageJs } from "../program.js";
import { untypedForPage } from "./lower-island.js";
import { withHeldUnits } from "./null-slots.js";
import { fromBaseAbi, keepsObject } from "./override-abi.js";
import { retrying } from "./expressions/untyped-retry.js";
import { ERASED, declaredIterableGenerator, genResultRecord, isGenericCallableMemberType, isUnitOnlyIrType, isUnitOnlyTsType, jsOpenObjectType, typeKey, unitOnlyUnion, untypedSlotType } from "../type-mapper.js";
import { sortArms } from "../../ir/ir.js";
import { PoisonError, dynFallbackType, dynUndefinedExpr, importCallHandleType, jsFuncNameOf, jsLengthOf, jsMethodNameOf, neverTaintedJsType, newFnCtx, nodeThrowExpr, staticImportNamespaceType } from "./lowerer.js";
import { enforceLibBoundary, lowerSurplusCalls } from "./lib-boundary.js";
import { lowerSymbolMetadataDefine } from "./symbol-metadata.js";
import { calleeNamed, NARROW_FIRST, STRING_INDEX_METHODS, STR_METHODS, builtinFenceHintOf, builtinModuleFnOf, stdlibGlobalNameOf } from "./surfaces.js";
import { ffiBindingDiag, ffiSignatureDiag, libCallbackDiag, requiresDynamicDiag } from "../../diagnostics/diagnostic.js";
import type { ScrDiagnostic } from "../../diagnostics/diagnostic.js";
import { mixinFnShapeOf } from "./lower-mixins.js";
import { dynStringReceiver, lowerArrayConstructor, lowerArrayFromCall, lowerArrayOfCall, lowerDynArrayFilterCall, lowerDynArrayFlatMapCall, lowerGroupByStaticCall, lowerIteratorHelperCall, lowerObjectAssignIndexShape, lowerObjectConstructor, lowerObjectFromEntriesCall, lowerObjectIterOverIndexShape, objectIterOverIndexShape, lowerTupleReadMethodCall } from "./lower-containers.js";
import { lowerBytesStaticCall } from "./containers/bytes.js";
import { lowerRegexMethodCall, lowerStringIndexCall, lowerStringMethodCall, lowerStringPaddingCall, lowerStringSplitCall } from "./containers/string-and-regexp.js";
import { createRequireSpecOf, lowerChildStreamMethodCall, lowerChildWriterMethodCall, lowerCreateRequireCall, lowerCryptoHashMethodCall, lowerDirentMethodCall, lowerFileHandleMethodCall, lowerImportMetaResolveCall, lowerNodeModuleCall, lowerPagePerformanceNow, lowerPerfHooksCall, lowerProcStreamMethodCall, lowerReflectCall, lowerRequireResolveCall, lowerWatcherMethodCall } from "./lower-builtins.js";
import { awaitPromiseOrUnit, fieldTargetOnValue, lowerBrandedPrivateCall, callableBaseInstanceAsDyn, lowerUnionIdentity } from "./lower-exprs.js";
import { anyTypedReceiver, lowerAbsenceProbe, pageClassExit, pageExitDeclared, pageIdentityGlobal, lowerPromiseAllTupleCall, lowerPromiseRejectCall, stringWrapperToString, symbolFieldInfo, templateRawTextOf } from "./lower-exprs.js";
import { isSafeToDiscard } from "./expressions/evaluation-safety.js";
import { tryLowerExpression } from "./expressions/try-lower-expression.js";
import { hasRuntimeStatics } from "./class-runtime-statics.js";
import { httpClientFnBindingOf, isStreamUndefCallExpr, lowerCompatReqStreamOptionalCall, lowerHttpClientFnCall } from "./lower-server.js";
import { EMITTER_API_MEMBERS, answersThis, exactClassOfReceiver, exactInstanceClassOf, familyMethodOn, findGenericMethodOn, lowerClassGenericMethodCall, lowerStaticMethodCall, lowerStaticFieldRead, returnsOnlyThis, storedClassValueType, type ClassInfo } from "./lower-classes.js";
import { classCallbackCall, isClassCallback } from "./class-callbacks.js";
import { emitterRooted, lowerEmitterMethodCall } from "./lower-event-emitter.js";
import { lowerConsoleInspectArg, lowerFormatCall } from "./lower-inspect.js";
import { STREAM_API_MEMBERS, lowerStreamMethodCall, lowerStreamModuleCall, lowerStreamStaticCall, streamSidesOf } from "./lower-stream.js";
import { ambientNsRootOf, ambientUndefReadType, ambientUndefVarRootOf, ambientUndefinedFnSymbolOf, contextualUndefReadType, fenceEarlyAliasUse, fenceEarlyNsMemberRef, afterNsReceiver, nsReceiverEffect, nsMemberIdentOf, nsPathPrefix, nsUndefRead } from "./lower-namespaces.js";
import { declSymbolOf, moduleLacksProcess } from "./lower-modules.js";
import { declareContextLocal, type FnCtx } from "./function-context.js";

import { expandoMemberRead } from "./lower-expando.js";
import { npmStaticPackageOfPath } from "../npm-static.js";
import { countedFor, numLit, varRef } from "../../ir/build.js";
import { deepCloneValue } from "./deep-clone.js";
import { rejectStaticThis } from "./static-this.js";
import { fenceNodeModuleMutationCall, lowerRequireCacheKeys } from "./lower-node-module.js";
import { defaultAfterUndefined, lowerOptionalArgument, lowerStaticallyUndefinedArgument, positionNumber } from "./optional-arguments.js";
import { fenceSymbolFieldCopy } from "./symbol-fields.js";
import { lowerClassDataDescriptor, lowerClassDescriptorRead } from "./class-descriptors.js";
import { classStaticDataFor } from "./class-static-data.js";
import { jsBindingHasOpenWrites, predeclareForwardFnDecl } from "./lower-stmts.js";
import { asyncReturnsEmpty, functionCanReturnUndefined } from "../function-completion.js";
import { checkedIterableSpread } from "./checked-iterable-spread.js";
import { lowerUrlFactory } from "./lower-url.js";
import { functionSourceText } from "./function-source-text.js";

export { bodyReadsArguments };

/** How a parameter participates in CALL-SITE COMPLETION (the frontend
 * completes every call to the one full signature, so the IR and backends
 * stay count-exact — see docs/ir.md). `required` params must be passed;
 * `omittable` params (declared `x?: T` or `x: T = e`) may be omitted by a
 * trailing-suffix call, and the frontend appends the interned undefined arm;
 * `rest` (always last) receives the surplus arguments packed into one array
 * literal at each call site. `arguments` is a hidden slot containing every
 * actual argument, including those bound to named parameters. */
export type ParamMode = "required" | "omittable" | "rest" | "dynRest" | "islandRest" | "arguments";

/** One parameter of a signature, as call sites and callee prologues see it.
 * `type` is the ABI type — what the emitted LLVM parameter carries: the
 * checker's `T | undefined` union for `x?: T`, a synthesized `T | undefined`
 * union for `x: T = e`, `T[]` for `...xs: T[]`, the plain declared type
 * otherwise. `bodyType` is present exactly for DEFAULTED program params:
 * the plain T the body sees after the prologue applies the default (see
 * declareParams). `callDefault` is the compile-time default value for a
 * table-backed builtin's omittable slot. */
export interface ParamShape {
  type: IrType;
  mode: ParamMode;
  bodyType?: IrType;
  callDefault?: IrExpr;
  /** An override that keeps its base's calling convention: the parameter as the override itself declares it (override-abi.ts). */
  own?: ParamShape;
  /** An override that names parameters where its base has a rest parameter: those, read from this slot's list. */
  spread?: readonly ParamShape[];
}

export interface FnSig {
  name: string;
  params: ParamShape[];
  /** Call-site result type — Promise<inner> for async functions, the
   * generator type for generator functions. */
  returnType: IrType;
  /** Async: the IrFunction's returnType is the promise's INNER type, or
   * the generator's TReturn when generator is also present. */
  isAsync?: boolean;
  /** Generator: the IrFunction's returnType is the TReturn channel; the
   * yield/next channels ride here (IrFunction.generator's exact shape). */
  generator?: { yieldT: IrType; nextT: IrType; resultType: IrType & { kind: "record" } };
}

/** The one func-type projection of completed parameter shapes. Typed rest
 * parameters keep their packed array as the trailing native ABI slot and
 * mark the value variadic so indirect call sites run completeArgs before
 * callValue. Dynamic rest remains the historical hidden ScrDyn slot, while
 * island rest spells its engine-array slot directly. */

/** A call's arguments on the checked-dynamic method path. The key a stdlib Map, Set, WeakMap or WeakSet stores or
 * looks up (the first argument of set, get, has, delete and add) keeps its referent: a snapshot of a record or array
 * is another key, and a weak collection refuses one outright (it has no lifetime to follow). The value a Map or
 * WeakMap's set stores keeps it too: a lookup hands back the stored value, and writes through it reach the original
 * (a snapshot also refuses a cycle, such as a packet in its owner's list). */
export function dynCallArgs(lowerer: Lowerer, call: ts.CallExpression): IrExpr[] {
  const slots = collectionSlotArgs(lowerer, call);
  return call.arguments.map((arg, i) => i < slots && !ts.isSpreadElement(arg)
    ? lowerer.lowerCollectionKey(arg, DYN, i === 0 ? "key" : "value") : lowerer.lowerExprExpecting(arg, DYN));
}

/** A stdlib Map, Set, WeakMap or WeakSet's set, get, has, delete or add: how many leading arguments are its slots
 * (the key; a map's set, the key and the value). */
function collectionSlotArgs(lowerer: Lowerer, call: ts.CallExpression): number {
  const access = call.expression;
  if (!ts.isPropertyAccessExpression(access) || !["set", "get", "has", "delete", "add"].includes(access.name.text)) return 0;
  const symbol = lowerer.typeOf(access.expression).getSymbol();
  if (!symbol || !["Map", "ReadonlyMap", "Set", "ReadonlySet", "WeakMap", "WeakSet"].includes(symbol.name) || !lowerer.isStdlibSymbol(symbol)) return 0;
  return access.name.text === "set" && (symbol.name === "Map" || symbol.name === "WeakMap") ? 2 : 1;
}

export function funcTypeFromParamShapes(
  shapes: readonly ParamShape[],
  ret: IrType,
): IrType & { kind: "func" } {
  const typedRest = shapes.some((shape) => shape.mode === "rest");
  const dynRest = shapes.some((shape) => shape.mode === "dynRest");
  const argumentsAll = shapes.some((shape) => shape.mode === "arguments");
  const islandRest = shapes.some((shape) => shape.mode === "islandRest");
  return {
    kind: "func",
    params: shapes.filter((shape) => shape.mode !== "dynRest" && shape.mode !== "arguments").map((shape) => shape.type),
    ret,
    ...(typedRest || dynRest || islandRest || argumentsAll ? { rest: true as const } : {}),
    ...(argumentsAll ? { argumentsAll: true as const } : {}),
    ...(typedRest || islandRest ? { restAbi: typedRest ? "typed" as const : "jsval" as const } : {}),
  };
}

/** Registers `const alias = overloadedDeclaration` as a compile-time
 * callable projection. The source function's one implementation ABI is
 * already collected in fnSigsBySymbol; each direct call still uses the
 * TS7-resolved overload result bridge. The alias owns no storage, and a
 * value read materializes the source function's interned closure, so JS
 * identity (`alias === source`) is preserved. */
export function registerOverloadedCallableAlias(
  lowerer: Lowerer,
  decl: ts.VariableDeclaration,
): boolean {
  if (!ts.isIdentifier(decl.name) || !decl.initializer) return false;
  let init: ts.Expression = decl.initializer;
  while (ts.isParenthesizedExpression(init)) init = init.expression;
  if (!ts.isIdentifier(init)) return false;
  const aliasType = lowerer.typeOf(decl.name);
  if (lowerer.checker.getCallSignatures(aliasType).length < 2) return false;
  const sourceSymbol = lowerer.resolveValueSymbol(init);
  if (!sourceSymbol) return false;
  const sourceProjection = lowerer.staticCallables.get(sourceSymbol);
  const signature = lowerer.fnSigsBySymbol.get(sourceSymbol) ??
    (sourceProjection?.kind === "declared-function" ? sourceProjection.signature : undefined);
  if (!signature) return false;
  const aliasSymbol = lowerer.checker.getSymbolAtLocation(decl.name);
  if (!aliasSymbol) return false;
  lowerer.staticCallables.set(aliasSymbol, { kind: "declared-function", signature });
  return true;
}

export function generatorMeta(
  lowerer: Lowerer,
  type: IrType & { kind: "generator" },
): NonNullable<IrFunction["generator"]> {
  const resultType = genResultRecord(type.yieldT, type.retT, lowerer.shapes, lowerer.unions);
  if (resultType === null) {
    throw new InternalCompilerError("lowerer bug: mapped generator without an IteratorResult record");
  }
  return { yieldT: type.yieldT, nextT: type.nextT, resultType };
}

/** Instantiation cap per generic CLASS (mapType's family fallback past it), and the same for a large program compiled with
 * experimentalTsUntyped (an event emitter with a type for each event). */
export const MAX_GENERIC_INSTANCES = 100;
export const MAX_GENERIC_INSTANCES_UNTYPED = 2000;

/** How deep a chain of instantiations may run: same-key recursion (`len<T>`
 * calling itself) converges, but POLYMORPHIC recursion (`f<T>` calling
 * `f<T[]>`, directly or through other generics) requests a new instance from
 * inside the last one forever. An instance requested while another instance's
 * body lowers is one link deeper; top-level demand starts at 0. The bound is on
 * the chain, not the count: a program with many distinct call sites (every
 * TEA program instantiating `only<Model, Msg>`) is not recursion. */
export const MAX_GENERIC_DEPTH = 100;

/** A per-function backstop well past any real program (the chain bound is the
 * semantic guard). */
export const MAX_GENERIC_FN_INSTANCES = 100_000;

/** The chain depth of an instance requested now. */
function demandDepth(lowerer: Lowerer): number {
  const current = lowerer.currentGenericInstance;
  return current === null ? 0 : (current.depth ?? 0) + 1;
}

/** A generic function-like declaration, collected instead of an FnSig —
 * top-level generic function declarations, class GENERIC METHODS (own type
 * parameters, instance and static), and object-literal generic methods.
 * The body is NOT lowered at collection: each call site's checker-resolved
 * signature (type arguments substituted) becomes an instantiation key, and
 * the body is lowered once per distinct key (monomorphization). */
export interface GenericFnInfo {
  decl: ts.FunctionDeclaration | ts.MethodDeclaration | ts.FunctionExpression | ts.ArrowFunction;
  /** Unqualified source name, for diagnostics. */
  baseName: string;
  /** Program-wide qualified name; an instance is named `<qualified>%<hash of its key>` (keyedHelperName: the same in
   * every program that reaches it; '%' cannot appear in a TS identifier, so instance names can never collide with user
   * functions). */
  qualifiedName: string;
  /** Declaration-order type parameter symbols. */
  typeParams: ts.Symbol[];
  /** Typed instances so far, other than those for numbers, texts and booleans (MANY_INSTANCES). */
  countedInstances?: number;
  /** Lazily computed (keyofConstrainedTypeParams): the type parameters
   * declared `K extends keyof …`. Their bound LITERAL keys are semantic —
   * the body's `o[k]` reads the named field — so instances key on the
   * literal (no cross-literal sharing) and keep the checker types
   * (tsBindings) the body resolves through. */
  keyofTps?: Set<ts.Symbol>;
  /** Instantiation key (comma-joined typeKeys of the mapped param types +
   * `=>` + return typeKey) → instance. Key identity IS signature identity:
   * two call sites whose inferred types map to the same IR types share one
   * native function. */
  instances: Map<string, GenericInstance>;
  /** CLASS-member generic methods: the declaring ClassInfo and flavor.
   * Instance methods take `this` (object:<declarer>) as param 0 and lower
   * under the declarer's instantiation bindings (generic-class receivers)
   * MERGED with the method instantiation's own; statics lower as plain
   * module functions with an exact receiver or the this/super fence. Absent for
   * top-level functions and object-literal methods. */
  member?: { cls: ClassInfo; kind: "method" | "static" };
  /** Direct static calls specialize lexical this for the proven receiver. */
  staticReceiver?: ClassInfo;
  receiverSpecializations?: Map<string, GenericFnInfo>;
  /** Object-literal generic methods (`{ m<T>(x: T) {...} }` and generic
   * arrow/function-expression properties): lowered as plain module
   * functions — `this` inside is fenced (rejectThisInObjectMethod) and the
   * defining literal must sit at module scope (no enclosing frame to
   * capture). */
  objectLiteral?: true;
  /** IMPLICIT-ANY monomorphization (npm-static JS): parallel to
   * decl.parameters — the param's own symbol when the slot is a BINDABLE
   * implicit-any parameter (untyped, identifier-named, never written in
   * the body), null for typed or unbindable slots. Present ⇔ this info
   * monomorphizes over its implicit-any params instead of declared type
   * parameters (typeParams stays empty): each call site's WIDENED argument
   * checker types key an instantiation, exactly the generic machinery —
   * the untyped params ARE the type parameters (see implicitCallInstance). */
  implicitParams?: (ts.Symbol | null)[];
}

export interface GenericInstance {
  name: string;
  /** 0 for the first instance of a base function — the only one whose
   * statements count toward coverage stats (re-instantiations re-visit the
   * same source lines). */
  ordinal: number;
  params: ParamShape[];
  returnType: IrType;
  /** Type-parameter symbol → concrete IR type, consulted by mapType (via
   * typeParamResolver) while the instance body lowers. */
  bindings: Map<ts.Symbol, IrType>;
  /** Call-keyed instances: type-parameter symbol → the bound CHECKER type
   * (pre-widening), consulted while the body lowers where the IrType
   * binding has already lost what the body needs — `T[K]` and `o[k]` reads
   * whose K is bound to one literal key (typeParamTsBindings). */
  tsBindings?: Map<ts.Symbol, ts.Type>;
  /** Rendered type arguments ("<number, string>") for diagnostics. */
  typeArgsText: string;
  /** Links in the instantiation chain that requested this instance (0: top-level demand). */
  depth?: number;
  /** Header mode (object units): only header bodies requested it so far, so it lowers as a header too. A later
   * request from the object's own code clears it (and re-lowers a stubbed instance in full). */
  headerOnly?: boolean;
  /** Implicit instances only: param symbol → the call site's (widened)
   * checker type, consulted by the Lowerer's typeOf while this instance's
   * body lowers (the implicit twin of `bindings`). */
  implicitArgTypes?: Map<ts.Symbol, ts.Type>;
  /** Implicit instances only: eager-lowering lifecycle. "lowering" while
   * the body builds (a re-demand is same-key recursion: the caller uses
   * the PINNED fallback returnType and returnPinned locks it); "done" once
   * returnType holds the inferred (or pinned) truth. */
  implicitState?: "lowering" | "done" | "failed";
  /** Same-key recursion observed the fallback return type mid-lowering, so
   * the ABI is locked to it — the return post-pass coerces every return
   * value to the pinned type instead of adopting the inferred one. */
  returnPinned?: boolean;
  /** Implicit instances only: the declared return did not map (the
   * any-params poisoned it) — the body lowers in return-INFERENCE mode
   * (returnType holds the DYN recursion pin until the post-pass settles). */
  implicitInferReturn?: true;
  /** The all-dyn instance callers take in place of this one (untypedInstanceInstead). */
  untypedInstead?: GenericInstance;
}

/** One parameter's ParamShape — the shared signature-shaped collection
   * point for function declarations, methods, constructors, and lambdas
   * (generic declarations defer to their call sites, where the resolved
   * types exist; see lowerGenericCall).
   *
   * - `x?: T`: the checker already types the param `T | undefined` under
   *   strictNullChecks, so the ABI type IS that union and the body narrows
   *   with `!== undefined` like any union local.
   * - `x: T = e`: the ABI type is a synthesized `T | undefined` union (the
   *   caller may omit the arg or pass undefined — both trigger the default,
   *   JS-exact); the body sees plain T through the two-local prologue
   *   (declareParams). A single-arm T narrows in the prologue; a UNION T
   *   re-tags through the interned retag helper (the undefined arm is the
   *   one stranded case, unreachable from the else-branch by construction).
   * - `...xs: T[]`: the ABI type is the array; call sites pack the surplus.
   */
  export function paramShape(lowerer: Lowerer, param: ts.ParameterDeclaration): ParamShape {
    // A checked-JSDoc typed clone's trusted parameter: its JSDoc type, which the entry check or the caller proved.
    if (checkedJsdocTrustedParam(param)) return { type: checkedJsdocClassParamType(lowerer, param) ?? lowerer.irTypeOf(param.name), mode: "required" };
    if (isJsSourceFile(param.getSourceFile()) && ts.isSetAccessorDeclaration(param.parent)) return { type: DYN, mode: "required" };
    if (isJsSourceFile(param.getSourceFile()) && ts.isConstructorDeclaration(param.parent) && !param.dotDotDotToken) {
      // Reflective JavaScript construction can supply values outside the
      // constructor's documented usual types. Retain the actual arguments
      // and apply checked conversions only at operations that need them.
      return param.initializer ? { type: DYN, mode: "omittable", bodyType: DYN }
        : { type: DYN, mode: param.questionToken ? "omittable" : "required" };
    }
    // A then-handler receiving a dynamic import's namespace (markModuleNsHandlerParams), in TypeScript or JavaScript.
    const moduleNs = lowerer.moduleNsParamOverrides.get(param);
    if (moduleNs !== undefined) {
      return { type: moduleNs, mode: param.questionToken ? "omittable" : "required" };
    }
    const executor = param.parent;
    const construction = executor?.parent;
    const nativeExecutor = executor && (ts.isArrowFunction(executor) || ts.isFunctionExpression(executor)) && ts.isNewExpression(construction) &&
      construction.arguments?.[0] === executor && !(browserTarget() && llvmLaneTarget() && nativeAnyEnabled()) && lowerer.isStdlibGlobal(construction.expression, "Promise");
    if (!nativeExecutor && isJsSourceFile(param.getSourceFile()) && (!param.type || jsTypeIsDescription(param)) && !param.dotDotDotToken && !ts.isSetAccessorDeclaration(param.parent) &&
        !jsDocTagged(/@(?:param|type)\b/, param.getSourceFile().text.slice(param.parent?.pos ?? param.pos, param.getStart()))) {
      return param.initializer ? { type: DYN, mode: "omittable", bodyType: DYN } : { type: DYN, mode: "required" };
    }
    if (param.initializer && isJsSourceFile(param.getSourceFile()) && (!param.type || jsTypeIsDescription(param)) &&
        !jsDocTagged(/@(?:param|type)\b/, param.getSourceFile().text.slice(param.parent?.pos ?? param.pos, param.getStart()))) {
      return { type: DYN, mode: "omittable", bodyType: DYN };
    }
    // Every mode: a JSDoc number parameter some JavaScript call passes a value untyped arithmetic produced, which may be
    // a BigInt, holds what it is given (js-number-taint.ts; the callable value's type takes the same rule).
    // (A JavaScript parameter's `type` is its JSDoc type, reparsed.)
    if (isJsSourceFile(param.getSourceFile()) && !param.dotDotDotToken && numberTaintFor(lowerer.checker).paramMaybe(param)) {
      return param.initializer ? { type: DYN, mode: "omittable", bodyType: DYN } : { type: DYN, mode: "required" };
    }
    // Inferred JS array patterns describe the bindings, not an exact tuple
    // contract. Consume the actual iterable, including surplus elements.
    if (ts.isArrayBindingPattern(param.name) && isJsSourceFile(param.getSourceFile()) && (!param.type || jsTypeIsDescription(param)) &&
        !jsDocTagged(/@(?:param|type)\b/, param.getSourceFile().text.slice(param.parent?.pos ?? param.pos, param.getStart()))) {
      if (param.dotDotDotToken) return { type: DYN, mode: "dynRest" };
      return param.initializer ? { type: DYN, mode: "omittable", bodyType: DYN } : { type: DYN, mode: "required" };
    }
    if (lowerer.checkedCallbackParams.has(param)) {
      if (param.dotDotDotToken) return { type: DYN, mode: "dynRest" };
      return param.initializer
        ? { type: DYN, mode: "omittable", bodyType: DYN }
        : { type: DYN, mode: "required" };
    }
    // Island-handle params (a then-handler receiving a dynamic import's
    // namespace handle — markJsvalHandlerParams): jsval, whatever the
    // contextual type spelled.
    if (ts.isIdentifier(param.name) && lowerer.jsvalParamOverrides.has(param)) {
      return { type: JSVAL, mode: param.questionToken ? "omittable" : "required" };
    }
    if (!ts.isIdentifier(param.name)) {
      // A destructuring pattern parameter — `([label, value]) => ...`,
      // `({ x }) => ...`. The ABI slot carries the SOURCE value (the
      // tuple/array/record itself); the callee prologue desugars the reads
      // through the declaration-destructuring machinery (declareParams →
      // lowerBindingPattern), so the fences inside patterns (computed
      // keys, class-instance sources, union sources) are the declaration
      // fences verbatim. A rest parameter bound to a pattern would need
      // the packing machinery on top — fenced.
      if (param.questionToken) {
        lowerer.unsupported("SC1031", param, "optional destructuring pattern parameters");
      }
      if (param.dotDotDotToken) {
        // A REST parameter bound to a pattern (`(...[[k1, v1]]: [string,
        // number][])`): the ABI packs the surplus arguments into one
        // array exactly like an identifier rest param; the prologue then
        // destructures the packed array through the declaration
        // machinery (declareParams → lowerBindingPattern).
        const type = lowerer.irTypeOf(param.name);
        const tupleRest = type.kind === "record" && lowerer.shapes.get(type.shapeId)?.tuple === true;
        if (type.kind !== "array" && !tupleRest) lowerer.badType(param.name, lowerer.typeOf(param.name));
        return { type, mode: "rest" };
      }
      if (param.initializer) {
        // A WHOLE-PATTERN default (`({ x } = { x: 1 }) => ...`): the ABI
        // slot arms the pattern's type with undefined, exactly the
        // identifier-param default below; the callee prologue picks the
        // default when the argument was omitted or undefined, then the
        // pattern destructures the picked value (declareParams).
        const raw = lowerer.irTypeOf(param.name);
        return defaultParameterShape(lowerer, param, raw);
      }
      return { type: lowerer.runtimeOptionalBindingType(param.name, lowerer.irTypeOf(param.name)), mode: "required" };
    }
    if (param.dotDotDotToken) {
      // A JS rest param with no static element type (`(...args)` — any[]):
      // the VARIADIC dyn form. The lifted function takes one trailing dyn
      // ARRAY param the dyn call thunk fills with the call's surplus
      // arguments; the binding is that array (dynRest — funcType marks
      // `rest`, and the value only ever calls through the boxed thunk).
      if (isJsSourceFile(param.getSourceFile())) {
        const restMapped = lowerer.mapTypeOf(lowerer.typeOf(param.name));
        // `any[]` under --dynamic maps to an island-element array — that
        // is inference residue, not element information; the binding is
        // the ENGINE's own arguments array (an island handle) and the
        // value crosses as a REST host function (the withPlugins
        // `async (...args) =>` shape). Static builds keep the variadic
        // dyn form for every unmappable JS rest.
        if (restMapped?.kind === "array" && restMapped.elem.kind === "jsval" && lowerer.dynamic) {
          // Native dyn: the surplus arguments are a compiled dyn array.
          return nativeDyn() ? { type: DYN, mode: "dynRest" } : { type: JSVAL, mode: "islandRest" };
        }
        if (restMapped?.kind !== "array") {
          return { type: DYN, mode: "dynRest" };
        }
        // The JavaScript boundary rule: a JSDoc rest type is a description; the binding is the surplus arguments.
        if (jsTypeIsDescription(param)) return { type: DYN, mode: "dynRest" };
      }
      // A TypeScript rest parameter annotated `any` (`...args: any`, legal: any is assignable to the rest array): the same
      // variadic dyn form as an unannotated JS rest — the binding is the surplus arguments as a dyn array.
      if (nativeDyn() && !isJsSourceFile(param.getSourceFile()) && (lowerer.typeOf(param.name).flags & ts.TypeFlags.Any) !== 0) {
        return { type: DYN, mode: "dynRest" };
      }
      if (isPackedRest(param)) return packedRest(lowerer, param);
      const type = lowerer.runtimeOptionalBindingType(param.name, lowerer.irTypeOf(param.name));
      // Tuple-typed rest params don't map to an array; generic rest is the
      // generic path's business. Anything non-array here is unmappable.
      // `...args: unknown[]` / `any[]`: the array of dynamic values is the native dyn array itself — the variadic dyn form.
      // So is a JSDoc list (`@param {...number} params`) whose binding is untyped.
      if (type.kind === "dyn" && nativeDyn()) return { type: DYN, mode: "dynRest" };
      // Browser target: a rest array whose elements absorb it into a page value (`...inputs: (string | Record<string,
      // any>)[]`, clsx's ClassValue): the binding is the page's own array of the surplus arguments (the island pack).
      // Native dyn only: the engine lane has no iteration of a page value yet.
      if (type.kind === "jsval" && browserTarget() && nativeDyn()) return { type: JSVAL, mode: "islandRest" };
      if (type.kind !== "array") lowerer.badType(param.name, lowerer.typeOf(param.name));
      return { type, mode: "rest" };
    }
    if (param.initializer) {
      const raw = lowerer.irTypeOf(param.name);
      // An optional JS array parameter is a live caller-owned buffer,
      // including typed arrays passed through checked callbacks. Extracting
      // a native array here would copy it and discard element writes.
      if (isJsSourceFile(param.getSourceFile()) && !param.type &&
          (raw.kind === "array" || raw.kind === "union" && lowerer.unions.get(raw.unionId)?.arms.some((arm) => arm.kind === "array"))) {
        return { type: DYN, mode: "omittable", bodyType: DYN };
      }
      return defaultParameterShape(lowerer, param, raw);
    }
    let type = lowerer.runtimeOptionalBindingType(param.name, lowerer.irTypeOf(param.name));
    const body = param.parent?.body;
    if (isJsSourceFile(param.getSourceFile()) && body &&
        type.kind !== "dyn" && type.kind !== "jsval") {
      const symbol = lowerer.checker.getSymbolAtLocation(param.name);
      let acceptsUndefined = false;
      ts.walkPreorder(body, (node) => {
        if (acceptsUndefined || !ts.isBinaryExpression(node)) return;
        const op = node.operatorToken.kind;
        if (op !== ts.SyntaxKind.EqualsEqualsEqualsToken && op !== ts.SyntaxKind.ExclamationEqualsEqualsToken &&
            op !== ts.SyntaxKind.EqualsEqualsToken && op !== ts.SyntaxKind.ExclamationEqualsToken) return;
        const checks = (value: ts.Expression, absent: ts.Expression): boolean =>
          ts.isIdentifier(value) && ts.isIdentifier(absent) && absent.text === "undefined" &&
          (lowerer.typeOf(absent).flags & ts.TypeFlags.Undefined) !== 0 &&
          lowerer.checker.getSymbolAtLocation(value) === symbol;
        acceptsUndefined = checks(node.left, node.right) || checks(node.right, node.left);
      });
      // A JavaScript body that handles an absent argument defines a wider
      // contract than its JSDoc's usual value. Checked callers must deliver
      // undefined to that branch rather than reject it at the ABI boundary.
      if (acceptsUndefined) type = lowerer.promoteRuntimeOptionalParameter(param.name, type);
    }
    if (type.kind === "void") {
      // Under the untyped fallback a TypeScript void parameter keeps what it is given, as in JavaScript and as a void
      // parameter of a function type does (type-mapper): `run(editor, args: T)` with T = void, which untyped code calls
      // with `payload || {}`.
      const unit = !isJsSourceFile(param.getSourceFile()) && !tsUntyped() && isUnitOnlyTsType(lowerer.typeOf(param.name), lowerer.typeParamResolver);
      return { type: unit ? unitOnlyUnion(lowerer.unions) : DYN, mode: param.questionToken ? "omittable" : "required" };
    }
    if (param.questionToken && !lowerer.bareUndefinedArmedUnion(type) && type.kind !== "dyn" && type.kind !== "jsval" && !unfinished(lowerer, type)) {
      // `x?: unknown` where unknown came from an annotation: undefined is
      // absorbed into the hole type, so no undefined ARM exists — but a
      // checked-dynamic slot holds the dyn undefined directly (`bar?: any`
      // — an omitted call passes it, undefinedArgFor), and an island slot
      // the engine's own undefined likewise (`options?: [string?]` — an
      // optional-tuple param, jsval-mapped), so dyn and jsval params stay
      // omittable.
      lowerer.unsupported("SC1090", param, `optional parameters of type '${lowerer.fmt(type)}'`);
    }
    return { type, mode: param.questionToken ? "omittable" : "required" };
  }

/** Under the untyped fallback a rest parameter that isn't written as a list (`...args: Parameters<T>`, `...args: [a: A, b?: B]`,
   * `...args: TS`) is the surplus arguments, as `...args: any` is: what a tuple holds depends on the call. */
  function isPackedRest(param: ts.ParameterDeclaration): boolean {
    let type = param.type;
    if (!param.dotDotDotToken || !tsUntyped() || !type || isJsSourceFile(param.getSourceFile()) || !ts.isIdentifier(param.name)) return false;
    if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.ReadonlyKeyword) type = type.type;
    return !(ts.isArrayTypeNode(type) || ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && (type.typeName.text === "Array" || type.typeName.text === "ReadonlyArray"));
  }
  function packedRest(lowerer: Lowerer, param: ts.ParameterDeclaration): ParamShape {
    untypedVariablesOf(lowerer).add(lowerer.checker.getSymbolAtLocation(param.name)!);
    return { type: DYN, mode: "dynRest" };
  }

/** ParamShapes for a whole parameter list. */
/** A `this` PARAMETER declaration (`function f(this: void, x: {}) ...`)
   * — type-world only: tsc types the receiver with it, callers never pass
   * it, and signature.getParameters() excludes it. The syntactic walks
   * (paramShapes, declareParams) skip it with this predicate so ABI slots
   * and call completion stay aligned with what JS actually passes. */
  export function isThisParameter(param: ts.ParameterDeclaration): boolean {
    return ts.isIdentifier(param.name) && param.name.text === "this";
  }

/** `x?: Disposable | undefined` while that union is being mapped: one of its classes has this parameter. */
  const unfinished = (lowerer: Lowerer, type: IrType): boolean => tsUntyped() && type.kind === "union" && lowerer.unions.get(type.unionId)?.arms.length === 0;

  export function paramShapes(
    lowerer: Lowerer,
    params: readonly ts.ParameterDeclaration[],
    signature?: ts.Signature,
    blameOf?: (param: ts.ParameterDeclaration, index: number) => ts.Node,
  ): ParamShape[] {
    params = params.filter((p) => !isThisParameter(p));
    if (!signature) return params.map((param) => lowerer.paramShape(param));
    const symbols = signature.getParameters();
    return params.map((declParam, i) => {
      if (isPackedRest(declParam)) return packedRest(lowerer, declParam);
      const symbol = symbols[i];
      const tsType = symbol ? lowerer.checker.getTypeOfSymbol(symbol) : lowerer.typeOf(declParam.name);
      const declared = jsOpenObjectType(declParam, lowerer.runtimeOptionalBindingType(
        declParam.name,
        lowerer.mapTypeOf(tsType) ?? lowerer.irTypeOf(declParam.name),
      ), lowerer.shapes, lowerer.unions);
      const mapped = declared && tsUntyped() ? withHeldUnits(lowerer, declParam.name, declared) : declared;
      if (declParam.dotDotDotToken && nativeDyn() && !isJsSourceFile(declParam.getSourceFile()) &&
          ((tsType.flags & ts.TypeFlags.Any) !== 0 || mapped?.kind === "dyn")) {
        // `...args: unknown[]` (or `any[]`, `any`) in an instance: the variadic dyn form, as paramShape gives the
        // declaration itself.
        return { type: DYN, mode: "dynRest" };
      }
      if (!mapped || mapped.kind === "void") lowerer.badType(blameOf?.(declParam, i) ?? declParam.name, tsType);
      if (declParam.dotDotDotToken) {
        if (mapped.kind !== "array") lowerer.badType(blameOf?.(declParam, i) ?? declParam.name, tsType);
        return { type: mapped, mode: "rest" };
      }
      if (declParam.initializer) return defaultParameterShape(lowerer, declParam, mapped);
      // A checked-dynamic or island slot holds undefined itself (paramShape's rule): `@param {T} [component]` instantiated
      // with an unknown T.
      if (declParam.questionToken && !lowerer.bareUndefinedArmedUnion(mapped) && mapped.kind !== "dyn" && mapped.kind !== "jsval" && !unfinished(lowerer, mapped)) {
        lowerer.unsupported("SC1090", declParam, `optional parameters of type '${lowerer.fmt(mapped)}'`);
      }
      return { type: mapped, mode: declParam.questionToken ? "omittable" : "required" };
    });
  }

/** A default expression may itself yield undefined. Keep that arm in the
 * body and parameter-property storage, including for literal `undefined`
 * and void expressions: the general type mapper represents those as VOID,
 * so checking only a mapped undefinedT silently erased a valid value.
 * Shared by declared and instantiated signatures, including destructuring. */
function defaultParameterShape(lowerer: Lowerer, param: ts.ParameterDeclaration, raw: IrType): ParamShape {
  if (raw.kind === "dyn" || raw.kind === "jsval") {
    return { type: raw, mode: "omittable", bodyType: raw };
  }
  if (lowerer.bareUndefinedArmedUnion(raw) && param.initializer) {
    const initializer = lowerer.typeOf(param.initializer);
    const parts = initializer.isUnionType() ? ts.constituentTypes(initializer) : [initializer];
    if (parts.some((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0)) {
      return { type: raw, mode: "omittable", bodyType: raw };
    }
  }
  const bodyType = lowerer.stripUndefinedArm(raw);
  lowerer.checkDefaultParamBodyType(param, bodyType);
  const abi = bodyType.kind === "union" ? lowerer.withUndefinedArmOf(bodyType) : lowerer.withUndefinedArm(bodyType);
  if (!abi) lowerer.badType(param.name, lowerer.typeOf(param.name));
  return { type: abi, mode: "omittable", bodyType };
}

/** The fences on a defaulted parameter's body type: it becomes the value
   * arm of the synthesized `T | undefined` ABI union, so it must be a valid
   * single arm. Functions, Maps and Sets are valid: the ABI union's test is
   * the prologue's own undefined-tag check (never a user narrowing, which
   * is what keeps containers out of unions with data siblings), so `runner: Runner =
   * defaultRunner` and `skip: Set<string> = new Set()` arm like any ref
   * kind — the nullable-callback union shape, built by the compiler. */
  export function checkDefaultParamBodyType(lowerer: Lowerer, param: ts.ParameterDeclaration, bodyType: IrType): void {
    if (
      bodyType.kind === "void" ||
      bodyType.kind === "regex" ||
      bodyType.kind === "date" ||
      bodyType.kind === "dyn" ||
      bodyType.kind === "jsval" ||
      isUnitType(bodyType)
    ) {
      lowerer.unsupported(
        "SC1090",
        param,
        `parameter default values on '${lowerer.fmt(bodyType)}'-typed parameters`,
      );
    }
  }

/** CALL-SITE COMPLETION — the frontend half of the one-signature contract
   * (docs/ir.md): every call lowers to exactly the callee's full ABI
   * parameter list, so backends and the validator stay count-exact and no
   * runtime arity machinery exists. Omitted trailing args for omittable
   * params become the interned undefined arm (which is also what an
   * explicitly-passed `undefined` wraps to — both trigger a default, JS-
   * exact); a rest param packs the surplus args (possibly zero) into one
   * array literal, evaluated in source order at the call site. */
  function fixedTupleSpreadInfo(
    lowerer: Lowerer,
    node: ts.Expression,
  ): { type: IrType & { kind: "record" }; fields: { name: string; type: IrType }[] } | null {
    const type = lowerer.mapTypeOf(lowerer.typeOf(node));
    if (type?.kind !== "record") return null;
    const shape = lowerer.shapes.get(type.shapeId);
    if (!shape?.tuple || shape.fields.length === 0) return null;
    return {
      type,
      fields: [...shape.fields].sort((a, b) => Number(a.name) - Number(b.name)),
    };
  }

  export function completeArgs(lowerer: Lowerer, argNodes: readonly ts.Expression[],
    shapes: readonly ParamShape[],
    loc: SrcLoc,
    blame: ts.Node,
    /** Pre-lowered values virtually PREPENDED to the argument list — the
     * tagged-template strings object, which has no ts.Expression to lower
     * (lowerTaggedTemplate builds it). Each rides the same slot-directed
     * coercion an ordinary argument gets (coerceInto against its shape,
     * DYN conversion in a dyn rest, element coercion in a typed rest). */
    leading?: readonly IrExpr[],): IrExpr[] {
    // Conversion eligibility can traverse the whole recursive parameter
    // graph. Ordinary calls and fixed tuples never need that analysis.
    if (argNodes.some((arg) => ts.isSpreadElement(arg) && !fixedTupleSpreadInfo(lowerer, arg.expression)) &&
        canCompleteRuntimeSpread(lowerer, shapes)) {
      // Runtime-length spreads determine the complete argument list before
      // any parameter default runs. Build it once in source order, then
      // extract the fixed native ABI slots; missing elements are undefined.
      const pack = lowerer.declareHiddenLocal("%spreadArgs", DYN);
      const ref = (): IrExpr => ({ kind: "varRef", localId: pack.id, type: DYN, loc });
      const stmts: IrStmt[] = [{ kind: "varDecl", localId: pack.id, init: { kind: "dynArrLit", elems: [], type: DYN, loc }, loc }];
      const push = (value: IrExpr, fn: "dyn.packPush" | "dyn.packPushSpreadIter") => {
        stmts.push({ kind: "exprStmt", expr: { kind: "libCall", fn, args: [ref(), value], type: VOID, loc: value.loc }, loc: value.loc });
      };
      for (const value of leading ?? []) push(lowerer.coerceInto(blame, value, DYN), "dyn.packPush");
      const spreads = argNodes.filter(ts.isSpreadElement).length;
      argNodes.forEach((arg, index) => {
        if (!ts.isSpreadElement(arg)) {
          push(lowerer.lowerExprExpecting(arg, DYN), "dyn.packPush");
          return;
        }
        let value = lowerer.lowerExpr(arg.expression);
        if (value.type.kind === "set") {
          value = { kind: "setIntrinsic", method: "toArray", receiver: value, args: [], type: arrayOf(value.type.elem), loc: value.loc };
        } else if (value.type.kind === "object") {
          value = lowerer.classIteratorDrainCall(value, locOf(arg)) ?? value;
        }
        if (value.type.kind === "array") {
          // Argument iteration materializes holes as present undefined
          // before conversion to the dense checked-dynamic argument pack.
          value = { kind: "arrayLit", elems: [value], spreads: [0], type: value.type, loc: value.loc };
        }
        value = checkedIterableSpread(lowerer, value, arg.expression.getText(), loc);
        if (spreads === 1 && index === argNodes.length - 1) {
          stmts.push({ kind: "exprStmt", expr: {
            kind: "libCall", fn: "dyn.packPushSpread", args: [ref(), value, { kind: "strLit", value: arg.expression.getText(), type: STRING, loc }], type: VOID, loc,
          }, loc });
        } else push(value, "dyn.packPushSpreadIter");
      });
      const args = shapes.map((shape, index): IrExpr => {
        if (shape.mode === "arguments") return ref();
        const value: IrExpr = shape.mode === "rest" || shape.mode === "dynRest"
          ? { kind: "dynInvoke", recv: ref(), method: "slice", calleeName: "arguments.slice", args: [{ kind: "dynFrom", value: { kind: "numLit", value: index, type: F64, loc }, type: DYN, loc }], type: DYN, loc }
          : { kind: "dynKeyGet", value: ref(), key: { kind: "strLit", value: String(index), type: STRING, loc }, type: DYN, loc };
        return lowerer.coerceInto(blame, value, shape.type);
      });
      // Every supported form has at least one native slot to carry the
      // evaluation prefix, including calls whose only slot is their rest.
      args[0] = { kind: "seqExpr", stmts, result: args[0]!, type: args[0]!.type, loc };
      return args;
    }
    type ArgSource = ts.Expression | { ir: IrExpr };
    const isIr = (s: ArgSource | undefined): s is { ir: IrExpr } =>
      s !== undefined && !(s instanceof AstNode);
    const sources: ArgSource[] = leading?.map((ir) => ({ ir })) ?? [];
    for (const arg of argNodes) {
      if (!ts.isSpreadElement(arg)) {
        sources.push(arg);
        continue;
      }
      const tuple = fixedTupleSpreadInfo(lowerer, arg.expression);
      if (!tuple) {
        sources.push(arg);
        continue;
      }
      // A fixed tuple has a compile-time argument count, so flatten it into
      // the callee's ordinary positional ABI. The operand itself still
      // evaluates exactly once and at the spread's source-order position:
      // the first extracted field carries a seqExpr that initializes one
      // hidden tuple local, and every later field reads that same local.
      // Tuple fields are owned reads, so the call receives the same +1
      // values as separately written arguments while the saved tuple stays
      // alive through the call.
      const spreadLoc = locOf(arg);
      const value = lowerer.coerceInto(
        arg.expression,
        lowerer.lowerExpr(arg.expression),
        tuple.type,
      );
      const saved = lowerer.declareHiddenLocal("%callSpread", tuple.type);
      const savedRef = (): IrExpr => ({
        kind: "varRef",
        localId: saved.id,
        type: tuple.type,
        loc: spreadLoc,
      });
      tuple.fields.forEach((field, i) => {
        const read: IrExpr = {
          kind: "recordGet",
          obj: savedRef(),
          shapeId: tuple.type.shapeId,
          field: field.name,
          type: field.type,
          loc: spreadLoc,
        };
        sources.push({
          ir: i === 0
            ? {
                kind: "seqExpr",
                stmts: [{ kind: "varDecl", localId: saved.id, init: value, loc: spreadLoc }],
                result: read,
                type: field.type,
                loc: spreadLoc,
              }
            : read,
        });
      });
    }
    const restAt = shapes.findIndex((s) => s.mode === "rest" || s.mode === "dynRest" || s.mode === "islandRest" || s.mode === "arguments");
    const positional = restAt >= 0 ? shapes.slice(0, restAt) : [...shapes];
    if (restAt >= 0 && shapes[restAt]!.mode === "arguments") {
      // JS `arguments` contains every supplied value, including fixed
      // parameters. Store each call expression once, in source order, so
      // both the native parameter slots and the full array read it.
      const stmts: IrStmt[] = [];
      const passed: IrExpr[] = sources.map((source, i) => {
        if (!isIr(source) && ts.isSpreadElement(source)) {
          lowerer.unsupported("SC1090", source, "spread arguments into fixed parameter positions (a spread can only fill a rest parameter)");
        }
        const slotType = i < restAt ? positional[i]!.type : DYN;
        let value: IrExpr;
        if (isIr(source)) {
          let ir = source.ir;
          // Tuple-spread storage also feeds later arguments. Declare it in
          // this shared sequence, not inside one argument's initializer,
          // whose statement frame ends before the next field is read.
          if (ir.kind === "seqExpr") {
            stmts.push(...ir.stmts);
            ir = ir.result;
          }
          value = lowerer.coerceInto(blame, ir, slotType);
        } else value = lowerer.lowerExprExpecting(source, slotType);
        const saved = lowerer.declareHiddenLocal("%callArg", slotType);
        stmts.push({ kind: "varDecl", localId: saved.id, init: value, loc: value.loc });
        return { kind: "varRef", localId: saved.id, type: slotType, loc: value.loc };
      });
      const fixed = positional.map((shape, i): IrExpr => {
        if (i < passed.length) return passed[i]!;
        if (shape.mode === "omittable" || lowerer.bareUndefinedArmedUnion(shape.type)) return shape.callDefault ?? lowerer.undefinedArgFor(shape.type, loc, blame);
        if (shape.type.kind === "dyn") return { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc };
        lowerer.unsupported("SC1090", blame, "this call form");
      });
      const elems = passed.map((value) => lowerer.coerceInto(blame, value, DYN));
      const full: IrExpr = { kind: "dynArrLit", elems, type: DYN, loc };
      const out = [...fixed, full];
      if (stmts.length > 0) {
        out[0] = { kind: "seqExpr", stmts, result: out[0]!, type: out[0]!.type, loc };
      }
      return out;
    }
    const out: IrExpr[] = positional.map((shape, i) => {
      const src = sources[i];
      if (isIr(src)) return lowerer.coerceInto(blame, src.ir, shape.type);
      const arg = src;
      if (arg && ts.isSpreadElement(arg)) {
        // A spread landing on FIXED parameter positions would need the
        // array's length to decide arity at runtime — the compile-time
        // completion has no home for that. Spreads fill REST slots only.
        lowerer.unsupported(
          "SC1090",
          arg,
          "spread arguments into fixed parameter positions (a spread can only fill a rest parameter)",
        );
      }
      if (arg) {
        let operand = arg;
        while (ts.isParenthesizedExpression(operand)) operand = operand.expression;
        if (ts.isVoidExpression(operand)) {
          const absent = omittedArgFor(lowerer, shape.type, loc);
          const effect = lowerStaticallyUndefinedArgument(lowerer, operand);
          if (absent && effect) return defaultAfterUndefined(effect, absent);
        }
        return lowerer.lowerExprExpecting(arg, shape.type);
      }
      if (shape.mode !== "omittable" && !lowerer.bareUndefinedArmedUnion(shape.type)) {
        // A missing argument for a CHECKED-DYNAMIC param (an implicit-any
        // JS signature called short — `mustCall(fn)` with `expected`
        // omitted): JS fills undefined, and the dyn slot holds exactly
        // that — the undefined dyn value. tsc's arity families don't gate
        // .js builds (SEMANTICS.md 116), so the completion lands here.
        if (shape.type.kind === "dyn") {
          return { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc };
        }
        // tsc's arity checking admits omitting only the omittable suffix, or
        // what an override ignores (unreadArgument); anything else is a call
        // form we don't model — defensive.
        lowerer.unsupported("SC1090", blame, isJsSourceFile(blame.getSourceFile()) ? "this call form"
          : `calls that leave out the '${lowerer.fmt(shape.type)}' argument of the method this one overrides (declare the parameter in the override and pass it)`);
      }
      if (shape.callDefault) return shape.callDefault;
      return lowerer.undefinedArgFor(shape.type, loc, blame);
    });
    if (restAt >= 0 && shapes[restAt]!.mode === "islandRest") {
      // The ISLAND variadic pack: surplus arguments marshal into one
      // fresh ENGINE array — exactly what the REST host-call adapter
      // hands the closure for indirect calls.
      const elems = sources.slice(restAt).map((a): IrExpr => {
        if (isIr(a)) return lowerer.coerceInto(blame, a.ir, JSVAL);
        if (ts.isSpreadElement(a)) {
          lowerer.unsupported("SC1090", a, "spread arguments into an island rest parameter");
        }
        return lowerer.lowerExprExpecting(a, JSVAL);
      });
      out.push({ kind: "jsOp", op: "arrLit", args: elems, type: JSVAL, loc });
    } else if (restAt >= 0 && shapes[restAt]!.mode === "dynRest") {
      // The VARIADIC dyn pack (a JS `...args` with no static element
      // type, or the synthetic `arguments` slot): surplus arguments
      // convert through the dyn boundary into one fresh dyn array —
      // exactly what the boxed call thunk builds for indirect calls.
      const elems = sources.slice(restAt).map((a): IrExpr => {
        if (isIr(a)) return lowerer.coerceInto(blame, a.ir, DYN);
        if (ts.isSpreadElement(a)) {
          lowerer.unsupported("SC1090", a, "spread arguments into a dynamic rest parameter");
        }
        return lowerer.lowerExprExpecting(a, DYN);
      });
      out.push({ kind: "dynArrLit", elems, type: DYN, loc });
    } else if (restAt >= 0) {
      const restType = shapes[restAt]!.type;
      // A TUPLE-typed rest (`(...[x, y]: [number, number])` — the pattern
      // rest form): tsc pins the call to exactly the tuple's arity, so
      // the pack is a positional record literal. Spreads stay fenced —
      // their length is a runtime fact the fixed shape cannot take.
      if (restType.kind === "record") {
        const tupleShape = lowerer.shapes.get(restType.shapeId);
        if (tupleShape?.tuple) {
          const rest = sources.slice(restAt);
          if (rest.some((a) => !isIr(a) && ts.isSpreadElement(a)) || rest.length !== tupleShape.fields.length) {
            lowerer.unsupported("SC1090", blame, "spread or arity-mismatched arguments into a tuple-typed rest parameter");
          }
          out.push({
            kind: "recordLit",
            fields: rest.map((a, i) => {
              const f = tupleShape.fields.find((x) => x.name === String(i))!;
              return { name: f.name, value: isIr(a) ? lowerer.coerceInto(blame, a.ir, f.type) : lowerer.lowerExprExpecting(a, f.type) };
            }),
            type: restType,
            loc,
          });
          return out;
        }
      }
      if (restType.kind !== "array") lowerer.unsupported("SC1090", blame, "this call form");
      // The rest pack is a fresh array per call; surplus SPREADS copy
      // their elements in (JS-exact — `f(a, ...xs, b, ...ys)` packs in
      // order, sources untouched).
      const spreads: number[] = [];
      const elems = sources.slice(restAt).map((a, i) => {
        if (isIr(a)) return lowerer.coerceInto(blame, a.ir, restType.elem);
        if (ts.isSpreadElement(a)) {
          let src = lowerer.lowerExpr(a.expression);
          // A same-element Set spread drains first (setIntrinsic toArray).
          if (src.type.kind === "set" && typeEquals(src.type.elem, restType.elem)) {
            src = { kind: "setIntrinsic", method: "toArray", receiver: src, args: [], type: arrayOf(src.type.elem), loc: locOf(a) };
          }
          // A CLASS ITERABLE spread (`foo(...new SymbolIterator)`) drains
          // through its protocol into a fresh array (classIteratorDrainCall).
          if (src.type.kind === "object") {
            const drained = lowerer.classIteratorDrainCall(src, locOf(a), restType.elem);
            if (drained) src = drained;
          }
          // Same-family arrays whose element lifts reshape through the
          // interned width helper (the array-literal spread rule).
          if ((src.type.kind === "array" || (src.type.kind === "record" && lowerer.shapes.get(src.type.shapeId)?.tuple === true)) && !typeEquals(src.type, restType)) {
            const w = lowerer.widthCoerce(src, restType);
            if (w) src = w;
          }
          if (!typeEquals(src.type, restType)) {
            lowerer.unsupported(
              "SC1090",
              a,
              `spreading '${lowerer.fmt(src.type)}' into a '${lowerer.fmt(restType)}' rest parameter (only a same-element-type array spreads)`,
            );
          }
          spreads.push(i);
          return src;
        }
        return lowerer.lowerExprExpecting(a, restType.elem);
      });
      out.push({ kind: "arrayLit", elems, ...(spreads.length > 0 ? { spreads } : {}), type: restType, loc });
    } else {
      // Surplus args without a rest param: JS evaluates them in order and
      // DROPS them (tsc's arity families don't gate .js builds —
      // SEMANTICS.md 116, so `f(a, b, c, d)` against `function f(a, b, c)`
      // reaches here). The completed call has no slot for them — pushing
      // them through would break the one-signature contract (the validator
      // catches exactly that). Effect-free lowerings (literals, plain
      // reads, closures — the recordLit drop-field list) drop at compile
      // time, JS-exact; an EFFECTFUL surplus (a call, an await, an
      // assignment) has no evaluation slot in an expression-position
      // completion, so it fences by name rather than silently not running.
      for (let i = positional.length; i < sources.length; i++) {
        const a = sources[i]!;
        if (isIr(a)) continue; // pre-lowered leading values are effect-free
        if (ts.isSpreadElement(a)) {
          lowerer.unsupported(
            "SC1090",
            a,
            "spread arguments into fixed parameter positions (a spread can only fill a rest parameter)",
          );
        }
        const v = lowerer.lowerExpr(a);
        if (!isSafeToDiscard(v)) {
          lowerer.unsupported(
            "SC1090",
            a,
            "surplus arguments with side effects (JS evaluates surplus arguments to a function without a rest parameter, then drops them; only effect-free surplus arguments compile)",
          );
        }
      }
    }
    return out;
  }

/** The undefined arm of an undefined-armed union `type`, wrapped (a
   * unitLit under a unionWrap) — the value every "absent" slot holds: an
   * omitted optional argument, an omitted optional record field. Null when
   * `type` has no undefined arm to wrap into. */
  export function wrappedUndefined(lowerer: Lowerer, type: IrType, loc: SrcLoc): IrExpr | null {
    const unit: IrExpr = { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc };
    const wrapped = lowerer.coerceToExpected(unit, type);
    return wrapped.kind === "unionWrap" ? wrapped : null;
  }

/** The synthesized argument for an omitted omittable param: the interned
   * undefined arm of the param's `T | undefined` ABI union, or the checked-dynamic tree
   * undefined for a checked-dynamic param (`bar?: any`). */
/** The "absent argument" value for a param SLOT type, or null when the
   * slot cannot hold one: the interned undefined arm for undefined-armed
   * unions, the dyn undefined for checked-dynamic slots, the engine's own
   * undefined for island slots. Shared by every call-completion loop
   * (direct calls and calls through func-typed values). */
  export function omittedArgFor(lowerer: Lowerer, type: IrType, loc: SrcLoc): IrExpr | null {
    if (type.kind === "dyn") return dynUndefinedExpr(loc);
    if (type.kind === "jsval") return { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc };
    return lowerer.wrappedUndefined(type, loc);
  }

/** Complete an indirect static call against its func value ABI. Ordinary
 * fixed-width values retain the historical optional-suffix completion.
 * Typed-rest values reinterpret their final array slot as a rest ParamShape
 * and reuse completeArgs, including fixed-tuple and same-element array
 * spreads with source-order/evaluate-once semantics. */
export function completeFuncValueArgs(
  lowerer: Lowerer,
  call: ts.CallExpression | ts.NewExpression,
  funcType: IrType & { kind: "func" },
  loc: SrcLoc,
): IrExpr[] {
  if (funcType.rest === true && funcType.restAbi === "typed") {
    const rest = funcType.params[funcType.params.length - 1];
    if (!rest || rest.kind !== "array") {
      throw new InternalCompilerError("typed-rest function value has no trailing array ABI slot");
    }
    const shapes: ParamShape[] = funcType.params.slice(0, -1).map((type) => ({
      type,
      mode: omittedArgFor(lowerer, type, loc) ? "omittable" : "required",
    }));
    shapes.push({ type: rest, mode: "rest" });
    return completeArgs(lowerer, call.arguments ?? [], shapes, loc, call);
  }
  const args = (call.arguments ?? []).map((arg, index) =>
    lowerer.lowerExprExpecting(arg, funcType.params[index]));
  for (let i = args.length; i < funcType.params.length; i++) {
    const absent = omittedArgFor(lowerer, funcType.params[i]!, loc);
    if (!absent) {
      lowerer.unsupported("SC1090", call, "calls omitting a non-optional parameter of the callee's type");
    }
    args.push(absent);
  }
  return args;
}

  export function undefinedArgFor(lowerer: Lowerer, type: IrType, loc: SrcLoc, blame: ts.Node): IrExpr {
    if (type.kind === "dyn") return dynUndefinedExpr(loc);
    // An omitted argument for an ISLAND-typed omittable param (`f()` where
    // f's `x = a` default is jsval-shaped): the engine's own undefined.
    if (type.kind === "jsval") return { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc };
    const wrapped = lowerer.wrappedUndefined(type, loc);
    if (!wrapped) {
      // Omittable params always carry an undefined-armed union (paramShape
      // guarantees it) — defensive.
      lowerer.unsupported("SC1090", blame, "this call form");
    }
    return wrapped;
  }

/** DECISION (docs/ir.md): function VALUES carry one completed native ABI.
   * Optional/default parameters appear as literal `T | undefined` slots;
   * typed rest parameters appear as one trailing typed-array slot plus the
   * typed-rest marker that makes indirect call sites pack source arguments.
   * A value is admitted only where its target type projects to that same
   * completed signature. */
  export function requireExactArityValue(lowerer: Lowerer, blame: ts.Node,
    contextual: ts.Node | null,
    shapes: readonly ParamShape[],
    funcType: IrType,): void {
    // An instance of a generic function nested in a body (lowerNestedGenericFunctionDecl): it lives only in its instance
    // local, typed by this completed signature, and every call of it completes its arguments against these shapes.
    if (contextual !== null && contextual === nestedGenericInstanceDecl) return;
    // dynRest params ride the boxed thunk (JS arity — no completed-ABI
    // spelling exists or is needed); they don't gate the value form.
    // Dynamic-tier omittable params (`{} = a` with `a: any` — jsval/dyn
    // slots) don't either: their ABI slot IS the declared param type (no
    // synthesized union), so every func-type spelling of the signature
    // already matches and short calls through the value complete with the
    // tier's undefined (omittedArgFor).
    if (lowerer.dynStaticSlotValues.has(blame) &&
        canBoxFuncIntoDyn(funcType, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) return;
    if (
      shapes.every(
        (s) =>
          s.mode === "required" ||
          s.mode === "dynRest" ||
          s.mode === "arguments" ||
          s.mode === "islandRest" ||
          (s.mode === "omittable" && (s.type.kind === "dyn" || s.type.kind === "jsval")),
      )
    ) {
      return;
    }
    // The type the value FLOWS under must spell the completed ABI: the
    // contextual (target) type when one exists, otherwise the expression's
    // OWN inferred type — the unannotated-const case (`const f = (x = 5) =>
    // ...`), where every later read types the value by that inference and
    // optional/defaulted params spell their `T | undefined` slots (mapType's
    // completed-signature contract), so omitted trailing args complete with
    // the undefined arm like any direct call.
    // An object-literal method (`{ queue(d, data, offset = 0) {...} }` typed by
    // an interface) has no contextual type of its own: its slot is the
    // member's type in the object literal's contextual type.
    const memberTarget = (node: ts.Node): ts.Type | undefined => {
      if (!ts.isMethodDeclaration(node) || !ts.isObjectLiteralExpression(node.parent) || !ts.isIdentifier(node.name)) return undefined;
      const literalType = lowerer.checker.getContextualType(node.parent);
      const member = literalType ? lowerer.checker.getPropertyOfType(literalType, node.name.text) : undefined;
      return member ? lowerer.checker.getTypeOfSymbol(member) : undefined;
    };
    const target = contextual
      ? (ts.isExpression(contextual) ? lowerer.checker.getContextualType(contextual) : undefined) ?? memberTarget(contextual)
      : undefined;
    const mapped = target
      ? lowerer.mapTypeOf(target)
      : contextual
        ? lowerer.mapTypeOf(lowerer.typeOf(contextual))
        : null;
    if (mapped && typeEquals(mapped, funcType)) return;
    // A union-typed slot (`runner || defaultRunner` under a
    // `CommandRunner | undefined` context): the value can only inhabit
    // the union's one func arm — judge by it.
    let mappedFn: IrType | null =
      mapped?.kind === "union"
        ? (() => {
            const arms = lowerer.unions.get(mapped.unionId)?.arms.filter((a) => a.kind === "func") ?? [];
            return arms.length === 1 ? arms[0]! : null;
          })()
        : mapped;
    // A contextual type that maps to something non-functional (`picked ||
    // defaultRunner` — tsc's contextual answer for the rhs is not the
    // slot): judge by the expression's OWN completed type; the slot's
    // coercion still enforces (or adapts) the flow it lands in.
    if (mappedFn?.kind !== "func" && contextual) {
      const ownType = lowerer.typeOf(contextual);
      mappedFn = lowerer.mapTypeOf(ownType) ??
        (isJsSourceFile(contextual.getSourceFile()) ? dynFallbackType(lowerer, contextual, ownType) : null);
    }
    if (mappedFn && typeEquals(mappedFn, funcType)) return;
    // A value that flows under an untyped (dyn) type — a JavaScript function
    // whose JSDoc or defaults give it optional parameters, bound to a `var`
    // (aria-hidden's `var hideOthers = function (t, parent, marker)`) or
    // returned from a getter (a bundler's export-all namespace, `{ f: () =>
    // f }`): the value is boxed, and the box is called with JS arity, missing
    // arguments arriving as undefined, so defaults apply as they do for a
    // value in untyped static storage above.
    if (mapped?.kind === "dyn" &&
        canBoxFuncIntoDyn(funcType, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
      return;
    }
    // A target signature that agrees on the completed parameters and
    // differs only by RETURNING the structural spawnSync-result record
    // (the CommandRunner shape): the slot coercion bridges with the
    // interned runner-value adapter, so the value passes here.
    if (
      mappedFn?.kind === "func" &&
      funcType.kind === "func" &&
      lowerer.spawnResFnAdapterPlan(funcType, mappedFn) !== null
    ) {
      return;
    }
    // A slot whose signature passes fewer arguments than the function
    // declares, all of them optional or defaulted (`mesh._runtimeThinBuild =
    // buildRuntimeThinMesh`): the slot coercion's adapter passes undefined for
    // the rest, as a JS call with fewer arguments does, so defaults apply.
    // A slot that passes EVERY parameter, required (`engine._makePackMeshWorld
    // ?.(s) ?? packMat4IntoF32`, the slot `(…, offset: number) => void`): the
    // adapter widens each argument into the param's `T | undefined` — every
    // call supplies the value, exactly a JS call with all arguments.
    if (mappedFn?.kind === "func" && funcType.kind === "func" &&
        mappedFn.params.length <= funcType.params.length &&
        lowerer.funcCoerceAdapter(funcType, mappedFn, locOf(blame)) !== null) {
      return;
    }
    // An uncontextualized npm-static implementation function can still
    // have a declaration-backed completed ABI: the package's .d.ts
    // projection supplies the body-facing parameter/return types while
    // the shipped JavaScript's own inferred type remains wider (`any`
    // callback fields are the common case). lambdaSignature has already
    // constructed and validated that concrete ABI, and every eventual
    // storage/call site independently checks it. Admit the value at birth;
    // do not make the unprojected JS inference veto its authored surface.
    if (
      target === undefined &&
      contextual !== null &&
      (ts.isArrowFunction(contextual) || ts.isFunctionExpression(contextual)) &&
      npmStaticPackageOfPath(contextual.getSourceFile().fileName) !== null
    ) {
      return;
    }
    // An 'any'-typed slot is the ISLAND boundary: the host-function
    // trampoline already implements JS call semantics over the completed
    // signature — a missing engine argument arrives as undefined and takes
    // the omittable param's undefined arm (which is what triggers the
    // default), surplus arguments drop. So a function with optional/
    // defaulted params may flow into a package API whenever the completed
    // signature can cross at all (jsvalIn re-checks and speaks otherwise) —
    // commander's `.option(flags, desc, collector, [])` pattern.
    if (mapped?.kind === "jsval" &&
      canMarshalTypedFuncIntoIsland(funcType, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
    ) {
      return;
    }
    lowerer.unsupported(
      "SC1090",
      blame,
      "functions with optional or defaulted parameters as values, except where the " +
        "target type spells the completed signature with required parameters " +
        "(a '(x?: T) => R' function flows into a '(x: T | undefined) => R' slot, " +
        "and a package/'any' slot takes any signature that can cross the island " +
        "boundary; otherwise call the function directly)",
    );
  }

/** The BODY-facing return type of a (possibly async) function: an async
   * body's `return v` fulfills its promise with v, so the body returns the
   * promise's INNER type while call sites keep Promise<T>. The declared
   * type of an async function is always a promise (collectSignature /
   * lowerLambda reject anything else before calling this). */
  export function bodyReturnType(lowerer: Lowerer, isAsync: boolean, declared: IrType): IrType {
    return isAsync && declared.kind === "promise" ? declared.inner : declared;
  }

/** A union-returning body may complete WITHOUT returning — JS yields
   * undefined then (`(): string | undefined => { if (c) return "x"; }`), so
   * an undefined-armed union return gets a trailing `return <undefined
   * arm>` appended unless the body's last statement already returns or
   * throws (deeper always-returning control flow keeps the appended return
   * as dead code — harmless).
   *
   * Every OTHER non-void body gets a trailing UNREACHABLE trap instead:
   * tsc's reachability can prove completions the validator's conservative
   * alwaysReturns cannot (an exhaustive `switch (typeof x)` with a return
   * in every case — signature 16), and those bodies end without a terminal
   * statement of their own. The trap satisfies the must-return rule as the
   * dead code it is; it can only fire if the checker's proof was violated,
   * which would be a lowering bug — hence the please-report wording. */
  export function appendImplicitUndefinedReturn(lowerer: Lowerer, body: IrStmt[],
    bodyReturn: IrType, loc: SrcLoc,): void {
    if (bodyReturn.kind === "void") return;
    const last = body[body.length - 1];
    if (last && (last.kind === "return" || last.kind === "throw" || last.kind === "rethrow" || last.kind === "runtimeFence")) {
      return;
    }
    // A DYN body that can complete without returning (a JS function whose
    // guarded return may not run — mustSucceed's `if (typeof fn ===
    // 'function') return fn.apply(...)`): JS completes with undefined —
    // the undefined dyn value.
    if (bodyReturn.kind === "dyn") {
      body.push({
        kind: "return",
        value: { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc },
        loc,
      });
      return;
    }
    // The same completion where an untyped value is the host's or the
    // engine's: its undefined.
    if (bodyReturn.kind === "jsval") {
      body.push({ kind: "return", value: { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }, loc });
      return;
    }
    if (bodyReturn.kind === "union") {
      const value = lowerer.wrappedUndefined(bodyReturn, loc);
      if (value) {
        body.push({ kind: "return", value, loc });
        return;
      }
      // no undefined arm: the trap below stands in, exactly like non-unions
    }
    body.push({
      kind: "runtimeFence",
      code: "SC9002",
      message:
        "unreachable: a non-void function completed without returning " +
        "(the checker proved every path returns) — please report this",
      loc,
    });
  }

/** A declaration's checker-derived IR return type. The unmappable-type
   * diagnostic points at `blame` (the name for top-level declarations, the
   * whole node for lambda-likes — preserving each caller's historical loc). */
  export function hasExplicitJsDocReturn(decl: ts.SignatureDeclaration): boolean {
    const sourceFile = decl.getSourceFile();
    return jsDocTagged(/@returns?\b/, sourceFile.text.slice(decl.pos, decl.getStart(sourceFile)));
  }

  /** The generator type of a `function*` declared to return an Iterable or Iterator (an `async function*`: an AsyncIterable or
   * AsyncIterator); null for any other function. Only with native dyn, where such a generator converts to the dyn value an
   * `Iterable` slot holds. */
  function iterableGeneratorReturn(lowerer: Lowerer, decl: ts.SignatureDeclaration, ret: ts.Type): IrType | null {
    const isAsync = decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    return nativeDyn() && (!isAsync || tsUntyped()) && "asteriskToken" in decl && decl.asteriskToken !== undefined
      ? declaredIterableGenerator(ret, bodyReturnsValue(decl), lowerer.typeCtx, isAsync) : null;
  }

/** A JavaScript function's inferred return of null or undefined alone, on the native page lane: what a slot starts as,
   * not what the function answers. */
  function emptyInferredReturn(lowerer: Lowerer, decl: ts.SignatureDeclaration, mapped: IrType): boolean {
    return nativePageWithoutEngine() && nativeAnyEnabled() && isJsSourceFile(decl.getSourceFile()) && !decl.type &&
      !hasExplicitJsDocReturn(decl) && isUnitOnlyIrType(mapped, lowerer.unions);
  }

  function promiseCarriesDyn(lowerer: Lowerer, type: IrType): boolean {
    if (type.kind === "promise") return type.inner.kind === "dyn";
    return type.kind === "union" &&
      (lowerer.unions.get(type.unionId)?.arms.some((arm) => promiseCarriesDyn(lowerer, arm)) ?? false);
  }

  function producesConstructor(lowerer: Lowerer, type: ts.Type): boolean {
    let result: ts.Type | undefined = type;
    for (let depth = 0; result && depth < 8; depth++) {
      if (lowerer.checker.getConstructSignatures(result).length > 0) return true;
      const signatures = lowerer.checker.getCallSignatures(result);
      result = signatures.length === 1 ? lowerer.checker.getReturnTypeOfSignature(signatures[0]!) : undefined;
    }
    return false;
  }

  /** What calling a function whose result has no type of its own answers: a generator or a promise of untyped values where it makes one. */
  function untypedCallResult(decl: ts.SignatureDeclaration): IrType {
    const isAsync = decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    if ("asteriskToken" in decl && decl.asteriskToken !== undefined) return { kind: "generator", ...(isAsync ? { async: true as const } : {}), yieldT: DYN, retT: DYN, nextT: DYN };
    return isAsync ? { kind: "promise", inner: DYN } : DYN;
  }

  export function declaredReturnType(lowerer: Lowerer, decl: ts.SignatureDeclaration, blame: ts.Node): IrType {
    if (isJsSourceFile(decl.getSourceFile()) && ts.isGetAccessorDeclaration(decl)) return DYN;
    const sig = lowerer.checker.getSignatureFromDeclaration(decl);
    if (!sig) lowerer.unsupported("SC1090", decl, "this function form");
    const retTsType = lowerer.checker.getReturnTypeOfSignature(sig);
    // A generator whose return type the checker could not infer (`any`: generators that delegate to each other, yaml's
    // `*step()` / `*pop()`, are circular in their own return types) is a generator over untyped values: it yields,
    // returns and is sent dyn values. (Async generators keep their own path.)
    if ((retTsType.flags & ts.TypeFlags.Any) !== 0 && "asteriskToken" in decl && decl.asteriskToken !== undefined &&
        decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) !== true) {
      return { kind: "generator", yieldT: DYN, retT: DYN, nextT: DYN };
    }
    const iterable = iterableGeneratorReturn(lowerer, decl, retTsType);
    if (iterable) return iterable;
    // An inferred null/undefined return in JS can read a mutable checked-value
    // field. Keep the actual value instead of restricting it to the initializer.
    if (isJsSourceFile(decl.getSourceFile()) && (retTsType.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0) return DYN;
    // A body that always throws infers `never` — as a RETURN type that is
    // void with a stronger guarantee (`() => never` is assignable to
    // `() => void`), and throw-only callbacks are ordinary code
    // (`.action(() => { throw ... })`). `never` VALUES stay unmapped.
    // JS inference also types a reachable `return o.list[0]` as never when
    // the list is an empty literal's `never[]`: that return carries a real
    // value, so it keeps the dynamic ABI.
    if (retTsType.flags & ts.TypeFlags.Never) return isJsSourceFile(decl.getSourceFile()) && bodyReturnsValue(decl) ? DYN : VOID;
    // A nested JS function can return a hoisted scalar before its var's
    // initializer runs. The checker's scalar return omits that undefined.
    if (browserTarget() && isJsSourceFile(decl.getSourceFile()) && !decl.type && !hasExplicitJsDocReturn(decl)) {
      let forwardReturn = false;
      const scan = (node: ts.Node): void => {
        if (node !== decl && ts.isFunctionLike(node)) return;
        if (ts.isReturnStatement(node) && node.expression && ts.isIdentifier(node.expression)) {
          const symbol = lowerer.checker.getSymbolAtLocation(node.expression);
          const binding = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
          if (binding && ts.isVariableDeclaration(binding) && (ts.getCombinedNodeFlags(binding) & ts.NodeFlags.BlockScoped) === 0 &&
              binding.getSourceFile().fileName === node.expression.getSourceFile().fileName && locOf(node.expression).start < locOf(binding).start) forwardReturn = true;
        }
        ts.forEachChild(node, scan);
      };
      scan(decl);
      if (forwardReturn) return DYN;
    }
    let mappedReturn = lowerer.mapTypeOf(retTsType);
    // `*[Symbol.iterator](): IterableIterator<T>` where T is untyped.
    if (mappedReturn?.kind === "dyn" && tsUntyped() && !isJsSourceFile(decl.getSourceFile())) return untypedCallResult(decl);
    // A getter of a type parameter bound to void (`get TChange(): TChange { return null!; }`): whatever it answers.
    if (mappedReturn?.kind === "void" && tsUntyped() && ts.isGetAccessorDeclaration(decl)) return DYN;
    // Records the checker's subtype reduction folded into an inferred type (upstream 15cc7310ac).
    if (mappedReturn !== null) mappedReturn = widenReducedReturn(lowerer, decl, retTsType, mappedReturn);
    if (isJsSourceFile(decl.getSourceFile()) && decl.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) &&
        !decl.asteriskToken && mappedReturn?.kind !== "promise") {
      const fallback = dynFallbackType(lowerer, decl, retTsType);
      return fallback?.kind === "promise" ? fallback : { kind: "promise", inner: DYN };
    }
    // An async JavaScript function the checker reads as promising null or undefined alone (`return ref.current`, where
    // `current` was inferred null from untyped code) promises whatever JavaScript returns, as a sync function's unit
    // return is DYN above.
    if (isJsSourceFile(decl.getSourceFile()) && mappedReturn?.kind === "promise" && isUnitOnlyIrType(mappedReturn.inner, lowerer.unions)) {
      return { kind: "promise", inner: DYN };
    }
    if (mappedReturn && emptyInferredReturn(lowerer, decl, mappedReturn)) return DYN;
    if (mappedReturn?.kind === "promise" && isJsSourceFile(decl.getSourceFile()) && asyncReturnsEmpty(decl)) mappedReturn = { ...mappedReturn, inner: lowerer.withUndefinedArmOf(mappedReturn.inner) ?? DYN };
    if (mappedReturn && isJsSourceFile(decl.getSourceFile()) && functionCanReturnUndefined(decl)) mappedReturn = lowerer.withUndefinedArmOf(mappedReturn) ?? mappedReturn;
    // A generic-class method body that can return an indexed read that
    // misses returns undefined there, whatever the declared result says.
    if (mappedReturn) mappedReturn = lowerer.runtimeOptionalGenericReturnType(decl, mappedReturn);
    if (isJsSourceFile(decl.getSourceFile()) && mappedReturn?.kind === "void") {
      // A concise arrow returns its body's value: `(f = noop) => f()` infers void from the default, yet returns what
      // the caller's f returns.
      let returnsValue = ts.isArrowFunction(decl) && !ts.isBlock(decl.body) && !ts.isVoidExpression(decl.body);
      const scan = (node: ts.Node): void => {
        if (node !== decl && ts.isFunctionLike(node)) return;
        if (ts.isReturnStatement(node) && node.expression) returnsValue = true;
        node.forEachChild(scan);
      };
      scan(decl);
      if (returnsValue) return DYN;
    }
    if (isJsSourceFile(decl.getSourceFile()) && mappedReturn?.kind === "array") return DYN;
    if (mappedReturn && !decl.type && !lowerer.holdsUndefined(mappedReturn) && mappedReturn.kind !== "promise" && mappedReturn.kind !== "generator" &&
        lowerer.untypedReturnMayMiss(decl)) return DYN;
    // SCRIPTC_JS_SPECULATIVE_TYPES=1: a scalar return the body does not prove (js-speculative-types.ts) is dyn.
    if (mappedReturn !== null) {
      const speculative = jsSpeculativeReturn(surelyKindsFor(lowerer.checker), decl, mappedReturn, (id) => lowerer.unions.get(id)?.arms);
      if (speculative !== null) return speculative;
    }
    if (isJsSourceFile(decl.getSourceFile()) && !decl.type && !hasExplicitJsDocReturn(decl) && mappedReturn?.kind === "record") return DYN;
    if (isJsSourceFile(decl.getSourceFile()) && !decl.type && !hasExplicitJsDocReturn(decl) && mappedReturn?.kind === "date") return DYN;
    if (isJsSourceFile(decl.getSourceFile()) && !decl.type && !hasExplicitJsDocReturn(decl) &&
        mappedReturn?.kind === "union" && lowerer.unions.get(mappedReturn.unionId)?.arms.some((arm) => arm.kind === "func")) return DYN;
    // JS inference assigns Number to arithmetic over any, although the runtime operands can both be BigInts: a return
    // that untyped arithmetic can fill keeps its value (js-number-taint.ts).
    if (isJsSourceFile(decl.getSourceFile()) && mappedReturn !== null && hasNumberArm(mappedReturn, (id) => lowerer.unions.get(id)?.arms) &&
        numberTaintFor(lowerer.checker).returnsMaybe(decl)) return DYN;
    // JS inference keeps Number for a variable an untyped value was assigned to: the result is that value (js-untyped-results.ts).
    if (mappedReturn !== null) {
      const result = untypedResult(lowerer.checker, decl, mappedReturn, (id) => lowerer.unions.get(id)?.arms);
      if (result !== mappedReturn) return result;
    }
    if (
      isJsSourceFile(decl.getSourceFile()) &&
      !hasExplicitJsDocReturn(decl) &&
      mappedReturn !== null &&
      promiseCarriesDyn(lowerer, mappedReturn) &&
      !decl.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) &&
      decl.parameters.some((param) => {
        const mapped = lowerer.mapTypeOf(lowerer.typeOf(param.name));
        return mapped === null || mapped.kind === "dyn";
      })
    ) {
      return DYN;
    }
    // A JS function whose UNANNOTATED return infers a FUNCTION type
    // (test/common's mustCall — tsc infers `() => any` from the wrapper
    // it returns): the inferred arity is the wrapper's spelling, not a
    // contract — JS callers call the result however they like, and a
    // static func slot would force an arity-narrowing adapter that DROPS
    // arguments. Function-valued results stay checked-dynamic (dyn): the
    // value rides its own box, calls go through the boxed thunk (JS
    // arity), and typed slots re-check with dynCheck as usual.
    if (
      isJsSourceFile(decl.getSourceFile()) &&
      decl.type === undefined &&
      lowerer.mapTypeOf(retTsType)?.kind === "func"
    ) {
      return DYN;
    }
    // The RECORD twin (the tracing suite's traced closures — `function ()
    // { return expectedResult; }` infers `{ foo: string }`): JS object
    // literals are checked-dynamic VALUES, so a record-typed return would
    // copy the dyn value into a struct at the return and copy it back out
    // at any dyn boundary — identity lost twice (found.result !==
    // expectedResult where Node passes the object through). The inferred
    // shape is inference, not a contract: the return stays checked-
    // dynamic, and typed consumers re-check with dynCheck as usual.
    // GATED to the untyped-wrapper shape — every parameter itself
    // checked-dynamic (or none): a lambda with RECORD-typed parameters
    // (a reduce reducer over a typed array) legitimately returns its
    // parameters' records and keeps the static type.
    // Native-only members (such as Int32Array layout offsets) cannot cross
    // that boundary; their factories keep the native record ABI.
    const asyncReturn = decl.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) && mappedReturn?.kind === "promise";
    const recordReturn = asyncReturn && mappedReturn?.kind === "promise" ? mappedReturn.inner : mappedReturn;
    const recordArms = recordReturn?.kind === "union" ? lowerer.unions.get(recordReturn.unionId)?.arms : recordReturn ? [recordReturn] : undefined;
    const inferredRecordReturn = recordArms?.some((arm) => arm.kind === "record" || arm.kind === "object") &&
      recordArms.every((arm) => isUnitType(arm) || arm.kind === "record" || arm.kind === "object" && !hasExplicitJsDocReturn(decl));
    if (
      isJsSourceFile(decl.getSourceFile()) &&
      decl.type === undefined &&
      recordReturn !== null && recordReturn !== undefined && inferredRecordReturn &&
      lowerer.dynConvertible(recordReturn) &&
      decl.parameters.every((p) => {
        const mt = lowerer.mapTypeOf(lowerer.typeOf(p));
        return mt === null || mt.kind === "dyn";
      })
    ) {
      return asyncReturn ? { kind: "promise", inner: DYN } : DYN;
    }
    const returnType = mappedReturn;
    if (!returnType) {
      // JS inference residue (an `any` return, an unmappable union): the
      // checked-dynamic fallback, exactly the declaration story in
      // irTypeOf — callers' typed slots re-check with dynCheck.
      const js = dynFallbackType(lowerer, decl, retTsType);
      if (js) return js;
      fenceGenericSignatureResult(lowerer, blame, retTsType);
      lowerer.badType(blame, retTsType);
    }
    return returnType;
  }

/** A RESULT position whose type is itself a generic signature (`const
   * satisfies = <T>() => <N extends T>(n: N) => n` — the call's result
   * keeps type parameters): the returned value is a fresh generic value
   * per call, the pinned/unpinned rule applies at the result, and nothing
   * here can pin it — the value would also need the producing call's
   * frame, which module-function instances cannot capture. Named fence
   * instead of the generic supported-types recitation; a no-op for every
   * other unmappable type (the caller's badType reports those). */
  function fenceGenericSignatureResult(lowerer: Lowerer, blame: ts.Node, t: ts.Type): void {
    const parts = t.isUnionType() ? ts.constituentTypes(t) : [t];
    if (!parts.some((p) => lowerer.checker.getCallSignatures(p).some((s) => s.getTypeParameters().length > 0))) {
      return;
    }
    lowerer.unsupported(
      "SC1090",
      blame,
      `results that are themselves generic functions ('${lowerer.checker.typeToString(t)}' keeps its type parameters — no call-site instantiation pins them, and the returned value would need the producing call's frame; restructure to one generic function taking all arguments)`,
    );
  }

export function collectSignature(lowerer: Lowerer, decl: ts.FunctionDeclaration): void {
    lowerer.collectDeferring(
      () => declSymbolOf(lowerer, decl),
      () => lowerer.collectSignatureInner(decl),
    );
  }

export function collectSignatureInner(lowerer: Lowerer, decl: ts.FunctionDeclaration): void {
    // The one legal nameless declaration form is `export default function
    // () {}` — its symbol is the module's default export (declSymbolOf)
    // and it registers under the synthetic "%default" spelling.
    if (!decl.name && declSymbolOf(lowerer, decl) === undefined) {
      lowerer.unsupported("SC1090", decl, "anonymous function declarations");
    }
    // A body-less declaration is type-world and lowers to NOTHING: an
    // OVERLOAD SIGNATURE when an implementation shares the symbol (the
    // implementation's own collection registers the one real ABI — tsc
    // resolved every call site against the signatures, and the
    // implementation's parameter types are supersets by the
    // overload-compatibility rules, so calls flow through that ABI), or an
    // AMBIENT `declare function` nothing defines (references compile to
    // Node's ReferenceError at the use site — the `declare const` /
    // ambient-namespace undefRead stance, ambientUndefinedFnSymbolOf).
    if (!decl.body) return;
    // A MIXIN function (`function M(Base: T) { return class extends Base
    // {…} }`) has no callable signature of its own — its return type is a
    // per-call class, so calls instantiate per site (lower-mixins.ts) and
    // nothing ever dispatches through an ABI. Recognized here so the
    // declaration neither registers a broken signature nor lowers as a
    // body (run()/discover() skip by the same test). Generic mixins still
    // register their generic signature below: non-mixin-shaped calls
    // degrade to the generic machinery's own per-site fences.
    if (!decl.typeParameters && mixinFnShapeOf(lowerer, decl)) return;
    const isAsync = decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    const isGenerator = decl.asteriskToken !== undefined;
    if (decl.typeParameters) {
      // Generic async composes: each monomorphized instance is an async
      // IrFunction like any other — its own spawn wrapper, its body
      // returning the resolved promise's inner (lowerGenericInstance).
      lowerer.collectGenericSignature(decl);
      return;
    }
    // IMPLICIT-ANY monomorphization (npm-static JS): a function whose
    // signature carries bindable untyped params registers like a generic
    // declaration — no ABI of its own, one instance per call-site type
    // tuple (see the implicit-monomorphization section). Everything that
    // routes generic declarations (direct calls, namespace/CJS member
    // calls, value references) resolves it through genericFnsBySymbol
    // unchanged.
    if (implicitMonoFile(decl.getSourceFile()) && !isAsync && !isGenerator) {
      const implicit = implicitAnyParamSymbolsOf(lowerer, decl);
      if (implicit) {
        const nameText = decl.name?.text ?? "%default";
        const symbol = declSymbolOf(lowerer, decl);
        if (!symbol) lowerer.unsupported("SC1090", decl, "this function form");
        lowerer.genericFnsBySymbol.set(symbol, {
          decl,
          baseName: nameText,
          qualifiedName: lowerer.qualify(decl.getSourceFile(), nsPathPrefix(decl) + nameText),
          typeParams: [],
          instances: new Map(),
          implicitParams: implicit,
        });
        return;
      }
    }

    const params = lowerer.paramShapes(decl.parameters);
    // A declared function reading `arguments` receives a hidden dyn array.
    // The zero-parameter form uses the existing rest pack; named parameters
    // use the full argument pack for both direct and boxed calls.
    if (
      !params.some((sh) => sh.mode === "rest" || sh.mode === "dynRest" || sh.mode === "islandRest") &&
      isJsSourceFile(decl.getSourceFile()) &&
      bodyReadsArguments(decl)
    ) {
      if (decl.parameters.length > 0 && !isNodeEsmFile(decl.getSourceFile(), lowerer.program) && !hasUseStrictPrologue(decl.getSourceFile()) &&
          !argumentsAliasUnobservable(decl)) {
        lowerer.unsupported("SC1090", decl, "parameterized 'arguments' outside an ES module (sloppy-mode parameter aliases)");
      }
      params.push({ type: DYN, mode: decl.parameters.length > 0 ? "arguments" : "dynRest" });
    }
    const nameBlame: ts.Node = decl.name ?? decl;
    const returnType = lowerer.declaredReturnType(decl, nameBlame);
    if (isAsync && !isGenerator && returnType.kind !== "promise") {
      lowerer.badType(nameBlame, lowerer.typeOf(nameBlame));
    }
    if (
      isGenerator &&
      (returnType.kind !== "generator" || (returnType.async === true) !== isAsync)
    ) {
      lowerer.badType(nameBlame, lowerer.typeOf(nameBlame));
    }

    const symbol = declSymbolOf(lowerer, decl);
    if (!symbol) lowerer.unsupported("SC1090", decl, "this function form");
    lowerer.fnSigsBySymbol.set(symbol, {
      // Namespace-nested functions carry the namespace path (nsPathPrefix)
      // so `namespace A { export function f }` and a top-level `f` never
      // collide. The anonymous default export takes the synthetic
      // "%default" spelling ('%' cannot appear in a user identifier).
      name: lowerer.qualify(decl.getSourceFile(), nsPathPrefix(decl) + (decl.name?.text ?? "%default")),
      params,
      returnType,
      isAsync,
      ...(isGenerator && returnType.kind === "generator"
        ? { generator: generatorMeta(lowerer, returnType) }
        : {}),
    });
  }

/** Registers a top-level generic function. Only the SYNTAX is checked
   * here — parameter/return types mention the type parameters and cannot
   * map yet; the body is lowered per instantiation, on demand (an unused
   * generic function costs nothing, like a C++ template). Called inside
   * collectSignature's poison catch. */
  export function collectGenericSignature(lowerer: Lowerer, decl: ts.FunctionDeclaration): void {
    const typeParams: ts.Symbol[] = [];
    for (const tp of decl.typeParameters!) {
      // Defaults (`<T = number>`) are supported: call sites receive
      // default-substituted types from getResolvedSignature already, and
      // inferTypeParamBindings binds any still-unbound parameter from its
      // mapped defaultType.
      const sym = lowerer.checker.getSymbolAtLocation(tp.name);
      if (!sym) lowerer.unsupported("SC1090", decl, "this function form");
      typeParams.push(sym);
    }
    // Only NAME syntax is checkable here; optional/default/rest shapes are
    // computed per call site from the resolved signature (lowerGenericCall).
    // Binding-PATTERN parameters (`retry<T>(fn, { retries = 3 } = {})`)
    // pass: declareParams desugars patterns per instance exactly as it
    // does for non-generic functions.
    for (const param of decl.parameters) {
      if (!ts.isIdentifier(param.name) && !ts.isObjectBindingPattern(param.name) && !ts.isArrayBindingPattern(param.name)) {
        lowerer.unsupported("SC1031", param);
      }
    }
    const nameText = decl.name?.text ?? "%default"; // nameless = the default export (checked by collectSignatureInner)
    const symbol = declSymbolOf(lowerer, decl);
    if (!symbol) lowerer.unsupported("SC1090", decl, "this function form");
    lowerer.genericFnsBySymbol.set(symbol, {
      decl,
      baseName: nameText,
      qualifiedName: lowerer.qualify(decl.getSourceFile(), nsPathPrefix(decl) + nameText),
      typeParams,
      instances: new Map(),
    });
  }

export function genericFnOf(lowerer: Lowerer, ident: ts.Identifier): GenericFnInfo | null {
    const symbol = lowerer.resolveValueSymbol(ident);
    return symbol ? (lowerer.genericFnsBySymbol.get(symbol) ?? null) : null;
  }

/** Call of a generic top-level function. The checker already inferred (or
   * was told, via explicit type arguments) the concrete signature —
   * getResolvedSignature returns it with type arguments substituted. The
   * mapped param+return IR types form the INSTANTIATION KEY; the first call
   * with a new key queues the body for monomorphic lowering as
   * `<qualifiedName>%<n>`, and every call lowers to a direct `call` of that
   * instance. */
  export function lowerGenericCall(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo): IrExpr {
    const loc = locOf(expr);
    const instance = info.implicitParams
      ? implicitCallInstance(lowerer, expr, info)
      : genericCallInstance(lowerer, expr, info);
    const args = lowerer.completeArgs(expr.arguments, instance.params, loc, expr);
    return genericCallResult(lowerer, expr, { kind: "call", callee: instance.name, args, type: instance.returnType, loc });
  }

/** The instance a CALL of a generic function-like names: resolved
   * signature → mapped param shapes/return → interned instance. Shared by
   * top-level generic calls, class generic-method calls (the caller
   * prepends the receiver), and object-literal generic-method calls. */
  export function genericCallInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo): GenericInstance {
    if (!tsUntyped() || isJsSourceFile(info.decl.getSourceFile())) return typedCallInstance(lowerer, expr, info);
    return retrying(lowerer, expr.expression, () => (callsItselfDeeper(lowerer, expr, info) ? untypedInstance(lowerer, expr, info) : null) ?? writingInstance(lowerer, expr, info, fewInstances(lowerer, expr, info)), () => untypedInstance(lowerer, expr, info));
  }

/** `coalesceInPlace(actions)` with `(Action | undefined)[]` given for `(T | undefined | null)[]`: the typed instance would get
   * a copy of the list, and the function changes the list it is given. The untyped one gets the list itself. */
  function writingInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo, typed: GenericInstance): GenericInstance {
    const written = typed.params.some((param, i) => {
      const arg = expr.arguments[i], declared = info.decl.parameters[i];
      if (param.type.kind !== "array" || !arg || ts.isSpreadElement(arg) || ts.isArrayLiteralExpression(arg) || !declared || declared.dotDotDotToken || !ts.isIdentifier(declared.name)) return false;
      const given = lowerer.mapTypeOf(lowerer.typeOf(arg));
      return given?.kind === "array" && !typeEquals(given.elem, param.type.elem) && !lowerer.isSameList(given, param.type) && changesList(lowerer, info.decl as ts.FunctionLikeDeclaration, declared.name);
    });
    return written ? untypedInstance(lowerer, expr, info) ?? typed : typed;
  }
/** Whether a function's body changes the list a parameter holds, or passes it on. */
  function changesList(lowerer: Lowerer, decl: ts.FunctionLikeDeclaration, name: ts.Identifier): boolean {
    let found = false;
    if (decl.body) ts.walkPreorder(decl.body, (use) => {
      if (found || !ts.isIdentifier(use) || use.text !== name.text || lowerer.checker.getSymbolAtLocation(use) !== lowerer.checker.getSymbolAtLocation(name)) return undefined;
      const parent = use.parent!, outer = parent.parent!;
      found = (ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression !== use ||
        (ts.isElementAccessExpression(parent) || ts.isPropertyAccessExpression(parent) && parent.name.text === "length") && parent.expression === use && ts.isBinaryExpression(outer) && outer.left === parent && ts.isAssignmentOperator(outer.operatorToken.kind) ||
        ts.isPropertyAccessExpression(parent) && /^(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)$/.test(parent.name.text) && ts.isCallExpression(outer);
      return undefined;
    });
    return found;
  }

/** experimentalTsUntyped: a generic function has this many typed instances; further calls share one. `add<T extends
   * IDisposable>(o: T): T` had 1,404 in an editor. Instances for numbers, texts and booleans don't count. */
  const MANY_INSTANCES = Number(process.env["SCRIPTC_MANY_INSTANCES"] ?? 4);
/** The type parameters an instance's signature doesn't show: every type that names one is untyped or a class that all type
   * arguments share, or none does. Calls with other type arguments have the same signature, so the body can't depend on them. */
  function unseenTypeParams(lowerer: Lowerer, info: GenericFnInfo, params: readonly ParamShape[], returnType: IrType, bindings: ReadonlyMap<ts.Symbol, IrType>): ts.Symbol[] {
    if (isJsSourceFile(info.decl.getSourceFile())) return [];
    const shared = (type: IrType): boolean => type.kind === "dyn" || type.kind === "array" && shared(type.elem) ||
      type.kind === "union" && (lowerer.unions.get(type.unionId)?.arms.every((arm) => isUnitType(arm) || shared(arm)) ?? false) ||
      type.kind === "object" && allInstancesShared(lowerer, type.className);
    const names = (node: ts.Node | undefined, name: string): boolean => node === undefined || ts.isIdentifier(node) && node.text === name || (ts.forEachChild(node, (child) => names(child, name) || undefined) ?? false);
    const declared = info.decl.parameters.filter((p) => !isThisParameter(p));
    return declared.length !== params.length ? [] : info.typeParams.filter((tp) => {
      // (A `value: T` that is such a class shows T.)
      const bound = bindings.get(tp), same = bound && shared(bound) ? (type: IrType): boolean => type.kind === "dyn" : shared;
      return (same(returnType) || (info.decl.type ? !names(info.decl.type, tp.name) : isPlainType(returnType))) && declared.every((p, i) => same(params[i]!.type) || !names(p.type, tp.name));
    });
  }
/** Thrown for a call that would make one typed instance too many, with its signature. */
  class OneMoreInstance { constructor(readonly params: readonly ParamShape[], readonly returnType: IrType) {} }
/** The function that has all its typed instances, while a call's instance is looked up. */
  let complete: GenericFnInfo | null = null;
  const isPlainType = (type: IrType): boolean => type.kind === "f64" || type.kind === "string" || type.kind === "bool" || type.kind === "void" || isUnitType(type);

  function fewInstances(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo): GenericInstance {
    if (info.typeParams.length === 0 || (info.countedInstances ?? 0) < MANY_INSTANCES) return typedCallInstance(lowerer, expr, info);
    const outer = complete;
    complete = info;
    let typed: OneMoreInstance;
    try {
      return typedCallInstance(lowerer, expr, info);
    } catch (error) {
      if (!(error instanceof OneMoreInstance)) throw error;
      typed = error;
    } finally {
      complete = outer;
    }
    return constraintInstance(lowerer, expr, info, typed) ?? untypedInstance(lowerer, expr, info) ?? typedCallInstance(lowerer, expr, info);
  }

/** The names of the instances below, whose callers cast the result back (genericCallResult). */
  const atConstraint = new WeakMap<Lowerer, Set<string>>();
/** The instance whose type parameters are their constraints, where the signature names each only as a whole value, what the
   * call passes goes in without a copy and the result comes back as the same object. */
  function constraintInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo, typed: OneMoreInstance): GenericInstance | null {
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl), bindings = new Map<ts.Symbol, IrType>(), tsBindings = new Map<ts.Symbol, ts.Type>();
    const named = (node: ts.Node): boolean => ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && info.typeParams.some((tp) => tp.name === (node.typeName as ts.Identifier).text);
    const mentions = (node: ts.Node): boolean => named(node) || (ts.forEachChild(node, (child) => mentions(child) || undefined) ?? false);
    const whole = (node: ts.TypeNode | undefined): boolean => node !== undefined && (named(node) || (ts.isUnionTypeNode(node) ? node.types.every(whole) : !mentions(node)));
    if (!declSig || !info.decl.type || !whole(info.decl.type) || !info.decl.parameters.every((p) => whole(p.type))) return null;
    for (const [i, tp] of info.typeParams.entries()) {
      const constraint = info.decl.typeParameters?.[i]?.constraint, type = constraint && !mentions(constraint) ? lowerer.checker.getTypeFromTypeNode(constraint) : undefined, mapped = type && lowerer.mapTypeOf(type);
      if (!mapped || mapped.kind === "void") return null;
      bindings.set(tp, mapped);
      tsBindings.set(tp, type);
    }
    const shared = declaredInstance(lowerer, expr, info, declSig, bindings, tsBindings, "@constraint", (params, ret) =>
      params.length === typed.params.length && params.every((p, i) => keepsObject(lowerer, typed.params[i]!.type, p.type)) && (ret.kind === "void" || keepsObject(lowerer, ret, typed.returnType)));
    if (shared) atConstraint.set(lowerer, (atConstraint.get(lowerer) ?? new Set<string>()).add(shared.name));
    return shared;
  }

/** `apply(value[key], update[key])` inside `apply<T>`: the inner call's `T` is a part of the outer one, another at each level. */
  function callsItselfDeeper(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo): boolean {
    let at: ts.Node | undefined = expr.parent;
    while (at && at !== info.decl) at = at.parent;
    if (!at) return false;
    const rsig = lowerer.checker.getResolvedSignature(expr);
    return !!rsig && info.decl.parameters.some((p, i) => !!p.type && ts.isTypeReferenceNode(p.type) && ts.isIdentifier(p.type.typeName) && info.typeParams.some((tp) => tp.name === (p.type as ts.TypeReferenceNode).typeName.getText()) &&
      !!rsig.getParameters()[i] && (lowerer.checker.getTypeOfSymbol(rsig.getParameters()[i]!).flags & ts.TypeFlags.IndexedAccess) !== 0);
  }

/** The instance whose type parameters are untyped (experimentalTsUntyped), for a call without a typed one. */
  function untypedInstance(lowerer: Lowerer, expr: ts.Expression, info: GenericFnInfo): GenericInstance | null {
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
    return declSig && info.typeParams.length > 0 ? declaredInstance(lowerer, expr, info, declSig, new Map(info.typeParams.map((tp) => [tp, ERASED])), new Map(), "@untyped") : null;
  }

/** A call that chose an overload of a generic function: the implementation's instance for the type arguments the call gave
   * the overload's type parameters of the same names. */
  function overloadInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo, rsig: ts.Signature, overload: ts.FunctionDeclaration | ts.MethodDeclaration): GenericInstance | null {
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
    if (!declSig) return null;
    const typeParams = (overload.typeParameters ?? []).map((tp) => lowerer.checker.getSymbolAtLocation(tp.name)!);
    const foundTs = new Map<ts.Symbol, ts.Type>(), found = inferTypeParamBindings(lowerer, expr, { ...info, decl: overload, typeParams }, rsig, foundTs);
    const bindings = new Map<ts.Symbol, IrType>(), tsBindings = new Map<ts.Symbol, ts.Type>();
    for (const tp of info.typeParams) {
      const same = typeParams.find((own) => own.name === tp.name), type = same && found.get(same), tsType = same && foundTs.get(same);
      if (type) bindings.set(tp, type);
      if (tsType) tsBindings.set(tp, tsType);
    }
    bindDefaultTypeParams(lowerer, info.typeParams, info.decl.typeParameters, bindings, tsBindings);
    return info.typeParams.every((tp) => bindings.has(tp)) ? declaredInstance(lowerer, expr, info, declSig, bindings, tsBindings) : null;
  }

/** The result of an instance's call, as the type the checker gives the call: an overload's or an untyped instance's own
   * result can be wider. */
  export function genericCallResult(lowerer: Lowerer, expr: ts.CallExpression, call: IrExpr): IrExpr {
    if (!tsUntyped() || ts.isExpressionStatement(expr.parent) || isJsSourceFile(expr.getSourceFile())) return call;
    const type = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (!type || type.kind === "void" || type.kind === "dyn" || isUnitType(type) || typeEquals(type, call.type)) return call;
    if (call.type.kind === "dyn") return lowerer.coerceInto(expr, call, type);
    if (call.kind === "call" && atConstraint.get(lowerer)?.has(call.callee)) {
      // (A result the body can miss is undefined there, as it is for a typed instance.)
      const missing = call.type.kind === "union" && type.kind !== "union" && lowerer.armTag(call.type.unionId, UNDEFINED_T) >= 0;
      return fromBaseAbi(lowerer, expr, call, missing ? lowerer.runtimeOptionalType(type) : type) ?? reconcileOverloadReturn(lowerer, expr, call);
    }
    return reconcileOverloadReturn(lowerer, expr, call);
  }

  function typedCallInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo): GenericInstance {
    const rsig = lowerer.checker.getResolvedSignature(expr);
    // A GENERIC function with overload signatures: the call resolved to a
    // signature that is not the implementation's, so the per-instantiation
    // body lowering would type the body against parameter/return types it
    // was never checked under. Named fence until generic overloads get an
    // honest story (monomorphize per implementation signature with the
    // reconcile bridge, like the non-generic path).
    {
      const rdecl = rsig ? lowerer.checker.signatureDeclaration(rsig) : undefined;
      if (rsig && rdecl && (ts.isFunctionDeclaration(rdecl) || ts.isMethodDeclaration(rdecl)) && !rdecl.body) {
        const overloaded = tsUntyped() ? overloadInstance(lowerer, expr, info, rsig, rdecl) : null;
        if (overloaded) return overloaded;
        lowerer.unsupported("SC1090", expr, `calls selecting an overload signature of a generic ${ts.isMethodDeclaration(rdecl) ? "method" : "function"} (only the implementation signature monomorphizes)`);
      }
    }
    if (!rsig || rsig.getParameters().length !== info.decl.parameters.filter((p) => !isThisParameter(p)).length) {
      lowerer.unsupported("SC1090", expr, "this call form");
    }
    const optional = missingArgumentInstance(lowerer, expr, info, rsig) ?? untypedCollectionInstance(lowerer, expr, info, rsig);
    if (optional) return optional;
    // Per-param shapes from the RESOLVED signature (types substituted) plus
    // the declaration's modes: rest stays the resolved array, a default's
    // ABI union is synthesized over the resolved body type — exactly the
    // paramShape rules, applied to post-substitution types.
    const params = paramShapes(lowerer, info.decl.parameters, rsig, (_param, i) => expr.arguments[i] ?? expr);
    const retTs = lowerer.checker.getReturnTypeOfSignature(rsig);
    const mappedReturn = iterableGeneratorReturn(lowerer, info.decl, retTs) ?? lowerer.mapTypeOf(retTs);
    if (!mappedReturn) {
      fenceGenericSignatureResult(lowerer, expr, retTs);
      lowerer.badType(expr, retTs);
    }
    // A body that can return an indexed read that misses returns undefined
    // there, as in JavaScript, whatever the declared result says.
    const unit = (retTs.flags & ts.TypeFlags.Undefined) !== 0 ? UNDEFINED_T : mappedReturn; // (A return position maps undefined to void.)
    const returnType = emptyInferredReturn(lowerer, info.decl, unit) ? DYN : lowerer.runtimeOptionalGenericReturnType(info.decl, mappedReturn);

    // keyof-constrained type parameters (`K extends keyof T`): the bound
    // LITERAL is semantic — the instance body reads the named field — so
    // the bindings compute EAGERLY (the key needs them) and each literal
    // keys its own instance (`pick(o, "a")` and `pick(o, "b")` map to the
    // same IR signature when the fields agree, but their bodies read
    // different fields). Non-literal bindings (a key union, plain string)
    // share one runtime-keyed instance per IR signature, exactly the
    // widened discipline.
    const keyofTps = keyofConstrainedTypeParams(lowerer, info);
    if (keyofTps.size > 0) {
      const tsBindings = new Map<ts.Symbol, ts.Type>();
      const bindings = lowerer.inferTypeParamBindings(expr, info, rsig, tsBindings);
      const litKey = info.typeParams
        .filter((tp) => keyofTps.has(tp))
        .map((tp) => literalKeyOf(tsBindings.get(tp)))
        .join(",");
      return internGenericInstance(lowerer, expr, info, params, returnType, () => bindings, {
        extraKey: `@${litKey}`,
        tsBindings,
      });
    }
    return internGenericInstance(lowerer, expr, info, params, returnType, (tsBindings) =>
      lowerer.inferTypeParamBindings(expr, info, rsig, tsBindings),
    );
  }

/** The instance of a call whose argument at a bare type-parameter slot
   * can be a missing element (`id(values[20])` into `v: T`; the analysis in
   * analyzeRuntimeOptionalArrayReads names the type parameters; upstream
   * 4b5a661921). The checker binds T to the element type, which has no value
   * for the `undefined` Node passes there, so the instance binds T to that
   * type with undefined: the parameter holds what the caller passes and a
   * result declared `T` answers it. Its parameters and result are the
   * DECLARATION's, mapped under those bindings. Null when the call has no
   * such argument or no binding changes. Fork: keyof-constrained generics
   * keep the checker's bindings (their literal-keyed instances stay as they
   * are). */
  function missingArgumentInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo, rsig: ts.Signature): GenericInstance | null {
    const missing = lowerer.runtimeOptionalGenericArguments.get(expr);
    if (!missing || keyofConstrainedTypeParams(lowerer, info).size > 0) return null;
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
    if (!declSig) return null;
    const tsBindings = new Map<ts.Symbol, ts.Type>();
    const bindings = lowerer.inferTypeParamBindings(expr, info, rsig, tsBindings);
    let changed = false;
    for (const tp of missing) {
      const bound = bindings.get(tp);
      if (!bound) continue;
      const widened = lowerer.runtimeOptionalType(bound);
      if (typeEquals(widened, bound)) continue;
      bindings.set(tp, widened);
      changed = true;
    }
    return changed ? declaredInstance(lowerer, expr, info, declSig, bindings, tsBindings) : null;
  }

/** `only({ query, limits: new Map() })` where a `Next<Model, Msg>` is expected: the checker infers the type argument
   * from the argument, whose empty Map is a `Map<any, any>` that no typed Map can come from. The destination names the
   * same generic with the Model it holds, so the instance takes that one, and the Map is built as its Map. Null
   * without such a Map or Set in an argument, or when the destination is not an instance of the declared result. */
  function untypedCollectionInstance(lowerer: Lowerer, expr: ts.CallExpression, info: GenericFnInfo, rsig: ts.Signature): GenericInstance | null {
    if (expr.typeArguments || isJsSourceFile(expr.getSourceFile()) || !expr.arguments.some(holdsUntypedCollection) ||
        keyofConstrainedTypeParams(lowerer, info).size > 0) return null;
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
    const expected = lowerer.checker.getContextualType(expr);
    if (!declSig || !expected) return null;
    const declared = lowerer.checker.getReturnTypeOfSignature(declSig);
    const target = (t: ts.Type): unknown => t.getAliasSymbol() ??
      (t.flags & ts.TypeFlags.Object && (t as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference ? (t as ts.TypeReference).getTarget() : undefined);
    if (target(declared) === undefined || target(declared) !== target(expected)) return null;
    const tsBindings = new Map<ts.Symbol, ts.Type>(), bindings = new Map<ts.Symbol, IrType>();
    unifySignatureBindings(lowerer, info, rsig, bindings, tsBindings, { declared, inst: expected });
    if (bindings.size === 0) return null;
    unifySignatureBindings(lowerer, info, rsig, bindings, tsBindings);
    bindDefaultTypeParams(lowerer, info.typeParams, info.decl.typeParameters, bindings, tsBindings);
    return declaredInstance(lowerer, expr, info, declSig, bindings, tsBindings);
  }

  /** Whether an argument is, or is an object literal that holds, a `new Map()` or `new Set()` with no types of its own. */
  function holdsUntypedCollection(node: ts.Expression): boolean {
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    if (ts.isObjectLiteralExpression(node)) return node.properties.some((p) => ts.isPropertyAssignment(p) && holdsUntypedCollection(p.initializer));
    return ts.isNewExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === "Map" || node.expression.text === "Set") &&
      !node.typeArguments && (node.arguments?.length ?? 0) === 0;
  }

  /** The instance whose parameters and result are the declaration's, mapped under `bindings`. */
  function declaredInstance(lowerer: Lowerer, expr: ts.Expression, info: GenericFnInfo, declSig: ts.Signature,
    bindings: Map<ts.Symbol, IrType>, tsBindings: Map<ts.Symbol, ts.Type>, extraKey?: string, accepts?: (params: readonly ParamShape[], ret: IrType) => boolean): GenericInstance | null {
    const previous = lowerer.typeParamBindings;
    const previousTs = lowerer.typeParamTsBindings;
    const ofClass = info.member?.cls.genericInstance?.bindings;
    lowerer.typeParamBindings = ofClass ? new Map([...ofClass, ...bindings]) : bindings;
    lowerer.typeParamTsBindings = tsBindings;
    let params: ParamShape[];
    let returnType: IrType | null;
    try {
      params = paramShapes(lowerer, info.decl.parameters, declSig, (_param, i) => ts.isCallExpression(expr) && expr.arguments[i] || expr);
      const retTs = lowerer.checker.getReturnTypeOfSignature(declSig);
      returnType = iterableGeneratorReturn(lowerer, info.decl, retTs) ?? lowerer.mapTypeOf(retTs);
      if (returnType?.kind === "dyn") returnType = untypedCallResult(info.decl);
    } finally {
      lowerer.typeParamBindings = previous;
      lowerer.typeParamTsBindings = previousTs;
    }
    if (!returnType || accepts && !accepts(params, returnType)) return null;
    return internGenericInstance(lowerer, expr, info, params, lowerer.runtimeOptionalGenericReturnType(info.decl, returnType), () => bindings, { tsBindings, ...(extraKey ? { extraKey } : {}) });
  }

/** The one instance table both instantiation routes share: key identity IS
   * signature identity, so a call (`identity(1)`) and a pinned VALUE
   * (`const f: (x: number) => number = identity`) reuse one compiled
   * instance. `makeBindings` runs only for a NEW key (binding inference
   * costs checker walks). */
  function internGenericInstance(lowerer: Lowerer, blame: ts.Node,
    info: GenericFnInfo,
    params: ParamShape[],
    returnType: IrType,
    makeBindings: (tsBindings: Map<ts.Symbol, ts.Type>) => Map<ts.Symbol, IrType>,
    opts?: { extraKey?: string; tsBindings?: Map<ts.Symbol, ts.Type> },): GenericInstance {
    // keyof-constrained instantiations append their literal keys
    // (extraKey): the IR signature alone under-discriminates there — two
    // literals can map to one IR signature while their bodies read
    // different fields.
    const key = `${params.map((s) => typeKey(s.type)).join(",")}=>${typeKey(returnType)}${opts?.extraKey ?? ""}`;
    let inst = info.instances.get(key);
    if (!inst) {
      const depth = demandDepth(lowerer);
      if (depth >= MAX_GENERIC_DEPTH || info.instances.size >= MAX_GENERIC_FN_INSTANCES) {
        lowerer.unsupported(
          "SC1090",
          blame,
          `unbounded generic instantiation ('${info.baseName}' requested ` +
            `${MAX_GENERIC_DEPTH} instantiations deep — polymorphic recursion?)`,
        );
      }
      const tsBindings = opts?.tsBindings ?? new Map<ts.Symbol, ts.Type>();
      const bindings = makeBindings(tsBindings);
      if (tsUntyped() && !opts?.extraKey?.startsWith("@")) for (const tp of unseenTypeParams(lowerer, info, params, returnType, bindings)) { bindings.set(tp, ERASED); tsBindings.delete(tp); }
      // (One that only a conditional result names, `Promise<O extends Many ? T[] : T>`, has no argument to come from.)
      if (tsUntyped()) for (const tp of info.typeParams) if (!bindings.has(tp)) bindings.set(tp, ERASED);
      if (tsUntyped() && !opts?.extraKey?.startsWith("@") && [...bindings.values()].some((type) => !isPlainType(type))) {
        if (complete === info) throw new OneMoreInstance(params, returnType);
        info.countedInstances = (info.countedInstances ?? 0) + 1;
      }
      const rendered = info.typeParams
        .map((tp) => {
          // A literal-bound keyof parameter renders its literal — the
          // instance is per-literal, and '<…, string>' would misname it.
          const tsBound = tsBindings.get(tp);
          if (info.keyofTps?.has(tp) && tsBound?.isStringLiteralType()) {
            return JSON.stringify(tsBound.value);
          }
          const bound = bindings.get(tp);
          return bound ? lowerer.fmt(bound) : tp.name;
        })
        .join(", ");
      // Deep polymorphic recursion renders unbounded types — keep messages sane.
      const typeArgsText = `<${rendered.length > 80 ? rendered.slice(0, 77) + "..." : rendered}>`;
      inst = {
        name: keyedHelperName(lowerer, info.qualifiedName, key, "%"),
        ordinal: info.instances.size,
        params,
        returnType,
        bindings,
        tsBindings,
        typeArgsText,
        depth,
      };
      if (lowerer.headerContext) inst.headerOnly = true;
      info.instances.set(key, inst);
      lowerer.instantiationQueue.push({ info, inst });
    } else if (inst.headerOnly && !lowerer.headerContext) lowerer.ownDemandOf(info, inst);
    lowerer.noteGenericInstanceDemand(inst);
    return inst;
  }

/** Whether a type parameter ranges over a set of keys, so each literal it is bound to has an instance of its own: a
 * `keyof` constraint, or the same key set spelled through an alias or a literal union (`type PayloadEvent = keyof Events;
 * K extends PayloadEvent`, `K extends "a" | "b"`). Without the latter the client's `channelOf("setMode")` and
 * `channelOf("playerName")` shared one instance reading one channel. */
export function hasKeySetConstraint(lowerer: Lowerer, tpDecl: ts.TypeParameterDeclaration): boolean {
  if (tpDecl.constraint === undefined) return false;
  if (ts.isTypeOperatorNode(tpDecl.constraint) && tpDecl.constraint.operator === ts.SyntaxKind.KeyOfKeyword) return true;
  const constraint = lowerer.checker.getTypeFromTypeNode(tpDecl.constraint);
  const keys = constraint.isUnionType() ? ts.constituentTypes(constraint) : [constraint];
  return (constraint.flags & ts.TypeFlags.Index) !== 0 ||
    keys.every((k) => (k.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral)) !== 0);
}

/** The type parameters of `info` declared with a `keyof` CONSTRAINT
   * (`K extends keyof T`) — the parameters whose bound literal is semantic
   * (the body's `o[k]` reads the named field), computed once per info from
   * the declaration's syntax. */
  function keyofConstrainedTypeParams(lowerer: Lowerer, info: GenericFnInfo): Set<ts.Symbol> {
    if (info.keyofTps) return info.keyofTps;
    const out = new Set<ts.Symbol>();
    info.decl.typeParameters?.forEach((tpDecl, i) => {
      const sym = info.typeParams[i];
      if (sym && hasKeySetConstraint(lowerer, tpDecl)) out.add(sym);
    });
    info.keyofTps = out;
    return out;
  }

/** Type-parameter symbol → concrete IR type for one instantiation.
   * Explicit type arguments bind directly; the rest come from structurally
   * matching each DECLARED param/return type (which mentions the type
   * parameters) against the checker's INSTANTIATED one — the latter is the
   * former with the substitution applied, so the shapes are parallel by
   * construction. A type parameter left unbound only matters if the body
   * mentions it, where mapType fails and badType names the shape
   * (carrying the instantiation context). */
  export function inferTypeParamBindings(lowerer: Lowerer, expr: ts.CallExpression,
    info: GenericFnInfo,
    rsig: ts.Signature,
    tsBindings?: Map<ts.Symbol, ts.Type>,): Map<ts.Symbol, IrType> {
    const bindings = new Map<ts.Symbol, IrType>();
    expr.typeArguments?.forEach((ta, i) => {
      const tp = info.typeParams[i];
      if (!tp) return;
      const taT = lowerer.checker.getTypeFromTypeNode(ta);
      const mapped = lowerer.mapTypeOf(taT) ?? untypedSlotType(taT, (type) => lowerer.mapTypeOf(type));
      if (mapped) {
        bindings.set(tp, mapped);
        tsBindings?.set(tp, taT);
      }
    });
    unifySignatureBindings(lowerer, info, rsig, bindings, tsBindings);
    bindDefaultTypeParams(lowerer, info.typeParams, info.decl.typeParameters, bindings, tsBindings);
    return bindings;
  }

/** Type parameters still unbound after unification take their declared
   * DEFAULT (`<T = number>`), mapped — the checker already substituted the
   * default into every resolved signature, so this only fills the bindings
   * an instance body's mapType consults. */
  function bindDefaultTypeParams(lowerer: Lowerer, typeParams: readonly ts.Symbol[],
    typeParamDecls: readonly ts.TypeParameterDeclaration[] | undefined,
    bindings: Map<ts.Symbol, IrType>,
    tsBindings?: Map<ts.Symbol, ts.Type>,): void {
    typeParamDecls?.forEach((tpDecl, i) => {
      const tp = typeParams[i];
      if (!tp || bindings.has(tp) || !tpDecl.defaultType) return;
      const defT = lowerer.checker.getTypeFromTypeNode(tpDecl.defaultType);
      const mapped = lowerer.mapTypeOf(defT);
      if (mapped) {
        bindings.set(tp, mapped);
        tsBindings?.set(tp, defT);
      }
    });
  }

/** The structural half of binding inference: unify the DECLARED signature
   * (whose types mention the type parameters) against a TARGET signature
   * with the substitution applied — a call's resolved signature, or the
   * completed signature a VALUE reference is pinned to (the contextual
   * type's one call signature). Mutates `bindings`; already-bound
   * parameters (explicit type arguments) win. */
  function unifySignatureBindings(lowerer: Lowerer, info: GenericFnInfo,
    rsig: ts.Signature,
    bindings: Map<ts.Symbol, IrType>,
    tsBindings?: Map<ts.Symbol, ts.Type>,
    /** Only this pair, in place of the signature's parameters and result. */
    only?: { declared: ts.Type; inst: ts.Type },): void {
    const tpSet = new Set(info.typeParams);

    const seen = new Set<ts.Type>(); // recursive declared types must not loop
    // The identity-keyed set cannot catch LAZILY INFINITE anonymous types
    // (`function rec<T>(x: T) { return { deeper: <U>(y: U) => rec<[T, U]>(...) }; }`
    // — every property/signature walk instantiates FRESH type objects, and
    // no Reference target exists to shortcut on), so a depth cap bounds the
    // walk. Stopping only stops INFERENCE: a type parameter left unbound
    // surfaces as an ordinary mapping diagnostic later, never a wrong
    // binding — and every practical signature binds its parameters within
    // a few levels.
    const MAX_UNIFY_DEPTH = 24;
    // Instantiations of the SAME generic ALIAS (Partial<T> vs
    // Partial<Config>) unify by alias arguments: instantiation preserves
    // aliasSymbol/aliasTypeArguments, and the two argument lists are
    // parallel by construction. Without this, a mapped-type parameter
    // leaves T unbound — the declared `Partial<T>` has no resolvable
    // members for the property walk below (keyof T is unknown).
    const unifyAliasArguments = (declared: ts.Type, inst: ts.Type, depth: number): boolean => {
      const alias = declared.getAliasSymbol(), args = declared.getAliasTypeArguments(), instArgs = inst.getAliasTypeArguments();
      if (!alias || alias !== inst.getAliasSymbol() || args.length === 0 || instArgs.length !== args.length) return false;
      args.forEach((arg, i) => unify(arg, instArgs[i]!, depth + 1));
      return true;
    };
    const unify = (declared: ts.Type, inst: ts.Type, depth = 0): void => {
      if (depth > MAX_UNIFY_DEPTH) return;
      if (declared.flags & ts.TypeFlags.TypeParameter) {
        const sym: ts.Symbol | undefined = declared.getSymbol();
        if (sym && tpSet.has(sym)) {
          // The checker type records even when an explicit type argument
          // already bound the IrType: the raw type is the SAME binding
          // pre-widening, and first-hit-wins keeps the two maps parallel.
          // A generic body FORWARDING its own parameter (`pluck`'s
          // `pick(it, key)` binds pick's K to pluck's K) resolves through
          // the enclosing instantiation's ts bindings first — the literal
          // carries through the chain.
          if (tsBindings && !tsBindings.has(sym)) {
            tsBindings.set(sym, lowerer.typeParamTsResolver(inst) ?? inst);
          }
          if (!bindings.has(sym)) {
            const mapped = lowerer.mapTypeOf(inst) ?? untypedSlotType(inst, (type) => lowerer.mapTypeOf(type));
            // A visitor's inferred T can be void. It still binds the
            // return convention of `(node) => T`; discarding it leaves
            // the callback's return type spuriously uninstantiated.
            if (mapped) bindings.set(sym, mapped);
          }
        }
        return;
      }
      if (seen.has(declared)) return;
      seen.add(declared);
      // Optional-flavored unions (`x?: T` declares `T | undefined`): strip
      // the unit parts from both sides and unify the lone remaining pair.
      // Multi-part unions have no positional correspondence — skipped (an
      // unbound type parameter surfaces as a mapping diagnostic later).
      if (declared.isUnionType()) {
        const unitFlags = ts.TypeFlags.Undefined | ts.TypeFlags.Null;
        const declaredParts = ts.constituentTypes(declared);
        const declaredUnits = declaredParts.reduce((flags, t) => flags | (t.flags & unitFlags), 0);
        const dParts = declaredParts.filter((t) => !(t.flags & unitFlags));
        const iParts: readonly ts.Type[] = inst.isUnionType() ? ts.constituentTypes(inst).filter((t) => !(t.flags & declaredUnits)) : [inst];
        if (dParts.length === 1 && iParts.length === 1) unify(dParts[0]!, iParts[0]!, depth + 1);
        else if (dParts.length === 1 && iParts.length > 1 &&
                 iParts.every((t) => (t.flags & unitFlags) === 0)) {
          // T | undefined can receive boolean | undefined: boolean itself
          // has two literal arms. There is still one declared data slot,
          // so match it against the whole remaining union. Removing null
          // too is safe only when no undeclared null arm remains.
          unify(dParts[0]!, lowerer.checker.getNonNullableType(inst), depth + 1);
        } else if (dParts.length > 1 && !unifyAliasArguments(declared, inst, depth)) { // (`Msg<Props, Hit>`, a tagged union)
          // `Promise<T> | T` (a handler that may answer now or later), `T | T[]`: a declared part that references a
          // generic unifies with the ONE instance part referencing the same generic (instantiation keeps the
          // reference, so `Promise<X> | X` holds exactly one Promise part unless X itself carries one), and the bare
          // type parameter binds from it.
          const targetOf = (t: ts.Type): ts.Type | undefined =>
            t.flags & ts.TypeFlags.Object && (t as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference
              ? (t as ts.TypeReference).getTarget() : undefined;
          for (const dp of dParts) {
            const target = targetOf(dp);
            if (target === undefined) continue;
            const matches = iParts.filter((ip) => targetOf(ip) === target);
            if (matches.length === 1) unify(dp, matches[0]!, depth + 1);
          }
        }
        return;
      }
      if (unifyAliasArguments(declared, inst, depth)) return;
      // References to the SAME generic (Promise<T> vs Promise<string>, or
      // any interface reference) unify by type ARGUMENTS only. Walking
      // members instead diverges: a self-referential member like Promise's
      // `then<U>(...): Promise<U>` instantiates a FRESH type object on
      // every property read, so an identity-keyed visited set never trips.
      const dRef = declared as ts.TypeReference;
      const iRef = inst as ts.TypeReference;
      if (
        declared.flags & ts.TypeFlags.Object &&
        inst.flags & ts.TypeFlags.Object &&
        (declared as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference &&
        (inst as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference &&
        dRef.getTarget() === iRef.getTarget()
      ) {
        const dArgs = lowerer.checker.getTypeArguments(dRef);
        const iArgs = lowerer.checker.getTypeArguments(iRef);
        dArgs.forEach((da, i) => {
          const ia = iArgs[i];
          if (ia) unify(da, ia, depth + 1);
        });
        return;
      }
      if (lowerer.checker.isArrayType(declared) && lowerer.checker.isArrayType(inst)) {
        const dElem = lowerer.checker.getTypeArguments(declared as ts.TypeReference)[0];
        const iElem = lowerer.checker.getTypeArguments(inst as ts.TypeReference)[0];
        if (dElem && iElem) unify(dElem, iElem, depth + 1);
        return;
      }
      const dSigs = lowerer.checker.getCallSignatures(declared);
      const iSigs = lowerer.checker.getCallSignatures(inst);
      if (dSigs.length === 1 && iSigs.length === 1) {
        const ds = dSigs[0]!;
        const is = iSigs[0]!;
        const instanceParams = is.getParameters();
        ds.getParameters().forEach((dp, i) => {
          const ip = instanceParams[i];
          if (ip) unify(lowerer.checker.getTypeOfSymbol(dp), lowerer.checker.getTypeOfSymbol(ip), depth + 1);
        });
        unify(lowerer.checker.getReturnTypeOfSignature(ds), lowerer.checker.getReturnTypeOfSignature(is), depth + 1);
        return;
      }
      if (declared.flags & ts.TypeFlags.Object) {
        for (const dp of lowerer.checker.getPropertiesOfType(declared)) {
          const ip = lowerer.checker.getPropertyOfType(inst, dp.name);
          if (ip) unify(lowerer.checker.getTypeOfSymbol(dp), lowerer.checker.getTypeOfSymbol(ip), depth + 1);
        }
      }
    };

    if (only) return unify(only.declared, only.inst);
    const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
    if (declSig) {
      const instanceParams = rsig.getParameters();
      declSig.getParameters().forEach((dp, i) => {
        const ip = instanceParams[i];
        if (ip) unify(lowerer.checker.getTypeOfSymbol(dp), lowerer.checker.getTypeOfSymbol(ip));
      });
      unify(
        lowerer.checker.getReturnTypeOfSignature(declSig),
        lowerer.checker.getReturnTypeOfSignature(rsig),
      );
    }
  }

/** Lowers ONE monomorphic instance of a generic function: the same body
   * AST, re-lowered with the type parameters bound (threaded into every
   * mapType call via typeParamResolver — the checker keeps reporting the
   * unsubstituted `T`s inside the body). Coverage stats count a base
   * function's statements once: only the FIRST instance contributes. */
  export function lowerGenericInstance(lowerer: Lowerer, info: GenericFnInfo, inst: GenericInstance): IrFunction {
    const decl = info.decl;
    const cls = info.member?.cls ?? null;
    const prevBindings = lowerer.typeParamBindings;
    const prevContext = lowerer.instantiationContext;
    const prevSuppress = lowerer.suppressStats;
    const prevClass = lowerer.currentClass;
    const prevImplicit = lowerer.implicitParamTypes;
    // A generic METHOD of a generic-class INSTANTIATION lowers under BOTH
    // binding sets: the receiver instantiation's class type parameters
    // underneath, the method instantiation's own on top (disjoint symbol
    // sets — tsc rejects shadowing a class type parameter in a method).
    const clsBindings = cls?.genericInstance?.bindings;
    lowerer.typeParamBindings = clsBindings
      ? new Map([...clsBindings, ...inst.bindings])
      : inst.bindings;
    // The ts-level bindings ride along: `T[K]` and literal-keyed `o[k]`
    // reads inside the body resolve through the bound CHECKER types
    // (typeParamTsResolver). Generic-class instantiations carry no
    // ts-level bindings (their type arguments widened at the reference),
    // so only the method instantiation's own map installs.
    const prevTsBindings = lowerer.typeParamTsBindings;
    lowerer.typeParamTsBindings = inst.tsBindings ?? null;
    // Implicit-any instances thread their param bindings through typeOf
    // (the checker reports `any` inside the body — there is no T for
    // mapType to substitute); see the implicit-monomorphization section.
    lowerer.implicitParamTypes =
      info.implicitParams !== undefined ? (inst.implicitArgTypes ?? new Map()) : null;
    lowerer.instantiationContext = `instantiating '${info.baseName}' with ${inst.typeArgsText}`;
    // Coverage counts a generic source body once: re-instantiations of the
    // method AND re-instantiations of the declaring generic class re-visit
    // the same source lines.
    lowerer.suppressStats = inst.ordinal > 0 || (cls?.genericInstance?.ordinal ?? 0) > 0;
    // A generic ASYNC instance is an async IrFunction like any other: the
    // body returns the resolved promise's INNER type, calls enter through
    // the instance's own spawn wrapper (the emitter routes by fn.async),
    // and awaits park this instance's fibers.
    const isAsync = decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    const nameBlame: ts.Node = (ts.isArrowFunction(decl) ? undefined : decl.name) ?? decl;
    const isGenerator = decl.asteriskToken !== undefined;
    if (isAsync && !isGenerator && inst.returnType.kind !== "promise") {
      lowerer.badType(nameBlame, lowerer.checker.getTypeAtLocation(nameBlame));
    }
    // A generic GENERATOR instance mirrors async: the body returns the
    // resolved TReturn channel, calls enter through the instance's own
    // gen-spawn wrapper (the emitter routes by fn.generator).
    if (
      isGenerator &&
      (inst.returnType.kind !== "generator" || (inst.returnType.async === true) !== isAsync)
    ) {
      lowerer.badType(nameBlame, lowerer.checker.getTypeAtLocation(nameBlame));
    }
    let bodyReturn = isGenerator
      ? lowerer.genBodyReturnType(inst.returnType)
      : lowerer.bodyReturnType(isAsync, inst.returnType);
    const fnCtx = newFnCtx(false, null, null, bodyReturn);
    fnCtx.isAsync = isAsync;
    fnCtx.moduleRoot = true;
    // Implicit-any instances whose declared return did not map lower in
    // return-INFERENCE mode: `return` statements record here bare, and the
    // post-pass (resolveInferredReturn) settles the type and wraps them.
    if (inst.implicitInferReturn) fnCtx.inferReturn = { entries: [] };
    if (cls && info.member!.kind === "method") lowerer.currentClass = cls;
    if (isGenerator && inst.returnType.kind === "generator") {
      fnCtx.generator = generatorMeta(lowerer, inst.returnType);
    }
    lowerer.fnStack.push(fnCtx);
    lowerer.localClassInstantiations.push({ owner: decl, name: inst.name });
    try {
      // Static specializations bind lexical this only when the caller
      // proved its exact receiver. Other instances retain the fence;
      // super remains unsupported. Arrows inherit the lexical receiver.
      if (info.member?.kind === "static" && decl.body) {
        rejectStaticThis(
          lowerer,
          decl.body,
          (keyword) => `'${keyword}' in static methods (it names the RECEIVER class — a dynamic value; reference the class by name instead)`,
          false, info.staticReceiver !== undefined,
        );
      }
      const params: IrParam[] = [];
      const receiverInit: IrStmt[] = [];
      if (info.staticReceiver) {
        const value = lowerer.classValueRef(info.staticReceiver, decl);
        const local = lowerer.declareThis(value.type);
        receiverInit.push({ kind: "varDecl", localId: local.id, init: value, loc: locOf(decl) });
      }
      if (cls && info.member!.kind === "method") {
        // Instance methods take `this` as param 0, exactly like plain
        // `%C.method` functions (lowerClassMethodMemberInner).
        const thisType: IrType = { kind: "object", className: cls.def.name };
        const thisLocal = lowerer.declareThis(thisType);
        params.push({ localId: thisLocal.id, name: "this", type: thisType });
      } else if (!info.member && !info.staticReceiver && isJsSourceFile(decl.getSourceFile()) && !ts.isArrowFunction(decl) && holdsReceiver(decl)) {
        const receiver = lowerer.declareThis(DYN);
        receiverInit.push(receiverAtEntry(receiver, isGenerator, locOf(decl)));
      }
      // Default-param initializers lower per instance, with the bindings
      // threaded — a default mentioning T resolves like any body expression.
      const declared = lowerer.declareParams(decl.parameters, inst.params);
      params.push(...declared.params);
      const body = [...receiverInit, ...declared.prologue];
      const bodyBlock = blockBodyOf(decl);
      if (bodyBlock) {
        body.push(...lowerer.lowerStmts(bodyBlock.statements));
        if (fnCtx.inferReturn) {
          bodyReturn = resolveInferredReturn(lowerer, inst, fnCtx.inferReturn, body, decl);
          inst.returnType = bodyReturn;
        }
        appendImplicitUndefinedReturn(lowerer, body, bodyReturn, locOf(decl));
      } else if (ts.isArrowFunction(decl) && decl.body !== undefined && !ts.isBlock(decl.body)) {
        // A concise arrow body: the expression IS the return value —
        // generic properties (`id: <T>(x: T) => x`), and implicit-any
        // local arrows (`(cmd) => [cmd.name()].concat(cmd.aliases())`),
        // whose inferred return is simply the expression's own type.
        if (fnCtx.inferReturn) {
          const value = lowerer.lowerExpr(decl.body);
          if (value.type.kind === "void") {
            body.push({ kind: "exprStmt", expr: value, loc: locOf(decl.body) });
            bodyReturn = resolveInferredReturn(lowerer, inst, fnCtx.inferReturn, body, decl);
            inst.returnType = bodyReturn;
            appendImplicitUndefinedReturn(lowerer, body, bodyReturn, locOf(decl));
          } else {
            const stmt: IrStmt = { kind: "return", value, loc: locOf(decl.body) };
            fnCtx.inferReturn.entries.push({ stmt, node: decl.body });
            body.push(stmt);
            bodyReturn = resolveInferredReturn(lowerer, inst, fnCtx.inferReturn, body, decl);
            inst.returnType = bodyReturn;
          }
        } else {
          const value = lowerer.lowerExprExpecting(decl.body, bodyReturn);
          if (bodyReturn.kind === "void") {
            body.push({ kind: "exprStmt", expr: value, loc: locOf(decl.body) });
          } else {
            body.push({ kind: "return", value, loc: locOf(decl.body) });
          }
        }
      } else {
        lowerer.unsupported("SC1090", decl, "function declarations whose block body the frontend cannot locate");
      }
      const fn: IrFunction = {
        name: inst.name,
        sourceName: info.baseName,
        jsLength: jsLengthOf(decl.parameters),
        ...(!isAsync && !decl.asteriskToken && (ts.isFunctionDeclaration(decl) || ts.isFunctionExpression(decl)) ? { ownsPrototype: true as const } : {}),
        params,
        returnType: bodyReturn,
        locals: lowerer.ctx.locals,
        body,
        loc: locOf(decl),
      };
      if (isAsync) fn.async = true;
      if (fnCtx.generator) fn.generator = fnCtx.generator;
      return fn;
    } finally {
      lowerer.fnStack.pop();
      lowerer.currentClass = prevClass;
      lowerer.typeParamBindings = prevBindings;
      lowerer.typeParamTsBindings = prevTsBindings;
      lowerer.implicitParamTypes = prevImplicit;
      lowerer.instantiationContext = prevContext;
      lowerer.localClassInstantiations.pop();
      lowerer.suppressStats = prevSuppress;
    }
  }

/** The return-inference post-pass of an implicit-any instance: unify the
   * recorded return statements' value types into the instance's settled
   * return type, then wrap each return to it — arm values wrap into the
   * union, dyn-convertible values ride dynFrom, and a value that cannot
   * ride the settled type converts ITS return statement into the standard
   * per-statement runtime fence (JS sources defer fences to runtime).
   *
   * The settled type: the one distinct value type when every return
   * agrees; `T | undefined` when a bare `return;` or possible fallthrough
   * adds JS's undefined; DYN when returns disagree (the checked-dynamic
   * result slot — today's shape). Same-key recursion PINNED the fallback
   * type mid-lowering (callers already hold it), so a pinned instance
   * keeps it and the wrap pass coerces every return to the pin. Callers
   * store the settled type on their full instance; this narrower view
   * can be a structural copy in native builds. */
  function resolveInferredReturn(lowerer: Lowerer, inst: Pick<GenericInstance, "returnType" | "returnPinned">,
    infer: NonNullable<import("./lowerer.js").FnCtx["inferReturn"]>,
    body: IrStmt[],
    decl: ts.Node,): IrType {
    // The conservative completion test appendImplicitUndefinedReturn uses:
    // a body whose last statement isn't a terminator may complete without
    // returning — JS answers undefined.
    const last = body[body.length - 1];
    const mayFallThrough =
      !last || !(last.kind === "return" || last.kind === "throw" || last.kind === "rethrow" || last.kind === "runtimeFence");
    const sawBare =
      mayFallThrough || infer.entries.some((e) => e.stmt.kind === "return" && (e.stmt.value === null || e.stmt.value === undefined));
    let final: IrType;
    if (inst.returnPinned) {
      final = inst.returnType;
    } else {
      const distinct: IrType[] = [];
      for (const e of infer.entries) {
        if (e.stmt.kind !== "return" || e.stmt.value === null || e.stmt.value === undefined) continue;
        const type = e.stmt.value.type;
        if (!distinct.some((t) => typeEquals(t, type))) distinct.push(type);
      }
      if (distinct.length === 0) {
        final = DYN; // no valued return: JS completes with undefined — the dyn undefined, today's slot
      } else if (distinct.length === 1) {
        const t = distinct[0]!;
        final = isUnitType(t) ? DYN : !sawBare ? t : t.kind === "dyn" ? DYN : (lowerer.withUndefinedArmOf(t) ?? DYN);
      } else {
        final = DYN; // disagreeing returns: the checked-dynamic join
      }
    }
    // The wrap pass: settle every recorded return onto `final`, in place.
    // Write through the stored union arm: optional-field widening on a
    // local alias can otherwise introduce a record copy in native builds.
    for (const e of infer.entries) {
      if (e.stmt.kind !== "return") continue;
      const diagsBefore = lowerer.diags.length;
      try {
        if (e.stmt.value === null || e.stmt.value === undefined) {
          if (final.kind === "dyn") e.stmt.value = dynUndefinedExpr(e.stmt.loc);
          else if (final.kind === "union") {
            const wrapped = lowerer.wrappedUndefined(final, e.stmt.loc);
            if (!wrapped) {
              lowerer.unsupported("SC1090", e.node ?? decl, `bare 'return' in a function whose inferred return type is '${lowerer.fmt(final)}'`);
            }
            e.stmt.value = wrapped;
          }
          // void final: bare return stands as-is
        } else if (!typeEquals(e.stmt.value.type, final)) {
          e.stmt.value = lowerer.coerceInto(e.node ?? decl, e.stmt.value, final);
        }
      } catch (err) {
        if (!(err instanceof PoisonError)) throw err;
        // The per-return fence: this value cannot ride the settled type —
        // executing THIS return throws the recorded reason (the JS
        // per-statement deferral, applied to one return of an instance).
        const captured = lowerer.diags.splice(diagsBefore);
        const ice = captured.filter((d) => d.code === "SC9001");
        if (ice.length > 0) lowerer.diags.push(...ice);
        lowerer.runtimeFences.push(...captured.filter((d) => d.code !== "SC9001"));
        const first = captured.find((d) => d.code !== "SC9001");
        const mutable = e.stmt as unknown as Record<string, unknown>;
        delete mutable["value"];
        mutable["kind"] = "runtimeFence";
        mutable["code"] = first?.code ?? "SC1090";
        mutable["message"] = first
          ? `${first.message} [${first.code}]`
          : "this return value has no lowering onto the instance's settled return type [SC1090]";
      }
    }
    return final;
  }

/** A generic function taken as a VALUE, monomorphized by flow. A function
   * value needs ONE concrete signature; tsc pins one at exactly two
   * reference shapes — an instantiation EXPRESSION (`identity<number>`,
   * whose own checker type is the substituted signature) and a reference
   * whose CONTEXTUAL type completes the signature (`const f: (x: number) =>
   * number = identity`, `take(identity)`). The declared signature unifies
   * against the pinned one to recover the bindings; the instance then
   * registers in the SAME table call sites use (one compiled copy per
   * signature however it is reached), and the value is the instance's
   * zero-capture closure — `f === f` holds within an instantiation, the
   * declared-function identity rule. References with no pinning context
   * (the slot keeps `<T>(x: T) => T`) fence by name. */
  export function lowerGenericFnValue(lowerer: Lowerer, ref: ts.Expression, info: GenericFnInfo): IrExpr {
    if (!tsUntyped() || info.implicitParams || isJsSourceFile(info.decl.getSourceFile())) return typedGenericFnValue(lowerer, ref, info);
    // Without a signature that names the type arguments: the instance whose type parameters are untyped, as an untyped value.
    return retrying(lowerer, ref, () => typedGenericFnValue(lowerer, ref, info), () => {
      const instance = untypedInstance(lowerer, ref, info);
      if (!instance) return null;
      lowerer.noteEdge(instance.name);
      const closure: IrExpr = { kind: "closure", fnName: instance.name, captures: [], type: funcTypeFromParamShapes(instance.params, instance.returnType), loc: locOf(ref) };
      return lowerer.dynConvertible(closure.type) ? lowerer.coerceInto(ref, closure, DYN) : null;
    });
  }

  function typedGenericFnValue(lowerer: Lowerer, ref: ts.Expression, info: GenericFnInfo): IrExpr {
    const loc = locOf(ref);
    // An IMPLICIT-ANY function taken as a VALUE: indirect calls carry no
    // per-site types to bind, so the value is the all-dyn DEFAULT
    // instance's closure — today's compiled body exactly (one interned
    // closure per function, so `f === f` holds like any declaration).
    if (info.implicitParams) {
      const inst = implicitDefaultInstance(lowerer, ref, info);
      const funcType: IrType = funcTypeFromParamShapes(inst.params, inst.returnType);
      lowerer.requireExactArityValue(ref, ref, inst.params, funcType);
      lowerer.noteEdge(inst.name);
      return { kind: "closure", fnName: inst.name, captures: [], type: funcType, loc };
    }
    const fenceUnpinned: () => never = () =>
      lowerer.unsupported(
        "SC1090",
        ref,
        `generic functions as values without a pinned concrete signature (annotate the destination — e.g. 'const f: (x: number) => number = ${info.baseName}' — instantiate explicitly ('${info.baseName}<number>'), or call '${info.baseName}' directly)`,
      );
    // The PINNING type: an instantiation expression's own checker type
    // (explicit type arguments applied), else the reference's contextual
    // type — the slot or argument the value flows into. Namespace/CJS
    // member paths delegate the member NAME here (`lib.tag` hands over
    // `tag`), and the checker hangs the contextual type on the whole
    // property access — hop to it.
    const ctxNode =
      ref.parent !== undefined && ts.isPropertyAccessExpression(ref.parent) && ref.parent.name === ref
        ? ref.parent
        : ref;
    const pinT = ts.isExpressionWithTypeArguments(ref)
      ? lowerer.typeOf(ref)
      : lowerer.checker.getContextualType(ctxNode);
    let target: ts.Signature | null = null;
    if (pinT) {
      const sigs = lowerer.checker.getCallSignatures(pinT);
      if (sigs.length === 1) target = sigs[0]!;
      else if (sigs.length === 0 && pinT.isUnionType()) {
        // A `Fn | undefined`-flavored slot: the value can only inhabit the
        // one callable arm — judge by it (the requireExactArityValue union
        // rule).
        const callable = ts.constituentTypes(pinT).map((t) => lowerer.checker.getCallSignatures(t)).filter((s) => s.length === 1);
        if (callable.length === 1) target = callable[0]![0]!;
      }
    }
    if (!target) fenceUnpinned();
    const bindings = new Map<ts.Symbol, IrType>();
    unifySignatureBindings(lowerer, info, target, bindings);
    const hofBinding = runtimeOptionalHofGenericBinding(lowerer, ref, info);
    if (hofBinding) bindings.set(hofBinding.typeParam, hofBinding.type);
    bindDefaultTypeParams(lowerer, info.typeParams, info.decl.typeParameters, bindings);
    // A pinning signature that itself keeps type parameters (`let g: <T>(x:
    // T) => T = identity` — storing the generic signature as such) binds
    // nothing: mapType answers null for an unsubstituted parameter.
    if (info.typeParams.some((tp) => !bindings.get(tp))) fenceUnpinned();
    const inst = genericValueInstance(lowerer, ref, info, bindings);
    // The value's type is the completed ABI signature. Typed rest keeps its
    // packed-array slot; dynRest stays hidden behind the rest marker.
    const funcType: IrType = funcTypeFromParamShapes(inst.params, inst.returnType);
    lowerer.requireExactArityValue(ref, ref, inst.params, funcType);
    lowerer.noteEdge(inst.name);
    return { kind: "closure", fnName: inst.name, captures: [], type: funcType, loc };
  }

/** The ERASED instance of a generic declaration read as a value with no pinning signature (a class method taken through the dynamic
 * model: prototype reflection, an untyped property read): each type parameter binds its constraint (as TypeScript erases it), or the
 * checked-dynamic DYN when it has none or the constraint does not map. null when a type parameter is semantic (keyof-constrained). */
export function canEraseGenericInstance(lowerer: Lowerer, info: GenericFnInfo): boolean {
  return !info.implicitParams && (untypedWhole(info) || keyofConstrainedTypeParams(lowerer, info).size === 0) && erasedSignatureMaps(lowerer, info);
}
/** Under the untyped fallback the instance is the one whose type parameters are untyped: what their constraints and defaults
 * say (`TS extends any[] = []`, `T extends IDisposable`) would drop or copy what untyped code passes. */
const untypedWhole = (info: GenericFnInfo): boolean => tsUntyped() && info.typeParams.length > 0 && !isJsSourceFile(info.decl.getSourceFile());
export function erasedGenericInstance(lowerer: Lowerer, blame: ts.Node, info: GenericFnInfo): GenericInstance | null {
  if (!info.implicitParams && untypedWhole(info)) return untypedInstance(lowerer, blame as ts.Expression, info);
  if (info.implicitParams || keyofConstrainedTypeParams(lowerer, info).size > 0) return null;
  return genericValueInstance(lowerer, blame as ts.Expression, info, erasedBindings(lowerer, info));
}

function erasedBindings(lowerer: Lowerer, info: GenericFnInfo): Map<ts.Symbol, IrType> {
  if (untypedWhole(info)) return new Map(info.typeParams.map((tp) => [tp, ERASED]));
  const bindings = new Map<ts.Symbol, IrType>();
  const tsBindings = new Map<ts.Symbol, ts.Type>();
  bindDefaultTypeParams(lowerer, info.typeParams, info.decl.typeParameters, bindings, tsBindings);
  info.typeParams.forEach((tp, i) => {
    if (bindings.has(tp)) return;
    const constraint = info.decl.typeParameters?.[i]?.constraint;
    const mapped = constraint === undefined ? null : lowerer.mapTypeOf(lowerer.checker.getTypeFromTypeNode(constraint));
    bindings.set(tp, mapped ?? DYN);
  });
  return bindings;
}

/** Whether the erased signature's parameters and result all map. One that does not (`make<T>(View: { new (…): T;
 * readonly SIZE: number }): T` with T unknown: no class to construct) has no erased instance, and a use that needs one
 * (the class's prototype exposed whole, an untyped read of the method) refuses where it happens instead of refusing
 * the method's declaration. JavaScript declarations keep their own parameter rules (paramShapes). A method of a generic
 * class instance reads the class's type parameters under the instance's bindings, as declaredInstance lowers it
 * (`map<N>(fn: (value: T) => N)` in `Observable<Layout>`). */
function erasedSignatureMaps(lowerer: Lowerer, info: GenericFnInfo): boolean {
  if (isJsSourceFile(info.decl.getSourceFile())) return true;
  const signature = lowerer.checker.getSignatureFromDeclaration(info.decl);
  if (!signature) return true; // genericValueInstance reports this form
  const previous = lowerer.typeParamBindings, ofClass = info.member?.cls.genericInstance?.bindings, erased = erasedBindings(lowerer, info);
  lowerer.typeParamBindings = ofClass ? new Map([...ofClass, ...erased]) : erased;
  try {
    const symbols = signature.getParameters();
    return symbols.every((symbol) => lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(symbol)) !== null) &&
      lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(signature)) !== null;
  } finally {
    lowerer.typeParamBindings = previous;
  }
}

function runtimeOptionalHofGenericBinding(
  lowerer: Lowerer,
  ref: ts.Expression,
  info: GenericFnInfo,
): { typeParam: ts.Symbol; type: IrType } | null {
  let argument = ref;
  while (argument.parent && ts.isParenthesizedExpression(argument.parent)) argument = argument.parent;
  const call = argument.parent;
  if (!ts.isCallExpression(call) || call.arguments[0] !== argument) return null;
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== "map") return null;
  if (!lowerer.isStdlibMember(call.expression)) return null;
  const receiver = lowerer.mapTypeOf(lowerer.typeOf(call.expression.expression));
  if (receiver?.kind !== "array") return null;
  const parameter = info.decl.parameters[0];
  if (!parameter || !ts.isIdentifier(parameter.name)) return null;
  const parameterType = lowerer.typeOf(parameter.name);
  if ((parameterType.flags & ts.TypeFlags.TypeParameter) === 0) return null;
  const typeParam = parameterType.getSymbol();
  if (!typeParam || !info.typeParams.includes(typeParam)) return null;
  return { typeParam, type: lowerer.runtimeOptionalType(receiver.elem) };
}

/** The instance a pinned VALUE reference names: the declaration's modes
   * over the DECLARED types mapped under the bindings (mapType's resolver
   * substitutes — the instance-body trick), which is the same result the
   * call path computes from the resolved signature, so both routes land on
   * one instance per key. */
  function genericValueInstance(lowerer: Lowerer, ref: ts.Expression,
    info: GenericFnInfo,
    bindings: Map<ts.Symbol, IrType>,): GenericInstance {
    const prevBindings = lowerer.typeParamBindings;
    const prevContext = lowerer.instantiationContext;
    const rendered = info.typeParams
      .map((tp) => {
        const bound = bindings.get(tp);
        return bound ? lowerer.fmt(bound) : tp.name;
      })
      .join(", ");
    lowerer.typeParamBindings = bindings;
    lowerer.instantiationContext = `instantiating '${info.baseName}' with <${rendered.length > 80 ? rendered.slice(0, 77) + "..." : rendered}>`;
    try {
      const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
      if (!declSig) lowerer.unsupported("SC1090", ref, "this function form");
      const params = paramShapes(lowerer, info.decl.parameters, declSig);
      const retTs = lowerer.checker.getReturnTypeOfSignature(declSig);
      const returnType = iterableGeneratorReturn(lowerer, info.decl, retTs) ?? lowerer.mapTypeOf(retTs);
      if (!returnType) {
        fenceGenericSignatureResult(lowerer, ref, retTs);
        lowerer.badType(ref, retTs);
      }
      return internGenericInstance(lowerer, ref, info, params, returnType, () => bindings);
    } finally {
      lowerer.typeParamBindings = prevBindings;
      lowerer.instantiationContext = prevContext;
    }
  }

/* ── implicit-any monomorphization (npm-static JS) ─────────────────────
 *
 * A JS function whose signature carries UNTYPED parameters is, morally, a
 * generic function: the author wrote it for whatever the call sites pass.
 * Inside an opted-in npm-static package the frontend treats each bindable
 * implicit-any parameter as an implicit TYPE parameter and instantiates
 * the body per call site over the WIDENED checker types of the arguments —
 * the generic-binding machinery verbatim, with two twists:
 *
 *   1. The checker reports `any` INSIDE the body (there is no `T` for
 *      mapType to substitute), so the binding threads through the
 *      Lowerer's typeOf instead: an identifier reference to a bound param
 *      whose checker answer is still `any` answers the bound ts.Type, and
 *      every receiver-typed lowering downstream (field targets, method
 *      dispatch, narrowing) sees the concrete type. Where tsc's own
 *      flow analysis DID narrow the `any` (typeof/instanceof guards), a
 *      narrow CONSISTENT with the binding wins (it is the binding, or an
 *      arm of it); a contradicting narrow — the statically-dead branch of
 *      a typeof dispatch this instantiation cannot take — answers the
 *      bound type, so dead branches fence honestly instead of lowering
 *      the live value under a lying type.
 *   2. The instance's RETURN type cannot come from the checker when the
 *      params poisoned it to `any`: instances lower EAGERLY at first
 *      demand (nested body lowering, the lambda discipline) and infer the
 *      return from the lowered return statements; same-key recursion
 *      observes the checker-fallback type ("pinned") and the post-pass
 *      coerces every return to the settled type — per-return fences where
 *      a value cannot ride it. Bounded: MAX_GENERIC_DEPTH links of
 *      instantiation chain, the polymorphic-recursion cap.
 *
 * Bindings are SOUND by construction: the bound type is the argument's own
 * checker type at the call site (never a guess), a param the body ever
 * WRITES is not bindable (it stays checked-dynamic — `options = options
 * || {}` keeps today's story), and an argument whose type does not map
 * statically binds the checked-dynamic DYN — the all-dyn instance IS
 * today's compiled body, so nothing regresses where nothing binds. */

/** The npm-static gate: implicit-any monomorphization applies to functions
   * DECLARED in an opted-in package's JS files (user JS keeps today's
   * checked-dynamic story until the corpus is re-baselined). */
  export function implicitMonoFile(sf: ts.SourceFile): boolean {
    return isJsSourceFile(sf) && npmStaticPackageOfPath(sf.fileName) !== null;
  }

/** True when the body (or a nested function capturing it) ever WRITES the
   * parameter symbol — assignment, compound assignment, ++/--, a
   * destructuring-assignment target, or a for-in/of cursor. A written
   * param's binding could lie after the write, so it stays dyn. */
  function paramWrittenInBody(lowerer: Lowerer, body: ts.Node, sym: ts.Symbol, name: string): boolean {
    let written = false;
    const targetsSym = (e: ts.Expression): boolean => {
      let n: ts.Expression = e;
      while (ts.isParenthesizedExpression(n)) n = n.expression;
      if (ts.isIdentifier(n) && n.text === name) {
        return lowerer.checker.getSymbolAtLocation(n) === sym;
      }
      // Destructuring-assignment patterns ([a] = xs, {a} = o): any
      // identifier inside the target literal counts (conservative — a
      // nested `a.b` member write through the pattern is a write THROUGH,
      // not a rebind, but patterns are rare enough to over-approximate).
      if (ts.isArrayLiteralExpression(n) || ts.isObjectLiteralExpression(n)) {
        let hit = false;
        const scan = (m: ts.Node): void => {
          if (hit) return;
          if (ts.isIdentifier(m) && m.text === name && lowerer.checker.getSymbolAtLocation(m) === sym) {
            hit = true;
            return;
          }
          m.forEachChild(scan);
        };
        scan(n);
        return hit;
      }
      return false;
    };
    const walk = (n: ts.Node): void => {
      if (written) return;
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        const isAssign = k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;
        if (isAssign && targetsSym(n.left)) {
          written = true;
          return;
        }
      }
      if (
        (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken) &&
        targetsSym(n.operand)
      ) {
        written = true;
        return;
      }
      if (
        (ts.isForInStatement(n) || ts.isForOfStatement(n)) &&
        !ts.isVariableDeclarationList(n.initializer) &&
        ts.isExpression(n.initializer) &&
        targetsSym(n.initializer)
      ) {
        written = true;
        return;
      }
      n.forEachChild(walk);
    };
    walk(body);
    return written;
  }

  function broadPromiseParam(lowerer: Lowerer, type: ts.Type): boolean {
    const mapped = lowerer.mapTypeOf(type);
    const arms = mapped?.kind === "union"
      ? lowerer.unions.get(mapped.unionId)?.arms
      : mapped === null ? undefined : [mapped];
    return !!arms &&
      arms.some((arm) => arm.kind === "promise" && arm.inner.kind === "dyn") &&
      arms.every((arm) => isUnitType(arm) || (arm.kind === "promise" && arm.inner.kind === "dyn"));
  }

/** The implicit-type-parameter slots of a JS function-like: parallel to
   * decl.parameters, the param SYMBOL where the slot is a bindable
   * implicit param (identifier-named, broad inferred/JSDoc type, not
   * rest/optional/defaulted, never written), null elsewhere. Package JS
   * methods may also specialize class parameters: JSDoc names a nominal
   * class even when the body accepts other objects with the same members.
   * Null overall when nothing qualifies — the declaration keeps its ABI. */
  export function implicitAnyParamSymbolsOf(lowerer: Lowerer,
    decl: ts.FunctionDeclaration | ts.MethodDeclaration | ts.FunctionExpression | ts.ArrowFunction,
    classParams = false,): (ts.Symbol | null)[] | null {
    if (!decl.body) return null;
    if (decl.asteriskToken) return null;
    if (decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return null;
    if (decl.typeParameters !== undefined) return null; // real generics own the machinery
    if (decl.parameters.length === 0) return null;
    // The variadic-`arguments` form keeps its dynRest story whole.
    if (bodyReadsArguments(decl)) return null;
    let any = false;
    const out = decl.parameters.map((param): ts.Symbol | null => {
      if (!ts.isIdentifier(param.name)) return null;
      if (param.dotDotDotToken || param.questionToken || param.initializer) return null;
      if (param.name.text === "this") return null;
      const t = lowerer.typeOf(param.name);
      const broadFunction = lowerer.checker.typeToString(t) === "Function";
      const broadArray = lowerer.checkerAnyArrayType(t);
      const broadPromise = broadPromiseParam(lowerer, t);
      const declaredKind = classParams ? lowerer.mapTypeOf(t)?.kind : undefined;
      const classParam = classParams && (declaredKind === "object" || declaredKind === "array");
      if ((t.flags & ts.TypeFlags.Any) === 0 && !broadFunction && !broadArray && !broadPromise && !classParam) return null;
      const sym = lowerer.checker.getSymbolAtLocation(param.name);
      if (!sym) return null;
      if (paramWrittenInBody(lowerer, decl.body!, sym, param.name.text)) return null;
      any = true;
      return sym;
    });
    return any ? out : null;
  }

/** The checker-fallback return type an implicit instance PROMISES before
   * its body lowers: the declared/inferred return when it maps statically
   * (JSDoc @returns, `void`, concrete inference the any-params didn't
   * poison) — used as the expected return, no inference — or null, which
   * selects return INFERENCE with DYN as the recursion pin. */
  function implicitDeclaredReturn(lowerer: Lowerer, info: GenericFnInfo): IrType | null {
    try {
      // Static JS helpers can accept a structurally compatible class despite
      // narrower JSDoc (for example a Vector2 target documented as Vector3).
      // Infer their result from the specialized body as well.
      if (info.member?.kind === "static" && info.decl.parameters.some((param, index) =>
          info.implicitParams?.[index] && lowerer.mapTypeOf(lowerer.typeOf(param.name))?.kind === "object")) return null;
      const broadCallbackSymbols = new Set(
        info.decl.parameters.flatMap((param, index) => {
          const symbol = info.implicitParams?.[index];
          return symbol !== null && symbol !== undefined &&
            lowerer.checker.typeToString(lowerer.typeOf(param.name)) === "Function"
            ? [symbol]
            : [];
        }),
      );
      let returnsBroadCallback = false;
      if (broadCallbackSymbols.size > 0 && info.decl.body !== undefined) {
        ts.walkPreorder(info.decl.body, (node) => {
          if (node !== info.decl.body && ts.isFunctionLike(node)) return "skip";
          if (!ts.isReturnStatement(node) || node.expression === undefined) return undefined;
          let expression = node.expression;
          while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
          if (
            ts.isCallExpression(expression) &&
            ts.isIdentifier(expression.expression) &&
            (() => {
              const symbol = lowerer.checker.getSymbolAtLocation(expression.expression);
              return symbol !== undefined && broadCallbackSymbols.has(symbol);
            })()
          ) {
            returnsBroadCallback = true;
            return "stop";
          }
          return undefined;
        });
      }
      if (returnsBroadCallback) return null;
      // A promise reaction whose handler is one of these untyped parameters (`lifecycle.then(operation)`): the checker
      // infers the reaction's result from `any`, which for a `Promise<void>` receiver is `Promise<void>`, while the
      // reaction settles with whatever the handler returns. The declared return would carry that wrong type out (a
      // caller would read undefined), so the instance infers its result from the specialized body.
      const implicitSymbols = new Set(info.implicitParams?.filter((symbol): symbol is ts.Symbol => symbol !== null && symbol !== undefined));
      let reactsThroughParam = false;
      if (implicitSymbols.size > 0 && info.decl.body !== undefined) {
        ts.walkPreorder(info.decl.body, (node) => {
          if (node !== info.decl.body && ts.isFunctionLike(node)) return "skip";
          if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
          const member = node.expression.name.text;
          if (member !== "then" && member !== "catch" && member !== "finally") return undefined;
          if (node.arguments.some((arg) => {
            let a: ts.Expression = arg;
            while (ts.isParenthesizedExpression(a)) a = a.expression;
            const symbol = ts.isIdentifier(a) ? lowerer.checker.getSymbolAtLocation(a) : undefined;
            return symbol !== undefined && implicitSymbols.has(symbol);
          })) {
            reactsThroughParam = true;
            return "stop";
          }
          return undefined;
        });
      }
      if (reactsThroughParam) return null;
      const declSig = lowerer.checker.getSignatureFromDeclaration(info.decl);
      if (!declSig) return null;
      const retTs = lowerer.checker.getReturnTypeOfSignature(declSig);
      if (retTs.flags & ts.TypeFlags.Any) return null;
      if (retTs.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) return DYN;
      // Never, as declaredReturnType reads it: a body that only throws returns nothing, while a reachable
      // `return <expr>` the checker narrowed to never (a value read from a context created from undefined, past its
      // guard: A UI library's Tabs) returns whatever is there, as a dynamic value.
      if (retTs.flags & ts.TypeFlags.Never) return bodyReturnsValue(info.decl) ? DYN : VOID;
      if (lowerer.checker.isArrayType(retTs)) {
        // Inferred JavaScript arrays can hold values selected through a
        // mutable constructor registry. The checker may retain only one
        // constructor's element type; settle the result from the lowered
        // container instead of checking every element against that guess.
        if (!hasExplicitJsDocReturn(info.decl)) return null;
        if (info.decl.parameters.some((param, index) => info.implicitParams?.[index] &&
            lowerer.mapTypeOf(lowerer.typeOf(param.name))?.kind === "array")) return null;
        const elem = lowerer.checker.getTypeArguments(retTs as ts.TypeReference)[0];
        // An implicit-any parameter poisons an inferred array result to
        // any[] even when this instance's body produces one concrete
        // element type (`knownBy(cmd)` in commander). Let the existing
        // lowered-return unifier recover that type. Explicit unknown[]
        // remains a declared checked-dynamic contract and stays pinned.
        if (elem && (elem.flags & ts.TypeFlags.Any) !== 0) return null;
      }
      const mapped = lowerer.mapTypeOf(retTs);
      // Mixed inferred results can select a closure or a class instance.
      // Their callable ABI is settled by the lowered body, including native
      // classes whose reflected calls return checked values.
      if (mapped?.kind === "union" && !hasExplicitJsDocReturn(info.decl) &&
          lowerer.unions.get(mapped.unionId)?.arms.some((arm) => arm.kind === "func")) return null;
      if (mapped?.kind === "symbol" && !hasExplicitJsDocReturn(info.decl)) return null;
      // `(a, b = 1) => proxied(a, b)`: void to the checker, and what the call answers (declaredReturnType's rule).
      if (mapped?.kind === "void" && (ts.isArrowFunction(info.decl) && !ts.isBlock(info.decl.body) ? !ts.isVoidExpression(info.decl.body) : bodyReturnsValue(info.decl))) return null;
      if (mapped?.kind === "date" && !hasExplicitJsDocReturn(info.decl)) return DYN;
      if (!hasExplicitJsDocReturn(info.decl) && info.decl.body) {
        let openReturn = false;
        ts.walkPreorder(info.decl.body, (node) => {
          if (node !== info.decl.body && ts.isFunctionLike(node)) return "skip";
          if (!ts.isReturnStatement(node) || !node.expression || !ts.isIdentifier(node.expression)) return undefined;
          const symbol = lowerer.resolveValueSymbol(node.expression);
          if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
              ts.isVariableDeclaration(decl) && jsBindingHasOpenWrites(lowerer, decl))) openReturn = true;
          return undefined;
        });
        if (openReturn) return null;
      }
      // A JavaScript result inferred from an initial record can later
      // carry additional fields. Settle its representation from the
      // lowered returns instead of copying it back into that initial shape.
      const resultArms = mapped?.kind === "union" ? lowerer.unions.get(mapped.unionId)?.arms : mapped ? [mapped] : [];
      if (resultArms?.some((arm) => arm.kind === "record" || arm.kind === "object" || arm.kind === "classval") &&
          resultArms.every((arm) => isUnitType(arm) || arm.kind === "record" || arm.kind === "object" || arm.kind === "classval") &&
          !hasExplicitJsDocReturn(info.decl)) return null;
      // Inferred variadic results carry runtime argument packs. Their
      // factory must retain the lowered callable rather than extracting a
      // fixed native signature from a checked value.
      if (mapped?.kind === "func" && mapped.rest === true && mapped.restAbi === undefined && !hasExplicitJsDocReturn(info.decl)) return null;
      if (mapped !== null && promiseCarriesDyn(lowerer, mapped) && !hasExplicitJsDocReturn(info.decl)) return null;
      // A number, text or boolean the body may not return (js-untyped-results.ts): what this instance's body returns.
      if (mapped !== null && mapped.kind !== "promise" && untypedResult(lowerer.checker, info.decl, mapped, (id) => lowerer.unions.get(id)?.arms) !== mapped) return null;
      return mapped;
    } catch (e) {
      if (!(e instanceof PoisonError)) throw e;
      return null;
    }
  }

/** True when a `this.method(...)` call targets an implicit npm-static
 * method whose result is settled from its lowered body rather than the
 * checker declaration. Uninitialized-local inference uses this to avoid
 * freezing an evolving `any` slot to stale JSDoc. */
export function implicitMethodCallInfersReturn(lowerer: Lowerer, call: ts.CallExpression): boolean {
  if (
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.expression.kind !== ts.SyntaxKind.ThisKeyword ||
    lowerer.currentClass === null
  ) {
    return false;
  }
  const found = findGenericMethodOn(lowerer, lowerer.currentClass, call.expression.name.text);
  return found?.info.implicitParams !== undefined && implicitDeclaredReturn(lowerer, found.info) === null;
}

/** True when an IR type may BIND an implicit param (a concrete static
   * type — the checked-dynamic kinds keep the dyn slot, units have no
   * standalone representation). */
  function bindableImplicitIr(t: IrType | null): t is IrType {
    return (
      t !== null &&
      t.kind !== "void" && t.kind !== "dyn" && t.kind !== "jsval" &&
      t.kind !== "caught" && t.kind !== "undefinedT" && t.kind !== "nullT"
    );
  }

/** A represented binding or direct callable result can be wider than the
 * checker's inferred shape. Preserve that boundary when specializing JS. */
/** Whether a class name is a lowered JavaScript class. */
function jsClassOf(lowerer: Lowerer, className: string): boolean {
  const info = lowerer.classes.get(className);
  return info?.decl !== undefined && info.decl !== null && isJsSourceFile(info.decl.getSourceFile());
}

function storedImplicitArgumentType(lowerer: Lowerer, arg: ts.Expression): IrType | null {
  while (ts.isParenthesizedExpression(arg)) arg = arg.expression;
  if (isJsSourceFile(arg.getSourceFile()) && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
    const saved = lowerer.diagSink;
    const diagnostics: typeof lowerer.diags = [];
    lowerer.diagSink = diagnostics;
    let value: IrExpr | null;
    try { value = tryLowerExpression(lowerer, arg); }
    finally { lowerer.diagSink = saved; }
    // Direct inferred helpers can receive native callbacks even when their
    // result is an opaque handle that cannot cross checked storage.
    if (diagnostics.length === 0 && value?.type.kind === "func") return value.type;
  }
  if (arg.kind === ts.SyntaxKind.ThisKeyword) return lowerer.resolveThis()?.type ?? null;
  // A page program's JavaScript makes untyped collections (lowerNew), whatever the checker infers for their entries.
  if (browserTarget() && ts.isNewExpression(arg) && ts.isIdentifier(arg.expression) && ["Map", "Set", "WeakMap", "WeakSet"].includes(arg.expression.text) &&
      isJsSourceFile(arg.getSourceFile())) {
    const collection = lowerer.checker.getSymbolAtLocation(arg.expression);
    if (collection && lowerer.isStdlibSymbol(collection)) return DYN;
  }
  if (ts.isAwaitExpression(arg)) {
    const awaited = storedImplicitArgumentType(lowerer, arg.expression);
    return awaited?.kind === "promise" ? awaited.inner : awaited;
  }
  if (ts.isObjectLiteralExpression(arg) && isJsSourceFile(arg.getSourceFile()) &&
      (arg.properties.length === 0 || arg.properties.some((property) =>
        ts.isMethodDeclaration(property) || ts.isAccessor(property) ||
        !ts.isSpreadAssignment(property) && property.name !== undefined && ts.isComputedPropertyName(property.name)))) return DYN;
  if (ts.isIdentifier(arg)) return lowerer.peekLocal(arg)?.type ?? lowerer.globalOf(arg)?.type ?? null;
  if (isJsSourceFile(arg.getSourceFile()) &&
      (ts.isPropertyAccessExpression(arg) || ts.isElementAccessExpression(arg))) {
    // Mutable JS members can retain an initializer-only checker type (for
    // example a linked-list slot initially null). Specialize to the value
    // we actually represent, rather than checking it back into that type.
    const represented = tryLowerExpression(lowerer, arg);
    if (represented) return represented.type;
  }
  if (isJsSourceFile(arg.getSourceFile()) && (ts.isCallExpression(arg) || ts.isConditionalExpression(arg) ||
      ts.isBinaryExpression(arg) && (arg.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        arg.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || arg.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken))) {
    // Calls and fallback expressions can retain checked storage wider than
    // the checker's inference (for example Object.assign on a JS instance).
    const represented = tryLowerExpression(lowerer, arg);
    if (represented?.type.kind === "dyn" || represented?.type.kind === "func") return represented.type;
  }
  if (ts.isCallExpression(arg) && ts.isIdentifier(arg.expression)) {
    const callee = storedImplicitArgumentType(lowerer, arg.expression);
    if (callee?.kind === "dyn") return DYN;
    if (callee?.kind === "func") return callee.ret;
    return lowerer.fnSigOf(arg.expression)?.returnType ?? null;
  }
  return null;
}

/** The instance a CALL of an implicit-any function-like names: each
   * bindable implicit param takes the call's WIDENED argument checker type
   * when it maps statically (DYN otherwise — today's slot), typed params
   * keep their declared shapes, and the param-type tuple is the
   * instantiation key. New keys lower EAGERLY (return inference — see the
   * section comment); a same-key re-demand mid-lowering pins the fallback
   * return type. */
  /** A fresh object literal bound to an untyped JavaScript parameter whose body adds properties to it (Babylon Lite's
   * `createEffectRenderTask(config, ...)` runs `config.clearColor ??= {...}` on a UI renderer's `{ name, effect, target,
   * clear: false }`): the instance's record carries each added property as an untyped slot the literal leaves
   * undefined, so the body's write has a slot. The literal is fresh, so the wider layout changes no identity. Any
   * other argument keeps its own type. */
  function withWrittenMembers(lowerer: Lowerer, fn: ts.SignatureDeclaration, param: ts.ParameterDeclaration,
    arg: ts.Expression, mapped: IrType | null): IrType | null {
    let literal: ts.Expression = arg;
    while (ts.isParenthesizedExpression(literal)) literal = literal.expression;
    if (!ts.isObjectLiteralExpression(literal) || mapped?.kind !== "record" || !ts.isIdentifier(param.name) || !fn.body) return mapped;
    const shape = lowerer.shapes.get(mapped.shapeId);
    if (!shape || shape.tuple || shape.indexValue || shapeHasAccessorSlots(shape)) return mapped;
    const paramSym = lowerer.checker.getSymbolAtLocation(param.name);
    if (!paramSym) return mapped;
    const added = new Set<string>();
    const visit = (n: ts.Node): void => {
      if (ts.isFunctionLike(n) && n !== fn) return;
      if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isPropertyAccessExpression(n.left) &&
          ts.isIdentifier(n.left.expression) && n.left.expression.text === param.name.getText() &&
          lowerer.checker.getSymbolAtLocation(n.left.expression) === paramSym &&
          !shape.fields.some((f) => f.name === (n.left as ts.PropertyAccessExpression).name.text)) {
        added.add(n.left.name.text);
      }
      n.forEachChild(visit);
    };
    visit(fn.body);
    if (added.size === 0) return mapped;
    const fields = [...shape.fields, ...[...added].map((name) => ({ name, type: DYN }))]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return { kind: "record", shapeId: lowerer.shapes.intern(fields, false, undefined, [...(shape.declaredOrder ?? shape.fields.map((f) => f.name)), ...added]) };
  }

  export function implicitCallInstance(lowerer: Lowerer, call: ts.CallExpression, info: GenericFnInfo): GenericInstance {
    const shapes: ParamShape[] = [];
    const argTypes = new Map<ts.Symbol, ts.Type>();
    info.decl.parameters.forEach((param, i) => {
      const sym = info.implicitParams![i];
      if (!sym) {
        shapes.push(lowerer.paramShape(param));
        return;
      }
      let bound: IrType = DYN;
      const declared = lowerer.paramShape(param);
      if ((lowerer.typeOf(param.name).flags & ts.TypeFlags.Any) === 0) bound = declared.type;
      // (An argument asserted `as never` passes as its operand: its type binds the parameter.)
      let arg = call.arguments[i];
      for (let e = arg; e !== undefined;) {
        if (ts.isParenthesizedExpression(e)) { e = e.expression; continue; }
        if ((ts.isAsExpression(e) || ts.isTypeAssertion(e)) && (lowerer.checker.getTypeFromTypeNode(e.type).flags & ts.TypeFlags.Never) !== 0) arg = e.expression;
        break;
      }
      if (arg && !ts.isSpreadElement(arg)) {
        const stored = storedImplicitArgumentType(lowerer, arg);
        if (stored?.kind === "dyn") {
          bound = DYN;
          argTypes.set(sym, lowerer.checker.getUnknownType());
          shapes.push({ type: bound, mode: "required" });
          return;
        }
        // A represented native array must keep its storage when a direct
        // inferred helper receives it. Re-boxing a checker-any array would
        // copy it, losing writes (and attempting to read unfilled slots).
        if (stored?.kind === "array") {
          argTypes.set(sym, lowerer.typeOf(arg));
          shapes.push({ type: stored, mode: "required" });
          return;
        }
        // Typed JS class instances (jsTypedObjectsEnabled): an argument held as a JavaScript class instance (a typed `const`, a
        // typed parameter of this kind of instance, or a class method's `this`) types the parameter with its class.
        if (stored?.kind === "object" && jsTypedObjectsEnabled() && isJsSourceFile(arg.getSourceFile()) &&
            jsClassOf(lowerer, stored.className)) {
          argTypes.set(sym, lowerer.typeOf(arg));
          shapes.push({ type: stored, mode: "required" });
          return;
        }
        if (stored?.kind === "func") {
          // The lowered closure may have an inferred JS destructuring
          // parameter widened from the checker's exact tuple to dyn.
          // Preserve that signature throughout the specialization.
          const checkerType = lowerer.mapTypeOf(lowerer.typeOf(arg));
          argTypes.set(sym, checkerType && typeEquals(checkerType, stored)
            ? lowerer.typeOf(arg) : lowerer.checker.getUnknownType());
          shapes.push({ type: stored, mode: "required" });
          return;
        }
        // The argument's own checker type, literal-widened ('add' binds
        // string) — typeOf consults the ACTIVE instance's bindings, so a
        // bound param forwarded into another implicit call transitively
        // instantiates it (this._initCommandGroup(command)).
        const t = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(arg));
        const mapped = withWrittenMembers(lowerer, info.decl, param, arg,
          (neverTaintedJsType(lowerer, arg, t) ? null : lowerer.mapTypeOf(t)) ?? dynFallbackType(lowerer, arg, t));
        if (isJsSourceFile(arg.getSourceFile()) && ts.isArrayLiteralExpression(arg) && mapped?.kind === "array" &&
            (mapped.elem.kind === "classval" || mapped.elem.kind === "union" &&
              lowerer.unions.get(mapped.elem.unionId)?.arms.every((arm) => arm.kind === "classval"))) {
          argTypes.set(sym, lowerer.checker.getUnknownType());
          shapes.push({ type: DYN, mode: "required" });
          return;
        }
        // JavaScript arguments-based callables travel as checked functions.
        // Specializing a parameter to the inferred rest signature would
        // require extracting a native variadic ABI that the value does not
        // expose. Its checked invocation preserves the complete argument pack.
        if (mapped?.kind === "func" && mapped.rest === true && mapped.restAbi === undefined) {
          argTypes.set(sym, lowerer.checker.getUnknownType());
          shapes.push({ type: DYN, mode: "required" });
          return;
        }
        // JS inference can absorb heterogeneous loop values into `{}`.
        // That checker supertype is not an empty-record runtime layout:
        // preserve represented arms through the checked boundary instead
        // of specializing a call to a union that would discard them.
        if (isJsSourceFile(arg.getSourceFile()) && mapped?.kind === "func" && !lowerer.dynConvertible(mapped)) {
          argTypes.set(sym, lowerer.checker.getUnknownType());
          shapes.push({ type: DYN, mode: "required" });
          return;
        }
        const mappedArms = mapped?.kind === "union" ? lowerer.unions.get(mapped.unionId)?.arms ?? [] : mapped ? [mapped] : [];
        const hasTopObject = mappedArms.some((arm) => {
          const shape = arm.kind === "record" ? lowerer.shapes.get(arm.shapeId) : undefined;
          return shape && !shape.tuple && !shape.indexValue && shape.fields.length === 0;
        });
        if (stored?.kind === "union" && hasTopObject && lowerer.dynConvertible(stored) &&
            lowerer.unions.get(stored.unionId)?.arms.some((arm) => !isUnitType(arm) &&
              !mappedArms.some((target) => lowerer.widthLiftPlan(arm, target) !== null))) {
          argTypes.set(sym, lowerer.checker.getUnknownType());
          shapes.push({ type: DYN, mode: "required" });
          return;
        }
        if (
          ts.isArrowFunction(arg) &&
          arg.type === undefined &&
          mapped?.kind === "func" &&
          promiseCarriesDyn(lowerer, mapped.ret)
        ) {
          bound = { ...mapped, ret: DYN };
          lowerer.runtimeOptionalFunctionReturns.set(arg, DYN);
          argTypes.set(sym, t);
        } else if (mapped?.kind === "dyn") {
          bound = DYN;
          argTypes.set(sym, t);
        } else if (bindableImplicitIr(mapped)) {
          bound = mapped;
          argTypes.set(sym, t);
        }
      }
      shapes.push({ type: bound, mode: "required" });
    });
    return internImplicitInstance(lowerer, call, info, shapes, argTypes);
  }

/** The all-dyn DEFAULT instance — today's compiled body exactly: what a
   * VALUE reference of an implicit-any function names (indirect calls
   * carry no per-site types to bind). */
  export function implicitDefaultInstance(lowerer: Lowerer, blame: ts.Node, info: GenericFnInfo): GenericInstance {
    const shapes: ParamShape[] = info.decl.parameters.map((param, i) =>
      info.implicitParams![i] ? { type: DYN, mode: "required" as const } : lowerer.paramShape(param),
    );
    const argTypes = new Map<ts.Symbol, ts.Type>();
    // Newly bindable nominal class parameters must not retain their JSDoc
    // receiver type in the checked fallback. Keep existing broad JS inference.
    for (let i = 0; i < info.decl.parameters.length; i++) {
      const symbol = info.implicitParams?.[i];
      const kind = lowerer.mapTypeOf(lowerer.typeOf(info.decl.parameters[i]!.name))?.kind;
      if (symbol && (kind === "object" || kind === "array")) {
        argTypes.set(symbol, lowerer.checker.getUnknownType());
      }
    }
    return internImplicitInstance(lowerer, blame, info, shapes, argTypes);
  }

  function internImplicitInstance(lowerer: Lowerer, blame: ts.Node,
    info: GenericFnInfo,
    shapes: ParamShape[],
    argTypes: Map<ts.Symbol, ts.Type>,): GenericInstance {
    const key = shapes.map((s) => typeKey(s.type)).join(",");
    let inst = info.instances.get(key);
    if (inst?.untypedInstead) return inst.untypedInstead;
    if (inst?.implicitState === "failed") lowerer.unsupported("SC1090", blame, `the failed specialization of '${info.baseName}'`);
    if (inst) {
      // A recursive caller has observed this ABI before inference settles.
      // Keep the promised return slot and coerce the completed body's returns.
      if (inst.implicitState === "lowering") inst.returnPinned = true;
      return inst;
    }
    const depth = demandDepth(lowerer);
    if (depth >= MAX_GENERIC_DEPTH || info.instances.size >= MAX_GENERIC_FN_INSTANCES) {
      lowerer.unsupported(
        "SC1090",
        blame,
        `unbounded implicit-any instantiation ('${info.baseName}' requested ` +
          `${MAX_GENERIC_DEPTH} instantiations deep — polymorphic recursion?)`,
      );
    }
    const rendered = shapes.map((s) => lowerer.fmt(s.type)).join(", ");
    const dynamicBroadPromise = info.decl.parameters.some((param, index) =>
      info.implicitParams?.[index] !== null &&
      info.implicitParams?.[index] !== undefined &&
      shapes[index]?.type.kind === "dyn" &&
      broadPromiseParam(lowerer, lowerer.typeOf(param.name)));
    let declared = dynamicBroadPromise ? null : implicitDeclaredReturn(lowerer, info);
    // An inferred null or undefined alone says what the slot starts as, not what it holds (declaredReturnType).
    if (declared !== null && emptyInferredReturn(lowerer, info.decl, declared)) declared = null;
    inst = {
      name: keyedHelperName(lowerer, info.qualifiedName, key, "%"),
      ordinal: info.instances.size,
      params: shapes,
      // The promise callers rely on before the body settles it: the
      // declared truth when it maps, else DYN (the recursion pin — and
      // exactly today's checked-dynamic result slot).
      returnType: declared ?? DYN,
      bindings: new Map(),
      typeArgsText: `(${rendered.length > 80 ? rendered.slice(0, 77) + "..." : rendered})`,
      implicitArgTypes: argTypes,
      depth,
      implicitState: "lowering",
      ...(declared === null ? { implicitInferReturn: true as const } : {}),
    };
    info.instances.set(key, inst);
    // Eager lowering settles the return ABI before callers use it. A failed
    // JS body must still have a throwing implementation: later references
    // (including recursive ones) can already hold its cached signature.
    const diagsBefore = lowerer.diags.length, fencesBefore = lowerer.runtimeFences.length, liftedBefore = lowerer.liftedFns.length, copiesBefore = lowerer.implicitFns.length;
    // The instance is cached even when a receiver probe requested it.
    // Its body must retain statement fences instead of dropping failures
    // into that probe's temporary diagnostic sink and caching empty code.
    const previousSink = lowerer.diagSink;
    lowerer.diagSink = null;
    try {
      // Implicit-any instances lower EAGERLY at the call site so their
      // inferred return type is available immediately. They therefore do
      // not pass through emitReachable's queued generic-instance wave,
      // which normally batches checker work before lowering a body. Prime
      // this exact committed instance body here; repeated instantiations of
      // the same declaration find the facade memos warm.
      lowerer.checker.prefetchRoots([
        ...info.decl.parameters.flatMap((param) => param.initializer ? [param.initializer] : []),
        ...(info.decl.body ? [info.decl.body] : []),
      ]);
      const fn = lowerer.lowerGenericInstance(info, inst);
      lowerer.implicitFns.push(fn);
    } catch (e) {
      if (!(e instanceof PoisonError)) throw e;
      inst.implicitState = "failed";
      const types: IrType[] = shapes.map((shape) => shape.type);
      if (info.member?.kind === "method") types.unshift({ kind: "object", className: info.member.cls.def.name });
      const fn = lowerer.deferToRuntimeFence(diagsBefore, info.decl, {
        kind: "function", name: inst.name, returnType: inst.returnType,
        params: types.map((type, index) => ({ localId: `p.${index}`, name: `p${index}`, type })),
      });
      if (!fn) throw e;
      lowerer.implicitFns.push(fn);
    } finally {
      lowerer.diagSink = previousSink;
    }
    inst.implicitState = "done";
    const own = [...lowerer.implicitFns.slice(copiesBefore), ...lowerer.liftedFns.slice(liftedBefore).filter((fn) => fn.name.startsWith("%fn."))];
    const untyped = untypedInstanceInstead(lowerer, blame, info, inst, fencesBefore);
    if (untyped === null) return inst;
    for (const fn of own) lowerer.replacedCopies.add(fn.name);
    return untyped;
  }

/** The all-dyn instance, for callers of a specialization whose body holds statements the compiler refuses only for the
   * argument types it was specialized to (`switch (ch) { case undefined: ... }` over a `string`): JavaScript's own
   * semantics compile where the typed copy would throw. Null keeps the specialization: nothing in it was refused, the
   * untyped body is refused as often, or an argument would lose its identity on the way (an object or array, unless `any`
   * is compiled). */
  function untypedInstanceInstead(lowerer: Lowerer, blame: ts.Node, info: GenericFnInfo, inst: GenericInstance, fencesBefore: number): GenericInstance | null {
    const refused = lowerer.runtimeFences.length - fencesBefore;
    if (refused === 0 || inst.returnPinned || !nativeDyn() || !isJsSourceFile(info.decl.getSourceFile())) return null;
    const bound = inst.params.filter((_, i) => info.implicitParams?.[i]).map((shape) => shape.type).filter((type) => type.kind !== "dyn");
    const crosses = (type: IrType): boolean => isUnitType(type) || type.kind === "f64" || type.kind === "string" || type.kind === "bool" ||
      (type.kind === "union" && (lowerer.unions.get(type.unionId)?.arms.every(crosses) ?? false)) || (nativeAnyEnabled() && lowerer.dynConvertible(type));
    if (bound.length === 0 || !bound.every(crosses)) return null;
    const before = lowerer.runtimeFences.length, known = info.instances.size;
    const untyped = implicitDefaultInstance(lowerer, blame, info);
    const added = lowerer.runtimeFences.length - before;
    if (untyped === inst || untyped.implicitState !== "done" || (info.instances.size > known && added >= refused)) return null;
    lowerer.runtimeFences.splice(fencesBefore, refused);
    inst.untypedInstead = untyped;
    return untyped;
  }

/** The implicit-any twin of bindingGenericFnNodeOf, for LOCAL and module
   * bindings alike (`const knownBy = (cmd) => [cmd.name()].concat(...)`
   * inside a method body — commander's _registerCommand shape): the
   * initializer function-like when the WHOLE declaration qualifies for
   * implicit monomorphization, else null — non-qualifying shapes keep
   * today's closure story silently (never a fence: the flag must not make
   * working code worse). Qualification: an npm-static JS file, a const (or
   * never-reassigned, never-redeclared) identifier binding, an
   * arrow/function-expression initializer with bindable implicit-any
   * params, and a body with NO captures — no `this`/`super`, and no
   * reference to a function-scoped declaration outside itself (compiled
   * instances are module functions; module-scope references are fine).
   * Cached per declaration on lowerer.implicitLocalFns. */
  export function implicitLocalFnNodeOf(lowerer: Lowerer, decl: ts.VariableDeclaration): ts.FunctionExpression | ts.ArrowFunction | null {
    const cached = lowerer.implicitLocalFns.get(decl);
    if (cached !== undefined) return cached ? (cached.decl as ts.FunctionExpression | ts.ArrowFunction) : null;
    const probe = (): ts.FunctionExpression | ts.ArrowFunction | null => {
      if (!implicitMonoFile(decl.getSourceFile())) return null;
      if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return null;
      let init: ts.Expression = decl.initializer;
      while (ts.isParenthesizedExpression(init)) init = init.expression;
      if (!ts.isArrowFunction(init) && !ts.isFunctionExpression(init)) return null;
      if (init.typeParameters !== undefined || init.body === undefined) return null;
      if (!implicitAnyParamSymbolsOf(lowerer, init)) return null;
      const sym = lowerer.checker.getSymbolAtLocation(decl.name);
      if (!sym) return null;
      const isConst = (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) !== 0;
      const redeclared = lowerer.checker
        .declarationsOf(sym)
        .some((d) => d !== decl && ts.isVariableDeclaration(d) && d.initializer !== undefined);
      if (redeclared) return null;
      if (!isConst && !bindingNeverReassigned(lowerer, sym, decl)) return null;
      // A function-scope binding registers when its statement lowers, in source order. A use that lowers before that
      // (one written earlier, or one inside a hoisted function declaration, whose body lowers at its first reference:
      // A UI library's Strata controller, where `function ae() { ... re(t) ... }` is referenced as a value by a
      // closure created before `let re = (e) => ...`) has lowered as a read of the binding's runtime value, so the
      // binding keeps one.
      for (let p: ts.Node | undefined = decl.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
        if (!ts.isFunctionLike(p)) continue;
        const container = p, name = (decl.name as ts.Identifier).text;
        let early = false;
        const visit = (n: ts.Node, hoisted: boolean): void => {
          if (early) return;
          if (ts.isIdentifier(n) && n.text === name && (hoisted || n.end <= decl.pos) && lowerer.checker.getSymbolAtLocation(n) === sym) {
            early = true;
            return;
          }
          n.forEachChild((c) => visit(c, hoisted || (ts.isFunctionDeclaration(c) && c !== container)));
        };
        visit(container, false);
        if (early) return null;
        break;
      }
      // The capture scan: instances are module functions with no frame.
      let captures = false;
      const scan = (n: ts.Node): void => {
        if (captures) return;
        if (n.kind === ts.SyntaxKind.ThisKeyword || n.kind === ts.SyntaxKind.SuperKeyword) {
          // Arrow bodies see the ENCLOSING this; function expressions
          // rebind their own — but a bare `this` there is untyped JS
          // dynamism either way. Reject both, cheaply and soundly.
          captures = true;
          return;
        }
        if (ts.isIdentifier(n)) {
          const s = lowerer.checker.getSymbolAtLocation(n);
          const d = s ? lowerer.checker.valueDeclarationOf(s) : undefined;
          if (d && d.getSourceFile() === decl.getSourceFile() && !(d.pos >= init.pos && d.end <= init.end)) {
            // Declared outside the initializer, in this file: a capture
            // exactly when some enclosing FUNCTION scope declares it —
            // module-scope declarations are reachable from any module
            // function.
            for (let p: ts.Node | undefined = d.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
              if (ts.isFunctionLike(p)) {
                captures = true;
                return;
              }
            }
          }
        }
        n.forEachChild(scan);
      };
      scan(init.body);
      return captures ? null : init;
    };
    const node = probe();
    if (node === null) {
      lowerer.implicitLocalFns.set(decl, null);
      return null;
    }
    return node;
  }

/** Registers (or returns) the GenericFnInfo of a qualifying implicit-any
   * function-value binding — implicitLocalFnNodeOf's companion, the
   * bindingGenericFnInfoOf shape: the info enters genericFnsBySymbol under
   * the binding's symbol (and a named function expression's inner name),
   * so calls and value references resolve through genericFnOf; the
   * declaration statement emits nothing and the binding has no runtime
   * value. The declaration's source position joins the qualified name —
   * two same-named locals in one file stay distinct. */
  export function implicitLocalFnInfoOf(lowerer: Lowerer, decl: ts.VariableDeclaration,
    fnNode: ts.FunctionExpression | ts.ArrowFunction,): GenericFnInfo {
    const existing = lowerer.implicitLocalFns.get(decl);
    if (existing) return existing;
    const name = (decl.name as ts.Identifier).text;
    const sym = lowerer.checker.getSymbolAtLocation(decl.name);
    if (!sym) lowerer.unsupported("SC1090", decl.name, "this binding form");
    const implicit = implicitAnyParamSymbolsOf(lowerer, fnNode);
    if (!implicit) lowerer.unsupported("SC1090", fnNode, "this function form"); // defensive: the probe proved it
    const stmt = decl.parent?.parent;
    const info: GenericFnInfo = {
      decl: fnNode,
      baseName: name,
      qualifiedName: lowerer.qualify(decl.getSourceFile(), nsPathPrefix(stmt ?? decl, decl) + `${name}%l${decl.getStart()}`),
      typeParams: [],
      instances: new Map(),
      implicitParams: implicit,
    };
    lowerer.implicitLocalFns.set(decl, info);
    lowerer.genericFnsBySymbol.set(sym, info);
    if (ts.isFunctionExpression(fnNode) && fnNode.name !== undefined) {
      const inner = lowerer.checker.getSymbolAtLocation(fnNode.name);
      if (inner) lowerer.genericFnsBySymbol.set(inner, info);
    }
    return info;
  }

/** An island call result the .d.ts DECLARES as a primitive exits eagerly
 * to that static type — the member-read rule's call sibling (see the
 * getProp lowering in lower-exprs.ts): primitives copy by value, every
 * static consumer works on the result, and a lying declaration throws the
 * catchable TypeError. Chain-handled forms stay jsval (the optChain's
 * unit path is the engine's undefined). */
export function islandPrimitiveExit(lowerer: Lowerer, call: ts.CallExpression, result: IrExpr): IrExpr {
  if (call.questionDotToken) return result;
  if (ts.isPropertyAccessExpression(call.expression) && call.expression.questionDotToken) return result;
  const declared = pageExitDeclared(lowerer, call);
  if (declared && (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string")) {
    return { kind: "jsExit", value: result, type: declared, loc: result.loc };
  }
  return pageClassExit(lowerer, call, result);
}

/** setTimeout invokes its callback with NO arguments, but @types/node's
   * generic signature admits callbacks DECLARED with parameters — the
   * `setTimeout(resolve, ms)` sleep idiom, where Promise<unknown>'s
   * resolve is (value: unknown) => void, i.e. func(dyn)=>void. That one
   * shape adapts through an interned wrapper closure that calls the
   * callback with the dyn undefined — exactly what JS's zero-argument
   * invocation delivers (resolve(undefined) fulfills with undefined).
   * Zero-param callbacks pass through; any other parameterized callback
   * fences (a value for its parameter would have to be invented). */
  function adaptZeroArgTimerCallback(lowerer: Lowerer, cb: IrExpr, node: ts.Node, loc: SrcLoc): IrExpr {
    // A REST-marked callback is not the zero-param ABI even with an empty
    // fixed-param list — `setTimeout(function(){ arguments }, 0)` infers
    // func(...dyn[])=>void (the variadic `arguments` form), and passing it
    // through unadapted hands the libCall a shape it does not accept (the
    // 12-settimeout-arguments ICE). It adapts below like any other
    // parameterized callback: boxed through the checked-dynamic boundary
    // when boxable, the named fence otherwise.
    if (cb.type.kind !== "func" || (cb.type.params.length === 0 && !cb.type.rest && cb.type.ret.kind === "void")) return cb;
    // A zero-param callback whose RETURN isn't void (`setTimeout(push, 1)`
    // where push answers boolean|undefined; async callbacks — func()=>
    // promise): JS ignores a timer callback's return value, so the shape
    // adapts through an interned return-dropping wrapper that calls the
    // callback and discards the result (a returned promise is Node's own
    // fire-and-forget — rejections take the unhandled-rejection path,
    // exactly as if the async callback ran under the timer directly).
    if (cb.type.params.length === 0 && !cb.type.rest) {
      const fromT = cb.type;
      const toT: IrType = { kind: "func", params: [], ret: VOID };
      const key = `timer.dropret:${typeKey(fromT)}`;
      const existing = lowerer.arrHofHelpers.get(key);
      const name = existing ?? keyedHelperName(lowerer, "%timer.dropret", key);
      if (!existing) {
        lowerer.arrHofHelpers.set(key, name);
        const impl = `${name}.impl`;
        lowerer.liftedFns.push({
          name: impl,
          params: [],
          returnType: VOID,
          captures: [{ localId: "f.0", name: "f", type: fromT }],
          locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
          body: [
            {
              kind: "exprStmt",
              expr: {
                kind: "callValue",
                callee: { kind: "varRef", localId: "f.0", type: fromT, loc },
                args: [],
                type: fromT.ret,
                loc,
              },
              loc,
            },
          ],
          loc,
        });
        lowerer.liftedFns.push({
          name,
          params: [{ localId: "f.0", name: "f", type: fromT }],
          returnType: toT,
          locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
          body: [
            { kind: "return", value: { kind: "closure", fnName: impl, captures: ["f.0"], type: toT, loc }, loc },
          ],
          loc,
        });
      }
      return { kind: "call", callee: name, args: [cb], type: toT, loc };
    }
    const fromT = cb.type;
    const toT0: IrType = { kind: "func", params: [], ret: VOID };
    if (fromT.rest || fromT.params.length !== 1 || fromT.params[0]!.kind !== "dyn" || fromT.ret.kind !== "void") {
      // Any other BOXABLE signature rides the checked-dynamic function
      // boundary instead: box the closure (dynFrom), adapt to () => void
      // (dynCheck) — the thunk delivers JS's zero-argument invocation
      // (each param sees undefined; a param type undefined fails checks
      // throws the catchable TypeError, the SEMANTICS.md 117 stance).
      // The JS-inferred mustCall wrapper (func(dyn,dyn)=>dyn) lands here.
      if (canBoxFuncIntoDyn(fromT, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
        const boxed: IrExpr = { kind: "dynFrom", value: cb, type: DYN, loc };
        return { kind: "dynCheck", value: boxed, type: toT0, loc };
      }
      lowerer.noLowering(
        "setTimeout with a callback that takes arguments",
        node,
        "the callback is invoked with no arguments — wrap it: setTimeout(() => cb(...), ms)",
      );
    }
    const toT: IrType = { kind: "func", params: [], ret: VOID };
    const key = `timer.droparg:${typeKey(fromT)}`;
    const existing = lowerer.arrHofHelpers.get(key);
    const name = existing ?? keyedHelperName(lowerer, "%timer.droparg", key);
    if (!existing) {
      lowerer.arrHofHelpers.set(key, name);
      const impl = `${name}.impl`;
      lowerer.liftedFns.push({
        name: impl,
        params: [],
        returnType: VOID,
        captures: [{ localId: "f.0", name: "f", type: fromT }],
        locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
        body: [
          {
            kind: "exprStmt",
            expr: {
              kind: "callValue",
              callee: { kind: "varRef", localId: "f.0", type: fromT, loc },
              args: [{ kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc }],
              type: VOID,
              loc,
            },
            loc,
          },
        ],
        loc,
      });
      lowerer.liftedFns.push({
        name,
        params: [{ localId: "f.0", name: "f", type: fromT }],
        returnType: toT,
        locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
        body: [
          { kind: "return", value: { kind: "closure", fnName: impl, captures: ["f.0"], type: toT, loc }, loc },
        ],
        loc,
      });
    }
    return { kind: "call", callee: name, args: [cb], type: toT, loc };
  }

/** The trailing-argument timer forms — `setTimeout(cb, ms, ...args)`,
   * `setInterval(cb, ms, ...args)`, `setImmediate(cb, ...args)` — invoke
   * the callback WITH those arguments (Node passes them through). The
   * callback and every argument box into dyn and an interned per-arity
   * thunk delivers the dynCall at fire time: JS's exact call semantics
   * (per-argument checks against the callee's declared signature, extras
   * ignored, a non-function callee throwing the catchable TypeError).
   * Non-boxable callbacks fence. */
  export function timerStyleCallback(lowerer: Lowerer, callArgs: readonly ts.Expression[], what: string, loc: SrcLoc): IrExpr {
    // The shared callback adaptation for timer-shaped surfaces whose
    // trailing arguments start right after the callback (setImmediate,
    // process.nextTick): zero-arg callbacks pass through, boxable
    // parameterized ones ride the checked-dynamic boundary, trailing
    // call arguments ride the interned per-arity dyn thunk.
    return callArgs.length > 1
      ? makeTimerArgsThunk(lowerer, callArgs[0]!, callArgs.slice(1), what, loc)
      : adaptZeroArgTimerCallback(lowerer, lowerer.lowerExpr(callArgs[0]!), callArgs[0]!, loc);
  }

  function makeTimerArgsThunk(lowerer: Lowerer, cbNode: ts.Expression, argNodes: readonly ts.Expression[], what: string, loc: SrcLoc): IrExpr {
    const cbLowered = lowerer.lowerExpr(cbNode);
    let boxedCb: IrExpr;
    if (cbLowered.type.kind === "dyn") {
      boxedCb = cbLowered;
    } else if (
      cbLowered.type.kind === "func" &&
      canBoxFuncIntoDyn(cbLowered.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
    ) {
      boxedCb = { kind: "dynFrom", value: cbLowered, type: DYN, loc };
    } else {
      lowerer.noLowering(
        `${what} with trailing arguments and a '${lowerer.fmt(cbLowered.type)}' callback`,
        cbNode,
        "the callback must be a boxable function (or wrap it: () => cb(...))",
      );
    }
    const args = argNodes.map((a) => lowerer.lowerExprExpecting(a, DYN));
    const n = args.length;
    const toT: IrType = { kind: "func", params: [], ret: VOID };
    const key = `timer.argsthunk:${n}`;
    const existing = lowerer.arrHofHelpers.get(key);
    const name = existing ?? keyedHelperName(lowerer, "%timer.argsthunk", key);
    if (!existing) {
      lowerer.arrHofHelpers.set(key, name);
      const impl = `${name}.impl`;
      const capIds = ["f.0", ...args.map((_, i) => `a${i}.0`)];
      const capNames = ["f", ...args.map((_, i) => `a${i}`)];
      lowerer.liftedFns.push({
        name: impl,
        params: [],
        returnType: VOID,
        captures: capIds.map((id, i) => ({ localId: id, name: capNames[i]!, type: DYN })),
        locals: capIds.map((id, i) => ({ id, name: capNames[i]!, type: DYN, mutable: false, boxed: true })),
        body: [
          {
            kind: "exprStmt",
            expr: {
              kind: "dynCall",
              callee: { kind: "varRef", localId: "f.0", type: DYN, loc },
              calleeName: "callback",
              receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc },
              args: args.map((_, i) => ({ kind: "varRef", localId: `a${i}.0`, type: DYN, loc }) as IrExpr),
              type: DYN,
              loc,
            },
            loc,
          },
        ],
        loc,
      });
      lowerer.liftedFns.push({
        name,
        params: capIds.map((id, i) => ({ localId: id, name: capNames[i]!, type: DYN })),
        returnType: toT,
        locals: capIds.map((id, i) => ({ id, name: capNames[i]!, type: DYN, mutable: false, boxed: true })),
        body: [
          { kind: "return", value: { kind: "closure", fnName: impl, captures: capIds, type: toT, loc }, loc },
        ],
        loc,
      });
    }
    return { kind: "call", callee: name, args: [boxedCb, ...args], type: toT, loc };
  }

/** The timer surface's member names — the ambient globals AND the
   * node:timers module's exports (one set: Node's timers module re-exports
   * the globals). */
  const TIMER_MODULE_MEMBERS: ReadonlySet<string> = new Set([
    "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
  ]);

/** Node tolerates clearTimeout/clearInterval/clearImmediate of anything
   * that is not a live handle — null, undefined, plain objects, or no
   * argument at all are silent no-ops. The SYNTACTICALLY side-effect-free
   * spellings of those (the shapes Node's own tests use) lower to the
   * dropped VOID no-op; an expression that must evaluate keeps the typed
   * path. Null when the argument might be a real handle. */
  function tolerantClearNoop(lowerer: Lowerer, expr: ts.CallExpression, loc: SrcLoc): IrExpr | null {
    const noop: IrExpr = { kind: "libCall", fn: "timers.clearNoop", args: [], type: VOID, loc };
    if (expr.arguments.length === 0) return noop;
    if (expr.arguments.length !== 1) return null;
    let arg = expr.arguments[0]!;
    // `{} as never` / parenthesized spellings: the cast changes no value.
    while (ts.isAsExpression(arg) || ts.isTypeAssertion(arg) || ts.isParenthesizedExpression(arg)) arg = arg.expression;
    if (arg.kind === ts.SyntaxKind.NullKeyword) return noop;
    if (ts.isObjectLiteralExpression(arg) && arg.properties.length === 0) return noop;
    if (ts.isIdentifier(arg)) {
      const t = lowerer.mapTypeOf(lowerer.typeOf(arg));
      if (t && (t.kind === "nullT" || t.kind === "undefinedT")) return noop;
      if (arg.text === "undefined") return noop;
    }
    return null;
  }

  /** A clear's handle held in a dynamically typed slot (`any`/`unknown`, a ref's
   * `.current` after generic erasure): a number clears that timer, anything
   * else (absent, null, a string, a foreign object) is a silent no-op like
   * Node. Returns the handle as an f64 (0 = nothing to clear; handle ids
   * start at 1), or the value unchanged when its type is not dynamic. */
  function dynamicTimerHandle(lowerer: Lowerer, node: ts.Expression, handle: IrExpr, loc: SrcLoc): IrExpr {
    if (handle.type.kind !== "dyn" && handle.type.kind !== "jsval") return handle;
    const type = handle.type;
    const stored = lowerer.declareHiddenLocal("%timer.clear", type);
    const ref = varRef(stored.id, type, loc);
    const isNumber: IrExpr = type.kind === "dyn"
      ? { kind: "dynTest", test: "number", value: ref, type: BOOL, loc }
      : { kind: "strEq", negated: false, left: { kind: "jsOp", op: "typeof", args: [ref], type: STRING, loc }, right: { kind: "strLit", value: "number", type: STRING, loc }, type: BOOL, loc };
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: stored.id, init: handle, loc }], result: {
      kind: "ternary", cond: isNumber, then: lowerer.coerceInto(node, ref, F64), else_: numLit(0, loc), type: F64, loc,
    }, type: F64, loc };
  }

  /** `clearTimeout(h)` / `clearInterval(h)` of a `number | undefined`
   * (or `| null`) handle: JS ignores an absent handle, so clear the number
   * arm and do nothing otherwise. Null unless every non-number arm is a
   * unit (undefined/null). */
  function optionalTimerClear(lowerer: Lowerer, handle: IrExpr, fn: "timers.clearTimeout" | "timers.clearInterval", loc: SrcLoc): IrExpr | null {
    if (handle.type.kind !== "union") return null;
    const unionId = handle.type.unionId;
    const arms = lowerer.unions.get(unionId)?.arms ?? [];
    const numTag = arms.findIndex((arm) => arm.kind === "f64");
    if (numTag < 0 || !arms.every((arm, tag) => tag === numTag || isUnitType(arm))) return null;
    const temp = lowerer.declareHiddenLocal("%timer.clear", handle.type);
    const ref = varRef(temp.id, handle.type, loc);
    return { kind: "seqExpr", stmts: [
      { kind: "varDecl", localId: temp.id, init: handle, loc },
      { kind: "if", cond: { kind: "unionIsTag", unionId, tag: numTag, negated: false, value: ref, type: BOOL, loc },
        then: [{ kind: "exprStmt", expr: { kind: "libCall", fn, args: [{ kind: "unionNarrow", unionId, tag: numTag, value: ref, type: F64, loc }], type: VOID, loc }, loc }],
        else_: null, loc },
    ], result: { kind: "libCall", fn: "timers.clearNoop", args: [], type: VOID, loc }, type: VOID, loc };
  }

/** One timer call by MEMBER NAME — the shared lowering behind the ambient
   * globals, the node:timers named/destructured imports, and the namespace
   * form (`timers.setTimeout(...)`). Null when the member isn't a lowered
   * timer function (the caller's fence machinery takes over). */
  export function lowerTimersMemberCall(lowerer: Lowerer, expr: ts.CallExpression, member: string, loc: SrcLoc): IrExpr | null {
    // setTimeout: the loop-owned one-shot. The one-argument form defaults
    // the delay to 1ms (Node coerces an absent delay to 1); trailing
    // arguments beyond the delay pass to the callback at fire time via
    // the interned dyn thunk.
    if (member === "setTimeout") {
      if (expr.arguments.length === 0) {
        lowerer.noLowering("setTimeout with 0 arguments", expr, "the supported form is setTimeout(callback, ms?, ...args)");
      }
      const cb = expr.arguments.length > 2
        ? makeTimerArgsThunk(lowerer, expr.arguments[0]!, expr.arguments.slice(2), "setTimeout", loc)
        : adaptZeroArgTimerCallback(lowerer, lowerer.lowerExpr(expr.arguments[0]!), expr.arguments[0]!, loc);
      const ms = timerDelay(lowerer, expr.arguments[1], loc);
      // The use position decides the shape: a Timeout handle (mapped to
      // f64) when the call is USED (assigned, `.unref()`d, cleared) — the
      // clearable-handle timer; plain void in statement position (the
      // historic fire-and-forget setTimeout, no clear surface). Both ride
      // the same heap; only the handle form can be unref'd/cleared.
      const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr));
      // A page program whose types say `NodeJS.Timeout` has it as a page or untyped value; the handle is a number there too.
      if ((resultT?.kind === "f64" || resultT?.kind === "jsval" || resultT?.kind === "dyn") && !ts.isExpressionStatement(expr.parent)) {
        return { kind: "libCall", fn: "timers.setTimeoutHandle", args: [cb, ms], type: F64, loc };
      }
      return { kind: "libCall", fn: "timers.setTimeout", args: [cb, ms], type: VOID, loc };
    }
    // clearTimeout(handle): shares the interval clear (the handle ids
    // share one space). A `Timeout | null` handle narrows first, like
    // clearInterval.
    if (member === "clearTimeout") {
      const noop = tolerantClearNoop(lowerer, expr, loc);
      if (noop) return noop;
      if (expr.arguments.length !== 1) {
        lowerer.noLowering(`clearTimeout with ${expr.arguments.length} arguments`, expr);
      }
      const handle = dynamicTimerHandle(lowerer, expr.arguments[0]!, lowerer.lowerExpr(expr.arguments[0]!), loc);
      const optional = optionalTimerClear(lowerer, handle, "timers.clearTimeout", loc);
      if (optional) return optional;
      if (handle.type.kind !== "f64") {
        lowerer.noLowering(
          `clearTimeout of '${lowerer.fmt(handle.type)}' handles`,
          expr.arguments[0]!,
          "the handle is the Timeout setTimeout returned (narrow 'Timeout | null' first)",
        );
      }
      return { kind: "libCall", fn: "timers.clearTimeout", args: [handle], type: VOID, loc };
    }
    // setInterval/clearInterval: the repeating pair. The Timeout handle
    // maps to the f64 interval id; a live interval keeps the event loop
    // alive and clearInterval releases it, like Node. The callback adapts
    // exactly like setTimeout's: zero-param passes through, the
    // one-dyn-param sleep idiom drops its argument, any other boxable
    // shape (the JS-inferred mustCall wrapper) rides the checked-dynamic
    // function boundary; trailing arguments beyond the delay pass to the
    // callback each tick via the interned dyn thunk.
    if (member === "setInterval") {
      if (expr.arguments.length === 0) {
        lowerer.noLowering("setInterval with 0 arguments", expr, "the supported form is setInterval(callback, ms?, ...args)");
      }
      const cb = expr.arguments.length > 2
        ? makeTimerArgsThunk(lowerer, expr.arguments[0]!, expr.arguments.slice(2), "setInterval", loc)
        : adaptZeroArgTimerCallback(lowerer, lowerer.lowerExpr(expr.arguments[0]!), expr.arguments[0]!, loc);
      const ms = timerDelay(lowerer, expr.arguments[1], loc);
      return { kind: "libCall", fn: "timers.setInterval", args: [cb, ms], type: F64, loc };
    }
    if (member === "clearInterval") {
      const noop = tolerantClearNoop(lowerer, expr, loc);
      if (noop) return noop;
      if (expr.arguments.length !== 1) {
        lowerer.noLowering(`clearInterval with ${expr.arguments.length} arguments`, expr);
      }
      const handle = dynamicTimerHandle(lowerer, expr.arguments[0]!, lowerer.lowerExpr(expr.arguments[0]!), loc);
      const optional = optionalTimerClear(lowerer, handle, "timers.clearInterval", loc);
      if (optional) return optional;
      if (handle.type.kind !== "f64") {
        lowerer.noLowering(
          `clearInterval of '${lowerer.fmt(handle.type)}' handles`,
          expr.arguments[0]!,
          "the handle is the number setInterval returned (narrow `number | null` first)",
        );
      }
      return { kind: "libCall", fn: "timers.clearInterval", args: [handle], type: VOID, loc };
    }
    // setImmediate/clearImmediate: Node's check-phase pair. The handle is
    // the f64 immediate id (its own space — clearTimeout of an Immediate
    // no-ops, like Node); the callback adapts like setTimeout's.
    if (member === "setImmediate") {
      if (expr.arguments.length === 0) {
        lowerer.noLowering("setImmediate with 0 arguments", expr, "the supported form is setImmediate(callback, ...args)");
      }
      const cb = expr.arguments.length > 1
        ? makeTimerArgsThunk(lowerer, expr.arguments[0]!, expr.arguments.slice(1), "setImmediate", loc)
        : adaptZeroArgTimerCallback(lowerer, lowerer.lowerExpr(expr.arguments[0]!), expr.arguments[0]!, loc);
      return { kind: "libCall", fn: "timers.setImmediate", args: [cb], type: F64, loc };
    }
    if (member === "clearImmediate") {
      const noop = tolerantClearNoop(lowerer, expr, loc);
      if (noop) return noop;
      if (expr.arguments.length !== 1) {
        lowerer.noLowering(`clearImmediate with ${expr.arguments.length} arguments`, expr);
      }
      const handle = dynamicTimerHandle(lowerer, expr.arguments[0]!, lowerer.lowerExpr(expr.arguments[0]!), loc);
      if (handle.type.kind !== "f64") {
        lowerer.noLowering(
          `clearImmediate of '${lowerer.fmt(handle.type)}' handles`,
          expr.arguments[0]!,
          "the handle is the Immediate setImmediate returned (narrow 'Immediate | undefined' first)",
        );
      }
      return { kind: "libCall", fn: "timers.clearImmediate", args: [handle], type: VOID, loc };
    }
    return null;
  }

function ffiSourceParams(binding: IrFfiImport): Exclude<IrFfiImport["params"][number], { context: string }>[] {
  const params: Exclude<IrFfiImport["params"][number], { context: string }>[] = [];
  for (const param of binding.params) {
    if (!isFfiContextParam(param)) params.push(param);
  }
  return params;
}

function ffiParamDisplay(param: ReturnType<typeof ffiSourceParams>[number]): string {
  return isFfiCallbackParam(param)
    ? `callback '${param.callback.id}'`
    : isFfiReleaseParam(param)
      ? `release callback '${param.callback.release}'`
      : `class '${param}'`;
}

/** Callback arguments flow from native code into TypeScript. Their source
 * declarations therefore need to cover the whole scalar domain represented
 * by the manifest class: IR widening alone cannot distinguish `0`, a numeric
 * enum, or `never` from an unrestricted `number`. */
function ffiCallbackInputDiagnostic(
  lowerer: Lowerer,
  descriptor: IrFfiCallbackParam | IrFfiReleaseParam,
  callbackType: ts.Type,
): string | null {
  const signatures = lowerer.checker.getCallSignatures(callbackType);
  if (signatures.length !== 1) return null;

  const nativeParams: IrFfiCallbackParamClass[] = [];
  for (const param of descriptor.callback.params) {
    if (!isFfiContextParam(param)) nativeParams.push(param);
  }
  let nativeIndex = 0;
  const params = signatures[0]!.getParameters();
  for (let i = 0; i < params.length; i++) {
    const paramType = lowerer.checker.getTypeOfSymbol(params[i]!);
    const mapped = lowerer.mapTypeOf(paramType);
    // Function mapping drops a `void` parameter because it consumes no
    // argument. Mirror that alignment before comparing manifest slots.
    if (mapped?.kind === "void") continue;

    const nativeClass = nativeParams[nativeIndex++];
    if (
      nativeClass === undefined ||
      mapped === null ||
      !typeEquals(mapped, ffiClassType(nativeClass))
    ) {
      continue;
    }

    if (nativeClass === "bytes") continue;
    const wide = nativeClass === "i64" || nativeClass === "u64" || nativeClass === "pointer";
    const domain = wide ? "bigint" : nativeClass === "bool"
      ? "boolean"
      : nativeClass === "cstring" || nativeClass === "string"
      ? "string"
      : "number";
    const coversDomain = wide ? (paramType.flags & ts.TypeFlags.BigInt) !== 0 : nativeClass === "bool"
      ? (paramType.flags & ts.TypeFlags.Boolean) !== 0
      : nativeClass === "cstring" || nativeClass === "string"
      ? (paramType.flags & ts.TypeFlags.String) !== 0
      : (paramType.flags & ts.TypeFlags.Number) !== 0;
    if (!coversDomain) {
      const descriptorName = isFfiCallbackParam(descriptor)
        ? descriptor.callback.id
        : descriptor.callback.release;
      return (
        `callback '${descriptorName}' parameter ${i + 1} is '${lowerer.checker.typeToString(paramType)}', ` +
        `but native class '${nativeClass}' may supply any ${domain}; declare it as '${domain}'`
      );
    }
  }

  return null;
}

/** Values returned by native code flow into TypeScript, so a declaration
 * must admit the whole scalar domain the ABI class can produce. `mapType`
 * intentionally widens literal and enum types to their storage type; that
 * is sound for script-owned values but not for an external return contract
 * (`(): true` cannot describe a bool callback that is free to return false). */
function ffiReturnDomainDiagnostic(
  lowerer: Lowerer,
  nativeClass: IrFfiImport["returns"],
  returnType: ts.Type,
): string | null {
  // A dyn value (WasmGC shared runtime) is any value: an `any` return covers it.
  if (nativeClass === "void" || nativeClass === "dyn") return null;
  // A shared-memory span: its domain is the Uint8Array the mapping check already required.
  if (nativeClass === "shared-bytes") return null;
  const wide = nativeClass === "i64" || nativeClass === "u64" || nativeClass === "pointer";
  const domain = wide ? "bigint" : nativeClass === "bool" ? "boolean" : "number";
  const coversDomain = wide ? (returnType.flags & ts.TypeFlags.BigInt) !== 0 : nativeClass === "bool"
    ? (returnType.flags & ts.TypeFlags.Boolean) !== 0
    : (returnType.flags & ts.TypeFlags.Number) !== 0;
  return coversDomain
    ? null
    : `the return type is '${lowerer.checker.typeToString(returnType)}', but native class '${nativeClass}' may supply ` +
      `any ${domain}; declare it as '${domain}'`;
}

/** The binding surface's diagnostic flavor: native-manifest bindings
 * speak the SC5002/SC5003 FFI codes; library-mode host callbacks are the
 * same recognition machinery under the profile's vocabulary — SC4024 for
 * both the binding and signature halves, with "manifest" respelled
 * "profile" in the shared detail strings so the teaching names the
 * document the author actually edits. */
function ffiFlavor(lowerer: Lowerer): {
  binding: (name: string, detail: string, loc: SrcLoc) => ScrDiagnostic;
  signature: (name: string, detail: string, loc: SrcLoc) => ScrDiagnostic;
} {
  if (!lowerer.libraryCallbacks) return { binding: ffiBindingDiag, signature: ffiSignatureDiag };
  const lib = (name: string, detail: string, loc: SrcLoc): ScrDiagnostic =>
    libCallbackDiag(name, detail.replaceAll("manifest", "profile"), loc);
  return { binding: lib, signature: lib };
}

/** The declaration half of an outbound FFI binding. Kept independent of
 * call-site argument checks so the whole manifest can be validated even
 * when a configured function is never called. */
function ffiDeclarationDiagnostic(
  lowerer: Lowerer,
  binding: IrFfiImport,
  symbol: ts.Symbol,
  loc: SrcLoc,
): ScrDiagnostic | null {
  const { binding: bindingDiag, signature: signatureDiag } = ffiFlavor(lowerer);
  const declarations = lowerer.checker.declarationsOf(symbol);
  const functionDecls = declarations.filter(ts.isFunctionDeclaration);
  if (
    functionDecls.length === 0 ||
    declarations.some((decl) => !ts.isFunctionDeclaration(decl)) ||
    functionDecls.some((decl) => decl.body !== undefined)
  ) {
    return bindingDiag(
      binding.name,
      "the configured name does not resolve exclusively to signature-only function declarations",
      loc,
    );
  }
  if (functionDecls.some((decl) => (decl.typeParameters?.length ?? 0) > 0)) {
    return signatureDiag(
      binding.name,
      "generic ambient declarations cannot describe one fixed C ABI",
      loc,
    );
  }
  const signatures = lowerer.checker.getCallSignatures(lowerer.checker.getTypeOfSymbol(symbol));
  if (signatures.length !== 1) {
    return signatureDiag(
      binding.name,
      `the ambient binding has ${signatures.length} call signatures; exactly one non-overloaded signature is required`,
      loc,
    );
  }
  const signature = signatures[0]!;
  const params = signature.getParameters();
  const sourceParams = ffiSourceParams(binding);
  if (params.length !== sourceParams.length) {
    return signatureDiag(
      binding.name,
      `the TypeScript declaration has ${params.length} parameter(s), but the manifest declares ${sourceParams.length} source parameter(s) ` +
        `(${binding.params.length - sourceParams.length} additional native context slot(s) are compiler-supplied)`,
      loc,
    );
  }
  const expectedParams = ffiSourceParamTypes(binding.params);
  for (let i = 0; i < params.length; i++) {
    const paramType = lowerer.checker.getTypeOfSymbol(params[i]!);
    const sourceParam = sourceParams[i]!;
    // `mapType` deliberately gives uninhabited value positions a cheap f64
    // slot because no TypeScript value can ever reach them. An FFI
    // declaration is different: it is a callable external contract, so a
    // `never` slot cannot truthfully describe any native parameter.
    if ((paramType.flags & ts.TypeFlags.Never) !== 0) {
      return signatureDiag(
        binding.name,
        `parameter ${i + 1} is 'never', an uninhabited TypeScript type that cannot describe a native ABI parameter`,
        loc,
      );
    }
    if (isFfiCallbackParam(sourceParam) || isFfiReleaseParam(sourceParam)) {
      const callbackDiagnostic = ffiCallbackInputDiagnostic(lowerer, sourceParam, paramType);
      if (callbackDiagnostic !== null) {
        return signatureDiag(binding.name, callbackDiagnostic, loc);
      }
    }
    const mapped = lowerer.mapTypeOf(paramType);
    const expected = expectedParams[i]!;
    if (mapped === null || !typeEquals(mapped, expected)) {
      return signatureDiag(
        binding.name,
        `parameter ${i + 1} maps to '${mapped === null ? lowerer.checker.typeToString(paramType) : lowerer.fmt(mapped)}', ` +
          `which does not fit manifest ${ffiParamDisplay(sourceParam)}`,
        loc,
      );
    }
  }
  const returnType = lowerer.checker.getReturnTypeOfSignature(signature);
  // A native function is allowed to return. Accepting `never` here would
  // let tsc erase all control flow after the call while the linked function
  // continues, making the generated program disagree with TypeScript.
  if ((returnType.flags & ts.TypeFlags.Never) !== 0) {
    return signatureDiag(
      binding.name,
      "the return type is 'never', but a native ABI return cannot uphold TypeScript's non-returning contract",
      loc,
    );
  }
  const declaredReturn = lowerer.mapTypeOf(returnType);
  const expectedReturn = ffiClassType(binding.returns);
  if (declaredReturn === null || !typeEquals(declaredReturn, expectedReturn)) {
    return signatureDiag(
      binding.name,
      `the return maps to '${declaredReturn === null ? lowerer.checker.typeToString(returnType) : lowerer.fmt(declaredReturn)}', ` +
        `which does not fit manifest class '${binding.returns}'`,
      loc,
    );
  }
  const returnDomainDiagnostic = ffiReturnDomainDiagnostic(lowerer, binding.returns, returnType);
  if (returnDomainDiagnostic !== null) {
    return signatureDiag(binding.name, returnDomainDiagnostic, loc);
  }
  return null;
}

export interface FfiValidationResult {
  diagnostics: ScrDiagnostic[];
  symbolsByName: ReadonlyMap<string, ReadonlySet<ts.Symbol>>;
}

/** True when a library callback may claim declarations from this file.
 * Ordinary program source is always eligible. Declaration files are
 * eligible only when they are project-owned: the standard library and
 * installed/workspace package declarations are existing ambient surfaces,
 * never callback declarations merely because a profile channel shares their
 * spelling. */
function libraryCallbackOwnsFile(lowerer: Lowerer, file: ts.SourceFile): boolean {
  return !file.isDeclarationFile || (!lowerer.isStdlibFile(file) && !lowerer.isNpmFile(file));
}

/** Resolve and validate every configured outbound binding before emit.
 * Candidate declarations are signature-only functions bearing the manifest
 * name anywhere in the program. Multiple scoped declarations are all native
 * bindings under the existing name-based call surface, so every candidate
 * must fit the one manifest ABI. Library callbacks additionally exclude
 * standard-library and package declaration files while retaining project
 * declaration files as authored callback surface. */
export function validateFfiImports(lowerer: Lowerer): FfiValidationResult {
  const diagnostics: ScrDiagnostic[] = [];
  const symbolsByName = new Map<string, ReadonlySet<ts.Symbol>>();
  const configuredNames = new Set(lowerer.ffiImports.filter(binding => binding.library === undefined).map((binding) => binding.name));
  const candidates = new Map<string, Map<ts.Symbol, ts.FunctionDeclaration>>();

  if (configuredNames.size === 0) return { diagnostics, symbolsByName };

  for (const file of lowerer.program.getSourceFiles()) {
    if (lowerer.libraryCallbacks && !libraryCallbackOwnsFile(lowerer, file)) continue;
    ts.walkPreorder(file, (node) => {
      if (ts.isFunctionDeclaration(node)) {
        if (
          node.body === undefined &&
          node.name !== undefined &&
          configuredNames.has(node.name.text)
        ) {
          const symbol = lowerer.checker.getSymbolAtLocation(node.name);
          if (symbol !== undefined) {
            let bySymbol = candidates.get(node.name.text);
            if (bySymbol === undefined) {
              bySymbol = new Map();
              candidates.set(node.name.text, bySymbol);
            }
            if (!bySymbol.has(symbol)) bySymbol.set(symbol, node);
          }
        }
        return "skip";
      }
      if (ts.isFunctionLike(node)) return "skip";
    });
  }

  for (const binding of lowerer.ffiImports) {
    if (binding.library !== undefined) continue;
    const bySymbol = candidates.get(binding.name);
    if (bySymbol === undefined || bySymbol.size === 0) {
      // A native-manifest binding with no declaration is a broken build
      // input. A library callback channel with no declaration is unused
      // CAPACITY: the registration symbol still dispatches it, nothing
      // calls it, and a later program revision may (a program that calls
      // the name without declaring it fails ordinary typechecking first).
      if (!lowerer.libraryCallbacks && !lowerer.ffiManifestCapacity) {
        diagnostics.push(
          ffiBindingDiag(
            binding.name,
            "the program has no signature-only function declaration with this name",
            { file: lowerer.entry.fileName, start: 0, end: 0 },
          ),
        );
      } else {
        // Preserve the distinction between unused capacity and a binding
        // whose program declaration was found but failed validation. The
        // latter deliberately leaves no map entry so calls poison without
        // duplicating the program-level diagnostic; the empty set lets call
        // lowering inspect same-named builtins, implementations, and
        // unsupported ambient declaration shapes individually.
        symbolsByName.set(binding.name, new Set());
      }
      continue;
    }
    const validSymbols = new Set<ts.Symbol>();
    let valid = true;
    for (const [symbol, declaration] of bySymbol) {
      const diagnostic = ffiDeclarationDiagnostic(
        lowerer,
        binding,
        symbol,
        locOf(declaration),
      );
      if (diagnostic === null) {
        validSymbols.add(symbol);
      } else {
        diagnostics.push(diagnostic);
        valid = false;
      }
    }
    if (valid) symbolsByName.set(binding.name, validSymbols);
  }

  return { diagnostics, symbolsByName };
}

/** A manifest-bound call of a signature-only ambient declaration. This
 * recognition deliberately runs before ambientUndefVarRootOf: without the
 * manifest the exact same source keeps Node's ReferenceError semantics;
 * with it, only the resolved declaration binding (never a shadowing
 * function with a body) becomes a direct native call. */
export function lowerFfiCall(lowerer: Lowerer, expr: ts.CallExpression): IrExpr | null {
    if (!ts.isIdentifier(expr.expression)) return null;
    const binding = lowerer.ffiImportsByName.get(expr.expression.text);
    if (binding?.library !== undefined) return null;
    if (binding === undefined) {
      // LIBRARY mode with a declared callback surface: a CALL of a
      // program-authored signature-only ambient function that names no
      // channel is the author reaching for the host seam the profile does
      // not provide — refuse with the callback teaching instead of the
      // ambient ReferenceError lowering. Scoped to project-owned source and
      // declaration files so lib.d.ts/@types/package ambients (parseInt,
      // setTimeout, …) keep every existing lowering; callback-free profiles
      // are untouched.
      if (lowerer.libraryCallbacks) {
        const symbol = lowerer.resolveValueSymbol(expr.expression);
        const decls = symbol === null ? [] : lowerer.checker.declarationsOf(symbol);
        const callbackShaped =
          decls.length > 0 &&
          decls.every(
            (decl) =>
              ts.isFunctionDeclaration(decl) &&
              decl.body === undefined &&
              libraryCallbackOwnsFile(lowerer, decl.getSourceFile()),
          );
        if (callbackShaped) {
          lowerer.pushDiag(
            libCallbackDiag(
              expr.expression.text,
              "the profile declares no callback channel with this name",
              locOf(expr),
            ),
          );
          throw new PoisonError();
        }
      }
      return null;
    }
    const loc = locOf(expr);
    const { binding: bindingFlavor, signature: signatureFlavor } = ffiFlavor(lowerer);
    const bindingError: (detail: string) => never = (detail) => {
      lowerer.pushDiag(bindingFlavor(binding.name, detail, loc));
      throw new PoisonError();
    };
    const signatureError = (detail: string): never => {
      lowerer.pushDiag(signatureFlavor(binding.name, detail, loc));
      throw new PoisonError();
    };
    const symbol = lowerer.resolveValueSymbol(expr.expression);
    if (!symbol) bindingError("the call has no resolved TypeScript symbol");
    if (lowerer.ffiBindingSymbols !== null) {
      const validSymbols = lowerer.ffiBindingSymbols.get(binding.name);
      // No entry means the program-level pass already diagnosed this
      // binding. Poison the statement without duplicating that diagnostic.
      if (validSymbols === undefined) throw new PoisonError();
      if (!validSymbols.has(symbol)) {
        if (lowerer.libraryCallbacks) {
          const declarations = lowerer.checker.declarationsOf(symbol);
          const programDeclarations = declarations.filter((decl) =>
            libraryCallbackOwnsFile(lowerer, decl.getSourceFile())
          );
          const programAmbient =
            programDeclarations.length > 0 &&
            programDeclarations.every(
              (decl) =>
                decl.getSourceFile().isDeclarationFile ||
                (ts.getCombinedModifierFlags(decl as ts.Declaration) &
                  ts.ModifierFlags.Ambient) !== 0,
            );
          if (programAmbient) {
            // A called, program-authored ambient with a configured channel
            // name is not unused capacity. Validate the resolved symbol now
            // so unsupported declaration forms (`declare const cb: ...`)
            // refuse SC4024 instead of silently dropping the call. A valid
            // declaration missed by the up-front syntax walk may proceed as
            // the callback binding after this exact-symbol check.
            const diagnostic = ffiDeclarationDiagnostic(lowerer, binding, symbol, loc);
            if (diagnostic !== null) {
              lowerer.pushDiag(diagnostic);
              throw new PoisonError();
            }
          } else {
            // Standard-library/package ambients and same-named program
            // implementations remain their ordinary TypeScript bindings;
            // the profile does not claim them.
            return null;
          }
        } else {
          // TypeScript resolved this call to a distinct local declaration.
          // The manifest owns only the exact validated ambient binding; a
          // same-named function with a body remains ordinary scriptc code.
          return null;
        }
      }
    } else {
      const diagnostic = ffiDeclarationDiagnostic(lowerer, binding, symbol, loc);
      if (diagnostic !== null) {
        lowerer.pushDiag(diagnostic);
        throw new PoisonError();
      }
    }
    if (expr.questionDotToken !== undefined || expr.typeArguments !== undefined) {
      signatureError("native bindings support direct, non-generic calls only");
    }
    if (expr.arguments.some(ts.isSpreadElement)) {
      signatureError("spread arguments do not have a fixed native ABI");
    }
    const expectedParams = ffiSourceParamTypes(binding.params);
    if (expr.arguments.length !== expectedParams.length) {
      signatureError(
        `this call passes ${expr.arguments.length} argument(s), but the native binding requires exactly ${expectedParams.length}`,
      );
    }
    const expectedReturn = ffiClassType(binding.returns);
    const sourceParams = ffiSourceParams(binding);
    const args = expr.arguments.map((arg, i) => {
      const sourceParam = sourceParams[i]!;
      const expected = expectedParams[i]!;
      const lowered = lowerer.lowerExprExpecting(arg, expected);
      // Retained identity is the runtime closure pointer. A coercion adapter
      // would be freshly allocated at registration and release sites, so an
      // assignable-but-different function shape (notably `() => number` into
      // `() => void`) cannot honestly participate in explicit release. The
      // adapter set comes from the mint sites themselves (Lowerer's
      // freshClosureAdapters), not name-prefix matching, so a new coercion
      // helper cannot silently slip past this guard.
      if (
        isFfiReleaseParam(sourceParam) ||
        (isFfiCallbackParam(sourceParam) && sourceParam.callback.lifetime === "retained")
      ) {
        if (
          lowered.kind === "dynCheck" ||
          (lowered.kind === "call" && lowerer.freshClosureAdapters.has(lowered.callee))
        ) {
          signatureError(
            `retained callback argument ${i + 1} must have the exact manifest function type; ` +
              `an implicit function adapter would change its release identity`,
          );
        }
        // An inline function value at a RELEASE site can never match:
        // lifted lambdas always carry a captures list (even an empty one),
        // so the backend creates a fresh closure per evaluation of the
        // expression — the release argument is a pointer no registration
        // holds, a guaranteed runtime trap. Declared functions stay valid
        // here — their value is the interned immortal closure (captures
        // undefined), one pointer for every mention. Registration sites
        // still accept literals: an unnameable registration is simply
        // permanent, released by the exit teardown (the live-at-exit
        // fixture shape), and hides no matching failure.
        if (
          isFfiReleaseParam(sourceParam) &&
          lowered.kind === "closure" &&
          lowerer.liftedFns.some((f) => f.name === lowered.fnName && f.captures !== undefined)
        ) {
          signatureError(
            `retained callback argument ${i + 1} cannot be an inline function value; ` +
              `each evaluation creates a fresh closure no registration holds — ` +
              `pass the same named value used to register`,
          );
        }
      }
      return lowered;
    });
    return {
      kind: "ffiCall",
      import: binding.name,
      args,
      type: expectedReturn,
      loc,
    };
  }

/** Full builtin dispatch for compile-time callable projections. A projected
 * alias must traverse the same spoke/validation ladder as its direct import;
 * jumping to the table tail would bypass checked-dynamic argument errors. */
function lowerProjectedBuiltinCall(
  lowerer: Lowerer,
  expr: ts.CallExpression,
  bi: { module: string; member: string },
  loc: SrcLoc,
): IrExpr {
  if (bi.module === "child_process" && bi.member === "execFile") {
    return lowerer.lowerExecFileCall(expr, loc);
  }
  if (bi.module === "timers") {
    const timersServed = lowerTimersMemberCall(lowerer, expr, bi.member, loc);
    if (timersServed) return timersServed;
  }
  const served = lowerer.lowerNetModuleCall(expr, bi, loc);
  if (served) return served;
  const dgramServed = lowerer.lowerDgramDnsModuleCall(expr, bi, loc);
  if (dgramServed) return dgramServed;
  const assertServed = lowerer.lowerAssertModuleCall(expr, bi, loc);
  if (assertServed) return assertServed;
  const testServed = lowerer.lowerNodeTestModuleCall(expr, bi, loc);
  if (testServed) return testServed;
  const utilServed = lowerer.lowerUtilModuleCall(expr, bi, loc);
  if (utilServed) return utilServed;
  const streamServed = lowerStreamModuleCall(lowerer, expr, bi, loc);
  if (streamServed) return streamServed;
  const fsTs = lowerer.lowerFsToUnixTimestampCall(expr, bi, loc);
  if (fsTs) return fsTs;
  const fsLadder = lowerer.lowerFsLadderCall(expr, bi, loc);
  if (fsLadder) return fsLadder;
  const cryptoServed = lowerer.lowerCryptoModuleCall(expr, bi, loc);
  if (cryptoServed) return cryptoServed;
  const timersInterval = lowerer.lowerTimersPromisesSetInterval(expr, bi, loc);
  if (timersInterval) return timersInterval;
  const nodeModuleServed = lowerNodeModuleCall(lowerer, expr, bi, loc);
  if (nodeModuleServed) return nodeModuleServed;
  const builtinFn = builtinModuleFnOf(lowerer, bi.module, bi.member);
  if (!builtinFn) {
    lowerer.noLowering(
      `${bi.module}.${bi.member}`,
      expr,
      builtinFenceHintOf(bi.module, bi.member),
      ts.isIdentifier(expr.expression) ? lowerer.resolveValueSymbol(expr.expression) : undefined,
    );
  }
  return lowerer.lowerBuiltinModuleCall(expr, bi, builtinFn, loc);
}

const ERROR_CALL_FORMS = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError"]);

/** `arr.entries()` / `.keys()` / `.values()` as a VALUE (spread, Array.from, a stored iterator, a manual `.next()`): the typed array enters dyn as
 * itself and the checked-dynamic array iterator answers, so the result is an iterator object exactly as JS builds one. */
function lowerArrayIteratorValueCall(lowerer: Lowerer, call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
  const name = access.name.text;
  if ((name !== "entries" && name !== "keys" && name !== "values") || call.arguments.length !== 0 || call.questionDotToken || access.questionDotToken) return null;
  if (!browserTarget() || !nativeDyn() || !lowerer.isStdlibMember(access)) return null;
  const recvT = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
  if (recvT?.kind !== "array" && recvT?.kind !== "bytes") return null;
  const receiver = lowerer.lowerExpr(access.expression);
  return { kind: "dynInvoke", recv: lowerer.coerceInto(access.expression, receiver, DYN), method: name, calleeName: access.getText(), args: [], type: DYN, loc: locOf(call) };
}

/** A call whose callee is a member read of a checked-dynamic value (`this.setState(x)` on a class whose base is a JS function constructor,
 * `o.f(x)` through an `any` chain): JS binds `this` to the member's receiver, so the receiver is evaluated once into a hidden local and
 * passed to the dynCall alongside the keyed read. Any other callee has no receiver. */
function dynMemberCall(lowerer: Lowerer, callee: IrExpr, build: (callee: IrExpr, receiver?: IrExpr) => IrExpr, loc: SrcLoc): IrExpr {
  if (callee.kind !== "dynKeyGet" || callee.value.type.kind !== "dyn") return build(callee);
  const local = lowerer.declareHiddenLocal("%dynRecv", DYN);
  const ref: IrExpr = { kind: "varRef", localId: local.id, type: DYN, loc };
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: callee.value, loc }], result: build({ ...callee, value: ref }, ref), type: DYN, loc };
}

/** Does a `?.` guard this access (`a?.b`, `a?.b.c`)? */
function inOptionalChain(access: ts.Expression): boolean {
  for (let at = access; ; at = at.expression) {
    if (!ts.isPropertyAccessExpression(at) && !ts.isElementAccessExpression(at) && !ts.isCallExpression(at) && !ts.isNonNullExpression(at)) return false;
    if (!ts.isNonNullExpression(at) && at.questionDotToken) return true;
  }
}

export function lowerCall(lowerer: Lowerer, expr: ts.CallExpression): IrExpr {
  const brandedPrivate = lowerBrandedPrivateCall(lowerer, expr);
  if (brandedPrivate) return brandedPrivate;
    const loc = locOf(expr);

    // A function imported from a typed host module (an ambient `declare module "host:..."`): a wasm import call.
    { const hosted = lowerHostModuleCall(lowerer, expr); if (hosted) return hosted; }

    { const writtenBack = lowerPageWriteBackCall(lowerer, expr); if (writtenBack) return writtenBack; }

    // A captured Array.prototype method called with `.call` (Svelte's `index_of.call(list, x)`).
    { const aliasCall = lowerArrayPrototypeAliasCall(lowerer, expr); if (aliasCall !== null) return aliasCall; }

    // `x.method!(...)` and `(x.method)(...)`: a method call with its receiver, as without the assertion or the parentheses.
    // Parentheses end an optional chain (`(a?.b)(x)` throws for a missing `a`), so that form stays as it is.
    if (browserTarget() && !expr.questionDotToken) {
      let callee: ts.Expression = expr.expression, parens = false;
      while (ts.isParenthesizedExpression(callee) || ts.isNonNullExpression(callee)) { parens ||= ts.isParenthesizedExpression(callee); callee = callee.expression; }
      if (callee !== expr.expression && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) && !(parens && inOptionalChain(callee))) {
        return lowerer.lowerExpr(Object.create(expr, { expression: { value: callee } }) as ts.CallExpression);
      }
    }

    // The indirect-call idiom `(0, f)(x)` / `(0, a[i])(x)`: a call of the
    // value with no receiver (`this` undefined), the shape bundlers and
    // React emit to avoid binding a method receiver.
    {
      let callee: ts.Expression = expr.expression;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if (ts.isBinaryExpression(callee) && callee.operatorToken.kind === ts.SyntaxKind.CommaToken && ts.isNumericLiteral(callee.left)) {
        const value = lowerer.lowerExpr(callee.right as ts.Expression);
        if (value.type.kind === "func") {
          const args = completeFuncValueArgs(lowerer, expr, value.type, loc);
          return { kind: "callValue", callee: value, args, type: value.type.ret, loc };
        }
      }
    }

    // `Function("return this")`: the global-object probe (lower-global-value.ts).
    { const probe = lowerFunctionReturnThis(lowerer, expr); if (probe) return probe; }
    // `RegExp(pattern, flags?)` without `new` constructs exactly like
    // `new RegExp(...)` for string patterns (ECMA-262 RegExp called as a
    // function): share the construction lowering.
    if (ts.isIdentifier(expr.expression) && expr.expression.text === "RegExp" &&
        lowerer.isStdlibGlobal(expr.expression, "RegExp")) {
      return lowerNew(lowerer, expr as unknown as ts.NewExpression);
    }
    // Likewise the Error family: `Error(msg)` is `new Error(msg)`.
    if (browserTarget() && ts.isIdentifier(expr.expression) && ERROR_CALL_FORMS.has(expr.expression.text) &&
        lowerer.isStdlibGlobal(expr.expression, expr.expression.text)) {
      return lowerNew(lowerer, expr as unknown as ts.NewExpression);
    }

    // Object's checker return type is `any`. Claim known object inputs
    // before generic checked-dynamic dispatch tries to load the constructor.
    if (ts.isIdentifier(expr.expression) && expr.expression.text === "Object" &&
        lowerer.isStdlibGlobal(expr.expression, "Object")) {
      const object = lowerObjectConstructor(lowerer, expr.arguments, loc);
      if (object) return object;
    }

    // A call whose chain ROOTS at an ambient-undefined name (`declare
    // const value: Y | undefined; value?.foo("a")`, `declare function
    // chain...; chain(o).mapValues(f).value()`, a trap binding's read):
    // Node evaluates the root FIRST and throws the catchable
    // ReferenceError before any member, type argument, or argument runs —
    // the whole call IS that throw, typed by the use site (arguments
    // never lower; Node never evaluates them). Claimed before every
    // intrinsic and dispatch path: no lowering can answer differently
    // when the root read itself is the crash.
    {
      const root = ambientUndefVarRootOf(lowerer, expr);
      if (root !== null) {
        const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
        const t =
          mapped && mapped.kind !== "void" && !lowerer.typeNamesUnregisteredClass(mapped)
            ? mapped
            : (contextualUndefReadType(lowerer, expr) ?? F64);
        return nsUndefRead(lowerer, root.text, expr, t);
      }
    }
    // A method call through a NULLISH binding (`const i: I<A & B> = null
    // as any; i.fn(...)` — the receiver provably holds null/undefined
    // forever): the member READ throws Node's exact TypeError before any
    // argument evaluates — the whole call lowers to that throw. Claimed
    // when the receiver's type has no mapping (no other story exists) or
    // the member is a generic signature (the alternative is the
    // interface-dispatch fence — the runtime truth is this throw).
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      ts.isIdentifier(expr.expression.expression) &&
      expr.expression.questionDotToken === undefined
    ) {
      const recvSym = lowerer.resolveValueSymbol(expr.expression.expression);
      const unit = nullishValueUnitOf(lowerer, recvSym);
      if (unit !== null) {
        const recvUnmappable =
          recvSym !== null && lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(recvSym)) === null;
        const propSym = lowerer.checker.getPropertyOfType(
          lowerer.typeOf(expr.expression.expression),
          expr.expression.name.text,
        );
        const genericMember =
          propSym !== undefined && propSym !== null &&
          isGenericCallableMemberType(lowerer.checker.getTypeOfSymbol(propSym), lowerer.checker);
        if (recvUnmappable || genericMember) {
          const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
          const t = mapped && mapped.kind !== "void" && !lowerer.typeNamesUnregisteredClass(mapped) ? mapped : F64;
          return nodeThrowExpr(1, "", `Cannot read properties of ${unit} (reading '${expr.expression.name.text}')`, t, loc);
        }
      }
    }

    // `require("spec")` through a createRequire binding (and the inline
    // `createRequire(import.meta.url)("spec")` spelling — a CallExpression
    // callee no other dispatch path serves): the static erasure —
    // builtins/json/npm per lowerCreateRequireCall's arms.
    {
      const crServed = lowerCreateRequireCall(lowerer, expr, loc);
      if (crServed) return crServed;
    }

    {
      const resolved = lowerImportMetaResolveCall(lowerer, expr) ?? lowerRequireResolveCall(lowerer, expr);
      if (resolved) return resolved;
    }

    // `process.getuid?.()` — intercepted BEFORE the optional-chain
    // machinery (the member always exists on a POSIX target, so the
    // optional call IS the call; `process.getuid` itself has no value
    // lowering for the chain to guard).
    const processOptional = lowerer.lowerProcessOptionalMethodCall(expr);
    if (processOptional) return processOptional;
    const reqStreamOptional = lowerCompatReqStreamOptionalCall(lowerer, expr);
    if (reqStreamOptional) return reqStreamOptional;
    // `t.unref?.()` on a Timeout handle — same story: the method always
    // exists, so the optional call is the call.
    if (expr.questionDotToken && ts.isPropertyAccessExpression(expr.expression)) {
      const timeoutOptional = lowerer.lowerTimeoutMethodCall(expr, expr.expression);
      if (timeoutOptional) return timeoutOptional;
    }
    // `req.session?.m(...)` remains absent on compatibility requests. Live
    // `req.stream` calls now pass through the normal optional-chain and h2
    // stream lowering using lowerServerProperty's checked getter.
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      ts.isPropertyAccessExpression(expr.expression.expression) &&
      !expr.expression.expression.questionDotToken &&
      expr.expression.expression.name.text === "session" &&
      ts.isIdentifier(expr.expression.expression.expression) &&
      lowerer.mapTypeOf(lowerer.typeOf(expr.expression.expression.expression))?.kind === "httpReq" &&
      lowerer.isStdlibMember(expr.expression.expression)
    ) {
      const member = expr.expression.expression.name.text;
      if (!ts.isExpressionStatement(expr.parent) && !ts.isArrowFunction(expr.parent)) {
        lowerer.unsupported(
          "SC1090",
          expr,
          `using the result of the '${member}${expr.expression.questionDotToken ? "?." : "."}${expr.expression.name.text}(...)' call (${member} is always undefined on this HTTP/1.1 lowering — call it as its own statement)`,
        );
      }
      if (!expr.expression.questionDotToken) {
        // The UNGUARDED form: on this lowering (and in Node, on every
        // HTTP/1.1 connection of an allowHTTP1 server) req.stream is
        // undefined — the member read on undefined THROWS Node's exact
        // TypeError, catchably (JS evaluates the receiver, throws reading
        // the method, and never evaluates the arguments — the identifier
        // receiver and unevaluated arguments make that order exact here).
        return {
          kind: "libCall",
          fn: "http2.streamUndefCall",
          args: [{ kind: "strLit", value: expr.expression.name.text, type: STRING, loc }],
          type: VOID,
          loc,
        };
      }
      return { kind: "libCall", fn: "http2.streamNoop", args: [], type: VOID, loc };
    }

    // Optional-chain call forms: `f?.()` (the token on the call) and
    // `a?.m()` (the token on the member access). The handled markers keep
    // the chain lowering's re-entrant dispatch from looping.
    if (
      (expr.questionDotToken && !lowerer.chainHandled.has(expr)) ||
      ((ts.isPropertyAccessExpression(expr.expression) || ts.isElementAccessExpression(expr.expression)) &&
        expr.expression.questionDotToken &&
        !lowerer.chainHandled.has(expr.expression))
    ) {
      return lowerer.lowerOptionalChain(expr);
    }

    // super(...) is handled by the derived-constructor lowering as a
    // top-level statement (its field-initializer ordering lives there);
    // any other position would misorder initialization — rejected.
    if (expr.expression.kind === ts.SyntaxKind.SuperKeyword) {
      const superCall = lowerer.ctx.superCall;
      if (superCall) return superCall(expr) as IrExpr;
      lowerer.unsupported("SC1090", expr, "super() calls anywhere but as a top-level constructor statement");
    }
    // super.method(...): a DIRECT (never virtual) call of the base chain's
    // implementation over the same `this` — JS's super dispatch exactly.
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      expr.expression.expression.kind === ts.SyntaxKind.SuperKeyword
    ) {
      if (lowerer.pageClassSuper) return lowerer.pageClassSuper(expr, expr.expression);
      return lowerer.lowerSuperMethodCall(expr, expr.expression);
    }

    const consoleMember = lowerer.consoleCallMember(expr);
    // A spread argument (`console.log("x", ...values)`) in untyped page code: a call of the function the console holds.
    if (consoleMember !== null && expr.arguments.some(ts.isSpreadElement) && (untypedPageJs(expr) || tsUntyped())) {
      return {
        kind: "dynCall", callee: lowerer.lowerExprExpecting(expr.expression, DYN), calleeName: expr.expression.getText(),
        args: expr.arguments.map((arg) => lowerer.lowerExprExpecting(ts.isSpreadElement(arg) ? arg.expression : arg, DYN)),
        spreads: expr.arguments.flatMap((arg, index) => ts.isSpreadElement(arg) ? [{ arg: index, what: arg.expression.getText() }] : []), type: DYN, loc,
      };
    }
    if (consoleMember !== null) {
      // A namespace returned by user code must evaluate before the log
      // arguments. Only the global and literal builtin require plumbing
      // have no receiver evaluation to preserve.
      const access = ts.isPropertyAccessExpression(expr.expression) ? expr.expression : null;
      const created = access && ts.isCallExpression(access.expression) ? createRequireSpecOf(lowerer, access.expression) : null;
      const receiver = access && !lowerer.isStdlibGlobal(access.expression, "console") &&
        requireSpecOf(access.expression) === null &&
        created?.spec !== "node:console" && created?.spec !== "console"
        ? lowerer.lowerExpr(access.expression) : null;
      const withReceiver = (result: IrExpr): IrExpr => receiver === null ? result : {
        kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: receiver, loc }], result, type: result.type, loc,
      };
      // console.log/info/debug write stdout; console.error and console.warn
      // are one stream in Node (warn IS error, info and debug ARE log) and
      // write stderr with the exact same formatting. Node's formatter is
      // formatWithOptions: string arguments print verbatim, numbers and
      // booleans directly, and EVERYTHING else through util.inspect at the
      // rest-args depth 2 — which the static inspect machinery renders
      // here (arrays, records, unions, Maps/Sets, undefined/null, ...);
      // shapes inspect cannot render keep honest per-argument fences.
      const surface = `console.${consoleMember}`;
      const stdoutMember = consoleMember === "log" || consoleMember === "info" || consoleMember === "debug";
      // A LITERAL format string with %-specifiers and further arguments
      // (`console.log('Mismatched %s function calls. Expected %s, actual
      // %d.', name, seg, n)` — test/common's exit report): Node's console
      // formatter IS util.format — route through the format lowering and
      // print its one string. Specifier-free first strings keep the
      // plain space-joined path below (identical output, cheaper).
      if (
        expr.arguments.length > 1 &&
        expr.arguments[0] !== undefined &&
        (ts.isStringLiteral(expr.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(expr.arguments[0])) &&
        /%[sdifjoOc%]/.test(expr.arguments[0].text)
      ) {
        const formatted = lowerFormatCall(lowerer, expr, loc, false);
        return withReceiver({
          kind: "intrinsic",
          name: stdoutMember ? "console.log" : "console.error",
          args: [formatted],
          type: VOID,
          loc,
        });
      }
      const args = expr.arguments.map((a) => {
        const lowered = lowerer.lowerExpr(a);
        // Browser target: the page's console formats every non-scalar value
        // itself (engine values as they are; compiled values as their JS form).
        if (browserTarget() && lowered.type.kind !== "f64" && lowered.type.kind !== "string" && lowered.type.kind !== "bool") {
          return lowered.type.kind === "jsval" || lowered.type.kind === "dyn" ? lowered : untypedForPage(lowerer, lowered) ?? lowerer.coerceToExpected(lowered, JSVAL);
        }
        // Browser target: the page's console formats the engine value itself.
        if (lowered.type.kind === "jsval" && !browserTarget()) {
          // Node prints objects with util.inspect formatting, which
          // String() cannot match — silent divergence is banned. Templates
          // are ToString (Node-exact), casts are validated: both honest.
          lowerer.unsupported(
            "SC1090",
            a,
            `${surface} of 'any' values (wrap it: ${surface}(\`\${v}\`), or validate with 'as <type>' first)`,
          );
        }
        // Checked-dynamic values carry their own shape, so the runtime
        // renders them exactly like Node's console formatter renders a
        // non-format argument: strings VERBATIM, everything else through
        // inspect at the rest-args depth 2 (formatWithOptions) — scalar
        // kinds byte-exactly, boxed functions as [Function: name] /
        // [Function (anonymous)], composites through the dyn walk
        // (insp.dyn). Never throws — Node's console.log never does.
        if (lowered.type.kind === "dyn") {
          return {
            kind: "libCall",
            fn: "insp.dynS",
            args: [lowered, { kind: "numLit", value: 2, type: F64, loc }],
            type: STRING,
            loc,
          } satisfies IrExpr;
        }
        // A function VALUE prints Node's [Function: name] form by boxing
        // across the checked-dynamic boundary (the box carries the
        // best-effort reference-site name — the documented naming stance)
        // and rendering through the same dyn arm.
        if (
          lowered.type.kind === "func" &&
          canBoxFuncIntoDyn(lowered.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
        ) {
          const name = jsFuncNameOf(a);
          const boxed: IrExpr = {
            kind: "dynFrom",
            value: lowered,
            type: DYN,
            ...(name !== null ? { fnName: name } : {}),
            loc,
          };
          return {
            kind: "libCall",
            fn: "insp.dynS",
            args: [boxed, { kind: "numLit", value: 2, type: F64, loc }],
            type: STRING,
            loc,
          } satisfies IrExpr;
        }
        // number/string/boolean ride the ScrLogArg protocol directly (the
        // runtime formats them Node-exactly — including -0).
        if (lowered.type.kind === "f64" || lowered.type.kind === "string" || lowered.type.kind === "bool") {
          return lowered;
        }
        // Everything else renders through the static inspect machinery at
        // the rest-args depth 2 (formatWithOptions): arrays, records,
        // unions (a string arm prints VERBATIM — the console.log vs
        // inspect distinction, per arm), Maps/Sets, plain undefined/null,
        // regexes, symbols, error values, Buffers. Shapes inspect cannot
        // render fence honestly with the reason.
        return lowerConsoleInspectArg(lowerer, a, lowered, surface, loc);
      });
      return withReceiver({
        kind: "intrinsic",
        name: stdoutMember ? "console.log" : "console.error",
        args,
        type: VOID,
        loc,
      });
    }

    if (ts.isPropertyAccessExpression(expr.expression) &&
        TIMER_MODULE_MEMBERS.has(expr.expression.name.text) &&
        lowerer.stdlibGlobalMember(expr.expression, "globalThis") === expr.expression.name.text) {
      const served = lowerTimersMemberCall(lowerer, expr, expr.expression.name.text, loc);
      if (served) return served;
    }

    // The timer globals — setTimeout/clearTimeout, setInterval/
    // clearInterval, setImmediate/clearImmediate. Provenance-checked (a
    // user function shadowing the name has a different, non-ambient
    // symbol); the shared member dispatch also serves the node:timers
    // module forms (Node's timers module re-exports the globals).
    if (
      ts.isIdentifier(expr.expression) &&
      TIMER_MODULE_MEMBERS.has(expr.expression.text) &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined) &&
      // A named/destructured node:timers/promises import shares the
      // spelling but is the PROMISIFIED surface (`await setTimeout(1)`)
      // — its own builtin-module lowering owns it below.
      lowerer.builtinImportOf(expr.expression)?.module !== "timers/promises"
    ) {
      const served = lowerTimersMemberCall(lowerer, expr, expr.expression.text, loc);
      if (served) return served;
    }

    // queueMicrotask: the callback enters the SAME FIFO promise
    // continuations ride (one microtask order), and a throw surfaces as
    // an UNCAUGHT exception, like Node. A checked-dynamic argument (the
    // mustCall wrapper, the suite's invalid-input probes) routes to the
    // runtime form that throws Node's ERR_INVALID_ARG_TYPE synchronously
    // on non-functions; extra arguments are Node-ignored (evaluated
    // nowhere — a documented residue: Node evaluates them). Provenance-
    // checked like setTimeout.
    if (
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "queueMicrotask" &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
    ) {
      if (expr.arguments.length === 0) {
        // Node: queueMicrotask() throws ERR_INVALID_ARG_TYPE at runtime
        // (the undefined callback) — the Dyn form delivers exactly that.
        return { kind: "libCall", fn: "timers.queueMicrotaskDyn", args: [dynUndefinedExpr(loc)], type: VOID, loc };
      }
      const raw = expr.arguments[0]!;
      const cb = lowerer.lowerExpr(raw);
      if (cb.type.kind === "dyn") {
        return { kind: "libCall", fn: "timers.queueMicrotaskDyn", args: [cb], type: VOID, loc };
      }
      if (cb.type.kind !== "func" && (cb.kind === "unitLit" || lowerer.dynConvertible(cb.type))) {
        // A statically-typed non-function (the invalid-input probes'
        // scalars and unions): Node's synchronous ERR_INVALID_ARG_TYPE,
        // through the Dyn form.
        return {
          kind: "libCall",
          fn: "timers.queueMicrotaskDyn",
          args: [{ kind: "dynFrom", value: cb, type: DYN, loc }],
          type: VOID,
          loc,
        };
      }
      const adapted = adaptZeroArgTimerCallback(lowerer, cb, raw, loc);
      if (adapted.type.kind !== "func") {
        lowerer.noLowering(
          `queueMicrotask with a '${lowerer.fmt(cb.type)}' argument`,
          raw,
          "a zero-parameter function is the lowered form",
        );
      }
      return { kind: "libCall", fn: "timers.queueMicrotask", args: [adapted], type: VOID, loc };
    }

    // structuredClone: the JSON-safe + bytes subset over the checked-dynamic tree, deep;
    // %DOMException clones through WebIDL serialization (name/message,
    // the code re-derives). Functions/handles throw the spec's catchable
    // DataCloneError; cycles fence (the checked-dynamic tree cannot represent them — Node
    // clones cycles, a documented divergence). Option validation throws
    // Node's exact errors; the zero-argument call Node's
    // ERR_MISSING_ARGS. Provenance-checked like setTimeout.
    const staticallyTypedArg = (a: ts.Expression | undefined): boolean => {
      if (a === undefined) return false;
      const t = lowerer.mapTypeOf(lowerer.typeOf(a));
      return t !== null && t.kind !== "dyn" && t.kind !== "jsval" && t.kind !== "void";
    };
    if (
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "structuredClone" &&
      (lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined) ||
        // Browser target: the global is declared by the DOM library (page-owned), but a compiled value has no page form to clone:
        // the compiled clone (typed values by their type, dyn values by the dyn algorithm) is the exact one. Under engine dyn a
        // dyn value is a page value, which the page clones; a statically typed argument is compiled data, so it takes the
        // compiled clone there too (the page's clone refuses the facade engine dyn would hand it).
        (browserTarget() && (nativeDyn() || staticallyTypedArg(expr.arguments[0])) && (() => { const sym = lowerer.resolveValueSymbol(expr.expression); const ds = sym ? lowerer.checker.declarationsOf(sym) : [];
          // (Node's types declare it too, and under nodeHost they are the host's, not the standard library.)
          return ds.length > 0 && ds.every((d) => isDomLibFile(d.getSourceFile().fileName) || isNodeTypesPath(d.getSourceFile().fileName)); })()))
    ) {
      if (expr.arguments.length === 0) {
        return { kind: "libCall", fn: "dyn.cloneMissing", args: [], type: DYN, loc };
      }
      if (expr.arguments.length > 2) {
        lowerer.noLowering(`structuredClone with ${expr.arguments.length} arguments`, expr);
      }
      const toDynArg = (a: ts.Expression | undefined): IrExpr => {
        if (!a) return dynUndefinedExpr(loc);
        const v = lowerer.lowerExpr(a);
        const conv = lowerer.coerceToExpected(v, DYN);
        if (conv.type.kind !== "dyn") {
          lowerer.noLowering(
            `structuredClone with a '${lowerer.fmt(v.type)}' argument`,
            a,
            "JSON-safe data, bytes, and DOMException values are the cloneable subset",
          );
        }
        return conv;
      };
      const valueNode = expr.arguments[0]!;
      // A NON-EMPTY transfer array of static values: nothing static is
      // transferable, so the call is Node's DataCloneError — decided here
      // (the list's values need no dyn representation to fail). An EMPTY
      // literal transfer list is a no-op member and drops.
      {
        let optNode = expr.arguments[1];
        while (optNode && ts.isParenthesizedExpression(optNode)) optNode = optNode.expression;
        if (optNode && ts.isObjectLiteralExpression(optNode)) {
          const tr = optNode.properties.find(
            (p): p is ts.PropertyAssignment =>
              ts.isPropertyAssignment(p) && p.name !== undefined &&
              (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === "transfer",
          );
          // (experimentalPageBuffersStayPage: an element held untyped may be a page ArrayBuffer, which the page
          // transfers: the call runs.)
          const untypedElement = (el: ts.Expression): boolean => { const t = lowerer.mapTypeOf(lowerer.typeOf(el)); return t === null || t.kind === "dyn" || t.kind === "jsval"; };
          if (tr && ts.isArrayLiteralExpression(tr.initializer) && tr.initializer.elements.length > 0 &&
              !(pageBuffersStayPageEnabled() && tr.initializer.elements.some((el) => !ts.isSpreadElement(el) && untypedElement(el)))) {
            return { kind: "libCall", fn: "dyn.cloneTransferFail", args: [], type: DYN, loc };
          }
        }
      }
      // A statically typed value with no options: a deep copy built from the
      // type itself (deep-clone.ts) — nothing is shared with the original.
      // Options that can do nothing (`{}`, `{ transfer: [] }` as a literal) are
      // the same call.
      const inertOptions = (o: ts.Expression | undefined): boolean => {
        while (o && ts.isParenthesizedExpression(o)) o = o.expression;
        return !!o && ts.isObjectLiteralExpression(o) && o.properties.every((p) => ts.isPropertyAssignment(p) && p.name !== undefined &&
          (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === "transfer" && ts.isArrayLiteralExpression(p.initializer) && p.initializer.elements.length === 0);
      };
      if (expr.arguments.length === 1 || (expr.arguments.length === 2 && inertOptions(expr.arguments[1]))) {
        const staticT = lowerer.mapTypeOf(lowerer.typeOf(valueNode));
        if (staticT !== null && staticT.kind !== "dyn" && staticT.kind !== "void") {
          const lowered = lowerer.coerceToExpected(lowerer.lowerExpr(valueNode), staticT);
          const copy = typeEquals(lowered.type, staticT) ? deepCloneValue(lowerer, lowered, loc) : null;
          if (copy) return copy;
        }
      }
      const optsArg = toDynArg(expr.arguments[1]);
      // A DOMException value clones through its own runtime arm — the
      // typed result keeps the class (instanceof, .code, throwability).
      const valueT = lowerer.mapTypeOf(lowerer.typeOf(valueNode));
      if (valueT?.kind === "object" && valueT.className === "%DOMException") {
        const recv = lowerer.lowerExpr(valueNode);
        return {
          kind: "libCall",
          fn: "error.domClone",
          args: [recv, optsArg],
          type: { kind: "object", className: "%DOMException" },
          loc,
        };
      }
      // A class instance whose clone lands in a class-typed slot: the structured clone of an instance is a plain object
      // of its own data properties, with no prototype link, which a slot of the class cannot hold. (A clone that flows
      // only to untyped code is that plain object, below.) Errors and DOMExceptions clone by their own serialization.
      {
        const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr));
        const isErrorClass = (name: string): boolean => {
          for (let info = lowerer.classes.get(name) ?? null; info; info = info.base ?? null) if (RUNTIME_ERROR_CLASSES.has(info.def.name)) return true;
          return false;
        };
        if (valueT?.kind === "object" && resultT?.kind === "object" && lowerer.classes.has(valueT.className) && !isErrorClass(valueT.className) && !resultDiscarded(expr)) {
          lowerer.unsupported("SC1090", expr,
            `structuredClone of a '${valueT.className.replace(/^%/, "")}' instance into a slot of its class (the clone is a plain object without the class's prototype: type the result as a plain object shape, or copy the fields)`);
        }
      }
      const value = toDynArg(valueNode);
      const cloned: IrExpr = { kind: "libCall", fn: "dyn.structuredClone", args: [value, optsArg], type: DYN, loc };
      // The declared result is the value's own type (the generic's T):
      // validate the dyn copy back into it when the type can be checked;
      // dyn-typed and unmappable results stay dyn values (JS files).
      const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr));
      // (a discarded result is not checked: the clone's own errors, a DataCloneError, are what the call shows)
      if (
        resultT !== null && resultT.kind !== "dyn" && resultT.kind !== "void" && !resultDiscarded(expr) &&
        canDynCheckTo(resultT, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ) {
        return { kind: "dynCheck", value: cloned, type: resultT, loc };
      }
      return cloned;
    }

    // comptime: compile-time evaluation. Provenance-checked like setTimeout —
    // a user function named `comptime` has a different, non-ambient symbol
    // and takes the ordinary call paths.
    if (
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "comptime" &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
    ) {
      return lowerer.lowerComptime(expr);
    }

    // The lib constructors-as-functions with STATIC conversion semantics:
    // String(x) is exactly the template-literal ToString, Boolean(x) is
    // exactly the condition ToBoolean (union arms included), Number(x) is
    // ToNumber where it lowers exactly: numbers pass through, booleans
    // become 1/0, null becomes 0, and undefined becomes NaN. Strings use
    // the runtime's StringToNumber parser (num.fromString — the full
    // StringNumericLiteral grammar in scr_string.c).
    // Provenance-checked like setTimeout; zero-arg forms are the JS
    // constants ("", false, 0). Wrapper objects stay fenced except where
    // the receiver is immediately converted by a direct String method call.
    // atob/btoa through the global object (`globalThis.btoa(x)`); the bare spelling lowers with the other globals below.
    for (const name of ["atob", "btoa"] as const) {
      if (!ts.isIdentifier(expr.expression) && lowerer.isStdlibGlobal(expr.expression, name)) return lowerBase64GlobalCall(lowerer, expr, name, loc);
    }

    if (
      lowerer.isStdlibGlobal(expr.expression, "BigInt")
    ) {
      if (expr.arguments.length !== 1) {
        lowerer.noLowering(`BigInt with ${expr.arguments.length} arguments`, expr);
      }
      const argNode = expr.arguments[0]!;
      // Captured optional storage can change after TypeScript's guard.
      // BigInt consumes the stored value, including its nullish tag.
      const arg = optionalCallValue(lowerer, argNode) ?? lowerer.lowerExpr(argNode);
      const converted = lowerBigIntConstructorValue(lowerer, arg, loc);
      if (converted) return converted;
      lowerer.noLowering(`BigInt of ${lowerer.fmt(arg.type)} values`, argNode, "string, number, boolean, and bigint arguments are supported");
    }

    if (
      lowerer.isStdlibGlobal(expr.expression, "String") ||
      lowerer.isStdlibGlobal(expr.expression, "Boolean") ||
      lowerer.isStdlibGlobal(expr.expression, "Number")
    ) {
      const name = lowerer.isStdlibGlobal(expr.expression, "String") ? "String" :
        lowerer.isStdlibGlobal(expr.expression, "Boolean") ? "Boolean" : "Number";
      if (expr.arguments.length > 1) {
        lowerer.noLowering(`${name} with ${expr.arguments.length} arguments`, expr);
      }
      const argNode = expr.arguments[0];
      if (!argNode) {
        if (name === "String") return { kind: "strLit", value: "", type: STRING, loc };
        if (name === "Boolean") return { kind: "boolLit", value: false, type: BOOL, loc };
        return { kind: "numLit", value: 0, type: F64, loc };
      }
      // String(e) on a catch binding: the snapshot's own ToString —
      // intercepted before lowerExpr (caughtRead would fence the raw read).
      if (name === "String") {
        const caught = lowerer.caughtToString(argNode);
        if (caught) return caught;
      }
      // Boolean(x) IS condition position: route through lowerCondition so
      // `&&`/`||` operands descend as ToBoolean'd conditions (JS-exact —
      // `Boolean(a && b)` ≡ `Boolean(a) && Boolean(b)`, short-circuit
      // preserved). This also admits mixed-kind operands with no VALUE
      // representation (`Boolean(rec && list.some(f))` — a record and a
      // bool) that a value lowering of the `&&` would fence on.
      if (name === "Boolean") return lowerer.lowerCondition(argNode);
      if (name === "Number") {
        const value = lowerNumberConstructorValue(lowerer, argNode, loc);
        // Number(x) of a number slot that may hold JS's undefined (an
        // out-of-range typed-array read, native lane): NaN.
        if (llvmLaneTarget() && value.type.kind === "f64" && value.kind !== "numLit" && value.kind !== "libCall" && lowerer.typeOf(argNode).flags & ts.TypeFlags.NumberLike)
          return { kind: "libCall", fn: "num.canon", args: [value], type: F64, loc };
        return value;
      }
      const arg = lowerer.lowerExpr(argNode);
      if (name === "String" && (arg.type.kind === "dyn" || arg.type.kind === "union" &&
          lowerer.unions.get(arg.type.unionId)?.arms.some((arm) => arm.kind === "symbol") && lowerer.dynConvertible(arg.type))) {
        return { kind: "libCall", fn: "dyn.stringConstructor", args: [lowerer.coerceToExpected(arg, DYN)], type: STRING, loc };
      }
      if (name === "String") return lowerer.ensureString(arg, argNode);
    }

    // __island_eval: the internal island testing hook (eval in the embedded
    // engine, String(result) back). Provenance-checked like setTimeout.
    // Only meaningful when the engine is linked: without --dynamic it is a
    // clean requires-dynamic diagnostic, never an ICE or a link error.
    if (
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "__island_eval" &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
    ) {
      if (!lowerer.dynamic) {
        lowerer.pushDiag(requiresDynamicDiag("'__island_eval'", loc));
        throw new PoisonError();
      }
      const code = lowerer.lowerExprExpecting(expr.arguments[0]!, STRING);
      return { kind: "libCall", fn: "island.eval", args: [code], type: STRING, loc };
    }

    // Computed calls preserve their evaluated receiver just like dotted
    // calls, including when the property is keyed by a native symbol.
    if (ts.isElementAccessExpression(expr.expression) && !lowerer.chainBlocked(expr, expr.expression)) {
      const access = expr.expression;
      lowerer.fenceStaticResponseMember(access, "call");
      lowerer.fenceStaticHeadersMember(access, "call");
      lowerer.fenceStaticReadableStreamMember(access, "call");
      const source = tryLowerExpression(lowerer, access.expression);
      // A page value (`ref.current[operation]()`, `current` typed undefined from an untyped useRef(void 0)) too: the
      // method reads its receiver.
      if (source && (source.type.kind === "dyn" || source.type.kind === "func" || source.type.kind === "jsval" ||
          source.type.kind === "union" && isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(source.type) ||
          (source.type.kind === "map" || source.type.kind === "set") && lowerer.dynConvertible(source.type) || isDynTypedRefType(source.type) &&
          lowerer.foldedStringKeyOf(access.argumentExpression) === null &&
          lowerer.mapTypeOf(lowerer.typeOf(access.argumentExpression))?.kind !== "symbol")) {
        const local = lowerer.declareHiddenLocal("%computedReceiver", DYN);
        const receiver = varRef(local.id, DYN, loc);
        const key = lowerer.lowerExprExpecting(access.argumentExpression, DYN);
        const callee: IrExpr = { kind: "dynKeyGet", value: receiver, key, type: DYN, loc };
        const args = expr.arguments.map((arg) => lowerer.lowerExprExpecting(ts.isSpreadElement(arg) ? arg.expression : arg, DYN));
        const spreads = expr.arguments.flatMap((arg, index) => ts.isSpreadElement(arg) ? [{ arg: index, what: arg.expression.getText() }] : []);
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: lowerer.coerceToExpected(source, DYN), loc }], result: {
          kind: "dynCall", callee, receiver, calleeName: access.getText(), args,
          ...(spreads.length > 0 ? { spreads } : {}), type: DYN, loc,
        }, type: DYN, loc };
      }
    }

    if (ts.isPropertyAccessExpression(expr.expression)) {
      const clock = lowerPagePerformanceNow(lowerer, expr, expr.expression);
      if (clock !== null) return clock;
    }

    // Island calls. A property-access callee whose receiver is an 'any'
    // value is an engine method call (this = receiver, JS-exact); any other
    // 'any'-typed callee is an engine function call. Arguments marshal in;
    // results stay island values.
    // A questionDotToken here is always chain-handled (the gate at the top
    // of lowerCall routed unhandled ones to the chain lowering), so
    // `x?.y(...)` re-dispatches into this same method-call form with the
    // receiver reading back as the chain's bound handle.
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      lowerer.isIslandExpr(expr.expression.expression)
    ) {
      // Typed fetch/Web Streams handles map to island values under
      // --dynamic, but their inventory still owns which methods exist.
      // Reject unsupported rows before the universal jsval method path.
      lowerer.fenceStaticResponseMember(expr.expression, "call");
      lowerer.fenceStaticHeadersMember(expr.expression, "call");
      lowerer.fenceStaticReadableStreamMember(expr.expression, "call");
      let receiver = lowerer.lowerExpr(expr.expression.expression);
      receiver = callableBaseInstanceAsDyn(lowerer, expr.expression.expression, receiver);
      // A checker-`any` receiver whose value lowered to a compiled string (a chain whose first step a string lowering
      // took: `x.replace(/([A-Z])/g, "_$1").toLowerCase()` with `x` an any-typed parameter): the string tables serve the
      // method, as for a checked-dynamic receiver below. An engine op is never handed a compiled string as its receiver.
      if (receiver.type.kind === "string" || (receiver.type.kind === "union" && lowerer.stripUndefinedArm(receiver.type).kind === "string")) {
        const compiled = receiver, access = expr.expression;
        const served = lowerer.withExpressionOverride(access.expression, compiled, () => lowerDynReceiverMethodCall(lowerer, expr, access));
        if (served) return served;
      }
      // Any other compiled value there (`text(x).split("").sort()`: an array) goes on as an untyped value.
      if (receiver.type.kind !== "jsval" && receiver.type.kind !== "dyn" && lowerer.dynConvertible(receiver.type)) {
        const compiled = lowerer.coerceToExpected(receiver, DYN), access = expr.expression;
        const served = lowerer.withExpressionOverride(access.expression, compiled, () => lowerDynReceiverMethodCall(lowerer, expr, access));
        if (served) return served;
        receiver = compiled;
      }
      // A checker-`any` receiver whose VALUE lives in the checked-dynamic tree (a
      // checked-dynamic local behind the any-typed spelling — the JS
      // WeakSet placeholder, rest-args arrays): the checked-dynamic
      // method machinery owns it — receiver-kind dispatch, stored-member
      // calls, honest fences — never an engine op over a dyn value.
      if (receiver.type.kind === "dyn") {
        const served = lowerDynReceiverMethodCall(lowerer, expr, expr.expression);
        if (served) return served;
        // A DOM-typed receiver whose VALUE is checked-dynamic (a React ref's `.current` read through compiled JS): the compiled
        // dynamic method call, which runs a DOM member on the page value it holds (`ref.current?.focus()`).
        if (!expr.arguments.some(ts.isSpreadElement)) {
          const local = lowerer.declareHiddenLocal("%domReceiver", DYN);
          const recvRef: IrExpr = { kind: "varRef", localId: local.id, type: DYN, loc };
          const call: IrExpr = { kind: "dynInvoke", recv: recvRef, method: expr.expression.name.text, calleeName: expr.expression.getText(),
            args: dynCallArgs(lowerer, expr), type: DYN, loc };
          const seq: IrExpr = { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: lowerer.coerceToExpected(receiver, DYN), loc }], result: call, type: DYN, loc };
          return islandPrimitiveExit(lowerer, expr, lowerer.jsvalIn(seq, expr));
        }
        lowerer.unsupported(
          "SC1100",
          expr,
          `'.${expr.expression.name.text}()' calls through 'unknown'-valued receivers in dynamically-executed positions`,
        );
      }
      // One trailing spread (`layouts.push(...more)`): the page method keeps
      // its receiver and the host spreads with real iteration.
      const lastArg = expr.arguments[expr.arguments.length - 1];
      if (lastArg && ts.isSpreadElement(lastArg) && !expr.arguments.slice(0, -1).some(ts.isSpreadElement)) {
        // Native host: the engine cannot spread (or call a method of) a compiled value, so the call is the compiled method call over a checked-dynamic
        // receiver, its spread drained by the compiled iteration protocol.
        if (hostHandlesEnabled() && nativeDyn()) {
          const recvLocal = lowerer.declareHiddenLocal("%spreadRecv", DYN);
          const recvRef: IrExpr = { kind: "varRef", localId: recvLocal.id, type: DYN, loc };
          const pre = expr.arguments.slice(0, -1).map((a) => lowerer.coerceToExpected(lowerer.lowerExpr(a), DYN));
          const spreadValue = lowerer.coerceToExpected(lowerer.lowerExpr(lastArg.expression), DYN);
          const callee: IrExpr = { kind: "dynKeyGet", value: recvRef, key: { kind: "strLit", value: expr.expression.name.text, type: STRING, loc }, type: DYN, loc };
          const call: IrExpr = { kind: "dynCall", callee, receiver: recvRef, calleeName: expr.expression.getText(),
            args: [...pre, checkedIterableSpread(lowerer, spreadValue, lastArg.expression.getText(), loc)], spreads: [{ arg: pre.length, what: lastArg.expression.getText() }], type: DYN, loc };
          const seq: IrExpr = { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: recvLocal.id, init: lowerer.coerceToExpected(receiver, DYN), loc }], result: call, type: DYN, loc };
          return islandPrimitiveExit(lowerer, expr, lowerer.jsvalIn(seq, expr));
        }
        const pre = expr.arguments.slice(0, -1).map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
        const spread = lowerer.jsvalIn(lowerer.lowerExpr(lastArg.expression), lastArg.expression);
        const result: IrExpr = {
          kind: "jsOp", op: "callMethodSpread", name: expr.expression.name.text, spreadName: lastArg.expression.getText(),
          args: [receiver, { kind: "jsOp", op: "arrLit", args: pre, type: JSVAL, loc }, spread], type: JSVAL, loc,
        };
        return islandPrimitiveExit(lowerer, expr, result);
      }
      const args = expr.arguments.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
      const result: IrExpr = {
        kind: "jsOp", op: "callMethod", name: expr.expression.name.text, calleeName: expr.expression.getText(),
        ...(lowerer.isDomTyped(expr.expression.expression) ? { domReceiver: true as const, ...(lowerer.domInterfaceName(expr.expression.expression) !== undefined ? { domInterface: lowerer.domInterfaceName(expr.expression.expression)! } : {}) } : {}),
        args: [receiver, ...args], type: JSVAL, loc,
      };
      return islandPrimitiveExit(lowerer, expr, result);
    }
    if (lowerer.isIslandExpr(expr.expression)) {
      // `o.m(...)` where o LOWERS checked-dynamic and the checker types
      // `o.m` 'any' (a member read behind an 'object'/'unknown'-typed
      // bag): METHOD-CALL semantics — receiver-kind dispatch (dynInvoke),
      // so `this` binds and a WRAPPED island receiver runs the ENGINE's
      // own method (the routed-ops lane). A stored-member dynCall would
      // call engine prototype methods receiverless — the this-less
      // `list.slice()` ToObject TypeError. Spread arguments keep the
      // stored-member path below (the runtime-arity lane owns them).
      if (
        ts.isPropertyAccessExpression(expr.expression) &&
        !expr.expression.questionDotToken &&
        !expr.questionDotToken &&
        !expr.arguments.some((a) => ts.isSpreadElement(a))
      ) {
        const recvProbe = tryLowerExpression(lowerer, expr.expression.expression);
        // A specialised JS function whose binding LOWERED as a string while
        // the checker still says 'any': the receiver's own type picks the method.
        if (recvProbe?.type.kind === "string" && browserTarget()) {
          const str = lowerStringMethodCallWithOptionalArgs(lowerer, expr, expr.expression, () => recvProbe);
          if (str) return str;
        }
        // Likewise an array (an untyped parameter instantiated with arrays): its own method, called directly
        // (`i.every(cb)`), not the member read as a value.
        if (recvProbe?.type.kind === "array" && browserTarget()) {
          const arr = lowerer.lowerArrayMethodCall(expr, expr.expression);
          if (arr) return arr;
        }
        if (recvProbe?.type.kind === "dyn") {
          const args = dynCallArgs(lowerer, expr);
          const domInterface = lowerer.domInterfaceName(expr.expression.expression);
          return {
            kind: "dynInvoke",
            recv: recvProbe,
            method: expr.expression.name.text,
            calleeName: expr.expression.getText(),
            ...(domInterface !== undefined ? { domInterface } : {}),
            args,
            type: DYN,
            loc,
          };
        }
      }
      // Function.prototype.call/apply/bind on a typed function value (react's `func.call(context, child, i)`): the checked invocation
      // boundary, which carries the call-time receiver.
      if (browserTarget() && ts.isPropertyAccessExpression(expr.expression) && !expr.expression.questionDotToken && !expr.questionDotToken &&
          (expr.expression.name.text === "call" || expr.expression.name.text === "apply" || expr.expression.name.text === "bind") &&
          !expr.arguments.some(ts.isSpreadElement)) {
        const fnRecv = tryLowerExpression(lowerer, expr.expression.expression);
        if (fnRecv && fnRecv.type.kind === "func" && lowerer.dynConvertible(fnRecv.type)) {
          const callLoc = locOf(expr);
          return { kind: "dynInvoke", recv: { kind: "dynFrom", value: fnRecv, type: DYN, loc: callLoc }, method: expr.expression.name.text,
            calleeName: expr.expression.getText(), args: dynCallArgs(lowerer, expr), type: DYN, loc: callLoc };
        }
      }
      // `o.m(...)` where `o` is a record whose `m` is a page value (an interface member inherited from a page type:
      // `addEventListener` on `interface HIDLike extends EventTarget`): a method call on the receiver, so the page
      // function runs with its object as `this` (one property read, as JS does).
      if (ts.isPropertyAccessExpression(expr.expression) && !expr.arguments.some(ts.isSpreadElement)) {
        const recvProbe = tryLowerExpression(lowerer, expr.expression.expression);
        const field = recvProbe?.type.kind === "record"
          ? lowerer.shapes.get(recvProbe.type.shapeId)?.fields.find((f) => f.name === (expr.expression as ts.PropertyAccessExpression).name.text)
          : undefined;
        if (recvProbe && field?.type.kind === "jsval" && lowerer.dynConvertible(recvProbe.type)) {
          // The receiver crosses as itself (a page-backed record as its page object), not as a field copy.
          const domInterface = lowerer.domInterfaceName(expr.expression.expression);
          return { kind: "dynInvoke", recv: { kind: "dynFrom", value: recvProbe, type: DYN, loc }, method: expr.expression.name.text,
            calleeName: expr.expression.getText(), ...(domInterface !== undefined ? { domInterface } : {}),
            args: dynCallArgs(lowerer, expr), type: DYN, loc };
        }
      }
      const callee = lowerer.lowerExpr(expr.expression);
      // A checker-`any` callee that LOWERED checked-dynamic (a dyn member
      // chain's stored function): the checked-dynamic tree's own call — dynCall reads and
      // calls the stored member with Node's is-not-a-function TypeError
      // on refusal.
      if (callee.type.kind === "dyn") {
        // Spread arguments (`container.append(...sections)`): the runtime-arity lane's call, with the member's receiver.
        if (expr.arguments.some(ts.isSpreadElement)) {
          const spread = lowerSpreadArgsCall(lowerer, expr, callee, loc);
          if (spread?.kind === "dynCall") return dynMemberCall(lowerer, spread.callee, (c, receiver) => ({ ...spread, callee: c, ...(receiver ? { receiver } : {}) }), loc);
        }
        const args = dynCallArgs(lowerer, expr);
        const calleeName = ts.isPropertyAccessExpression(expr.expression)
          ? expr.expression.getText()
          : ts.isIdentifier(expr.expression)
            ? expr.expression.text
            : "value";
        return dynMemberCall(lowerer, callee, (c, receiver) => ({ kind: "dynCall", callee: c, ...(receiver ? { receiver } : {}), calleeName, args, type: DYN, loc }), loc);
      }
      // `fn(...args)` — a TRAILING spread into an island call: the
      // engine's own apply (`fn.apply(undefined, argsArray)`); leading
      // plain arguments prepend through `[l1, l2].concat(argsArray)`
      // (concat flattens the array argument one level — exactly the
      // spread). Other spread shapes keep the syntax fence.
      if (
        expr.arguments.length > 0 &&
        ts.isSpreadElement(expr.arguments[expr.arguments.length - 1]!) &&
        expr.arguments.slice(0, -1).every((a) => !ts.isSpreadElement(a))
      ) {
        const spread = expr.arguments[expr.arguments.length - 1] as ts.SpreadElement;
        const spreadV = lowerer.jsvalIn(lowerer.lowerExpr(spread.expression), spread.expression);
        const leading = expr.arguments.slice(0, -1).map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
        const argsArr: IrExpr =
          leading.length === 0
            ? spreadV
            : {
                kind: "jsOp",
                op: "callMethod",
                name: "concat",
                args: [{ kind: "jsOp", op: "arrLit", args: leading, type: JSVAL, loc }, spreadV],
                type: JSVAL,
                loc,
              };
        const result: IrExpr = {
          kind: "jsOp",
          op: "callMethod",
          name: "apply",
          args: [callee, { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }, argsArr],
          type: JSVAL,
          loc,
        };
        return islandPrimitiveExit(lowerer, expr, result);
      }
      const args = expr.arguments.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
      const result: IrExpr = { kind: "jsOp", op: "callFn", ...calleeNamed(expr.expression), args: [callee, ...args], type: JSVAL, loc };
      return islandPrimitiveExit(lowerer, expr, result);
    }

    // Builtin-module functions (fs, path, os, ...): named imports whose
    // binding resolves to a supported builtin specifier lower to `libCall`.
    // A user local shadowing an import has a different symbol and never
    // lands here. The fallback declarations make unsupported call forms
    // type errors; under @types/node the real (much wider) signatures
    // typecheck — options objects, omitted encodings, Buffer data — so the
    // supported form is fenced here per site. Members with no lowering at
    // all (fs.watch, os.cpus, ...) fence with the module-qualified name.
    if (ts.isIdentifier(expr.expression)) {
      if (expr.expression.text === "Array" && lowerer.isStdlibGlobal(expr.expression, "Array")) {
        return lowerArrayConstructor(lowerer, expr, expr.arguments);
      }
      // A call through a compile-time util.promisify projection. execFile
      // keeps its custom result helper; ordinary builtins route through
      // their existing promise-module lowering.
      {
        const sym = lowerer.resolveValueSymbol(expr.expression);
        const projection = sym ? lowerer.staticCallables.get(sym) : undefined;
        if (projection?.kind === "promisified-exec-file") {
          return lowerer.lowerExecFileAsyncCall(expr, loc);
        }
        if (projection?.kind === "promisified-builtin") {
          return lowerProjectedBuiltinCall(
            lowerer,
            expr,
            { module: projection.module, member: projection.member },
            loc,
          );
        }
        if (projection?.kind === "builtin-function") {
          return lowerProjectedBuiltinCall(
            lowerer,
            expr,
            { module: projection.module, member: projection.member },
            loc,
          );
        }
        // A call through a `const requestFn = tls ? https.request :
        // http.request` binding (the client-function ternary): the http
        // client lowering with the RUNTIME-secure dial.
        const rf = sym ? httpClientFnBindingOf(lowerer, sym) : undefined;
        if (rf) return lowerHttpClientFnCall(lowerer, expr, rf, loc);
      }
      if (threadsImportOf(lowerer.program, expr.expression) === "publish") {
        // @scriptc/threads publish(value): the same value, its graph made
        // immortal and immutable (backend/llvm/publish.ts).
        if (expr.arguments.length !== 1 || ts.isSpreadElement(expr.arguments[0]!))
          lowerer.noLowering(`publish with ${expr.arguments.length} arguments`, expr);
        if (wasmGcLaneTarget())
          lowerer.noLowering("publish (@scriptc/threads) in a WasmGC program", expr, "published graphs are a native worker-thread feature");
        const value = lowerer.lowerExpr(expr.arguments[0]!);
        return { kind: "intrinsic", name: "threads.publish", args: [value], type: value.type, loc };
      }
      const bi = lowerer.builtinImportOf(expr.expression);
      if (bi) {
        if (bi.module === "child_process" && bi.member === "execFile") {
          return lowerer.lowerExecFileCall(expr, loc);
        }
        // The timers spoke: the node:timers module's exports ARE the
        // timer globals (Node re-exports them), so a named/destructured
        // import lands on the same shared lowering. Unknown members fall
        // through to the module-qualified fence below.
        if (bi.module === "timers") {
          const timersServed = lowerTimersMemberCall(lowerer, expr, bi.member, loc);
          if (timersServed) return timersServed;
        }
        // The server-surface spoke (lower-server.ts) owns the net module
        // wholesale — call shapes there are all special-cased (closures,
        // optional middles), so it never rides the param-table path.
        const served = lowerer.lowerNetModuleCall(expr, bi, loc);
        if (served) return served;
        // The dgram spoke (lower-dgram.ts) owns dgram and dns the same way.
        const dgramServed = lowerer.lowerDgramDnsModuleCall(expr, bi, loc);
        if (dgramServed) return dgramServed;
        // The assert spoke (lower-assert.ts) owns node:assert the same way
        // (`import { strictEqual } from "node:assert"` and the destructured
        // require twin land here).
        const assertServed = lowerer.lowerAssertModuleCall(expr, bi, loc);
        if (assertServed) return assertServed;
        // The node:test spoke (lower-test.ts) owns node:test the same way
        // (`import { test, describe } from "node:test"` and the
        // destructured require twin land here).
        const testServed = lowerer.lowerNodeTestModuleCall(expr, bi, loc);
        if (testServed) return testServed;
        // The util spoke (lower-inspect.ts) owns inspect/format —
        // `const { inspect } = require('util')` and the named-import
        // twin land here.
        const utilServed = lowerer.lowerUtilModuleCall(expr, bi, loc);
        if (utilServed) return utilServed;
        // The stream spoke owns finished/pipeline (the callback forms)
        // and getDefaultHighWaterMark the same way.
        const streamServed = lowerStreamModuleCall(lowerer, expr, bi, loc);
        if (streamServed) return streamServed;
        const fsTs = lowerer.lowerFsToUnixTimestampCall(expr, bi, loc);
        if (fsTs) return fsTs;
        // The fs validation-ladder spoke (checked-dynamic lane): misuse
        // of implemented-namespace members throws Node's typed errors
        // instead of meeting the table fence.
        const fsLadder = lowerer.lowerFsLadderCall(expr, bi, loc);
        if (fsLadder) return fsLadder;
        // The crypto introspection statics (getFips and the name lists)
        // bake at the call site — no runtime entry exists to table.
        const cryptoServed = lowerer.lowerCryptoModuleCall(expr, bi, loc);
        if (cryptoServed) return cryptoServed;
        const timersInterval = lowerer.lowerTimersPromisesSetInterval(expr, bi, loc);
        if (timersInterval) return timersInterval;
        const nodeModuleServed = lowerNodeModuleCall(lowerer, expr, bi, loc);
        if (nodeModuleServed) return nodeModuleServed;
        const builtinFn = builtinModuleFnOf(lowerer, bi.module, bi.member);
        if (!builtinFn) {
          // Typed by @types/node (the fallback declarations only declare
          // what lowers, so this form is a type error there), no lowering:
          // the module-qualified member names the gap, and the ALIASED
          // symbol (the @types/node declaration) picks the blame wording.
          // Buffer-bound members (zlib, crypto.randomBytes) carry their
          // specific hint.
          lowerer.noLowering(
            `${bi.module}.${bi.member}`,
            expr,
            builtinFenceHintOf(bi.module, bi.member),
            lowerer.resolveValueSymbol(expr.expression),
          );
        }
        return lowerer.lowerBuiltinModuleCall(expr, bi, builtinFn, loc);
      }
      // The assert module binding called DIRECTLY (`assert(x)` — a default
      // import or the CJS `const assert = require("assert")`): Node's
      // module object IS assert.ok; namespace-import bindings fence inside
      // (ES namespace objects are not callable in Node).
      {
        const direct = lowerer.lowerAssertDirectCall(expr, loc);
        if (direct) return direct;
      }
      // The node:test module binding called DIRECTLY (`test(...)` — a
      // default import or the CJS `const test = require('node:test')`):
      // Node's module object IS the test function.
      {
        const direct = lowerer.lowerTestDirectCall(expr, loc);
        if (direct) return direct;
      }
      // `Symbol(desc?)` — the global Symbol factory (provenance like
      // parseInt: a user function shadowing the name has a different,
      // non-stdlib symbol). A fresh runtime-unique identity per call;
      // the optional description must be a string (Node ToStrings other
      // values — no static lowering, fenced with the honest hint).
      // `new Symbol()` throws in Node and is a checker error — the
      // generic new fence keeps it.
      if (
        expr.expression.text === "Symbol" &&
        lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
      ) {
        if (expr.arguments.length > 1) {
          lowerer.noLowering(`Symbol with ${expr.arguments.length} arguments`, expr);
        }
        const argNode = expr.arguments[0];
        // A literal `undefined` argument IS the no-description form
        // (Symbol(undefined).description is undefined, like Symbol()).
        if (
          !argNode ||
          (ts.isIdentifier(argNode) && argNode.text === "undefined")
        ) {
          return { kind: "libCall", fn: "sym.newAnon", args: [], type: SYMBOL_T, loc };
        }
        const desc = lowerer.lowerExpr(argNode);
        if (desc.type.kind !== "string") {
          lowerer.noLowering(
            `Symbol with a '${lowerer.fmt(desc.type)}' description`,
            argNode,
            "only string descriptions lower (Node would ToString the value — convert it explicitly)",
          );
        }
        return { kind: "libCall", fn: "sym.new", args: [desc], type: SYMBOL_T, loc };
      }
      // STATIC parseInt/parseFloat/isNaN/isFinite (num.parseInt /
      // num.parseFloat / num.isNaN / number.isFinite — scr_string.c,
      // scr_lib.c; ECMA-exact, Node is the oracle). Provenance like the
      // island globals: a user function shadowing the name has a
      // different, non-stdlib symbol. parseInt's omitted radix completes
      // to 0 — the spec's "undefined" (base 10 with the 0x hex escape);
      // parseFloat lowers the STRING form only (Node would ToString other
      // values — no static story); isNaN/isFinite's arguments are
      // checker-pinned (or checked) to number, where the global's ToNumber
      // coercion is the identity and the tests are Number.isNaN /
      // Number.isFinite exactly (ms's `isFinite(val)` guard).
      if (
        (expr.expression.text === "parseInt" || expr.expression.text === "isNaN") &&
        lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
      ) {
        const name = expr.expression.text;
        const maxArgs = name === "parseInt" ? 2 : 1;
        if (expr.arguments.length < 1 || expr.arguments.length > maxArgs) {
          lowerer.noLowering(
            `${name} with ${expr.arguments.length} argument${expr.arguments.length === 1 ? "" : "s"}`,
            expr,
          );
        }
        const untyped = untypedArgument(lowerer, expr.arguments[0]!);
        if (name === "isNaN") {
          const x = untyped ? numberOfUntyped(untyped, loc)
            : convertsToNumberInJs(lowerer, expr.arguments[0]!) ? lowerNumberConstructorValue(lowerer, expr.arguments[0]!, loc)
            : lowerer.lowerExprExpecting(expr.arguments[0]!, F64);
          return { kind: "libCall", fn: "num.isNaN", args: [x], type: BOOL, loc };
        }
        const radix: IrExpr = expr.arguments[1]
          ? lowerer.lowerExprExpecting(expr.arguments[1], F64)
          : { kind: "numLit", value: 0, type: F64, loc };
        if (untyped) return { kind: "libCall", fn: "num.parseInt", args: [textOfUntyped(untyped, loc), radix], type: F64, loc };
        const optional = optionalCallValue(lowerer, expr.arguments[0]!);
        if (optional?.type.kind === "union") {
          const def = lowerer.unions.get(optional.type.unionId);
          const stringTag = def?.arms.findIndex((arm) => arm.kind === "string") ?? -1;
          if (
            def &&
            stringTag >= 0 &&
            def.arms.every((arm) => arm.kind === "string" || isUnitType(arm))
          ) {
            const unionT = optional.type;
            const key = `parseInt.optional:${unionT.unionId}`;
            let helper = lowerer.widthHelpers.get(key);
            if (!helper) {
              helper = keyedHelperName(lowerer, "%parseInt.optional", key);
              lowerer.widthHelpers.set(key, helper);
              const value: IrExpr = { kind: "varRef", localId: "value.0", type: unionT, loc };
              const radixRef: IrExpr = { kind: "varRef", localId: "radix.0", type: F64, loc };
              const body: IrStmt[] = def.arms.flatMap((arm, tag): IrStmt[] =>
                isUnitType(arm)
                  ? [{
                      kind: "if",
                      cond: { kind: "unionIsTag", unionId: unionT.unionId, tag, negated: false, value, type: BOOL, loc },
                      then: [{ kind: "return", value: { kind: "numLit", value: NaN, type: F64, loc }, loc }],
                      else_: null,
                      loc,
                    }]
                  : [],
              );
              body.push({
                kind: "return",
                value: {
                  kind: "libCall",
                  fn: "num.parseInt",
                  args: [{ kind: "unionNarrow", unionId: unionT.unionId, tag: stringTag, value, type: STRING, loc }, radixRef],
                  type: F64,
                  loc,
                },
                loc,
              });
              lowerer.liftedFns.push({
                name: helper,
                params: [
                  { localId: "value.0", name: "value", type: unionT },
                  { localId: "radix.0", name: "radix", type: F64 },
                ],
                returnType: F64,
                locals: [
                  { id: "value.0", name: "value", type: unionT, mutable: true },
                  { id: "radix.0", name: "radix", type: F64, mutable: true },
                ],
                body,
                loc,
              });
            }
            return { kind: "call", callee: helper, args: [optional, radix], type: F64, loc };
          }
        }
        const s = lowerer.lowerExprExpecting(expr.arguments[0]!, STRING);
        return { kind: "libCall", fn: "num.parseInt", args: [s, radix], type: F64, loc };
      }
      // STATIC parseFloat/isFinite over exactly-typed arguments —
      // parseInt's siblings (num.parseFloat is ECMA 19.2.4's decimal-
      // literal prefix parse in scr_string.c; a number-typed isFinite IS
      // Number.isFinite — the global's ToNumber coercion is the identity
      // there, ms's `isFinite(val)` guard). Other argument types fall
      // through to today's island path (--dynamic) or its SC2012 fence:
      // the ToNumber/ToString coercions on arbitrary values stay engine
      // territory. The probe never emits — lowering is IR construction.
      if (
        (expr.expression.text === "parseFloat" || expr.expression.text === "isFinite") &&
        expr.arguments.length === 1 &&
        lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
      ) {
        const name = expr.expression.text;
        if (name === "parseFloat") {
          const optional = optionalCallValue(lowerer, expr.arguments[0]!);
          if (optional) {
            const parsed = lowerOptionalStringNumber(lowerer, optional, loc, "num.parseFloat", "parseFloat");
            if (parsed) return parsed;
          }
        }
        const untyped = untypedArgument(lowerer, expr.arguments[0]!);
        if (untyped && name === "parseFloat") return { kind: "libCall", fn: "num.parseFloat", args: [textOfUntyped(untyped, loc)], type: F64, loc };
        if (untyped) return { kind: "libCall", fn: "number.isFinite", args: [numberOfUntyped(untyped, loc)], type: BOOL, loc };
        if (name === "isFinite" && convertsToNumberInJs(lowerer, expr.arguments[0]!)) {
          return { kind: "libCall", fn: "number.isFinite", args: [lowerNumberConstructorValue(lowerer, expr.arguments[0]!, loc)], type: BOOL, loc };
        }
        const probed = tryLowerExpression(lowerer, expr.arguments[0]!);
        if (name === "parseFloat" && probed?.type.kind === "string") {
          return { kind: "libCall", fn: "num.parseFloat", args: [probed], type: F64, loc };
        }
        if (name === "isFinite" && probed?.type.kind === "f64") {
          return { kind: "libCall", fn: "number.isFinite", args: [probed], type: BOOL, loc };
        }
      }
      // STATIC encodeURIComponent/encodeURI/decodeURIComponent
      // (str.encodeUriComponent / str.encodeUri / str.decodeUriComponent —
      // scr_string.c; ECMA-exact over the runtime's UTF-8 strings, Node
      // is the oracle). Provenance like parseInt: a user function
      // shadowing the name has a different, non-stdlib symbol. The
      // ENCODERS accept string | number | boolean — the spec ToStrings
      // first, which ensureString reproduces exactly for these types;
      // they are total (the spec's URIError is the unpaired surrogate,
      // which cannot exist in well-formed UTF-8). decode THROWS the
      // spec's URIError ("URI malformed") catchably and keeps the
      // string-only argument rule.
      if (
        (expr.expression.text === "encodeURIComponent" ||
          expr.expression.text === "encodeURI" ||
          expr.expression.text === "decodeURI" ||
          expr.expression.text === "decodeURIComponent") &&
        lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
      ) {
        const name = expr.expression.text;
        if (expr.arguments.length !== 1) {
          lowerer.noLowering(
            `${name} with ${expr.arguments.length} argument${expr.arguments.length === 1 ? "" : "s"}`,
            expr,
          );
        }
        const loc = locOf(expr);
        const argNode = expr.arguments[0]!;
        if (name === "decodeURIComponent" || name === "decodeURI") {
          const d = optionalCallValue(lowerer, argNode) ?? lowerer.lowerExpr(argNode);
          const s = lowerer.ensureString(d, argNode);
          return { kind: "libCall", fn: name === "decodeURI" ? "str.decodeUri" : "str.decodeUriComponent", args: [s], type: STRING, loc };
        }
        const value = optionalCallValue(lowerer, argNode) ?? lowerer.lowerExpr(argNode);
        const s = lowerer.ensureString(value, argNode);
        return {
          kind: "libCall",
          fn: name === "encodeURIComponent" ? "str.encodeUriComponent" : "str.encodeUri",
          args: [s],
          type: STRING,
          loc,
        };
      }
      // STATIC atob/btoa (str.atob / str.btoa — scr_string.c; WHATWG
      // forgiving-base64, Node is the oracle). The argument crosses as a
      // dyn value: WebIDL ToString runs in the runtime over the dyn kind
      // (Node's atob(null) decodes "null"), a malformed input throws the
      // catchable DOMException InvalidCharacterError, and the
      // zero-argument call throws Node's TypeError [ERR_MISSING_ARGS].
      // Provenance like parseInt: a shadowing user function has a
      // different, non-stdlib symbol.
      if (
        (expr.expression.text === "atob" || expr.expression.text === "btoa") &&
        lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(expr.expression) ?? undefined)
      ) {
        return lowerBase64GlobalCall(lowerer, expr, expr.expression.text, loc);
      }
      // Island-backed globals (parseFloat, isFinite): the engine's own
      // global function executes — callFn(globalGet(name)) — and the
      // result exits to the declared static type. A user function
      // shadowing the name has a different, non-stdlib symbol.
      const islFn = lowerer.islandGlobalFnOf(expr.expression);
      if (islFn && expr.arguments.length !== islFn.args.length) {
        const name = expr.expression.text;
        lowerer.noLowering(
          `${name} with ${expr.arguments.length} argument${expr.arguments.length === 1 ? "" : "s"}`,
          expr,
        );
      }
      if (islFn && expr.arguments.length === islFn.args.length) {
        lowerer.requireDynamicApi(`'${expr.expression.text}'`, expr);
        const callee: IrExpr = {
          kind: "jsOp", op: "globalGet", name: expr.expression.text, args: [], type: JSVAL, loc,
        };
        const args = expr.arguments.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
        const result: IrExpr = {
          kind: "jsOp", op: "callFn", args: [callee, ...args], type: JSVAL, loc,
        };
        return { kind: "jsExit", value: result, type: islFn.ret, loc };
      }
    }

    // A TYPE-GUARD call on a catch binding (`isErrnoException(err)` —
    // `(x: unknown) => x is T` with a single-return body): the caught
    // snapshot cannot cross a call boundary (KEEP NARROW), so the
    // predicate's return expression inlines HERE with the parameter bound
    // to the caught local — every caught lowering (instanceof, `in`,
    // typeof tests) applies inside it, tsc's call-site narrowing types
    // the guarded branch, and a body construct with no caught lowering
    // fences per site at its own location.
    if (ts.isIdentifier(expr.expression) && expr.arguments.length === 1) {
      const caughtArg = lowerer.caughtLocalOf(expr.arguments[0]!);
      if (caughtArg) {
        const inlined = lowerCaughtPredicateCall(lowerer, expr, caughtArg);
        if (inlined) return inlined;
      }
    }

    // A MIXIN call in value position (`const Thing1 = Tagged(Derived)`,
    // an argument, a log): the value is the per-call-site instantiation's
    // immortal class object — everything downstream (construction,
    // statics, extends, instanceof, identity) rides the classval
    // machinery unchanged (lower-mixins.ts). Non-mixin callees fall
    // through untouched; a recognized mixin with an unsupported argument
    // or position fences by name inside.
    if (ts.isIdentifier(expr.expression)) {
      const mixinInfo = lowerer.mixinCallClassInfoOf(expr);
      if (mixinInfo) return lowerer.classValueRef(mixinInfo, expr);
    }

    // Direct call of a top-level declared function: the fast path (no
    // closure object, plain C call). Generic functions route through
    // monomorphization (the call targets a per-instantiation instance).
    if (ts.isIdentifier(expr.expression) && !lowerer.isSelfReference(expr.expression)) {
      const nestedGeneric = lowerNestedGenericCall(lowerer, expr as ts.CallExpression & { expression: ts.Identifier });
      if (nestedGeneric) return nestedGeneric;
      // A JS spread argument the compile-time completion cannot take (a
      // fixed position, a dynamic rest slot) sends the call down the
      // VALUE path — the runtime-arity lane (lowerSpreadArgsCall) boxes
      // the declaration's value and applies through a runtime-built
      // argument list. Typed .ts spreads keep completeArgs' rest packing.
      const jsSpreadArgs =
        expr.arguments.some((a) => ts.isSpreadElement(a)) && isJsSourceFile(expr.getSourceFile());
      if (lowerer.isTopLevelFnSymbol(expr.expression) && !lowerer.peekLocal(expr.expression)) {
        // `import g = N.f; g()` — the alias's own source-order guards
        // (a no-op for every non-import= binding).
        fenceEarlyAliasUse(lowerer, expr.expression, expr);
        const generic = lowerer.genericFnOf(expr.expression);
        // An implicit-any JS function spread-forwarded into: per-site
        // monomorphization has no slot for a runtime-length argument
        // list — the value path's boxed thunk delivers JS arity instead.
        if (generic && !(jsSpreadArgs && generic.implicitParams)) return lowerer.lowerGenericCall(expr, generic);
        const sig = generic ? null : lowerer.fnSigOf(expr.expression);
        if (sig && !(jsSpreadArgs && spreadNeedsRuntimeArity(lowerer, sig.params, expr.arguments))) {
          lowerer.noteEdge(sig.name);
          const args = lowerer.completeArgs(expr.arguments, sig.params, loc, expr);
          return reconcileOverloadReturn(lowerer, expr, { kind: "call", callee: sig.name, args, type: sig.returnType, loc });
        }
        // An ambient `declare function` nothing defines: Node evaluates
        // the callee first and throws ReferenceError before any argument
        // runs — undefRead reproduces it exactly (the ambient-namespace
        // callee stance; arguments never lower, Node never evaluates
        // them). The result type is what the use site sees; a VOID,
        // unmappable, or unregistered-class result takes the F64 dummy
        // (the read always throws first, so the dummy is never observed).
        // (On the browser target it is the page's function, when the page has it: the ordinary call of a page value.)
        if (!browserTarget() && ambientUndefinedFnSymbolOf(lowerer, expr.expression)) {
          const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
          const t =
            mapped && mapped.kind !== "void" && !lowerer.typeNamesUnregisteredClass(mapped) ? mapped : F64;
          return nsUndefRead(lowerer, expr.expression.text, expr, t);
        }
      }
      // Calls through a generic function value BINDING (`const f = <T>(x:
      // T) => x; f(1)`): the binding provably holds its initializer
      // forever (never-reassigned — bindingGenericFnInfoOf's fences), so
      // the call monomorphizes against it exactly like a generic function
      // declaration and the binding is never read. Symbol identity does
      // the discrimination — a shadowing local has its own symbol, and
      // registered bindings never declare locals or globals. Implicit-any
      // JS bindings spread-forwarded into skip to the value path (the
      // runtime-arity lane), like the declaration form above.
      {
        const generic = lowerer.genericFnOf(expr.expression);
        if (generic && !(jsSpreadArgs && generic.implicitParams)) return lowerer.lowerGenericCall(expr, generic);
      }
    }
    // Expando member calls (`example.isFoo('test')` after `example.isFoo
    // = fn`): read the member's global and call through the value —
    // lower-expando.ts owns the member storage.
    if (
      (ts.isPropertyAccessExpression(expr.expression) || ts.isElementAccessExpression(expr.expression)) &&
      !expr.expression.questionDotToken
    ) {
      const callee = expandoMemberRead(lowerer, expr.expression);
      if (callee) {
        if (callee.type.kind !== "func") lowerer.badType(expr.expression, lowerer.typeOf(expr.expression));
        const args = completeFuncValueArgs(lowerer, expr, callee.type, loc);
        return { kind: "callValue", callee, args, type: callee.type.ret, loc };
      }
    }
    // Namespace-qualified calls (`N.f(1)`, `A.B.g()`, calls through
    // import= alias chains): the member resolves like a bare identifier —
    // the direct path when a signature exists (generic instantiation
    // included), the ordinary call-through-value otherwise. Guarded by the
    // namespace source-order fences (lower-namespaces.ts).
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      (!expr.expression.questionDotToken || lowerer.chainHandled.has(expr.expression)) &&
      ts.isIdentifier(expr.expression.name)
    ) {
      const nsMember = nsMemberIdentOf(lowerer, expr.expression);
      if (nsMember) {
        // A builtin RE-EXPORT FACADE member (`import * as assert from
        // "./facade.js"` over `export { ok } from "node:assert"` —
        // a universal re-export facade): builtinMemberOf's alias chase
        // resolves the builtin module/member, and the spokes own the call
        // exactly as a direct builtin import. Ordinary user-module
        // members answer null there and resolve below.
        const facadeServed = lowerer.lowerNamespaceBuiltinCall(expr, expr.expression);
        if (facadeServed) return facadeServed;
        const memberSym = lowerer.checker.getSymbolAtLocation(nsMember);
        if (memberSym) fenceEarlyNsMemberRef(lowerer, expr.expression, memberSym);
        // The receiver is evaluated first, as JS evaluates a callee's object before the arguments: a namespace
        // expression with effects (`(await load()).f(x)`, a cached `import()`) runs before the member is called
        // directly; a namespace name or a chain of names has none.
        const receiverEffect = nsReceiverEffect(lowerer, expr.expression);
        const afterReceiver = (call: IrExpr): IrExpr => afterNsReceiver(receiverEffect, call, loc);
        const generic = lowerer.genericFnOf(nsMember);
        if (generic) return afterReceiver(lowerer.lowerGenericCall(expr, generic));
        const sig = lowerer.fnSigOf(nsMember);
        if (sig) {
          lowerer.noteEdge(sig.name);
          const args = lowerer.completeArgs(expr.arguments, sig.params, loc, expr);
          return afterReceiver(reconcileOverloadReturn(lowerer, expr, { kind: "call", callee: sig.name, args, type: sig.returnType, loc }));
        }
        return afterReceiver(lowerCallThroughNamespaceValue(lowerer, expr, lowerer.lowerExpr(nsMember), loc));
      }
      // An AMBIENT namespace callee (`M.f()` where only `declare
      // namespace M` exists): Node evaluates the callee first and throws
      // ReferenceError before any argument runs — undefRead reproduces it
      // exactly (arguments never lower; Node never evaluates them).
      const ambientRoot = ambientNsRootOf(lowerer, expr.expression.expression);
      if (ambientRoot !== null) {
        // The result type is what the use site sees; a VOID, unmappable,
        // or unregistered-class result takes the F64 dummy (the read
        // always throws first, so the dummy is never observed — tsc keeps
        // void results out of value positions).
        const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
        const t =
          mapped && mapped.kind !== "void" && !lowerer.typeNamesUnregisteredClass(mapped) ? mapped : F64;
        return nsUndefRead(lowerer, ambientRoot.text, expr, t);
      }
    }
    // CommonJS namespace member calls (`lib.double(5)` where lib is
    // `const lib = require("./lib.js")`): the export table is alias
    // plumbing, so the member call IS a call of the exporter's declaration
    // — the direct path when a signature exists (generic instantiation
    // included), the ordinary call-through-value otherwise (func-typed
    // export globals).
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      !expr.expression.questionDotToken &&
      lowerer.cjsLocalModuleBindingOf(expr.expression.expression)
    ) {
      // A binding whose dep is a class-expression WHOLE export
      // (`module.exports = class {…}`): `C.describe()` is a STATIC call
      // on that class — the static machinery answers before the member
      // delegation below resolves `describe` as a bare name (which no
      // binding form supports).
      const viaStatic = lowerStaticMethodCall(lowerer, expr, expr.expression);
      if (viaStatic) return viaStatic;
      const nameId = expr.expression.name;
      if (!ts.isIdentifier(nameId)) {
        lowerer.unsupported("SC1090", nameId, "private-named module members");
      }
      const generic = lowerer.genericFnOf(nameId);
      if (generic) return lowerer.lowerGenericCall(expr, generic);
      const sig = lowerer.fnSigOf(nameId);
      if (sig) {
        lowerer.noteEdge(sig.name);
        const args = lowerer.completeArgs(expr.arguments, sig.params, loc, expr);
        return reconcileOverloadReturn(lowerer, expr, { kind: "call", callee: sig.name, args, type: sig.returnType, loc });
      }
      let callee = lowerer.lowerExpr(nameId);
      if (callee.type.kind === "record") callee = lowerer.hybridCallUnwrap(callee);
      const checked = lowerCheckedCallableValue(lowerer, expr, callee, loc);
      if (checked) return checked;
      if (callee.type.kind !== "func") lowerer.badType(expr.expression, lowerer.typeOf(expr.expression));
      const args = completeFuncValueArgs(lowerer, expr, callee.type, loc);
      return { kind: "callValue", callee, args, type: callee.type.ret, loc };
    }
    if (ts.isPropertyAccessExpression(expr.expression)) {
      // Browser target, page semantics: the page has no `process` global, so a process method call evaluates the
      // name and throws its ReferenceError (react's reportGlobalError guards it with `typeof process`).
      if (expr.expression.name.text !== "env" && lowerer.isStdlibGlobal(expr.expression.expression, "process") && moduleLacksProcess(lowerer, expr.getSourceFile())) {
        return { kind: "libCall", fn: "global.undefRead", args: [{ kind: "strLit", value: "process", type: STRING, loc: locOf(expr) }], type: DYN, loc: locOf(expr) };
      }
      const intrinsic =
        fenceNodeModuleMutationCall(lowerer, expr, expr.expression) ??
        // Builtin namespace imports first (`fs.readFileSync(...)` where fs
        // is `import * as fs from "node:fs"`): the same tables and fences
        // as named builtin imports — before anything below tries to lower
        // the namespace object itself as a receiver.
        lowerer.lowerNamespaceBuiltinCall(expr, expr.expression) ??
        // The node:perf_hooks spoke: performance.now() and its
        // .bind(performance) function value over the runtime's
        // process-start-anchored monotonic clock.
        lowerPerfHooksCall(lowerer, expr, expr.expression) ??
        // The composed crypto pattern (randomBytes(n).toString(enc))
        // — its receiver is a Buffer-typed CALL no other lowering claims.
        lowerer.lowerCryptoComposedCall(expr, expr.expression) ??
        lowerer.lowerProcessMethodCall(expr, expr.expression) ??
        lowerer.lowerJsonMethodCall(expr, expr.expression) ??
        // Reflect.apply of a builtin rest-parameter fn (fixtures.js's
        // fixturesPath idiom) — before the stdlib member fence claims it.
        lowerReflectCall(lowerer, expr, expr.expression) ??
        lowerBigIntStaticCall(lowerer, expr, expr.expression) ??
        lowerer.lowerNumberStaticCall(expr, expr.expression) ??
        lowerer.lowerDateCall(expr, expr.expression) ??
        lowerer.lowerTextCodecCall(expr, expr.expression) ??
        lowerer.lowerStringStaticCall(expr, expr.expression) ??
        lowerer.lowerStringLastIndexOfCall(expr, expr.expression) ??
        lowerer.lowerPromiseMethodCall(expr, expr.expression) ??
        // Homogeneous promise-tuple literals claim BEFORE the static path
        // (whose array bound would fence them); Promise.reject follows it
        // (the static path leaves resolve/reject for the member fence).
        lowerPromiseAllTupleCall(lowerer, expr, expr.expression) ??
        lowerer.lowerPromiseStaticCall(expr, expr.expression) ??
        lowerPromiseRejectCall(lowerer, expr, expr.expression) ??
        // Before the island path: regex-argument replace/replaceAll/split
        // lower STATICALLY; only the string-pattern overloads are island.
        lowerRegexMethodCallWithOptionalArg(lowerer, expr, expr.expression) ??
        lowerUrlStaticCall(lowerer, expr, expr.expression) ??
        lowerer.lowerUrlMethodCall(expr, expr.expression) ??
        lowerer.lowerSearchParamsMethodCall(expr, expr.expression) ??
        lowerer.lowerStatsMethodCall(expr, expr.expression) ??
        lowerCryptoHashMethodCall(lowerer, expr, expr.expression) ??
        lowerFileHandleMethodCall(lowerer, expr, expr.expression) ??
        lowerer.lowerChildMethodCall(expr, expr.expression) ??
        // Piped child-output stream receivers — on/once("data" | "end").
        lowerChildStreamMethodCall(lowerer, expr, expr.expression) ??
        lowerChildWriterMethodCall(lowerer, expr, expr.expression) ??
        // First-class process-stream receivers — write(data).
        lowerProcStreamMethodCall(lowerer, expr, expr.expression) ??
        // FSWatcher receivers — close() (fs.watch's handle).
        lowerWatcherMethodCall(lowerer, expr, expr.expression) ??
        // Atomics.wait — the synchronous-sleep idiom (no threads exist,
        // so the compare-then-sleep lowering IS the spec's behavior).
        lowerer.lowerAtomicsCall(expr, expr.expression) ??
        // StringDecoder receivers — BEFORE the record method paths (the
        // decoder maps to its one-field pending record).
        lowerer.lowerStringDecoderMethodCall(expr, expr.expression) ??
        // Dirent receivers — same story: the type probes read the record's
        // hidden %dtype field.
        lowerDirentMethodCall(lowerer, expr, expr.expression) ??
        // readline Interface receivers — BEFORE the Timeout path (both
        // map to f64 handles; the checker symbol discriminates).
        lowerer.lowerReadlineMethodCall(expr, expr.expression) ??
        // diagnostics_channel Channel receivers — the same f64-handle
        // story (publish/subscribe/unsubscribe).
        lowerer.lowerDcChannelMethodCall(expr, expr.expression) ??
        // AsyncLocalStorage receivers — run/getStore/exit/enterWith over
        // the f64 store handle.
        lowerer.lowerAlsMethodCall(expr, expr.expression) ??
        // TracingChannel receivers — subscribe/unsubscribe/traceSync/
        // traceCallback over the f64 tracing handle.
        lowerer.lowerDcTracingChannelMethodCall(expr, expr.expression) ??
        lowerer.lowerServerMethodCall(expr, expr.expression) ??
        lowerer.lowerDgramMethodCall(expr, expr.expression) ??
        // node:test — skip/todo/only twins on named import bindings, the
        // TestContext surface (t.test/t.skip/t.diagnostic), t.assert.*.
        lowerer.lowerTestMethodCall(expr, expr.expression) ??
        lowerer.lowerTimeoutMethodCall(expr, expr.expression) ??
        lowerClassPrototypeMethodCall(lowerer, expr, expr.expression) ??
        lowerArrayPrototypeBorrowCall(lowerer, expr, expr.expression) ??
        lowerObjectOwnPrototypeCall(lowerer, expr, expr.expression) ??
        lowerObjectPrototypeCall(lowerer, expr, expr.expression) ??
        lowerStringPrototypeCall(lowerer, expr, expr.expression) ??
        lowerStringMethodCallWithOptionalArgs(lowerer, expr, expr.expression) ??
        // Typed-array/Buffer receivers and the Buffer statics — before the
        // island path (bytes never cross the boundary).
        lowerer.lowerBytesMethodCall(expr, expr.expression) ??
        lowerBytesStaticCall(lowerer, expr, expr.expression) ??
        lowerBufferStaticCallWithNarrowedArg(lowerer, expr, expr.expression) ??
        // Readable.from — the stream classes' one static (before the
        // stdlib chokepoint claims the member).
        lowerStreamStaticCall(lowerer, expr, expr.expression) ??
        // Primitive toString calls, including numeric radices, use the
        // native formatters before the island method path.
        lowerNumberToStringCall(lowerer, expr, expr.expression) ??
        // Union receivers whose every arm has a text — the ngrok
        // `(chunk: Buffer | string) => chunk.toString()` idiom.
        lowerUnionToStringCall(lowerer, expr, expr.expression) ??
        // Object.prototype.toString's default answer on records and
        // override-free program classes — "[object Object]", folded.
        lowerDefaultToStringCall(lowerer, expr, expr.expression) ??
        // The remaining primitive prototype statics — toExponential(),
        // both toFixed() forms, hasOwnProperty over literal keys. Before
        // the island path. Optional-chain spellings first enter the chain
        // machinery above, then re-enter here with a narrowed chainRecv.
        lowerPrimitiveProtoCall(lowerer, expr, expr.expression.expression,
          expr.expression.name.text, lowerer.checker.getSymbolAtLocation(expr.expression.name)) ??
        // hasOwnProperty on a program class CONSTRUCTOR — own statics are
        // compile-time-known, so a literal key folds to a constant.
        lowerClassHasOwnPropertyCall(lowerer, expr, expr.expression) ??
        lowerObjectOwnMethodCall(lowerer, expr, expr.expression) ??
        // Response constructor-object operations are unsupported in both
        // tiers. Keep their SC2020 inventory contract ahead of the island
        // and generic-call fallbacks (Response.json otherwise reports the
        // generic SC1090 fence).
        lowerer.fenceUnsupportedFetchConstructorMember(expr.expression) ??
        // Static fetch responses are checked-dynamic handles, but the
        // adopted undici declaration exposes a wider API than that handle.
        // Fence unimplemented members before either the island or generic
        // dyn receiver path can compile them into a runtime missing-method
        // failure. Dynamic-only rows pass through these checks unchanged.
        lowerer.fenceStaticResponseMember(expr.expression, "call") ??
        lowerer.fenceStaticHeadersMember(expr.expression, "call") ??
        lowerer.fenceStaticReadableStreamMember(expr.expression, "call") ??
        lowerer.lowerIslandMethodCall(expr, expr.expression) ??
        // Dyn receivers (JSON.parse-derived `unknown`/`any` values) —
        // validated-extract, then the static machinery. After the island
        // path (jsval receivers belong there), before the fences.
        lowerDynReceiverMethodCall(lowerer, expr, expr.expression) ??
        // Narrowing filters (inferred predicates, filter(Boolean)) claim
        // their calls before the generic array HOF path types the result
        // by the receiver's own element.
        lowerer.lowerFilterNarrowCall(expr, expr.expression) ??
        lowerArrayIsArrayCall(lowerer, expr, expr.expression) ??
        lowerBigIntMethodCall(lowerer, expr, expr.expression) ??
        lowerSymbolStaticCall(lowerer, expr, expr.expression) ??
        lowerSymbolMethodCall(lowerer, expr, expr.expression) ??
        lowerRegExpStaticCall(lowerer, expr, expr.expression) ??
        // The composed en-US Intl.NumberFormat form — before the member
        // fences (the receiver's Intl.NumberFormat type has no mapping).
        lowerIntlNumberFormatCall(lowerer, expr, expr.expression) ??
        lowerGroupByStaticCall(lowerer, expr, expr.expression) ??
        // Iterator-helper chains rooted at arr.values() — before the
        // array method paths (the terminal names collide with array
        // methods, but only iterator-typed receivers reach this).
        lowerIteratorHelperCall(lowerer, expr, expr.expression) ??
        lowerIteratorStaticFence(lowerer, expr, expr.expression) ??
        lowerObjectStaticCall(lowerer, expr, expr.expression) ??
        lowerProxyRevocableCall(lowerer, expr, expr.expression) ??
        lowerObjectFromEntriesCall(lowerer, expr, expr.expression) ??
        lowerArrayFromCall(lowerer, expr, expr.expression) ??
        lowerArrayOfCall(lowerer, expr, expr.expression) ??
        lowerer.lowerArrayMethodCall(expr, expr.expression) ??
        lowerArrayIteratorValueCall(lowerer, expr, expr.expression) ??
        // Tuple reads preserve the receiver through argument evaluation;
        // callbacks read each position when visited.
        lowerTupleReadMethodCall(lowerer, expr, expr.expression) ??
        lowerGenMethodCall(lowerer, expr, expr.expression) ??
        lowerer.lowerMapMethodCall(expr, expr.expression) ??
        lowerer.lowerSetMethodCall(expr, expr.expression) ??
        // Static method calls — on the class name directly (`C.make()`)
        // or through a class VALUE (devirtualized; shadowing fences).
        lowerStaticMethodCall(lowerer, expr, expr.expression) ??
        lowerer.lowerObjectMethodCall(expr, expr.expression) ??
        lowerer.lowerRecordFieldCall(expr, expr.expression) ??
        // Object-literal GENERIC methods (excluded from record shapes) —
        // monomorphized against the defining literal's declaration.
        lowerObjLitGenericMethodCall(lowerer, expr, expr.expression);
      if (intrinsic) return intrinsic;
      if (isJsSourceFile(expr.getSourceFile())) {
        const staticField = lowerStaticFieldRead(lowerer, expr.expression);
        if (staticField?.type.kind === "dyn" && !expr.arguments.some(ts.isSpreadElement)) {
          return { kind: "dynCall", callee: staticField, receiver: lowerer.lowerExprExpecting(expr.expression.expression, DYN), calleeName: expr.expression.getText(),
            args: dynCallArgs(lowerer, expr), type: DYN, loc: locOf(expr) };
        }
      }
      const accessorTarget = lowerer.fieldTarget(expr.expression);
      if (accessorTarget?.container === "accessor") {
        const callee = lowerer.fieldGetExpr(accessorTarget, locOf(expr.expression), expr.expression);
        if (callee.type.kind === "func") {
          const args = completeFuncValueArgs(lowerer, expr, callee.type, locOf(expr));
          return { kind: "callValue", callee, args, type: callee.type.ret, loc: locOf(expr) };
        }
        if (callee.type.kind === "dyn" && !expr.arguments.some((arg) => ts.isSpreadElement(arg))) {
          const args = dynCallArgs(lowerer, expr);
          return { kind: "dynCall", callee, calleeName: expr.expression.getText(), args, type: DYN, loc: locOf(expr) };
        }
      }
      // A method call rooted at an initializer-less ambient `declare
      // const/var` whose declared type has no mapping: Node throws the
      // catchable ReferenceError at the ROOT read before the member, the
      // arguments, or the call — the whole call lowers to that throw,
      // typed by the use site (or its context; never observed).
      {
        const ambientRoot = ambientUndefVarRootOf(lowerer, expr.expression);
        if (ambientRoot !== null) {
          const t = ambientUndefReadType(lowerer, expr) ?? contextualUndefReadType(lowerer, expr);
          if (t) return nsUndefRead(lowerer, ambientRoot.text, expr, t);
        }
      }
      // The lib fence's METHOD-CALL chokepoint: a stdlib-declared member
      // that every lowering above declined — an unlowered member
      // (m.keys(), p.then(f), Object.keys(o)) or an unlowered call FORM of
      // a lowered one (Math.min with three arguments, s.padStart(8),
      // x.toFixed()).
      // Browser JavaScript: a static member of a page-identity global that no
      // lowering claims (Proxy.revocable, Reflect.getOwnPropertyDescriptor,
      // Object.getOwnPropertyDescriptors) is the page's own method: call it
      // on the page's global, compiled arguments crossing as page values.
      if (ts.isPropertyAccessExpression(expr.expression) && !expr.arguments.some(ts.isSpreadElement)) {
        const owner = expr.expression.expression, loc = locOf(expr);
        const canonical = stdlibGlobalNameOf(lowerer, owner);
        // TypeScript: the object-model operations on a page value (a DOM node) are the page's own.
        const first = expr.arguments[0];
        const pageOperand = (canonical === "Object" || canonical === "Reflect") && first !== undefined && lowerer.isPageTyped(first);
        const page = pageIdentityGlobal(lowerer, owner, canonical, locOf(owner), pageOperand);
        if (page) return { kind: "dynInvoke", recv: lowerer.coerceToExpected(page, DYN), method: expr.expression.name.text, calleeName: expr.expression.getText(),
          args: dynCallArgs(lowerer, expr), type: DYN, loc };
      }
      // Untyped code calling a typed-array method no lowering above took (`new Float64Array(n).fill(v)` when page buffers
      // stay page views, `.reverse()`): the method on the array as untyped code holds it, as it does through a binding.
      // (A bundler prints the receiver parenthesized, `(/* @__PURE__ */ new Float64Array(n)).fill(v)`.)
      let newRecv: ts.Expression = expr.expression.expression;
      while (ts.isParenthesizedExpression(newRecv)) newRecv = newRecv.expression;
      if (browserTarget() && isJsSourceFile(expr.getSourceFile()) && !expr.arguments.some(ts.isSpreadElement) &&
          (TYPED_ARRAY_TYPE.test(lowerer.typeOf(expr.expression.expression).getSymbol()?.name ?? "") ||
            ts.isNewExpression(newRecv) && ts.isIdentifier(newRecv.expression) && TYPED_ARRAY_TYPE.test(newRecv.expression.text))) {
        const recv = tryLowerExpression(lowerer, expr.expression.expression);
        if (recv && recv.type.kind === "bytes" && lowerer.dynConvertible(recv.type)) {
          return { kind: "dynInvoke", recv: lowerer.coerceToExpected(recv, DYN), method: expr.expression.name.text, calleeName: expr.expression.getText(),
            args: dynCallArgs(lowerer, expr), type: DYN, loc: locOf(expr) };
        }
      }
      // x.toFixed()).
      lowerer.stdlibMemberFence(expr.expression);
      // The npm METHOD-CALL chokepoint: a call on a package-typed receiver
      // in a static build — attributed to the package.
      lowerer.npmMemberFence(expr.expression);
      // The chalk shape: a FUNCTION carrying properties
      // (`Object.assign(identity, { bold })`, typed `F & { bold: F }`) —
      // a callable-record hybrid this representation doesn't model yet.
      // Name the shape and the working split instead of the generic
      // method fence.
      {
        const recvT = lowerer.typeOf(expr.expression.expression);
        if (recvT.isIntersectionType() && lowerer.checker.getCallSignatures(recvT).length > 0) {
          lowerer.unsupported(
            "SC1090",
            expr,
            `calls through function-with-properties values ('${expr.expression.expression.getText()}' is callable AND carries members — the chalk shape; no hybrid representation exists yet: export the base and the property as separate functions)`,
          );
        }
      }
      // Untyped code calling a method on an array no lowering above took (a literal of records whose fields are untyped,
      // `[{ side, at: { x, y }, ok }, …].find(cb)`, or such an array through a binding): JavaScript's own method on the
      // array as untyped code holds it. (Before the generic-method refusal below: every array method is generic.)
      if (browserTarget() && isJsSourceFile(expr.getSourceFile()) && !expr.arguments.some(ts.isSpreadElement) &&
          lowerer.checker.isArrayType(lowerer.typeOf(expr.expression.expression))) {
        const recv = tryLowerExpression(lowerer, expr.expression.expression);
        if (recv && recv.type.kind === "array" && lowerer.dynConvertible(recv.type)) {
          return { kind: "dynInvoke", recv: lowerer.coerceToExpected(recv, DYN), method: expr.expression.name.text, calleeName: expr.expression.getText(),
            args: dynCallArgs(lowerer, expr), type: DYN, loc };
        }
      }
      // A GENERIC method no lowering above claimed — an ambient `declare
      // class`, an interface-typed receiver, a class whose collection
      // fenced: monomorphization needs a declaration WITH A BODY resolved
      // statically, and this receiver offers none. Name the shape instead
      // of the generic method fence.
      {
        const propSym = lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression.expression), expr.expression.name.text);
        if (propSym && isGenericCallableMemberType(lowerer.checker.getTypeOfSymbol(propSym), lowerer.checker)) {
          lowerer.unsupported(
            "SC1090",
            expr,
            `calls of the generic method '${expr.expression.name.text}' through this receiver (no compiled declaration with a body resolves statically here — ambient 'declare class' and interface-only methods are signature-only, and only class, static, and object-literal generic methods with bodies monomorphize)`,
          );
        }
      }
      // Browser target: an engine-valued receiver takes an engine method call;
      // a member that lowers to an engine value or a function value (a CJS
      // export, an expando) is called as a value.
      // A method of an untyped receiver called with spread arguments (a UI renderer: `list.splice(0, list.length,
      // ...next)` over the rendering-context array Babylon Lite answers untyped): the receiver's own method, called with
      // the spread's elements through the compiled iteration protocol.
      if (browserTarget() && nativeDyn() && expr.arguments.some(ts.isSpreadElement) &&
          tryLowerExpression(lowerer, expr.expression.expression)?.type.kind === "dyn") {
        const callee = lowerer.lowerExpr(expr.expression);
        if (callee.type.kind === "dyn") {
          const args: IrExpr[] = [];
          const spreads: { arg: number; what: string }[] = [];
          for (const a of expr.arguments) {
            if (ts.isSpreadElement(a)) {
              const value = lowerer.lowerExpr(a.expression);
              if (value.type.kind !== "dyn" && !dynHoldable(value.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
                lowerer.unsupported("SC1090", a, "spread arguments of this type to an untyped receiver's method");
              }
              spreads.push({ arg: args.length, what: a.expression.getText() });
              args.push(checkedIterableSpread(lowerer, value, a.expression.getText(), loc));
            } else {
              args.push(lowerer.coerceInto(a, lowerer.lowerExpr(a), DYN));
            }
          }
          const calleeName = expr.expression.getText();
          return dynMemberCall(lowerer, callee, (c, receiver) => ({ kind: "dynCall", callee: c, ...(receiver ? { receiver } : {}), calleeName, args, spreads, type: DYN, loc }), loc);
        }
      }
      if (browserTarget() && !expr.arguments.some(ts.isSpreadElement)) {
        let recv = tryLowerExpression(lowerer, expr.expression.expression);
        // A receiver the checker types `any` that still holds a typed record/union value (`const d: any = shared.H`): it is a dynamic
        // value (records enter dyn by reference), so the call is a dynamic method call on it.
        // (An array too: `animation.frames.entries()` after an `Array.isArray` guard narrowed the typed array to `any[]`.)
        if (recv && nativeDyn() && (recv.type.kind === "union" || recv.type.kind === "record" || recv.type.kind === "array") &&
            anyTypedReceiver(lowerer, lowerer.typeOf(expr.expression.expression)) && lowerer.dynConvertible(recv.type)) {
          recv = lowerer.coerceToExpected(recv, DYN);
        }
        if (recv && (recv.type.kind === "dyn" || recv.type.kind === "jsval")) {
          const domInterface = lowerer.domInterfaceName(expr.expression.expression);
          return { kind: "dynInvoke", recv: lowerer.coerceToExpected(recv, DYN), method: expr.expression.name.text, calleeName: expr.expression.getText(),
            ...(domInterface !== undefined ? { domInterface } : {}),
            args: dynCallArgs(lowerer, expr), type: DYN, loc };
        }
        // Function.prototype.call/apply/bind on a typed function value: the checked invocation boundary (the same form as above, reached
        // from the intrinsic chain's tail).
        if (recv && recv.type.kind === "func" && lowerer.dynConvertible(recv.type) &&
            (expr.expression.name.text === "call" || expr.expression.name.text === "apply" || expr.expression.name.text === "bind")) {
          return { kind: "dynInvoke", recv: { kind: "dynFrom", value: recv, type: DYN, loc }, method: expr.expression.name.text,
            calleeName: expr.expression.getText(), args: dynCallArgs(lowerer, expr), type: DYN, loc };
        }
        const callee = tryLowerExpression(lowerer, expr.expression);
        if (callee && (callee.type.kind === "dyn" || callee.type.kind === "jsval")) {
          const calleeName = expr.expression.getText();
          return dynMemberCall(lowerer, lowerer.coerceToExpected(callee, DYN), (c, receiver) => ({ kind: "dynCall", callee: c, ...(receiver ? { receiver } : {}), calleeName,
            args: dynCallArgs(lowerer, expr), type: DYN, loc }), loc);
        }
        if (callee && callee.type.kind === "func") {
          return { kind: "callValue", callee, args: completeFuncValueArgs(lowerer, expr, callee.type, loc), type: callee.type.ret, loc };
        }
      }
      lowerer.unsupported("SC1090", expr, `method calls like '${expr.expression.getText()}'`);
    }

    // The element spelling of an unsupported native Web method must fence
    // before lowering the callee into a checked-dynamic keyed read.
    if (ts.isElementAccessExpression(expr.expression)) {
      const symbolMethod = lowerClassSymbolMethodCall(lowerer, expr);
      if (symbolMethod) return symbolMethod;
      const headersIterator = lowerer.lowerDynamicHeadersIteratorCall(expr, expr.expression);
      if (headersIterator) return headersIterator;
      lowerer.fenceUnsupportedFetchConstructorMember(expr.expression);
      lowerer.fenceStaticResponseMember(expr.expression, "call");
      lowerer.fenceStaticHeadersMember(expr.expression, "call");
      lowerer.fenceStaticReadableStreamMember(expr.expression, "call");
    }

    // Computed native members retain their original receiver and resolve
    // the function before argument effects, just like dotted calls.
    if (ts.isElementAccessExpression(expr.expression) && !expr.expression.questionDotToken && !expr.questionDotToken &&
        !symbolFieldInfo(lowerer, expr.expression)) {
      const access = expr.expression;
      const value = tryLowerExpression(lowerer, access.expression);
      // `callbacks[i](x)`: an array/bytes receiver keyed by a NUMBER is an
      // element read of a typed function slot, not a native method lookup —
      // it takes the callee-as-value path below.
      const numericElementKey = (value?.type.kind === "array" || value?.type.kind === "bytes") &&
        (lowerer.typeOf(access.argumentExpression).flags & ts.TypeFlags.NumberLike) !== 0;
      if (!numericElementKey && (value?.type.kind === "dyn" || value?.type.kind === "generator" ||
          value && ["array", "bytes", "map", "set"].includes(value.type.kind) && lowerer.dynConvertible(value.type) ||
          value?.type.kind === "string" && !ts.isStringLiteralLike(access.argumentExpression) && lowerer.dynConvertible(value.type) ||
          value?.type.kind === "object" && !lowerer.classes.get(value.type.className)?.def.runtime)) {
        const local = lowerer.declareHiddenLocal("%computedReceiver", value.type);
        const reference: IrExpr = { kind: "varRef", localId: local.id, type: value.type, loc };
        const receiver = lowerer.coerceToExpected(reference, DYN);
        const raw = lowerer.lowerExpr(access.argumentExpression);
        const key = raw.type.kind === "string" ? raw : lowerer.coerceInto(access.argumentExpression, raw, DYN);
        const callee: IrExpr = { kind: "dynKeyGet", value: receiver, key, type: DYN, loc };
        const spread = expr.arguments.some(ts.isSpreadElement) ? lowerSpreadArgsCall(lowerer, expr, callee, loc) : null;
        if (spread && spread.kind !== "dynCall") lowerer.unsupported("SC1090", expr, "computed native method spread arguments");
        const result: IrExpr = spread !== null ? { ...spread, receiver } : { kind: "dynCall", callee, receiver,
          calleeName: access.getText(), args: dynCallArgs(lowerer, expr), type: DYN, loc };
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: value, loc }], result, type: DYN, loc };
      }
    }

    // The ELEMENT spelling of a primitive method call — `x['toString']()`,
    // `s['charAt'](0)`: JS resolves it exactly like the dot form, so the
    // literal-keyed shapes with a static lowering route there before the
    // callee-as-value path could fence on the member read.
    if (
      ts.isElementAccessExpression(expr.expression) &&
      !expr.expression.questionDotToken &&
      !expr.questionDotToken &&
      (ts.isStringLiteralLike(expr.expression.argumentExpression) || ts.isNumericLiteral(expr.expression.argumentExpression))
    ) {
      const memberName = ts.isNumericLiteral(expr.expression.argumentExpression)
        ? String(Number(expr.expression.argumentExpression.text))
        : expr.expression.argumentExpression.text;
      const receiverType = lowerer.mapTypeOf(lowerer.typeOf(expr.expression.expression));
      if (receiverType?.kind === "object") {
        const info = lowerer.classes.get(receiverType.className);
        const found = info ? lowerer.findMethodOn(info, memberName) : null;
        if (info && found) {
          if (found.declarer.builtinError) return errorToStringCall(lowerer, lowerer.lowerExpr(expr.expression.expression));
          const virtual = lowerer.overrideBelow(info, memberName);
          if (found.sig.abstract === true && !virtual) {
            lowerer.unsupported("SC1090", expr, `calls of the abstract method '${memberName}' with no concrete implementation below the receiver's static class`);
          }
          if (virtual) lowerer.noteVirtualEdge(info, memberName);
          else lowerer.noteEdge(`%${found.declarer.def.name}.${memberName}`);
          const receiver = lowerer.lowerExpr(expr.expression.expression);
          const args = lowerer.completeArgs(expr.arguments, found.sig.params, locOf(expr), expr);
          const callArgs = [lowerer.upcastTo(receiver, virtual ? info.def.name : found.declarer.def.name), ...args];
          const loc = locOf(expr);
          if (virtual) {
            return reconcileOverloadReturn(lowerer, expr, {
              kind: "virtualCall", className: info.def.name, method: memberName,
              args: callArgs, type: found.sig.ret, loc,
            });
          }
          return reconcileOverloadReturn(lowerer, expr, {
            kind: "call", callee: `%${found.declarer.def.name}.${memberName}`,
            args: callArgs, type: found.sig.ret, loc,
          });
        }
      }
      // ts7's getSymbolAtLocation does not resolve element accesses; the
      // member symbol comes from the receiver's (apparent) type instead —
      // same provenance answer as the dot spelling's name symbol.
      const recvType = lowerer.typeOf(expr.expression.expression);
      const memberSym = lowerer.checker.getPropertyOfType(recvType, memberName);
      const prim = lowerPrimitiveProtoCall(
        lowerer,
        expr,
        expr.expression.expression,
        memberName,
        memberSym,
      );
      if (prim) return prim;
    }
    // Everything else: evaluate the callee as a value and call through it
    // (func-typed locals/params/captures, self-recursion, IIFEs, results of
    // calls). tsc guarantees the callee is callable; anything that lowers to
    // a non-func IR type was already rejected while lowering the callee.
    // HYBRID (function-with-properties) values call through their %call slot.
    let callee = lowerer.lowerExpr(expr.expression);
    const member = ts.isElementAccessExpression(expr.expression) && (callee.type.kind === "func" || callee.type.kind === "union") && !expr.arguments.some(ts.isSpreadElement)
      ? recordReceiver(lowerer, callee) : null;
    if (callee.type.kind === "record") callee = lowerer.hybridCallUnwrap(callee);
    // A CHECKED-DYNAMIC callee — `fn(a, b)` where fn is an implicit-any
    // JS binding (the mustCall body's `fn(...args)`), a dyn capture, or a
    // keyed read off a dyn value: the dynCall boundary. Arguments convert
    // INTO dyn (typed values through dynFrom — closures box); the boxed
    // thunk validates them against the callee's declared signature and a
    // non-function callee throws Node's catchable "<name> is not a
    // function" TypeError. The result is dyn (checked per use like every
    // any-origin value). Spread arguments keep their fence.
    if (callee.type.kind === "dyn") {
      if (expr.arguments.some((a) => ts.isSpreadElement(a))) {
        // The runtime-arity lane: a dyn callee is already boxed — the
        // spread-marked dynCall applies through a fresh dyn argument
        // array (lowerSpreadArgsCall). Sources outside it keep the fence.
        const spreadServed = lowerSpreadArgsCall(lowerer, expr, callee, loc);
        if (spreadServed) return spreadServed;
        lowerer.unsupported("SC1090", expr, "spread arguments in calls through 'unknown' values");
      }
      const args = dynCallArgs(lowerer, expr);
      const calleeName = ts.isPropertyAccessExpression(expr.expression) || ts.isElementAccessExpression(expr.expression)
        ? expr.expression.getText()
        : ts.isIdentifier(expr.expression)
          ? expr.expression.text
          : "value";
      return dynMemberCall(lowerer, callee, (c, receiver) => ({ kind: "dynCall", callee: c, ...(receiver ? { receiver } : {}), calleeName, args, type: DYN, loc }), loc);
    }
    // A callee slot whose storage is `function | undefined` while the checker
    // types it as a plain function (an array element: `handlers[i](x)`): read
    // once, evaluate the arguments, then call through the function arm, or
    // throw V8's TypeError when the slot is absent.
    if (callee.type.kind === "union" && !expr.arguments.some(ts.isSpreadElement)) {
      const unionId = callee.type.unionId;
      const arms = lowerer.unions.get(unionId)?.arms ?? [];
      const fnArms = arms.filter((arm) => arm.kind === "func");
      const fnT = fnArms[0];
      if (fnT?.kind === "func" && fnArms.length === 1 && arms.every((arm) => arm.kind === "func" || isUnitType(arm))) {
        const tag = lowerer.armTag(unionId, fnT);
        const held = lowerer.declareHiddenLocal("%optionalCallee", callee.type);
        const stmts: IrStmt[] = [...(member ? [member.hold] : []), { kind: "varDecl", localId: held.id, init: member?.callee ?? callee, loc }];
        const heldRef = (): IrExpr => varRef(held.id, callee.type, loc);
        const argRefs = completeFuncValueArgs(lowerer, expr, fnT, loc).map((arg) => {
          const local = lowerer.declareHiddenLocal("%optionalArg", arg.type);
          stmts.push({ kind: "varDecl", localId: local.id, init: arg, loc: arg.loc });
          return varRef(local.id, arg.type, arg.loc);
        });
        stmts.push({ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: true, value: heldRef(), type: BOOL, loc },
          then: [{ kind: "exprStmt", expr: nodeThrowExpr(1, "", `${expr.expression.getText()} is not a function`, VOID, loc), loc }], else_: null, loc });
        const result: IrExpr = { kind: "callValue", callee: { kind: "unionNarrow", unionId, tag, value: heldRef(), type: fnT, loc },
          ...(member ? { receiver: member.receiver } : {}), args: argRefs, type: fnT.ret, loc };
        return { kind: "seqExpr", stmts, result, type: result.type, loc };
      }
    }
    if (callee.type.kind === "union" && lowerer.dynConvertible(callee.type) &&
        lowerer.unions.get(callee.type.unionId)?.arms.some((arm) => arm.kind === "func")) {
      return { kind: "dynCall", callee: lowerer.coerceToExpected(callee, DYN), calleeName: expr.expression.getText(),
        args: dynCallArgs(lowerer, expr), type: DYN, loc };
    }
    // A page value as the callee on browser native dyn (an undeclared global a
    // feature probe calls: `typeof g === "function" ? g() : ...`): the dynCall
    // boundary over its dyn form, like any untyped callee.
    if (callee.type.kind === "jsval" && browserTarget() && nativeDyn() && !expr.arguments.some((a) => ts.isSpreadElement(a))) {
      const dynCallee = lowerer.coerceToExpected(callee, DYN);
      if (dynCallee.type.kind === "dyn") return { kind: "dynCall", callee: dynCallee, calleeName: ts.isIdentifier(expr.expression) ? expr.expression.text : expr.expression.getText(),
        args: dynCallArgs(lowerer, expr), type: DYN, loc };
    }
    // A callee that is only ever null/undefined (a parameter specialised on null, or narrowed to it): the callee and then the arguments
    // evaluate, and the call throws Node's TypeError.
    if (isUnitType(callee.type) || callee.type.kind === "void" ||
        (callee.type.kind === "union" && (lowerer.unions.get(callee.type.unionId)?.arms.every((arm) => isUnitType(arm) || arm.kind === "void") ?? false))) {
      const effects = [callee, ...expr.arguments.map((arg) => lowerer.lowerExpr(arg))].filter((v) => !isSafeToDiscard(v))
        .map((v): IrStmt => ({ kind: "exprStmt", expr: v, loc: v.loc }));
      const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr)) ?? VOID;
      const thrown = nodeThrowExpr(1, "", `${expr.expression.getText()} is not a function`, resultT, locOf(expr));
      return effects.length === 0 ? thrown : { kind: "seqExpr", stmts: effects, result: thrown, type: resultT, loc: locOf(expr) };
    }
    if (callee.type.kind !== "func") {
      lowerer.badType(expr.expression, lowerer.typeOf(expr.expression));
    }
    // Typed-rest closures already have a fixed native ABI: complete the
    // source-level variadic call into their trailing typed-array slot.
    // Claim before the runtime-arity spread lane; completeArgs handles
    // typed spreads without boxing the function.
    if (callee.type.rest === true && callee.type.restAbi === "typed") {
      const args = completeFuncValueArgs(lowerer, expr, callee.type, loc);
      return { kind: "callValue", callee, args, type: callee.type.ret, loc };
    }
    // A SPREAD argument on a func-typed callee — the rest-forwarding
    // idiom (`(...args) => from(...args)`): the runtime-arity lane boxes
    // or marshals the callee and applies through a runtime-built argument
    // list (lowerSpreadArgsCall). Shapes outside its lanes fall through
    // to the historical fences.
    if (expr.arguments.some((a) => ts.isSpreadElement(a))) {
      const spreadServed = lowerSpreadArgsCall(lowerer, expr, callee, loc);
      if (spreadServed) return spreadServed;
    }
    // An ISLAND-REST func value called directly (`f(1, 2)` where f is the
    // --dynamic `(...args) =>` lambda): the type SPELLS its trailing
    // engine-array param — complete the call exactly like completeArgs'
    // island pack (fixed slots positionally, missing ones with the
    // engine's undefined, the surplus marshaled into one fresh engine
    // array). JS arity, no runtime machinery.
    if (
      callee.type.rest === true &&
      callee.type.restAbi === "jsval" &&
      callee.type.params.length >= 1 &&
      callee.type.params[callee.type.params.length - 1]!.kind === "jsval" &&
      !expr.arguments.some((a) => ts.isSpreadElement(a))
    ) {
      const fixed = callee.type.params.slice(0, -1);
      const args: IrExpr[] = fixed.map((p, i) => {
        const a = expr.arguments[i];
        if (a) return lowerer.lowerExprExpecting(a, p);
        const absent = omittedArgFor(lowerer, p, loc);
        if (!absent) {
          lowerer.unsupported("SC1090", expr, "calls omitting a non-optional parameter of the callee's type");
        }
        return absent;
      });
      const restArgs = expr.arguments.slice(fixed.length).map((a) => lowerer.lowerExprExpecting(a, JSVAL));
      args.push({ kind: "jsOp", op: "arrLit", args: restArgs, type: JSVAL, loc });
      return { kind: "callValue", callee, args, type: callee.type.ret, loc };
    }
    // A JS call with MORE arguments than the callee's lowered signature
    // (`cb(1, 'x')` where the mustCall wrapper's inferred type declared
    // fewer params — tsc's JS world doesn't police arity): ride the
    // checked-dynamic boundary — box the callee, dynCall — which delivers
    // JS arity exactly (the thunk ignores extras). Result dyn, checked
    // per use like every any-origin value.
    if (
      (expr.arguments.length > callee.type.params.length || callee.type.rest === true) &&
      (isJsSourceFile(expr.getSourceFile()) || callee.type.rest === true && callee.type.restAbi === undefined) &&
      !expr.arguments.some((a) => ts.isSpreadElement(a)) &&
      canBoxFuncIntoDyn(callee.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
    ) {
      const args = dynCallArgs(lowerer, expr);
      const calleeName = ts.isIdentifier(expr.expression) ? expr.expression.text : "value";
      const boxed: IrExpr = { kind: "dynFrom", value: callee, type: DYN, loc };
      return { kind: "dynCall", callee: boxed, calleeName, args, type: DYN, loc };
    }
    const args = completeFuncValueArgs(lowerer, expr, callee.type, loc);
    if (member) {
      const result: IrExpr = { kind: "callValue", callee: member.callee, receiver: member.receiver, args, type: callee.type.ret, loc };
      return { kind: "seqExpr", stmts: [member.hold], result, type: result.type, loc };
    }
    return { kind: "callValue", callee, args, type: callee.type.ret, loc };
  }

/** A namespace member called through its value (no direct signature): the checked, variadic or plain value call. */
function lowerCallThroughNamespaceValue(lowerer: Lowerer, expr: ts.CallExpression, value: IrExpr, loc: SrcLoc): IrExpr {
  let callee = value;
  if (callee.type.kind === "record") callee = lowerer.hybridCallUnwrap(callee);
  const checked = lowerCheckedCallableValue(lowerer, expr, callee, loc);
  if (checked) return checked;
  if (callee.type.kind !== "func") lowerer.badType(expr.expression, lowerer.typeOf(expr.expression));
  const args = completeFuncValueArgs(lowerer, expr, callee.type, loc);
  return { kind: "callValue", callee, args, type: callee.type.ret, loc };
}

/** Exported checked and variadic callables use the same runtime-arity ABI
 * whether the caller spells a bare import or a namespace member. */
export function lowerCheckedCallableValue(lowerer: Lowerer, call: ts.CallExpression, value: IrExpr, loc: SrcLoc): IrExpr | null {
  let callee = value;
  if (callee.type.kind !== "dyn") {
    if (callee.type.kind !== "func" ||
        !(callee.type.rest === true && callee.type.restAbi === undefined ||
          isJsSourceFile(call.getSourceFile()) && call.arguments.length > callee.type.params.length) ||
        !lowerer.dynConvertible(callee.type)) return null;
    callee = { kind: "dynFrom", value: callee, type: DYN, loc };
  }
  if (call.arguments.some(ts.isSpreadElement)) {
    const spread = lowerSpreadArgsCall(lowerer, call, callee, loc);
    if (spread) return spread;
    lowerer.unsupported("SC1090", call, "spread arguments in calls through 'unknown' values");
  }
  return {
    kind: "dynCall", callee, calleeName: call.expression.getText(),
    args: dynCallArgs(lowerer, call), type: DYN, loc,
  };
}

function lowerRegexMethodCallWithOptionalArg(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  const lowered = lowerer.lowerRegexMethodCall(call, access);
  if (lowered?.kind !== "regexIntrinsic" || lowered.method !== "test" || call.arguments.length !== 1) return lowered;
  const subject = lowered.args[0];
  if (subject?.type.kind !== "union" || lowerer.armTag(subject.type.unionId, UNDEFINED_T) < 0) return lowered;
  if (lowerer.mapTypeOf(lowerer.typeOf(call.arguments[0]!))?.kind !== "string") return lowered;
  const present = lowerer.stripUndefinedArm(subject.type);
  if (present.kind !== "string") return lowered;
  return {
    ...lowered,
    args: [lowerer.ensureString(subject, call.arguments[0]!)],
  };
}

function optionalCallValue(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  return lowerer.runtimeOptionalIdentifierValue(node)?.value ?? lowerAbsenceProbe(lowerer, node);
}

function lowerBufferStaticCallWithNarrowedArg(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  const result = lowerer.lowerBufferStaticCall(call, access);
  // The Buffer brand wraps the constructor result. Normalize its source
  // before restoring that wrapper so narrowed unions never reach bytesNew.
  const branded = result?.kind === "libCall" && result.fn === "buffer.brand" ? result : null;
  const lowered = branded ? branded.args[0]! : result;
  if (lowered?.kind !== "bytesNew" || !lowered.source || lowered.source.type.kind !== "union") return result;
  // A callback can store a wider union than the checker sees at this use
  // (including an added undefined arm). Extract the exact arm proven by
  // control-flow narrowing, not merely the union with undefined removed.
  const narrowed = lowerer.mapTypeOf(lowerer.typeOf(call.arguments[0]!));
  if (
    !narrowed ||
    !(narrowed.kind === "f64" ||
      (narrowed.kind === "array" && narrowed.elem.kind === "f64") ||
      (narrowed.kind === "bytes" && narrowed.elem === "u8")) ||
    lowerer.armTag(lowered.source.type.unionId, narrowed) < 0
  ) {
    lowerer.unsupported("SC1090", call.arguments[0]!, "a Buffer constructor argument whose narrowed type is not a stored source arm");
  }
  const helper = lowerer.narrowedArmHelper(lowered.source.type.unionId, narrowed, lowered.source.loc);
  if (!helper) {
    lowerer.unsupported("SC1090", call.arguments[0]!, "a Buffer constructor argument whose narrowed type is not a stored source arm");
  }
  const narrowedValue: IrExpr = {
    ...lowered,
    source: { kind: "call", callee: helper, args: [lowered.source], type: narrowed, loc: lowered.source.loc },
  };
  return branded ? { ...branded, args: [narrowedValue] } : narrowedValue;
}

function lowerOptionalNumberDefault(
  lowerer: Lowerer,
  value: IrExpr,
  dflt: number,
  loc: SrcLoc,
): IrExpr | null {
  const widened = lowerer.runtimeOptionalWidening(value.type, F64);
  if (!widened || widened.kind !== "union") return null;
  const numberTag = lowerer.armTag(widened.unionId, F64);
  const undefinedTag = lowerer.armTag(widened.unionId, UNDEFINED_T);
  if (numberTag < 0 || undefinedTag < 0) return null;
  const key = `number.optionalDefault:${widened.unionId}:${dflt}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%number.optionalDefault", key);
    lowerer.widthHelpers.set(key, helper);
    const input = varRef("value.0", widened, loc);
    lowerer.liftedFns.push({
      name: helper,
      params: [{ localId: "value.0", name: "value", type: widened }],
      returnType: F64,
      locals: [{ id: "value.0", name: "value", type: widened, mutable: false }],
      body: [
        {
          kind: "if",
          cond: { kind: "unionIsTag", unionId: widened.unionId, tag: undefinedTag, negated: false, value: input, type: BOOL, loc },
          then: [{ kind: "return", value: { kind: "numLit", value: dflt, type: F64, loc }, loc }],
          else_: null,
          loc,
        },
        {
          kind: "return",
          value: { kind: "unionNarrow", unionId: widened.unionId, tag: numberTag, value: input, type: F64, loc },
          loc,
        },
      ],
      loc,
    });
  }
  return { kind: "call", callee: helper, args: [value], type: F64, loc };
}

function lowerStringMethodCallWithOptionalArgs(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  receiver?: () => IrExpr,
  argumentNodes: readonly ts.Expression[] = call.arguments,
): IrExpr | null {
  const lowered = lowerStringMethodCall(lowerer, call, access, receiver, argumentNodes);
  if (lowered?.kind !== "strIntrinsic") return lowered;
  const args = [...lowered.args];
  let changed = false;
  const zeroDefaultArgs =
    lowered.method === "charCodeAt" || lowered.method === "charAt" ||
      lowered.method === "repeat"
      ? [0]
      : lowered.method === "slice" || lowered.method === "substring"
        ? [0]
        : lowered.method === "indexOf" || lowered.method === "includes"
          ? [1]
          : [];
  for (const index of zeroDefaultArgs) {
    if (index === undefined) continue;
    const value = args[index];
    if (!value) continue;
    const coerced = lowerOptionalNumberDefault(lowerer, value, 0, value.loc);
    if (coerced) {
      args[index] = coerced;
      changed = true;
    }
  }
  if (
    (lowered.method === "indexOf" || lowered.method === "includes" ||
      lowered.method === "startsWith" || lowered.method === "endsWith") &&
    args[0]?.type.kind === "union" &&
    lowerer.runtimeOptionalWidening(args[0].type, STRING) !== null
  ) {
    args[0] = lowerer.ensureString(args[0], argumentNodes[0]!);
    changed = true;
  }
  return changed ? { ...lowered, args } : lowered;
}

function lowerNumberConstructorValue(lowerer: Lowerer, argNode: ts.Expression, loc: SrcLoc): IrExpr {
  const undefinedArg = lowerStaticallyUndefinedArgument(lowerer, argNode);
  if (undefinedArg) {
    return defaultAfterUndefined(undefinedArg, {
      kind: "bin", op: "/", left: { kind: "numLit", value: 0, type: F64, loc },
      right: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc,
    });
  }
  const arg = lowerer.lowerExpr(argNode);
  if (arg.type.kind === "nullT") return defaultAfterUndefined(arg, { kind: "numLit", value: 0, type: F64, loc });
  if (arg.type.kind === "bigint") return { kind: "libCall", fn: "bigint.toF64", args: [arg], type: F64, loc };
  if (arg.type.kind === "f64") return arg;
  // Browser target: Number(date) is the Date's time value.
  if (arg.type.kind === "date" && browserTarget()) return { kind: "libCall", fn: "date.getTime", args: [arg], type: F64, loc };
  if (arg.type.kind === "bool") {
    return {
      kind: "ternary",
      cond: arg,
      then: { kind: "numLit", value: 1, type: F64, loc },
      else_: { kind: "numLit", value: 0, type: F64, loc },
      type: F64,
      loc,
    };
  }
  if (arg.type.kind === "string") return { kind: "libCall", fn: "num.fromString", args: [arg], type: F64, loc };
  if (arg.type.kind === "dyn") return { kind: "libCall", fn: "dyn.numberConstructor", args: [arg], type: F64, loc };
  // A page handle (an 'unknown' result of a page function): the page's own
  // Number, whose result is always a number (or its own TypeError, for a
  // symbol), exiting validated at f64. A native host has no page `Number`:
  // the value converts as a dyn value does (the compiled ToNumber).
  if (arg.type.kind === "jsval" && hostHandlesEnabled() && nativeDyn()) {
    return { kind: "libCall", fn: "dyn.numberConstructor", args: [lowerer.coerceToExpected(arg, DYN)], type: F64, loc };
  }
  if (arg.type.kind === "jsval") {
    const numberFn: IrExpr = { kind: "jsOp", op: "globalGet", name: "Number", args: [], type: JSVAL, loc };
    return { kind: "jsExit", value: { kind: "jsOp", op: "callFn", args: [numberFn, arg], type: JSVAL, loc }, type: F64, loc };
  }
  if (arg.type.kind === "union" && lowerer.dynConvertible(arg.type)) return {
    kind: "libCall", fn: "dyn.numberConstructor", args: [lowerer.coerceToExpected(arg, DYN)], type: F64, loc,
  };
  const optionalNumber = lowerOptionalStringNumber(lowerer, arg, loc);
  if (optionalNumber) return optionalNumber;
  const scalarUnionNumber = lowerScalarUnionNumber(lowerer, arg, argNode, loc);
  if (scalarUnionNumber) return scalarUnionNumber;
  return lowerer.noLowering(
    `Number of ${lowerer.fmt(arg.type)} values`,
    argNode,
    arg.type.kind === "union"
      ? "unions of numbers, booleans, strings, null, and undefined lower — narrow other arms first"
      : undefined,
  );
}

/** A runtime-optional local retains its full tagged storage even after a
 * checker guard. Dispatch BigInt by the actual value, including nullish
 * TypeErrors, rather than interpreting that storage as the narrowed arm. */
function lowerBigIntConstructorValue(lowerer: Lowerer, arg: IrExpr, loc: SrcLoc): IrExpr | null {
  if (arg.type.kind === "dyn") return { kind: "libCall", fn: "dyn.bigintConstructor", args: [arg], type: BIGINT_T, loc };
  if (arg.type.kind === "bigint") return arg;
  if (arg.type.kind === "string") return { kind: "libCall", fn: "bigint.parse", args: [arg], type: BIGINT_T, loc };
  if (arg.type.kind === "f64") return { kind: "libCall", fn: "bigint.fromF64", args: [arg], type: BIGINT_T, loc };
  if (arg.type.kind === "bool") {
    return {
      kind: "ternary", cond: arg,
      then: { kind: "libCall", fn: "bigint.parse", args: [{ kind: "strLit", value: "1", type: STRING, loc }], type: BIGINT_T, loc },
      else_: { kind: "libCall", fn: "bigint.parse", args: [{ kind: "strLit", value: "0", type: STRING, loc }], type: BIGINT_T, loc },
      type: BIGINT_T, loc,
    };
  }
  if (isUnitType(arg.type)) {
    const name = arg.type.kind === "nullT" ? "null" : "undefined";
    return defaultAfterUndefined(arg, nodeThrowExpr(1, "", `Cannot convert ${name} to a BigInt`, BIGINT_T, loc));
  }
  if (arg.type.kind !== "union") return null;
  const unionId = arg.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || !arms.every((arm) => arm.kind === "bigint" || arm.kind === "string" || arm.kind === "f64" || arm.kind === "bool" || isUnitType(arm))) return null;
  const key = `bigint.scalar:${unionId}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%bigint.scalar", key);
    lowerer.widthHelpers.set(key, helper);
    const value = varRef("value.0", arg.type, loc);
    const body: IrStmt[] = [];
    arms.forEach((arm, tag) => {
      const narrowed: IrExpr = isUnitType(arm)
        ? { kind: "unitLit", unit: arm.kind === "nullT" ? "null" : "undefined", type: arm, loc }
        : { kind: "unionNarrow", unionId, tag, value, type: arm, loc };
      const converted = lowerBigIntConstructorValue(lowerer, narrowed, loc);
      if (!converted) throw new InternalCompilerError("BigInt scalar union has an unsupported arm");
      const ret: IrStmt = { kind: "return", value: converted, loc };
      body.push(tag === arms.length - 1 ? ret : {
        kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value, type: BOOL, loc },
        then: [ret], else_: null, loc,
      });
    });
    lowerer.liftedFns.push({
      name: helper, params: [{ localId: "value.0", name: "value", type: arg.type }],
      returnType: BIGINT_T, locals: [{ id: "value.0", name: "value", type: arg.type, mutable: false }], body, loc,
    });
  }
  return { kind: "call", callee: helper, args: [arg], type: BIGINT_T, loc };
}

function immediatePrimitiveWrapperToString(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  const stringValue = stringWrapperToString(lowerer, node);
  if (stringValue) return stringValue;
  let wrapped = node;
  while (ts.isParenthesizedExpression(wrapped)) wrapped = wrapped.expression;
  if (!ts.isNewExpression(wrapped) || !ts.isIdentifier(wrapped.expression)) return null;
  const name = wrapped.expression.text;
  if ((name !== "Boolean" && name !== "Number") ||
      !lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(wrapped.expression) ?? undefined)) return null;
  const args = wrapped.arguments ?? [];
  if (args.length > 1 || args.some(ts.isSpreadElement)) return null;
  const loc = locOf(wrapped);
  const primitive: IrExpr = name === "Boolean"
    ? args.length ? lowerer.lowerCondition(args[0]!) : { kind: "boolLit", value: false, type: BOOL, loc }
    : args.length ? lowerNumberConstructorValue(lowerer, args[0]!, loc) : { kind: "numLit", value: 0, type: F64, loc };
  return lowerer.ensureString(primitive, wrapped);
}

function objectToStringTag(lowerer: Lowerer, type: IrType): string | null {
  switch (type.kind) {
  case "undefinedT":
  case "void": return "Undefined";
  case "nullT": return "Null";
  case "bool": return "Boolean";
  case "f64": return "Number";
  case "string": return "String";
  case "bigint": return "BigInt";
  case "symbol": return "Symbol";
  case "array": return "Array";
  case "record": return "Object";
  case "func":
  case "classval": return "Function";
  case "date": return "Date";
  case "regex": return "RegExp";
  case "map": return "Map";
  case "set": return "Set";
  case "promise": return "Promise";
  case "bytes":
    return FORK_BYTES_ELEMENT_NAME[type.elem];
  case "object":
    return type.className === "%Error" || lowerer.isSubclassOf(type.className, "%Error") ? "Error" : null;
  default: return null;
  }
}

function immediateObjectTagReceiver(lowerer: Lowerer, node: ts.Expression): { tag: string; effect: IrExpr } | null {
  let value = node;
  while (ts.isParenthesizedExpression(value)) value = value.expression;
  const loc = locOf(value);
  if (ts.isArrayLiteralExpression(value)) return { tag: "Array", effect: lowerer.lowerExpr(value) };
  if ((ts.isCallExpression(value) || ts.isNewExpression(value)) && ts.isIdentifier(value.expression) &&
      (value.expression.text === "Array" || value.expression.text === "Error") &&
      (value.arguments?.length ?? 0) === 0 && lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(value.expression) ?? undefined)) {
    return { tag: value.expression.text, effect: { kind: "numLit", value: 0, type: F64, loc } };
  }
  if (ts.isNewExpression(value) && ts.isIdentifier(value.expression) &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(value.expression) ?? undefined)) {
    const name = value.expression.text;
    const args = value.arguments ?? [];
    // JavaScript dates use checked native handles, so their IR type alone
    // cannot recover the tag through an immediate Object(...) wrapper.
    if (name === "Date") return { tag: "Date", effect: lowerer.lowerExpr(value) };
    if (args.length <= 1 && !args.some(ts.isSpreadElement)) {
      if (name === "String") {
        const effect = stringWrapperToString(lowerer, value);
        if (effect) return { tag: "String", effect };
      }
      if (name === "Number") return {
        tag: "Number",
        effect: args.length ? lowerNumberConstructorValue(lowerer, args[0]!, loc) : { kind: "numLit", value: 0, type: F64, loc },
      };
      if (name === "Boolean") return {
        tag: "Boolean",
        effect: args.length ? lowerer.lowerCondition(args[0]!) : { kind: "boolLit", value: false, type: BOOL, loc },
      };
    }
  }
  if ((ts.isCallExpression(value) || ts.isNewExpression(value)) &&
      ts.isIdentifier(value.expression) && value.expression.text === "Object" &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(value.expression) ?? undefined)) {
    const args = value.arguments ?? [];
    if (args.some(ts.isSpreadElement)) return null;
    const first = args[0];
    const inner = first && (immediateObjectTagReceiver(lowerer, first) ?? (() => {
      const effect = lowerer.lowerExpr(first);
      const tag = isUnitType(effect.type) || effect.type.kind === "void" ? "Object" : objectToStringTag(lowerer, effect.type);
      return tag === null ? null : { tag, effect };
    })());
    if (first && !inner) return null;
    const stmts: IrStmt[] = [];
    if (inner && !isSafeToDiscard(inner.effect)) stmts.push({ kind: "exprStmt", expr: inner.effect, loc: inner.effect.loc });
    for (const extra of args.slice(1)) {
      const effect = lowerer.lowerExpr(extra);
      if (!isSafeToDiscard(effect)) stmts.push({ kind: "exprStmt", expr: effect, loc: locOf(extra) });
    }
    return {
      tag: inner?.tag ?? "Object",
      effect: { kind: "seqExpr", stmts, result: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc },
    };
  }
  return null;
}

const ARRAY_BORROW_METHODS = new Set([
  "at", "every", "filter", "find", "findIndex", "findLast", "findLastIndex", "forEach", "includes",
  "indexOf", "lastIndexOf", "map", "reduce", "reduceRight", "slice", "some",
]);

/** `C.prototype.m.call(recv, ...args)` for a class C, where nothing may replace or shadow a method named m
 * (Lowerer.replaceableMethod: the program only reads such a method through a prototype) and recv is statically an
 * instance of C or of a class extending it: C's own m (or the one C inherits), called directly on recv, as `super.m()`
 * is. ES5 code's call of its base's method (`Plant.prototype.label.call(this)`) read the method out of the
 * prototype's data and called it untyped: 3.4x the time of the direct call on a two-class loop. */
function lowerClassPrototypeMethodCall(lowerer: Lowerer, call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
  if (call.questionDotToken || access.questionDotToken || access.name.text !== "call" || call.arguments.length === 0 ||
      call.arguments.some(ts.isSpreadElement)) return null;
  const method = access.expression;
  if (!ts.isPropertyAccessExpression(method) || method.questionDotToken || !ts.isPropertyAccessExpression(method.expression) ||
      method.expression.questionDotToken || method.expression.name.text !== "prototype") return null;
  const info = exactClassOfReceiver(lowerer, method.expression.expression);
  const name = method.name.text;
  if (!info || info.generic || info.genericInstance || lowerer.replaceableMethod(name) || findGenericMethodOn(lowerer, info, name)) return null;
  const found = lowerer.findMethodOn(info, name);
  if (!found || found.sig.abstract || found.declarer.builtinError || found.declarer.def.runtime || found.declarer.builtinEmitter ||
      found.declarer.builtinStream !== undefined || found.declarer.generic || found.declarer.genericInstance) return null;
  // The receiver, by its type before it is lowered: an instance of C or of a class extending it.
  const recvT = lowerer.mapTypeOf(lowerer.typeOf(call.arguments[0]!));
  if (recvT?.kind !== "object" || !(recvT.className === info.def.name || lowerer.isSubclassOf(recvT.className, info.def.name))) return null;
  const loc = locOf(call);
  const receiver = lowerer.lowerExpr(call.arguments[0]!);
  if (receiver.type.kind !== "object") return null;
  lowerer.noteEdge(`%${found.declarer.def.name}.${name}`);
  const args = lowerer.completeArgs(call.arguments.slice(1), found.sig.params, loc, call);
  return { kind: "call", callee: `%${found.declarer.def.name}.${name}`, args: [lowerer.upcastTo(receiver, found.declarer.def.name), ...args], type: found.sig.ret, loc };
}

function lowerArrayPrototypeBorrowCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  if (lowerer.dynamic || !isJsSourceFile(call.getSourceFile()) || call.questionDotToken ||
      access.questionDotToken || access.name.text !== "call" ||
      !ts.isPropertyAccessExpression(access.expression) ||
      call.arguments.some(ts.isSpreadElement)) return null;
  const method = access.expression;
  if (method.questionDotToken || !ARRAY_BORROW_METHODS.has(method.name.text) ||
      !ts.isPropertyAccessExpression(method.expression) ||
      method.expression.questionDotToken || method.expression.name.text !== "prototype" ||
      !lowerer.isStdlibGlobal(method.expression.expression, "Array") ||
      !lowerer.isStdlibMember(method)) return null;
  const loc = locOf(call);
  const receiver = call.arguments[0]
    ? lowerer.lowerExprExpecting(call.arguments[0]!, DYN)
    : { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc } as IrExpr;
  const args = call.arguments.slice(1).map((arg) => lowerer.lowerExprExpecting(arg, DYN));
  return {
    kind: "libCall", fn: "dyn.arrayProtoCall", args: [
      receiver,
      { kind: "strLit", value: method.name.text, type: STRING, loc },
      { kind: "dynArrLit", elems: args, type: DYN, loc },
    ], type: DYN, loc,
  };
}

function lowerObjectOwnPrototypeCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  if (lowerer.dynamic && !nativeDyn() || access.name.text !== "call" || !ts.isPropertyAccessExpression(access.expression)) return null;
  const method = access.expression;
  const enumerable = method.name.text === "propertyIsEnumerable";
  if (method.name.text !== "hasOwnProperty" && !enumerable) return null;
  const prototype = method.expression;
  // `Object.prototype.hasOwnProperty`, or the same function inherited by the
  // Object constructor (`Object.hasOwnProperty.call(o, k)`, a library spelling).
  const viaConstructor = nativeDyn() && lowerer.isStdlibGlobal(prototype, "Object");
  if (!viaConstructor && (!ts.isPropertyAccessExpression(prototype) || prototype.name.text !== "prototype" ||
      !lowerer.isStdlibGlobal(prototype.expression, "Object")) || !lowerer.isStdlibMember(method) ||
      call.arguments.some(ts.isSpreadElement)) return null;
  return lowerObjectOwnCall(lowerer, call, call.arguments[0], call.arguments[1], call.arguments.slice(2), method.name.text);
}

function lowerObjectOwnMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  const method = access.name.text;
  if ((lowerer.dynamic && !nativeDyn()) || call.questionDotToken || access.questionDotToken ||
      (method !== "hasOwnProperty" && method !== "propertyIsEnumerable") ||
      call.arguments.some(ts.isSpreadElement)) return null;
  // Dynamic code under native dyn keeps the dynamic method call where the receiver decides what `hasOwnProperty`
  // is: a JavaScript file's object may own one, or have no prototype (`{ __proto__: null }` throws), and a function
  // receiver answers its own properties. The own-key lowering below covers TypeScript's records and objects.
  if (lowerer.dynamic && (isJsSourceFile(call.getSourceFile()) || tryLowerExpression(lowerer, access.expression)?.type.kind === "func")) return null;
  if (!lowerer.isStdlibMember(access)) {
    const receiver = tryLowerExpression(lowerer, access.expression);
    if (receiver?.type.kind !== "dyn") return null;
  }
  return lowerObjectOwnCall(lowerer, call, access.expression, call.arguments[0], call.arguments.slice(1), method);
}

/** ToPropertyKey for the scalar keys represented by native own-key
 * probes. A lowered array-loop key may carry an undefined arm even when
 * its checker type is string; that arm spells "undefined" at runtime. */
function ownPropertyKey(lowerer: Lowerer, key: IrExpr): IrExpr | null {
  if (key.type.kind === "string") return key;
  if (key.type.kind === "bigint") {
    return { kind: "libCall", fn: "bigint.toString", args: [key, numLit(10, key.loc)], type: STRING, loc: key.loc };
  }
  const scalar = (type: IrType): boolean =>
    type.kind === "string" || type.kind === "f64" || type.kind === "bool" || isUnitType(type);
  if (key.type.kind === "f64" || key.type.kind === "bool" || key.type.kind === "dyn" ||
      (key.type.kind === "union" && lowerer.unions.get(key.type.unionId)?.arms.every(scalar))) {
    return { kind: "toString", operand: key, type: STRING, loc: key.loc };
  }
  return null;
}

function lowerObjectOwnCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  receiverNode: ts.Expression | undefined,
  keyNode: ts.Expression | undefined,
  extraNodes: readonly ts.Expression[],
  method: string,
): IrExpr {
  const enumerable = method === "propertyIsEnumerable";
  const loc = locOf(call);
  const stmts: IrStmt[] = [];
  const receiver = receiverNode ? lowerer.lowerExpr(receiverNode) : { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc } as IrExpr;
  let receiverRef: IrExpr = receiver;
  if (isUnitType(receiver.type) || receiver.type.kind === "void") {
    if (!isSafeToDiscard(receiver)) stmts.push({ kind: "exprStmt", expr: receiver, loc });
  } else {
    const local = lowerer.declareHiddenLocal("%ownReceiver", receiver.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: receiver, loc });
    receiverRef = varRef(local.id, receiver.type, loc);
  }
  const rawKey = keyNode ? lowerer.lowerExpr(keyNode) : null;
  let keyRef: IrExpr | null = rawKey;
  if (rawKey && (isUnitType(rawKey.type) || rawKey.type.kind === "void")) {
    if (!isSafeToDiscard(rawKey)) stmts.push({ kind: "exprStmt", expr: rawKey, loc: rawKey.loc });
  } else if (rawKey) {
    const local = lowerer.declareHiddenLocal("%ownKey", rawKey.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: rawKey, loc: rawKey.loc });
    keyRef = varRef(local.id, rawKey.type, loc);
  }
  for (const extra of extraNodes) {
    const effect = lowerer.lowerExpr(extra);
    if (!isSafeToDiscard(effect)) stmts.push({ kind: "exprStmt", expr: effect, loc: locOf(extra) });
  }
  let key: IrExpr | null = keyRef;
  // A key that may be a symbol or an object takes the untyped path (its property key is the symbol, or what its
  // toString answers). One of strings, numbers, booleans, null and undefined has its string form (ownPropertyKey), so a
  // record's own lookup answers it: a parameter widened to `string | undefined` by an unchecked argument (`find(cells[0])`)
  // kept every `hasOwnProperty.call(map, sku)` in it on the untyped path, an atom interned per call.
  const scalarKey = keyRef?.type.kind === "union" && (lowerer.unions.get(keyRef.type.unionId)?.arms.every((arm) =>
    arm.kind === "string" || arm.kind === "f64" || arm.kind === "bool" || isUnitType(arm)) ?? false);
  if (lowerer.dynConvertible(receiverRef.type) && keyRef && (receiverRef.type.kind === "object" || keyRef.type.kind === "symbol" || keyRef.type.kind === "dyn" ||
      keyRef.type.kind === "union" && !scalarKey && lowerer.dynConvertible(keyRef.type))) {
    const result: IrExpr = { kind: "libCall", fn: enumerable ? "dyn.propertyIsEnumerableComputed" : "dyn.hasOwnComputed", args: [lowerer.coerceToExpected(receiverRef, DYN), lowerer.coerceToExpected(keyRef, DYN)], type: BOOL, loc };
    return { kind: "seqExpr", stmts, result, type: BOOL, loc };
  }
  if (!keyNode || rawKey?.type.kind === "undefinedT" || rawKey?.type.kind === "void") {
    key = { kind: "strLit", value: "undefined", type: STRING, loc };
  } else if (rawKey?.type.kind === "nullT") {
    key = { kind: "strLit", value: "null", type: STRING, loc };
  } else if (key) {
    key = ownPropertyKey(lowerer, key);
  }
  if (!key || key.type.kind !== "string") {
    lowerer.noLowering("Object.prototype." + method + " with this property key", keyNode ?? call);
  }
  let result: IrExpr;
  const type = receiver.type;
  if (isUnitType(type) || type.kind === "void") {
    result = nodeThrowExpr(1, "", "Cannot convert undefined or null to object", BOOL, loc);
  } else if (type.kind === "record") {
    const shape = lowerer.shapes.get(type.shapeId);
    if (!shape || shape.tuple || shapeHasAccessorSlots(shape)) {
      lowerer.noLowering("Object.prototype." + method + " over this record shape", receiverNode ?? call);
    }
    result = { kind: "call", callee: recordHasOwnHelper(lowerer, type.shapeId, loc), args: [receiverRef, key], type: BOOL, loc };
  } else if (type.kind === "dyn") {
    result = { kind: "libCall", fn: enumerable ? "dyn.propertyIsEnumerable" : "dyn.hasOwn", args: [receiverRef, key], type: BOOL, loc };
  } else if (type.kind === "string" || type.kind === "array") {
    const needleLocal = lowerer.declareHiddenLocal("%ownIndex", F64);
    stmts.push({ kind: "varDecl", localId: needleLocal.id, init: { kind: "libCall", fn: "num.fromString", args: [key], type: F64, loc }, loc });
    const needle = varRef(needleLocal.id, F64, loc);
    const length: IrExpr = type.kind === "string"
      ? { kind: "strIntrinsic", method: "length", receiver: receiverRef, args: [], type: F64, loc }
      : { kind: "arrIntrinsic", method: "length", receiver: receiverRef, args: [], type: F64, loc };
    const inRange: IrExpr = { kind: "bin", op: "<", left: needle, right: length, type: BOOL, loc };
    const nonNegative: IrExpr = { kind: "bin", op: ">=", left: needle, right: { kind: "numLit", value: 0, type: F64, loc }, type: BOOL, loc };
    const integer: IrExpr = { kind: "bin", op: "===", left: needle,
      right: { kind: "libCall", fn: "math.floor", args: [needle], type: F64, loc }, type: BOOL, loc };
    const canonical: IrExpr = { kind: "strEq", negated: false, left: key, right: { kind: "toString", operand: needle, type: STRING, loc }, type: BOOL, loc };
    const present: IrExpr = type.kind === "string" ? { kind: "boolLit", value: true, type: BOOL, loc } :
      { kind: "bin", op: "===", left: { kind: "arrIntrinsic", method: "nextPresent", receiver: receiverRef, args: [needle], type: F64, loc }, right: needle, type: BOOL, loc };
    const no: IrExpr = { kind: "boolLit", value: false, type: BOOL, loc };
    const indexOwn = [inRange, integer, canonical, present].reduce<IrExpr>((left, right) =>
      ({ kind: "logical", op: "&&", left, right, type: BOOL, loc }), nonNegative);
    const lengthOwn: IrExpr = !enumerable
      ? { kind: "strEq", negated: false, left: key, right: { kind: "strLit", value: "length", type: STRING, loc }, type: BOOL, loc }
      : no;
    result = { kind: "logical", op: "||", left: lengthOwn, right: indexOwn, type: BOOL, loc };
  } else if (type.kind === "f64" || type.kind === "bool" || type.kind === "bigint" || type.kind === "symbol") {
    result = { kind: "boolLit", value: false, type: BOOL, loc };
  } else {
    lowerer.noLowering("Object.prototype." + method + " over a " + lowerer.fmt(type) + " receiver", receiverNode ?? call);
  }
  return { kind: "seqExpr", stmts, result, type: BOOL, loc };
}

function lowerObjectPrototypeCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  if (lowerer.dynamic || access.name.text !== "call" || !ts.isPropertyAccessExpression(access.expression)) return null;
  const method = access.expression;
  const prototype = method.expression;
  if (method.name.text !== "toString" || !ts.isPropertyAccessExpression(prototype) ||
      prototype.name.text !== "prototype" || !lowerer.isStdlibGlobal(prototype.expression, "Object") ||
      !lowerer.isStdlibMember(method) || call.arguments.some(ts.isSpreadElement)) return null;
  const loc = locOf(call);
  if (call.arguments.length === 0) return { kind: "strLit", value: "[object Undefined]", type: STRING, loc };
  const receiverNode = call.arguments[0]!;
  const immediate = immediateObjectTagReceiver(lowerer, receiverNode);
  const receiver = immediate?.effect ?? lowerer.lowerExpr(receiverNode);
  const tag = immediate?.tag ?? objectToStringTag(lowerer, receiver.type);
  if (tag === null && receiver.type.kind !== "dyn") {
    lowerer.noLowering("Object.prototype.toString.call over a " + lowerer.fmt(receiver.type) + " receiver", receiverNode);
  }
  const stmts: IrStmt[] = [];
  let ref: IrExpr = receiver;
  if (isUnitType(receiver.type) || receiver.type.kind === "void") {
    if (!isSafeToDiscard(receiver)) stmts.push({ kind: "exprStmt", expr: receiver, loc });
  } else {
    const local = lowerer.declareHiddenLocal("%objectTagReceiver", receiver.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: receiver, loc });
    ref = varRef(local.id, receiver.type, loc);
  }
  for (const extra of call.arguments.slice(1)) {
    stmts.push({ kind: "exprStmt", expr: lowerer.lowerExpr(extra), loc: locOf(extra) });
  }
  const result: IrExpr = tag === null
    ? { kind: "libCall", fn: "dyn.objectTag", args: [ref], type: STRING, loc }
    : { kind: "strLit", value: "[object " + tag + "]", type: STRING, loc };
  return { kind: "seqExpr", stmts, result, type: STRING, loc };
}

/** Function.call evaluates all arguments before RequireObjectCoercible and
 * ToString. Stabilize them before reusing the ordinary string method lowering,
 * so a boxed nullish receiver or a coercion hook cannot reorder effects. */
function lowerDynamicStringPrototypeCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  methodAccess: ts.PropertyAccessExpression,
  receiver: IrExpr,
  method: string,
): IrExpr | null {
  const loc = locOf(call);
  const receiverLocal = lowerer.declareHiddenLocal("%stringCallReceiver", receiver.type);
  const stmts: IrStmt[] = [{ kind: "varDecl", localId: receiverLocal.id, init: receiver, loc }];
  const receiverRef = varRef(receiverLocal.id, receiver.type, loc);
  const converted: IrExpr = {
    kind: "ternary",
    cond: { kind: "dynTest", test: "nullish", value: receiverRef, type: BOOL, loc },
    then: nodeThrowExpr(1, "", `String.prototype.${method} called on null or undefined`, STRING, loc),
    else_: { kind: "libCall", fn: "dyn.toStringCoerce", args: [receiverRef], type: STRING, loc },
    type: STRING, loc,
  };
  const overrides: { node: ts.Expression; previous: IrExpr | undefined }[] = [];
  try {
    for (const node of call.arguments.slice(1)) {
      const undefinedValue = lowerStaticallyUndefinedArgument(lowerer, node);
      const value = undefinedValue ?? lowerer.lowerExpr(node);
      let ref: IrExpr;
      if (undefinedValue || isUnitType(value.type) || value.type.kind === "void") {
        stmts.push({ kind: "exprStmt", expr: value, loc: value.loc });
        const nullUnit = !undefinedValue && value.type.kind === "nullT";
        ref = { kind: "unitLit", unit: nullUnit ? "null" : "undefined", type: nullUnit ? value.type : UNDEFINED_T, loc: value.loc };
      } else {
        const local = lowerer.declareHiddenLocal("%stringCallArg", value.type);
        stmts.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
        ref = varRef(local.id, value.type, value.loc);
      }
      overrides.push({ node, previous: lowerer.chainRecvByNode.get(node) });
      lowerer.chainRecvByNode.set(node, ref);
    }
    const result = lowerStringMethodCallWithOptionalArgs(lowerer, call, methodAccess, () => converted, call.arguments.slice(1));
    return result ? { kind: "seqExpr", stmts, result, type: result.type, loc } : null;
  } finally {
    for (const override of overrides) {
      if (override.previous) lowerer.chainRecvByNode.set(override.node, override.previous);
      else lowerer.chainRecvByNode.delete(override.node);
    }
  }
}

function lowerStringPrototypeCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  if (access.name.text !== "call" || !ts.isPropertyAccessExpression(access.expression)) return null;
  const methodAccess = access.expression;
  const prototypeAccess = methodAccess.expression;
  if (!ts.isPropertyAccessExpression(prototypeAccess) || prototypeAccess.name.text !== "prototype" ||
      !ts.isIdentifier(prototypeAccess.expression) || prototypeAccess.expression.text !== "String" ||
      (!Object.hasOwn(STR_METHODS, methodAccess.name.text) && !STRING_INDEX_METHODS.has(methodAccess.name.text)) ||
      !lowerer.isStdlibMember(methodAccess)) return null;
  if (call.arguments.some(ts.isSpreadElement)) return null;
  const entry = STR_METHODS[methodAccess.name.text];
  const indexMethod = STRING_INDEX_METHODS.has(methodAccess.name.text) ? methodAccess.name.text as "at" | "codePointAt" : null;
  const resultType = indexMethod ? lowerer.withUndefinedArmOf(indexMethod === "at" ? STRING : F64) : entry?.result;
  if (!resultType) return null;
  const method = methodAccess.name.text === "trimStart" ? "trimLeft" :
    methodAccess.name.text === "trimEnd" ? "trimRight" : methodAccess.name.text;
  const loc = locOf(call);
  const nullishError = nodeThrowExpr(1, "", `String.prototype.${method} called on null or undefined`, resultType, loc);
  const receiverNode = call.arguments[0];
  if (!receiverNode) return nullishError;
  // Receiver coercion runs after .call has evaluated its arguments; keep
  // contextual wrapper lowering on forms without later method arguments.
  const immediateWrapper = entry?.maxArgs === 0 && call.arguments.length === 1
    ? immediatePrimitiveWrapperToString(lowerer, receiverNode) : null;
  const receiverValue = immediateWrapper ?? lowerer.lowerExpr(receiverNode);
  const receiverType = receiverValue.type;
  const nullish = isUnitType(receiverType) || receiverType.kind === "void" ||
    (receiverType.kind === "union" && (lowerer.unions.get(receiverType.unionId)?.arms.every((arm) =>
      isUnitType(arm) || arm.kind === "void") ?? false));
  if (nullish) {
    const values = [receiverValue, ...call.arguments.slice(1).map((arg) => lowerer.lowerExpr(arg))];
    return {
      kind: "seqExpr",
      stmts: values.filter((value) => !isSafeToDiscard(value)).map((value) => ({ kind: "exprStmt", expr: value, loc: value.loc })),
      result: nullishError,
      type: resultType,
      loc,
    };
  }
  if (receiverType.kind === "dyn") {
    return lowerDynamicStringPrototypeCall(lowerer, call, methodAccess, receiverValue, method);
  }
  const padding = entry?.method === "padStart" || entry?.method === "padEnd";
  const scalar = receiverType.kind === "string" || receiverType.kind === "f64" ||
    receiverType.kind === "bool" || receiverType.kind === "bigint" ||
    (receiverType.kind === "union" && (lowerer.unions.get(receiverType.unionId)?.arms.every((arm) =>
      arm.kind === "string" || arm.kind === "f64" || arm.kind === "bool" || arm.kind === "bigint") ?? false));
  // Other methods convert object receivers before lowering their arguments;
  // padding uses a helper that delays conversion until every argument is ready.
  const objectWithoutMethodArgs = entry?.maxArgs === 0 && call.arguments.length === 1 &&
    (receiverType.kind === "record" || receiverType.kind === "array" || receiverType.kind === "object");
  if (padding && !scalar && lowerer.dynConvertible(receiverType)) {
    return lowerStringPaddingCall(lowerer, call, entry.method as "padStart" | "padEnd",
      lowerer.coerceToExpected(receiverValue, DYN), receiverNode, call.arguments.slice(1));
  }
  if (!scalar && !objectWithoutMethodArgs) {
    lowerer.noLowering(`String.prototype.${methodAccess.name.text}.call with ${lowerer.fmt(receiverType)} receivers`, call);
  }
  if (indexMethod) return lowerStringIndexCall(lowerer, call, indexMethod, receiverValue, receiverNode, call.arguments.slice(1));
  if (!entry) return null;
  if (padding) {
    return lowerStringPaddingCall(lowerer, call, entry.method as "padStart" | "padEnd", receiverValue, receiverNode, call.arguments.slice(1));
  }
  if (entry.method === "split") {
    return lowerStringSplitCall(lowerer, call, receiverValue, receiverNode, call.arguments.slice(1));
  }
  const receiver = lowerer.ensureString(receiverValue, receiverNode);
  return lowerStringMethodCallWithOptionalArgs(lowerer, call, methodAccess, () => receiver, call.arguments.slice(1));
}

function lowerScalarUnionNumber(lowerer: Lowerer, arg: IrExpr, node: ts.Expression, loc: SrcLoc): IrExpr | null {
  if (arg.type.kind !== "union" || !lowerer.unions.get(arg.type.unionId)?.arms.every(
    (arm) => arm.kind === "f64" || arm.kind === "string" || arm.kind === "bool" || isUnitType(arm)
  )) return null;
  const key = `number.scalar:${arg.type.unionId}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%number.scalar", key);
    lowerer.widthHelpers.set(key, helper);
    const value = varRef("value.0", arg.type, loc);
    const nan: IrExpr = {
      kind: "bin", op: "/", left: { kind: "numLit", value: 0, type: F64, loc },
      right: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc,
    };
    lowerer.liftedFns.push({
      name: helper,
      params: [{ localId: "value.0", name: "value", type: arg.type }],
      returnType: F64,
      locals: [{ id: "value.0", name: "value", type: arg.type, mutable: false }],
      body: [{ kind: "return", value: positionNumber(lowerer, value, nan, node, "Number argument"), loc }],
      loc,
    });
  }
  return { kind: "call", callee: helper, args: [arg], type: F64, loc };
}

function lowerOptionalStringNumber(
  lowerer: Lowerer,
  arg: IrExpr,
  loc: SrcLoc,
  fn: "num.fromString" | "num.parseFloat" = "num.fromString",
  label = "number",
): IrExpr | null {
  if (arg.type.kind !== "union") return null;
  const def = lowerer.unions.get(arg.type.unionId);
  if (!def || def.arms.length !== 2) return null;
  const stringTag = lowerer.armTag(arg.type.unionId, STRING);
  const undefinedTag = lowerer.armTag(arg.type.unionId, UNDEFINED_T);
  if (stringTag < 0 || undefinedTag < 0) return null;
  const key = `${label}.optionalString:${arg.type.unionId}`;
  let helper = lowerer.widthHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, `%${label}.optionalString`, key);
    lowerer.widthHelpers.set(key, helper);
    const value = varRef("value.0", arg.type, loc);
    lowerer.liftedFns.push({
      name: helper,
      params: [{ localId: "value.0", name: "value", type: arg.type }],
      returnType: F64,
      locals: [{ id: "value.0", name: "value", type: arg.type, mutable: false }],
      body: [
        {
          kind: "if",
          cond: { kind: "unionIsTag", unionId: arg.type.unionId, tag: undefinedTag, negated: false, value, type: BOOL, loc },
          then: [{ kind: "return", value: { kind: "bin", op: "/", left: { kind: "numLit", value: 0, type: F64, loc }, right: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc }, loc }],
          else_: null,
          loc,
        },
        {
          kind: "return",
          value: {
            kind: "libCall",
            fn,
            args: [{ kind: "unionNarrow", unionId: arg.type.unionId, tag: stringTag, value, type: STRING, loc }],
            type: F64,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
  }
  return { kind: "call", callee: helper, args: [arg], type: F64, loc };
}

/** The RUNTIME-ARITY spread call — `f(...args)`, the rest-forwarding idiom
   * (`const f = (...args) => from(...args)`): a spread whose length is a
   * runtime fact has no home in the compile-time completion, so the call
   * rides a dynamic boundary instead. Two lanes, picked by the spread
   * source's tier:
   *
   * - CHECKED-DYNAMIC (dyn spread sources — a JS rest binding, a dyn
   *   value): box the callee (dynFrom; a dyn callee is already boxed),
   *   convert every argument into dyn, and emit the spread-marked dynCall
   *   — the emitters build one fresh dyn argument array (spreads flatten
   *   left-to-right, non-iterables throw V8's TypeError) and apply through
   *   it; the boxed thunk delivers JS arity exactly. Result dyn, checked
   *   per use like every any-origin value.
   * - ISLAND (a jsval spread source — the --dynamic rest binding is the
   *   engine's own arguments array): marshal the callee in and emit jsOp
   *   callSpread — the prelude helper's REAL `f(...pre, ...s)`, so
   *   iterator protocols and the not-iterable TypeError are the engine's
   *   own. One trailing spread after the fixed arguments is the modeled
   *   shape (exactly the forwarding idiom).
   *
   * Answers null when neither lane fits (typed .ts spreads keep
   * completeArgs' rest packing and its fences). JS sources only — the
   * same guard as the over-arity dynCall precedent. */
  export function lowerSpreadArgsCall(lowerer: Lowerer, expr: ts.CallExpression, callee: IrExpr, loc: SrcLoc): IrExpr | null {
    // (A TypeScript call through a dyn callee on the native-dyn browser target takes the same lane: `createElement(type, props, ...children)`.)
    // (And a TypeScript call through a function typed with an untyped rest, `listener(event, ...args)` with `...args: any[]`.)
    const untypedRest = callee.type.kind === "func" && callee.type.rest === true && callee.type.restAbi === undefined;
    if (!isJsSourceFile(expr.getSourceFile()) && !((callee.type.kind === "dyn" || untypedRest) && browserTarget() && nativeDyn())) return null;
    if (!expr.arguments.some((a) => ts.isSpreadElement(a))) return null;
    if (callee.type.kind !== "dyn" && callee.type.kind !== "func" && callee.type.kind !== "jsval") return null;
    const calleeName =
      ts.isPropertyAccessExpression(expr.expression) || ts.isElementAccessExpression(expr.expression)
        ? expr.expression.getText()
        : ts.isIdentifier(expr.expression)
          ? expr.expression.text
          : "value";
    // Lower every argument ONCE, in source order (the IR nests them in
    // exactly this order, so runtime evaluation order is JS's).
    const parts = expr.arguments.map((a) =>
      ts.isSpreadElement(a)
        ? { spreadOf: a.expression, node: null, v: lowerer.lowerExpr(a.expression) }
        : { spreadOf: null, node: a as ts.Expression, v: lowerer.lowerExpr(a) },
    );
    // Native host: the engine cannot iterate (or call) a compiled value, so island-typed spread sources and callees take the compiled
    // lane below: held as checked-dynamic values, drained by the compiled iteration protocol.
    if (hostHandlesEnabled() && nativeDyn()) {
      for (const p of parts) if (p.spreadOf !== null && p.v.type.kind === "jsval") p.v = lowerer.coerceToExpected(p.v, DYN);
      if (callee.type.kind === "jsval" && parts.some((p) => p.spreadOf !== null)) callee = lowerer.coerceToExpected(callee, DYN);
    }
    const spreadParts = parts.filter((p) => p.spreadOf !== null);
    const getR = (id: string) => lowerer.shapes.get(id);
    const getU = (id: string) => lowerer.unions.get(id);
    const anyJsvalSpread = spreadParts.some((p) => p.v.type.kind === "jsval");
    // Web host: a dynamic callee (a compiled npm function, `createElement(type, props, ...children)`) spread a page
    // array: the page spreads it (the island lane below), calling the compiled function through its page wrapper.
    if (anyJsvalSpread && callee.type.kind === "dyn" && browserTarget() && nativeDyn() && !hostHandlesEnabled()) {
      callee = lowerer.coerceToExpected(callee, JSVAL);
    }
    // Web host: a page function (`callbackRef.current?.(...args)`, a ref React holds) spread a compiled array (the
    // forwarder's rest parameter): the page's function is a dynamic value, called with the spread's elements.
    if (!anyJsvalSpread && callee.type.kind === "jsval" && browserTarget() && nativeDyn() && spreadParts.length > 0 &&
        spreadParts.every((p) => p.v.type.kind === "dyn" || dynHoldable(p.v.type, getR, getU))) {
      callee = lowerer.coerceToExpected(callee, DYN);
    }
    if (
      !anyJsvalSpread &&
      (callee.type.kind === "dyn" || (callee.type.kind === "func" && canBoxFuncIntoDyn(callee.type, getR, getU))) &&
      spreadParts.every((p) => p.v.type.kind === "dyn" || dynHoldable(p.v.type, getR, getU))
    ) {
      const args: IrExpr[] = [];
      const spreads: { arg: number; what: string }[] = [];
      for (const p of parts) {
        if (p.spreadOf !== null) {
          // The spelling rides along for V8's nullish spread-call
          // TypeError ("v is not iterable (cannot read property ...)").
          spreads.push({ arg: args.length, what: p.spreadOf.getText() });
          args.push(checkedIterableSpread(lowerer, p.v, p.spreadOf.getText(), loc));
        } else {
          args.push(lowerer.coerceInto(p.node!, p.v, DYN));
        }
      }
      const boxed = callee.type.kind === "dyn" ? callee : lowerer.coerceInto(expr.expression, callee, DYN);
      return { kind: "dynCall", callee: boxed, calleeName, args, spreads, type: DYN, loc };
    }
    if (
      spreadParts.length > 0 &&
      (spreadParts.every((p) => p.v.type.kind === "jsval") || callee.type.kind === "func" && callee.type.restAbi === "jsval") &&
      (callee.type.kind === "jsval" || callee.type.kind === "func")
    ) {
      if (spreadParts.length !== 1 || parts[parts.length - 1]!.spreadOf === null) {
        lowerer.unsupported(
          "SC1090",
          expr,
          "spread arguments before positional arguments in island calls (one trailing spread after the fixed arguments is the supported form)",
        );
      }
      const f = lowerer.coerceInto(expr.expression, callee, JSVAL);
      const pre: IrExpr[] = parts
        .slice(0, -1)
        .map((p) => lowerer.coerceInto(p.node!, p.v, JSVAL));
      const preArr: IrExpr = { kind: "jsOp", op: "arrLit", args: pre, type: JSVAL, loc };
      const last = parts[parts.length - 1]!;
      // The spelling rides in `name` for V8's nullish spread-call
      // TypeError ("v is not iterable (cannot read property ...)").
      return { kind: "jsOp", op: "callSpread", name: last.spreadOf!.getText(), spreadName: last.spreadOf!.getText(), args: [f, preArr, lowerer.coerceInto(last.spreadOf!, last.v, JSVAL)], type: JSVAL, loc };
    }
    // No lane fits (a spread source outside both tiers, a callee neither
    // boxable nor marshalable, mixed dyn/jsval spreads): fence HERE — the
    // arguments are already lowered, and falling back to the historical
    // per-site fences would lower them a second time (duplicate lambda
    // lifts, duplicated diagnostics).
    lowerer.unsupported("SC1090", expr, "spread arguments");
  }

/** True when a spread argument lands where the compile-time completion
   * cannot take it — a FIXED parameter position, or a dynamic rest slot
   * (dynRest/islandRest, whose packs are built per-argument): the shapes
   * the runtime-arity lane (lowerSpreadArgsCall) serves. Typed `rest`
   * slots keep completeArgs' same-element spread packing. */
  function spreadNeedsRuntimeArity(
    lowerer: Lowerer,
    shapes: readonly ParamShape[],
    argNodes: readonly ts.Expression[],
  ): boolean {
    const restAt = shapes.findIndex((s) => s.mode === "rest" || s.mode === "dynRest" || s.mode === "islandRest");
    let position = 0;
    for (const arg of argNodes) {
      if (ts.isSpreadElement(arg)) {
        const tuple = fixedTupleSpreadInfo(lowerer, arg.expression);
        if (tuple) {
          position += tuple.fields.length;
          continue;
        }
        if (restAt < 0 || position < restAt || shapes[restAt]!.mode !== "rest") {
          return !canCompleteRuntimeSpread(lowerer, shapes);
        }
      }
      position++;
    }
    return false;
  }

  function canCompleteRuntimeSpread(lowerer: Lowerer, shapes: readonly ParamShape[]): boolean {
    return shapes.length > 0 && shapes.every((shape) => shape.mode !== "islandRest" && shape.callDefault === undefined &&
      canDynCheckTo(shape.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)));
  }

/** METHOD calls on dyn receivers (`pkg.name.replace(...)`, `rawName.split`,
 * `ws.packages.filter(...)` — JSON.parse-derived values): validate the
 * receiver's dyn kind, extract, and ride the STATIC method machinery — the
 * dyn boundary's trust-but-verify stance extended to receivers. The
 * receiver-kind mismatch throws V8's own catchable TypeErrors (nullish:
 * "Cannot read properties of undefined (reading 'replace')"; other kinds:
 * "pkg.name.replace is not a function") — though BEFORE the arguments
 * evaluate, where JS evaluates them first for the non-nullish case
 * (SEMANTICS.md). String methods ride the string/regex intrinsic tables
 * through a validated-string receiver; `.filter` runs the predicate over
 * the dyn array and validated-extracts the survivors into the element type
 * the checker committed the result to. Null when the receiver isn't a dyn
 * value or the method isn't claimable (the method-call fence stays). */
  function lowerDynReceiverMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.chainBlocked(call, access)) return null;
    // worker_threads' parentPort, imported by name, is the stdlib export's
    // binding but its value is this thread's runtime port handle.
    const workerPort = ts.isIdentifier(access.expression) && lowerer.workerTargets.length > 0 &&
      lowerer.builtinImportOf(access.expression)?.module === "worker_threads";
    if (stdlibGlobalNameOf(lowerer, access.expression) !== null && !workerPort) return null;
    // Only checker-untyped receivers: `any`/`unknown`, or the `any[]` an
    // Array.isArray guard narrows them to (the value is STILL the checked-dynamic tree
    // array — scalar narrowings bridge through maybeNarrow's dynCheck and
    // take the ordinary typed paths, but there is no static home for an
    // any-elemented array). Typed receivers keep their own lowerings.
    const recvTs = lowerer.typeOf(access.expression);
    const recvSymbol = recvTs.getSymbol();
    if (recvSymbol && ["MapIterator", "SetIterator"].includes(recvSymbol.name) &&
        lowerer.isStdlibSymbol(recvSymbol) &&
        ["map", "filter", "take", "drop", "flatMap", "toArray", "forEach", "reduce", "some", "every", "find"].includes(access.name.text) &&
        lowerer.isStdlibMember(access)) {
      lowerer.noLowering(`collection iterator .${access.name.text}()`, call,
        "stored Map/Set iterators support .next() and iteration; iterator helper methods have no lowering");
    }
    const arrayReceiver = lowerer.checker.isArrayType(recvTs);
    const anyArray =
      arrayReceiver &&
      ((lowerer.checker.getTypeArguments(recvTs as ts.TypeReference)[0]?.flags ?? 0) &
        (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
    const checkerUntyped =
      (recvTs.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 || anyArray;
    let recv: IrExpr;
    if (checkerUntyped) {
      recv = callableBaseInstanceAsDyn(lowerer, access.expression, lowerer.lowerExpr(access.expression));
    } else {
      // A checker-TYPED spelling whose VALUE is still checked-dynamic (an
      // evolving `let h = {}` object flowing back out of a JS helper —
      // tsc types the return by the evolved shape, the binding lowered
      // dyn): probe the lowering and claim exactly the dyn results.
      const probed = tryLowerExpression(lowerer, access.expression);
      if (probed !== null) lowerer.noteProbedReceiver(access.expression, probed);
      if (probed?.type.kind === "func" && stdlibGlobalNameOf(lowerer, access.expression) === null &&
          !["call", "apply", "bind", "toString", "valueOf", "constructor"].includes(access.name.text) &&
          canBoxFuncIntoDyn(probed.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
        const loc = locOf(call);
        const fnName = jsFuncNameOf(access.expression, lowerer);
        const boxed: IrExpr = { kind: "dynFrom", value: probed, type: DYN, loc, ...(fnName !== null ? { fnName } : {}) };
        const local = lowerer.declareHiddenLocal("%callableReceiver", DYN);
        const receiver: IrExpr = { kind: "varRef", localId: local.id, type: DYN, loc };
        const member: IrExpr = {
          kind: "dynKeyGet", value: receiver,
          key: { kind: "strLit", value: access.name.text, type: STRING, loc }, type: DYN, loc,
        };
        if (call.arguments.some(ts.isSpreadElement)) {
          lowerer.unsupported("SC1090", call, "spread arguments in callable property calls");
        }
        return {
          kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: boxed, loc }],
          result: { kind: "dynCall", callee: member, receiver, calleeName: access.getText(),
            args: dynCallArgs(lowerer, call), type: DYN, loc }, type: DYN, loc,
        };
      }
      if (probed?.type.kind === "classval") {
        const info = lowerer.classes.get(probed.type.className);
        if (info) return lowerStaticMethodCall(lowerer, call, access);
      }
      if (probed?.type.kind === "union" && isJsSourceFile(call.getSourceFile()) &&
          lowerer.unions.get(probed.type.unionId)?.arms.every((arm) =>
            isUnitType(arm) || arm.kind === "object" || arm.kind === "record" || arm.kind === "func") && lowerer.dynConvertible(probed.type)) {
        recv = lowerer.coerceToExpected(probed, DYN);
      } else if (probed?.type.kind === "union" && isJsSourceFile(call.getSourceFile()) && nativeDyn() && lowerer.dynConvertible(probed.type) &&
          lowerer.checker.getPropertyOfType(lowerer.checker.getNonNullableType(recvTs), access.name.text) === undefined) {
        // A value of several kinds with a method only some have (`row[1].toLowerCase()` over `[1, "a"]`): the kind it holds decides.
        recv = lowerer.coerceToExpected(probed, DYN);
      } else {
        if (probed?.type.kind !== "dyn") return null;
        recv = probed;
      }
    }
    // A factory may return a constructor more precise than its inferred
    // checker result. Runtime static members live on that constructor.
    if (recv.type.kind === "classval") {
      const info = lowerer.classes.get(recv.type.className);
      if (info) return lowerStaticMethodCall(lowerer, call, access);
    }
    // A checker-`any` receiver that already lowered to a real STRING (the
    // chained form — `cfg.host.trim().toLowerCase()`, where the first step
    // extracted): no validation needed, ride the string tables directly.
    if (recv.type.kind === "union" && lowerer.stripUndefinedArm(recv.type).kind === "string") {
      const present = lowerer.runtimeOptionalPropertyReceiver(access.expression, recv, STRING, access.name.text);
      if (present) recv = present;
    }
    if (recv.type.kind === "string") {
      return lowerRegexMethodCall(lowerer, call, access, () => recv) ?? lowerStringMethodCall(lowerer, call, access, () => recv);
    }
    if (recv.type.kind !== "dyn") return null;
    if (access.name.text === "normalize" && call.arguments.length <= 1 && !call.arguments.some(ts.isSpreadElement)) {
      const loc = locOf(call);
      const hasArgument = call.arguments.length === 1;
      const name = `%dyn.string.normalize:${hasArgument ? 1 : 0}`;
      if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
        const value = varRef("receiver", DYN, loc);
        const argument = varRef("form", DYN, loc);
        const form: IrExpr = { kind: "ternary", cond: { kind: "dynTest", value: argument, test: "undefined", type: BOOL, loc },
          then: { kind: "strLit", value: "NFC", type: STRING, loc },
          else_: { kind: "libCall", fn: "dyn.toStringCoerce", args: [argument], type: STRING, loc }, type: STRING, loc };
        const result: IrExpr = { kind: "strIntrinsic", method: "normalize", receiver: { kind: "dynCheck", value, type: STRING, loc }, args: [form], type: STRING, loc };
        lowerer.liftedFns.push({ name, params: [{ localId: "receiver", name: "receiver", type: DYN }, { localId: "form", name: "form", type: DYN }],
          locals: [{ id: "receiver", name: "receiver", type: DYN, mutable: false }, { id: "form", name: "form", type: DYN, mutable: false }], returnType: DYN, loc,
          body: [{ kind: "if", cond: { kind: "dynTest", value, test: "string", type: BOOL, loc }, then: [
            { kind: "return", value: { kind: "dynFrom", value: result, type: DYN, loc }, loc },
          ], else_: null, loc }, { kind: "return", value: { kind: "dynInvoke", recv: value, method: "normalize", calleeName: access.getText(), args: hasArgument ? [argument] : [], type: DYN, loc }, loc }] });
      }
      return { kind: "call", callee: name, args: [recv, call.arguments[0] ? lowerer.lowerExprExpecting(call.arguments[0], DYN) : dynUndefinedExpr(loc)], type: DYN, loc };
    }
    if (lowerer.mapTypeOf(recvTs)?.kind === "classval") {
      return lowerStaticMethodCall(lowerer, call, access);
    }
    const ownCallable = !checkerUntyped && (() => {
      const prop = lowerer.checker.getPropertyOfType(recvTs, access.name.text);
      if (prop === undefined) return false;
      // getPropertyOfType includes inherited Object.prototype members.
      // Those are not stored members of a checked-dynamic object, so
      // dynKeyGet cannot stand in for JavaScript's prototype lookup. Only
      // an authored declaration can justify the own-member path.
      const authored = lowerer.checker.declarationsOf(prop).some(
        (decl) => !lowerer.isStdlibFile(decl.getSourceFile()),
      );
      return authored && lowerer.checker.getCallSignatures(lowerer.checker.getTypeOfSymbol(prop)).length > 0;
    })();
    // Typed-destination filter first (validated extraction into a real
    // T[]); an untyped destination falls through to the runtime dispatch
    // below (the survivors stay dyn values).
    if (access.name.text === "filter") {
      const extracted = lowerDynArrayFilterCall(lowerer, call, access, recv);
      if (extracted) return extracted;
    }
    if (access.name.text === "flatMap") return lowerDynArrayFlatMapCall(lowerer, call, access, recv);
    // String methods claim only names NO other dyn-representable kind's
    // prototype declares (Array carries includes/indexOf/slice too): for
    // these, "the receiver is a string, or the call throws V8's TypeError"
    // IS Node's semantics for every possible dyn value. Shared names would
    // need a receiver-kind dispatch — they keep the fence.
    // Native dyn: a program class or object may declare the same method
    // name (a schema builder's trim()); the call then dispatches on the
    // receiver at run time like any other method.
    if (DYN_STRING_ONLY_METHODS.has(access.name.text) && !ownCallable &&
        !(nativeDyn() && programDeclaresMethod(lowerer, access.name.text))) {
      const checked = (): IrExpr => dynStringReceiver(lowerer, recv, access);
      return lowerRegexMethodCall(lowerer, call, access, checked) ?? lowerStringMethodCall(lowerer, call, access, checked);
    }
    // The argument is a radix for bigint and an encoding for Buffer.
    // Preserve its runtime value so receiver dispatch can choose correctly.
    if (access.name.text === "toString" && call.arguments.length <= 1) {
      const argument = call.arguments[0];
      // Native dyn JavaScript: an ordinary method call. The receiver's own
      // or inherited toString may be the program's (an expando, a class
      // method), returning whatever it returns; builtin receivers dispatch
      // by kind as dyn.toString does.
      if (nativeDyn() && isJsSourceFile(call.getSourceFile())) {
        return { kind: "dynInvoke", recv, method: "toString", calleeName: access.getText(),
          args: argument ? [lowerer.lowerExprExpecting(argument, DYN)] : [], type: DYN, loc: locOf(call) };
      }
      return {
        kind: "libCall", fn: "dyn.toString", args: [
          recv,
          argument ? lowerer.lowerExprExpecting(argument, DYN)
            : dynUndefinedExpr(locOf(call)),
          { kind: "strLit", value: access.getText(), type: STRING, loc: locOf(call) },
        ], type: STRING, loc: locOf(call),
      };
    }
    // SHARED prototype names with a runtime dispatch (scr_dyn_invoke):
    // push/slice/join/forEach/map/apply/... dispatch on the receiver's
    // RUNTIME kind — the honest answer for names more than one dyn-
    // representable prototype declares (test/common's mustCall internals:
    // mustCallChecks.push(context), failed.forEach(fn), fn.apply(this,
    // args)). Implemented (kind, name) pairs run JS-exact; real-but-
    // unimplemented methods throw a LOUD not-supported Error; names the
    // kind's prototype lacks throw Node's "x.y is not a function"; OBJ
    // receivers call the own member.
    // A stored callback must be read before argument effects, and called
    // with the original receiver rather than a materialized property view.
    const callbackProperty = (() => {
      const prop = lowerer.checker.getPropertyOfType(recvTs, access.name.text);
      const mapped = lowerer.mapTypeOf(recvTs);
      if (mapped?.kind === "union" && lowerer.unions.get(mapped.unionId)?.arms.every((arm) =>
          arm.kind === "object" && lowerer.classes.get(arm.className)?.fields.has(access.name.text))) return true;
      return prop !== undefined && lowerer.checker.declarationsOf(prop).some((decl) =>
        ts.isPropertyDeclaration(decl) || ts.isPropertySignature(decl));
    })();
    const dispatched = callbackProperty ? null : lowerDynDispatchMethodCall(lowerer, call, access, recv, arrayReceiver);
    if (dispatched) return dispatched;
    // Names NO dyn-representable prototype declares: the member can only
    // be an OWN property, so "read the member, call it" IS Node's
    // semantics for every possible dyn value — `handlers.onDone(x)` on a
    // checked-dynamic object calls the stored function (dynKeyGet answers
    // the member or undefined; dynCall throws Node's exact catchable
    // "handlers.onDone is not a function" on a non-function). Prototype
    // names (map/join/hasOwnProperty/call/...) keep the fence: on a real
    // dyn array/string/object Node would run the METHOD, which no stored
    // member models. Order note: JS reads the callee before evaluating
    // arguments — dynKeyGet's undefined-receiver TypeError fires first,
    // exactly Node.
    // A checker-typed object whose represented value remains dyn still
    // has an authored own-member contract. Let that member win even when
    // its name overlaps a primitive prototype (`colors.bold(...)`): the
    // source value was compiled from that object shape, while genuinely
    // untyped/any receivers retain the runtime-kind ambiguity and fence.
    if (DYN_PROTO_METHOD_NAMES.has(access.name.text) && !ownCallable) return null;
    // Optional forms (`obj.cb?.()`, `obj?.cb()`) belong to the chain
    // machinery's short-circuit semantics — not modeled here yet.
    if (call.questionDotToken || access.questionDotToken) return null;
    const loc = locOf(call);
    const receiverLocal = lowerer.declareHiddenLocal("%dynCallReceiver", DYN);
    const receiver: IrExpr = { kind: "varRef", localId: receiverLocal.id, type: DYN, loc };
    const member: IrExpr = {
      kind: "dynKeyGet",
      key: { kind: "strLit", value: access.name.text, type: STRING, loc: locOf(access) },
      value: receiver,
      type: DYN,
      loc: locOf(access),
    };
    const calleeLocal = lowerer.declareHiddenLocal("%dynCallCallee", DYN);
    const callee = varRef(calleeLocal.id, DYN, loc);
    const stmts: IrStmt[] = [
      { kind: "varDecl", localId: receiverLocal.id, init: recv, loc },
      { kind: "varDecl", localId: calleeLocal.id, init: member, loc },
    ];
    if (call.arguments.some(ts.isSpreadElement)) {
      const spread = lowerSpreadArgsCall(lowerer, call, callee, loc);
      if (spread?.kind === "dynCall") return { kind: "seqExpr",
        stmts,
        result: { ...spread, receiver }, type: DYN, loc };
      lowerer.unsupported("SC1090", call, "spread arguments in calls through 'unknown' values");
    }
    const args = dynCallArgs(lowerer, call);
    return {
      kind: "seqExpr", stmts,
      result: { kind: "dynCall", callee, receiver, calleeName: access.getText(), args, type: DYN, loc }, type: DYN, loc,
    };
  }

/** Prototype method names of the checked-dynamic tree-representable kinds (String, Array,
 * Object, Function, Number prototypes): a dyn receiver call on one of
 * these could be a REAL method on a real value, which a stored-member
 * read would silently mis-answer — they keep the fence. Everything else
 * is own-property-or-throw for every dyn value (the honest dynCall). */
const DYN_PROTO_METHOD_NAMES = new Set([
  // Object.prototype
  "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "toString", "valueOf",
  // Function.prototype
  "apply", "bind", "call",
  // Array.prototype (less the dyn-claimed filter/flatMap — still listed:
  // the claim above runs first)
  "at", "concat", "copyWithin", "entries", "every", "fill", "filter", "find", "findIndex", "findLast", "findLastIndex", "flat", "flatMap", "forEach", "includes", "indexOf", "join", "keys", "lastIndexOf", "map", "pop", "push", "reduce", "reduceRight", "reverse", "shift", "slice", "some", "sort", "splice", "toReversed", "toSorted", "toSpliced", "unshift", "values", "with",
  // String.prototype (the shared-name remainder — the string-only set
  // was claimed above)
  "anchor", "big", "blink", "bold", "codePointAt", "fixed", "fontcolor", "fontsize", "isWellFormed", "italics", "link", "localeCompare", "normalize", "small", "strike", "sub", "sup", "toLocaleLowerCase", "toLocaleUpperCase", "toWellFormed",
  // Number.prototype
  "toExponential", "toFixed", "toPrecision",
]);

/** The SHARED prototype names scr_dyn_invoke dispatches at runtime (the
 * subset of DYN_PROTO_METHOD_NAMES with a receiver-kind dispatch): the
 * runtime runs the real method for the receiver's kind, throws Node's
 * is-not-a-function where the kind's prototype lacks the name, and
 * fences LOUDLY on real-but-unimplemented pairs. */
const DYN_DISPATCH_METHODS = new Set([
  "toFixed", "toExponential",
  "segment", "containing", "resolvedOptions", "test", "exec",
  "apply", "bind", "call",
  "push", "pop", "shift", "unshift", "slice", "at",
  "indexOf", "lastIndexOf", "includes", "join", "concat", "reverse", "sort",
  "forEach", "map", "filter", "some", "every", "find", "findIndex", "flat",
  // The native-handle receiver surface (SCR_DYN_HANDLE — req/res/socket
  // boxed through the checked-dynamic boundary): these names dispatch on
  // the runtime kind so a boxed IncomingMessage/ServerResponse/Socket
  // routes onto the same entry points the static lowerings use (modeled
  // members) or the loud not-supported ladder (real-but-unmodeled ones).
  // On every other dyn kind they answer exactly what the stored-member
  // path answered (OBJ own members call; the rest throw Node's
  // is-not-a-function).
  "on", "once", "addListener", "removeListener", "off", "removeAllListeners",
  "emit", "prependListener", "prependOnceListener", "listeners", "listenerCount",
  "write", "end", "destroy", "pipe", "unpipe", "resume", "pause",
  "setEncoding", "setDefaultEncoding", "setTimeout", "read", "isPaused",
  "writeHead", "setHeader", "getHeader", "hasHeader", "removeHeader",
  "getHeaders", "getHeaderNames", "appendHeader", "flushHeaders",
  "add", "append", "delete", "get", "getSetCookie", "has", "set", "clear", "keys", "values", "entries", "next",
  "writeContinue", "writeEarlyHints", "cork", "uncork", "addTrailers",
  "ref", "unref", "address", "setNoDelay", "setKeepAlive", "connect",
  "resetAndDestroy", "destroySoon",
  // The Agent handle's own member (no other dyn prototype declares it,
  // so the remainder keeps the stored-member answers).
  "getName",
  // The netServer half of the handle surface (`let server; server =
  // createServer(...)` — the handle lives in a dyn binding whose
  // closures the checker cannot narrow): listen/close dispatch onto the
  // server ops; no other dyn prototype declares either name, so the
  // remainder keeps the stored-member answers.
  "listen", "close",
  // The native WHATWG readable-stream and AbortSignal handles used by
  // static fetch. These route through SCR_DYN_HANDLE dispatch just like
  // the http/net names above.
  "getReader", "cancel", "releaseLock", "enqueue", "error",
  "throwIfAborted", "addEventListener", "removeEventListener",
  "dispatchEvent",
  "preventDefault", "stopPropagation", "stopImmediatePropagation",
  "composedPath",
  "json", "text", "bytes", "arrayBuffer",
  // Promise.prototype (SCR_DYN_PROMISE receivers): the reaction trio
  // rides the fiber machinery (scr_dyn_promise_then); on every other dyn
  // kind then/catch/finally answer the stored-member path (OBJ own
  // members call, the rest throw Node's is-not-a-function).
  "then", "catch", "finally",
  // The h2 session/stream half (SCR_DYNH_H2_SESSION/STREAM — boxed
  // through a mustCall-wrapped listener's parameter): request/respond
  // and the stream/session methods dispatch onto the http2 ops. Names
  // shared with the http/net surface (write/end/close/on/...) are
  // already above; these are the h2-only additions.
  "respond", "respondWithFile", "respondWithFD", "pushStream",
  "request", "sendTrailers", "priority", "settings", "goaway", "ping",
  "additionalHeaders", "altsvc", "origin",
]);

export function lowerDynDispatchMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  recv: IrExpr,
  arrayReceiver: boolean,
): IrExpr | null {
  const method = access.name.text;
  // (WebGPU's mapping methods are one call on the page object: the host writes a mapped range's compiled copy back at unmap.)
  const mapping = (method === "unmap" || method === "getMappedRange") && browserTarget() && wasmGcLaneTarget() && nativeDyn();
  if ((!DYN_DISPATCH_METHODS.has(method) && !mapping && !isJsSourceFile(call.getSourceFile())) || lowerer.chainBlocked(call, access)) return null;
  if (call.arguments.some((arg) => ts.isSpreadElement(arg))) {
    const loc = locOf(call);
    const local = lowerer.declareHiddenLocal("%spreadReceiver", DYN);
    const receiver = varRef(local.id, DYN, loc);
    const callee: IrExpr = { kind: "dynKeyGet", value: receiver,
      key: { kind: "strLit", value: method, type: STRING, loc }, type: DYN, loc };
    const spread = lowerSpreadArgsCall(lowerer, call, callee, loc);
    if (spread?.kind === "dynCall") return { kind: "seqExpr",
      stmts: [{ kind: "varDecl", localId: local.id, init: recv, loc },
        { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.arrayPrototype", args: [], type: DYN, loc }, loc }],
      result: { ...spread, receiver }, type: DYN, loc };
    lowerer.unsupported("SC1090", call, "spread arguments in calls through 'unknown' values");
  }
  const predicate = method === "filter" && call.arguments[0]
    ? lowerer.lowerExpr(call.arguments[0])
    : null;
  if (arrayReceiver && predicate?.type.kind === "func" && predicate.type.ret.kind === "void") {
    lowerer.unsupported(
      "SC1090",
      call.arguments[0]!,
      "'.filter()' with a void-returning predicate (the callback return value is erased before its truthiness can be tested)",
    );
  }
  // A dynamic argument array consumed immediately by the fixed-arity arrow
  // apply lowering below never exposes its surplus tail. Keep a pushed
  // static-only value's evaluation and the array length mutation, but store
  // undefined in that unobserved slot so no impossible dyn conversion is
  // invented. If the slot falls inside the typed prefix, its dynCheck fails
  // at the callback boundary; valid callers preserve the original prefix.
  if (
    method === "push" &&
    call.arguments.length === 1 &&
    ts.isIdentifier(access.expression) &&
    ts.isExpressionStatement(call.parent) &&
    ts.isBlock(call.parent.parent)
  ) {
    const receiverSymbol = lowerer.checker.getSymbolAtLocation(access.expression);
    const block = call.parent.parent;
    const statementIndex = block.statements.indexOf(call.parent);
    const next = statementIndex >= 0 ? block.statements[statementIndex + 1] : undefined;
    let returned = next && ts.isReturnStatement(next) ? next.expression : undefined;
    while (returned && ts.isParenthesizedExpression(returned)) returned = returned.expression;
    const apply = returned && ts.isCallExpression(returned) &&
      ts.isPropertyAccessExpression(returned.expression) &&
      returned.expression.name.text === "apply"
      ? returned
      : null;
    const argsNode = apply?.arguments[1];
    const sameArgs =
      receiverSymbol !== undefined &&
      argsNode !== undefined &&
      ts.isIdentifier(argsNode) &&
      lowerer.checker.getSymbolAtLocation(argsNode) === receiverSymbol;
    const applyAccess = apply && ts.isPropertyAccessExpression(apply.expression)
      ? apply.expression
      : null;
    const applyTarget = applyAccess?.expression;
    const arrow = applyTarget ? arrowSignatureOf(lowerer, applyTarget) : null;
    const target = applyTarget && ts.isIdentifier(applyTarget)
      ? lowerer.peekLocal(applyTarget)
      : null;
    const targetParams = target?.type.kind === "func" && target.type.rest !== true
      ? target.type.params
      : null;
    if (
      sameArgs && arrow !== null && targetParams !== null &&
      targetParams.every((param) =>
        canDynCheckTo(param, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))
    ) {
      const value = lowerer.lowerExpr(call.arguments[0]!);
      if (value.type.kind !== "dyn" && !lowerer.dynConvertible(value.type)) {
        const saved = lowerer.declareHiddenLocal("%applyTail", DYN);
        return {
          kind: "seqExpr",
          stmts: [
            { kind: "varDecl", localId: saved.id, init: recv, loc: locOf(access.expression) },
            { kind: "exprStmt", expr: value, loc: value.loc },
          ],
          result: {
            kind: "dynInvoke",
            recv: { kind: "varRef", localId: saved.id, type: DYN, loc: locOf(access.expression) },
            method,
            calleeName: access.getText(),
            args: [dynUndefinedExpr(locOf(call.arguments[0]!))],
            type: DYN,
            loc: locOf(call),
          },
          type: DYN,
          loc: locOf(call),
        };
      }
    }
  }
  const slots = collectionSlotArgs(lowerer, call);
  const args = call.arguments.map((arg, i) => {
    if (i === 0 && predicate) return lowerer.coerceInto(arg, predicate, DYN);
    if (i < slots && !ts.isSpreadElement(arg)) return lowerer.lowerCollectionKey(arg, DYN, i === 0 ? "key" : "value");
    const undefinedArg = lowerStaticallyUndefinedArgument(lowerer, arg);
    return undefinedArg ? defaultAfterUndefined(undefinedArg, dynUndefinedExpr(locOf(arg))) : lowerer.lowerExprExpecting(arg, DYN);
  });
  const recvDomInterface = lowerer.domInterfaceName(access.expression);
  return {
    kind: "dynInvoke",
    recv,
    method,
    calleeName: access.getText(),
    ...(recvDomInterface !== undefined ? { domInterface: recvDomInterface } : {}),
    args,
    type: DYN,
    loc: locOf(call),
  };
}

/** STR_METHODS ∪ the regex-form names, MINUS everything Array (or any
 * other dyn kind's prototype) also declares. */
/** Whether any program source (not a library declaration file) declares a
 * method or function-valued property with this name: a class or object
 * literal method, accessor, or `x.name = function/arrow` assignment.
 * Computed once per lowering. */
const programMethodNamesCache = new WeakMap<object, Set<string>>();
function programDeclaresMethod(lowerer: Lowerer, name: string): boolean {
  let names = programMethodNamesCache.get(lowerer);
  if (!names) {
    const found = new Set<string>();
    programMethodNamesCache.set(lowerer, names = found);
    const visit = (node: ts.Node): void => {
      // Any property the program defines under the name, whatever it holds: `lodash.trim = trim` assigns a function
      // through an identifier, and a value that is not a function still makes the call a TypeError the string
      // intrinsic would not throw.
      if ((ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isPropertyDeclaration(node)) && node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) found.add((node.name as ts.Identifier).text);
      else if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) found.add(node.name.text);
      else if (ts.isShorthandPropertyAssignment(node)) found.add(node.name.text ?? "");
      else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)) found.add(node.left.name.text);
      else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isElementAccessExpression(node.left) &&
        ts.isStringLiteral(node.left.argumentExpression)) found.add(node.left.argumentExpression.text);
      node.forEachChild(visit);
    };
    for (const file of lowerer.program.getSourceFiles()) if (!file.isDeclarationFile && !lowerer.isStdlibFile(file)) file.forEachChild(visit);
  }
  return names.has(name);
}

const DYN_STRING_ONLY_METHODS = new Set([
  "charCodeAt", "charAt", "startsWith", "endsWith", "substring", "repeat",
  "trim", "trimStart", "trimEnd", "split", "padStart", "padEnd",
  "toLowerCase", "toUpperCase", "replace", "replaceAll", "match", "matchAll",
  "search",
]);

/** `Array.isArray(v)` — a real runtime test on `unknown` values (the checked-dynamic tree's
 * array kind: dyn arrays answer true, bytes/objects/scalars false — exactly
 * JS, Uint8Array included), a compile-time constant on statically-typed
 * ones (an `T[]` value IS an array, every other static kind is not; folded
 * only over side-effect-free reads, the `in`-operator discipline; unions
 * fence with the narrow-first hint). Null when the callee isn't THE
 * stdlib Array.isArray, so the chain keeps trying. */
  function lowerArrayIsArrayCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (lowerer.stdlibGlobalMember(access, "Array") !== "isArray") return null;
    if (call.arguments.length !== 1) return null; // the stdlib chokepoint fences
    const argNode = call.arguments[0]!;
    const arg = lowerer.lowerExpr(argNode);
    const loc = locOf(call);
    // A native page program's Proxy is a compiled value, and Array.isArray asks its target.
    const behind = (value: IrExpr): IrExpr => llvmLaneTarget() && nativeDyn()
      ? { kind: "libCall", fn: "dyn.unproxied", args: [value, { kind: "strLit", value: "", type: STRING, loc }], type: DYN, loc } : value;
    if (arg.type.kind === "dyn") {
      return { kind: "dynTest", test: "array", value: behind(arg), type: BOOL, loc };
    }
    if (arg.type.kind === "union") {
      // A union answers by its RUNTIME TAG: true iff the active arm is an
      // array value (homogeneous array or fixed tuple; bytes arms answer
      // false — Array.isArray(new Uint8Array) is false in JS too). One
      // array arm compiles to the plain tag test
      // (`Array.isArray(tlds)` on `string | readonly string[]` — the
      // narrowing test tsc's control flow then builds on); several array
      // arms OR their tag tests, and zero arms fold to false — both only
      // over side-effect-free reads (the operand re-evaluates/drops, the
      // `in`-operator fold discipline). dyn/caught/jsval arms have no
      // static tag answer and keep the narrow-first fence.
      const unionId = arg.type.unionId;
      const def = lowerer.unions.get(unionId);
      const opaque = !def || def.arms.some((a) => a.kind === "dyn" || a.kind === "caught" || a.kind === "jsval");
      const arrayTags = lowerer.arrayValueTags(arg.type.unionId);
      const freeRead = arg.kind === "varRef" || arg.kind === "recordGet" || arg.kind === "fieldGet";
      if (!opaque && arrayTags.length === 1) {
        return { kind: "unionIsTag", unionId: arg.type.unionId, tag: arrayTags[0]!, negated: false, value: arg, type: BOOL, loc };
      }
      if (!opaque && freeRead && arrayTags.length === 0) {
        return { kind: "boolLit", value: false, type: BOOL, loc };
      }
      if (!opaque && freeRead && arrayTags.length > 1) {
        return arrayTags
          .map((tag): IrExpr => ({ kind: "unionIsTag", unionId: unionId, tag, negated: false, value: arg, type: BOOL, loc }))
          .reduce((left, right) => ({ kind: "logical", op: "||", left, right, type: BOOL, loc }));
      }
      if (tsUntyped() && lowerer.dynConvertible(arg.type)) return { kind: "dynTest", test: "array", value: lowerer.coerceInto(argNode, arg, DYN), type: BOOL, loc };
      lowerer.unsupported(
        "SC1090",
        argNode,
        `Array.isArray on '${lowerer.fmt(arg.type)}' values (narrow first: check a discriminant field, or compare with '!== undefined'/'!== null' for unit arms)`,
      );
    }
    // A page value asks the page's own Array.isArray; a caught value tests as dyn.
    if (arg.type.kind === "jsval") {
      // Native host: no page Array.isArray; the compiled array test answers for compiled arrays and page values alike.
      if (hostHandlesEnabled() && nativeDyn()) return { kind: "dynTest", test: "array", value: behind(lowerer.coerceInto(argNode, arg, DYN)), type: BOOL, loc };
      const arrayCtor: IrExpr = { kind: "jsOp", op: "globalGet", name: "Array", args: [], type: JSVAL, loc };
      return { kind: "jsExit", value: { kind: "jsOp", op: "callMethod", name: "isArray", args: [arrayCtor, arg], type: JSVAL, loc }, type: BOOL, loc } as IrExpr;
    }
    if (arg.type.kind === "caught") return { kind: "dynTest", test: "array", value: lowerer.coerceInto(argNode, arg, DYN), type: BOOL, loc };
    if (arg.kind === "varRef" || arg.kind === "recordGet" || arg.kind === "fieldGet") {
      return { kind: "boolLit", value: lowerer.isArrayValueType(arg.type), type: BOOL, loc };
    }
    if (tsUntyped() && lowerer.dynConvertible(arg.type)) return { kind: "dynTest", test: "array", value: lowerer.coerceInto(argNode, arg, DYN), type: BOOL, loc };
    lowerer.unsupported(
      "SC1090",
      call,
      "statically-decided Array.isArray on computed arguments (bind the value to a variable first)",
    );
  }

/** Predicate declarations currently being inlined — re-entrancy guard
 * (a self-recursive guard body would otherwise inline forever). */
const inliningPredicates = new Set<ts.Symbol>();

/** `p(err)` where err is a CATCH BINDING and p a top-level type-guard
 * `(x: unknown) => x is T` whose body is a single `return <expr>;`: lowers
 * <expr> in the caller with the parameter aliased to the caught local.
 * Null when the callee isn't that shape (ordinary paths — and their
 * caught-argument fences — apply). */
  function lowerCaughtPredicateCall(lowerer: Lowerer, call: ts.CallExpression,
    caughtLocal: IrLocal,): IrExpr | null {
    if (call.questionDotToken) return null;
    const callee = call.expression;
    if (!ts.isIdentifier(callee)) return null;
    const symbol = lowerer.resolveValueSymbol(callee);
    const decl = symbol ? lowerer.checker.declarationsOf(symbol).find(ts.isFunctionDeclaration) : undefined;
    if (!symbol || !decl || !decl.body) return null;
    if (!decl.type || !ts.isTypePredicateNode(decl.type)) return null;
    if (decl.parameters.length !== 1) return null;
    const param = decl.parameters[0]!;
    if (!ts.isIdentifier(param.name) || param.initializer || param.dotDotDotToken) return null;
    const paramSymbol = lowerer.checker.getSymbolAtLocation(param.name);
    if (!paramSymbol) return null;
    const ret = decl.body.statements.length === 1 ? decl.body.statements[0] : undefined;
    if (!ret || !ts.isReturnStatement(ret) || !ret.expression) {
      lowerer.unsupported(
        "SC1090",
        call,
        `the type-guard '${callee.text}' on a catch binding (only single-'return' guard bodies inline over the caught value)`,
      );
    }
    if (inliningPredicates.has(symbol)) {
      lowerer.unsupported("SC1090", call, `the self-recursive type-guard '${callee.text}' on a catch binding`);
    }
    inliningPredicates.add(symbol);
    lowerer.scopes.push(new Map([[paramSymbol, caughtLocal]]));
    try {
      const result = lowerer.lowerExpr(ret.expression);
      return lowerer.ensureBool(result, ret.expression);
    } finally {
      lowerer.scopes.pop();
      inliningPredicates.delete(symbol);
    }
  }

/** Radix-free `.toString()` on a PRIMITIVE receiver: numbers take the
   * STATIC JS-exact number formatter — the same `toString` node templates
   * and String(n) lower to (Number::toString with radix 10 IS that
   * conversion, per spec) — booleans the "true"/"false" texts, and strings
   * the identity read (String.prototype.toString returns `this`). The
   * explicit-radix number form uses the native radix formatter;
   * null for other receivers, argument shapes, or non-lib members (a
   * user's own `.toString` takes the ordinary paths). */
  function lowerNumberToStringCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.chainBlocked(call, access)) return null;
    if (access.name.text !== "toString" || call.arguments.length > 1 || call.arguments.some(ts.isSpreadElement)) return null;
    const recvKind = lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind;
    if (recvKind !== "f64" && recvKind !== "bool" && recvKind !== "string") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const operand = lowerer.lowerExpr(access.expression);
    // JavaScript array and typed-array reads can still be undefined even
    // when the checker declares a number. Preserve that runtime value and
    // let native method dispatch format numbers or throw for missing data.
    if (operand.type.kind === "dyn") {
      return {
        kind: "libCall", fn: "dyn.toString", args: [operand,
          call.arguments[0] ? lowerer.lowerExprExpecting(call.arguments[0], DYN) : dynUndefinedExpr(locOf(call)),
          { kind: "strLit", value: access.getText(), type: STRING, loc: locOf(call) },
        ], type: STRING, loc: locOf(call),
      };
    }
    if (call.arguments.length === 1) {
      if (operand.type.kind !== "f64") return null;
      return { kind: "libCall", fn: "num.toStringRadix", args: [operand, lowerer.lowerExprExpecting(call.arguments[0]!, DYN)], type: STRING, loc: locOf(call) };
    }
    if (operand.type.kind === "string") return operand; // identity, receiver evaluated
    if (operand.type.kind !== "f64" && operand.type.kind !== "bool") return null;
    return { kind: "toString", operand, type: STRING, loc: locOf(call) };
  }

/** Radix-free `.toString()` on a UNION receiver whose every arm has one
   * (string identity, JS-exact number/bool texts, and the Buffer arm's
   * utf8 decode — Node's default encoding): the per-union ToString
   * helper dispatches on the tag, so `chunk.toString()` over the ngrok
   * `Buffer | string` listener param needs no narrowing. Unit-armed
   * unions stay out — `(undefined).toString()` THROWS in JS, and
   * claiming it here would silently print "undefined" instead. Null for
   * other receivers/arms (the narrow-first fences stay). */
  function lowerUnionToStringCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (access.name.text !== "toString" || call.arguments.length !== 0) return null;
    const recvT = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    if (recvT?.kind !== "union") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const def = lowerer.unions.get(recvT.unionId);
    const stringable = def?.arms.every(
      (a) =>
        a.kind === "string" || a.kind === "f64" || a.kind === "bool" ||
        (a.kind === "bytes" && a.elem === "u8"),
    );
    if (!stringable) return null;
    let operand = lowerer.lowerExpr(access.expression);
    if (operand.type.kind !== "union") return null;
    // A flow-narrowed read keeps its wider storage union (`string | number` after `!Array.isArray(h.host)` over a
    // `string | number | string[]` slot): retag it to the proven union before the per-union helper (upstream 43cefeb56).
    if (operand.type.unionId !== recvT.unionId) {
      operand = lowerer.coerceInto(access.expression, operand, recvT);
      if (operand.type.kind !== "union" || operand.type.unionId !== recvT.unionId) return null;
    }
    return { kind: "toString", operand, type: STRING, loc: locOf(call) };
  }

/** `x.toString()` resolving to Object.prototype.toString (stdlib
   * provenance, zero arguments) on a RECORD or program-class receiver:
   * the spec's default answer is the constant "[object Object]". Records
   * carry no method storage at all, and a class receiver folds only when
   * neither its chain nor ANY subclass declares toString (dynamic
   * dispatch could reach an override otherwise — and a resolved override
   * is the USER's symbol, which never lands here). Pure receivers elide
   * evaluation; effectful ones evaluate through an interned identity
   * helper so the receiver's effects keep their place. */
  function lowerDefaultToStringCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (access.name.text !== "toString" || call.arguments.length !== 0) return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const recvT = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    if (!recvT) return null;
    if (recvT.kind === "object") {
      const info = lowerer.classes.get(recvT.className);
      // Runtime-provided classes (Error, EventEmitter, streams) have real
      // toString stories of their own — only source-declared classes fold.
      if (!info || !info.decl) return null;
      if (lowerer.findMethodOn(info, "toString") !== null) return null;
      if (lowerer.overrideBelow(info, "toString")) return null;
      if (findGenericMethodOn(lowerer, info, "toString") !== null) return null;
    } else if (recvT.kind !== "record") {
      return null;
    }
    const loc = locOf(call);
    const constant: IrExpr = { kind: "strLit", value: "[object Object]", type: STRING, loc };
    // `(<A>{}).toString()` — assertion-wrapped literals and plain reads
    // have nothing to evaluate; pureObjectToStringReceiver widens
    // pureReceiverNode with the empty object literal.
    if (pureObjectToStringReceiver(access.expression)) return constant;
    const recv = lowerer.lowerExpr(access.expression);
    const key = `objToStr:${typeKey(recv.type)}`;
    let helper = lowerer.widthHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%obj.tostr", key);
      lowerer.widthHelpers.set(key, helper);
      lowerer.liftedFns.push({
        name: helper,
        params: [{ localId: "o.0", name: "o", type: recv.type }],
        returnType: STRING,
        locals: [{ id: "o.0", name: "o", type: recv.type, mutable: false }],
        body: [{ kind: "return", value: { ...constant }, loc }],
        loc,
      });
    }
    return { kind: "call", callee: helper, args: [recv], type: STRING, loc };
  }

/** pureReceiverNode plus the empty object literal — the default-toString
   * fold's receiver test (an empty literal allocates and nothing more,
   * which the discard cannot observe). */
  function pureObjectToStringReceiver(node: ts.Expression): boolean {
    let e = node;
    while (
      ts.isParenthesizedExpression(e) || ts.isAsExpression(e) ||
      ts.isNonNullExpression(e) || ts.isTypeAssertion(e)
    ) {
      e = e.expression;
    }
    if (ts.isObjectLiteralExpression(e) && e.properties.length === 0) return true;
    return pureReceiverNode(e);
  }

/** `A.hasOwnProperty(lit)` on a PROGRAM CLASS constructor: the own
   * properties of a class object are compile-time-known — its OWN static
   * member names (fields, methods, accessors; inherited statics live on
   * the base, not here) plus the function-object trio prototype/name/
   * length — so a literal key folds to a constant. Builtin classes and
   * non-literal keys keep the fence. */
  function lowerClassHasOwnPropertyCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (access.name.text !== "hasOwnProperty" || call.arguments.length !== 1) return null;
    if (!ts.isIdentifier(access.expression)) return null;
    const argNode = call.arguments[0]!;
    if (!ts.isStringLiteralLike(argNode)) return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const sym = lowerer.resolveValueSymbol(access.expression);
    const info = sym ? lowerer.classBySymbol.get(sym) : undefined;
    if (!info || !info.decl) return null; // builtin/runtime classes keep the fence
    const key = argNode.text;
    const own = new Set(["prototype", "name", "length"]);
    for (const m of info.decl.members) {
      const isStatic = ts.canHaveModifiers(m) &&
        (ts.getModifiers(m) ?? []).some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword);
      if (!isStatic) continue;
      if (
        !ts.isPropertyDeclaration(m) && !ts.isMethodDeclaration(m) &&
        !ts.isGetAccessorDeclaration(m) && !ts.isSetAccessorDeclaration(m)
      ) {
        continue; // static blocks and constructors carry no own name
      }
      if (ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name)) own.add(m.name.text);
      else return null; // computed static names — the answer isn't static
    }
    if (!own.has(key)) {
      const loc = locOf(call);
      const data = classStaticDataFor(lowerer, info, key, loc);
      if (data) return { kind: "libCall", fn: "dyn.hasOwn", args: [data,
        { kind: "strLit", value: key, type: STRING, loc }], type: BOOL, loc };
    }
    return { kind: "boolLit", value: own.has(key), type: BOOL, loc: locOf(call) };
  }

/** Side-effect-free receiver test for the CONSTANT primitive-prototype
   * answers (hasOwnProperty below): the constant elides the receiver's
   * evaluation, which is only honest when evaluating it could do nothing —
   * identifiers, literals, and parens over those. */
  function pureReceiverNode(node: ts.Expression): boolean {
    let e = node;
    while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) {
      e = e.expression;
    }
    return (
      ts.isIdentifier(e) ||
      ts.isStringLiteralLike(e) ||
      ts.isNumericLiteral(e) ||
      e.kind === ts.SyntaxKind.TrueKeyword ||
      e.kind === ts.SyntaxKind.FalseKeyword ||
      e.kind === ts.SyntaxKind.ThisKeyword
    );
  }

/** The remaining PRIMITIVE prototype surface with a static story, in both
   * member spellings (`x.hasOwnProperty(...)` and `x['hasOwnProperty'](...)`
   * — JS resolves the two identically, so the element spelling routes here
   * from lowerCall's element-access hook):
   *   - `n.toExponential()` and both `n.toFixed()` forms — the static
   *     runtime formatters (num.toExponential's shortest-mantissa form,
   *     num.toFixed0's ties-up integer fast path, and num.toFixed's exact
   *     binary-value rounding for an explicit fractionDigits).
   *   - `hasOwnProperty(lit)` on number/boolean receivers — the boxes own
   *     NOTHING, so any key answers false (a compile-time constant; the
   *     receiver must be effect-free since the constant elides it).
   *   - `hasOwnProperty(lit)` on string receivers — "length" is true,
   *     a canonical array index answers `index < s.length` (indices ARE
   *     own properties of the box, per spec), every other literal false.
   *   - the element-access spellings of `toString()` (the primitive
   *     lowering above) and `charAt(i)` — the two the element hook needs
   *     beyond this file's own claims.
   * Null elsewhere: non-literal keys, other members, other receivers. */
  function lowerPrimitiveProtoCall(lowerer: Lowerer, call: ts.CallExpression,
    recv: ts.Expression, name: string, memberSym: ts.Symbol | undefined,): IrExpr | null {
    if (call.questionDotToken) return null;
    if (!lowerer.isStdlibSymbol(memberSym)) return null;
    const recvKind = lowerer.mapTypeOf(lowerer.typeOf(recv))?.kind;
    if ((name === "toFixed" || name === "toExponential") && call.arguments.length <= 1 &&
        !call.arguments.some(ts.isSpreadElement) && isJsSourceFile(call.getSourceFile())) {
      const operand = lowerer.lowerExpr(recv);
      if (operand.type.kind === "dyn" || operand.type.kind === "union" && lowerer.dynConvertible(operand.type)) return {
        kind: "dynInvoke", recv: lowerer.coerceToExpected(operand, DYN), method: name, calleeName: `${recv.getText()}.${name}`,
        args: call.arguments.map((argument) => lowerer.lowerExprExpecting(argument, DYN)), type: DYN, loc: locOf(call),
      };
    }
    if (recvKind !== "f64" && recvKind !== "bool" && recvKind !== "string") return null;
    const loc = locOf(call);
    // Native host: a Number member the typed lowering has no form for runs the compiled library through the dyn method call on the primitive (no page Number.prototype).
    if (hostHandlesEnabled() && nativeDyn() && recvKind === "f64" && ["toExponential", "toPrecision", "toLocaleString"].includes(name) && call.arguments.length >= (name === "toExponential" ? 1 : 0) &&
        !call.arguments.some(ts.isSpreadElement)) {
      const result: IrExpr = { kind: "dynInvoke", recv: lowerer.coerceToExpected(lowerer.lowerExpr(recv), DYN), method: name, calleeName: `${recv.getText()}.${name}`,
        args: call.arguments.map((argument) => lowerer.lowerExprExpecting(argument, DYN)), type: DYN, loc };
      return lowerer.coerceInto(call, result, STRING);
    }
    if (name === "toString" && call.arguments.length === 0) {
      const operand = lowerer.lowerExpr(recv);
      if (operand.type.kind === "string") return operand; // identity
      if (operand.type.kind !== "f64" && operand.type.kind !== "bool") return null;
      return { kind: "toString", operand, type: STRING, loc };
    }
    if ((name === "toExponential" || name === "toFixed") && recvKind === "f64" &&
        call.arguments.length === 0) {
      const operand = lowerer.lowerExpr(recv);
      if (operand.type.kind !== "f64") return null;
      const fn = name === "toExponential" ? "num.toExponential" : "num.toFixed0";
      return { kind: "libCall", fn, args: [operand], type: STRING, loc };
    }
    if (name === "toFixed" && recvKind === "f64" && call.arguments.length === 1) {
      const operand = lowerer.lowerExpr(recv);
      let digits = lowerer.lowerExpr(call.arguments[0]!);
      // The optional parameter also admits undefined. Exact unit values
      // become the default 0 after preserving any evaluation effects; an
      // optional number selects 0 at runtime through the same narrowed
      // nullish IR used by `digits ?? 0`.
      const zero: IrExpr = { kind: "numLit", value: 0, type: F64, loc: digits.loc };
      const defaultUnitDigits = (value: IrExpr): IrExpr =>
        isSafeToDiscard(value)
          ? zero
          : {
              kind: "seqExpr",
              stmts: [{ kind: "exprStmt", expr: value, loc: value.loc }],
              result: zero,
              type: F64,
              loc: value.loc,
            };
      if (digits.type.kind === "undefinedT" || digits.type.kind === "void") {
        digits = defaultUnitDigits(digits);
      } else if (digits.type.kind === "union") {
        const def = lowerer.unions.get(digits.type.unionId);
        if (def?.arms.every(isUnitType)) {
          digits = defaultUnitDigits(digits);
        } else if (
          def?.arms.length === 2 &&
          def.arms.some((arm) => arm.kind === "f64") &&
          def.arms.some((arm) => arm.kind === "undefinedT")
        ) {
          digits = { kind: "nullish", left: digits, right: zero, type: F64, loc: digits.loc };
        }
      }
      if (operand.type.kind !== "f64" || digits.type.kind !== "f64") return null;
      return { kind: "libCall", fn: "num.toFixed", args: [operand, digits], type: STRING, loc };
    }
    // Number.prototype.toLocaleString("en-US") — the spec makes it
    // NumberFormat(locale).format(this), so the en-US embedded formatter
    // answers exactly. The unlowered forms fence by NAME: no locale (the
    // host environment's default, which a compiled binary cannot carry),
    // other locales (ICU data the binary does not embed), options bags.
    // A native page program (the LLVM lane's browser target: the native host, no page engine) has en-US as its
    // default locale, as Node built with small-icu does, so no locale formats as en-US there.
    if (name === "toLocaleString" && recvKind === "f64") {
      if (call.arguments.length === 0 && browserTarget() && llvmLaneTarget()) {
        const operand = lowerer.lowerExpr(recv);
        if (operand.type.kind !== "f64") return null;
        return { kind: "libCall", fn: "intl.numFormatEnUs", args: [operand], type: STRING, loc };
      }
      if (call.arguments.length === 0) {
        lowerer.noLowering(
          "Number.prototype.toLocaleString without a locale",
          call,
          "the default locale is the host environment's, which a compiled binary cannot carry — " +
            'pass it explicitly: x.toLocaleString("en-US")',
        );
      }
      if (call.arguments.length > 1) {
        lowerer.noLowering(
          "Number.prototype.toLocaleString with an options bag",
          call,
          "the embedded data covers DEFAULT options only (decimal notation, up to 3 fraction " +
            'digits, grouping) — x.toLocaleString("en-US")',
        );
      }
      const locNode = call.arguments[0]!;
      if (ts.isSpreadElement(locNode) || !ts.isStringLiteralLike(locNode) || locNode.text !== "en-US") {
        lowerer.noLowering(
          !ts.isSpreadElement(locNode) && ts.isStringLiteralLike(locNode)
            ? `Number.prototype.toLocaleString at locale "${locNode.text}"`
            : "Number.prototype.toLocaleString with a non-literal locale",
          locNode,
          '"en-US" (Node\'s default-build locale) is the one locale whose data the runtime embeds — ' +
            "everything else is ICU data the binary does not carry",
        );
      }
      const operand = lowerer.lowerExpr(recv);
      if (operand.type.kind !== "f64") return null;
      return { kind: "libCall", fn: "intl.numFormatEnUs", args: [operand], type: STRING, loc };
    }
    if (name === "charAt" && recvKind === "string" && call.arguments.length === 1 &&
        !ts.isSpreadElement(call.arguments[0]!)) {
      const receiver = lowerer.lowerExpr(recv);
      if (receiver.type.kind !== "string") return null;
      const idx = lowerer.lowerExprExpecting(call.arguments[0]!, F64);
      return { kind: "strIntrinsic", method: "charAt", receiver, args: [idx], type: STRING, loc };
    }
    if (name !== "hasOwnProperty" || call.arguments.length !== 1) return null;
    const argNode = call.arguments[0]!;
    if (!ts.isStringLiteralLike(argNode)) return null;
    const key = argNode.text;
    if (recvKind === "string") {
      if (/^(0|[1-9][0-9]*)$/.test(key) && Number(key) <= 2 ** 32 - 2) {
        // A canonical array index: an own property exactly when it is in
        // range — `index < s.length` (UTF-16 units, the box's indices).
        const receiver = lowerer.lowerExpr(recv);
        if (receiver.type.kind !== "string") return null;
        const len: IrExpr = { kind: "strIntrinsic", method: "length", receiver, args: [], type: F64, loc };
        return { kind: "bin", op: "<", left: { kind: "numLit", value: Number(key), type: F64, loc }, right: len, type: BOOL, loc };
      }
      if (!pureReceiverNode(recv)) return null; // the constant elides the receiver
      return { kind: "boolLit", value: key === "length", type: BOOL, loc };
    }
    // Number/Boolean boxes own nothing: false for every key.
    if (!pureReceiverNode(recv)) return null;
    return { kind: "boolLit", value: false, type: BOOL, loc };
  }

/** The uniquely arity-selected overload on an implicit-any receiver whose
   * active monomorphization supplies a concrete type. The checker resolved
   * the original call through `any`, so getResolvedSignature cannot name
   * the declaration-authored overload; typeOf carries the instance's real
   * receiver type. Restricting the fallback to exactly one bodyless
   * signature at this arity avoids recreating TypeScript's overload
   * resolution for same-arity type distinctions. */
  function implicitReceiverOverloadReturn(lowerer: Lowerer, expr: ts.CallExpression | ts.TaggedTemplateExpression): IrType | null {
    if (
      !ts.isCallExpression(expr) ||
      !ts.isPropertyAccessExpression(expr.expression) ||
      expr.arguments.some(ts.isSpreadElement)
    ) {
      return null;
    }
    const access = expr.expression;
    const original = lowerer.checker.getTypeAtLocation(access.expression);
    if ((original.flags & ts.TypeFlags.Any) === 0) return null;
    const effective = lowerer.typeOf(access.expression);
    if ((effective.flags & ts.TypeFlags.Any) !== 0) return null;
    const member = lowerer.checker.getPropertyOfType(effective, access.name.text);
    if (!member) return null;
    const signatures = lowerer.checker.getCallSignatures(lowerer.checker.getTypeOfSymbol(member));
    const matches = signatures.filter((signature) => {
      const decl = lowerer.checker.signatureDeclaration(signature);
      if (
        !decl ||
        !(ts.isFunctionDeclaration(decl) || ts.isMethodDeclaration(decl)) ||
        decl.body
      ) {
        return false;
      }
      const params = decl.parameters.filter((param) => !isThisParameter(param));
      const required = params.filter(
        (param) => !param.questionToken && !param.initializer && !param.dotDotDotToken,
      ).length;
      const maximum = params.some((param) => param.dotDotDotToken) ? Infinity : params.length;
      return expr.arguments.length >= required && expr.arguments.length <= maximum;
    });
    if (matches.length !== 1) return null;
    return lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(matches[0]!));
  }

/** Reconciles a direct call's recorded type with the checker's answer at
   * the site when the callee is OVERLOADED: tsc resolved the call against
   * one overload SIGNATURE, so every downstream lowering sees that
   * overload's return type — but the value arrives through the
   * implementation's ABI (the only compiled body). Same mapped type: the
   * call stands (overloads differing only in parameters). A union
   * implementation return whose resolved type is one ARM: the CHECKED
   * extraction (narrowedArmHelper — the `x!` machinery), because nothing
   * ever CHECKED the implementation's body against the resolved signature
   * (tsc only checks it against the implementation signature), so a lying
   * implementation throws the catchable TypeError instead of a misread
   * payload. Everything else rides the ordinary coercion path — sub-union
   * re-tags bridge (stranded arms trap, the lying-cast stance), and pairs
   * with no honest bridge keep coerceInto's exactness fences. Calls that
   * resolved to the implementation itself (non-overloaded callees) pass
   * through untouched. */
  function reconcileOverloadReturn(lowerer: Lowerer, expr: ts.CallExpression | ts.TaggedTemplateExpression, call: IrExpr): IrExpr {
    const rsig = lowerer.checker.getResolvedSignature(expr);
    const rdecl = rsig ? lowerer.checker.signatureDeclaration(rsig) : undefined;
    // Fluent JS overrides share the base's return ABI, but their result
    // still has the receiver's subclass layout at the call site.
    if ((call.type.kind === "object" || call.type.kind === "union" || call.type.kind === "dyn" && tsUntyped()) && rdecl && ts.isMethodDeclaration(rdecl)) {
      if (isJsSourceFile(rdecl.getSourceFile())) {
        if (call.type.kind === "object" && returnsOnlyThis(rdecl)) call = lowerer.maybeNarrow(call, expr);
      } else call = narrowWiderResult(lowerer, expr, rdecl, call);
      if (!rdecl.body && mayAnswerMissing(lowerer, rdecl, call)) return call;
    }
    const resolvedOverload =
      rsig && rdecl &&
      (ts.isFunctionDeclaration(rdecl) || ts.isMethodDeclaration(rdecl)) &&
      !rdecl.body
        ? lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(rsig))
        : null;
    const rt = resolvedOverload ?? implicitReceiverOverloadReturn(lowerer, expr);
    // Unmappable, void, or unit resolved returns keep the implementation's
    // type: a discarded result never looks, a USED one meets its use
    // site's own mapping (and that site's honest fences). Unit narrowing
    // follows maybeNarrow's stance — a unit arm has no payload to extract.
    if (!rt || rt.kind === "void" || isUnitType(rt) || typeEquals(rt, call.type)) return call;
    // An ISLAND-valued implementation return (`any` under --dynamic): the
    // resolved overload's return type is a claim tsc never checked against
    // the body — extracting it HERE would throw the boundary TypeError
    // where Node just lets the value flow (functionOverloads35: the
    // implementation returns its object argument under a number-returning
    // overload signature; Node exits clean). The checker-trust trap keeps
    // governing edges the checker actually vouches for; this edge it never
    // did. The handle stays the value's only story: bindings store it
    // (uncheckedOverloadHandleCall's rule at the declaration sites), and
    // uses dispatch to engine ops like any island value.
    if (call.type.kind === "jsval") return call;
    // The CHECKED-DYNAMIC twin of the island rule: an `any`-returning
    // implementation under a typed overload signature is the same
    // never-vouched-for edge (functionOverloads35's shape without
    // --dynamic) — extracting the resolved type HERE would throw the
    // boundary TypeError where Node lets the value flow. Uses stay
    // checked per read like every any-origin value.
    if (call.type.kind === "dyn") return call;
    if (call.type.kind === "union" && rt.kind !== "union") {
      const helper = lowerer.narrowedArmHelper(call.type.unionId, rt, call.loc);
      if (helper) return { kind: "call", callee: helper, args: [call], type: rt, loc: call.loc };
    }
    return lowerer.coerceInto(expr, call, rt);
  }

/** experimentalTsUntyped: a method that can answer a missing element, called where that undefined is still in the result. */
  function mayAnswerMissing(lowerer: Lowerer, method: ts.MethodDeclaration, call: IrExpr): boolean {
    if (lowerer.missingElementReturns.size === 0 || call.type.kind !== "union" || lowerer.armTag(call.type.unionId, UNDEFINED_T) < 0) return false;
    const symbol = lowerer.checker.getSymbolAtLocation(method.name);
    return symbol !== undefined && lowerer.missingElementReturns.has(symbol);
  }

/** A TypeScript method whose return ABI is wider than its type at this
   * call: one that answers `this`, called on a subclass, a shared type
   * parameter, or an override with a narrower result. The result is viewed
   * as the narrower class where the use needs that. The view is checked
   * unless the body is known to return the receiver: `return new Base() as
   * this` lies. */
  function narrowWiderResult(lowerer: Lowerer, expr: ts.CallExpression | ts.TaggedTemplateExpression, method: ts.MethodDeclaration, call: IrExpr): IrExpr {
    const use = expr.parent, info = call.type.kind === "object" ? lowerer.classes.get(call.type.className) : undefined;
    if (ts.isExpressionStatement(use)) return call;
    const declared = lowerer.mapTypeOf(lowerer.typeOf(expr));
    // An override that keeps its base's untyped or wider result (override-abi.ts).
    if (tsUntyped() && declared && !isUnitType(declared) && (method.body || method.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)) && !method.typeParameters) {
      const missing = mayAnswerMissing(lowerer, method, call), rest = missing && call.type.kind === "union" ? lowerer.unions.get(call.type.unionId)?.arms.filter((arm) => !isUnitType(arm)) ?? [] : [];
      // (A result that can be null as well: analyzeRuntimeOptionalArrayReads' answersNull.)
      if (rest.length === 1 && typeEquals(rest[0]!, declared) && lowerer.armTag((call.type as IrType & { kind: "union" }).unionId, NULL_T) >= 0) return call;
      const own = fromBaseAbi(lowerer, expr, call, missing ? lowerer.runtimeOptionalType(declared) : declared);
      if (own) return own;
    }
    const narrowed = checkedDowncast(lowerer, call, declared);
    if (!info || narrowed === call || narrowed.type.kind !== "object") return narrowed;
    if (ts.isPropertyAccessExpression(use) && ts.isCallExpression(use.parent) && use.parent.expression === use) {
      // A direct call of a method the two classes share takes either.
      const name = use.name.text, own = lowerer.findMethodOn(info, name), receiver = lowerer.classes.get(narrowed.type.className);
      if (own && receiver && lowerer.findMethodOn(receiver, name)?.declarer === own.declarer && !lowerer.overrideBelow(receiver, name)) return call;
    }
    return call.kind === "call" && returnsOnlyThis(method) ? { kind: "downcast", value: call, type: narrowed.type, loc: call.loc } : narrowed;
  }

/** Escape validity of a TAGGED template span's raw text: an invalid
   * escape is legal syntax in a tagged template (ES2018) but cooks to
   * UNDEFINED — a hole no string[] strings object can carry, so those
   * sites keep a named fence. Valid: \x?? (two hex), \u???? (four hex),
   * \u{...} (≤ 0x10FFFF), \0 not followed by a digit, and every
   * non-digit character escape (identity escapes included). Invalid:
   * malformed hex/unicode forms and the legacy octal / \8 \9 family. */
  function templateEscapesValid(raw: string): boolean {
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] !== "\\") continue;
      const c = raw[i + 1];
      if (c === undefined) return true; // trailing backslash: unreachable (the parser owns delimiters)
      if (c === "x") {
        if (!/^[0-9a-fA-F]{2}/.test(raw.slice(i + 2))) return false;
        i += 3;
        continue;
      }
      if (c === "u") {
        if (raw[i + 2] === "{") {
          const m = /^\{([0-9a-fA-F]+)\}/.exec(raw.slice(i + 2));
          if (!m || parseInt(m[1]!, 16) > 0x10ffff) return false;
          i += 1 + m[0].length;
          continue;
        }
        if (!/^[0-9a-fA-F]{4}/.test(raw.slice(i + 2))) return false;
        i += 5;
        continue;
      }
      if (c === "0") {
        if (/[0-9]/.test(raw[i + 2] ?? "")) return false;
        i += 1;
        continue;
      }
      if (/[1-9]/.test(c)) return false;
      i += 1; // any other escaped character (identity escapes, \n, line continuations)
    }
    return true;
  }

/** Tagged templates `tag\`a${x}b\`` — ES's call: tag(strings, ...values).
   * The strings object is a per-SITE lazily initialized hidden array global,
   * so the spec's identity contract holds — the same site evaluated twice
   * hands the tag the SAME array; two sites never share. TemplateStringsArray
   * maps to string[] (type-mapper.ts), so the array rides the ordinary
   * slot-directed coercion into whatever the tag's first parameter wants
   * — string[] exactly, an `any` slot through the dyn boundary, a rest
   * pack's first element. Checked tags receive frozen cooked and raw
   * arrays with the standard nonenumerable `.raw` descriptor. Typed direct
   * tags retain the string-array representation.
   *
   * Tag forms: a top-level declared function (the direct-call fast path —
   * overload sets reconcile through the resolved signature exactly like
   * plain calls), an island value under --dynamic (engine method/function
   * call with the engine's cooked/raw template object), and
   * a checked-dynamic value (the dynCall boundary — a non-function tag
   * throws Node's catchable TypeError). Everything else — generic tags,
   * method tags, function-value bindings — fences by name. */
  export function lowerTaggedTemplate(lowerer: Lowerer, expr: ts.TaggedTemplateExpression): IrExpr {
    const loc = locOf(expr);
    const pieces = ts.isNoSubstitutionTemplateLiteral(expr.template)
      ? [expr.template]
      : [expr.template.head, ...expr.template.templateSpans.map((s) => s.literal)];
    for (const p of pieces) {
      if (!templateEscapesValid(templateRawTextOf(p))) {
        lowerer.unsupported(
          "SC1090",
          p,
          "tagged templates with invalid escape sequences (the span cooks to undefined, which the strings array cannot carry)",
        );
      }
    }
    const strings = (): IrExpr => loweredTemplateStrings(lowerer, expr, pieces.map((piece) => piece.text), loc);
    const values: readonly ts.Expression[] = ts.isNoSubstitutionTemplateLiteral(expr.template)
      ? []
      : expr.template.templateSpans.map((s) => s.expression);

    // Island tags (--dynamic): the engine call forms, mirroring lowerCall's
    // island paths — a property-access tag is a method call (this = the
    // receiver, JS-exact), any other island tag a function call. The
    // strings argument builds ENGINE-NATIVE with its `.raw` property (the
    // tplStrings op): a JSON marshal would drop `.raw`, and tags dispatch
    // on it (the outdent idiom treats a raw-less argument as its OPTIONS
    // form and answers a function). A fresh array per evaluation — tags
    // caching by strings identity re-compute per call (SEMANTICS.md).
    const islandStrings = (): IrExpr => ({
      kind: "jsOp",
      op: "tplStrings",
      args: [
        ...pieces.map((p): IrExpr => ({ kind: "jsMarshal", value: { kind: "strLit", value: p.text, type: STRING, loc }, type: JSVAL, loc })),
        ...pieces.map((p): IrExpr => ({ kind: "jsMarshal", value: { kind: "strLit", value: templateRawTextOf(p), type: STRING, loc }, type: JSVAL, loc })),
      ],
      type: JSVAL,
      loc,
    });
    if (ts.isPropertyAccessExpression(expr.tag) && lowerer.isIslandExpr(expr.tag.expression)) {
      const receiver = lowerer.lowerExpr(expr.tag.expression);
      const args = [
        islandStrings(),
        ...values.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a)),
      ];
      return {
        kind: "jsOp", op: "callMethod", name: expr.tag.name.text,
        args: [receiver, ...args], type: JSVAL, loc,
      };
    }
    if (lowerer.isIslandExpr(expr.tag)) {
      const callee = lowerer.lowerExpr(expr.tag);
      const args = [
        islandStrings(),
        ...values.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a)),
      ];
      return { kind: "jsOp", op: "callFn", args: [callee, ...args], type: JSVAL, loc };
    }

    // Direct call of a top-level declared function — the plain-call fast
    // path with the strings array as the leading completed argument.
    if (ts.isIdentifier(expr.tag) && !lowerer.isSelfReference(expr.tag)) {
      if (lowerer.isTopLevelFnSymbol(expr.tag) && !lowerer.peekLocal(expr.tag)) {
        fenceEarlyAliasUse(lowerer, expr.tag, expr);
        const genericTag = lowerer.genericFnOf(expr.tag);
        if (genericTag && !genericTag.implicitParams) {
          lowerer.unsupported("SC1090", expr, "tagged templates with generic tag functions");
        }
        const sig = genericTag ? null : lowerer.fnSigOf(expr.tag);
        if (sig) {
          lowerer.noteEdge(sig.name);
          const args = completeArgs(lowerer, values, sig.params, loc, expr, [strings()]);
          return reconcileOverloadReturn(lowerer, expr, { kind: "call", callee: sig.name, args, type: sig.returnType, loc });
        }
        // An ambient `declare function` nothing defines: Node throws
        // ReferenceError reading the tag before the template object is
        // built — the plain-call stance (nsUndefRead) reproduces it. An
        // `any`-typed result takes the DYN dummy rather than F64 so
        // downstream any-shaped consumers (`tag\`...\` as string`) keep
        // compiling — the read always throws first, the dummy is never
        // observed either way.
        if (ambientUndefinedFnSymbolOf(lowerer, expr.tag)) {
          const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
          const t =
            mapped && mapped.kind !== "void" && !lowerer.typeNamesUnregisteredClass(mapped)
              ? mapped
              : (lowerer.typeOf(expr).flags & ts.TypeFlags.Any) !== 0
                ? DYN
                : F64;
          return nsUndefRead(lowerer, expr.tag.text, expr, t);
        }
      }
    }

    // Checked-dynamic tags (`var f: any; f\`abc\``, dyn property chains):
    // the dynCall boundary — arguments convert into dyn, a non-function
    // tag throws Node's catchable "<name> is not a function" TypeError.
    let callee = lowerer.lowerExpr(expr.tag);
    if (callee.type.kind === "func" && (isJsSourceFile(expr.getSourceFile()) || tsUntyped()) && lowerer.dynConvertible(callee.type)) {
      callee = { kind: "dynFrom", value: callee, type: DYN, loc };
    }
    if (callee.type.kind === "dyn") {
      const args = [
        loweredTemplateStrings(lowerer, expr, pieces.map((piece) => piece.text), loc, pieces.map(templateRawTextOf)),
        ...values.map((a) => lowerer.lowerExprExpecting(a, DYN)),
      ];
      const calleeName = ts.isPropertyAccessExpression(expr.tag) || ts.isElementAccessExpression(expr.tag)
        ? expr.tag.getText()
        : ts.isIdentifier(expr.tag)
          ? expr.tag.text
          : "value";
      const call: IrExpr = { kind: "dynCall", callee, calleeName, args, type: DYN, loc }, declared = tsUntyped() && !isJsSourceFile(expr.getSourceFile()) ? lowerer.mapTypeOf(lowerer.typeOf(expr)) : null;
      return declared && declared.kind !== "void" && lowerer.dynConvertible(declared) ? lowerer.coerceInto(expr, call, declared) : call;
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      "tagged templates with this tag form (top-level functions and dynamic values tag; call the function directly otherwise)",
    );
  }

function loweredTemplateStrings(
  lowerer: Lowerer,
  expr: ts.TaggedTemplateExpression,
  cooked: string[],
  loc: SrcLoc,
  raw?: string[],
): IrExpr {
  // Normal runtime construction keeps this array aligned with the current
  // ScrArr layout in the backend. The old static-header IR node encoded the
  // pre-sparse layout in LLVM and crashed as soon as a tag read its strings.
  const type = raw ? DYN : arrayOf(STRING);
  const array = (values: string[]): IrExpr => ({ kind: "dynArrLit", elems: values.map((value): IrExpr => ({ kind: "dynFrom", value: { kind: "strLit", value, type: STRING, loc }, type: DYN, loc })), type: DYN, loc });
  const freeze = (value: IrExpr): IrExpr => ({ kind: "libCall", fn: "dyn.freeze", args: [value], type: DYN, loc });
  const checked: IrExpr | null = raw ? freeze({ kind: "libCall", fn: "dyn.defineProperty", args: [array(cooked), { kind: "dynFrom", value: { kind: "strLit", value: "raw", type: STRING, loc }, type: DYN, loc }, { kind: "dynObjLit", fields: [{ key: { kind: "strLit", value: "value", type: STRING, loc }, value: freeze(array(raw)) }], type: DYN, loc }], type: DYN, loc }) : null;
  const key = `templateStringsGlobal:${loc.file}:${expr.template.getStart()}:${raw ? "checked" : "typed"}`;
  let getter = lowerer.widthHelpers.get(key);
  if (!getter) {
    getter = keyedHelperName(lowerer, "%templateStrings.get", key);
    const site = getter.slice(getter.lastIndexOf(".") + 1);
    const globalId = `%g.templateStrings.${site}`;
    const readyId = `%g.templateStringsReady.${site}`;
    lowerer.widthHelpers.set(key, getter);
    lowerer.globalsList.push(
      { id: globalId, name: "%templateStrings", type, mutable: true },
      { id: readyId, name: "%templateStringsReady", type: BOOL, mutable: true },
    );
    lowerer.liftedFns.push({
      name: getter,
      params: [],
      returnType: type,
      locals: [],
      body: [
        {
          kind: "if",
          cond: { kind: "unary", op: "!", operand: varRef(readyId, BOOL, loc), type: BOOL, loc },
          then: [
            {
              kind: "assign",
              localId: globalId,
              value: checked ?? {
                kind: "arrayLit",
                elems: cooked.map((value): IrExpr => ({ kind: "strLit", value, type: STRING, loc })),
                type,
                loc,
              },
              loc,
            },
            { kind: "assign", localId: readyId, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
          ],
          else_: null,
          loc,
        },
        { kind: "return", value: varRef(globalId, type, loc), loc },
      ],
      loc,
    });
  }
  return { kind: "call", callee: getter, args: [], type, loc };
}

/** True when the identifier resolves (through import aliases) to a
   * top-level function declaration of ANY program file (not merely a
   * same-named local shadowing one). Functions declared directly in a
   * FLATTENED namespace block count — splitFiles hoisted them into the
   * same collection lists top-level declarations ride. */
  export function isTopLevelFnSymbol(lowerer: Lowerer, ident: ts.Identifier): boolean {
    const symbol = lowerer.resolveValueSymbol(ident);
    if (symbol && lowerer.staticCallables.get(symbol)?.kind === "declared-function") return true;
    const decl = symbol ? lowerer.checker.declarationsOf(symbol)[0] : undefined;
    return (
      !!decl &&
      ts.isFunctionDeclaration(decl) &&
      (ts.isSourceFile(decl.parent) || (decl.parent !== undefined && lowerer.nsBlocks.get(decl.parent) === "flattened"))
    );
  }

/** One generic function declaration nested in a function body, as its enclosing frame lowered it: an instance per
   * instantiation the enclosing function calls, each a closure over that frame held in its own local. */
interface NestedGenericTable {
  /** The enclosing function's context the instance locals live in (a later lowering of the same body builds anew). */
  ctx: FnCtx;
  /** Binding key → the instance's local (keyed in the frame's scope by a synthetic symbol) and its parameter shapes. */
  byKey: Map<string, { key: ts.Symbol; params: ParamShape[] }>;
  /** Each call site the prescan saw → its binding key. */
  byCall: Map<ts.CallExpression, string>;
  /** Binding keys whose instance did not compile → its type arguments as written (its refusal is reported there). */
  failed?: Map<string, string>;
  /** Each reference that passes the function as a value where a signature is expected → its binding key. */
  byRef?: Map<ts.Identifier, string>;
}
const nestedGenericTables = new WeakMap<Lowerer, Map<ts.FunctionDeclaration | ts.VariableDeclaration, NestedGenericTable>>();
/** The nested generic declaration whose instance is lowering: lambdaSignature admits its type parameters (bound). */
let nestedGenericInstanceDecl: ts.Node | null = null;

/** A generic function declared inside a function (`function sample<T>(values: T[], value: T)` in a UI renderer's
   * createRuntime): it captures the enclosing frame, so it has no module-level home to monomorphize into. Every call of
   * it in the enclosing scope is found up front, its type arguments inferred exactly as a top-level generic call's
   * (inferTypeParamBindings), and each distinct instantiation lowers here as its own closure, the type parameters bound
   * while its signature and body lower, held in a local of the enclosing frame. Calls then call that local
   * (lowerNestedGenericCall). A use of the function other than a call, and a call from its own body to another
   * instantiation, stay refused. */
function lowerNestedGenericFunctionDecl(lowerer: Lowerer, stmt: ts.FunctionDeclaration & { name: ts.Identifier }): IrStmt {
  const symbol = declSymbolOf(lowerer, stmt);
  if (!symbol) lowerer.unsupported("SC1090", stmt, "this function form");
  return lowerNestedGeneric(lowerer, stmt, stmt, stmt.name, symbol, stmt);
}

/** A generic arrow or function expression bound by a `const` inside a function (`const mandatory = <T>(what: string,
   * make: () => T): T => ...` in a UI renderer's instrument pass): its instances as lowerNestedGenericFunctionDecl's,
   * from the declaration on (a const is not hoisted). */
export function lowerNestedGenericBinding(lowerer: Lowerer, decl: ts.VariableDeclaration & { name: ts.Identifier }, fnNode: ts.ArrowFunction | ts.FunctionExpression): IrStmt {
  const symbol = lowerer.checker.getSymbolAtLocation(decl.name);
  const statement = decl.parent?.parent;
  if (!symbol || !statement || !ts.isVariableStatement(statement)) lowerer.unsupported("SC1090", decl, "this binding form");
  return lowerNestedGeneric(lowerer, decl, fnNode, decl.name, symbol, statement);
}

/** True when `decl` is a const binding of a generic arrow or function expression inside a function. */
export function isNestedGenericBinding(decl: ts.Node): decl is ts.VariableDeclaration & { name: ts.Identifier } {
  if (!ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name) || bindingGenericFnNodeOf(decl) === null) return false;
  if ((ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) === 0) return false;
  for (let n: ts.Node | undefined = decl.parent; n !== undefined && !ts.isSourceFile(n); n = n.parent) if (ts.isFunctionLike(n)) return true;
  return false;
}

/** The one key a keyof-constrained type parameter is bound to, spelled for an instance key; "*" when it is not one. */
function literalKeyOf(bound: ts.Type | undefined): string {
  return bound?.isStringLiteralType() ? JSON.stringify(bound.value) : bound?.isNumberLiteralType() ? String(bound.value) : "*";
}

function lowerNestedGeneric(lowerer: Lowerer, key: ts.FunctionDeclaration | ts.VariableDeclaration,
  stmt: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression, nameNode: ts.Identifier, symbol: ts.Symbol,
  statement: ts.Statement): IrStmt {
  const loc = locOf(statement);
  const name = nameNode.text;
  const typeParams = stmt.typeParameters!.map((tp) => {
    const sym = lowerer.checker.getSymbolAtLocation(tp.name);
    if (!sym) lowerer.unsupported("SC1090", stmt, "this function form");
    return sym;
  });
  const info: GenericFnInfo = { decl: stmt, baseName: name, qualifiedName: name, typeParams, instances: new Map() };
  let entry: (typeof lowerer.activeStmtLists)[number] | undefined;
  for (let i = lowerer.activeStmtLists.length - 1; i >= 0; i--) {
    const candidate = lowerer.activeStmtLists[i]!;
    if (candidate.ctx === lowerer.ctx && candidate.stmts.includes(statement)) { entry = candidate; break; }
  }
  if (!entry) throw new InternalCompilerError("lowerer bug: nested generic declaration has no active statement list");
  // The calls: every reference in the declaring scope, outside the function's own body (a self call there is the
  // selfRef of the instance that makes it).
  const calls: ts.CallExpression[] = [];
  const refs: ts.Identifier[] = [];
  const visit = (n: ts.Node): void => {
    if (n === stmt.body) return;
    if (ts.isIdentifier(n) && n !== nameNode && lowerer.resolveValueSymbol(n) === symbol) {
      // A value use where a signature is expected (`push(key, value, apply, json)`) instantiates by that signature
      // (contextualValueBindings); other value uses are refused where they lower (lowerIdentifier).
      if (ts.isCallExpression(n.parent) && n.parent.expression === n) calls.push(n.parent);
      else refs.push(n);
    }
    ts.forEachChild(n, visit);
  };
  if (statement.parent) visit(statement.parent);
  const table: NestedGenericTable = { ctx: lowerer.ctx, byKey: new Map(), byCall: new Map() };
  let tables = nestedGenericTables.get(lowerer);
  if (!tables) nestedGenericTables.set(lowerer, (tables = new Map()));
  tables.set(key, table);
  const keyofTps = keyofConstrainedTypeParams(lowerer, info);
  const pending = new Map<string, { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type>; text: string }>();
  for (const call of calls) {
    const rsig = lowerer.checker.getResolvedSignature(call);
    if (!rsig || rsig.getParameters().length !== stmt.parameters.length) lowerer.unsupported("SC1090", call, "this call form");
    const tsBindings = new Map<ts.Symbol, ts.Type>();
    const bindings = inferTypeParamBindings(lowerer, call, info, rsig, tsBindings);
    // A type parameter constrained by keyof has an instance per literal key, as at top level.
    const key = typeParams.map((tp) => { const t = bindings.get(tp); return (t ? typeKey(t) : "?") + (keyofTps.has(tp) ? `@${literalKeyOf(tsBindings.get(tp))}` : ""); }).join(",");
    table.byCall.set(call, key);
    if (!pending.has(key)) {
      const text = `<${typeParams.map((tp) => { const t = bindings.get(tp); return t ? lowerer.fmt(t) : "?"; }).join(", ")}>`;
      pending.set(key, { bindings, tsBindings, text });
    }
  }
  for (const ref of refs) {
    const found = contextualValueBindings(lowerer, ref, stmt, typeParams);
    if (!found) continue;
    const key = typeParams.map((tp) => typeKey(found.bindings.get(tp)!) + (keyofTps.has(tp) ? `@${literalKeyOf(found.tsBindings.get(tp))}` : "")).join(",");
    (table.byRef ??= new Map()).set(ref, key);
    if (!pending.has(key)) pending.set(key, { ...found, text: `<${typeParams.map((tp) => lowerer.fmt(found.bindings.get(tp)!)).join(", ")}>` });
  }
  const out: IrStmt[] = [];
  let ordinal = 0;
  for (const [key, { bindings, tsBindings, text }] of pending) {
    const prevBindings = lowerer.typeParamBindings, prevTs = lowerer.typeParamTsBindings;
    const prevContext = lowerer.instantiationContext, prevDecl = nestedGenericInstanceDecl;
    lowerer.typeParamBindings = new Map([...(prevBindings ?? []), ...bindings]);
    lowerer.typeParamTsBindings = new Map([...(prevTs ?? []), ...tsBindings]);
    lowerer.instantiationContext = `instantiating '${name}' with ${text}`;
    nestedGenericInstanceDecl = stmt;
    try {
      const { shapes, funcType } = lambdaSignature(lowerer, stmt);
      const instanceName = `${name}%${ordinal++}`;
      const keySymbol = { escapedName: instanceName, name: instanceName, flags: 0 } as unknown as ts.Symbol;
      const local = declareContextLocal(lowerer.ctx, instanceName, funcType, true, keySymbol, undefined);
      // Declared before the body lowers, as lowerNestedFunctionDecl does: a sibling may capture the slot.
      entry.out.push({ kind: "varDecl", localId: local.id, init: null, loc });
      let init: IrExpr;
      try {
        init = lowerer.lowerLambda(stmt);
      } catch (err) {
        // One instantiation that does not compile (its refusal is reported) leaves the others: only its calls fail.
        if (!(err instanceof PoisonError) || pending.size === 1) throw err;
        (table.failed ??= new Map()).set(key, text);
        continue;
      }
      if (init.type.kind === "func" && !typeEquals(local.type, init.type)) local.type = init.type;
      out.push({ kind: "assign", localId: local.id, value: init, loc });
      table.byKey.set(key, { key: keySymbol, params: shapes });
    } finally {
      lowerer.typeParamBindings = prevBindings;
      lowerer.typeParamTsBindings = prevTs;
      lowerer.instantiationContext = prevContext;
      nestedGenericInstanceDecl = prevDecl;
    }
  }
  return { kind: "block", body: out, loc };
}

/** The type arguments a nested generic function takes where it is passed as a value into a slot whose signature is
   * known (`same: (a: T, b: T) => boolean` given `json = <T>(a: T, b: T) => ...`): each type parameter that types one of
   * the function's parameters directly (`a: T`) is that parameter's type in the slot's one call signature. Null when the
   * slot has no single signature or a type parameter is not found so. */
function contextualValueBindings(lowerer: Lowerer, ref: ts.Identifier, decl: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
  typeParams: ts.Symbol[]): { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type> } | null {
  // An argument of a call: its parameter in the call's resolved (instantiated) signature, since the contextual type
  // of an argument to a generic call still names the callee's own type parameters.
  let slot: ts.Type | undefined;
  const call = ref.parent;
  if (call && ts.isCallExpression(call) && call.expression !== ref) {
    const index = call.arguments.indexOf(ref);
    const params = index >= 0 ? lowerer.checker.getResolvedSignature(call)?.getParameters() : undefined;
    if (params && index < params.length) slot = lowerer.checker.getTypeOfSymbol(params[index]!);
  }
  slot ??= lowerer.checker.getContextualType(ref);
  const sigs = slot ? lowerer.checker.getCallSignatures(slot) : [];
  if (sigs.length !== 1) return null;
  const slotParams = sigs[0]!.getParameters();
  const bindings = new Map<ts.Symbol, IrType>(), tsBindings = new Map<ts.Symbol, ts.Type>();
  decl.parameters.forEach((p, i) => {
    const t = p.type;
    if (!t || !ts.isTypeReferenceNode(t) || t.typeArguments || !ts.isIdentifier(t.typeName) || i >= slotParams.length) return;
    const tp = lowerer.checker.getSymbolAtLocation(t.typeName);
    if (!tp || !typeParams.includes(tp) || tsBindings.has(tp)) return;
    const tsType = lowerer.checker.getTypeOfSymbol(slotParams[i]!);
    const irType = lowerer.mapTypeOf(tsType);
    if (!irType) return;
    tsBindings.set(tp, tsType);
    bindings.set(tp, irType);
  });
  return typeParams.every((tp) => bindings.has(tp)) ? { bindings, tsBindings } : null;
}

/** A nested generic function passed as a value where its instance for the slot's signature was lowered
   * (contextualValueBindings): that instance's local. Null otherwise. */
export function lowerNestedGenericValue(lowerer: Lowerer, expr: ts.Identifier): IrExpr | null {
  const symbol = lowerer.resolveValueSymbol(expr);
  const decl = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
  const table = decl ? nestedGenericTables.get(lowerer)?.get(decl as ts.FunctionDeclaration | ts.VariableDeclaration) : undefined;
  if (!table || !lowerer.fnStack.includes(table.ctx)) return null;
  const key = table.byRef?.get(expr);
  const instance = key === undefined ? undefined : table.byKey.get(key);
  if (!instance) return null;
  const local = lowerer.resolveKey(instance.key);
  if (!local || local.type.kind !== "func") return null;
  return { kind: "varRef", localId: local.id, type: local.type, loc: locOf(expr) };
}

/** A call of a generic function nested in a function body: a call of the instance closure its binding key names
   * (lowerNestedGenericFunctionDecl), lowering the declaration first when the call comes before it (JS hoists it).
   * Null when the callee is no such function. */
function lowerNestedGenericCall(lowerer: Lowerer, expr: ts.CallExpression & { expression: ts.Identifier }): IrExpr | null {
  const symbol = lowerer.resolveValueSymbol(expr.expression);
  const decl = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
  if (!symbol || !decl) return null;
  if (!(ts.isFunctionDeclaration(decl) && decl.typeParameters && decl.body && !lowerer.isTopLevelFnSymbol(expr.expression)) && !isNestedGenericBinding(decl)) return null;
  const live = (): NestedGenericTable | undefined => {
    const table = nestedGenericTables.get(lowerer)?.get(decl);
    return table && lowerer.fnStack.includes(table.ctx) ? table : undefined;
  };
  let table = live();
  if (!table && ts.isFunctionDeclaration(decl) && predeclareForwardFnDecl(lowerer, symbol)) table = live();
  const name = decl.name && ts.isIdentifier(decl.name) ? decl.name.text : "?";
  if (!table) lowerer.unsupported("SC1090", expr, `this call of the generic nested function '${name}'`);
  const key = table.byCall.get(expr);
  const instance = key === undefined ? undefined : table.byKey.get(key);
  const failed = key === undefined ? undefined : table.failed?.get(key);
  if (!instance && failed !== undefined) lowerer.unsupported("SC1090", expr, `a call of the generic nested function '${name}' instantiated with ${failed}, which does not compile (its refusal is reported at the declaration),`);
  if (!instance) lowerer.unsupported("SC1090", expr, `a call of the generic nested function '${name}' from its own body with other type arguments`);
  const local = lowerer.resolveKey(instance.key);
  if (!local || local.type.kind !== "func") throw new InternalCompilerError(`lowerer bug: no instance local for '${name}'`);
  const loc = locOf(expr);
  const args = lowerer.completeArgs(expr.arguments, instance.params, loc, expr);
  return { kind: "callValue", callee: { kind: "varRef", localId: local.id, type: local.type, loc }, args, type: local.type.ret, loc };
}

/** Nested `function name(...) {...}`: declare the mutable function binding
   * before lowering its body, then initialize it with the lifted closure.
   * The early declaration is observable only when another nested closure
   * captures the binding: its box must exist before either side of a mutual
   * recursion cycle builds its closure. Forward source references use the
   * same split declaration/assignment through predeclareForwardFnDecl.
   * Self-references inside the body lower to `selfRef`, not a capture: a box
   * holding its own closure would be an RC cycle. */
  export function lowerNestedFunctionDecl(lowerer: Lowerer, stmt: ts.FunctionDeclaration): IrStmt {
    if (!stmt.name) lowerer.unsupported("SC1090", stmt, "anonymous function declarations");
    if (stmt.typeParameters) return lowerNestedGenericFunctionDecl(lowerer, stmt as ts.FunctionDeclaration & { name: ts.Identifier });
    const { funcType } = lowerer.lambdaSignature(stmt);
    // Function declaration bindings are mutable in JavaScript. More
    // importantly, putting the empty slot into the owning statement list
    // BEFORE lowerLambda lets a sibling lowered from that body capture this
    // local's eventual box. The local object may become boxed while either
    // body lowers; backends inspect its final shape when emitting varDecl.
    const local = lowerer.declareLocal(stmt.name, stmt.name.text, funcType, true);
    let declared = false;
    for (let i = lowerer.activeStmtLists.length - 1; i >= 0; i--) {
      const entry = lowerer.activeStmtLists[i]!;
      if (entry.ctx !== lowerer.ctx || !entry.stmts.includes(stmt)) continue;
      entry.out.push({ kind: "varDecl", localId: local.id, init: null, loc: locOf(stmt) });
      declared = true;
      break;
    }
    if (!declared) {
      throw new InternalCompilerError("lowerer bug: nested function declaration has no active statement list");
    }
    const init = lowerer.lowerLambda(stmt);
    // Body inference may settle a JS return differently from the initial
    // checker signature. Publish that same ABI on the hoisted binding and
    // every mutable capture of it before callers are lowered.
    if (init.type.kind === "func" && !typeEquals(local.type, init.type)) {
      local.type = init.type;
      for (const fn of lowerer.liftedFns) for (const capture of fn.captures ?? []) {
        if (capture.localId === local.id) capture.type = init.type;
      }
    }
    return { kind: "assign", localId: local.id, value: init, loc: locOf(stmt) };
  }

/** A `.then`/`.catch` handler (arrow or function expression) whose result is a promise on some paths and a plain value
   * on others (`idle.then(outcome => outcome.kind === "rejected" ? loss : outcome)`, a UI renderer's device teardown): under
   * native dyn it returns that value untyped, and the derived promise adopts it as JavaScript adopts any thenable. */
  function thenHandlerMixedResult(lowerer: Lowerer, node: ts.Node): boolean {
    if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node)) || node.type || !nativeDyn() || !browserTarget()) return false;
    const call = node.parent;
    if (!call || !ts.isCallExpression(call) || !call.arguments.includes(node as ts.Expression) || !ts.isPropertyAccessExpression(call.expression)) return false;
    const member = call.expression.name.text;
    if (member !== "then" && member !== "catch") return false;
    const signatures = lowerer.checker.getCallSignatures(lowerer.typeOf(node));
    if (signatures.length !== 1) return false;
    const parts = ts.constituentTypes(lowerer.checker.getReturnTypeOfSignature(signatures[0]!));
    const isPromise = (t: ts.Type): boolean => t.getSymbol()?.name === "Promise";
    return parts.some(isPromise) && parts.some((t) => !isPromise(t));
  }

/** Signature checks + param shapes + IR func type for any lambda-like
   * node. The func type's params are the ABI types: optional/default params
   * become `T | undefined`, and typed rest becomes one packed-array slot.
   * requireExactArityValue decides whether that completed ABI may escape. */
  /** Whether `node` is the expression of a `return` in the function being lowered, and that function's result is
   * a function type promising a value (`() => number`, not `() => void`): the lambda's value reaches the caller. */
  function returnedIntoValueSlot(lowerer: Lowerer, node: ts.Node): boolean {
    let parent: ts.Node | undefined = node.parent;
    while (parent !== undefined && ts.isParenthesizedExpression(parent)) parent = parent.parent;
    if (parent === undefined || !ts.isReturnStatement(parent) || !parent.expression) return false;
    const result = lowerer.ctx.returnType;
    return result.kind === "func" && result.ret.kind !== "void";
  }

  export function lambdaSignature(lowerer: Lowerer, node: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration,): { shapes: ParamShape[]; funcType: IrType & { kind: "func" } } {
    if (!node.body) lowerer.unsupported("SC1090", node, "function overload signatures");
    // A JS replacement of a native stream's write method receives the
    // actual call tuple, including overloads and omitted arguments. Node's
    // contextual overload signature cannot define this closure's ABI.
    if (isJsSourceFile(node.getSourceFile()) && !node.type &&
        (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
        node.parameters.every((param) => !param.type && !param.dotDotDotToken && !param.initializer) &&
        ts.isBinaryExpression(node.parent) && node.parent.right === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.parent.left) && node.parent.left.name.text === "write" &&
        lowerer.isStdlibMember(node.parent.left)) {
      const receiver = lowerer.lowerExpr(node.parent.left.expression);
      if (receiver.type.kind === "dyn") {
        const shapes: ParamShape[] = node.parameters.map(() => ({ type: DYN, mode: "required" }));
        return { shapes, funcType: funcTypeFromParamShapes(shapes, DYN) };
      }
    }
    const erased = (p: ts.TypeParameterDeclaration): boolean => lowerer.typeParamBindings?.get(lowerer.checker.getSymbolAtLocation(p.name)!) === ERASED;
    if (node.typeParameters && nestedGenericInstanceDecl !== node && !(ts.isMethodDeclaration(node) && node.typeParameters.every(erased))) {
      // Generic function-like forms monomorphize only where a static home
      // exists: top-level generic function declarations, generic methods
      // (class and object-literal), and module-scope never-reassigned
      // bindings initialized with a generic arrow/function expression —
      // all collected before this path. Everything else lambda-shaped
      // (arguments, IIFEs, default exports, nested declarations) has no
      // per-instantiation story and stays out.
      lowerer.unsupported(
        "SC1090",
        node,
        ts.isMethodDeclaration(node)
          ? "generic methods"
          : ts.isFunctionDeclaration(node)
            ? "generic nested functions (only top-level generic function declarations are supported)"
            : "generic arrow/function expressions outside a never-reassigned module-scope binding (only `const f = <T>(x: T) => ...` bindings and top-level generic function declarations monomorphize)",
      );
    }
    const shapes = lowerer.paramShapes(node.parameters);
    // Error-first callbacks captured by native filesystem adapters receive
    // the selected runtime overload. Ambient contextual inference can pick
    // the string overload even when options request a Buffer.
    if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && ts.isCallExpression(node.parent) &&
        node.parent.arguments.at(-1) === node) {
      const builtin = ts.isPropertyAccessExpression(node.parent.expression) ? lowerer.builtinMemberOf(node.parent.expression)
        : ts.isIdentifier(node.parent.expression) ? lowerer.builtinImportOf(node.parent.expression) : null;
      if (builtin?.module === "fs" && builtin.member !== "rename" && builtinModuleFnOf(lowerer, builtin.module, builtin.member)?.fn === "fs.callbackCall") {
        for (let index = 0; index < shapes.length; index++) {
          if (!node.parameters[index]?.type) {
            shapes[index]!.type = DYN;
            if (shapes[index]!.bodyType) shapes[index]!.bodyType = DYN;
          }
        }
      }
    }
    // A concise arrow over an h2-only stream/session call (`() =>
    // req.stream.destroy()`): the call ALWAYS throws on this lowering
    // (stream is undefined — the streamUndefCall precedent), so the body
    // is throw-only and the declared return type (ServerHttp2Stream,
    // unmappable) must not decide the ABI — void, the `never` stance.
    let ret =
      ts.isArrowFunction(node) && !ts.isBlock(node.body) && isStreamUndefCallExpr(lowerer, node.body)
        ? VOID
        : thenHandlerMixedResult(lowerer, node) ? DYN
        : lowerer.declaredReturnType(node, node);
    ret = lowerer.runtimeOptionalFunctionReturnType(node, ret);
    // A contextually-typed arrow/function EXPRESSION whose slot signature
    // returns a composite type the inferred return doesn't spell adopts
    // the slot's return as its ABI: `(n) => work()` (inferring Promise<void>) against
    // an `(n) => Promise<void> | void` field must RETURN that union — the
    // body's returns coerce into it per return site (arm values wrap;
    // width-coercible records rebuild into their arm — the runJobs
    // `{ data, id }` literal against `Buffer | string | GeneratedOutput`),
    // a void body's implicit completion becomes the undefined arm, and the
    // closure VALUE matches the slot exactly (no runtime re-tag exists for
    // func returns). tsc vetted the assignability — a return the coercion
    // path can't carry fences per site with its own actionable message.
    // ASYNC lambdas adopt through the promise: an inferred Promise<record>
    // against a Promise<union> slot returns the union promise (the fiber's
    // returns coerce; the spawn-wrapper ABI still returns a promise).
    // jsval-returning bodies stay out (adoption would force validated
    // exits the writer never asked for).
    // Array and record returns also need the destination during literal
    // construction: a callback building IrStmt[] must wrap each element at
    // that recursive layout instead of first inferring narrower arrays.
    // An async OBJECT-LITERAL method adopts like an async lambda (its slot
    // is the member's type below); class methods keep their own ABI.
    const isAsyncLike =
      (!ts.isMethodDeclaration(node) || ts.isObjectLiteralExpression(node.parent)) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    const innerRet = isAsyncLike && ret.kind === "promise" ? ret.inner : ret;
    // Union-inferred returns adopt too (a mixed-return body inferring a
    // SUB-union of the slot's union — adopting is a no-op when the two
    // already agree); only jsval stays out.
    // An unannotated OBJECT-LITERAL METHOD (`{ bind(eng, sig) { return {...} } }`
    // typed by an interface) adopts the same way: its slot is the member's
    // type in the literal's contextual type (a method declaration has no
    // contextual type of its own), and its returned literal is built at the
    // slot's layout.
    const literalMethod = ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent) && !node.type &&
      !node.asteriskToken && ts.isIdentifier(node.name);
    if (
      (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || literalMethod) &&
      (!isAsyncLike || ret.kind === "promise") &&
      innerRet.kind !== "jsval"
    ) {
      // The slot's signature: the contextual type stripped of its nullish
      // parts (an OPTIONAL callback field's context is the whole
      // `(...) | undefined` union) with exactly one call signature — and
      // declared in USER code: stdlib callback slots (flatMap's
      // `U | readonly U[]`, sort comparators) have intrinsic lowerings
      // that inspect the INFERRED type, so they must not widen.
      const memberSlot = (): ts.Type | undefined => {
        const m = node as ts.MethodDeclaration;
        const literalType = lowerer.checker.getContextualType(m.parent as ts.ObjectLiteralExpression);
        const member = literalType ? lowerer.checker.getPropertyOfType(literalType, (m.name as ts.Identifier).text) : undefined;
        return member ? lowerer.checker.getTypeOfSymbol(member) : undefined;
      };
      const ctxType = literalMethod ? memberSlot() : lowerer.checker.getContextualType(node as ts.Expression);
      const ctxSigs = ctxType
        ? lowerer.checker.getCallSignatures(lowerer.checker.getNonNullableType(ctxType))
        : [];
      const ctxDecl = ctxSigs.length === 1 ? lowerer.checker.signatureDeclaration(ctxSigs[0]!) : undefined;
      const ctxRetRaw =
        ctxDecl && !ctxDecl.getSourceFile().isDeclarationFile
          ? lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(ctxSigs[0]!))
          : null;
      // An async lambda's value is always a promise: against a slot returning
      // `void | Promise<T>` (a union holding one promise arm) the adoptable
      // inner is that arm's T; the closure then wraps into the union slot.
      const ctxPromiseArms = isAsyncLike && ctxRetRaw?.kind === "union"
        ? (lowerer.unions.get(ctxRetRaw.unionId)?.arms ?? []).filter((arm): arm is IrType & { kind: "promise" } => arm.kind === "promise")
        : [];
      const ctxRet =
        isAsyncLike && ctxRetRaw?.kind === "promise" ? ctxRetRaw.inner
          : isAsyncLike && ctxRetRaw?.kind === "union" ? (ctxPromiseArms.length === 1 ? ctxPromiseArms[0]!.inner : null)
            : ctxRetRaw;
      if (
        (ctxRet?.kind === "union" || ctxRet?.kind === "array" || ctxRet?.kind === "record") &&
        (innerRet.kind !== "void" || (ctxRet.kind === "union" && lowerer.armTag(ctxRet.unionId, UNDEFINED_T) >= 0))
      ) {
        ret = isAsyncLike ? { kind: "promise", inner: ctxRet } : ctxRet;
      }
      // A VOID slot discards the callback's result (TS's void-returning
      // assignability rule; JS ignores the value), so an UNANNOTATED
      // sync lambda adopts void regardless of what its body infers —
      // `() => socket.destroy()` infers Socket (destroy returns `this`
      // for chaining) but the error-listener slot never looks. Stdlib
      // slots included: no intrinsic lowering inspects an inferred
      // return where its own declared slot is void. Async lambdas stay
      // out (the spawn-wrapper ABI must still return a promise), and an
      // explicit return annotation keeps its word.
      // A lambda RETURNED from the function being lowered reaches that
      // function's caller, which observes its value: the checker's void
      // contextual type there comes from an outer assignment target that
      // discards the enclosing function's own result (`{ on: (h) => () =>
      // seen.push("y") }` against a `(h) => void` field types the inner
      // arrow `() => number` while its contextual type is `() => void`).
      // Its own return type survives (upstream 6014bb4ea).
      if (
        !isAsyncLike &&
        !node.type &&
        ret.kind !== "void" &&
        ctxSigs.length === 1 &&
        !returnedIntoValueSlot(lowerer, node) &&
        // A slot whose void is only JavaScript inference (a parameter defaulted to `noop = () => {}`) is no contract:
        // the parameter is untyped, and its caller's value is what calls through it return.
        !(ctxDecl !== undefined && isJsSourceFile(ctxDecl.getSourceFile()) && ts.isFunctionLike(ctxDecl) && !ctxDecl.type && !hasExplicitJsDocReturn(ctxDecl)) &&
        !!(lowerer.checker.getReturnTypeOfSignature(ctxSigs[0]!).flags & ts.TypeFlags.Void)
      ) {
        ret = VOID;
      }
    }
    ret = lowerer.contextualFunctionReturns.get(node) ?? ret;
    // A plain JS function reading `arguments` receives one hidden dyn
    // array. With named parameters, the array contains every actual
    // argument and only ES modules are admitted: sloppy-mode arguments
    // alias named parameters. Arrows inherit the enclosing `arguments`.
    // Under native TS any a TypeScript function value takes the same ABI:
    // dynamic callers may pass more arguments than it declares.
    const hasRest = shapes.some((s) => s.mode === "rest" || s.mode === "dynRest" || s.mode === "islandRest");
    const usesArguments =
      !hasRest &&
      (ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) &&
      (isJsSourceFile(node.getSourceFile()) || nativeAnyEnabled()) &&
      bodyReadsArguments(node);
    if (usesArguments) {
      if (node.parameters.length > 0 || ts.isMethodDeclaration(node)) {
        const classMethod = ts.isMethodDeclaration(node) &&
          (ts.isClassDeclaration(node.parent) || ts.isClassExpression(node.parent));
        // A sloppy function whose parameters never show their aliasing (argumentsAliasUnobservable) is exact in the
        // strict form, as in an ES module.
        if (!classMethod && !isNodeEsmFile(node.getSourceFile(), lowerer.program) && !hasUseStrictPrologue(node.getSourceFile()) &&
            !(node.parameters.length > 0 && argumentsAliasUnobservable(node))) {
          lowerer.unsupported("SC1090", node, "parameterized 'arguments' outside an ES module (sloppy-mode parameter aliases)");
        }
      }
      // experimentalTsUntyped: such a function is called with anything (a decorator of a constructor parameter is given
      // undefined for its `key: string`), so a parameter the body never names takes anything.
      if (tsUntyped() && !isJsSourceFile(node.getSourceFile())) node.parameters.forEach((param, i) => {
        const shape = shapes[i];
        if (shape?.mode === "required" && ts.isIdentifier(param.name) && !namesIdentifier(node.body, param.name.text)) shapes[i] = { ...shape, type: DYN };
      });
      shapes.push({ type: DYN, mode: "arguments" });
    }
    // `async (list) => list[0]` written for a `<T>(list: T[]) => Promise<T>`: its T is untyped, the promise is one all the same.
    if (tsUntyped() && ret.kind === "dyn" && !ts.isAccessor(node) && !node.asteriskToken && node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) ret = { kind: "promise", inner: DYN };
    const funcType = funcTypeFromParamShapes(shapes, ret);
    return { shapes, funcType };
  }

/** Lifts an arrow function / function expression / nested declaration /
   * object-literal shorthand method to a module-level function and yields
   * the `closure` expression creating it. */
  /** A TypeScript object-literal method (or a function-expression property value) whose body names its receiver: the
   * receiver is the call-time `this`, as in JavaScript, held as a checked-dynamic value (any object may be passed by
   * call/apply/bind or by extracting the method), and arrows inside capture it lexically. Under experimentalTsUntyped any
   * function expression (`renderer.list = function (token) { return this.item(token); }`). */
  export function objectLiteralReceiverMethod(node: ts.Node): boolean {
    if (isJsSourceFile(node.getSourceFile())) return false;
    const owner = ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) ? node.parent
      : ts.isFunctionExpression(node) && ts.isPropertyAssignment(node.parent) && node.parent.initializer === node ? node.parent.parent : undefined;
    if (owner === undefined || !ts.isObjectLiteralExpression(owner)) return tsUntyped() && ts.isFunctionExpression(node) && namesOwnThis(node.body);
    return !!(node as ts.FunctionLikeDeclaration).body && namesOwnThis((node as ts.FunctionLikeDeclaration).body!);
  }

  function namesIdentifier(node: ts.Node | undefined, name: string): boolean {
    return node !== undefined && (ts.isIdentifier(node) && node.text === name || (ts.forEachChild(node, (child) => namesIdentifier(child, name) || undefined) ?? false));
  }

  function namesOwnThis(node: ts.Node): boolean {
    if (ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isAccessor(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node)) return false;
    if (node.kind === ts.SyntaxKind.ThisKeyword) return true;
    return ts.forEachChild(node, namesOwnThis) ?? false;
  }

  /** Whether a plain JavaScript function declaration holds its receiver from its entry, as a function expression always
   * does (typedLambda): an arrow inside it reads `this` (the arrow runs on its own call, as a callback or after the
   * function returned, when the call-time receiver is the arrow's caller's), or it is a generator reading `this` (its
   * body runs at next()). A function reading `this` only directly keeps the call-time read. */
  function holdsReceiver(decl: ts.FunctionLikeDeclaration): boolean {
    const body = decl.body;
    if (!body) return false;
    if (decl.asteriskToken) return namesOwnThis(body);
    const inArrow = (node: ts.Node): boolean => ts.isArrowFunction(node) ? namesOwnThis(node.body)
      : ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isAccessor(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node) ? false
      : ts.forEachChild(node, inArrow) ?? false;
    return ts.forEachChild(body, inArrow) ?? false;
  }

  /** `this` held from the function's entry: the call-time receiver (a generator's, captured when it was made). */
  function receiverAtEntry(receiver: IrLocal, generator: boolean, loc: SrcLoc): IrStmt {
    return { kind: "varDecl", localId: receiver.id, init: { kind: "libCall", fn: generator ? "dyn.generatorThis" : "dyn.this", args: [], type: DYN, loc }, loc };
  }

  /** Whether a call's value is discarded: the expression of an expression statement (through parentheses and `void`). */
  function resultDiscarded(expr: ts.Expression): boolean {
    let node: ts.Node = expr;
    while (ts.isParenthesizedExpression(node.parent) || ts.isVoidExpression(node.parent)) node = node.parent;
    return ts.isExpressionStatement(node.parent);
  }

  /** The checker's name of a typed array type. */
  const TYPED_ARRAY_TYPE = /^(?:Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|Float16|Float32|Float64|BigInt64|BigUint64)Array$/;

/** The references to a nested function declaration in its scope that use it as a value: every one but a call's callee
   * (the declaration's own name excluded). */
  function nestedDeclValueReferences(lowerer: Lowerer, decl: ts.FunctionDeclaration & { name: ts.Identifier }): ts.Identifier[] {
    const symbol = lowerer.checker.getSymbolAtLocation(decl.name);
    const refs: ts.Identifier[] = [];
    if (!symbol || !decl.parent) return refs;
    const visit = (n: ts.Node): void => {
      if (ts.isIdentifier(n) && n !== decl.name && lowerer.resolveValueSymbol(n) === symbol) {
        let site: ts.Node = n;
        while (ts.isParenthesizedExpression(site.parent)) site = site.parent;
        if (!(ts.isCallExpression(site.parent) && site.parent.expression === site)) refs.push(n);
      }
      ts.forEachChild(n, visit);
    };
    visit(decl.parent);
    return refs;
  }

/** The type-parameter bindings a generic arrow's contextual signature fixes: each parameter spelled `T` (or `T | undefined`
   * / `T | null`) takes the contextual parameter's type (less its nullish part). Null unless every type parameter binds
   * and maps. */
  function contextualGenericBindings(lowerer: Lowerer, node: ts.ArrowFunction | ts.FunctionExpression):
    { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type> } | null {
    const contextual = lowerer.checker.getContextualType(node);
    if (!contextual) return null;
    const signatures = lowerer.checker.getCallSignatures(contextual);
    if (signatures.length !== 1) return null;
    const contextParams = signatures[0]!.getParameters();
    const typeParams = node.typeParameters!.map((tp) => lowerer.checker.getSymbolAtLocation(tp.name));
    if (typeParams.some((tp) => tp === undefined)) return null;
    const tsBindings = new Map<ts.Symbol, ts.Type>();
    const typeParamOf = (typeNode: ts.TypeNode): ts.Symbol | undefined => {
      if (!ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName) || typeNode.typeArguments) return undefined;
      const symbol = lowerer.checker.getSymbolAtLocation(typeNode.typeName);
      return typeParams.find((tp) => tp === symbol);
    };
    node.parameters.forEach((param, i) => {
      const contextParam = contextParams[i];
      if (!param.type || !contextParam) return;
      const actual = lowerer.checker.getTypeOfSymbol(contextParam);
      const direct = typeParamOf(param.type);
      if (direct && !tsBindings.has(direct)) { tsBindings.set(direct, actual); return; }
      if (ts.isUnionTypeNode(param.type)) {
        const others = param.type.types.filter((t) => typeParamOf(t) === undefined);
        const tp = param.type.types.map(typeParamOf).find((t) => t !== undefined);
        const nullishOnly = others.every((t) => t.kind === ts.SyntaxKind.UndefinedKeyword ||
          (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword));
        if (tp && nullishOnly && !tsBindings.has(tp)) tsBindings.set(tp, lowerer.checker.getNonNullableType(actual));
      }
    });
    const bindings = new Map<ts.Symbol, IrType>();
    for (const tp of typeParams) {
      const bound = tsBindings.get(tp!);
      const mapped = bound ? lowerer.mapTypeOf(bound) : null;
      if (!mapped) return null;
      bindings.set(tp!, mapped);
    }
    return { bindings, tsBindings };
  }

  type LambdaNode = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration;

  export function lowerLambda(lowerer: Lowerer, node: LambdaNode): IrExpr {
    if (!tsUntyped() || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) || isJsSourceFile(node.getSourceFile())) return typedLambda(lowerer, node);
    // A function value keeps one signature: its own type parameters, and those of the signature it is written for
    // (`get: (key) => key.make()` for a `get<T>(key: Key<T>): T`), are untyped (experimentalTsUntyped).
    return retrying(lowerer, node, () => typedLambda(lowerer, node), () => {
      const own = (node.typeParameters ?? []).map((tp) => lowerer.checker.getSymbolAtLocation(tp.name));
      const context = ts.isFunctionDeclaration(node) ? undefined : ts.isMethodDeclaration(node) ? lowerer.typeOf(node.name) : lowerer.checker.getContextualType(node);
      const signatures = context ? (context.isUnionType() ? ts.constituentTypes(context) : [context]).flatMap((type) => lowerer.checker.getCallSignatures(type)) : [];
      const bound = lowerer.typeParamBindings;
      const open = [...own, ...signatures.flatMap((signature) => signature.getTypeParameters().map((type) => type.getSymbol()))]
        .filter((symbol): symbol is ts.Symbol => symbol !== undefined && !bound?.has(symbol));
      if (open.length === 0) return null;
      const previousDecl = nestedGenericInstanceDecl;
      lowerer.typeParamBindings = new Map([...(bound ?? []), ...open.map((symbol) => [symbol, ERASED] as const)]);
      nestedGenericInstanceDecl = node;
      try {
        return typedLambda(lowerer, node);
      } finally {
        lowerer.typeParamBindings = bound;
        nestedGenericInstanceDecl = previousDecl;
      }
    });
  }

  function typedLambda(lowerer: Lowerer, node: LambdaNode): IrExpr {
    const prepared = (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) ? lowerer.preparedClassFactories.get(node) : undefined;
    if (prepared) return prepared;
    // A generic arrow or function expression whose context instantiates it (`.filter(<T,>(entry: T | undefined): entry is
    // T => entry !== undefined)` in a UI renderer's instrument pass): one instance, its type parameters bound from the
    // contextual signature's parameter types.
    if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && node.typeParameters && nestedGenericInstanceDecl !== node) {
      const bound = contextualGenericBindings(lowerer, node);
      if (bound) {
        const prevBindings = lowerer.typeParamBindings, prevTs = lowerer.typeParamTsBindings, prevDecl = nestedGenericInstanceDecl;
        lowerer.typeParamBindings = new Map([...(prevBindings ?? []), ...bound.bindings]);
        lowerer.typeParamTsBindings = new Map([...(prevTs ?? []), ...bound.tsBindings]);
        nestedGenericInstanceDecl = node;
        try {
          return typedLambda(lowerer, node);
        } finally {
          lowerer.typeParamBindings = prevBindings;
          lowerer.typeParamTsBindings = prevTs;
          nestedGenericInstanceDecl = prevDecl;
        }
      }
    }
    const loc = locOf(node);
    const signature = lowerer.lambdaSignature(node);
    const { shapes } = signature;
    let { funcType } = signature;
    // Reflected JS methods receive the caller's actual `this`, which may
    // be a Proxy or a descriptor-created object rather than the class.
    // Fluent methods must return that receiver without a class cast.
    if (ts.isMethodDeclaration(node) && isJsSourceFile(node.getSourceFile()) &&
        !node.type && !node.asteriskToken && !hasExplicitJsDocReturn(node) && returnsOnlyThis(node)) {
      funcType = { ...funcType, ret: funcType.ret.kind === "promise" ? { ...funcType.ret, inner: DYN } : DYN };
    }
    // A lambda IS a value: the completed-ABI rule applies at birth. The
    // contextual (target) type decides — `(x?: number) => void` may flow
    // into a slot annotated `(x: number | undefined) => void` (same ABI
    // signature), anything else is fenced. Nested function declarations
    // aren't expressions and are always fenced; an object-literal method
    // judges by its member's type in the literal's contextual type.
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      // A nested function declaration is a value only where a reference uses it as one: a call completes omitted
      // arguments itself (completeArgs over the local's ABI). Each other reference is judged by the type it flows
      // into, as a lambda is at birth (`return { frames }` under the runtime interface's `frames(count?: number)`).
      for (const ref of nestedDeclValueReferences(lowerer, node as ts.FunctionDeclaration & { name: ts.Identifier })) lowerer.requireExactArityValue(ref, ref, shapes, funcType);
    } else if (!(ts.isMethodDeclaration(node) && isJsSourceFile(node.getSourceFile()) &&
        canBoxFuncIntoDyn(funcType, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))) lowerer.requireExactArityValue(
      node,
      ts.isArrowFunction(node) || ts.isFunctionExpression(node) ||
        (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent)) ? node : null,
      shapes,
      funcType,
    );
    const nameIdent =
      !ts.isArrowFunction(node) && node.name && ts.isIdentifier(node.name) ? node.name : null;
    const baseName = nameIdent ? nameIdent.text : "";
    const fnName = lowerer.closureName(locOf(node), baseName ? `_${baseName}` : "");
    // Named function expressions/declarations can self-reference by name; an
    // object-literal method's name is a PROPERTY, not a binding — no self.
    const selfSymbol =
      nameIdent && !ts.isMethodDeclaration(node) && !ts.isAccessor(node)
        ? (lowerer.checker.getSymbolAtLocation(nameIdent) ?? null)
        : null;

    // Async lambdas — object-literal async METHODS included (a method in
    // an object literal is a function value in a record field; no vtable
    // exists to dispatch through): the VALUE's type returns Promise<T>,
    // the lifted body returns the inner T (a `return v` fulfills with v).
    const isAsync =
      !ts.isAccessor(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
    const isGenerator = node.asteriskToken !== undefined;
    if (isAsync && !isGenerator && funcType.ret.kind !== "promise") lowerer.badType(node, lowerer.typeOf(node));
    // Generator lambdas (function* expressions and object-literal
    // *methods): the VALUE's type returns the generator; the lifted body
    // returns the TReturn channel (a `return v` is the done-value).
    if (
      isGenerator &&
      (funcType.ret.kind !== "generator" || (funcType.ret.async === true) !== isAsync)
    ) lowerer.badType(node, lowerer.typeOf(node));
    let bodyReturn = isGenerator
      ? lowerer.genBodyReturnType(funcType.ret)
      : lowerer.bodyReturnType(isAsync, funcType.ret);

    const fnCtx = newFnCtx(true, selfSymbol, funcType, bodyReturn);
    const inferredSignature = isJsSourceFile(node.getSourceFile()) && !node.type ? lowerer.checker.getSignatureFromDeclaration(node) : undefined;
    const returnsConstructor = inferredSignature && producesConstructor(lowerer, lowerer.checker.getReturnTypeOfSignature(inferredSignature));
    if (isJsSourceFile(node.getSourceFile()) && !node.type && !isAsync && !isGenerator &&
        (bodyReturn.kind === "classval" || bodyReturn.kind === "date" || bodyReturn.kind === "symbol" || bodyReturn.kind === "record" ||
          (bodyReturn.kind === "dyn" || bodyReturn.kind === "func") && returnsConstructor)) {
      fnCtx.inferReturn = { entries: [] };
    }
    fnCtx.inheritsArguments = ts.isArrowFunction(node);
    fnCtx.isAsync = isAsync;
    if (isGenerator && funcType.ret.kind === "generator") {
      fnCtx.generator = generatorMeta(lowerer, funcType.ret);
    }
    const diagsBefore = lowerer.diags.length;
    lowerer.fnStack.push(fnCtx);
    try {
      const { params, prologue } = lowerer.declareParams(node.parameters, shapes);
      // Checked JavaScript functions take their receiver from the call site.
      // Store it as this function's binding so escaping arrows capture it,
      // and a method nested inside another method never captures its owner.
      if (isJsSourceFile(node.getSourceFile()) && !ts.isArrowFunction(node) || objectLiteralReceiverMethod(node)) {
        const receiver = lowerer.declareThis(DYN);
        prologue.unshift({ kind: "varDecl", localId: receiver.id, init: { kind: "libCall", fn: isGenerator ? "dyn.generatorThis" : "dyn.this", args: [], type: DYN, loc }, loc });
      }
      // The synthetic trailing dyn-array param carries `arguments`.
      // Parameterized functions receive all actual arguments; zero-param
      // functions receive the same array through their rest ABI.
      if (funcType.rest && funcType.restAbi === undefined && !shapes.some((s) => s.mode === "dynRest" || s.mode === "islandRest")) {
        const argsLocal = lowerer.declareHiddenLocal("%arguments", DYN);
        params.push({ localId: argsLocal.id, name: "%arguments", type: DYN });
        fnCtx.argumentsLocal = argsLocal;
      }
      if (isJsSourceFile(node.getSourceFile()) && !ts.isArrowFunction(node) &&
          shapes.length === 1 && shapes[0]?.mode === "dynRest" && bodyReadsArguments(node)) {
        const argsLocal = lowerer.declareHiddenLocal("%arguments", DYN);
        prologue.push({ kind: "varDecl", localId: argsLocal.id, init: {
          kind: "dynInvoke", recv: varRef(params[0]!.localId, DYN, loc), method: "slice",
          calleeName: "Array.prototype.slice", args: [], type: DYN, loc,
        }, loc });
        fnCtx.argumentsLocal = argsLocal;
      }

      let body: IrStmt[];
      if (ts.isBlock(node.body!)) {
        body = lowerer.lowerStmts(node.body!.statements);
      } else {
        // Bare-expression arrow body: `x => e` is `x => { return e; }`
        // (or an expression statement when the signature returns void — or
        // when a union-returning signature wraps a void expression, whose
        // value is the implicit undefined arm appended below).
        const bodyExpr = node.body as ts.Expression;
        if (bodyReturn.kind === "void") {
          // `() => undefined` — the return type maps to void (standalone
          // undefined IS void in the type mapping) and the body value is a
          // bare unit literal: a pure no-op, dropped rather than tripping
          // the validator's bare-unitLit rule (typeCheckReturnExpression).
          // A `void e` body rides the statement lowering (the value is
          // discarded here, so the operand evaluates for effect alone —
          // `(name) => void doThing(name)`, the fire-and-forget arrow). A
          // conditional body does the same so its void arms become lazy
          // statement branches instead of a forbidden void-valued ternary.
          let stripped: ts.Expression = bodyExpr;
          while (ts.isParenthesizedExpression(stripped)) stripped = stripped.expression;
          if (ts.isVoidExpression(stripped) || ts.isConditionalExpression(stripped)) {
            body = [lowerer.lowerExprStatement(stripped)];
          } else {
            const value = lowerer.lowerExpr(bodyExpr);
            body = value.kind === "unitLit" ? [] : [{ kind: "exprStmt", expr: value, loc: locOf(node.body!) }];
          }
        } else if (isAsync && !fnCtx.inferReturn && lowerer.mixesThenable(lowerer.typeOf(bodyExpr))) {
          // `async (p) => (await has(p)) ? read(p) : null`: a promise or a plain value, adopted as a `return` of it is.
          body = [lowerer.lowerReturnStmt(bodyExpr, locOf(node.body!))];
        } else {
          // Concise and block bodies use the same destination layout for
          // fresh literals. Async bodies must inspect promises first.
          let value = isAsync || fnCtx.inferReturn ? lowerer.lowerExpr(bodyExpr) : lowerer.lowerExprExpecting(bodyExpr, bodyReturn);
          // An async concise body whose value is itself a promise
          // (`async () => p`): the async machinery RESOLVES the returned
          // thenable into the function's own promise — lowerReturnValue's
          // await-through, applied to the implicit return.
          if (isAsync && value.type.kind === "promise" && bodyReturn.kind !== "promise") {
            value = { kind: "awaitExpr", value, type: value.type.inner, loc: value.loc };
          }
          body =
            value.type.kind === "void" && lowerer.wrappedUndefined(bodyReturn, locOf(node.body!))
              ? [{ kind: "exprStmt", expr: value, loc: locOf(node.body!) }]
              : [
                  {
                    kind: "return",
                    value: fnCtx.inferReturn ? value : lowerer.coerceInto(bodyExpr, value, bodyReturn),
                    loc: locOf(node.body!),
                  },
                ];
          if (fnCtx.inferReturn && body[0]?.kind === "return") fnCtx.inferReturn.entries.push({ stmt: body[0], node: bodyExpr });
        }
      }
      if (fnCtx.inferReturn) {
        bodyReturn = resolveInferredReturn(lowerer, { returnType: bodyReturn }, fnCtx.inferReturn, body, node);
        funcType = { ...funcType, ret: bodyReturn };
        fnCtx.returnType = bodyReturn;
      }
      body = [...prologue, ...body];
      // Bare-expression bodies never pass through lowerStmts, so the
      // lib-boundary chokepoint runs here (idempotent for block bodies,
      // whose statements were already walked). A fence poisons the
      // enclosing statement — the lambda IS part of it.
      body = lowerSurplusCalls(lowerer, body);
      enforceLibBoundary(lowerer, body);
      appendImplicitUndefinedReturn(lowerer, body, bodyReturn, loc);

      const ctx = lowerer.ctx;
      const lifted: IrFunction = {
        name: fnName,
        sourceName: jsFuncNameOf(node) ?? "<anonymous>",
        // A method or accessor's value is named by its key ("m", "get x"), as JS names it: a class's static method
        // defined on the class object, an object literal's method.
        ...(jsMethodNameOf(node) !== undefined ? { jsName: jsMethodNameOf(node)!, displayName: jsMethodNameOf(node)! } : {}),
        jsLength: jsLengthOf(node.parameters),
        ...(!isAsync && !isGenerator && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node)) ? { ownsPrototype: true as const } : {}),
        params,
        returnType: bodyReturn,
        locals: ctx.locals,
        captures: ctx.captures!,
        body,
        loc,
      };
      if (isAsync) lifted.async = true;
      if (fnCtx.generator) lifted.generator = fnCtx.generator;
      const sourceText = functionSourceText(lowerer, node);
      if (sourceText !== undefined) lifted.sourceText = sourceText;
      lowerer.liftedFns.push(lifted);
      return { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
    } catch (e) {
      // JS sources defer LAMBDA poisons like function declarations
      // (lowerFunction's catch, lambda form — entry the function-level
      // deferral): a fenced concise body (`(list) => new Intl.ListFormat
      // (...).format(list)` — the error-message list-join idiom) would
      // otherwise poison the ENCLOSING statement, stopping module init
      // where Node only stops when the lambda is CALLED. The value
      // compiles as a capture-free closure over a runtimeFence body —
      // calling throws the first captured diagnostic at its source
      // position. ICEs (SC9001) stay compile errors, exactly like
      // lowerStmts; probe mode (diagSink) keeps the poison.
      if (!(e instanceof PoisonError)) throw e;
      if (!defersRefusals(node.getSourceFile())) throw e;
      const params: IrParam[] = funcType.params.map((t, i) => ({ localId: `%pf${i}`, name: `%pf${i}`, type: t }));
      // A REST-MARKED value type hides one synthetic trailing dyn-array
      // param in the lifted function (the boxed call thunk fills it) —
      // the fence lambda must spell that slot too or the validator's
      // closure-signature check trips (SC9001). Island rest types SPELL
      // their trailing engine-array param, so funcType.params already
      // covers those.
      if (funcType.rest === true && funcType.restAbi === undefined) {
        params.push({ localId: "%pfrest", name: "%pfrest", type: DYN });
      }
      const fence = lowerer.deferToRuntimeFence(diagsBefore, node, {
        kind: "closure",
        name: fnName,
        params,
        returnType: bodyReturn,
        type: funcType,
        ...(isAsync ? { async: true as const } : {}),
        ...(fnCtx.generator ? { generator: fnCtx.generator } : {}),
      });
      if (!fence) throw e;
      return fence;
    } finally {
      lowerer.fnStack.pop();
    }
  }

/** `p.then(f)` / `p.catch(handler)` / `p.finally(cb)` — fiber-level
   * DESUGARS. Each synthesizes a small async wrapper (lifted like a
   * lambda) and calls it with the receiver, so promise machinery,
   * microtask ordering, and rejection bookkeeping all ride the existing
   * await path:
   *
   *   p.then(f)    ≡ (async (pp, f) => { return f(await pp); })(p, f)
   *   p.catch(h)   ≡ (async (pp) => { try { return await pp; } catch (e) { <h's body> } })(p)
   *   p.finally(f) ≡ (async (pp, f) => { try { const v = await pp; f(); return v; } catch (e) { f(); throw e; } })(p, f)
   *
   * Node-exact by construction: the wrapper's await parks on pending
   * receivers and takes the settled-await microtask hop otherwise; the
   * catch handler's parameter binds the rejection reason as a CAUGHT
   * local — the typed-catch machinery (instanceof/typeof narrowing,
   * rethrow) IS the handler's surface; a handler throw rejects the
   * result; a handler falling off its end resolves with undefined
   * (checker-typed — the result union carries the arm); an unawaited
   * rejected result enters the unhandled-rejection ledger. The catch
   * HANDLER must be an inline arrow/function expression: its parameter
   * becomes the catch binding, and a handler VALUE would need a
   * caught-typed closure parameter, which cannot exist. finally takes
   * any () => void closure (its callback sees no arguments). then takes
   * a fulfillment handler and optionally a rejection handler; a
   * promise-returning handler flattens through the async
   * return path, a receiver rejection passes through untouched (the
   * wrapper's await re-throws it), and a handler throw rejects the
   * result — the spec's onFulfilled rules by construction. Null for
   * non-promise receivers and other members. */
  /** The storage type behind a promise-valued expression whose CHECKER type
   * has no mapping — the dynamic-import receiver rule (--dynamic): a direct
   * `import("...")` call is the island promise itself; an identifier bound
   * to a promise-of-jsval local or module global answers the binding's
   * type. Null everywhere else. */
  function islandPromiseStorageTypeOf(lowerer: Lowerer, e: ts.Expression): IrType | null {
    const direct = lowerer.dynamic
      ? importCallHandleType(lowerer, e)
      : staticImportNamespaceType(lowerer, e);
    if (direct?.kind === "promise") return direct;
    if (!ts.isIdentifier(e)) return null;
    const local = lowerer.resolveLocal(e);
    if (local?.type.kind === "promise" &&
        (local.type.inner.kind === "jsval" || local.type.inner.kind === "moduleNs")) return local.type;
    if (local) return null;
    let sym = lowerer.checker.getSymbolAtLocation(e);
    if (sym && sym.flags & ts.SymbolFlags.Alias) sym = lowerer.checker.getAliasedSymbol(sym);
    const g = sym ? lowerer.globalsBySymbol.get(sym) : undefined;
    if (g?.type.kind === "promise" &&
        (g.type.inner.kind === "jsval" || g.type.inner.kind === "moduleNs")) return g.type;
    return null;
  }

/** Marks an INLINE then-handler's unannotated identifier parameters for
   * the island-handle (jsval) binding type — paramShape's early-out. Only
   * the inline arrow/function forms qualify: a handler VALUE keeps its own
   * declared signature (and the settled-type equality check below). */
  function markJsvalHandlerParams(lowerer: Lowerer, handler: ts.Expression): void {
    let e = handler;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (!ts.isArrowFunction(e) && !ts.isFunctionExpression(e)) return;
    for (const p of e.parameters) {
      if (ts.isIdentifier(p.name) && p.type === undefined && !p.dotDotDotToken && !p.initializer) {
        lowerer.jsvalParamOverrides.add(p);
      }
    }
  }

  function markModuleNsHandlerParams(
    lowerer: Lowerer,
    handler: ts.Expression,
    type: IrType & { kind: "moduleNs" },
  ): void {
    let e = handler;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (!ts.isArrowFunction(e) && !ts.isFunctionExpression(e)) return;
    for (const p of e.parameters) {
      // A destructured namespace (`({ C }) => C(...)`) reads its exports by name, as `ns.C` does.
      const destructured = ts.isObjectBindingPattern(p.name) && p.name.elements.every((el) => !el.dotDotDotToken);
      if ((ts.isIdentifier(p.name) || destructured) && !p.dotDotDotToken && !p.initializer) {
        lowerer.moduleNsParamOverrides.set(p, type);
      }
    }
  }

export function lowerPromiseMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    // `p?.then(f)` over a receiver the checker types non-nullable (a stub
    // device's `lost?.then`): the chain cannot short-circuit, so it is the
    // plain call. A nullable receiver keeps the optional-chain path.
    if (call.questionDotToken || access.questionDotToken) {
      if (call.questionDotToken) return null;
      const recvTs = lowerer.typeOf(access.expression);
      const parts = recvTs.isUnionType() ? ts.constituentTypes(recvTs) : [recvTs];
      if (parts.some((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void | ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0)) return null;
    }
    const member = access.name.text;
    if (member !== "then" && member !== "catch" && member !== "finally") return null;
    let recvT = lowerer.mapTypeOf(lowerer.typeOf(access.expression)) ?? dynFallbackType(lowerer, access.expression, lowerer.typeOf(access.expression));
    // A dynamic-import promise under an unmappable checker type
    // (`Promise<typeof import("./m")>` — module-namespace types have no
    // static mapping): the BINDING holds the island promise
    // (importCallHandleType / the island-HANDLE var rules), so the storage
    // type is the receiver's truth. Direct `import("./m").then(...)`
    // spells the same promise with no binding at all.
    if (!recvT) recvT = islandPromiseStorageTypeOf(lowerer, access.expression);
    if (recvT?.kind !== "promise") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const loc = locOf(call);
    // Handler-less spellings — `p.then()`, `p.catch()`, `p.finally()`,
    // and the explicit `undefined`/`null` handler: the spec substitutes
    // identity/thrower/no-op, so each is the PASSTHROUGH promise — a
    // fresh promise settling exactly as the receiver does (never the
    // receiver itself: `p.catch() !== p` in JS). Detected here; built
    // after the receiver lowers below.
    const isAbsentHandler = (a: ts.Expression | undefined): boolean => {
      if (a === undefined) return true;
      let e = a;
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      return e.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isIdentifier(e) && e.text === "undefined" &&
          (lowerer.typeOf(e).flags & ts.TypeFlags.Undefined) !== 0);
    };
    const passthrough =
      call.arguments.length === 0 ||
      (call.arguments.length === 1 && isAbsentHandler(call.arguments[0]));
    if (call.arguments.length !== 1 && !passthrough && !(member === "then" && call.arguments.length === 2)) {
      lowerer.noLowering(
        `${member} with ${call.arguments.length} arguments`,
        call,
        member === "then"
          ? "the supported form takes a fulfillment handler and an optional rejection handler"
          : `the supported form takes exactly one ${member === "catch" ? "inline handler" : "callback"}`,
      );
    }
    // The receiver evaluates FIRST, in the enclosing function, like JS.
    let receiver = lowerer.lowerExpr(access.expression);
    // A PACKAGE-returned promise lowers as an island value (jsval): the
    // promise lives in the engine, so bridge it — a static promise the
    // engine promise settles (fulfillment = the retained handle or void,
    // rejection = the bridged reason) — and desugar over the BRIDGE
    // exactly like a native receiver. This is the classic CLI entry line,
    // `program.parseAsync(process.argv).catch(handler)`.
    if (receiver.type.kind === "jsval") {
      receiver = {
        kind: "jsBridgePromise",
        value: receiver,
        type: { kind: "promise", inner: recvT.inner.kind === "void" ? VOID : JSVAL },
        loc,
      };
    }
    // An untyped receiver declared a promise (`let r = source(), lost = r.blob()` with `r` untyped; a device's `lost`, a
    // queue's `onSubmittedWorkDone()`): it may be the page's own promise, whatever payload its declaration names. It takes
    // PromiseResolve's step (the promise.resolve intrinsic over an untyped value): a compiled promise is itself, the
    // page's is adopted, and the handlers see the settled value untyped.
    if (receiver.type.kind === "dyn" && nativeDyn() && browserTarget()) {
      receiver = llvmLaneTarget() ? { kind: "libCall", fn: "dyn.promiseResolve", args: [receiver, dynUndefinedExpr(loc)], type: { kind: "promise", inner: DYN }, loc }
        : { kind: "intrinsic", name: "promise.resolve", args: [receiver], type: { kind: "promise", inner: DYN }, loc };
    }
    if (receiver.type.kind === "dyn" && lowerer.dynConvertible(recvT)) receiver = lowerer.coerceInto(access.expression, receiver, recvT);
    if (receiver.type.kind !== "promise") {
      // mapTypeOf said promise but the value lowered as something else —
      // a lowering gap, named rather than ICEd on.
      lowerer.unsupported("SC1090", call, `'.${member}' on this receiver`);
    }
    // The wrapper types follow the RECEIVER's promise type (the bridge's
    // promise-of-jsval for package receivers, the mapped type otherwise);
    // typed uses of the settled value exit through coerceInto below.
    const promT = receiver.type;
    const inner = promT.inner;
    // An untyped handler may hold no function (`then(a, b) { return promise.then(a, b); }` called with one argument): JavaScript
    // ignores it, so the derived promise settles as the receiver did. A function boxed here is one.
    const unlessFunction = (handler: IrExpr | undefined, localId: string, then: IrStmt[]): IrStmt[] => handler?.type.kind !== "dyn" || handler.kind === "dynFrom" && handler.value.type.kind === "func" ? [] : [{
      kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "function", value: varRef(localId, DYN, loc), type: BOOL, loc }, type: BOOL, loc }, then, else_: null, loc }];
    // A handler whose own type is no function (`then(op)` compiled for a call that passes null).
    const heldHandler = (value: IrExpr): IrExpr => {
      // A handler with a hidden trailing parameter (a function that reads `arguments` in strict code, or takes a rest list)
      // is called through the checked-dynamic boundary, which fills that parameter as it does for any JavaScript call;
      // a direct call would pass the settled value alone.
      if (value.type.kind === "func" && funcHiddenParamCount(value.type) > 0 &&
          canBoxFuncIntoDyn(value.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))
        return { kind: "dynFrom", value, type: DYN, loc: value.loc };
      return nativeDyn() && value.type.kind !== "func" && value.type.kind !== "dyn" && lowerer.dynConvertible(value.type) ? lowerer.coerceToExpected(value, DYN) : value;
    };

    if (passthrough) {
      // The absent-handler forms: a lifted `async (p) => await p` — the
      // fresh promise adopts p's settlement exactly (fulfillment value
      // through the await, rejection through the await's rethrow), which
      // IS the spec's identity/thrower/no-op substitution for all three
      // members. An argument expression, when present, is undefined/null
      // by construction — nothing to evaluate.
      const fnName = lowerer.closureName(loc, `_${member}pass`);
      const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT], ret: promT };
      const fnCtx = newFnCtx(true, null, funcType, inner);
      fnCtx.isAsync = true;
      lowerer.fnStack.push(fnCtx);
      try {
        const pLocal = lowerer.declareHiddenLocal("p", promT);
        const awaitE: IrExpr = {
          kind: "awaitExpr",
          value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
          type: inner,
          loc,
        };
        const body: IrStmt[] =
          inner.kind === "void"
            ? [{ kind: "exprStmt", expr: awaitE, loc }, { kind: "return", value: null, loc }]
            : [{ kind: "return", value: awaitE, loc }];
        const ctx = lowerer.ctx;
        const lifted: IrFunction = {
          name: fnName,
          params: [{ localId: pLocal.id, name: pLocal.name, type: promT }],
          returnType: inner,
          locals: ctx.locals,
          captures: ctx.captures!,
          body,
          loc,
          async: true,
        };
        lowerer.liftedFns.push(lifted);
        const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
        return { kind: "callValue", callee: closure, args: [receiver], type: promT, loc };
      } finally {
        lowerer.fnStack.pop();
      }
    }

    if (member === "then") {
      if (call.arguments.length === 2) {
        const fulfilledNode = call.arguments[0]!;
        const rejectedNode = call.arguments[1]!;
        const fulfilledAbsent = isAbsentHandler(fulfilledNode);
        const rejectedAbsent = isAbsentHandler(rejectedNode);
        // An untyped handler (an `any`/`unknown` value): the checker inferred the result from `any`; the derived promise
        // settles with whatever a handler returns, so the result is a promise of an untyped value and both handlers are
        // called through the checked-dynamic tree, their results adopted.
        const untypedHandlers = (!fulfilledAbsent && untypedHandler(lowerer, fulfilledNode)) || (!rejectedAbsent && untypedHandler(lowerer, rejectedNode));
        const resultT = untypedHandlers ? { kind: "promise" as const, inner: DYN } : promiseCallResultType(lowerer, call);
        if (resultT?.kind !== "promise") {
          lowerer.noLowering("then with these handlers", call, "the result must be a representable promise");
        }
        const R = resultT.inner;
        if (!fulfilledAbsent && inner.kind === "jsval") markJsvalHandlerParams(lowerer, fulfilledNode);
        if (!fulfilledAbsent && inner.kind === "moduleNs") markModuleNsHandlerParams(lowerer, fulfilledNode, inner);
        // A handler whose result may be a promise (`Promise<T>`, or a union with a promise arm): its result adopts.
        const mayReturnPromise = (ret: IrType): boolean => ret.kind === "promise" || (ret.kind === "dyn" && nativeDyn()) ||
          (ret.kind === "union" && (lowerer.unions.get(ret.unionId)?.arms.some((arm) => arm.kind === "promise") ?? false));
        const boxHandler = (node: ts.Expression, allowDirect: boolean): { value: IrExpr; direct: boolean; returnsPromise: boolean } => {
          const value = heldHandler(lowerer.lowerExpr(node));
          if (untypedHandlers) {
            if (value.type.kind === "dyn") return { value, direct: false, returnsPromise: true };
            if (value.type.kind === "func" && value.type.params.length <= 1 &&
                canBoxFuncIntoDyn(value.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
              return { value: { kind: "dynFrom", value, type: DYN, loc }, direct: false, returnsPromise: true };
            }
          }
          if (allowDirect && value.type.kind === "func" && value.type.params.length <= 1 &&
              (value.type.params.length === 0 || (inner.kind !== "void" && typeEquals(value.type.params[0]!, inner)))) {
            return { value, direct: true, returnsPromise: mayReturnPromise(value.type.ret) };
          }
          if (value.type.kind === "dyn") return { value, direct: false, returnsPromise: false };
          if (value.type.kind === "func" && value.type.params.length <= 1 &&
              canBoxFuncIntoDyn(value.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
            return { value: { kind: "dynFrom", value, type: DYN, loc }, direct: false, returnsPromise: mayReturnPromise(value.type.ret) };
          }
          lowerer.unsupported("SC1090", node, "then handlers that cannot be called with one value");
        };
        // Evaluate both callback expressions before the wrapper runs, in source order.
        const fulfilled = fulfilledAbsent ? null : boxHandler(fulfilledNode, true);
        const rejected = rejectedAbsent ? null : boxHandler(rejectedNode, false);
        const fnName = lowerer.closureName(loc, "_then2");
        const paramTypes: IrType[] = [promT, ...(fulfilled ? [fulfilled.value.type] : []), ...(rejected ? [DYN] : [])];
        const funcType: IrType & { kind: "func" } = { kind: "func", params: paramTypes, ret: resultT };
        const fnCtx = newFnCtx(true, null, funcType, R);
        fnCtx.isAsync = true;
        lowerer.fnStack.push(fnCtx);
        try {
          const pLocal = lowerer.declareHiddenLocal("p", promT);
          const fLocal = fulfilled ? lowerer.declareHiddenLocal("f", fulfilled.value.type) : null;
          const rLocal = rejected ? lowerer.declareHiddenLocal("r", DYN) : null;
          const eLocal = lowerer.declareHiddenLocal("e", CAUGHT);
          const vLocal = inner.kind === "void" ? null : lowerer.declareHiddenLocal("v", inner);
          const awaitE: IrExpr = {
            kind: "awaitExpr",
            value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
            type: inner,
            loc,
          };
          // Native targets declare the settled value before the try: the
          // fulfillment callback after the catch reads it, and a local's
          // value is owned by the statement list that declares it. The
          // WasmGC lowering keeps the fork's form.
          const vBeforeTry = vLocal !== null && !browserTarget();
          if (vBeforeTry) vLocal.mutable = true;
          const tryBody: IrStmt[] = vLocal
            ? [vBeforeTry
              ? { kind: "assign", localId: vLocal.id, value: awaitE, loc }
              : { kind: "varDecl", localId: vLocal.id, init: awaitE, loc }]
            : [{ kind: "exprStmt", expr: awaitE, loc }];
          const resultOf = (value: IrExpr, returnsPromise = false): IrStmt[] => {
            const settled: IrExpr = value.type.kind === "promise"
              ? { kind: "awaitExpr", value, type: value.type.inner, loc }
              : awaitPromiseOrUnit(lowerer, value, call, loc, false) ?? (returnsPromise
                ? { kind: "libCall", fn: "async.awaitDyn", args: [value], type: DYN, loc }
                : value);
            return R.kind === "void"
              ? [{ kind: "exprStmt", expr: settled, loc }, { kind: "return", value: null, loc }]
              : [{ kind: "return", value: lowerer.coerceInto(call, settled, R), loc }];
          };
          const rejectedCall: IrExpr | null = rLocal ? {
            kind: "dynCall",
            callee: { kind: "varRef", localId: rLocal.id, type: DYN, loc },
            calleeName: jsFuncNameOf(rejectedNode) ?? "onRejected",
            args: [{ kind: "caughtToDyn", value: { kind: "varRef", localId: eLocal.id, type: CAUGHT, loc }, type: DYN, loc }],
            type: DYN,
            loc,
          } : null;
          const catchBody: IrStmt[] = rejectedCall
            ? [...unlessFunction(rejected?.value, rLocal!.id, [{ kind: "rethrow", localId: eLocal.id, loc }]), ...resultOf(rejectedCall, rejected?.returnsPromise)]
            : [{ kind: "rethrow", localId: eLocal.id, loc }];
          const body: IrStmt[] = [
            ...(vBeforeTry ? [{ kind: "varDecl" as const, localId: vLocal.id, init: null, loc }] : []),
            { kind: "tryCatch", tryBody, catchBody, catchLocalId: eLocal.id, finallyBody: null, loc },
          ];
          // The fulfillment callback sits after the catch so a throw from it
          // rejects the result instead of reaching onRejected.
          if (fLocal) {
            const settled: IrExpr = vLocal
              ? { kind: "varRef", localId: vLocal.id, type: inner, loc }
              : dynUndefinedExpr(loc);
            if (fulfilled!.direct && fLocal.type.kind === "func") {
              body.push(...resultOf({
                kind: "callValue",
                callee: { kind: "varRef", localId: fLocal.id, type: fLocal.type, loc },
                args: fLocal.type.params.length === 0 ? [] : [settled],
                type: fLocal.type.ret,
                loc,
              }));
            } else {
              if (settled.type.kind !== "dyn" &&
                  !dynHoldable(settled.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
                lowerer.unsupported("SC1090", fulfilledNode, "then fulfillment values that cannot cross the checked-dynamic boundary");
              }
              const arg = (): IrExpr => settled.type.kind === "dyn" ? { ...settled } : lowerer.dynFromValue({ ...settled }, loc);
              body.push(...unlessFunction(fulfilled!.value, fLocal.id, resultOf(arg())));
              body.push(...resultOf({
                kind: "dynCall",
                callee: { kind: "varRef", localId: fLocal.id, type: DYN, loc },
                calleeName: jsFuncNameOf(fulfilledNode) ?? "onFulfilled",
                args: [arg()], type: DYN, loc,
              }, fulfilled?.returnsPromise));
            }
          } else if (vLocal) {
            body.push(...resultOf({ kind: "varRef", localId: vLocal.id, type: inner, loc }));
          } else if (R.kind === "void") {
            body.push({ kind: "return", value: null, loc });
          } else {
            body.push({ kind: "return", value: lowerer.coerceInto(call, dynUndefinedExpr(loc), R), loc });
          }
          const ctx = lowerer.ctx;
          const lifted: IrFunction = {
            name: fnName,
            params: [
              { localId: pLocal.id, name: pLocal.name, type: promT },
              ...(fLocal ? [{ localId: fLocal.id, name: fLocal.name, type: fLocal.type }] : []),
              ...(rLocal ? [{ localId: rLocal.id, name: rLocal.name, type: DYN }] : []),
            ],
            returnType: R,
            locals: ctx.locals,
            captures: ctx.captures!,
            body,
            loc,
            async: true,
          };
          lowerer.liftedFns.push(lifted);
          const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
          return { kind: "callValue", callee: closure, args: [receiver, ...(fulfilled ? [fulfilled.value] : []), ...(rejected ? [rejected.value] : [])], type: resultT, loc };
        } finally {
          lowerer.fnStack.pop();
        }
      }
      // The settled value is an island HANDLE: an inline handler's
      // unannotated parameter binds it as jsval, whatever the checker's
      // contextual type spelled (a module-namespace type has no mapping —
      // the handle is the value's only story, isIslandExpr's local rule).
      if (inner.kind === "jsval") markJsvalHandlerParams(lowerer, call.arguments[0]!);
      if (inner.kind === "moduleNs") markModuleNsHandlerParams(lowerer, call.arguments[0]!, inner);
      let cb = heldHandler(lowerer.lowerExpr(call.arguments[0]!));
      // An UNTYPED handler (an `any`/`unknown` parameter or value, whatever function a call site handed in): the checker
      // inferred the result from `any` (for a `Promise<void>` receiver, `Promise<void>`), which is not what the handler
      // returns. JavaScript settles the derived promise with the handler's result, adopting a thenable it returns, so the
      // handler rides the dyn-handler desugar below, whose result is `Promise<dyn>`.
      if (cb.type.kind === "func" && untypedHandler(lowerer, call.arguments[0]!) &&
          canBoxFuncIntoDyn(cb.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
        cb = { kind: "dynFrom", value: cb, type: DYN, loc };
      }
      // A TYPED handler on a DYN-settling promise (the tracePromise
      // result's `.then((value) => ...)` — the checker's generic
      // instantiation typed the parameter, but the settled value is a
      // dyn value): box the handler and ride the dyn-handler desugar
      // below — its call thunk validates the settled value into the
      // declared parameter type (the per-arg dynCheck), Node's own
      // runtime contract for a value that came off the wire untyped.
      if (
        inner.kind === "dyn" &&
        cb.type.kind === "func" &&
        cb.type.params.some((p) => p.kind !== "dyn") &&
        canBoxFuncIntoDyn(cb.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ) {
        cb = { kind: "dynFrom", value: cb, type: DYN, loc };
      }
      // A CHECKED-DYNAMIC handler VALUE (`p.then(common.mustCall())` — the
      // Node-suite wrapper is an untyped rest-args function): the same
      // async desugar with the handler called through the checked-dynamic tree — the
      // settled value boxes (dyn passes through; void arrives as JS's
      // explicit undefined argument), the result promise settles with the
      // handler's dyn result. A receiver rejection passes through the
      // await like the typed path; a value that is no function is ignored.
      if (cb.type.kind === "dyn") {
        const settledToDyn = (v: IrExpr): IrExpr => {
          if (v.type.kind === "dyn") return v;
          if (dynHoldable(v.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
            return lowerer.dynFromValue(v, loc);
          }
          lowerer.unsupported(
            "SC1090",
            call.arguments[0]!,
            `then handlers receiving '${lowerer.fmt(v.type)}' values through an untyped handler (the settled value cannot cross the checked-dynamic tree boundary)`,
          );
        };
        const resultT: IrType & { kind: "promise" } = { kind: "promise", inner: DYN };
        const fnName = lowerer.closureName(loc, "_then");
        const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT, DYN], ret: resultT };
        const fnCtx = newFnCtx(true, null, funcType, DYN);
        fnCtx.isAsync = true;
        lowerer.fnStack.push(fnCtx);
        try {
          const pLocal = lowerer.declareHiddenLocal("p", promT);
          const cbLocal = lowerer.declareHiddenLocal("cb", DYN);
          const awaitE: IrExpr = {
            kind: "awaitExpr",
            value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
            type: inner,
            loc,
          };
          const body: IrStmt[] = [];
          let handlerArgs: IrExpr[];
          if (inner.kind === "void") {
            body.push({ kind: "exprStmt", expr: awaitE, loc });
            handlerArgs = [dynUndefinedExpr(loc)];
          } else {
            const vLocal = lowerer.declareHiddenLocal("v", inner);
            body.push({ kind: "varDecl", localId: vLocal.id, init: awaitE, loc });
            handlerArgs = [settledToDyn({ kind: "varRef", localId: vLocal.id, type: inner, loc })];
          }
          body.push(...unlessFunction(cb, cbLocal.id, [{ kind: "return", value: handlerArgs[0]!, loc }]));
          // The derived promise adopts what the handler returns (a promise or any thenable), as JavaScript resolves it.
          body.push({
            kind: "return",
            value: {
              kind: "libCall", fn: "async.awaitDyn", type: DYN, loc,
              args: [{
                kind: "dynCall",
                callee: { kind: "varRef", localId: cbLocal.id, type: DYN, loc },
                calleeName: jsFuncNameOf(call.arguments[0]!, lowerer) ?? "onFulfilled",
                args: handlerArgs,
                type: DYN,
                loc,
              }],
            },
            loc,
          });
          const ctx = lowerer.ctx;
          const lifted: IrFunction = {
            name: fnName,
            params: [
              { localId: pLocal.id, name: pLocal.name, type: promT },
              { localId: cbLocal.id, name: cbLocal.name, type: DYN },
            ],
            returnType: DYN,
            locals: ctx.locals,
            captures: ctx.captures!,
            body,
            loc,
            async: true,
          };
          lowerer.liftedFns.push(lifted);
          const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
          return { kind: "callValue", callee: closure, args: [receiver, cb], type: resultT, loc };
        } finally {
          lowerer.fnStack.pop();
        }
      }
      if (cb.type.kind !== "func" || cb.type.params.length > 1) {
        lowerer.unsupported(
          "SC1090",
          call.arguments[0]!,
          "then handlers with more than one parameter (the two-argument onRejected form has no lowering — chain .catch(...) instead)",
        );
      }
      const param = cb.type.params[0];
      // A handler that takes more than the promise settles with (`work().then(send)`, where `send` takes any of the page's
      // messages and `work` answers one kind of them): each arm of the settled value is one of the parameter's.
      const armsOf = (t: IrType): readonly IrType[] => t.kind === "union" ? lowerer.unions.get(t.unionId)?.arms ?? [] : [t];
      const wider = param?.kind === "union" && inner.kind !== "void" && armsOf(inner).every((arm) => lowerer.armTag(param.unionId, arm) >= 0);
      // A promise that settles with nothing hands its handler undefined: a parameter of type void is the unit-only slot.
      const absent = param !== undefined && param.kind !== "dyn" && inner.kind === "void" ? lowerer.wrappedUndefined(param, loc) : null;
      if (param !== undefined && !typeEquals(param, inner) && !wider && !absent &&
          !(param.kind === "dyn" && (inner.kind === "void" || lowerer.dynConvertible(inner)))) {
        lowerer.unsupported(
          "SC1090",
          call.arguments[0]!,
          `then handlers whose parameter is not the settled value's type (expected '${lowerer.fmt(inner)}', got '${lowerer.fmt(param)}')`,
        );
      }
      // Inside an optional chain (`device?.lost?.then(...)`) the checker types the call
      // `Promise<T> | undefined`; the chain supplies the undefined arm, so the call lowers to its promise.
      const resultT = promiseCallResultType(lowerer, call);
      if (resultT?.kind !== "promise") {
        lowerer.noLowering(
          "then with this handler's result type",
          call,
          "the combined result must be a representable promise",
        );
      }
      const R = resultT.inner;
      const fnName = lowerer.closureName(loc, "_then");
      const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT, cb.type], ret: resultT };
      const fnCtx = newFnCtx(true, null, funcType, R);
      fnCtx.isAsync = true;
      lowerer.fnStack.push(fnCtx);
      try {
        const pLocal = lowerer.declareHiddenLocal("p", promT);
        const cbLocal = lowerer.declareHiddenLocal("cb", cb.type);
        const awaitE: IrExpr = {
          kind: "awaitExpr",
          value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
          type: inner,
          loc,
        };
        const body: IrStmt[] = [];
        // The settled value: awaited into a local when the handler wants
        // it (a zero-param handler still awaits — the receiver must settle
        // before the handler runs, and a rejection must pass through).
        let handlerArgs: IrExpr[] = [];
        if (param !== undefined && inner.kind !== "void") {
          const vLocal = lowerer.declareHiddenLocal("v", inner);
          body.push({ kind: "varDecl", localId: vLocal.id, init: awaitE, loc });
          handlerArgs = [lowerer.coerceToExpected({ kind: "varRef", localId: vLocal.id, type: inner, loc }, param)];
        } else {
          body.push({ kind: "exprStmt", expr: awaitE, loc });
          if (param !== undefined) handlerArgs = [absent ?? dynUndefinedExpr(loc)];
        }
        const handlerCall: IrExpr = {
          kind: "callValue",
          callee: { kind: "varRef", localId: cbLocal.id, type: cb.type, loc },
          args: handlerArgs,
          type: cb.type.ret,
          loc,
        };
        // The handler's result: promise returns flatten exactly like
        // `return p` in any async body (awaitExpr re-throws rejections —
        // the spec's thenable adoption); everything else coerces into R.
        // A promise-or-absent result (`flag ? p : undefined`, `obj?.load()`) adopts its promise arm likewise; one whose
        // promise arm holds a dyn inner (`found ? null : fetchBytes()`) adopts through its dyn form, as `return v` does.
        const awaitedUnion = awaitPromiseOrUnit(lowerer, handlerCall, call, loc, false) ?? lowerer.adoptReturnedUnion(handlerCall);
        if (R.kind === "void") {
          if (handlerCall.type.kind === "promise") {
            body.push({
              kind: "exprStmt",
              expr: { kind: "awaitExpr", value: handlerCall, type: handlerCall.type.inner, loc },
              loc,
            });
          } else {
            body.push({ kind: "exprStmt", expr: awaitedUnion ?? handlerCall, loc });
          }
          body.push({ kind: "return", value: null, loc });
        } else if (handlerCall.type.kind === "promise" && R.kind !== "promise") {
          const awaited: IrExpr = { kind: "awaitExpr", value: handlerCall, type: handlerCall.type.inner, loc };
          body.push({ kind: "return", value: lowerer.coerceInto(call, awaited, R), loc });
        } else if (awaitedUnion) {
          body.push({ kind: "return", value: lowerer.coerceInto(call, awaitedUnion, R), loc });
        } else if (handlerCall.type.kind === "dyn" && nativeDyn() && R.kind !== "dyn") {
          // An untyped result (a handler answering a promise or a plain value: thenHandlerMixedResult) is adopted as
          // JavaScript adopts any thenable, then checked into the result's type.
          const adopted: IrExpr = { kind: "libCall", fn: "async.awaitDyn", args: [handlerCall], type: DYN, loc };
          body.push({ kind: "return", value: lowerer.coerceInto(call, adopted, R), loc });
        } else {
          body.push({ kind: "return", value: lowerer.coerceInto(call, handlerCall, R), loc });
        }
        const ctx = lowerer.ctx;
        const lifted: IrFunction = {
          name: fnName,
          params: [
            { localId: pLocal.id, name: pLocal.name, type: promT },
            { localId: cbLocal.id, name: cbLocal.name, type: cb.type },
          ],
          returnType: R,
          locals: ctx.locals,
          captures: ctx.captures!,
          body,
          loc,
          async: true,
        };
        lowerer.liftedFns.push(lifted);
        const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
        return { kind: "callValue", callee: closure, args: [receiver, cb], type: resultT, loc };
      } finally {
        lowerer.fnStack.pop();
      }
    }

    if (member === "finally") {
      // JS awaits a promise the callback returns, though its slot is typed
      // `() => void`: an inline callback whose own inferred return is a
      // promise keeps that return instead of adopting the void slot.
      let cbNode: ts.Expression = call.arguments[0]!;
      while (ts.isParenthesizedExpression(cbNode)) cbNode = cbNode.expression;
      if ((ts.isArrowFunction(cbNode) || ts.isFunctionExpression(cbNode)) && !cbNode.type) {
        const sig = lowerer.checker.getSignatureFromDeclaration(cbNode);
        const own = sig ? lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(sig)) : null;
        if (own?.kind === "promise") lowerer.contextualFunctionReturns.set(cbNode, own);
      }
      const cb = lowerer.lowerExpr(call.arguments[0]!);
      // A compiled zero-parameter callback takes the compiled lowering in every
      // lane: JS ignores its result unless it is a promise, which is awaited.
      // (The page's own Promise.prototype.finally would hand back a page
      // promise the static side cannot take back as this compiled promise.)
      const compiledCb = cb.type.kind === "func" && cb.type.params.length === 0 && cb.type.rest !== true;
      if (!compiledCb && lowerer.dynConvertible(promT) && lowerer.dynConvertible(cb.type)) {
        const result: IrExpr = {
          kind: "dynInvoke", recv: lowerer.coerceToExpected(receiver, DYN),
          method: "finally", calleeName: access.getText(),
          args: [lowerer.coerceToExpected(cb, DYN)], type: DYN, loc,
        };
        return lowerer.coerceToExpected(result, promT);
      }
      if (cb.type.kind !== "func" || cb.type.params.length !== 0) {
        lowerer.unsupported(
          "SC1090",
          call.arguments[0]!,
          "finally callbacks with parameters (use () => { ... })",
        );
      }
      const cbRet = cb.type.ret;
      const fnName = lowerer.closureName(loc, "_finally");
      const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT, cb.type], ret: promT };
      const fnCtx = newFnCtx(true, null, funcType, inner);
      fnCtx.isAsync = true;
      lowerer.fnStack.push(fnCtx);
      try {
        const pLocal = lowerer.declareHiddenLocal("p", promT);
        const cbLocal = lowerer.declareHiddenLocal("cb", cb.type);
        const cbCall = (): IrStmt => {
          const invoke: IrExpr = {
            kind: "callValue",
            callee: { kind: "varRef", localId: cbLocal.id, type: cb.type, loc },
            args: [],
            type: cbRet,
            loc,
          };
          // An untyped callback (an `any`/`unknown` value): whatever it returns goes through PromiseResolve, so a
          // thenable is adopted and awaited (its rejection replaces the outcome) and any other value is ignored.
          if (untypedHandler(lowerer, call.arguments[0]!)) {
            const asDyn: IrExpr = cbRet.kind === "dyn" ? invoke
              : cbRet.kind === "void" ? { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: invoke, loc }], result: dynUndefinedExpr(loc), type: DYN, loc }
              : lowerer.coerceToExpected(invoke, DYN);
            return { kind: "exprStmt", expr: { kind: "libCall", fn: "async.awaitDyn", args: [asDyn], type: DYN, loc }, loc };
          }
          // A returned promise is awaited (a rejection replaces the outcome);
          // any other result is ignored.
          // A promise-bearing union (`void | Promise<void>`) is awaited by its
          // runtime arm, like `await cb()`.
          if (cbRet.kind === "union") {
            const def = lowerer.unions.get(cbRet.unionId);
            const promiseTag = def ? def.arms.findIndex((a) => a.kind === "promise") : -1;
            if (def && promiseTag >= 0 && def.arms.every((a, i) => i === promiseTag || isUnitType(a))) {
              const arm = def.arms[promiseTag]!;
              const armInner = arm.kind === "promise" ? arm.inner : VOID;
              const units = def.arms.filter(isUnitType);
              if (armInner.kind === "union" || armInner.kind === "dyn" || armInner.kind === "jsval") {
                lowerer.unsupported("SC1090", call.arguments[0]!, `finally callbacks returning '${lowerer.fmt(cbRet)}'`);
              }
              let type: IrType;
              if (armInner.kind === "void") type = VOID;
              else {
                const arms = [armInner, ...units];
                sortArms(arms);
                type = { kind: "union", unionId: lowerer.unions.intern(arms) };
              }
              return { kind: "exprStmt", expr: { kind: "awaitUnionExpr", value: invoke, promiseTag, type, loc }, loc };
            }
          }
          return { kind: "exprStmt", expr: cbRet.kind === "promise" ? { kind: "awaitExpr", value: invoke, type: cbRet.inner, loc } : invoke, loc };
        };
        // The cleanup runs once: `started` is set before it, so a throw from
        // the cleanup inside the try is not run again by the catch.
        const startedLocal = lowerer.declareLocal(call, "%started", BOOL, true);
        const markStarted = (): IrStmt => ({ kind: "assign", localId: startedLocal.id, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc });
        const awaitE: IrExpr = {
          kind: "awaitExpr",
          value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
          type: inner,
          loc,
        };
        const tryBody: IrStmt[] = [];
        if (inner.kind === "void") {
          tryBody.push({ kind: "exprStmt", expr: awaitE, loc });
          tryBody.push(markStarted());
          tryBody.push(cbCall());
          tryBody.push({ kind: "return", value: null, loc });
        } else {
          const vLocal = lowerer.declareHiddenLocal("v", inner);
          tryBody.push({ kind: "varDecl", localId: vLocal.id, init: awaitE, loc });
          tryBody.push(markStarted());
          tryBody.push(cbCall());
          tryBody.push({
            kind: "return",
            value: { kind: "varRef", localId: vLocal.id, type: inner, loc },
            loc,
          });
        }
        // catch (e) { cb(); throw e; } — a throwing callback replaces the
        // in-flight rejection, exactly the spec's onFinally rule.
        const eLocal = lowerer.declareHiddenLocal("e", CAUGHT);
        const catchBody: IrStmt[] = [
          { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "varRef", localId: startedLocal.id, type: BOOL, loc }, type: BOOL, loc } as IrExpr,
            then: [markStarted(), cbCall()], else_: null, loc },
          { kind: "rethrow", localId: eLocal.id, loc },
        ];
        const ctx = lowerer.ctx;
        const lifted: IrFunction = {
          name: fnName,
          params: [
            { localId: pLocal.id, name: pLocal.name, type: promT },
            { localId: cbLocal.id, name: cbLocal.name, type: cb.type },
          ],
          returnType: inner,
          locals: ctx.locals,
          captures: ctx.captures!,
          body: [
            { kind: "varDecl", localId: startedLocal.id, init: { kind: "boolLit", value: false, type: BOOL, loc }, loc },
            { kind: "tryCatch", tryBody, catchBody, catchLocalId: eLocal.id, finallyBody: null, loc },
          ],
          loc,
          async: true,
        };
        lowerer.liftedFns.push(lifted);
        const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
        return { kind: "callValue", callee: closure, args: [receiver, cb], type: promT, loc };
      } finally {
        lowerer.fnStack.pop();
      }
    }

    // .catch on a DYN-SETTLING promise (the tracePromise result's
    // `.catch((e) => ...)`): the rejection reason is a dyn value, so the
    // handler runs through the checked-dynamic tree — a lifted async helper awaits the
    // receiver, passes fulfillments through as dyn, and on rejection
    // calls the boxed handler with caughtToDyn's identity-preserving
    // snapshot (the dyn-then desugar's catch twin).
    // The same desugar serves a typed promise whose `.catch(handler)` result
    // nothing reads (`void p.catch(report)`, a bare statement) when the
    // handler is a function VALUE rather than an inline literal: the boxed
    // handler gets the caught payload as dyn, and the dyn-settling result is
    // discarded, so its type never meets a typed slot. (Native dyn model: the
    // engine model's converted Error payload fails a later instanceof.)
    // A `.finally(...)` after it passes the result on (`void save().catch(fail).finally(done)`).
    let resultUse: ts.Node | undefined = call.parent;
    while (resultUse && ts.isPropertyAccessExpression(resultUse) && resultUse.name.text === "finally" &&
        ts.isCallExpression(resultUse.parent) && resultUse.parent.expression === resultUse) {
      resultUse = resultUse.parent.parent;
    }
    const discardedResult = (nativeDyn() || !browserTarget()) && resultUse !== undefined && (ts.isVoidExpression(resultUse) || ts.isExpressionStatement(resultUse));
    let handlerExpr: ts.Expression = call.arguments[0]!;
    while (ts.isParenthesizedExpression(handlerExpr)) handlerExpr = handlerExpr.expression;
    const handlerIsValue = !ts.isArrowFunction(handlerExpr) && !ts.isFunctionExpression(handlerExpr);
    if (member === "catch" && (inner.kind === "dyn" || (isJsSourceFile(call.getSourceFile()) || discardedResult && handlerIsValue) &&
        (inner.kind === "void" || lowerer.dynConvertible(inner)))) {
      let cb = heldHandler(lowerer.lowerExpr(call.arguments[0]!));
      if (
        cb.type.kind === "func" &&
        canBoxFuncIntoDyn(cb.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ) {
        cb = { kind: "dynFrom", value: cb, type: DYN, loc };
      }
      if (cb.type.kind === "dyn") {
        const resultT: IrType & { kind: "promise" } = { kind: "promise", inner: DYN };
        const fnName = lowerer.closureName(loc, "_catchdyn");
        const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT, DYN], ret: resultT };
        const fnCtx = newFnCtx(true, null, funcType, DYN);
        fnCtx.isAsync = true;
        lowerer.fnStack.push(fnCtx);
        try {
          const pLocal = lowerer.declareHiddenLocal("p", promT);
          const cbLocal = lowerer.declareHiddenLocal("cb", DYN);
          const eLocal = lowerer.declareHiddenLocal("e", CAUGHT);
          const vLocal = inner.kind === "void" ? null : lowerer.declareHiddenLocal("v", inner);
          const awaited: IrExpr = { kind: "awaitExpr", value: { kind: "varRef", localId: pLocal.id, type: promT, loc }, type: inner, loc };
          const tryBody: IrStmt[] = [
            vLocal ? { kind: "varDecl", localId: vLocal.id, init: awaited, loc } : { kind: "exprStmt", expr: awaited, loc },
            { kind: "return", value: vLocal ? lowerer.coerceToExpected(varRef(vLocal.id, inner, loc), DYN) : dynUndefinedExpr(loc), loc },
          ];
          // The derived promise adopts what the handler returns (a promise or any thenable), as JavaScript resolves it.
          const catchBody: IrStmt[] = [
            ...unlessFunction(cb, cbLocal.id, [{ kind: "rethrow", localId: eLocal.id, loc }]),
            {
              kind: "return",
              value: {
                kind: "libCall", fn: "async.awaitDyn", type: DYN, loc,
                args: [{
                  kind: "dynCall",
                  callee: { kind: "varRef", localId: cbLocal.id, type: DYN, loc },
                  calleeName: jsFuncNameOf(call.arguments[0]!, lowerer) ?? "onRejected",
                  args: [
                    {
                      kind: "caughtToDyn",
                      value: { kind: "varRef", localId: eLocal.id, type: CAUGHT, loc },
                      type: DYN,
                      loc,
                    },
                  ],
                  type: DYN,
                  loc,
                }],
              },
              loc,
            },
          ];
          const body: IrStmt[] = [
            { kind: "tryCatch", tryBody, catchBody, catchLocalId: eLocal.id, finallyBody: null, loc },
          ];
          const ctx = lowerer.ctx;
          const lifted: IrFunction = {
            name: fnName,
            params: [
              { localId: pLocal.id, name: pLocal.name, type: promT },
              { localId: cbLocal.id, name: cbLocal.name, type: DYN },
            ],
            returnType: DYN,
            locals: ctx.locals,
            captures: ctx.captures!,
            body,
            loc,
            async: true,
          };
          lowerer.liftedFns.push(lifted);
          const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
          return { kind: "callValue", callee: closure, args: [receiver, cb], type: resultT, loc };
        } finally {
          lowerer.fnStack.pop();
        }
      }
    }

    // .catch: the handler must be INLINE — its parameter becomes the
    // catch binding.
    let handlerNode: ts.Expression = call.arguments[0]!;
    while (ts.isParenthesizedExpression(handlerNode)) handlerNode = handlerNode.expression;
    if (!ts.isArrowFunction(handlerNode) && !ts.isFunctionExpression(handlerNode)) {
      lowerer.unsupported(
        "SC1090",
        call.arguments[0]!,
        "catch handlers that are not inline function literals (the handler's parameter " +
          "becomes a typed-catch binding, which only an inline `(e) => ...` can receive)",
      );
    }
    if (handlerNode.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      lowerer.unsupported("SC1090", handlerNode, "async catch handlers");
    }
    if (handlerNode.parameters.length > 1) {
      lowerer.unsupported("SC1090", handlerNode, "catch handlers with more than one parameter");
    }
    const param = handlerNode.parameters[0];
    if (param && (!ts.isIdentifier(param.name) || param.dotDotDotToken || param.initializer)) {
      lowerer.unsupported("SC1062", param);
    }
    if (
      param?.type &&
      param.type.kind !== ts.SyntaxKind.AnyKeyword &&
      param.type.kind !== ts.SyntaxKind.UnknownKeyword
    ) {
      lowerer.unsupported(
        "SC1090",
        param,
        "catch handlers with a typed parameter (the reject payload can be any thrown " +
          "value — take `(e)` or `(e: unknown)` and narrow with instanceof)",
      );
    }
    let resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
    // `p.catch(() => undefined)` over a Promise<void>: the checker spells
    // Promise<void | undefined>, which settles with undefined either way —
    // exactly a Promise<void>.
    if (resultT?.kind !== "promise") {
      // Inside an optional chain the call's own type carries `| undefined`.
      const own = lowerer.checker.getNonNullableType(lowerer.typeOf(call));
      const awaited = lowerer.checker.getTypeArguments(own as ts.TypeReference)?.[0];
      const parts = awaited ? ((awaited.flags & ts.TypeFlags.Union) !== 0 ? awaited.getTypes() ?? [] : [awaited]) : [];
      if (parts.length > 0 && parts.every((t) => (t.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)) !== 0)) {
        resultT = { kind: "promise", inner: VOID };
      }
    }
    if (resultT?.kind !== "promise") {
      lowerer.noLowering(
        "catch with this handler's result type",
        call,
        "the combined result must be representable — a handler with no return value over a " +
          "non-void promise makes the result 'T | void': return a fallback of the promise's " +
          "own type, or annotate the handler `(): undefined =>` for the T | undefined result",
      );
    }
    const R = resultT.inner;
    const fnName = lowerer.closureName(loc, "_catch");
    const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT], ret: resultT };
    const fnCtx = newFnCtx(true, null, funcType, R);
    // The handler's body lowers inline in this wrapper: an ARROW handler
    // sees the enclosing `this` and `arguments` (lexical), as a lowered
    // arrow does (`p.catch((e) => { if (!this.disposed) ... })` in a method).
    fnCtx.inheritsArguments = ts.isArrowFunction(handlerNode);
    fnCtx.isAsync = true;
    lowerer.fnStack.push(fnCtx);
    try {
      const pLocal = lowerer.declareHiddenLocal("p", promT);
      const awaitE: IrExpr = {
        kind: "awaitExpr",
        value: { kind: "varRef", localId: pLocal.id, type: promT, loc },
        type: inner,
        loc,
      };
      const tryBody: IrStmt[] =
        R.kind === "void"
          ? [
              { kind: "exprStmt", expr: awaitE, loc },
              { kind: "return", value: null, loc },
            ]
          : [{ kind: "return", value: lowerer.coerceInto(call, awaitE, R), loc }];
      // The handler body lowers as the catch clause, its parameter bound
      // as the CAUGHT local — exactly `catch (e) { ... }`.
      let catchLocalId: string | null = null;
      let catchBody: IrStmt[];
      lowerer.scopes.push(new Map());
      try {
        if (param && ts.isIdentifier(param.name)) {
          catchLocalId = lowerer.declareLocal(param.name, param.name.text, CAUGHT, false).id;
        }
        const hb = handlerNode.body;
        if (ts.isBlock(hb)) {
          catchBody = lowerer.lowerStmts(hb.statements);
        } else if (R.kind === "void") {
          // `() => undefined`: a unit literal has no effect to keep.
          const effect = lowerer.lowerExpr(hb);
          catchBody = effect.kind === "unitLit" ? [] : [{ kind: "exprStmt", expr: effect, loc: locOf(hb) }];
        } else {
          // Bare-expression handler: `(e) => v` (promise results flatten
          // through the async-return path, like any `return v`).
          catchBody = [{ kind: "return", value: lowerer.lowerReturnValue(hb), loc: locOf(hb) }];
        }
      } finally {
        lowerer.scopes.pop();
      }
      // A handler falling off its end resolves with undefined — the
      // checker already typed R with the undefined arm; the appended wrap
      // also satisfies the validator's always-returns analysis.
      if (R.kind === "union") {
        const def = lowerer.unions.get(R.unionId);
        const undefTag = def ? def.arms.findIndex((a) => a.kind === "undefinedT") : -1;
        if (undefTag >= 0) {
          catchBody.push({
            kind: "return",
            value: {
              kind: "unionWrap",
              unionId: R.unionId,
              tag: undefTag,
              value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc },
              type: R,
              loc,
            },
            loc,
          });
        }
      } else if (R.kind === "void") {
        catchBody.push({ kind: "return", value: null, loc });
      } else if (R.kind === "dyn") {
        // A checked-dynamic result (the dyn-handler .then's promise-of-dyn
        // chained into .catch): falling off the handler's end resolves
        // with the dyn undefined.
        catchBody.push({ kind: "return", value: dynUndefinedExpr(loc), loc });
      } else if (R.kind === "jsval") {
        // A package-typed result (Promise<Command> — the parseAsync().catch
        // entry line): falling off the handler's end resolves with
        // undefined, which on the island side is the engine's own
        // undefined. Also what makes a never-returning handler (ending in
        // process.exit) satisfy the always-returns analysis.
        catchBody.push({
          kind: "return",
          value: { kind: "jsOp", op: "globalGet", name: "undefined", args: [], type: JSVAL, loc },
          loc,
        });
      }
      const ctx = lowerer.ctx;
      const lifted: IrFunction = {
        name: fnName,
        params: [{ localId: pLocal.id, name: pLocal.name, type: promT }],
        returnType: R,
        locals: ctx.locals,
        captures: ctx.captures!,
        body: [{ kind: "tryCatch", tryBody, catchBody, catchLocalId, finallyBody: null, loc }],
        loc,
        async: true,
      };
      lowerer.liftedFns.push(lifted);
      const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
      return { kind: "callValue", callee: closure, args: [receiver], type: resultT, loc };
    } finally {
      lowerer.fnStack.pop();
    }
  }

/** NARROWING `a.filter(...)` — the two callback forms whose result the
   * checker types as a NARROWER array than the receiver:
   *
   *   xs.filter((x) => x !== undefined)   // TS-inferred type predicate
   *   xs.filter(Boolean)                  // BooleanConstructor overload
   *
   * Trust discipline: only tests the RUNTIME actually performs may re-tag.
   * An INFERRED predicate (inline arrow/function expression with no return
   * annotation — TS 5.5 only infers `x is T` when the body proves it) and
   * `Boolean` (retained elements are truthy, hence never the undefined/
   * null arm) both qualify; a HAND-WRITTEN `x is T` annotation is an
   * unchecked assertion (a lying one would corrupt the extraction) and
   * stays fenced. The narrowed element must be a SINGLE arm of the
   * receiver's union — retained elements re-tag through unionNarrow in the
   * synthesized loop; a multi-arm target would need the union-to-union
   * re-tag that doesn't exist (fenced with the annotate-the-callback
   * escape). Null hands non-narrowing filters to the generic HOF path. */
  export function lowerFilterNarrowCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (access.name.text !== "filter") return null;
    if (lowerer.chainBlocked(access, call)) return null;
    const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    if (receiverIr?.kind !== "array") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    if (call.arguments.length !== 1) return null; // the generic path's arity fence
    const elem = receiverIr.elem;
    const argNode = call.arguments[0]!;
    const loc = locOf(call);

    const isBooleanArg =
      ts.isIdentifier(argNode) &&
      argNode.text === "Boolean" &&
      lowerer.isStdlibSymbol(lowerer.resolveValueSymbol(argNode) ?? undefined);

    // The checker's verdict on the call: filter(Boolean) and predicate
    // callbacks type the result element NARROWER than the receiver's.
    const callT = lowerer.typeOf(call);
    const resultIr = lowerer.mapTypeOf(callT);
    let outElem = resultIr?.kind === "array" ? resultIr.elem : null;
    if (outElem !== null && !typeEquals(outElem, elem)) {
      // An annotation pinning the receiver's own element type opts OUT of
      // the narrowing (`const kept: (Hit | undefined)[] = xs.filter(...)`):
      // tsc allows the covariant assignment, and the wide result is what
      // the desugared loop produces — the pre-predicate behavior, kept.
      const ctxIr = lowerer.mapTypeOf(lowerer.checker.getContextualType(call) ?? callT);
      if (ctxIr?.kind === "array" && typeEquals(ctxIr.elem, elem)) outElem = elem;
    }
    const narrowed = outElem !== null && !typeEquals(outElem, elem);
    if (!narrowed && !isBooleanArg) return null;

    const annotateEscape =
      "keep the receiver's element type instead — annotate the callback's return ': boolean' " +
      "(the checker then skips the predicate) or annotate the result with the receiver's own " +
      "element type — and narrow the elements after";
    let tag: number | null = null;
    if (narrowed) {
      if (outElem === null || elem.kind !== "union") {
        lowerer.badType(call, callT); // defensive: a narrowed non-union receiver
      }
      tag = lowerer.armTag(elem.unionId, outElem);
      if (tag < 0) {
        lowerer.unsupported(
          "SC1090",
          call,
          `'.filter' narrowing '${lowerer.fmt(elem)}' elements to the multi-arm '${lowerer.fmt(outElem)}' ` +
            `(only a SINGLE arm re-tags — ${annotateEscape})`,
        );
      }
    }

    if (isBooleanArg) {
      // ToBoolean must be answerable per element (dyn/caught arms are not).
      if (elem.kind === "union") lowerer.requireTruthyUnion(elem.unionId, argNode);
      if (elem.kind === "dyn" || elem.kind === "jsval" || elem.kind === "void" || isUnitType(elem)) {
        lowerer.badType(argNode, lowerer.typeOf(argNode));
      }
      const receiver = lowerer.lowerExpr(access.expression);
      const helper = filterNarrowHelper(lowerer, "truthy", elem, outElem ?? elem, tag, loc);
      return { kind: "call", callee: helper, args: [receiver], type: arrayOf(outElem ?? elem), loc };
    }

    // Inferred type predicate: inline function literal, NO return
    // annotation (a written one is an unchecked assertion), and the
    // checker reports a predicate over parameter 0.
    if (!ts.isArrowFunction(argNode) && !ts.isFunctionExpression(argNode)) {
      lowerer.unsupported(
        "SC1090",
        argNode,
        `narrowing '.filter' through a callback VALUE ` +
          `(only an inline callback whose predicate the checker inferred can re-tag — ${annotateEscape})`,
      );
    }
    if (argNode.type) {
      lowerer.unsupported(
        "SC1090",
        argNode,
        `narrowing '.filter' with a hand-written type predicate ` +
          `(a written 'x is T' is an unchecked assertion nothing validates at runtime — ${annotateEscape})`,
      );
    }
    // The receiver evaluates FIRST, in the enclosing function, like JS.
    const receiver = lowerer.lowerExpr(access.expression);
    const fnArg = lowerer.lowerExpr(argNode);
    if (
      fnArg.type.kind !== "func" ||
      fnArg.type.params.length !== 1 ||
      !typeEquals(fnArg.type.params[0]!, elem) ||
      fnArg.type.ret.kind !== "bool"
    ) {
      lowerer.badType(argNode, lowerer.typeOf(argNode));
    }
    const helper = filterNarrowHelper(lowerer, "callback", elem, outElem!, tag, loc);
    return { kind: "call", callee: helper, args: [receiver, fnArg], type: arrayOf(outElem!), loc };
  }

/** Interned synthetic loop for one narrowing/truthy filter combo — the
   * filter twin of arrayHofHelper, with the retained element re-tagged
   * (unionNarrow) when the output arm is narrower than the element union:
   *
   *   out = []; n = a.length;
   *   for (i = 0; i < n; i++) { v = a[i]; if (<test>) out.push(narrow(v)); }
   *   return out;
   *
   * <test> is f(v) for the predicate form and ToBoolean(v) for Boolean.
   * The re-tag is sound exactly because the test just PASSED for v: an
   * inferred predicate proved the arm dynamically, and a truthy value is
   * never the undefined/null arm. */
  function filterNarrowHelper(lowerer: Lowerer, test: "callback" | "truthy",
    elem: IrType,
    outElem: IrType,
    tag: number | null,
    loc: SrcLoc,): string {
    const key = `filterNarrow:${test}:${typeKey(elem)}:${typeKey(outElem)}`;
    const existing = lowerer.arrHofHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(lowerer, "%arr.filterNarrow", key);
    lowerer.arrHofHelpers.set(key, name);

    const arrT = arrayOf(elem);
    const outT = arrayOf(outElem);
    const fnT = funcOf([elem], BOOL);
    const locals: IrLocal[] = [
      { id: "a.0", name: "a", type: arrT, mutable: true },
      ...(test === "callback" ? [{ id: "f.0", name: "f", type: fnT, mutable: true } as IrLocal] : []),
      { id: "n.0", name: "n", type: F64, mutable: false },
      { id: "i.0", name: "i", type: F64, mutable: true },
      { id: "out.0", name: "out", type: outT, mutable: false },
      { id: "v.0", name: "v", type: elem, mutable: false },
    ];
    const params: IrParam[] = [
      { localId: "a.0", name: "a", type: arrT },
      ...(test === "callback" ? [{ localId: "f.0", name: "f", type: fnT }] : []),
    ];
    const v = varRef("v.0", elem, loc);
    const cond: IrExpr =
      test === "callback"
        ? { kind: "callValue", callee: varRef("f.0", fnT, loc), args: [v], type: BOOL, loc }
        : { kind: "toBool", operand: v, type: BOOL, loc };
    const kept: IrExpr =
      tag !== null && elem.kind === "union"
        ? { kind: "unionNarrow", unionId: elem.unionId, tag, value: v, type: outElem, loc }
        : v;
    const body: IrStmt[] = [
      { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
      {
        kind: "varDecl",
        localId: "n.0",
        init: { kind: "arrIntrinsic", method: "length", receiver: varRef("a.0", arrT, loc), args: [], type: F64, loc },
        loc,
      },
      countedFor(loc, varRef("n.0", F64, loc), () => [
          {
            kind: "varDecl",
            localId: "v.0",
            init: { kind: "arrayGet", arr: varRef("a.0", arrT, loc), index: varRef("i.0", F64, loc), type: elem, loc },
            loc,
          },
          {
            kind: "if",
            cond,
            then: [
              {
                kind: "exprStmt",
                expr: {
                  kind: "arrIntrinsic",
                  method: "push",
                  receiver: varRef("out.0", outT, loc),
                  args: [kept],
                  type: F64,
                  loc,
                },
                loc,
              },
            ],
            else_: null,
            loc,
          },
        ],
      ),
      { kind: "return", value: varRef("out.0", outT, loc), loc },
    ];
    lowerer.liftedFns.push({ name, params, returnType: outT, locals, body, loc });
    return name;
  }

/** `Object.keys(r)` / `Object.values(r)` / `Object.entries(r)` over FIXED
   * record shapes: the field list is compile-time-known, so each lowers to
   * an interned helper whose body is a sequence of pushes — no reflection,
   * no runtime walk. ORDER is the shape's first-seen DECLARATION order
   * (threaded through the shape registry), which matches Node whenever
   * objects are constructed in declaration order — the divergence for
   * reordered construction is SEMANTICS.md 36. Fields holding the
   * undefined arm of their union are SKIPPED at runtime (Node's missing
   * key: an unset optional never made it into the object), which also
   * means an EXPLICIT `{ a: undefined }` key is dropped where Node lists
   * it — same rule as jsonStringify, same SEMANTICS entry. Values wrap
   * into the checker's result-element type per field; a multi-arm field
   * union that differs from the result union would need a re-tag — fenced.
   * Null when this isn't an Object static over a fixed record (index
   * signatures keep the SC2020 fence: the overflow needs a runtime walk). */
  /** Statics on the global Symbol object: `Symbol.for(key)` (the global
   * registry — one interned symbol per key, identical on every call, like
   * Node across realms) and `Symbol.keyFor(sym)` (the registry key as the
   * checker's `string | undefined` — undefined for unregistered symbols).
   * Every OTHER member of SymbolConstructor is a well-known symbol
   * (Symbol.iterator, Symbol.asyncIterator, Symbol.toStringTag, ...) —
   * language-level protocol uses (for-of, template literals) already
   * compile through their constructs without reifying the symbol, so the
   * VALUE forms fence with a named message rather than a blanket
   * SymbolConstructor type fence. */
  function lowerSymbolStaticCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (!lowerer.isStdlibGlobal(access.expression, "Symbol")) return null;
    const member = access.name.text;
    const loc = locOf(call);
    if (member === "for") {
      if (call.arguments.length !== 1) {
        lowerer.noLowering(`Symbol.for with ${call.arguments.length} arguments`, call);
      }
      const key = lowerer.lowerExprExpecting(call.arguments[0]!, STRING);
      return { kind: "libCall", fn: "sym.for", args: [key], type: SYMBOL_T, loc };
    }
    if (member === "keyFor") {
      if (call.arguments.length !== 1) {
        lowerer.noLowering(`Symbol.keyFor with ${call.arguments.length} arguments`, call);
      }
      const sym = lowerer.lowerExpr(call.arguments[0]!);
      if (sym.type.kind !== "symbol") {
        lowerer.noLowering(
          `Symbol.keyFor of a '${lowerer.fmt(sym.type)}' value`,
          call.arguments[0]!,
          "the argument must be symbol-typed",
        );
      }
      // The checker types the call `string | undefined`, which interns
      // the result union (the map.get pattern); the backend builds the
      // arms from the runtime's +1-or-NULL answer.
      const type = lowerer.irTypeOf(call);
      if (type.kind !== "union") lowerer.badType(call, lowerer.typeOf(call));
      const read: IrExpr = { kind: "libCall", fn: "sym.keyFor", args: [sym], type, loc };
      return lowerer.maybeNarrow(read, call);
    }
    lowerer.unsupported(
      "SC1090",
      call,
      `well-known symbols as values (Symbol.${member} — for-of, iteration protocols, and template literals compile through their language constructs; the reified symbol has no static lowering)`,
    );
  }

  function lowerBigIntStaticCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (!lowerer.isStdlibGlobal(access.expression, "BigInt")) return null;
    const name = access.name.text;
    if (name !== "asUintN" && name !== "asIntN") return null;
    if (call.arguments.length !== 2) {
      lowerer.noLowering(`BigInt.${name} with ${call.arguments.length} arguments`, call);
    }
    const loc = locOf(call);
    const bits = lowerer.lowerExprExpecting(call.arguments[0]!, F64);
    const value = lowerer.lowerExprExpecting(call.arguments[1]!, BIGINT_T);
    return {
      kind: "libCall",
      fn: name === "asUintN" ? "bigint.asUintN" : "bigint.asIntN",
      args: [bits, value],
      type: BIGINT_T,
      loc,
    };
  }

  function lowerBigIntMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind !== "bigint") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const name = access.name.text;
    const loc = locOf(call);
    const receiver = lowerer.lowerExpr(access.expression);
    if (receiver.type.kind !== "bigint") return null;
    if (name === "valueOf" && call.arguments.length === 0) return receiver;
    if (name === "toString" && call.arguments.length <= 1) {
      const defaultRadix: IrExpr = { kind: "numLit", value: 10, type: F64, loc };
      const radix: IrExpr = call.arguments[0]
        ? lowerOptionalArgument(lowerer, call.arguments[0], F64, defaultRadix)
        : defaultRadix;
      return { kind: "libCall", fn: "bigint.toString", args: [receiver, radix], type: STRING, loc };
    }
    return null;
  }

  /** Method calls on symbol-typed receivers: `.toString()` is the
   * "Symbol(desc)" text (Node's Symbol.prototype.toString — note that
   * template literals and concatenation THROW in JS and stay fenced;
   * toString is the one sanctioned spelling). `.valueOf()` is the
   * identity read. */
  function lowerSymbolMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind !== "symbol") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    const name = access.name.text;
    const loc = locOf(call);
    if (name === "toString" && call.arguments.length === 0) {
      const receiver = lowerer.lowerExpr(access.expression);
      if (receiver.type.kind !== "symbol") return null;
      return { kind: "libCall", fn: "sym.toString", args: [receiver], type: STRING, loc };
    }
    if (name === "valueOf" && call.arguments.length === 0) {
      const receiver = lowerer.lowerExpr(access.expression);
      if (receiver.type.kind !== "symbol") return null;
      return receiver;
    }
    return null; // description-as-a-call, ... → the stdlib member fence
  }

  /** The interned keys-array helper over a FIXED record shape: a call of a
   * lifted helper whose body pushes each declared field name in first-seen
   * DECLARATION order, skipping fields currently holding the undefined arm
   * of their union at runtime (Node's missing key — an unset optional
   * never made it into the object; SEMANTICS.md 37's rules). ONE
   * construction, interned per shape, shared by Object.keys and for-in —
   * for-in iterates exactly the keys Object.keys answers. */
  export function recordKeysArrayCall(
    lowerer: Lowerer,
    receiver: IrExpr,
    argIr: IrType & { kind: "record" },
    shape: import("../../ir/ir.js").IrRecordShape,
    loc: SrcLoc,
  ): IrExpr {
    const resultT = arrayOf(STRING);
    // Native host (hostHandles): the page cannot enumerate a compiled record; its keys come from the dyn key walk (which reads a
    // page-backed record's page object through the own-keys cursor).
    if (hostHandlesEnabled() && !shape.indexValue) {
      const dynKeys: IrExpr = { kind: "libCall", fn: "dyn.objKeys", args: [{ kind: "dynFrom", value: receiver, type: DYN, loc }], type: DYN, loc };
      return lowerer.coerceToExpected(dynKeys, resultT);
    }
    // Browser target: a record that stands for a page object (whose keys may have changed: deleted, added) or keeps an
    // untyped source's own keys answers through its JS form, as the page enumerates it. A record built here answers from
    // the module (the walk below, the one every other target takes): its JS form lists the same keys, but each call
    // would cross to the page and enumerate a facade. A native page program (the LLVM lane) has neither kind of record
    // (record.isPage and record.hasSrc answer false there), so it takes the walk alone: the JS form would copy the record
    // to the page for nothing, and a record holding a host value has no such copy.
    if (browserTarget() && !llvmLaneTarget() && !shape.indexValue) {
      // A local read (or a narrow of one, the union helper's arm) is read again in place; anything else is held once. A
      // lifted helper has no enclosing function to declare a hidden local in.
      const rereadable = receiver.kind === "varRef" || (receiver.kind === "unionNarrow" && receiver.value.kind === "varRef");
      const held = rereadable ? null : lowerer.declareHiddenLocal("%keys.rec", receiver.type);
      const heldRef: IrExpr = held ? { kind: "varRef", localId: held.id, type: receiver.type, loc } : receiver;
      const keys: IrExpr = { kind: "jsOp", op: "callMethod", name: "keys",
        args: [{ kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc }, { kind: "jsMarshal", value: heldRef, type: JSVAL, loc }], type: JSVAL, loc };
      const viaPage: IrExpr = { kind: "jsExit", value: keys, type: resultT, loc };
      const pageForm: IrExpr = { kind: "logical", op: "||",
        left: { kind: "libCall", fn: "record.isPage", args: [heldRef], type: BOOL, loc },
        right: { kind: "libCall", fn: "record.hasSrc", args: [heldRef], type: BOOL, loc }, type: BOOL, loc };
      const pick: IrExpr = { kind: "ternary", cond: pageForm, then: viaPage, else_: recordKeysHelperCall(lowerer, heldRef, argIr, shape, loc), type: resultT, loc };
      return held ? { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: receiver, loc }], result: pick, type: resultT, loc } : pick;
    }
    return recordKeysHelperCall(lowerer, receiver, argIr, shape, loc);
  }

  /** Whether a record field that can hold undefined holds a value, the test Object.keys and Object.hasOwn share (null
   * when the field always holds one): an undefined-armed union by its tag, a page value (an optional `HTMLElement`
   * field, whose undefined is the page's) by its typeof. An absent optional key and an explicit undefined read the
   * same here (SEMANTICS.md 37's rules). */
  function recordFieldPresent(lowerer: Lowerer, obj: IrExpr, shapeId: string, f: { name: string; type: IrType }, loc: SrcLoc): IrExpr | null {
    const value: IrExpr = { kind: "recordGet", obj, shapeId, field: f.name, type: f.type, loc };
    if (f.type.kind === "union") {
      const utag = lowerer.armTag(f.type.unionId, UNDEFINED_T);
      return utag >= 0 ? { kind: "unionIsTag", unionId: f.type.unionId, tag: utag, negated: true, value, type: BOOL, loc } : null;
    }
    return f.type.kind === "jsval" || (f.type.kind === "dyn" || f.type.kind === "f64") && nativePageWithoutEngine() ? untypedFieldPresent(value, loc) : null;
  }

  /** The interned `%obj.keys` helper call over a fixed record shape (recordKeysArrayCall's module walk). */
  function recordKeysHelperCall(
    lowerer: Lowerer,
    receiver: IrExpr,
    argIr: IrType & { kind: "record" },
    shape: import("../../ir/ir.js").IrRecordShape,
    loc: SrcLoc,
  ): IrExpr {
    const resultT = arrayOf(STRING);
    const key = `obj.keys:${argIr.shapeId}:${typeKey(resultT)}`;
    let helper = lowerer.arrHofHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%obj.keys", key);
      const ref: IrExpr = { kind: "varRef", localId: "r.0", type: argIr, loc };
      const outRef: IrExpr = { kind: "varRef", localId: "out.0", type: resultT, loc };
      lowerer.arrHofHelpers.set(key, helper);
      const fn: IrFunction = {
        name: helper,
        params: [{ localId: "r.0", name: "r", type: argIr }],
        returnType: resultT,
        locals: [
          { id: "r.0", name: "r", type: argIr, mutable: true },
          { id: "out.0", name: "out", type: resultT, mutable: false },
        ],
        body: [],
        loc,
      };
      const finalize = (): void => {
        const latest = lowerer.shapes.get(argIr.shapeId);
        const current: import("../../ir/ir.js").IrRecordShape = latest !== undefined ? latest : shape;
        const body: IrStmt[] = [
          { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: resultT, loc }, loc },
        ];
        const order = current.declaredOrder ?? current.fields.map((f) => f.name);
        for (const name of order) {
          const f = current.fields.find((x) => x.name === name)!;
          const pushStmt: IrStmt = {
            kind: "exprStmt",
            expr: {
              kind: "arrIntrinsic",
              method: "push",
              receiver: outRef,
              args: [{ kind: "strLit", value: f.name, type: STRING, loc }],
              type: F64,
              loc,
            },
            loc,
          };
          // Fields that can hold undefined: the push is guarded by a presence
          // test (the key exists exactly when Object.keys would list it).
          const present = recordFieldPresent(lowerer, ref, argIr.shapeId, f, loc);
          body.push(
            present !== null
              ? { kind: "if", cond: present, then: [pushStmt], else_: null, loc }
              : pushStmt,
          );
        }
        body.push({ kind: "return", value: outRef, loc });
        fn.body = body;
      };
      finalize();
      lowerer.shapeOrderHelperFinalizers.push(finalize);
      lowerer.liftedFns.push(fn);
    }
    return { kind: "call", callee: helper, args: [receiver], type: resultT, loc };
  }

  /** Interned `%obj.hasOwn.<n>(r, k)` — Object.hasOwn's membership walk
   * over a record shape: the key compares against each
   * declared field name, undefined-armed fields answering by their tag
   * (a key is own exactly when Object.keys would list it — the two share
   * the guard), everything else true. Unmatched keys probe the overflow
   * map when present, so explicit undefined values remain own keys. */
  function recordHasOwnHelper(lowerer: Lowerer, shapeId: string, loc: SrcLoc): string {
    const key = `obj.hasOwn:${shapeId}`;
    const existing = lowerer.arrHofHelpers.get(key);
    if (existing) return existing;
    const helper = keyedHelperName(lowerer, "%obj.hasOwn", key);
    lowerer.arrHofHelpers.set(key, helper);
    const shape = lowerer.shapes.get(shapeId)!;
    const recT: IrType = { kind: "record", shapeId };
    const rRef: IrExpr = { kind: "varRef", localId: "r.0", type: recT, loc };
    const kRef: IrExpr = { kind: "varRef", localId: "k.0", type: STRING, loc };
    const body: IrStmt[] = [];
    for (const f of shape.fields) {
      const answer: IrExpr = recordFieldPresent(lowerer, rRef, shapeId, f, loc) ?? { kind: "boolLit", value: true, type: BOOL, loc };
      body.push({
        kind: "if",
        cond: { kind: "strEq", negated: false, left: kRef, right: { kind: "strLit", value: f.name, type: STRING, loc }, type: BOOL, loc },
        then: [{ kind: "return", value: answer, loc }],
        else_: null,
        loc,
      });
    }
    // A record built from untyped data keeps the source's undeclared keys: they are own too.
    const fallback: IrExpr = shape.indexValue
      ? { kind: "recordOvfHas", obj: rRef, shapeId, key: kRef, type: BOOL, loc }
      : nativeDyn() && !shape.tuple
        ? { kind: "logical", op: "&&", left: { kind: "libCall", fn: "record.hasSrc", args: [rRef], type: BOOL, loc },
            right: { kind: "libCall", fn: "dyn.hasOwn", args: [{ kind: "dynFrom", value: rRef, type: DYN, loc }, kRef], type: BOOL, loc }, type: BOOL, loc }
        : { kind: "boolLit", value: false, type: BOOL, loc };
    body.push({ kind: "return", value: fallback, loc });
    lowerer.liftedFns.push({
      name: helper,
      params: [
        { localId: "r.0", name: "r", type: recT },
        { localId: "k.0", name: "k", type: STRING },
      ],
      returnType: BOOL,
      locals: [
        { id: "r.0", name: "r", type: recT, mutable: true },
        { id: "k.0", name: "k", type: STRING, mutable: false },
      ],
      body,
      loc,
    });
    return helper;
  }

  /** `value`, a union with undefined that holds something else, as `want`, a type with every other arm of that union;
   * null when `want` lacks one. */
  function definedValue(lowerer: Lowerer, value: IrExpr, want: IrType, loc: SrcLoc): IrExpr | null {
    if (value.type.kind !== "union") return null;
    const rest = lowerer.unions.get(value.type.unionId)?.arms.filter((arm) => arm.kind !== "undefinedT") ?? [];
    if (want.kind !== "union") {
      return rest.length === 1 && typeEquals(rest[0]!, want)
        ? { kind: "unionNarrow", unionId: value.type.unionId, tag: lowerer.armTag(value.type.unionId, want), value, type: want, loc } : null;
    }
    if (rest.length === 0 || !rest.every((arm) => lowerer.armTag(want.unionId, arm) >= 0)) return null;
    const helper = lowerer.unionRetagHelper(value.type.unionId, want.unionId, loc, new Set([lowerer.armTag(value.type.unionId, UNDEFINED_T)]));
    return helper ? { kind: "call", callee: helper, args: [value], type: want, loc } : null;
  }

  /** Interned `%obj.assign.<n>(t, s)` — Object.assign's per-field copy
   * over signature-free records (every source field lands on a same-named
   * target field of the same type, or of that type without undefined — the
   * caller's gate): source fields in `leftOut` copy
   * behind the not-undefined guard, everything else straight, and the TARGET
   * returns (JS's aliasing). */
  function recordAssignHelper(lowerer: Lowerer, targetShapeId: string, srcShapeId: string, leftOut: ReadonlySet<string>, loc: SrcLoc): string {
    const key = `obj.assign:${targetShapeId}:${srcShapeId}:${[...leftOut].join()}`;
    const existing = lowerer.arrHofHelpers.get(key);
    if (existing) return existing;
    const helper = keyedHelperName(lowerer, "%obj.assign", key);
    lowerer.arrHofHelpers.set(key, helper);
    const sShape = lowerer.shapes.get(srcShapeId)!, tShape = lowerer.shapes.get(targetShapeId)!;
    const tT: IrType = { kind: "record", shapeId: targetShapeId };
    const sT: IrType = { kind: "record", shapeId: srcShapeId };
    const tRef: IrExpr = { kind: "varRef", localId: "t.0", type: tT, loc };
    const sRef: IrExpr = { kind: "varRef", localId: "s.0", type: sT, loc };
    const body: IrStmt[] = [];
    for (const f of sShape.fields) {
      const get: IrExpr = { kind: "recordGet", obj: sRef, shapeId: srcShapeId, field: f.name, type: f.type, loc };
      const fieldT = tShape.fields.find((x) => x.name === f.name)!.type;
      const value = typeEquals(fieldT, f.type) ? get : definedValue(lowerer, get, fieldT, loc)!;
      const set: IrStmt = { kind: "recordSet", obj: tRef, shapeId: targetShapeId, field: f.name, value, loc };
      const utag = f.type.kind === "union" && leftOut.has(f.name) ? lowerer.armTag(f.type.unionId, UNDEFINED_T) : -1;
      const untypedPresent = leftOut.has(f.name) && nativePageWithoutEngine() ? untypedFieldPresent(get, loc) : null;
      body.push(
        utag >= 0 && f.type.kind === "union"
          ? {
              kind: "if",
              cond: { kind: "unionIsTag", unionId: f.type.unionId, tag: utag, negated: true, value: get, type: BOOL, loc },
              then: [set],
              else_: null,
              loc,
            }
          : untypedPresent ? { kind: "if", cond: untypedPresent, then: [set], else_: null, loc } : set,
      );
    }
    body.push({ kind: "return", value: tRef, loc });
    lowerer.liftedFns.push({
      name: helper,
      params: [
        { localId: "t.0", name: "t", type: tT },
        { localId: "s.0", name: "s", type: sT },
      ],
      returnType: tT,
      locals: [
        { id: "t.0", name: "t", type: tT, mutable: true },
        { id: "s.0", name: "s", type: sT, mutable: true },
      ],
      body,
      loc,
    });
    return helper;
  }

  /** The `Iterator` global's statics (ES2025 — Iterator.from, and the
   * abstract constructor as a value): no first-class iterator objects
   * exist here, so every member fences with the working spelling named
   * instead of the generic-method fence's monomorphization wording. */
  function lowerIteratorStaticFence(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (!lowerer.isStdlibGlobal(access.expression, "Iterator")) return null;
    if (!lowerer.isStdlibMember(access)) return null;
    lowerer.noLowering(
      `Iterator.${access.name.text}`,
      call,
      "first-class iterator objects have no lowering — iterator helpers compile as one chain on an " +
        "array iterator, consumed in place: arr.values().map(f).take(n).toArray()",
    );
  }

  /** `RegExp.escape(s)` (ES2025) — the one RegExp static with a lowering:
   * a total string→string libCall (scr_regexp_escape). The lib pins the
   * argument to string, so the only unlowered shape is a non-string-typed
   * lowering (dyn/union), which fences. Null for other RegExp members
   * (the stdlib member fence names them). */
  function lowerRegExpStaticCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (!lowerer.isStdlibGlobal(access.expression, "RegExp")) return null;
    if (access.name.text !== "escape") return null;
    if (!lowerer.isStdlibMember(access)) return null;
    if (call.arguments.length !== 1 || ts.isSpreadElement(call.arguments[0]!)) {
      lowerer.noLowering(`RegExp.escape with ${call.arguments.length} arguments`, call);
    }
    const arg = lowerer.lowerExprExpecting(call.arguments[0]!, STRING);
    if (arg.type.kind !== "string") lowerer.badType(call.arguments[0]!, lowerer.typeOf(call.arguments[0]!));
    return { kind: "libCall", fn: "regexp.escape", args: [arg], type: STRING, loc: locOf(call) };
  }

  /** The composed en-US Intl.NumberFormat form: `new Intl.NumberFormat(
   * "en-US").format(x)` (and the callable spelling without `new` — the
   * spec makes them the same formatter). Only the COMPOSED form lowers —
   * formatter values have no representation — and only the one locale
   * whose data the runtime embeds, with default options: decimal
   * notation, 0–3 fraction digits rounded half-up on the shortest
   * round-tripping decimal (ICU's rounding input — format(1.0005) is
   * "1.001" though toFixed(3) answers "1.000"), "," grouping. The
   * unlowered forms fence by NAME (no locale — the host environment's
   * default, which a compiled binary cannot carry; other locales — ICU
   * data the binary does not embed; options bags; non-number arguments).
   * Null when the callee isn't a NumberFormat-construction .format. */
  function lowerIntlNumberFormatCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (access.name.text !== "format") return null;
    let recv: ts.Expression = access.expression;
    while (ts.isParenthesizedExpression(recv)) recv = recv.expression;
    let ctorArgs: readonly ts.Expression[];
    if (ts.isNewExpression(recv) || (ts.isCallExpression(recv) && !recv.questionDotToken)) {
      const ctor = recv.expression;
      if (
        !ts.isPropertyAccessExpression(ctor) || ctor.questionDotToken ||
        ctor.name.text !== "NumberFormat" || !lowerer.isStdlibGlobal(ctor.expression, "Intl")
      ) {
        return null;
      }
      ctorArgs = recv.arguments ?? [];
    } else {
      return null;
    }
    const loc = locOf(call);
    if (ctorArgs.length === 0) {
      lowerer.noLowering(
        "Intl.NumberFormat without a locale",
        recv,
        "the default locale is the host environment's, which a compiled binary cannot carry — " +
          'pass it explicitly: new Intl.NumberFormat("en-US").format(x)',
      );
    }
    if (ctorArgs.length > 1) {
      lowerer.noLowering(
        "Intl.NumberFormat with an options bag",
        ctorArgs[1]!,
        "the embedded data covers DEFAULT options only (decimal notation, up to 3 fraction digits, " +
          'grouping) — new Intl.NumberFormat("en-US").format(x)',
      );
    }
    const locArg = ctorArgs[0]!;
    if (ts.isSpreadElement(locArg) || !ts.isStringLiteralLike(locArg) || locArg.text !== "en-US") {
      lowerer.noLowering(
        !ts.isSpreadElement(locArg) && ts.isStringLiteralLike(locArg)
          ? `Intl.NumberFormat at locale "${locArg.text}"`
          : "Intl.NumberFormat with a non-literal locale",
        locArg,
        '"en-US" (Node\'s default-build locale) is the one locale whose data the runtime embeds — ' +
          "everything else is ICU data the binary does not carry",
      );
    }
    if (call.arguments.length !== 1 || ts.isSpreadElement(call.arguments[0]!)) {
      lowerer.noLowering(`Intl.NumberFormat("en-US").format with ${call.arguments.length} arguments`, call);
    }
    const argNode = call.arguments[0]!;
    if (lowerer.mapTypeOf(lowerer.typeOf(argNode))?.kind !== "f64") {
      lowerer.noLowering(
        `Intl.NumberFormat("en-US").format over a '${lowerer.checker.typeToString(lowerer.typeOf(argNode))}'`,
        argNode,
        "a number argument is the lowered form (bigint and numeric-string inputs have no representation)",
      );
    }
    const arg = lowerer.lowerExprExpecting(argNode, F64);
    if (arg.type.kind !== "f64") lowerer.badType(argNode, lowerer.typeOf(argNode));
    return { kind: "libCall", fn: "intl.numFormatEnUs", args: [arg], type: STRING, loc };
  }

  /** Object.is over statically disjoint kinds: the constant false, with
   * both operands still evaluated for their effects (droppable statics
   * fold away — JS evaluates arguments, but nothing observes a pure one). */
  function objectIsDisjointFalse(left: IrExpr, right: IrExpr, loc: SrcLoc): IrExpr {
    const stmts: IrStmt[] = [];
    for (const e of [left, right]) {
      if (!isSafeToDiscard(e)) stmts.push({ kind: "exprStmt", expr: e, loc });
    }
    const answer: IrExpr = { kind: "boolLit", value: false, type: BOOL, loc };
    if (stmts.length === 0) return answer;
    return { kind: "seqExpr", stmts, result: answer, type: BOOL, loc };
  }

  /** `Proxy.revocable(target, handler)` on the native dyn browser target: the
   * page's revocable proxy over the values' page forms (as `new Proxy`). */
  function lowerProxyRevocableCall(lowerer: Lowerer, call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    if (!nativeDyn() || call.questionDotToken || access.questionDotToken || access.name.text !== "revocable" || !lowerer.isStdlibGlobal(access.expression, "Proxy")) return null;
    if (call.arguments.length !== 2 || call.arguments.some(ts.isSpreadElement)) lowerer.noLowering("Proxy.revocable with this argument list", call);
    const args = dynCallArgs(lowerer, call);
    if (args.some((arg) => arg.type.kind !== "dyn")) return null;
    lowerer.proxiesMade = true;
    return { kind: "libCall", fn: "dyn.proxyRevocable", args, type: DYN, loc: locOf(call) };
  }

  function lowerObjectStaticCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken || access.questionDotToken) return null;
    if (!lowerer.isStdlibGlobal(access.expression, "Object")) return null;
    const member = access.name.text;
    if ((member === "getOwnPropertyNames" || member === "getOwnPropertySymbols" || member === "getOwnPropertyDescriptors") && call.arguments.length === 1 &&
        !call.arguments.some(ts.isSpreadElement) && (!lowerer.dynamic || nativeDyn())) {
      let object = lowerer.lowerExpr(call.arguments[0]!);
      if (object.type.kind === "string" || object.type.kind === "f64" ||
          object.type.kind === "bool" || isUnitType(object.type))
        object = { kind: "dynFrom", value: object, type: DYN, loc: locOf(call) };
      // Native dyn: any boxable value answers by its runtime kind.
      else if (nativeDyn() && object.type.kind !== "dyn" && lowerer.dynConvertible(object.type)) object = lowerer.coerceToExpected(object, DYN);
      if (object.type.kind === "dyn")
        return { kind: "libCall", fn: member === "getOwnPropertyNames" ? "dyn.getOwnPropertyNames" : member === "getOwnPropertySymbols" ? "dyn.getOwnPropertySymbols" : "dyn.getOwnPropertyDescriptors", args: [object], type: DYN, loc: locOf(call) };
    }
    if ((member === "getPrototypeOf" || member === "setPrototypeOf") &&
        call.arguments.length === (member === "getPrototypeOf" ? 1 : 2) &&
        !call.arguments.some(ts.isSpreadElement) && (!lowerer.dynamic || browserTarget())) {
      let object = lowerer.lowerExpr(call.arguments[0]!);
      if (object.type.kind === "func") {
        const fnName = jsFuncNameOf(call.arguments[0]!, lowerer);
        object = { kind: "dynFrom", value: object, type: DYN, loc: locOf(call),
          ...(fnName !== null ? { fnName } : {}) };
      }
      if (object.type.kind !== "dyn" && dynHoldable(object.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))
        object = lowerer.coerceInto(call.arguments[0]!, object, DYN);
      // Browser target: a page-typed (untyped JS) receiver enters dyn the same way.
      if (object.type.kind === "jsval" && browserTarget())
        object = { kind: "dynFromJsval", value: object, type: DYN, loc: locOf(call) } as IrExpr;
      if (object.type.kind === "dyn") {
        const loc = locOf(call);
        if (member === "getPrototypeOf") {
          let parent: ts.Node | undefined = call.parent;
          while (parent && ts.isParenthesizedExpression(parent)) parent = parent.parent;
          const identityOnly = !!parent && ts.isBinaryExpression(parent) &&
            [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(parent.operatorToken.kind);
          return { kind: "libCall", fn: "dyn.getPrototype", args: [object], type: DYN, loc,
            ...(identityOnly ? { prototypeIdentityOnly: true as const } : {}) };
        }
        const prototype = lowerer.lowerExprExpecting(call.arguments[1]!, DYN);
        if (prototype.type.kind === "dyn")
          return { kind: "libCall", fn: "dyn.setPrototype", args: [object, prototype], type: DYN, loc };
      }
    }
    if (member === "getOwnPropertyDescriptor" && call.arguments.length === 2) {
      const [receiver, key] = call.arguments;
      if (receiver && key && ts.isPropertyAccessExpression(receiver) && receiver.name.text === "prototype" &&
          lowerer.isStdlibGlobal(receiver.expression, "ArrayBuffer") && ts.isStringLiteral(key) && key.text === "byteLength") {
        const loc = locOf(call);
        const getter = lowerer.lowerNativeCallableValue({ fn: "arrayBuffer.byteLengthGetter", params: [], result: F64, valueParams: [] }, "get ArrayBuffer.prototype.byteLength", loc)!;
        return { kind: "libCall", fn: "arrayBuffer.byteLengthDescriptor", args: [lowerer.coerceToExpected(getter, DYN)], type: DYN, loc };
      }
    }

    const cacheKeys = lowerRequireCacheKeys(lowerer, call, member);
    if (cacheKeys) return cacheKeys;
    // Object.is — the spec's SameValue over the static kinds. Number
    // pairs take the runtime SameValue (NaN equals NaN, +0 differs from
    // -0 — the two divergences from ===); every other supported pair
    // rides exactly the strict-equality machinery, whose answers
    // SameValue shares: strings by bytes, bools by value, unit literals
    // by tag, unions per arm (a number arm's payload compare upgrades to
    // SameValue via unionEq's flag), and the reference kinds by pointer
    // identity. Statically DISJOINT kind pairs answer the constant false
    // with the operands still evaluated (tsc admits any pair — Object.is
    // is (any, any) — and JS evaluates the arguments either way).
    // dyn/jsval operands keep strict equality's stance: validate first.
    if (member === "is") {
      if (call.arguments.length !== 2 || call.arguments.some((a) => ts.isSpreadElement(a))) {
        lowerer.noLowering(
          `Object.is with ${call.arguments.length} arguments`,
          call,
          "exactly two arguments are the lowered form (JS treats a missing one as undefined — pass it explicitly)",
        );
      }
      const loc = locOf(call);
      const leftNode = call.arguments[0]!;
      const rightNode = call.arguments[1]!;
      const left = lowerer.lowerExpr(leftNode);
      const right = lowerer.lowerExpr(rightNode);
      const lk = left.type.kind;
      const rk = right.type.kind;
      if (lk === "f64" && rk === "f64") {
        return { kind: "libCall", fn: "num.sameValue", args: [left, right], type: BOOL, loc };
      }
      if (left.type.kind === "string" && right.type.kind === "string") {
        return { kind: "strEq", negated: false, left, right, type: BOOL, loc };
      }
      if (lk === "bool" && rk === "bool") {
        return { kind: "bin", op: "===", left, right, type: BOOL, loc };
      }
      const unitTest = lowerer.lowerUnitComparison(left, right, false, loc);
      if (unitTest) return unitTest;
      if (lk === "dyn" || rk === "dyn" || lk === "jsval" || rk === "jsval") {
        return { kind: "libCall", fn: "dyn.sameValue", args: [lowerer.coerceInto(leftNode, left, DYN), lowerer.coerceInto(rightNode, right, DYN)], type: BOOL, loc };
      }
      if (left.type.kind === "union" || right.type.kind === "union") {
        const ut = left.type.kind === "union" ? left.type : (right.type as IrType & { kind: "union" });
        const bothUnion = left.type.kind === "union" && right.type.kind === "union";
        const sameUnion = bothUnion && typeEquals(left.type, right.type);
        if ((sameUnion || !bothUnion) && lowerer.eqComparableUnion(ut.unionId)) {
          const plain = left.type.kind === "union" ? right : left;
          const arms = lowerer.unions.get(ut.unionId)?.arms ?? [];
          // The plain side wraps into the union exactly like === when the
          // union holds its type; a plain PRIMITIVE the union has no arm
          // for is the disjoint constant false (coercing it would strand).
          if (bothUnion || arms.some((a) => typeEquals(a, plain.type))) {
            const sameValue = arms.some((a) => a.kind === "f64");
            return {
              kind: "unionEq",
              unionId: ut.unionId,
              negated: false,
              sameValue,
              left: lowerer.coerceInto(leftNode, left, ut),
              right: lowerer.coerceInto(rightNode, right, ut),
              type: BOOL,
              loc,
            };
          }
          if (
            plain.type.kind === "f64" || plain.type.kind === "string" ||
            plain.type.kind === "bool" || isUnitType(plain.type)
          ) {
            return objectIsDisjointFalse(left, right, loc);
          }
        }
        // The other shapes strict equality admits (a class hierarchy, two unions widened into their arms, a function
        // against a unit-armed union): SameValue answers as === does there, except that number arms compare by
        // SameValue.
        const hasNumberArm = (unionId: string): boolean => (lowerer.unions.get(unionId)?.arms ?? []).some((a) => a.kind === "f64");
        const identity = lowerUnionIdentity(lowerer, leftNode, rightNode, left, right, false, hasNumberArm, loc);
        if (identity !== null) return identity;
        lowerer.noLowering(
          "Object.is over these union operands",
          call,
          `union-typed comparisons need one comparable shape (${NARROW_FIRST})`,
        );
      }
      // Reference kinds: pointer identity — exactly strict equality
      // (hierarchy-related classes widen the derived side first).
      let idLeft = left;
      let idRight = right;
      if (left.type.kind === "object" && right.type.kind === "object") {
        if (lowerer.isSubclassOf(left.type.className, right.type.className)) {
          idLeft = lowerer.upcastTo(left, right.type.className);
        } else if (lowerer.isSubclassOf(right.type.className, left.type.className)) {
          idRight = lowerer.upcastTo(right, left.type.className);
        }
      }
      if (
        (idLeft.type.kind === "func" && idRight.type.kind === "func") ||
        (idLeft.type.kind === "classval" && idRight.type.kind === "classval")
      ) {
        return { kind: "bin", op: "===", left: idLeft, right: idRight, type: BOOL, loc };
      }
      if (
        (idLeft.type.kind === "array" || idLeft.type.kind === "map" ||
          idLeft.type.kind === "set" || idLeft.type.kind === "object" ||
          idLeft.type.kind === "record" || idLeft.type.kind === "symbol" ||
          idLeft.type.kind === "bytes" || idLeft.type.kind === "promise") &&
        typeEquals(idLeft.type, idRight.type)
      ) {
        return { kind: "bin", op: "===", left: idLeft, right: idRight, type: BOOL, loc };
      }
      // Statically disjoint pairs with a primitive/unit side: SameValue
      // never crosses kinds, so the answer is the constant false.
      const disjoint = new Set(["f64", "string", "bool", "undefinedT", "nullT"]);
      if (lk !== rk && (disjoint.has(lk) || disjoint.has(rk))) {
        return objectIsDisjointFalse(left, right, loc);
      }
      lowerer.noLowering(
        `Object.is over '${lowerer.fmt(left.type)}' and '${lowerer.fmt(right.type)}' operands`,
        call,
        "the operands must share one comparable kind (numbers, strings, booleans, units, one union shape, or one reference type)",
      );
    }
    // Native checked objects retain a live prototype and can install an
    // own-property descriptor table during creation. Engine-held values
    // use the engine's Object.create path below.
    if (member === "create") {
      if (call.arguments.some((a) => ts.isSpreadElement(a))) {
        lowerer.noLowering("Object.create with spread arguments", call);
      }
      if (call.arguments.length < 1 || call.arguments.length > 2) {
        lowerer.noLowering(`Object.create with ${call.arguments.length} arguments`, call);
      }
      const loc = locOf(call);
      let protoNode: ts.Expression = call.arguments[0]!;
      while (ts.isParenthesizedExpression(protoNode)) protoNode = protoNode.expression;
      const nullProto = protoNode.kind === ts.SyntaxKind.NullKeyword;
      // Native dyn: compiled objects keep their live prototype natively.
      if (lowerer.dynamic && !nativeDyn()) {
        if (call.arguments.length === 2) lowerer.noLowering("Object.create with properties under --dynamic", call);
        // The checker types the result `any` — an ENGINE value under
        // --dynamic — and the engine's own Object.create answers with
        // REAL prototype semantics: reads delegate LIVE, writes shadow,
        // and inspect renders Node's exact shapes ("[Object: null
        // prototype]" included). null and engine-held (jsval) prototypes
        // route; checked-dynamic (dyn) prototypes keep the named fence —
        // their marshal into the engine is a DEEP COPY, so a later
        // prototype mutation would be invisible through the created
        // object where Node delegates live.
        const objectGlobal = (): IrExpr => ({ kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc });
        if (nullProto) {
          const nullIn: IrExpr = { kind: "jsOp", op: "nullLit", args: [], type: JSVAL, loc };
          return { kind: "jsOp", op: "callMethod", name: "create", args: [objectGlobal(), nullIn], type: JSVAL, loc };
        }
        const proto = lowerer.lowerExpr(protoNode);
        if (proto.type.kind === "jsval") {
          return { kind: "jsOp", op: "callMethod", name: "create", args: [objectGlobal(), proto], type: JSVAL, loc };
        }
        lowerer.noLowering(
          `Object.create over '${lowerer.fmt(proto.type)}' prototypes`,
          call,
          "prototype reads delegate LIVE in Node (mutating the prototype shows through the created object), which the boundary's deep copy cannot honor — only null and engine-held ('any') prototypes lower",
        );
      }
      if (nullProto && call.arguments.length === 1) {
        return { kind: "libCall", fn: "dyn.objCreateNullProto", args: [], type: DYN, loc };
      }
      let proto = nullProto
        ? { kind: "dynFrom", value: { kind: "unitLit", unit: "null", type: NULL_T, loc }, type: DYN, loc } as IrExpr
        : ts.isObjectLiteralExpression(protoNode)
          ? lowerer.lowerExprExpecting(protoNode, DYN)
          : lowerer.lowerExpr(protoNode);
      if (isUnitType(proto.type) || proto.type.kind === "f64" || proto.type.kind === "bool" || proto.type.kind === "string")
        proto = { kind: "dynFrom", value: proto, type: DYN, loc };
      else if (nativeDyn() && proto.type.kind !== "dyn" && (proto.type.kind === "jsval" || lowerer.dynConvertible(proto.type))) proto = lowerer.coerceToExpected(proto, DYN);
      if (proto.type.kind === "dyn") {
        if (call.arguments.length === 1)
          return { kind: "libCall", fn: "dyn.objCreate", args: [proto], type: DYN, loc };
        const descriptors = lowerer.lowerExprExpecting(call.arguments[1]!, DYN);
        if (descriptors.type.kind === "dyn")
          return { kind: "libCall", fn: "dyn.objCreateWithProperties", args: [proto, descriptors], type: DYN, loc };
      }
      lowerer.noLowering(`Object.create over '${lowerer.fmt(proto.type)}' prototypes`, call);
    }
    // `Object.assign(fn, { props })` whose RESULT type maps to the hybrid
    // (function-with-properties) record: the chalk-shape CONSTRUCTOR.
    if (member === "assign") {
      const prototype = lowerClassPrototypeAssign(lowerer, call);
      if (prototype) return prototype;
      if (isJsSourceFile(call.getSourceFile()) && call.arguments.length > 0 && !call.arguments.some(ts.isSpreadElement)) {
        const target = tryLowerExpression(lowerer, call.arguments[0]!);
        if (target && ((target.type.kind === "func" && lowerer.dynConvertible(target.type)) ||
            (target.type.kind === "object" && lowerer.dynConvertible(target.type)))) {
          const loc = locOf(call);
          return { kind: "libCall", fn: "dyn.assignAll", args: [lowerer.coerceToExpected(target, DYN),
            { kind: "dynArrLit", elems: call.arguments.slice(1).map((arg) => lowerer.lowerExprExpecting(arg, DYN)), type: DYN, loc },
          ], type: DYN, loc };
        }
      }
      const hybrid = lowerObjectAssignHybrid(lowerer, call);
      if (hybrid) return hybrid;
      // `Object.assign({}, lit)` — an EMPTY fresh-literal target and one
      // object-literal source: the result is a fresh object carrying
      // exactly the source literal's properties, which IS the source
      // literal evaluated (both fresh, no alias can tell them apart).
      // Everything else keeps the spread hint (stdlibMemberFence).
      if (call.arguments.length === 2 && !call.arguments.some((a) => ts.isSpreadElement(a))) {
        let target: ts.Expression = call.arguments[0]!;
        while (ts.isParenthesizedExpression(target)) target = target.expression;
        let source: ts.Expression = call.arguments[1]!;
        while (ts.isParenthesizedExpression(source)) source = source.expression;
        if (
          ts.isObjectLiteralExpression(target) && target.properties.length === 0 &&
          ts.isObjectLiteralExpression(source)
        ) {
          return lowerer.lowerExpr(source);
        }
      }
      // `Object.assign(target, { a, b })` onto a class instance or a
      // record-or-class union (`Object.assign(mesh.position, { x, y, z })`):
      // the target, then every source value in order, then each key's
      // [[Set]] through the target's own field, setter, or per-arm write.
      // Returns the target.
      const keyed = lowerObjectAssignLiteralOntoTarget(lowerer, call);
      if (keyed) return keyed;
      const copied = lowerObjectAssignRecordOntoTarget(lowerer, call);
      if (copied) return copied;
      // `Object.assign(target, ...sources)` into an INDEX-SIGNATURE record
      // (the init-config merge pattern): the keyed-write walk over each
      // source, returning the target — lower-containers owns the matrix.
      const merged = lowerObjectAssignIndexShape(lowerer, call);
      if (merged) return merged;
      // `Object.assign(target, source)` over signature-free RECORDS whose
      // source fields all land on same-named target fields of the same type
      // (the mockable-clock restore: `Object.assign(mocked,
      // implementations)` over one shape), or of that type without
      // undefined (a `Partial<Row>` patch onto its row): the per-field copy helper,
      // returning the TARGET — JS's aliasing, the target mutates in
      // place. Source fields the checker calls optional copy behind the
      // not-undefined guard (an omitted optional field holds the
      // undefined arm and must not erase the target's value — Node
      // copies own keys only; an EXPLICIT `k: undefined` source diverges,
      // the explicit-undefined-is-absent stance). Everything else keeps
      // the spread hint.
      if (call.arguments.length === 2 && !call.arguments.some((a) => ts.isSpreadElement(a))) {
        let tProbe = tryLowerExpression(lowerer, call.arguments[0]!);
        const sProbe = tryLowerExpression(lowerer, call.arguments[1]!);
        // A target the checker narrowed past a nullish arm (`x ??= {}`, a
        // guarded read) still lowers as the union; the checker's type is the
        // truth, so narrow to the record arm before the shape test.
        const tNarrowed = tProbe?.type.kind === "union" && lowerer.mapTypeOf(lowerer.typeOf(call.arguments[0]!))?.kind === "record"
          ? true : false;
        // CHECKED-DYNAMIC target and source (the JS file-scope
        // object-literal identity story): the runtime dyn copy — own
        // members of the source land on the target, which returns.
        if (tProbe?.type.kind === "dyn") {
          const loc = locOf(call);
          const target = lowerer.lowerExpr(call.arguments[0]!);
          const rawSource = lowerer.lowerExpr(call.arguments[1]!);
          fenceSymbolFieldCopy(lowerer, call.arguments[1]!, rawSource.type);
          const source = lowerer.coerceToExpected(rawSource, DYN);
          if (target.type.kind === "dyn" && source.type.kind === "dyn") {
            return { kind: "libCall", fn: "dyn.assign", args: [target, source], type: DYN, loc };
          }
        }
        if (tNarrowed && tProbe) {
          const narrowed = lowerer.maybeNarrow(tProbe, call.arguments[0]!);
          if (narrowed.type.kind === "record") tProbe = narrowed;
        }
        if (tProbe?.type.kind === "record" && sProbe?.type.kind === "record") {
          const tShape = lowerer.shapes.get(tProbe.type.shapeId);
          const sShape = lowerer.shapes.get(sProbe.type.shapeId);
          const ok =
            tShape && sShape &&
            !tShape.tuple && !sShape.tuple &&
            !tShape.indexValue && !sShape.indexValue &&
            !shapeHasAccessorSlots(tShape) && !shapeHasAccessorSlots(sShape) &&
            sShape.fields.every((sf) => {
              const tf = tShape.fields.find((x) => x.name === sf.name);
              return tf !== undefined && (typeEquals(tf.type, sf.type) || (sf.type.kind === "union" && mayBeLeftOut(lowerer, call.arguments[1]!, sf.name) &&
                lowerer.armTag(sf.type.unionId, UNDEFINED_T) >= 0 &&
                definedValue(lowerer, { kind: "varRef", localId: "s.0", type: sf.type, loc: locOf(call) }, tf.type, locOf(call)) !== null));
            });
          if (ok) {
            const loc = locOf(call);
            const target = tNarrowed ? lowerer.maybeNarrow(lowerer.lowerExpr(call.arguments[0]!), call.arguments[0]!) : lowerer.lowerExpr(call.arguments[0]!);
            const source = lowerer.lowerExpr(call.arguments[1]!);
            if (target.type.kind === "record" && source.type.kind === "record") {
              const leftOut = new Set(lowerer.shapes.get(source.type.shapeId)!.fields.filter((f) => mayBeLeftOut(lowerer, call.arguments[1]!, f.name) || mayBeUnset(lowerer, call.arguments[1]!, f)).map((f) => f.name));
              const helper = recordAssignHelper(lowerer, target.type.shapeId, source.type.shapeId, leftOut, loc);
              return { kind: "call", callee: helper, args: [target, source], type: target.type, loc };
            }
          }
        }
      }
      const typed = lowerObjectAssignSources(lowerer, call);
      if (typed) return typed;
      // `Object.assign(target, ...sources)` over a CHECKED-DYNAMIC target
      // — the n-ary/spread form (`Object.assign({}, ...plugins.map(p =>
      // p.options), coreOptions)`, support.js's option-table merge). The
      // sources pack into one fresh dyn array FIRST — plain sources
      // retain in, spread sources flatten through the spread-call walk
      // (V8's exact TypeError texts, the source spelling carried for the
      // nullish form) — so every source evaluates and flattens before any
      // copying (JS's ArgumentListEvaluation: a throwing spread leaves
      // the target untouched), then one runtime walk copies each source's
      // own enumerable keys left to right and answers the TARGET
      // (identity, like JS). Each source must enter the dyn world (dyn
      // already, or dynFrom's JSON-safe conversion — a STATIC array
      // spread copies in at the boundary, the documented aliasing
      // stance); anything else keeps the fence. Targets: dyn values, a
      // FRESH object-literal target (`Object.assign({}, ...)` — no alias
      // exists, so building it as a dyn object instead of a record is
      // unobservable), or a nullish unit (Node's ToObject TypeError
      // throws at the call, catchably); aliased record targets keep the
      // fence — their identity could not survive the conversion.
      if (call.arguments.length >= 1 && !ts.isSpreadElement(call.arguments[0]!)) {
        let targetNode: ts.Expression = call.arguments[0]!;
        // A fresh literal under a type assertion (`Object.assign(({ rel: 'preload' } as Props), options)`) is still a fresh literal.
        while (ts.isParenthesizedExpression(targetNode) || ts.isAsExpression(targetNode) || ts.isSatisfiesExpression(targetNode)) targetNode = targetNode.expression;
        const freshLiteralTarget = ts.isObjectLiteralExpression(targetNode);
        const tProbe = freshLiteralTarget ? null : tryLowerExpression(lowerer, call.arguments[0]!);
        const tKind = tProbe?.type.kind;
        if (freshLiteralTarget || tKind === "dyn" || tKind === "nullT" || tKind === "undefinedT") {
          const loc = locOf(call);
          let target = lowerer.lowerExprExpecting(call.arguments[0]!, DYN);
          // A fresh literal target outside JS files lowers to a typed record
          // (boxed), which cannot grow: build the plain dyn object the merge fills.
          if (freshLiteralTarget && !isJsSourceFile(call.getSourceFile()) &&
              (targetNode as ts.ObjectLiteralExpression).properties.every((pr) => ts.isPropertyAssignment(pr) &&
                (ts.isIdentifier(pr.name) || ts.isStringLiteral(pr.name)))) {
            target = { kind: "dynObjLit", fields: (targetNode as ts.ObjectLiteralExpression).properties.map((pr) => {
              const name = (pr as ts.PropertyAssignment).name as ts.Identifier | ts.StringLiteral;
              return { key: { kind: "strLit", value: name.text, type: STRING, loc }, value: lowerer.lowerExprExpecting((pr as ts.PropertyAssignment).initializer, DYN) };
            }), type: DYN, loc };
          }
          if (target.type.kind === "dyn") {
            const t = lowerer.declareHiddenLocal("%oat", DYN);
            const p = lowerer.declareHiddenLocal("%oap", DYN);
            const tRef = (): IrExpr => ({ kind: "varRef", localId: t.id, type: DYN, loc });
            const pRef = (): IrExpr => ({ kind: "varRef", localId: p.id, type: DYN, loc });
            const stmts: IrStmt[] = [
              { kind: "varDecl", localId: t.id, init: target, loc },
              { kind: "varDecl", localId: p.id, init: { kind: "dynArrLit", elems: [], type: DYN, loc }, loc },
            ];
            // V8 spells the optimized apply-path texts (the expression
            // named for a nullish source) only when the spread is the
            // SINGLE LAST argument; every other spread position drives
            // the real iterator protocol, whose failure describes the
            // value — the two runtime variants, picked here by position.
            const sources = call.arguments.slice(1);
            const spreadCount = sources.filter((a) => ts.isSpreadElement(a)).length;
            let ok = true;
            for (let i = 0; i < sources.length; i++) {
              const argNode = sources[i]!;
              const spread = ts.isSpreadElement(argNode);
              const srcNode = spread ? argNode.expression : argNode;
              const rawSource = lowerer.lowerExpr(srcNode);
              fenceSymbolFieldCopy(lowerer, srcNode, rawSource.type, spread);
              const src = lowerer.coerceToExpected(rawSource, DYN);
              if (src.type.kind !== "dyn") {
                ok = false;
                break;
              }
              const argLoc = locOf(argNode);
              const optimized = spreadCount === 1 && i === sources.length - 1;
              stmts.push({
                kind: "exprStmt",
                expr: spread
                  ? optimized
                    ? {
                        kind: "libCall",
                        fn: "dyn.packPushSpread",
                        args: [pRef(), src, { kind: "strLit", value: srcNode.getText(), type: STRING, loc: argLoc }],
                        type: VOID,
                        loc: argLoc,
                      }
                    : { kind: "libCall", fn: "dyn.packPushSpreadIter", args: [pRef(), src], type: VOID, loc: argLoc }
                  : { kind: "libCall", fn: "dyn.packPush", args: [pRef(), src], type: VOID, loc: argLoc },
                loc: argLoc,
              });
            }
            if (ok) {
              return {
                kind: "seqExpr",
                stmts,
                result: { kind: "libCall", fn: "dyn.assignAll", args: [tRef(), pRef()], type: DYN, loc },
                type: DYN,
                loc,
              };
            }
          }
        }
      }
      return null;
    }
    if ((member === "defineProperty" && call.arguments.length === 3) ||
        (member === "getOwnPropertyDescriptor" && call.arguments.length === 2)) {
      if (call.arguments.some((a) => ts.isSpreadElement(a))) return null;
      if (member === "defineProperty") {
        const symbolMetadata = lowerSymbolMetadataDefine(lowerer, call);
        if (symbolMetadata) return symbolMetadata;
      }
      let target = tryLowerExpression(lowerer, call.arguments[0]!);
      const targetNode = call.arguments[0]!;
      // The checker gives C.prototype the instance type, but its lowered
      // value is the shared prototype table, not an instance to unbox.
      const prototypeTarget = ts.isPropertyAccessExpression(targetNode) && targetNode.name.text === "prototype" &&
        (exactClassOfReceiver(lowerer, targetNode.expression) !== null || storedClassValueType(lowerer, targetNode.expression)?.kind === "classval");
      const declaredTarget = target?.type.kind === "dyn" && !prototypeTarget && !isJsSourceFile(targetNode.getSourceFile()) ? lowerer.mapTypeOf(lowerer.typeOf(targetNode)) : null;
      if (target && declaredTarget && isDynTypedRefType(declaredTarget)) target = lowerer.coerceToExpected(target, declaredTarget);
      if (target && member === "defineProperty") {
        const native = lowerClassDataDescriptor(lowerer, call, member, target);
        if (native) return native;
      }
      if (target && member === "getOwnPropertyDescriptor" && isDynTypedRefType(target.type)) {
        const descriptor = lowerClassDescriptorRead(lowerer, call, target);
        if (descriptor) return descriptor;
        target = lowerer.coerceToExpected(target, DYN);
      }
      // Error instances share a live property table with their checked view.
      const keyNode = call.arguments[1]!;
      if (target?.type.kind === "object" && target.type.className !== "%DOMException" && lowerer.errorHierarchyClassOf(target.type.className) &&
          ((ts.isStringLiteral(keyNode) && (keyNode.text === "cause" || keyNode.text === "message")) || lowerer.mapTypeOf(lowerer.typeOf(keyNode))?.kind === "symbol")) {
        target = lowerer.coerceToExpected(target, DYN);
      }
      if (target?.type.kind === "func" && lowerer.dynConvertible(target.type)) {
        const fnName = jsFuncNameOf(call.arguments[0]!, lowerer);
        target = { kind: "dynFrom", value: target, type: DYN, loc: locOf(call.arguments[0]!), ...(fnName !== null ? { fnName } : {}) };
      }
      // A PAGE value's own descriptor (`HTMLInputElement.prototype`, a DOM node):
      // the page's own Object.getOwnPropertyDescriptor answers, the key crossing
      // as a page value; the descriptor is a page value again (its accessors are
      // the page's own functions, called through it).
      if (target?.type.kind === "jsval" && member === "getOwnPropertyDescriptor") {
        const keyNode = call.arguments[1]!;
        const key = lowerer.jsvalIn(lowerer.lowerExpr(keyNode), keyNode);
        const objectGlobal: IrExpr = { kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc: locOf(call) };
        const descriptor: IrExpr = { kind: "jsOp", op: "callMethod", name: member, args: [objectGlobal, target, key], type: JSVAL, loc: locOf(call) };
        return lowerer.coerceToExpected(descriptor, DYN);
      }
      // A typed record target (a UI renderer's instrument meshes: `Object.defineProperty(result, "toJSON", { value: () =>
      // json, enumerable: false })` over a generic `T extends object`): the definition runs on the record itself
      // (entering untyped code by reference), where a new non-enumerable data property is a hidden property reads find
      // and enumeration never lists; the expression's value is the record.
      if (target && member === "defineProperty" && target.type.kind === "record" && browserTarget() && nativeDyn() &&
          !lowerer.shapes.get(target.type.shapeId)?.tuple) {
        const loc = locOf(call);
        const held = lowerer.declareHiddenLocal("%defineTarget", target.type);
        const ref = varRef(held.id, target.type, loc);
        const key = lowerer.lowerExprExpecting(call.arguments[1]!, DYN);
        const descriptor = lowerer.lowerExprExpecting(call.arguments[2]!, DYN);
        if (key.type.kind === "dyn" && descriptor.type.kind === "dyn") {
          return { kind: "seqExpr", stmts: [
            { kind: "varDecl", localId: held.id, init: target, loc },
            { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.defineProperty",
              args: [{ kind: "dynFrom", value: ref, type: DYN, liveRef: true, loc }, key, descriptor], type: DYN, loc }, loc },
          ], result: ref, type: target.type, loc };
        }
      }
      const descriptorPrimitive = member === "getOwnPropertyDescriptor" && target &&
        (target.type.kind === "bool" || target.type.kind === "f64" || target.type.kind === "string");
      // A class value (`Object.getOwnPropertyDescriptor(Plant, "prototype")`): its own properties as compiled code answers
      // them (the class dispatch gives `prototype` the class's prototype), where the page's function answered with its
      // own `prototype`, an object nothing compiled reads.
      const classValue = member === "getOwnPropertyDescriptor" && target?.type.kind === "classval" && nativeDyn() && lowerer.dynConvertible(target.type);
      if (!target || (target.type.kind !== "dyn" && !isUnitType(target.type) && !descriptorPrimitive && !classValue)) return null;
      if (target.type.kind !== "dyn") target = { kind: "dynFrom", value: target, type: DYN, loc: locOf(call.arguments[0]!) };
      const key = lowerer.lowerExprExpecting(call.arguments[1]!, DYN);
      if (key.type.kind !== "dyn") return null;
      if (member === "getOwnPropertyDescriptor") {
        return { kind: "libCall", fn: "dyn.getOwnPropertyDescriptor", args: [target, key], type: DYN, loc: locOf(call) };
      }
      const descriptor = lowerer.lowerExprExpecting(call.arguments[2]!, DYN);
      if (descriptor.type.kind !== "dyn") return null;
      return { kind: "libCall", fn: "dyn.defineProperty", args: [target, key, descriptor], type: DYN, loc: locOf(call) };
    }
    // Object.defineProperties over a CHECKED-DYNAMIC target (test/common's
    // _mustCallInner copying name/length onto the mustCall wrapper): the
    // runtime turns each descriptor's `value` into an own property on
    // the dyn node (OBJ members preserve attributes; FUNC nodes carry an
    // own-property table). Accessors use the target as their receiver.
    // The result is the target, like JS. Typed targets keep the fence:
    // static shapes have no property table to extend.
    if (member === "defineProperties" && call.arguments.length === 2 &&
        !call.arguments.some((a) => ts.isSpreadElement(a))) {
      const prototype = lowerClassPrototypeDescriptors(lowerer, call, member);
      if (prototype) return prototype;
      let target = tryLowerExpression(lowerer, call.arguments[0]!);
      if (target) {
        const native = lowerClassDataDescriptor(lowerer, call, member, target);
        if (native) return native;
      }
      // A FUNCTION-typed target boxes through the dyn boundary: the
      // property table lives on the CLOSURE (shared by every box of this
      // function value), so defining through a fresh box sticks — the
      // wrapper returned later reads the same table.
      if (
        target && target.type.kind === "func" &&
        canBoxFuncIntoDyn(target.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ) {
        const fnName = jsFuncNameOf(call.arguments[0]!, lowerer);
        target = { kind: "dynFrom", value: target, type: DYN, loc: locOf(call.arguments[0]!), ...(fnName !== null ? { fnName } : {}) };
      }
      if (target && isUnitType(target.type)) {
        target = { kind: "dynFrom", value: target, type: DYN, loc: locOf(call.arguments[0]!) };
      }
      if (target?.type.kind === "dyn") {
        const descs = lowerer.lowerExprExpecting(call.arguments[1]!, DYN);
        if (descs.type.kind === "dyn") {
          return { kind: "libCall", fn: "dyn.defineProps", args: [target, descs], type: DYN, loc: locOf(call) };
        }
      }
      return null;
    }
    if (["preventExtensions", "isExtensible", "seal", "isSealed"].includes(member) &&
        call.arguments.length === 1 && !ts.isSpreadElement(call.arguments[0]!)) {
      const value = lowerer.lowerExpr(call.arguments[0]!);
      if (value.type.kind === "string" || value.type.kind === "f64" ||
          value.type.kind === "bool" || value.type.kind === "symbol" || isUnitType(value.type)) {
        if (member === "preventExtensions" || member === "seal") return value;
        const loc = locOf(call);
        const answer: IrExpr = { kind: "boolLit", value: member !== "isExtensible", type: BOOL, loc };
        return isSafeToDiscard(value) ? answer : {
          kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc: value.loc }],
          result: answer, type: BOOL, loc,
        };
      }
      // Native dyn: functions, typed records and arrays, class instances
      // take the dyn operation too (it answers by kind at run time).
      const boxed = value.type.kind !== "dyn" && nativeDyn() && lowerer.dynConvertible(value.type) ? lowerer.coerceToExpected(value, DYN) : value;
      if (boxed.type.kind === "dyn") {
        const operation = {
          preventExtensions: "dyn.preventExtensions", isExtensible: "dyn.isExtensible",
          seal: "dyn.seal", isSealed: "dyn.isSealed",
        } as const;
        const fn = operation[member as keyof typeof operation];
        const result: IrExpr = { kind: "libCall", fn, args: [boxed], type: member.startsWith("is") ? BOOL : DYN, loc: locOf(call) };
        return boxed === value || member.startsWith("is") ? result : lowerer.coerceToExpected(result, value.type);
      }
    }
    // Object.freeze: on a FRESH literal (object or array) the result IS
    // the argument — no alias exists, so the frozen bit is unobservable
    // (writes through the Readonly<T> result are compile errors, and no
    // other reference can write). Primitives pass through per ES2015.
    // Aliased objects keep a fence: a later write through the original
    // reference would need the runtime frozen bit (strict mode throws).
    if (member === "isFrozen" && call.arguments.length === 1) {
      const raw = nativeDyn() ? lowerer.lowerExpr(call.arguments[0]!) : null;
      // A module namespace: its exports are writable to the specification, so it is not frozen.
      if (raw?.type.kind === "moduleNs") return { kind: "boolLit", value: false, type: BOOL, loc: locOf(call) };
      // A union with typed record arms (as Object.freeze below): each arm answers as itself (a record by its frozen bit), a
      // primitive or unit arm true.
      if (raw && browserTarget() && raw.type.kind === "union") {
        const unionId = raw.type.unionId;
        const arms = lowerer.unions.get(unionId)?.arms ?? [];
        if (arms.some((arm) => arm.kind === "record" && !lowerer.shapes.get(arm.shapeId)?.tuple)) {
          const loc = locOf(call);
          const temp = lowerer.declareHiddenLocal("%isFrozen", raw.type);
          const ref = varRef(temp.id, raw.type, loc);
          let result: IrExpr = { kind: "boolLit", value: true, type: BOOL, loc };
          arms.forEach((arm, tag) => {
            if (isUnitType(arm) || arm.kind === "f64" || arm.kind === "bool" || arm.kind === "string" || arm.kind === "symbol" || arm.kind === "bigint") return;
            if (!lowerer.dynConvertible(arm)) lowerer.noLowering("Object.isFrozen of a union arm with no runtime kind", call);
            const payload: IrExpr = { kind: "unionNarrow", unionId, tag, value: ref, type: arm, loc };
            result = {
              kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref, type: BOOL, loc },
              then: { kind: "libCall", fn: "dyn.isFrozen", args: [lowerer.coerceToExpected(payload, DYN)], type: BOOL, loc }, else_: result, type: BOOL, loc,
            };
          });
          return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: temp.id, init: raw, loc }], result, type: BOOL, loc };
        }
      }
      const value = raw && raw.type.kind !== "dyn" && lowerer.dynConvertible(raw.type) ? lowerer.coerceToExpected(raw, DYN) : raw ?? lowerer.lowerExprExpecting(call.arguments[0]!, DYN);
      return { kind: "libCall", fn: "dyn.isFrozen", args: [value], type: BOOL, loc: locOf(call) };
    }
    if (member === "freeze") {
      if (call.arguments.length !== 1 || ts.isSpreadElement(call.arguments[0]!)) {
        lowerer.noLowering(`Object.freeze with ${call.arguments.length} arguments`, call);
      }
      const argNode = call.arguments[0]!;
      let inner: ts.Expression = argNode;
      while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner)) inner = inner.expression;
      const value = isJsSourceFile(call.getSourceFile()) && (ts.isObjectLiteralExpression(inner) || ts.isArrayLiteralExpression(inner))
        ? lowerer.lowerExprExpecting(argNode, DYN) : lowerer.lowerExpr(argNode);
      if (value.type.kind === "dyn") return { kind: "libCall", fn: "dyn.freeze", args: [value], type: DYN, loc: locOf(call) };
      // A page value (a lib dictionary spread, an engine object): the page freezes it, and the result is that same value.
      if (value.type.kind === "jsval" && browserTarget()) {
        const loc = locOf(call);
        return { kind: "jsOp", op: "callMethod", name: "freeze",
          args: [{ kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc }, value], type: JSVAL, loc };
      }
      // A typed record (browser WasmGC): the record's own integrity level — no host adoption, any member types.
      if (nativeDyn() && browserTarget() && value.type.kind === "record" && !lowerer.shapes.get(value.type.shapeId)?.tuple) {
        return { kind: "libCall", fn: "record.freeze", args: [value], type: value.type, loc: locOf(call) };
      }
      // A union with typed record arms (a NetFieldLayout of scalar | struct | var layouts): each record arm freezes as its record
      // (record.freeze under the runtime tag, so the shape's writes test the frozen bit), another reference arm by its runtime kind,
      // and a primitive or unit arm passes. The result is the same value.
      if (nativeDyn() && browserTarget() && value.type.kind === "union") {
        const unionId = value.type.unionId;
        const arms = lowerer.unions.get(unionId)?.arms ?? [];
        const isRecordArm = (arm: IrType): boolean => arm.kind === "record" && !lowerer.shapes.get(arm.shapeId)?.tuple;
        if (arms.some(isRecordArm)) {
          const loc = locOf(call);
          const temp = lowerer.declareHiddenLocal("%freeze", value.type);
          const ref = varRef(temp.id, value.type, loc);
          const stmts: IrStmt[] = [{ kind: "varDecl", localId: temp.id, init: value, loc }];
          arms.forEach((arm, tag) => {
            if (isUnitType(arm) || arm.kind === "f64" || arm.kind === "bool" || arm.kind === "string" || arm.kind === "symbol" || arm.kind === "bigint") return;
            const payload: IrExpr = { kind: "unionNarrow", unionId, tag, value: ref, type: arm, loc };
            let freeze: IrExpr;
            if (isRecordArm(arm)) freeze = { kind: "libCall", fn: "record.freeze", args: [payload], type: arm, loc };
            else if (lowerer.dynConvertible(arm)) freeze = { kind: "libCall", fn: "dyn.freeze", args: [lowerer.coerceToExpected(payload, DYN)], type: DYN, loc };
            else lowerer.noLowering("Object.freeze of a union arm with no runtime kind", call);
            stmts.push({
              kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref, type: BOOL, loc },
              then: [{ kind: "exprStmt", expr: freeze, loc }], else_: null, loc,
            });
          });
          return { kind: "seqExpr", stmts, result: ref, type: value.type, loc };
        }
      }
      // Native dyn: an array, function, typed value or class instance freezes by its runtime kind (an array through its marker); the
      // result is the same value, back in its static type.
      if (nativeDyn() && lowerer.dynConvertible(value.type) &&
          !(value.type.kind === "string" || value.type.kind === "f64" || value.type.kind === "bool" || value.type.kind === "symbol" || isUnitType(value.type))) {
        return lowerer.coerceToExpected({ kind: "libCall", fn: "dyn.freeze", args: [lowerer.coerceToExpected(value, DYN)], type: DYN, loc: locOf(call) }, value.type);
      }
      if (
        value.type.kind === "string" || value.type.kind === "f64" ||
        value.type.kind === "bool" || value.type.kind === "symbol" || value.type.kind === "bigint" ||
        isUnitType(value.type)
      ) {
        return value; // ES2015: freeze of a primitive is the primitive
      }
      if (value.type.kind === "union" && lowerer.unions.get(value.type.unionId)?.arms.every((arm) =>
          isUnitType(arm) || arm.kind === "f64" || arm.kind === "bigint" || arm.kind === "bool" || arm.kind === "string" || arm.kind === "symbol")) return value;
      // A fresh literal on a target with no runtime freeze (engine dyn model): the frozen bit is unobservable only while nothing writes through it.
      if (!nativeDyn() && (ts.isObjectLiteralExpression(inner) || ts.isArrayLiteralExpression(inner))) return value;
      lowerer.noLowering(
        "Object.freeze of a possibly-aliased value",
        call,
        "freeze of a FRESH object/array literal (and of primitives) compiles — frozen-ness is unobservable there; an aliased target's later writes would need the runtime frozen bit",
      );
    }
    // `Object.hasOwn(r, k)` over a RECORD receiver: a record's own-key set
    // is its declared field list, so membership is a compare chain against
    // the field names (interned per shape). Undefined-armed (optional)
    // fields answer by their runtime tag — the explicit-undefined-is-absent
    // stance: an omitted optional field holds the undefined arm and reads
    // as NOT own, exactly Node's absent key (an EXPLICIT `k: undefined`
    // diverges — documented next to the child-env/JSON rule). Tuple
    // and accessor-carrying shapes keep the SC2020 fence. Index-signature
    // records additionally probe the overflow map; non-record receivers
    // do too.
    if (member === "hasOwn" && call.arguments.length === 2 && !call.arguments.some((a) => ts.isSpreadElement(a))) {
      const recvNode = call.arguments[0]!;
      const keyNode = call.arguments[1]!;
      const probed = tryLowerExpression(lowerer, recvNode);
      const constructor = probed?.type.kind === "classval" ? lowerer.classes.get(probed.type.className) : undefined;
      // A page value (a `Record<string, any>` receiver maps to one) asks the page's own Object.hasOwn.
      if (probed?.type.kind === "jsval" && !(hostHandlesEnabled() && nativeDyn())) {
        const loc = locOf(call);
        const objectCtor: IrExpr = { kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc };
        const key = lowerer.jsvalIn(lowerer.lowerExpr(keyNode), keyNode);
        return { kind: "jsExit", value: { kind: "jsOp", op: "callMethod", name: "hasOwn", args: [objectCtor, probed, key], type: JSVAL, loc }, type: BOOL, loc } as IrExpr;
      }
      // A CHECKED-DYNAMIC receiver (the JS file-scope object-literal
      // identity story): the runtime dyn probe — OBJ member presence, ARR
      // index bounds, Node's ToObject TypeError on nullish. A native host has
      // no page Object: a page value takes the same probe.
      if (probed?.type.kind === "dyn" || (probed && isDynTypedRefType(probed.type)) || probed?.type.kind === "jsval" ||
          (probed?.type.kind === "object" && lowerer.errorHierarchyClassOf(probed.type.className)) ||
          (probed && constructor && (constructor.callableBase || hasRuntimeStatics(constructor))) ||
          (probed?.type.kind === "func" && lowerer.dynConvertible(probed.type))) {
        const loc = locOf(call);
        const receiver = lowerer.coerceToExpected(probed, DYN);
        const rawKey = lowerer.lowerExpr(keyNode);
        if (rawKey.type.kind === "dyn" || rawKey.type.kind === "symbol" ||
            rawKey.type.kind === "union" && lowerer.dynConvertible(rawKey.type)) return {
          kind: "libCall", fn: "dyn.hasOwnComputed", args: [receiver, lowerer.coerceToExpected(rawKey, DYN)], type: BOOL, loc,
        };
        const key = ownPropertyKey(lowerer, rawKey);
        if (!key) return null;
        return { kind: "libCall", fn: "dyn.hasOwn", args: [receiver, key], type: BOOL, loc };
      }
      // An array with a number key: its own index properties are exactly the present slots, as `k in arr` tests
      // them (no array index is inherited).
      if (probed?.type.kind === "array") {
        if (lowerer.mapTypeOf(lowerer.typeOf(keyNode))?.kind === "f64") {
          const arr = lowerer.lowerExpr(recvNode);
          return { kind: "arrayHas", arr, index: lowerer.lowerExprExpecting(keyNode, F64), type: BOOL, loc: locOf(call) };
        }
      }
      if (probed?.type.kind !== "record") return null;
      const shape = lowerer.shapes.get(probed.type.shapeId);
      if (!shape || shape.tuple || shapeHasAccessorSlots(shape)) return null;
      const loc = locOf(call);
      const receiver = lowerer.lowerExpr(recvNode);
      if (receiver.type.kind !== "record") return null; // probe/lower drift: keep the fence
      const key = ownPropertyKey(lowerer, lowerer.lowerExpr(keyNode));
      if (!key) return null;
      const helper = recordHasOwnHelper(lowerer, receiver.type.shapeId, loc);
      return { kind: "call", callee: helper, args: [receiver, key], type: BOOL, loc };
    }
    if (member !== "keys" && member !== "values" && member !== "entries") return null;
    if (call.arguments.length !== 1 || ts.isSpreadElement(call.arguments[0]!)) return null;
    const argNode = call.arguments[0]!;
    // A compiled PROGRAM module namespace is a nominal token whose members
    // remain live bindings, but its enumerable key set is static and Node
    // sorts it in code-unit order. Materialize exactly those value-export
    // names for Object.keys; values/entries would need a heterogeneous live
    // view and stay explicitly fenced. Builtin namespaces also stay fenced:
    // their exact runtime export set is Node-owned, not the ambient subset.
    {
      const probed = tryLowerExpression(lowerer, argNode);
      if (probed?.type.kind === "moduleNs") {
        if (member !== "keys") {
          lowerer.noLowering(
            `Object.${member} over a module namespace`,
            call,
            "read the named exports directly (module namespace values are live and may have heterogeneous representations)",
          );
        }
        const source = lowerer.sourceFileOfModuleNamespace(probed.type);
        if (source === null) {
          lowerer.noLowering(
            "Object.keys over a builtin module namespace",
            call,
            "access the builtin's named exports directly (the exact runtime key census is Node-owned)",
          );
        }
        const moduleSymbol = source ? lowerer.checker.getSymbolAtLocation(source) : undefined;
        const names: string[] = [];
        (moduleSymbol ? lowerer.checker.getExportsOfModule(moduleSymbol) : []).forEach((symbol) => {
          const name = symbol.name;
          if (name.startsWith("__") || name === "export=") return;
          const target = symbol.flags & ts.SymbolFlags.Alias
            ? lowerer.checker.getAliasedSymbol(symbol)
            : symbol;
          if (target.flags & ts.SymbolFlags.Value) names.push(name);
        });
        // (A CommonJS module's exports object keeps the order its exports are written in.)
        if (!source || !isCjsJsFile(source, lowerer.program)) names.sort();
        const loc = locOf(call);
        const result: IrExpr = {
          kind: "arrayLit",
          elems: names.map((name) => ({ kind: "strLit", value: name, type: STRING, loc })),
          type: arrayOf(STRING),
          loc,
        };
        const receiver = lowerer.lowerExpr(argNode);
        return isSafeToDiscard(receiver)
          ? result
          : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: receiver, loc }], result, type: result.type, loc };
      }
    }
    // A CHECKED-DYNAMIC argument — the checker may still spell a record
    // type (the JS file-scope object-literal identity story stores the
    // dyn object), so the LOWERED value's kind is the dispatch: the
    // runtime walks the dyn node's own keys (integer-like keys first,
    // JS's own-key order) and answers a dyn array.
    {
      const probed = tryLowerExpression(lowerer, argNode);
      // A narrowed read of an `any`-sourced Record<string, unknown> keeps the
      // engine value (jsval): the same runtime own-key walk applies after the
      // checked jsval→dyn crossing.
      const isDyn = probed?.type.kind === "dyn" || probed?.type.kind === "jsval";
      // Unit-typed arguments (Object.keys(null)) ride the same runtime
      // walk: it throws Node's catchable TypeError.
      const isFunction = probed?.type.kind === "func" && lowerer.dynConvertible(probed.type);
      const isPrimitive = probed !== null && probed !== undefined &&
        (isUnitType(probed.type) || probed.type.kind === "string" ||
         probed.type.kind === "f64" || probed.type.kind === "bool");
      const isJsUnion = probed?.type.kind === "union" && isJsSourceFile(call.getSourceFile()) && lowerer.dynConvertible(probed.type);
      // A structural type that classes flow into (interfaceClassArms): a union of its record arm and class arms. Each arm's own keys
      // are what Object.keys answers, so the runtime key walk over the value (the arm it holds) is exact.
      const isArmsUnion = probed?.type.kind === "union" && nativeDyn() && interfaceClassArmsEnabled() &&
        (lowerer.unions.get(probed.type.unionId)?.arms.every((arm) => arm.kind === "record" || arm.kind === "object") ?? false) &&
        lowerer.dynConvertible(probed.type);
      if (isDyn || isPrimitive || isFunction || isJsUnion || isArmsUnion || (probed && isDynTypedRefType(probed.type))) {
        const fn = member === "keys" ? "dyn.objKeys" : member === "values" ? "dyn.objValues" : "dyn.objEntries";
        let v = lowerer.lowerExpr(argNode);
        if (v.type.kind === "jsval") v = lowerer.coerceToExpected(v, DYN);
        else if (v.type.kind !== "dyn") v = { kind: "dynFrom", value: v, type: DYN, loc: locOf(call) };
        return { kind: "libCall", fn, args: [v], type: DYN, loc: locOf(call) };
      }
    }
    let argIr = lowerer.mapTypeOf(lowerer.typeOf(argNode));
    // Inferred records can carry runtime-optional index values that the
    // checker omits (named regex captures). Enumerate the represented shape.
    const represented = tryLowerExpression(lowerer, argNode);
    if (represented?.type.kind === "record") argIr = represented.type;
    const enumerateRecord = (argIr: IrType & { kind: "record" }, receiverIn: IrExpr | null): IrExpr | null => {
    const shape = lowerer.shapes.get(argIr.shapeId);
    if (!shape || shape.tuple) return null; // tuple → the fence
    // Accessor-carrying shapes: Node's answer includes the accessor NAMES
    // (own enumerable properties) and — for values/entries — the getter
    // RESULTS, invoked in key order. The static field walk models neither
    // (accessor slots live outside declaredOrder), so the surface fences.
    if (shapeHasAccessorSlots(shape)) {
      lowerer.unsupported(
        "SC1090",
        call,
        `Object.${member} over a shape carrying get/set accessor properties (Node lists the accessor names${member === "keys" ? "" : " and invokes the getters"} — the static key walk cannot; read the properties explicitly)`,
      );
    }
    // unknown[] uses the checked-dynamic array representation. Enumerate
    // a live view of the record so values retain their identities and the
    // result never pretends to be a native vector or an island array.
    const enumerationType = lowerer.mapTypeOf(lowerer.typeOf(call));
    if ((member === "values" || member === "entries") &&
        (enumerationType?.kind === "dyn" || enumerationType === null && isJsSourceFile(call.getSourceFile()))) {
      let receiver = lowerer.coerceToExpected(receiverIn ?? lowerer.lowerExpr(argNode), DYN);
      if (receiver.type.kind !== "dyn") lowerer.badType(argNode, lowerer.typeOf(argNode));
      if (receiver.kind === "dynFrom" && receiver.value.type.kind === "record") receiver = { ...receiver, liveRef: true };
      return { kind: "libCall", fn: member === "values" ? "dyn.objValues" : "dyn.objEntries", args: [receiver], type: DYN, loc: locOf(call) };
    }
    if (shape.indexValue) {
      // Index-signature (overflow-carrying) shapes: the runtime walk —
      // declared fields first, then the overflow in JS own-key order
      // (lowerObjectIterOverIndexShape in lower-containers).
      if (receiverIn) {
        const rt = lowerer.irTypeOf(call);
        if (rt.kind !== "array") lowerer.badType(call, lowerer.typeOf(call));
        return objectIterOverIndexShape(lowerer, call, member, argIr, shape, receiverIn, rt, locOf(call));
      }
      return lowerObjectIterOverIndexShape(lowerer, call, member, argIr, shape);
    }
    const loc = locOf(call);
    let resultT = lowerer.irTypeOf(call);
    // Values typed as a package's (`Object.values(clients)` over `Partial<Record<K, Client>>`): the checker's
    // `(Client | undefined)[]` is one engine-held array (mapType's npm-jsval absorption), so the walk builds the static
    // array of the field values and hands it over as that engine value.
    const toEngine = member === "values" && resultT.kind === "jsval";
    if (toEngine) resultT = arrayOf(JSVAL);
    // JavaScript whose untyped parameter a call specialized to a typed record (Babylon Lite's `setEffectUniforms(wrapper,
    // data)` walking `Object.keys(data)` over a UI renderer's `{ 2: block, 3: relief }`): the result is the record's keys
    // as a string array, entering the untyped value JavaScript holds there.
    if (member === "keys" && resultT.kind === "dyn" && isJsSourceFile(call.getSourceFile())) {
      const receiver = objectEnumerationReceiver(lowerer, receiverIn ?? lowerer.lowerExpr(argNode), argIr, loc);
      return lowerer.coerceToExpected(recordKeysArrayCall(lowerer, receiver, argIr, shape, loc), DYN);
    }
    if (resultT.kind !== "array") lowerer.badType(call, lowerer.typeOf(call)); // defensive
    const receiver = objectEnumerationReceiver(lowerer, receiverIn ?? lowerer.lowerExpr(argNode), argIr, loc);
    if (member === "keys") {
      // The keys walk is shared with for-in (which iterates exactly the
      // keys Object.keys answers — one construction, one intern key).
      return recordKeysArrayCall(lowerer, receiver, argIr, shape, loc);
    }

    // The result-element type each field's value flows into: string for
    // keys, the checker's value union for values, the [string, V] tuple's
    // "1" field for entries.
    let valueT: IrType | null = null;
    let tupleT: (IrType & { kind: "record" }) | null = null;
    if (member === "values") valueT = resultT.elem;
    if (member === "entries") {
      if (resultT.elem.kind !== "record") lowerer.badType(call, lowerer.typeOf(call));
      tupleT = resultT.elem;
      const tupleShape = lowerer.shapes.get(resultT.elem.shapeId);
      if (!tupleShape?.tuple || tupleShape.fields.length !== 2) lowerer.badType(call, lowerer.typeOf(call));
      valueT = tupleShape.fields.find((f) => f.name === "1")!.type;
    }

    const key = `obj.${member}:${argIr.shapeId}:${typeKey(resultT)}`;
    let helper = lowerer.arrHofHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, `%obj.${member}`, key);
      const recT = argIr;
      const ref: IrExpr = { kind: "varRef", localId: "r.0", type: recT, loc };
      const outRef: IrExpr = { kind: "varRef", localId: "out.0", type: resultT, loc };
      const fn: IrFunction = {
        name: helper,
        params: [{ localId: "r.0", name: "r", type: recT }],
        returnType: resultT,
        locals: [
          { id: "r.0", name: "r", type: recT, mutable: true },
          { id: "out.0", name: "out", type: resultT, mutable: false },
        ],
        body: [],
        loc,
      };
      const finalize = (): void => {
        const latest = lowerer.shapes.get(argIr.shapeId);
        const current: import("../../ir/ir.js").IrRecordShape = latest !== undefined ? latest : shape;
        const body: IrStmt[] = [
          { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: resultT, loc }, loc },
        ];
        // A record built from untyped data that kept undeclared keys (backend: only builds that can produce one answer 1): the runtime
        // key walk over the value, each value checked into the declared element type.
        if (nativeDyn()) {
          body.push({
            kind: "if",
            cond: { kind: "libCall", fn: "record.hasSrc", args: [ref], type: BOOL, loc },
            then: [{ kind: "return", loc, value: lowerer.coerceToExpected({ kind: "libCall", fn: member === "values" ? "dyn.objValues" : "dyn.objEntries",
              args: [{ kind: "dynFrom", value: ref, type: DYN, loc }], type: DYN, loc }, resultT) }],
            else_: null,
            loc,
          });
        }
        const order = current.declaredOrder ?? current.fields.map((f) => f.name);
        for (const name of order) {
          const f = current.fields.find((x) => x.name === name)!;
          const raw: IrExpr = { kind: "recordGet", obj: ref, shapeId: argIr.shapeId, field: f.name, type: f.type, loc };
          // The pushed element per member; null when the field's value
          // cannot flow into the result element type.
          const elemOf = (value: IrExpr, vt: IrType): IrExpr | null => {
            if (!valueT) return null;
            if (typeEquals(vt, valueT)) return value;
            if (valueT.kind === "dyn" && lowerer.dynConvertible(vt)) return lowerer.coerceToExpected(value, DYN);
            if (valueT.kind === "union" && vt.kind !== "union") {
              const tag = lowerer.armTag(valueT.unionId, vt);
              if (tag >= 0) {
                return { kind: "unionWrap", unionId: valueT.unionId, tag, value, type: valueT, loc };
              }
            }
            return null;
          };
          // Undefined-armed fields: the push is guarded by a tag test, and
          // the pushed value is the narrowed non-undefined arm.
          let guardUndefTag: number | null = null;
          let value: IrExpr = raw;
          let vt: IrType = f.type;
          if (f.type.kind === "union") {
            const undefTag = lowerer.armTag(f.type.unionId, UNDEFINED_T);
            if (undefTag >= 0) {
              guardUndefTag = undefTag;
              const arms = lowerer.unions.get(f.type.unionId)?.arms ?? [];
              const others = arms.filter((a): boolean => a.kind !== "undefinedT");
              if (valueT?.kind === "dyn" || typeEquals(f.type, valueT ?? f.type)) {
              // The field union IS the result union (single-field shapes):
              // push the raw box — but then the undefined skip must NOT
              // narrow. Handled below via vt === valueT.
                value = raw;
                vt = f.type;
              } else if (others.length === 1) {
                vt = others[0]!;
              // A UNIT other arm (`null | undefined` fields — the mixed-
              // defaults spread idiom; undefined was filtered above, so
              // the unit is null): units carry no payload, so the guarded
              // push writes the unit LITERAL — unionNarrow to a unit arm
              // (and unionWrap of a narrowed unit) is malformed IR; the
              // literal is the one legal unit spelling.
                value = isUnitType(vt)
                  ? { kind: "unitLit", unit: "null", type: vt, loc }
                  : { kind: "unionNarrow", unionId: f.type.unionId, tag: lowerer.armTag(f.type.unionId, vt), value: raw, type: vt, loc };
              } else {
                lowerer.unsupported(
                  "SC1090",
                  call,
                  `Object.${member} over '${lowerer.fmt(argIr)}' (field '${f.name}' is a multi-arm union that ` +
                    "cannot re-tag into the result element type — read the fields directly)",
                );
              }
            } else if (valueT?.kind !== "dyn" && !typeEquals(f.type, valueT ?? f.type)) {
              lowerer.unsupported(
                "SC1090",
                call,
                `Object.${member} over '${lowerer.fmt(argIr)}' (field '${f.name}' is a union that cannot ` +
                  "re-tag into the result element type — read the fields directly)",
              );
            }
          }
          const coerced = elemOf(value, vt);
          if (!coerced) {
            lowerer.unsupported(
              "SC1090",
              call,
              `Object.${member} over '${lowerer.fmt(argIr)}' (field '${f.name}' of type '${lowerer.fmt(f.type)}' ` +
                `cannot flow into the '${lowerer.fmt(valueT!)}' result element — read the fields directly)`,
            );
          }
          const pushed: IrExpr =
            member === "values"
              ? coerced
              : {
                  kind: "recordLit",
                  fields: [
                    { name: "0", value: { kind: "strLit", value: f.name, type: STRING, loc } },
                    { name: "1", value: coerced },
                  ],
                  type: tupleT!,
                  loc,
                };
          const pushStmt: IrStmt = {
            kind: "exprStmt",
            expr: { kind: "arrIntrinsic", method: "push", receiver: outRef, args: [pushed], type: F64, loc },
            loc,
          };
          body.push(
            guardUndefTag !== null && f.type.kind === "union"
              ? {
                  kind: "if",
                  cond: { kind: "unionIsTag", unionId: f.type.unionId, tag: guardUndefTag, negated: true, value: raw, type: BOOL, loc },
                  then: [pushStmt],
                  else_: null,
                  loc,
                }
              // An optional checked-dynamic field (`{ a?: unknown }`) is listed while the object has its key, as Node
              // lists it: an omitted or deleted one holds the absent marker.
              : f.optional
                ? {
                    kind: "if",
                    cond: { kind: "recordHas", obj: ref, shapeId: argIr.shapeId, field: f.name, type: BOOL, loc },
                    then: [pushStmt],
                    else_: null,
                    loc,
                  }
                // An engine-value field (`Partial<Record<K, Client>>` of a package's values) has no absent state: one
                // holding undefined is skipped, the undefined-arm rule above (an unset optional never made it into
                // the object; an explicit undefined is dropped too, SEMANTICS.md 36).
                : f.type.kind === "jsval" || (f.type.kind === "dyn" || f.type.kind === "f64") && nativePageWithoutEngine()
                  ? {
                      kind: "if",
                      cond: untypedFieldPresent(raw, loc)!,
                      then: [pushStmt],
                      else_: null,
                      loc,
                    }
                  : pushStmt,
          );
        }
        body.push({ kind: "return", value: outRef, loc });
        fn.body = body;
      };
      finalize();
      lowerer.arrHofHelpers.set(key, helper);
      lowerer.shapeOrderHelperFinalizers.push(finalize);
      lowerer.liftedFns.push(fn);
    }
    const walked: IrExpr = { kind: "call", callee: helper, args: [receiver], type: resultT, loc };
    return toEngine ? lowerer.coerceToExpected(walked, JSVAL) : walked;
    };
    // A union of record arms (the checker spells ONE object type; the
    // representation keeps one arm per shape that flows into it, e.g. a
    // declared Partial<Record<K, V>> and an inferred literal): the walk
    // dispatches on the arm tag, each arm running its own static key walk;
    // a unit arm is the TypeError Object.keys(null) throws.
    if (represented?.type.kind === "union") {
      const argIr = represented.type;
      const arms = lowerer.unions.get(argIr.unionId)?.arms ?? [];
      const recordArms = arms.filter((a) => a.kind === "record");
      const resultU = lowerer.irTypeOf(call);
      if (recordArms.length > 0 && arms.every((a) => a.kind === "record" || isUnitType(a)) && resultU.kind === "array") {
        const loc = locOf(call);
        const key = `obj.${member}.union:${argIr.unionId}:${typeKey(resultU)}`;
        let helper = lowerer.arrHofHelpers.get(key);
        if (!helper) {
          const unionT = argIr;
          const name = keyedHelperName(lowerer, `%obj.${member}.union`, key);
          const value: IrExpr = { kind: "varRef", localId: "u.0", type: unionT, loc };
          const body: IrStmt[] = [];
          for (const arm of recordArms) {
            const tag = lowerer.armTag(unionT.unionId, arm);
            const narrowed: IrExpr = { kind: "unionNarrow", unionId: unionT.unionId, tag, value, type: arm, loc };
            const armCall = enumerateRecord(arm as IrType & { kind: "record" }, narrowed);
            if (!armCall) return null;
            body.push({
              kind: "if", cond: { kind: "unionIsTag", unionId: unionT.unionId, tag, value, negated: false, type: BOOL, loc },
              then: [{ kind: "return", value: armCall, loc }], else_: null, loc,
            });
          }
          body.push({ kind: "throw", value: { kind: "libCall", fn: "error.new",
            args: [{ kind: "strLit", value: "Cannot convert undefined or null to object", type: STRING, loc }],
            type: { kind: "object", className: "%TypeError" }, loc }, loc });
          lowerer.liftedFns.push({
            name, params: [{ localId: "u.0", name: "u", type: unionT }], returnType: resultU,
            locals: [{ id: "u.0", name: "u", type: unionT, mutable: false }], body, loc,
          });
          lowerer.arrHofHelpers.set(key, name);
          helper = name;
        }
        return { kind: "call", callee: helper, args: [lowerer.lowerExpr(argNode)], type: resultU, loc };
      }
    }
    if (argIr?.kind !== "record") return null; // Maps, classes, arrays → the SC2020 fence
    return enumerateRecord(argIr, null);
  }

/** The declaration's real Block body. tsgo's remote child indexing can hand
 * back a jsdoc node as `.body` — a JS `function f() {...}` annotated
 * `@type {() => undefined}` answers the jsdoc FUNCTION TYPE node (the
 * 09-lower-stmts-undefined crash signature) while the actual Block sits
 * elsewhere in the children — so recover it by kind, never by slot. Null
 * when the declaration truly has no block. */
function blockBodyOf(decl: ts.FunctionLikeDeclaration): ts.Block | null {
  const body = decl.body;
  if (body === undefined) return null;
  if (ts.isBlock(body)) return body;
  return decl.forEachChild((c) => (ts.isBlock(c) ? c : undefined)) ?? null;
}

export function lowerFunction(lowerer: Lowerer, decl: ts.FunctionDeclaration): IrFunction | null {
    // Overload signatures and ambient declarations are type-world: they
    // share the implementation's symbol (when one exists) but have no body
    // of their own — collection skipped them and the run/discover loops do
    // too; this guard is defensive.
    if (!decl.body) return null;
    const declSymbol = declSymbolOf(lowerer, decl);
    const sig = declSymbol ? lowerer.fnSigsBySymbol.get(declSymbol) : undefined;
    if (!sig) return null; // signature collection failed
    const fn = lowerFunctionWith(lowerer, decl, sig);
    // experimentalCheckedJsdoc: a verified declaration's typed clone, and F's entry check into it (checked-jsdoc.ts).
    const plan = fn ? checkedJsdocPlan(lowerer, decl) : null;
    if (fn && plan) addTypedClone(lowerer, decl, fn, plan, false, (params, returnType) =>
      lowerFunctionWith(lowerer, decl, { ...sig, name: sig.name + TYPED_CLONE_SUFFIX, params, returnType }));
    return fn;
  }

function lowerFunctionWith(lowerer: Lowerer, decl: ts.FunctionDeclaration, sig: FnSig): IrFunction | null {
    const declSymbol = declSymbolOf(lowerer, decl);

    const bodyReturn = sig.generator !== undefined
      ? lowerer.genBodyReturnType(sig.returnType)
      : lowerer.bodyReturnType(sig.isAsync === true, sig.returnType);
    const ctx = newFnCtx(false, null, null, bodyReturn);
    ctx.isAsync = sig.isAsync === true;
    if (sig.generator !== undefined) ctx.generator = sig.generator;
    const diagsBefore = lowerer.diags.length;
    lowerer.fnStack.push(ctx);
    try {
      const { params, prologue } = lowerer.declareParams(decl.parameters, sig.params);
      if (isJsSourceFile(decl.getSourceFile()) && holdsReceiver(decl)) prologue.unshift(receiverAtEntry(lowerer.declareThis(DYN), sig.generator !== undefined, locOf(decl)));
      // The synthetic `arguments` slot follows the declared parameters;
      // reads resolve to this dyn array.
      if (sig.params.length > decl.parameters.length && (sig.params[sig.params.length - 1]!.mode === "dynRest" || sig.params[sig.params.length - 1]!.mode === "arguments")) {
        const argsLocal = lowerer.declareHiddenLocal("%arguments", DYN);
        params.push({ localId: argsLocal.id, name: "%arguments", type: DYN });
        ctx.argumentsLocal = argsLocal;
      }
      if (isJsSourceFile(decl.getSourceFile()) && sig.params.length === 1 &&
          sig.params[0]?.mode === "dynRest" && bodyReadsArguments(decl)) {
        const argsLocal = lowerer.declareHiddenLocal("%arguments", DYN);
        prologue.push({ kind: "varDecl", localId: argsLocal.id, init: {
          kind: "dynInvoke", recv: varRef(params[0]!.localId, DYN, locOf(decl)), method: "slice",
          calleeName: "Array.prototype.slice", args: [], type: DYN, loc: locOf(decl),
        }, loc: locOf(decl) });
        ctx.argumentsLocal = argsLocal;
      }
      const bodyBlock = blockBodyOf(decl);
      if (!bodyBlock) {
        lowerer.unsupported("SC1090", decl, "function declarations whose block body the frontend cannot locate");
      }
      const body = [...prologue, ...lowerer.lowerStmts(bodyBlock.statements)];
      appendImplicitUndefinedReturn(lowerer, body, bodyReturn, locOf(decl));
      const fn: IrFunction = {
        name: sig.name,
        sourceName: decl.name?.text ?? "<anonymous>",
        jsLength: jsLengthOf(decl.parameters),
        ...(!sig.isAsync && !sig.generator ? { ownsPrototype: true as const } : {}),
        params,
        returnType: bodyReturn,
        locals: lowerer.ctx.locals,
        body,
        loc: locOf(decl),
      };
      if (sig.isAsync) fn.async = true;
      if (sig.generator !== undefined) fn.generator = sig.generator;
      return fn;
    } catch (e) {
      // A poison OUTSIDE the per-statement catches (a parameter DEFAULT
      // whose initializer is fenced, a parameter PATTERN over a class
      // that never lowered): the diagnostic is already recorded — the
      // function skips, like a signature-blocked one, instead of killing
      // the whole analysis.
      if (!(e instanceof PoisonError)) throw e;
      // JS sources defer function-level poisons like statement fences
      // (the sentence-walker idiom `({ parent: sentenceNode })` over the
      // #private-fenced AstPath): the function compiles as its OWN
      // runtimeFence — CALLING it throws the first captured diagnostic
      // at the declaration's position — so a reachable-but-broken
      // signature stops the RUN at its own site instead of the build.
      // ICEs (SC9001) stay compile errors, exactly like lowerStmts.
      if (defersRefusals(decl.getSourceFile())) {
        // An ABI type naming a class that never REGISTERED (the sentence-
        // walker idiom's path type — the #private fence) is fine to emit:
        // callers CAN lower calls to this symbol (a same-typed param
        // passes straight through — no construction needed), so the fence
        // function must exist, and run()'s unregistered-class sweep
        // rewrites every such slot to the inert f64 placeholder before
        // emission — caller and fence stay ABI-consistent.
        const params: IrParam[] = sig.params.map((p, i) => ({ localId: `%pf${i}`, name: `%pf${i}`, type: p.type }));
        const fence = lowerer.deferToRuntimeFence(diagsBefore, decl, {
          kind: "function",
          name: sig.name,
          params,
          returnType: bodyReturn,
          ...(sig.isAsync ? { async: true as const } : {}),
          ...(sig.generator ? { generator: sig.generator } : {}),
        });
        if (fence) return fence;
      }
      return null;
    } finally {
      lowerer.fnStack.pop();
    }
  }

/** `r.f(args)` where `r` is a record and `f` a func-typed field: an
   * ordinary indirect call through the field's closure value. Deliberately
   * record-only — calling a func-typed CLASS field stays rejected (the
   * generic method-call rejection in lowerCall). */
/** `Object.assign(fn, { bold, ... })` → a HYBRID record literal: the
   * reserved %call field takes the function, each source object literal's
   * properties fill their declared fields (later sources override, JS's
   * last-write-wins — one entry per name, source values still evaluate in
   * order through the literal lowering's shared rules). Bounded to the
   * chalk shape on purpose: the RESULT type must map to a %call-carrying
   * record, sources must be plain object literals (an `as` cast unwraps),
   * and every declared field must be filled. REPRESENTATION NOTE
   * (SEMANTICS.md): the result is a FRESH record, not the mutated `fn` —
   * `assigned === fn` is false here where JS answers true, and `typeof`
   * would answer object; portless's colors.ts never observes either.
   * Null (→ the stdlib fence) for every other Object.assign form. */
  function lowerObjectAssignHybrid(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
    const mapped = lowerer.mapTypeOf(lowerer.typeOf(call));
    if (mapped?.kind !== "record") return null;
    const shape = lowerer.shapes.get(mapped.shapeId);
    const callField = shape?.fields.find((f) => f.name === "%call");
    if (!shape || !callField || callField.type.kind !== "func") return null;
    if (call.arguments.length < 2 || call.arguments.some((a) => ts.isSpreadElement(a))) return null;
    const loc = locOf(call);
    const values = new Map<string, IrExpr>();
    values.set("%call", lowerer.lowerExprExpecting(call.arguments[0]!, callField.type));
    for (const argNode of call.arguments.slice(1)) {
      let src: ts.Expression = argNode;
      while (ts.isParenthesizedExpression(src) || ts.isAsExpression(src) || ts.isTypeAssertion(src)) src = src.expression;
      if (!ts.isObjectLiteralExpression(src)) {
        lowerer.unsupported(
          "SC1090",
          argNode,
          "Object.assign sources other than plain object literals when building a function-with-properties value",
        );
      }
      for (const prop of src.properties) {
        const nameOk =
          (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name));
        if (!nameOk) {
          lowerer.unsupported(
            "SC1090",
            prop,
            "this property form in an Object.assign source building a function-with-properties value",
          );
        }
        const name = (prop.name as ts.Identifier | ts.StringLiteral).text;
        const fieldType = shape.fields.find((f) => f.name === name)?.type;
        if (!fieldType) {
          lowerer.unsupported(
            "SC1090",
            prop,
            `the property '${name}' missing from the assigned result type '${lowerer.fmt(mapped)}'`,
          );
        }
        const value = ts.isPropertyAssignment(prop)
          ? lowerer.lowerExprExpecting(prop.initializer, fieldType)
          : lowerer.coerceInto(prop, lowerer.lowerShorthandValue(prop as ts.ShorthandPropertyAssignment), fieldType);
        values.set(name, value);
      }
    }
    const fields: { name: string; value: IrExpr }[] = [];
    for (const f of shape.fields) {
      const v = values.get(f.name);
      if (!v) {
        const absent = lowerer.wrappedUndefined(f.type, loc);
        if (!absent) {
          lowerer.unsupported(
            "SC1090",
            call,
            `Object.assign leaving the required field '${f.name}' of '${lowerer.fmt(mapped)}' unfilled`,
          );
        }
        fields.push({ name: f.name, value: absent });
        continue;
      }
      fields.push({ name: f.name, value: v });
    }
    return { kind: "recordLit", fields, type: mapped, loc };
  }

  export function lowerRecordFieldCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.chainBlocked(call)) return null;
    const stored = ts.isIdentifier(access.expression)
      ? lowerer.peekLocal(access.expression)?.type ?? lowerer.globalOf(access.expression)?.type : undefined;
    const receiverType = stored?.kind === "record" ? stored : lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    if (receiverType?.kind !== "record" && receiverType?.kind !== "union") return null;
    // A union of records can share a closure-valued field. Its normal
    // property read performs the tag dispatch before arguments evaluate.
    // Class methods retain their vtable path and must not lose `this`.
    if (receiverType.kind === "union") {
      const arms = lowerer.unions.get(receiverType.unionId)?.arms;
      if (!arms?.every((arm) => arm.kind === "record")) return null;
      if (!arms.every((arm) => arm.kind === "record" &&
        lowerer.shapes.get(arm.shapeId)?.fields.some((field) =>
          field.name === access.name.text && field.type.kind === "func"))) return null;
      // The receiver, when it can be read again without effects (a binding), held before the callee's read of it:
      // the field's function may read `this`.
      const receiverValue = ts.isIdentifier(access.expression) ? tryLowerExpression(lowerer, access.expression) : null;
      const callee = lowerer.lowerUnionProperty(access);
      if (callee?.type.kind !== "func") return null;
      const held = receiverValue ? lowerer.declareHiddenLocal("%callReceiver", receiverValue.type) : null;
      const args = completeFuncValueArgs(lowerer, call, callee.type, locOf(call));
      const result: IrExpr = { kind: "callValue", callee, ...(held ? { receiver: lowerer.coerceToExpected(varRef(held.id, held.type, locOf(call)), DYN) } : {}),
        args, type: callee.type.ret, loc: locOf(call) };
      return held && receiverValue ? { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: receiverValue, loc: locOf(call) }], result, type: result.type, loc: locOf(call) } : result;
    }
    const target = lowerer.fieldTarget(access);
    const loc = locOf(call);
    // JavaScript binds `this` to the receiver of every member call, in TypeScript too: a page-backed record's method
    // is the page's own function, which needs its object, and an object literal's method reads its receiver
    // (objectLiteralReceiverMethod) whichever field it was copied into (`{ get: counter.get }`).
    const receiverLocal = target ? lowerer.declareHiddenLocal("%callReceiver", target.obj.type) : null;
    const init: IrStmt | null = target && receiverLocal
      ? { kind: "varDecl", localId: receiverLocal.id, init: target.obj, loc } : null;
    if (target && receiverLocal) target.obj = varRef(receiverLocal.id, receiverLocal.type, loc);
    let callee = target ? lowerer.fieldGetExpr(target, locOf(access), access) : null;
    if (!callee) return null;
    // A HYBRID (function-with-properties) field is callable through its
    // reserved %call slot — `colors.blue("x")` where blue also carries
    // `.bold` (the chalk shape).
    if (callee.type.kind === "record") callee = lowerer.hybridCallUnwrap(callee);
    // A field typed `(...args: unknown[]) => R` takes its arguments as untyped ones (`toAction(x).run(2, 3)`).
    const untypedRest = tsUntyped() && callee.type.kind === "func" && callee.type.rest === true && callee.type.restAbi === undefined &&
      call.arguments.length > callee.type.params.length && lowerer.dynConvertible(callee.type);
    if (untypedRest) callee = { kind: "dynFrom", value: callee, type: DYN, loc };
    // Inferred JavaScript option records can retain checked callables in
    // fields even when the checker only describes those members as any.
    if (callee.type.kind === "dyn" && (untypedRest || isJsSourceFile(call.getSourceFile()))) {
      const receiver = target && receiverLocal ? lowerer.coerceToExpected(target.obj, DYN) : undefined;
      const spread = call.arguments.some(ts.isSpreadElement) ? lowerSpreadArgsCall(lowerer, call, callee, loc) : null;
      if (spread && spread.kind !== "dynCall") lowerer.unsupported("SC1090", call, "checked record property call spread arguments");
      const result: IrExpr = spread ? (receiver ? { ...spread, receiver } : spread) : {
        kind: "dynCall", callee, ...(receiver ? { receiver } : {}), calleeName: access.getText(),
        args: dynCallArgs(lowerer, call), type: DYN, loc,
      };
      return init ? { kind: "seqExpr", stmts: [init], result, type: result.type, loc } : result;
    }
    // An optional callback field (`onWork?: (key: string) => void`, a
    // `T | undefined` or `T | null` union around one function arm): read once,
    // evaluate the arguments, then call it, or throw V8's TypeError when it
    // is absent (JS evaluates the arguments before the not-callable check).
    if (callee.type.kind === "union") {
      const unionId = callee.type.unionId;
      const arms = lowerer.unions.get(unionId)?.arms ?? [];
      const fnArms = arms.filter((arm) => arm.kind === "func");
      const fnT = fnArms[0];
      if (fnT?.kind === "func" && fnArms.length === 1 && arms.every((arm) => arm.kind === "func" || isUnitType(arm))) {
        const tag = lowerer.armTag(unionId, fnT);
        const stmts: IrStmt[] = init ? [init] : [];
        const held = lowerer.declareHiddenLocal("%optionalCallee", callee.type);
        stmts.push({ kind: "varDecl", localId: held.id, init: callee, loc });
        const heldRef = (): IrExpr => varRef(held.id, callee!.type, loc);
        const argRefs = completeFuncValueArgs(lowerer, call, fnT, loc).map((arg) => {
          const local = lowerer.declareHiddenLocal("%optionalArg", arg.type);
          stmts.push({ kind: "varDecl", localId: local.id, init: arg, loc: arg.loc });
          return varRef(local.id, arg.type, arg.loc);
        });
        stmts.push({ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: true, value: heldRef(), type: BOOL, loc },
          then: [{ kind: "exprStmt", expr: nodeThrowExpr(1, "", `${access.getText()} is not a function`, VOID, loc), loc }], else_: null, loc });
        const result: IrExpr = { kind: "callValue", callee: { kind: "unionNarrow", unionId, tag, value: heldRef(), type: fnT, loc },
          ...(target && receiverLocal ? { receiver: lowerer.coerceToExpected(target.obj, DYN) } : {}), args: argRefs, type: fnT.ret, loc };
        return { kind: "seqExpr", stmts, result, type: result.type, loc };
      }
    }
    if (callee.type.kind !== "func") lowerer.badType(access, lowerer.typeOf(access));
    const args = completeFuncValueArgs(lowerer, call, callee.type, locOf(call));
    const result: IrExpr = { kind: "callValue", callee, ...(target && receiverLocal ? { receiver: lowerer.coerceToExpected(target.obj, DYN) } : {}), args, type: callee.type.ret, loc };
    return init ? { kind: "seqExpr", stmts: [init], result, type: result.type, loc } : result;
  }

/** The function-like node behind an object-literal generic-method member:
   * the MethodDeclaration itself (`{ m<T>(x: T) {...} }`) or a generic
   * arrow/function-expression property's initializer (`{ m: <T>(x: T) =>
   * ... }`). Null when the property's declaration isn't that shape. */
  export function objLitGenericFnNodeOf(lowerer: Lowerer, propSym: ts.Symbol): { fnNode: ts.MethodDeclaration | ts.FunctionExpression | ts.ArrowFunction; literal: ts.ObjectLiteralExpression } | null {
    const decl = lowerer.checker.valueDeclarationOf(propSym);
    if (!decl) return null;
    if (ts.isMethodDeclaration(decl) && ts.isObjectLiteralExpression(decl.parent)) {
      return decl.typeParameters !== undefined && decl.body !== undefined
        ? { fnNode: decl, literal: decl.parent }
        : null;
    }
    if (ts.isPropertyAssignment(decl) && ts.isObjectLiteralExpression(decl.parent)) {
      let init: ts.Expression = decl.initializer;
      while (ts.isParenthesizedExpression(init)) init = init.expression;
      if (
        (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) &&
        init.typeParameters !== undefined && init.body !== undefined
      ) {
        return { fnNode: init, literal: decl.parent };
      }
    }
    return null;
  }

/** The interned GenericFnInfo for one object-literal generic method, with
   * the supportability fences applied ONCE per declaration: the defining
   * literal must sit at module scope (the compiled instance is a plain
   * module function — an enclosing frame would need captures), and
   * async/generator forms keep the method fences. The name is source-
   * position-derived (`%ol<start>.<name>`, qualified per file) —
   * deterministic across the discovery and emit passes. */
  export function objLitGenericFnInfoOf(lowerer: Lowerer, blame: ts.Node, name: string,
    found: { fnNode: ts.MethodDeclaration | ts.FunctionExpression | ts.ArrowFunction; literal: ts.ObjectLiteralExpression },): GenericFnInfo {
    const { fnNode, literal } = found;
    const existing = lowerer.objLitGenericFns.get(fnNode);
    if (existing) return existing;
    if (fnNode.asteriskToken) lowerer.unsupported("SC1071", blame);
    if (fnNode.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      lowerer.unsupported("SC1090", blame, "async object-literal generic methods");
    }
    // `this` is the receiver object — records don't model it (the
    // lowerObjectLiteral fence, applied at registration because
    // arrow/function-expression properties skip that walk and the compiled
    // instances are plain module functions).
    if (fnNode.body) lowerer.rejectThisInObjectMethod(fnNode.body);
    for (let n: ts.Node | undefined = literal.parent; n && !ts.isSourceFile(n); n = n.parent) {
      if (ts.isFunctionLike(n)) {
        lowerer.unsupported(
          "SC1090",
          blame,
          `object-literal generic methods declared inside functions (the compiled instantiations of '${name}' are module functions and cannot capture the enclosing frame — declare the object at module scope)`,
        );
      }
    }
    const typeParams: ts.Symbol[] = [];
    for (const tp of fnNode.typeParameters!) {
      const sym = lowerer.checker.getSymbolAtLocation(tp.name);
      if (!sym) lowerer.unsupported("SC1090", blame, "this method form");
      typeParams.push(sym);
    }
    for (const param of fnNode.parameters) {
      if (!ts.isIdentifier(param.name)) lowerer.unsupported("SC1031", param);
    }
    const info: GenericFnInfo = {
      decl: fnNode,
      baseName: name,
      qualifiedName: lowerer.qualify(fnNode.getSourceFile(), `%ol${fnNode.getStart()}.${name}`),
      typeParams,
      instances: new Map(),
      objectLiteral: true,
    };
    lowerer.objLitGenericFns.set(fnNode, info);
    return info;
  }

/** Array.prototype methods JavaScript libraries capture as values and call with `.call` (Svelte's `index_of`, `includes`):
 * pure reads of an array, the same whether they run on the compiled array or as the page's generic algorithm. */
const ALIASED_ARRAY_METHODS = new Set(["indexOf", "includes", "lastIndexOf"]);

/** `alias.call(receiver, ...args)` where `alias` is a never-reassigned binding of `Array.prototype.indexOf` (or includes,
 * lastIndexOf), in JavaScript on the browser's native dynamic model. The receiver and arguments evaluate once, in order; an
 * array receiver runs its own method (a compiled array natively, with no host call), and any other receiver keeps the
 * generic call through the page's function. Null for every other call. */
function lowerArrayPrototypeAliasCall(lowerer: Lowerer, expr: ts.CallExpression): IrExpr | null {
  if (!browserTarget() || !nativeDyn() || !isJsSourceFile(expr.getSourceFile())) return null;
  const access = expr.expression;
  if (!ts.isPropertyAccessExpression(access) || access.questionDotToken || expr.questionDotToken || access.name.text !== "call") return null;
  if (expr.arguments.length < 1 || expr.arguments.some(ts.isSpreadElement) || !ts.isIdentifier(access.expression)) return null;
  let sym = lowerer.checker.getSymbolAtLocation(access.expression);
  if (sym === undefined) return null;
  if ((sym.flags & ts.SymbolFlags.Alias) !== 0) sym = lowerer.checker.getAliasedSymbol(sym);
  const decl = lowerer.checker.valueDeclarationOf(sym);
  if (decl === undefined || !ts.isVariableDeclaration(decl) || decl.initializer === undefined || !isJsSourceFile(decl.getSourceFile())) return null;
  const init = decl.initializer;
  if (!ts.isPropertyAccessExpression(init) || init.questionDotToken || !ts.isPropertyAccessExpression(init.expression)) return null;
  const method = init.name.text;
  if (!ALIASED_ARRAY_METHODS.has(method) || lowerer.stdlibGlobalMember(init.expression, "Array") !== "prototype") return null;
  if (!bindingNeverReassigned(lowerer, sym, decl)) return null;
  const loc = locOf(expr);
  const stmts: IrStmt[] = [];
  const hold = (node: ts.Expression, name: string): IrExpr => {
    const value = lowerer.coerceToExpected(lowerer.lowerExpr(node), DYN);
    const local = lowerer.declareHiddenLocal(name, DYN);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
    return { kind: "varRef", localId: local.id, type: DYN, loc: value.loc };
  };
  const recv = hold(expr.arguments[0]!, "%arrayMethodRecv");
  const rest = expr.arguments.slice(1).map((a) => hold(a, "%arrayMethodArg"));
  const generic: IrExpr = { kind: "dynInvoke", recv: lowerer.coerceToExpected(lowerer.lowerExpr(access.expression), DYN), method: "call",
    calleeName: access.getText(), args: [recv, ...rest], type: DYN, loc };
  const own: IrExpr = { kind: "dynInvoke", recv, method, calleeName: `${access.expression.getText()}.call`, args: rest, type: DYN, loc };
  const result: IrExpr = { kind: "ternary", cond: { kind: "dynTest", test: "array", value: recv, type: BOOL, loc }, then: own, else_: generic, type: DYN, loc };
  return { kind: "seqExpr", stmts, result, type: DYN, loc };
}

/** True when nothing in `sym`'s DECLARING FILE ever writes it after the
   * initializer: assignments (plain and compound, destructuring targets
   * included), ++/--, and for-of/for-in expression targets all count.
   * Sound file-locally for module-scope bindings because ESM import
   * bindings are read-only — no other file can write one. Cached per
   * symbol (the scan walks the whole file once). */
  export function bindingNeverReassigned(lowerer: Lowerer, sym: ts.Symbol, decl: ts.Node): boolean {
    const cached = lowerer.neverReassignedCache.get(sym);
    if (cached !== undefined) return cached;
    let written = false;
    // Text pre-check keeps the file walk cheap: only same-named
    // identifiers pay a symbol resolution.
    const symText = sym.name;
    const namesSym = (e: ts.Node): boolean =>
      ts.isIdentifier(e) && e.text === symText && lowerer.resolveValueSymbol(e) === sym;
    const scanTarget = (t: ts.Expression): void => {
      let e: ts.Expression = t;
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      if (namesSym(e)) {
        written = true;
        return;
      }
      // Destructuring assignment targets: any identifier inside the LHS
      // pattern could be the binding — over-approximate by scanning.
      if (ts.isArrayLiteralExpression(e) || ts.isObjectLiteralExpression(e)) {
        const walk = (n: ts.Node): void => {
          if (namesSym(n)) written = true;
          else n.forEachChild(walk);
        };
        walk(e);
      }
    };
    const visit = (n: ts.Node): void => {
      if (written) return;
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        if (k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment) {
          scanTarget(n.left);
        }
      } else if (
        (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
      ) {
        scanTarget(n.operand as ts.Expression);
      } else if ((ts.isForOfStatement(n) || ts.isForInStatement(n)) && !ts.isVariableDeclarationList(n.initializer)) {
        scanTarget(n.initializer as ts.Expression);
      }
      n.forEachChild(visit);
    };
    decl.getSourceFile().forEachChild(visit);
    lowerer.neverReassignedCache.set(sym, !written);
    return !written;
  }

/** Strips the value-preserving wrappers off an expression: parens,
   * non-null assertions, `as`/`satisfies`/angle-bracket casts. What
   * remains is the expression that actually evaluates. */
  function stripValueWrappers(e: ts.Expression): ts.Expression {
    let v: ts.Expression = e;
    for (;;) {
      if (
        ts.isParenthesizedExpression(v) || ts.isNonNullExpression(v) ||
        ts.isAsExpression(v) || ts.isSatisfiesExpression(v) || ts.isTypeAssertion(v)
      ) {
        v = v.expression;
        continue;
      }
      return v;
    }
  }

/** The nullish unit `e` provably evaluates to: a bare null/undefined
   * literal (assertion-wrapped — `null as any`, `null!`), or a read of a
   * registered NULLISH binding (nullishGenericBindingUnitOf). Null when
   * the value could be anything else. */
  export function nullishExprUnitOf(lowerer: Lowerer, e: ts.Expression): "null" | "undefined" | null {
    const v = stripValueWrappers(e);
    if (v.kind === ts.SyntaxKind.NullKeyword) return "null";
    if (ts.isIdentifier(v)) {
      if (v.text === "undefined" && (lowerer.typeOf(v).flags & ts.TypeFlags.Undefined) !== 0) {
        return "undefined";
      }
      return nullishValueUnitOf(lowerer, lowerer.resolveValueSymbol(v));
    }
    return null;
  }

/** The nullish unit a binding provably holds FOREVER, by VALUE alone: its
   * initializer is nullish (`const i: I<A & B> = null as any`) and every
   * write in its declaring file is nullish too (`a = b` where b is
   * another nullish binding). No type condition — callers add their own
   * (nullishGenericBindingUnitOf gates the no-storage family on
   * unmappable types; the generic-method call path rescues its fence with
   * the value fact alone). Cached per symbol; the pre-seeded null entry
   * guards probe cycles (mutually-assigned bindings resolve link by link,
   * declaration order). */
  function nullishValueUnitOf(lowerer: Lowerer, sym: ts.Symbol | null): "null" | "undefined" | null {
    if (!sym) return null;
    const cached = lowerer.nullishBindings.get(sym);
    if (cached !== undefined) return cached;
    lowerer.nullishBindings.set(sym, null); // cycle guard: self-referential probes answer non-qualifying
    const decl = lowerer.checker.valueDeclarationOf(sym);
    // Statement-position declarators only: a for-loop head (`for (let x =
    // null as any; ...)`) declares a LOCAL with per-iteration semantics —
    // lowerVarDeclList's contract requires a lowered statement for it, so
    // the no-storage family never claims it.
    if (
      !decl || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name) ||
      decl.getSourceFile().isDeclarationFile || decl.initializer === undefined ||
      !ts.isVariableStatement(decl.parent?.parent)
    ) {
      return null;
    }
    const unit = nullishExprUnitOf(lowerer, decl.initializer);
    if (unit === null) return null;
    // Bindings with a CHECKED-DYNAMIC fallback (`const maybe: any =
    // undefined`, JS inference residue) keep that story: the dyn world
    // already holds null/undefined correctly and serves every read form
    // (optional chains included) — this family exists for types with NO
    // other home.
    if (dynFallbackType(lowerer, decl.name, lowerer.checker.getTypeOfSymbol(sym)) !== null) return null;
    if (!allWritesNullish(lowerer, sym, decl)) return null;
    // A use inside a class HERITAGE clause (`class X extends Mixin(...)`)
    // declines the whole family: heritage resolution is structural (the
    // mixin machinery can pin the instantiation from the ARGUMENT class
    // expression without ever reading the callee binding), so a claimed
    // nullish callee would compile a working class where Node throws
    // "Mixin is not a function" evaluating the extends expression. The
    // declaration keeps its type fence instead.
    if (usedInHeritageClause(lowerer, sym)) return null;
    lowerer.nullishBindings.set(sym, unit);
    return unit;
  }

/** True when any identifier resolving to `sym` sits inside a class
   * heritage clause anywhere in the program. */
  function usedInHeritageClause(lowerer: Lowerer, sym: ts.Symbol): boolean {
    const symText = sym.name;
    let found = false;
    const visit = (n: ts.Node): void => {
      if (found) return;
      if (
        ts.isIdentifier(n) && n.text === symText &&
        lowerer.resolveValueSymbol(n) === sym
      ) {
        for (let p: ts.Node | undefined = n.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
          if (ts.isHeritageClause(p)) {
            found = true;
            return;
          }
        }
        return;
      }
      n.forEachChild(visit);
    };
    for (const file of lowerer.program.getSourceFiles()) {
      if (found) break;
      if (file.isDeclarationFile) continue;
      file.forEachChild(visit);
    }
    return found;
  }

/** nullishValueUnitOf gated on a declared type that CANNOT hold the
   * value — the NO-STORAGE family: an unmappable type has no other story,
   * and a RECORD-mapped one (`const i: I<A & B> = null as any` — an
   * interface whose members are all generic signatures interns an empty
   * shape) has a slot null can never inhabit, so storing would throw the
   * representation error where Node stores null silently. Either way the
   * declaration emits nothing and reads know the value. Null-tolerant
   * mappings (unions with a null/undefined arm, dyn) keep their real
   * storage and every ordinary lowering. */
  export function nullishGenericBindingUnitOf(lowerer: Lowerer, sym: ts.Symbol | null): "null" | "undefined" | null {
    if (!sym) return null;
    // The VALUE probe first — it is purely syntactic, so no checker type
    // query runs for the overwhelmingly common non-nullish declarations
    // (a query can even panic upstream — the 1e999 checker bug).
    const unit = nullishValueUnitOf(lowerer, sym);
    if (unit === null) return null;
    const mapped = lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(sym));
    if (mapped !== null) {
      // Only the EMPTY interned shape qualifies among record mappings —
      // the all-generic-signature interface (`I<A & B>`) whose struct has
      // no slot at all. A record with DATA fields (`const value: { inner:
      // number | string } = null as any`) keeps its real storage and
      // every ordinary lowering: its reads flow through positions (comma
      // chains, call arguments) the no-storage read paths never claim,
      // so claiming the binding would fence working programs.
      if (mapped.kind !== "record") return null;
      const shape = lowerer.shapes.get(mapped.shapeId);
      if (!shape || shape.fields.length > 0 || shape.tuple !== undefined || shape.indexValue !== undefined) {
        return null;
      }
    }
    return unit;
  }

/** True when every write of `sym` in its declaring file is a plain `x =
   * <nullish>` assignment — the discipline that keeps a nullish binding's
   * value knowable. Compound assignments, ++/--, for-in/of cursors, and
   * destructuring targets all disqualify. */
  function allWritesNullish(lowerer: Lowerer, sym: ts.Symbol, decl: ts.Node): boolean {
    const symText = sym.name;
    const namesSym = (e: ts.Node): boolean =>
      ts.isIdentifier(e) && e.text === symText && lowerer.resolveValueSymbol(e) === sym;
    let ok = true;
    const visit = (n: ts.Node): void => {
      if (!ok) return;
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        if (k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment) {
          let lhs: ts.Expression = n.left;
          while (ts.isParenthesizedExpression(lhs)) lhs = lhs.expression;
          if (namesSym(lhs)) {
            if (k !== ts.SyntaxKind.EqualsToken || nullishExprUnitOf(lowerer, n.right) === null) ok = false;
          } else if (ts.isArrayLiteralExpression(lhs) || ts.isObjectLiteralExpression(lhs)) {
            const walk = (m: ts.Node): void => {
              if (namesSym(m)) ok = false;
              else m.forEachChild(walk);
            };
            walk(lhs);
          }
        }
      } else if (
        (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
      ) {
        let op: ts.Expression = n.operand as ts.Expression;
        while (ts.isParenthesizedExpression(op)) op = op.expression;
        if (namesSym(op)) ok = false;
      } else if ((ts.isForOfStatement(n) || ts.isForInStatement(n)) && !ts.isVariableDeclarationList(n.initializer)) {
        let t: ts.Node = n.initializer;
        while (ts.isParenthesizedExpression(t as ts.Expression)) t = (t as ts.ParenthesizedExpression).expression;
        if (namesSym(t)) ok = false;
      }
      n.forEachChild(visit);
    };
    decl.getSourceFile().forEachChild(visit);
    return ok;
  }

/** A VALUE-ONLY expression: materializing it has no observable effect
   * beyond the value itself — function/arrow literals, class-free
   * literals, nullish units. The dead-binding rule's purity test: Node
   * builds the value and drops it, so skipping the build entirely is
   * unobservable. Bare identifier reads stay OUT (a read above a `let`
   * declaration is a TDZ throw Node WOULD serve). */
  function sideEffectFreeValueExpr(lowerer: Lowerer, e: ts.Expression): boolean {
    const v = stripValueWrappers(e);
    if (ts.isArrowFunction(v) || ts.isFunctionExpression(v)) return true;
    if (ts.isLiteralExpression(v) || v.kind === ts.SyntaxKind.NullKeyword ||
        v.kind === ts.SyntaxKind.TrueKeyword || v.kind === ts.SyntaxKind.FalseKeyword) {
      return true;
    }
    if (ts.isIdentifier(v) && v.text === "undefined" && (lowerer.typeOf(v).flags & ts.TypeFlags.Undefined) !== 0) {
      return true;
    }
    return false;
  }

/** True when `sym` — a binding whose type has NO static mapping — is DEAD:
   * never read anywhere in the program, not exported through a specifier,
   * declared with no initializer or a side-effect-free one, and written
   * (if at all) only by plain assignments of side-effect-free values. Node
   * materializes those values and drops them — zero observable effect —
   * so the declaration and its writes lower to NOTHING instead of fencing
   * on a type the program never consumes (`var xs2: typeof Array;`, the
   * write-only `var f2: { <T, U>(x: T, y: U): T }`). TS program files
   * only: JS bindings keep their checked-dynamic fallbacks. Positive
   * answers register in lowerer.deadBindings (the assignment lowering skips
   * writes by the same set). */
  export function deadUnmappableBinding(lowerer: Lowerer, sym: ts.Symbol | null, decl: ts.VariableDeclaration): boolean {
    if (!sym) return false;
    if (lowerer.deadBindings.has(sym)) return true;
    if (!ts.isIdentifier(decl.name)) return false;
    // Statement-position declarators only: a for-loop head (`for (let x;
    // false;) {}`) declares a LOCAL with per-iteration semantics —
    // lowerVarDeclList's contract requires a lowered statement for it, so
    // the no-storage family never claims it (catch bindings sit outside a
    // variable statement too and stay out the same way).
    if (!ts.isVariableStatement(decl.parent?.parent)) return false;
    const sf = decl.getSourceFile();
    if (sf.isDeclarationFile || isJsSourceFile(sf)) return false;
    if (decl.initializer !== undefined && !sideEffectFreeValueExpr(lowerer, decl.initializer)) return false;
    // Exported bindings stay out: a library build's exports are consumed
    // from outside the graph, and export specifiers double as reads.
    if (ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Export) return false;
    // The type gate LAST among the cheap checks: querying the checker for
    // a type is the expensive step (and can panic upstream — the 1e999
    // bug), so only survivors of the syntactic filters pay it. Mappable
    // types keep their real storage.
    if (lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(sym)) !== null) return false;
    const symText = sym.name;
    const namesSym = (e: ts.Node): boolean =>
      ts.isIdentifier(e) && e.text === symText && lowerer.resolveValueSymbol(e) === sym;
    let dead = true;
    const visit = (n: ts.Node): void => {
      if (!dead) return;
      if (ts.isIdentifier(n) && n.text === symText) {
        // Declaration-name occurrences are not reads.
        if (n.parent !== undefined && ts.isVariableDeclaration(n.parent) && n.parent.name === n) {
          n.forEachChild(visit);
          return;
        }
        // A plain-assignment LHS is a WRITE — dead only when the RHS
        // builds no observable effect (the value is dropped with the
        // binding).
        const p = n.parent;
        if (
          p !== undefined && ts.isBinaryExpression(p) &&
          p.operatorToken.kind === ts.SyntaxKind.EqualsToken && p.left === n
        ) {
          if (!namesSym(n)) return;
          if (!sideEffectFreeValueExpr(lowerer, p.right)) dead = false;
          return;
        }
        // Import/export specifiers, and every other occurrence, count as
        // reads.
        if (namesSym(n)) dead = false;
        return;
      }
      n.forEachChild(visit);
    };
    for (const file of lowerer.program.getSourceFiles()) {
      if (!dead) break;
      if (file.isDeclarationFile) continue;
      file.forEachChild(visit);
    }
    if (dead) lowerer.deadBindings.add(sym);
    return dead;
  }

/** The generic function-like INITIALIZER behind a binding declaration —
   * `const f = <T>(x: T) => x` or `const f = function g<T>(x: T) {...}`
   * (parens stripped). Null when the declaration isn't that shape; the
   * SHAPE only — whether the binding qualifies (module scope, never
   * reassigned) is bindingGenericFnInfoOf's business. */
  export function bindingGenericFnNodeOf(decl: ts.VariableDeclaration): ts.FunctionExpression | ts.ArrowFunction | null {
    if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return null;
    // Assertion wrappers strip like parens: `const r = (<T>(x: T) => x) as
    // Mapper` evaluates the arrow — the cast only renames its type.
    const init = stripValueWrappers(decl.initializer);
    if (
      (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) &&
      init.typeParameters !== undefined && init.body !== undefined
    ) {
      return init;
    }
    return null;
  }

/** The CONTEXTUAL twin of bindingGenericFnNodeOf: `const g: Mapper = (x)
   * => x` where `type Mapper = <T>(x: T) => T` — the initializer declares
   * no type parameters of its own, but the ANNOTATION's one call signature
   * does, and the checker types the arrow's parameters by those (`x: T`).
   * Such a binding monomorphizes exactly like `const g = <T>(x: T) => x`;
   * bindingGenericFnInfoOf reads the type parameters off the annotation's
   * signature. Null when the shape doesn't match (a concrete annotation, a
   * generic arrow — the syntactic probe's case, an overloaded alias). */
  export function bindingContextualGenericFnNodeOf(lowerer: Lowerer, decl: ts.VariableDeclaration): ts.FunctionExpression | ts.ArrowFunction | null {
    if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return null;
    // The generic signature can arrive as an ANNOTATION or as a type
    // ASSERTION on the initializer (`var r = < <T>(x: T) => T >((x) => x)`
    // — the checker contextually types the operand's parameters by the
    // asserted signature exactly like an annotation would).
    const asserted =
      ts.isAsExpression(decl.initializer) || ts.isTypeAssertion(decl.initializer);
    if (decl.type === undefined && !asserted) return null;
    const init = stripValueWrappers(decl.initializer);
    if (
      !(ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ||
      init.typeParameters !== undefined || init.body === undefined
    ) {
      return null;
    }
    const sigs = lowerer.checker.getCallSignatures(lowerer.typeOf(decl.name));
    if (sigs.length !== 1 || sigs[0]!.getTypeParameters().length === 0) return null;
    return init;
  }

/** The interned GenericFnInfo for one generic arrow/function-expression
   * binding initializer, with the supportability fences applied ONCE per
   * declaration: the binding must sit at module scope (the compiled
   * instances are plain module functions — an enclosing frame would need
   * captures) and must provably HOLD the initializer once initialized — a
   * const, or a let/var nothing in its declaring file ever writes (ESM
   * import bindings are read-only, so the file scan is the whole story;
   * observing the UNINITIALIZED state needs a hoisted early call, the
   * same temporal hole const TDZ leaves — the object-literal generic-
   * method receiver stance). Successful registration enters the info
   * in genericFnsBySymbol under the binding's symbol — and under a named
   * function expression's own inner name (it binds itself inside the
   * body, the class-expression rule) — so every genericFnOf consumer
   * (calls, pinned values, instantiation expressions, namespace and CJS
   * member paths) resolves it like a top-level generic declaration. */
  export function bindingGenericFnInfoOf(lowerer: Lowerer, decl: ts.VariableDeclaration,
    fnNode: ts.FunctionExpression | ts.ArrowFunction,): GenericFnInfo {
    const existing = lowerer.bindingGenericFns.get(fnNode);
    if (existing) return existing;
    const name = (decl.name as ts.Identifier).text;
    if (fnNode.asteriskToken) lowerer.unsupported("SC1071", fnNode);
    for (let n: ts.Node | undefined = decl.parent; n !== undefined && !ts.isSourceFile(n); n = n.parent) {
      if (ts.isFunctionLike(n)) {
        lowerer.unsupported(
          "SC1090",
          fnNode,
          `generic arrow/function-expression bindings declared inside functions (the compiled instantiations of '${name}' are module functions and cannot capture the enclosing frame — declare the binding at module scope)`,
        );
      }
    }
    const sym = lowerer.checker.getSymbolAtLocation(decl.name);
    if (!sym) lowerer.unsupported("SC1090", decl.name, "this binding form");
    const isConst = (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) !== 0;
    // Merged `var` redeclarations (`var f = <T>...; var f = ...`) are one
    // symbol with several initializers — writes the assignment scan never
    // sees; they fence exactly like a reassignment.
    const redeclared = lowerer.checker
      .declarationsOf(sym)
      .some((d) => d !== decl && ts.isVariableDeclaration(d) && d.initializer !== undefined);
    if (!isConst && (redeclared || !bindingNeverReassigned(lowerer, sym, decl))) {
      lowerer.unsupported(
        "SC1090",
        decl.name,
        `generic function values in reassigned bindings (calls of '${name}' resolve statically against this initializer, so the binding must provably hold it — a const, or a let/var nothing in its declaring file writes)`,
      );
    }
    const typeParams: ts.Symbol[] = [];
    if (fnNode.typeParameters !== undefined) {
      for (const tp of fnNode.typeParameters) {
        const tpSym = lowerer.checker.getSymbolAtLocation(tp.name);
        if (!tpSym) lowerer.unsupported("SC1090", fnNode, "this function form");
        typeParams.push(tpSym);
      }
    } else {
      // The CONTEXTUAL shape (bindingContextualGenericFnNodeOf): the type
      // parameters live on the annotation's one call signature, and the
      // checker types the initializer's parameters by them — the same
      // symbols the instance bodies resolve through.
      const sigs = lowerer.checker.getCallSignatures(lowerer.typeOf(decl.name));
      const tps = sigs.length === 1 ? sigs[0]!.getTypeParameters() : [];
      if (tps.length === 0) lowerer.unsupported("SC1090", fnNode, "this function form");
      for (const tp of tps) {
        const tpSym: ts.Symbol | undefined = tp.getSymbol();
        if (!tpSym) lowerer.unsupported("SC1090", fnNode, "this function form");
        typeParams.push(tpSym);
      }
    }
    // Only NAME syntax is checkable here; optional/default/rest shapes are
    // computed per instantiation from the resolved signature — exactly
    // collectGenericSignature's rule, binding patterns included.
    for (const param of fnNode.parameters) {
      if (!ts.isIdentifier(param.name) && !ts.isObjectBindingPattern(param.name) && !ts.isArrayBindingPattern(param.name)) {
        lowerer.unsupported("SC1031", param);
      }
    }
    const stmt = decl.parent?.parent; // declarator → list → statement (nsPathPrefix wants the statement)
    const info: GenericFnInfo = {
      decl: fnNode,
      baseName: name,
      qualifiedName: lowerer.qualify(decl.getSourceFile(), nsPathPrefix(stmt ?? decl, decl) + name),
      typeParams,
      instances: new Map(),
    };
    lowerer.bindingGenericFns.set(fnNode, info);
    lowerer.genericFnsBySymbol.set(sym, info);
    if (ts.isFunctionExpression(fnNode) && fnNode.name !== undefined) {
      const inner = lowerer.checker.getSymbolAtLocation(fnNode.name);
      if (inner) lowerer.genericFnsBySymbol.set(inner, info);
    }
    return info;
  }

/** `const h = id` — a binding ALIASING a generic function (a top-level
   * declaration, a registered generic binding, or another alias — resolved
   * left to right in declaration order). The alias registers the SAME info
   * under its own symbol, so calls (`h(3)`) and pinned values (`take(h)`)
   * resolve exactly like the target's own name, and the binding itself has
   * no runtime value (a generic function value cannot materialize). Claims
   * only bindings whose OWN type still keeps type parameters — a
   * concrete-annotated alias (`const h: (x: number) => number = id`) is a
   * pinned VALUE, the existing lowerGenericFnValue story. Null when the
   * shape doesn't match or the target isn't a registered generic; fences
   * (reassignment, var redeclaration) report by name inside. */
  export function bindingGenericFnAliasInfoOf(lowerer: Lowerer, decl: ts.VariableDeclaration): GenericFnInfo | null {
    if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return null;
    let init: ts.Expression = decl.initializer;
    while (ts.isParenthesizedExpression(init)) init = init.expression;
    if (!ts.isIdentifier(init)) return null;
    const target = genericFnOf(lowerer, init);
    if (!target) return null;
    // A concrete annotation pins one signature — that value story
    // (lowerGenericFnValue at the reference) stays untouched.
    const ownSigs = lowerer.checker.getCallSignatures(lowerer.typeOf(decl.name));
    if (ownSigs.length === 0 || !ownSigs.every((s) => s.getTypeParameters().length > 0)) return null;
    const sym = lowerer.checker.getSymbolAtLocation(decl.name);
    if (!sym) return null;
    const existing = lowerer.genericFnsBySymbol.get(sym);
    if (existing) return existing;
    const name = decl.name.text;
    const isConst = (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) !== 0;
    // The same holds-it-forever discipline as generic arrow bindings:
    // calls through the alias resolve statically against the target, so
    // nothing may ever rebind it (merged `var` redeclarations included).
    const redeclared = lowerer.checker
      .declarationsOf(sym)
      .some((d) => d !== decl && ts.isVariableDeclaration(d) && d.initializer !== undefined);
    if (!isConst && (redeclared || !bindingNeverReassigned(lowerer, sym, decl))) {
      lowerer.unsupported(
        "SC1090",
        decl.name,
        `generic function values in reassigned bindings (calls of '${name}' resolve statically against this initializer, so the binding must provably hold it — a const, or a let/var nothing in its declaring file writes)`,
      );
    }
    lowerer.genericFnsBySymbol.set(sym, target);
    return target;
  }

/** Static resolution stands in for the receiver's runtime value, so an
   * object-literal generic-method receiver must provably HOLD the defining
   * literal: a direct read of a binding whose initializer IS that literal
   * and that nothing ever reassigns — a const, or a let with no write in
   * its declaring file (ESM import bindings are read-only, so the file
   * scan is the whole story). The read is pure — call and value sites skip
   * evaluating it entirely. A reassignable binding could hold a
   * structurally identical literal with a DIFFERENT body, which static
   * resolution would silently miss. */
  export function requireObjLitGenericReceiver(lowerer: Lowerer, blame: ts.Node, recvExpr: ts.Expression,
    literal: ts.ObjectLiteralExpression, name: string,): void {
    let recv: ts.Expression = recvExpr;
    while (ts.isParenthesizedExpression(recv)) recv = recv.expression;
    const fenceReceiver: () => never = () =>
      lowerer.unsupported(
        "SC1090",
        blame,
        `reaching the object-literal generic method '${name}' through this receiver (resolution is static, so the receiver must be a never-reassigned binding initialized with the defining literal)`,
      );
    if (!ts.isIdentifier(recv)) fenceReceiver();
    const recvSym = lowerer.resolveValueSymbol(recv);
    const recvDecl = recvSym ? lowerer.checker.valueDeclarationOf(recvSym) : undefined;
    if (
      !recvDecl || !ts.isVariableDeclaration(recvDecl) ||
      !ts.isVariableDeclarationList(recvDecl.parent) ||
      recvDecl.initializer === undefined
    ) {
      fenceReceiver();
    }
    if (
      (recvDecl.parent.flags & ts.NodeFlags.Const) === 0 &&
      !bindingNeverReassigned(lowerer, recvSym!, recvDecl)
    ) {
      fenceReceiver();
    }
    let init: ts.Expression = recvDecl.initializer;
    while (ts.isParenthesizedExpression(init)) init = init.expression;
    if (init !== literal) fenceReceiver();
  }

/** `o.m(args)` where `m` is an object-literal GENERIC method (own type
   * parameters — the member is excluded from the record shape, see
   * isGenericCallableMemberType): monomorphized per call site against the
   * DEFINING literal's declaration, exactly like top-level generic
   * functions. Resolution is static, so the receiver must provably BE the
   * defining literal: a const binding whose initializer is that literal,
   * read directly. The receiver read is pure and the compiled instance is
   * a plain module function (no `this`, fenced), so the call lowers to a
   * direct `call` of the instance with the receiver unevaluated. Claims
   * every call whose member is generic-callable — lowering it or fencing
   * with a named message. */
  /** The URL factories use the constructor's conversion order and parser.
   * URL.revokeObjectURL() with NO argument: Node's ERR_MISSING_ARGS
   * throws before the registry lookup, so the zero-argument contract is
   * exact without any blob machinery. The one-argument form (Node's
   * silent no-op for unregistered ids) and createObjectURL keep their
   * fences — a compiled program has no blob registry to consult. */
  function lowerUrlStaticCall(lowerer: Lowerer, call: ts.CallExpression, callee: ts.Expression): IrExpr | null {
    if (!ts.isPropertyAccessExpression(callee) || callee.questionDotToken !== undefined) return null;
    if (!ts.isIdentifier(callee.expression)) return null;
    const sym = lowerer.resolveValueSymbol(callee.expression);
    if (!sym || !lowerer.isStdlibSymbol(sym) || sym.name !== "URL") return null;
    if (callee.name.text === "canParse" || callee.name.text === "parse") {
      return lowerUrlFactory(lowerer, call, callee.name.text);
    }
    if (callee.name.text !== "revokeObjectURL" || call.arguments.length !== 0) return null;
    return nodeThrowExpr(1, "ERR_MISSING_ARGS", 'The "url" argument must be specified', VOID, locOf(call));
  }

  const SP_BRAND_METHODS = new Set([
    "append", "delete", "get", "getAll", "has", "set", "sort",
    "forEach", "keys", "values", "entries", "toString",
  ]);

  function arrowSignatureOf(lowerer: Lowerer, node: ts.Expression): ts.Signature | null {
    const signatures = lowerer.checker.getCallSignatures(lowerer.typeOf(node));
    if (signatures.length !== 1) return null;
    const declaration = lowerer.checker.signatureDeclaration(signatures[0]!);
    return declaration !== undefined && ts.isArrowFunction(declaration) ? signatures[0]! : null;
  }

  /** An inline arrow has lexical `this` and no observable own properties
   * before binding. With no preset arguments, a fresh forwarding closure
   * preserves its completed ABI, defaults and captured environment. Keep
   * other receivers and rest/preset-argument forms on the named fence. */
  function lowerInlineArrowBind(
    lowerer: Lowerer,
    call: ts.CallExpression,
    access: ts.PropertyAccessExpression,
  ): IrExpr | null {
    if (access.name.text !== "bind" || call.arguments.length > 1 || call.arguments.some(ts.isSpreadElement)) return null;
    let arrow = access.expression;
    while (ts.isParenthesizedExpression(arrow)) arrow = arrow.expression;
    if (!ts.isArrowFunction(arrow)) return null;
    const callee = lowerer.lowerExpr(access.expression);
    if (callee.type.kind !== "func" || callee.type.rest ||
        !canBoxFuncIntoDyn(callee.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) return null;
    const type = callee.type;
    const loc = locOf(call);
    const firstDefault = arrow.parameters.findIndex((p) => p.initializer !== undefined);
    const length = firstDefault < 0 ? arrow.parameters.length : firstDefault;
    const key = `arrow.bind:${typeKey(type)}:${length}`;
    const existing = lowerer.arrHofHelpers.get(key);
    const name = existing ?? keyedHelperName(lowerer, "%arrow.bind", key);
    if (!existing) {
      lowerer.arrHofHelpers.set(key, name);
      lowerer.freshClosureAdapters.add(name);
      const impl = `${name}.impl`;
      const captured: IrLocal = { id: "f.0", name: "f", type, mutable: false, boxed: true };
      const params: IrParam[] = type.params.map((type, i) => ({ localId: `p.${i}`, name: `p${i}`, type }));
      const invoked: IrExpr = {
        kind: "callValue",
        callee: { kind: "varRef", localId: captured.id, type, loc },
        args: params.map((p) => ({ kind: "varRef", localId: p.localId, type: p.type, loc })),
        type: type.ret,
        loc,
      };
      lowerer.liftedFns.push({
        name: impl,
        params,
        returnType: type.ret,
        captures: [{ localId: captured.id, name: captured.name, type }],
        locals: [captured, ...params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false }))],
        body: [type.ret.kind === "void" ? { kind: "exprStmt", expr: invoked, loc } : { kind: "return", value: invoked, loc }],
        loc,
      });
      const bound: IrExpr = { kind: "varRef", localId: "bound.0", type, loc };
      const str = (value: string): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
      const descriptor = (value: IrExpr): IrExpr => ({
        kind: "dynObjLit", fields: [{ key: str("value"), value: { kind: "dynFrom", value, type: DYN, loc } }], type: DYN, loc,
      });
      lowerer.liftedFns.push({
        name,
        params: [{ localId: captured.id, name: captured.name, type }],
        returnType: type,
        locals: [captured, { id: "bound.0", name: "bound", type, mutable: false }],
        body: [
          { kind: "varDecl", localId: "bound.0", init: { kind: "closure", fnName: impl, captures: [captured.id], type, loc }, loc },
          // Store metadata on the closure so aliases and repeated dyn boxes
          // observe the bound name and source arity, including defaults.
          { kind: "exprStmt", expr: {
            kind: "libCall", fn: "dyn.defineProps", args: [
              { kind: "dynFrom", value: bound, type: DYN, loc },
              { kind: "dynObjLit", fields: [
                { key: str("name"), value: descriptor(str("bound ")) },
                { key: str("length"), value: descriptor({ kind: "numLit", value: length, type: F64, loc }) },
              ], type: DYN, loc },
            ], type: DYN, loc,
          }, loc },
          { kind: "return", value: bound, loc },
        ],
        loc,
      });
    }
    const saved = lowerer.declareHiddenLocal("%bindFn", type);
    const stmts: IrStmt[] = [{ kind: "varDecl", localId: saved.id, init: callee, loc }];
    // The receiver is ignored by the arrow, but its effects and throws
    // happen after creating the arrow and before returning the bound value.
    if (call.arguments[0]) stmts.push(lowerer.lowerExprStatement(call.arguments[0]));
    const result: IrExpr = { kind: "call", callee: name, args: [{ kind: "varRef", localId: saved.id, type, loc }], type, loc };
    return { kind: "seqExpr", stmts, result, type, loc };
  }

  /** `arrow.apply(thisArg, dynArgs)` for a fixed-arity compiled arrow. Arrows
   * ignore `thisArg` and surplus arguments by language definition; declared
   * parameters validate from the dynamic array in order. */
  function lowerArrowFunctionApply(
    lowerer: Lowerer,
    call: ts.CallExpression,
    access: ts.PropertyAccessExpression,
  ): IrExpr | null {
    if (
      access.name.text !== "apply" ||
      call.arguments.length !== 2 ||
      call.arguments.some(ts.isSpreadElement) ||
      arrowSignatureOf(lowerer, access.expression) === null
    ) {
      return null;
    }
    const callee = lowerer.lowerExpr(access.expression);
    if (callee.type.kind !== "func" || callee.type.rest === true) return null;
    if (!callee.type.params.every((param) =>
      canDynCheckTo(param, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))) {
      return null;
    }
    const argsList = lowerer.lowerExpr(call.arguments[1]!);
    if (argsList.type.kind !== "dyn") return null;
    const loc = locOf(call);
    const savedCallee = lowerer.declareHiddenLocal("%applyFn", callee.type);
    const savedArgs = lowerer.declareHiddenLocal("%applyArgs", DYN);
    const stmts: IrStmt[] = [
      { kind: "varDecl", localId: savedCallee.id, init: callee, loc },
      { kind: "exprStmt", expr: lowerer.lowerExpr(call.arguments[0]!), loc },
      { kind: "varDecl", localId: savedArgs.id, init: argsList, loc },
    ];
    const args = callee.type.params.map((param, index): IrExpr => {
      const read: IrExpr = {
        kind: "dynKeyGet",
        key: { kind: "strLit", value: String(index), type: STRING, loc },
        value: { kind: "varRef", localId: savedArgs.id, type: DYN, loc },
        type: DYN,
        loc,
      };
      return lowerer.coerceInto(call.arguments[1]!, read, param);
    });
    const invoked: IrExpr = {
      kind: "callValue",
      callee: { kind: "varRef", localId: savedCallee.id, type: callee.type, loc },
      args,
      type: callee.type.ret,
      loc,
    };
    let result: IrExpr;
    if (invoked.type.kind === "void") {
      stmts.push({ kind: "exprStmt", expr: invoked, loc });
      result = dynUndefinedExpr(loc);
    } else {
      result = lowerer.coerceInto(call, invoked, DYN);
      if (result.type.kind !== "dyn") return null;
    }
    return { kind: "seqExpr", stmts, result, type: DYN, loc };
  }

  /** Whether a member receiver is read off a value the page holds: some step of its spine (`handlers` in
   * `handlers.current`) maps to a page value. */
  function pageHeldReceiver(lowerer: Lowerer, e: ts.Expression): boolean {
    for (;;) {
      if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) { e = e.expression; continue; }
      if (!ts.isPropertyAccessExpression(e) && !ts.isElementAccessExpression(e)) return false;
      e = e.expression;
      if (lowerer.mapTypeOf(lowerer.typeOf(e))?.kind === "jsval") return true;
    }
  }

  function lowerObjLitGenericMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.chainBlocked(access, call)) return null;
    const name = access.name.text;
    // URLSearchParams method values through Function.prototype.call/apply
    // with a receiver that is provably NOT a URLSearchParams (the suite's
    // `params.append.call(undefined)` probes): the WHATWG brand check
    // throws ERR_INVALID_THIS before any argument conversion — the whole
    // call IS that throw. A receiver that IS searchParams-typed, or one
    // whose runtime kind is unknowable (dyn/'any'), keeps the fence.
    if (
      (name === "call" || name === "apply") &&
      ts.isPropertyAccessExpression(access.expression) &&
      lowerer.mapTypeOf(lowerer.typeOf(access.expression.expression))?.kind === "searchParams" &&
      SP_BRAND_METHODS.has(access.expression.name.text) &&
      lowerer.isStdlibMember(access.expression)
    ) {
      const thisArg = call.arguments[0];
      const thisT = thisArg ? lowerer.mapTypeOf(lowerer.typeOf(thisArg)) : { kind: "undefinedT" as const };
      const provablyNot =
        thisT !== null &&
        thisT.kind !== "searchParams" &&
        thisT.kind !== "dyn" &&
        thisT.kind !== "jsval" &&
        (!thisArg || ts.isIdentifier(thisArg) || ts.isLiteralExpression(thisArg) ||
          thisArg.kind === ts.SyntaxKind.NullKeyword ||
          isUnitType(thisT));
      if (provablyNot) {
        return nodeThrowExpr(
          1,
          "ERR_INVALID_THIS",
          'Value of "this" must be of type URLSearchParams',
          lowerer.mapTypeOf(lowerer.typeOf(call)) ?? VOID,
          locOf(call),
        );
      }
    }
    const recvT = lowerer.typeOf(access.expression);
    const propSym = lowerer.checker.getPropertyOfType(recvT, name);
    if (!propSym) return null;
    const propertyDecl = lowerer.checker.valueDeclarationOf(propSym);
    // Web host: a receiver the page holds (`handlers.current.onDrag()`, the literal stored in a ref React made, React
    // being page JavaScript) is the page's object, whatever literal the checker saw stored there: the call is the
    // page's own member call, below.
    if (browserTarget() && nativeDyn() && isJsSourceFile(call.getSourceFile()) && pageHeldReceiver(lowerer, access.expression)) return null;
    if (propertyDecl && ts.isShorthandPropertyAssignment(propertyDecl) && ts.isIdentifier(propertyDecl.name) && ts.isObjectLiteralExpression(propertyDecl.parent)) {
      requireObjLitGenericReceiver(lowerer, call, access.expression, propertyDecl.parent, name);
      const targetSymbol = lowerer.checker.getShorthandAssignmentValueSymbol(propertyDecl);
      const target = targetSymbol ? lowerer.genericFnsBySymbol.get((targetSymbol.flags & ts.SymbolFlags.Alias ? lowerer.checker.getAliasedSymbol(targetSymbol) : targetSymbol)) : undefined;
      if (target) return lowerer.lowerGenericCall(call, target);
    }
    if (!isGenericCallableMemberType(lowerer.checker.getTypeOfSymbol(propSym), lowerer.checker)) return null;
    // CLASS members belong to the class path (lowerClassGenericMethodCall
    // claimed compilable ones; a class that failed collection keeps its
    // own diagnostics and the generic method-call fence downstream).
    if (
      lowerer.checker.declarationsOf(propSym).some(
        (d) => d.parent !== undefined && (ts.isClassDeclaration(d.parent) || ts.isClassExpression(d.parent)),
      )
    ) {
      return null;
    }
    // An INTERFACE-typed receiver over a class instance (`const r: Repo =
    // new MemRepo(); r.get(...)` — the declaration is signature-only, but
    // the receiver's exact class is statically proven and the binding
    // kept the class representation, genericIfaceBindingKeepsClass): the
    // call is a class generic-method call on that exact class. The
    // receiver must LOWER as the class — a record-held value (a `let`, a
    // produced value, a parameter) has already dropped it, and keeps the
    // named fence below.
    {
      const exact = exactInstanceClassOf(lowerer, access.expression);
      const gfound = exact ? findGenericMethodOn(lowerer, exact, name) : null;
      if (gfound && ts.isIdentifier(access.expression)) {
        const recv = lowerer.lowerExpr(access.expression); // identifier reads are pure — no double evaluation
        if (recv.type.kind === "object") {
          return lowerClassGenericMethodCall(lowerer, call, access, exact!, gfound, recv);
        }
      }
    }
    const found = objLitGenericFnNodeOf(lowerer, propSym);
    if (!found) {
      const arrowBind = lowerInlineArrowBind(lowerer, call, access);
      if (arrowBind !== null) return arrowBind;
      const arrowApply = lowerArrowFunctionApply(lowerer, call, access);
      if (arrowApply !== null) return arrowApply;
      // Convertible native callables use the checked invocation boundary
      // for Function.prototype methods, including their call-time receiver.
      if (
        (name === "apply" || name === "call" || name === "bind") &&
        lowerer.checker.getCallSignatures(recvT).length > 0
      ) {
        const value = tryLowerExpression(lowerer, access.expression);
        if (value?.type.kind === "func" && lowerer.dynConvertible(value.type) && !call.arguments.some(ts.isSpreadElement)) {
          const loc = locOf(call);
          return {
            kind: "dynInvoke", recv: { kind: "dynFrom", value, type: DYN, loc }, method: name,
            calleeName: access.getText(), args: dynCallArgs(lowerer, call), type: DYN, loc,
          };
        }
        // Browser JavaScript: a member of a page-identity global with no
        // static lowering as a value (`Object.hasOwnProperty.call(o, k)`,
        // `Function.toString.call(C)`, immer's isPlainObject) is the page's
        // own member; call/apply/bind it as the page function it is.
        if (ts.isPropertyAccessExpression(access.expression) && !call.arguments.some(ts.isSpreadElement)) {
          const owner = access.expression.expression, loc = locOf(call);
          const page = pageIdentityGlobal(lowerer, owner, stdlibGlobalNameOf(lowerer, owner), locOf(owner));
          if (page) {
            const member: IrExpr = { kind: "dynKeyGet", value: lowerer.coerceToExpected(page, DYN),
              key: { kind: "strLit", value: access.expression.name.text, type: STRING, loc: locOf(access.expression.name) }, type: DYN, loc: locOf(access.expression) };
            return { kind: "dynInvoke", recv: member, method: name, calleeName: access.getText(),
              args: dynCallArgs(lowerer, call), type: DYN, loc };
          }
        }
        lowerer.unsupported(
          "SC1090",
          call,
          `Function.prototype.${name} on a function whose signature cannot cross the checked-value boundary (call '${access.expression.getText()}(...)' directly)`,
        );
      }
      // STANDARD-LIBRARY generic members (Promise.then, Object.
      // defineProperty, Array-augmentation methods) are the lib fence's
      // story (SC2020, naming the member) — decline so the stdlib
      // chokepoint downstream reports, instead of an interface-dispatch
      // recitation about a receiver no user constructed.
      if (lowerer.isStdlibMember(access)) return null;
      // Interface-declared generic methods dispatch statically, so the
      // receiver's runtime class must be provable — name that discipline
      // instead of the object-literal wording when the method lives on an
      // interface.
      const onInterface = lowerer.checker
        .declarationsOf(propSym)
        .some((d) => d.parent !== undefined && ts.isInterfaceDeclaration(d.parent));
      if (onInterface) {
        lowerer.unsupported(
          "SC1090",
          call,
          `calls of the generic method '${name}' through this receiver (the interface declaration is signature-only and generic methods dispatch statically, so the receiver's runtime class must be provable — bind the receiver to a const initialized with its 'new' expression, e.g. 'const r: ${lowerer.checker.typeToString(recvT)} = new C(...)')`,
        );
      }
      lowerer.unsupported(
        "SC1090",
        call,
        `calls of the generic method '${name}' with no defining object literal (the declaration is signature-only — only methods declared with a body in an object literal monomorphize)`,
      );
    }
    requireObjLitGenericReceiver(lowerer, call, access.expression, found.literal, name);
    const info = objLitGenericFnInfoOf(lowerer, call, name, found);
    const instance = genericCallInstance(lowerer, call, info);
    const loc = locOf(call);
    const args = lowerer.completeArgs(call.arguments, instance.params, loc, call);
    return genericCallResult(lowerer, call, { kind: "call", callee: instance.name, args, type: instance.returnType, loc });
  }

/** `obj.method(args)` — whole-program devirtualization decides the form:
   * a method some strict subclass of the receiver's STATIC class overrides
   * must dispatch on the dynamic class (`virtualCall`, through the vtable);
   * everything else — standalone classes, non-overridden methods, leaf
   * receivers — stays a direct `call` of the nearest declaration, exactly
   * as before inheritance existed. */
  export function lowerObjectMethodCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (lowerer.chainBlocked(access, call)) return null;
    let mappedReceiver = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    // `a?.m()`: the chain has already tested the receiver, so the call dispatches over what it can be past the test (an
    // interface whose classes and literals make a union keeps the undefined arm in its checker type here).
    if (access.questionDotToken && mappedReceiver?.kind === "union" &&
        lowerer.unions.get(mappedReceiver.unionId)?.arms.some(isUnitType)) {
      const present = lowerer.mapTypeOf(lowerer.checker.getNonNullableType(lowerer.typeOf(access.expression)));
      if (present) mappedReceiver = present;
    }
    // A specialized JS parameter can expose a native field whose checker
    // type still belongs to the unspecialized body (plane.normal.dot()).
    // Use the lowered receiver's representation and retain its evaluation.
    const probe = mappedReceiver?.kind !== "object" && (lowerer.implicitParamTypes !== null || ts.isNewExpression(access.expression) ||
      isJsSourceFile(call.getSourceFile()))
      ? ts.isNewExpression(access.expression) ? lowerer.lowerExpr(access.expression) : tryLowerExpression(lowerer, access.expression)
      : null;
    const specializedReceiver = probe?.type.kind === "object" || probe?.type.kind === "union" &&
      lowerer.unions.get(probe.type.unionId)?.arms.some((arm) => arm.kind === "object") ? probe : null;
    if (specializedReceiver) mappedReceiver = specializedReceiver.type;
    if (mappedReceiver?.kind === "union") {
      const dispatched =
        lowerUnionObjectMethodCall(lowerer, call, access, mappedReceiver) ??
        lowerUnionObjectDynFieldCall(lowerer, call, access, mappedReceiver);
      if (dispatched) return dispatched;
      const arms = lowerer.unions.get(mappedReceiver.unionId)?.arms;
      if (isJsSourceFile(call.getSourceFile()) && arms?.every((arm) => arm.kind === "object" &&
          !lowerer.classes.get(arm.className)?.def.runtime) && lowerer.dynConvertible(mappedReceiver)) {
        return lowerDynReceiverMethodCall(lowerer, call, access);
      }
    }
    const receiverIr = mappedReceiver?.kind === "object"
      ? mappedReceiver
      : mappedReceiver?.kind === "union"
        ? (() => {
            const arms = lowerer.unions.get(mappedReceiver.unionId)?.arms ?? [];
            const objects = arms.filter((arm): boolean => arm.kind === "object");
            const object = objects[0];
            return objects.length === 1 && object?.kind === "object" && arms.every((arm) => arm.kind === "object" || isUnitType(arm))
              ? object
              : null;
          })()
        : null;
    if (receiverIr === null) return null;
    const lowerReceiver = (): IrExpr => {
      const receiver = specializedReceiver ?? lowerer.lowerExpr(access.expression);
      const optional = lowerer.runtimeOptionalPropertyReceiver(
        access.expression,
        receiver,
        receiverIr,
        access.name.text,
      );
      if (optional !== null) return optional;
      if (receiver.type.kind === "union") {
        const helper = lowerer.narrowedArmHelper(receiver.type.unionId, receiverIr, locOf(access.expression));
        if (helper !== null) return { kind: "call", callee: helper, args: [receiver], type: receiverIr, loc: locOf(access.expression) };
      }
      return receiver.type.kind === "dyn" || receiver.type.kind === "jsval" && lowerer.neverRunClassFiles.size > 0 ? lowerer.coerceInto(access.expression, receiver, receiverIr) : receiver;
    };
    // A class reached only through an interface it implements may not be
    // collected yet: collect it now and read it back.
    let info = lowerer.classes.get(receiverIr.className);
    if (!info) {
      lowerer.flushDeferredClass(receiverIr.className);
      info = lowerer.classes.get(receiverIr.className);
    }
    const found = info ? lowerer.findMethodOn(info, access.name.text) : null;
    // The stream surface: API-named calls on stream-rooted receivers
    // lower through the stream spoke (checked before the emitter surface
    // — the two member sets are disjoint, but streams root at the emitter
    // so both guards would pass an emitter-named call).
    if (info && !found && STREAM_API_MEMBERS.has(access.name.text) && streamSidesOf(lowerer, info) !== null) {
      const stream = lowerStreamMethodCall(lowerer, call, access, info);
      if (stream) return stream;
    }
    // The EventEmitter surface: API-named calls on emitter-rooted
    // receivers lower through the emitter spoke (subclass members with
    // these names are fenced at collection, so `found` never shadows).
    if (info && !found && EMITTER_API_MEMBERS.has(access.name.text) && emitterRooted(lowerer, info)) {
      return lowerEmitterMethodCall(lowerer, call, access, info);
    }
    // GENERIC methods (own type parameters) never enter the methods table:
    // they monomorphize per call site and dispatch statically
    // (lowerClassGenericMethodCall has the exactness rules).
    if (info && !found) {
      const gfound = findGenericMethodOn(lowerer, info, access.name.text);
      if (gfound) return lowerClassGenericMethodCall(lowerer, call, access, info, gfound, lowerReceiver());
    }
    // A FUNC-, nullable-FUNC-, or DYN-typed FIELD in call position:
    // `this.cb()` — the ctor-assigned callback field (countdown.js's
    // shape). The call is an ordinary call through the field's VALUE —
    // read and, when necessary, check-narrow the callable arm, then
    // callValue; checked-dynamic fields use the dynCall boundary. Every
    // other field type falls through to the fences.
    if (info && !found) {
      const fieldType = info.fields.get(access.name.text);
      const callableType = fieldType?.kind === "func"
        ? fieldType
        : fieldType?.kind === "union"
          ? (() => {
              const arms = lowerer.unions.get(fieldType.unionId)?.arms ?? [];
              const funcs = arms.filter((arm): boolean => arm.kind === "func");
              const func = funcs[0];
              return funcs.length === 1 && func?.kind === "func" && arms.every((arm) => arm.kind === "func" || isUnitType(arm))
                ? func
                : null;
            })()
          : null;
      if (fieldType && (callableType !== null || fieldType.kind === "dyn")) {
        const target = lowerer.fieldTarget(access);
        if (!target) return null;
        const loc = locOf(call);
        const receiverLocal = lowerer.declareHiddenLocal("%callReceiver", target.obj.type);
        const init: IrStmt = { kind: "varDecl", localId: receiverLocal.id, init: target.obj, loc };
        target.obj = { kind: "varRef", localId: receiverLocal.id, type: receiverLocal.type, loc };
        const receiver = lowerer.coerceToExpected(target.obj, DYN);
        const finish = (result: IrExpr): IrExpr => ({ kind: "seqExpr", stmts: [init], result, type: result.type, loc });
        let callee = target ? lowerer.fieldGetExpr(target, locOf(access), access) : null;
        if (callee?.type.kind === "union" && callableType !== null) {
          // Calling a cleared callback field throws Node's call TypeError.
          const inPlace = checkedArmExtraction(lowerer, callee, lowerer.armTag(callee.type.unionId, callableType), callableType, () => `${access.getText()} is not a function`);
          const helper = inPlace ? null : lowerer.narrowedArmHelper(callee.type.unionId, callableType, locOf(access));
          if (inPlace) callee = inPlace;
          else if (helper !== null) {
            callee = { kind: "call", callee: helper, args: [callee], type: callableType, loc: locOf(access) };
          }
        }
        if (callee?.type.kind === "func") {
          if ((callee.type.rest === true && callee.type.restAbi === undefined || call.arguments.length > callee.type.params.length) &&
              isJsSourceFile(call.getSourceFile()) && lowerer.dynConvertible(callee.type)) {
            const boxed: IrExpr = { kind: "dynFrom", value: callee, type: DYN, loc };
            const spread = lowerSpreadArgsCall(lowerer, call, boxed, loc);
            if (spread?.kind === "dynCall") return finish({ ...spread, receiver });
            const args = dynCallArgs(lowerer, call);
            return finish({ kind: "dynCall", callee: boxed, receiver, calleeName: access.getText(), args, type: DYN, loc });
          }
          const args = completeFuncValueArgs(lowerer, call, callee.type, locOf(call));
          return finish({ kind: "callValue", callee, receiver, args, type: callee.type.ret, loc });
        }
        if (callee?.type.kind === "dyn") {
          if (call.arguments.some((a) => ts.isSpreadElement(a))) {
            lowerer.unsupported("SC1090", call, "spread arguments in calls through 'unknown' values");
          }
          const args = dynCallArgs(lowerer, call);
          return finish({ kind: "dynCall", callee, receiver, calleeName: access.getText(), args, type: DYN, loc });
        }
      }
      if (!fieldType && isJsSourceFile(call.getSourceFile()) && !info.def.runtime && !info.builtinError && !info.builtinEmitter && !info.builtinStream) {
        const loc = locOf(call);
        const value = lowerReceiver();
        const local = lowerer.declareHiddenLocal("%callReceiver", value.type);
        const reference: IrExpr = { kind: "varRef", localId: local.id, type: value.type, loc };
        const receiver = lowerer.coerceToExpected(reference, DYN);
        const callee: IrExpr = { kind: "dynKeyGet", value: receiver,
          key: { kind: "strLit", value: access.name.text, type: STRING, loc }, type: DYN, loc };
        const spread = call.arguments.some(ts.isSpreadElement) ? lowerSpreadArgsCall(lowerer, call, callee, loc) : null;
        if (spread && spread.kind !== "dynCall") lowerer.unsupported("SC1090", call, "native property call spread arguments");
        const result: IrExpr = spread !== null ? { ...spread, receiver } : { kind: "dynCall", callee, receiver,
          calleeName: access.getText(), args: dynCallArgs(lowerer, call), type: DYN, loc };
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: value, loc }], result, type: DYN, loc };
      }
      return null;
    }
    if (!info || !found) return null;
    const method = access.name.text;
    if (isClassCallback(lowerer, info, method)) {
      const loc = locOf(call);
      const receiver = lowerReceiver();
      const local = lowerer.declareHiddenLocal("%callbackReceiver", receiver.type);
      const value: IrExpr = { kind: "varRef", localId: local.id, type: receiver.type, loc };
      const args = lowerer.completeArgs(call.arguments, found.sig.params, loc, call);
      const virtual = lowerer.overrideBelow(info, method);
      if (virtual) lowerer.noteVirtualEdge(info, method);
      else lowerer.noteEdge(`%${found.declarer.def.name}.${method}`);
      const fallback: IrExpr = virtual
        ? { kind: "virtualCall", className: info.def.name, method, args: [lowerer.upcastTo(value, info.def.name), ...args], type: found.sig.ret, loc }
        : { kind: "call", callee: `%${found.declarer.def.name}.${method}`, args: [lowerer.upcastTo(value, found.declarer.def.name), ...args], type: found.sig.ret, loc };
      const result = classCallbackCall(lowerer, value, method, dynCallArgs(lowerer, call), fallback, loc, access.getText());
      return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: receiver, loc }], result, type: result.type, loc };
    }
    if (found.declarer.builtinError) {
      return errorToStringCall(lowerer, lowerReceiver());
    }
    // An ABSTRACT nearest declaration with no concrete override below the
    // static class: no implementation exists for a direct call to target.
    // Unreachable in a program that constructs anything of this type (tsc
    // makes instantiable subclasses implement, and their declarations flip
    // overrideBelow) — reaching here means the receiver can only be a
    // non-value (`null!`); the fence is the honest answer.
    if (found.sig.abstract === true && !lowerer.overrideBelow(info, method)) {
      lowerer.unsupported(
        "SC1090",
        call,
        `calls of the abstract method '${method}' with no concrete implementation below the receiver's static class`,
      );
    }
    if (lowerer.overrideBelow(info, method)) lowerer.noteVirtualEdge(info, method);
    else lowerer.noteEdge(`%${found.declarer.def.name}.${method}`);
    const receiver = lowerReceiver();
    const args = lowerer.completeArgs(call.arguments, found.sig.params, locOf(call), call);
    if (lowerer.overrideBelow(info, method)) {
      return reconcileOverloadReturn(lowerer, call, {
        kind: "virtualCall",
        className: info.def.name,
        method,
        args: [lowerer.upcastTo(receiver, info.def.name), ...args],
        type: found.sig.ret,
        loc: locOf(call),
      });
    }
    return reconcileOverloadReturn(lowerer, call, {
      kind: "call",
      callee: `%${found.declarer.def.name}.${method}`,
      args: [lowerer.upcastTo(receiver, found.declarer.def.name), ...args],
      type: found.sig.ret,
      loc: locOf(call),
    });
  }

/** One arm of a union method call: a class arm's method, or a record arm's
 * function field of the same parameter ABI. */
type UnionMethodPlan =
  | { arm: IrType & { kind: "object" }; info: ClassInfo; found: NonNullable<ReturnType<Lowerer["findMethodOn"]>> }
  | { arm: IrType & { kind: "record" }; fieldType: IrType & { kind: "func" } };

/** A method TypeScript proves callable on every arm of an unrelated class
 * union (record arms included: their function field is called). Each runtime tag keeps its own direct/virtual dispatch; only the
 * completed argument ABI must agree. Results flow into the checker-selected
 * call type through the ordinary wrap/retag/width machinery. */
function lowerUnionObjectMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  receiverT: IrType & { kind: "union" },
): IrExpr | null {
  const def = lowerer.unions.get(receiverT.unionId);
  if (!def || def.arms.length < 2 || !def.arms.some((arm) => arm.kind === "object") ||
    !def.arms.every((arm) => arm.kind === "object" || arm.kind === "record")) return null;
  const method = access.name.text;
  const plans: UnionMethodPlan[] = [];
  // Record arms (an interface value built as a literal) hold the method as
  // a function field: called as a value, after the class plans fix the ABI.
  const recordArms: Array<IrType & { kind: "record" }> = [];
  for (const arm of def.arms) {
    if (arm.kind === "record") {
      recordArms.push(arm);
      continue;
    }
    if (arm.kind !== "object") return null;
    let info = lowerer.classes.get(arm.className);
    if (!info) {
      lowerer.flushDeferredClass(arm.className);
      info = lowerer.classes.get(arm.className);
      // (A refused class is never constructed: no value has its tag, and its own refusal stands.)
      if (!info) continue;
    }
    const found = lowerer.findMethodOn(info, method) ?? familyMethodOn(lowerer, info, method);
    if (!found) return null;
    // (Nor does one of an abstract class with no class below it that has the method: nothing constructs it.)
    if (found.sig.abstract === true && !lowerer.overrideBelow(info, method)) continue;
    plans.push({ arm, info, found });
  }
  const firstClass = plans[0];
  if (!firstClass || !("info" in firstClass)) return null;
  let shapes = firstClass.found.sig.params;
  // Instantiations of one generic class (`Observable<number>` next to
  // `Observable<string>` behind `{ add(cb: () => void): unknown }`) answer the
  // call with different parameter ABIs: the call's own signature (the slot's
  // declared parameter types) is the common ABI, and each arm converts the
  // argument to its parameter type.
  // So it is for arms of different lengths (`close()` next to `close(force = false)`): an arm with fewer parameters leaves the
  // rest, and one with more gets its omittable ones omitted.
  let slotShapes: ParamShape[] | null = null;
  const recordMethod = (arm: IrType & { kind: "record" }): IrType | undefined =>
    lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === method)?.type;
  if (!plans.every((plan) => !("info" in plan) || paramAbisEqual(shapes, plan.found.sig.params)) ||
    recordArms.some((arm) => { const type = recordMethod(arm); return type?.kind === "func" && type.params.length !== shapes.length; })) {
    const signature = lowerer.checker.getResolvedSignature(call);
    const declared = signature?.getParameters().map((param) => lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(param))) ?? [];
    if (declared.some((t) => !t || t.kind === "void")) return null;
    const signatures = plans.flatMap((plan) => "info" in plan ? [plan.found.sig.params] : []);
    const sameLength = signatures.every((params) => params.length === declared.length);
    if (!sameLength && signatures.some((params) => params.some((param, i) => param.mode !== "omittable" && (param.mode !== "required" || i >= declared.length)))) return null;
    slotShapes = declared.map((type, i) => {
      const here = signatures.flatMap((params) => params[i] ?? []);
      const like = sameLength ? here[0] : here.find((param) => param.mode === "omittable") ?? here[0];
      return like ? { ...like, type: type! } : { type: type!, mode: omittedArgFor(lowerer, type!, locOf(call)) ? "omittable" : "required" };
    });
    shapes = slotShapes;
  }
  for (const arm of recordArms) {
    const fieldType = recordMethod(arm);
    if (fieldType?.kind !== "func" || fieldType.rest || fieldType.params.length > shapes.length ||
      !fieldType.params.every((param, i) => typeEquals(param, shapes[i]!.type))) return null;
    plans.push({ arm, fieldType });
  }
  // A replaceable class method next to record arms: each arm's own `method` read by name (below) serves both, when the
  // union can be read dynamically.
  if (recordArms.length > 0 && !lowerer.dynConvertible(receiverT) &&
    plans.some((plan) => "info" in plan && isClassCallback(lowerer, plan.info, method))) return null;
  if (plans.some((plan) => "info" in plan && isClassCallback(lowerer, plan.info, method))) {
    const loc = locOf(call);
    const local = lowerer.declareHiddenLocal("%unionMethodReceiver", DYN);
    const receiver = varRef(local.id, DYN, loc);
    const callee: IrExpr = { kind: "dynKeyGet", value: receiver,
      key: { kind: "strLit", value: method, type: STRING, loc }, type: DYN, loc };
    const spread = call.arguments.some(ts.isSpreadElement) ? lowerSpreadArgsCall(lowerer, call, callee, loc) : null;
    if (spread && spread.kind !== "dynCall") lowerer.unsupported("SC1090", call, "union method spread arguments");
    const value: IrExpr = spread !== null ? { ...spread, receiver } : { kind: "dynCall", callee, receiver,
      calleeName: access.getText(), args: dynCallArgs(lowerer, call), type: DYN, loc };
    const resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
    const result = resultT && !isUnitType(resultT) ? lowerer.coerceToExpected(value, resultT) : value;
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id,
      init: lowerer.coerceInto(access.expression, lowerer.lowerExpr(access.expression), DYN), loc }], result, type: result.type, loc };
  }
  if (slotShapes === null && !plans.every((plan) => !("info" in plan) || paramAbisEqual(shapes, plan.found.sig.params))) return null;
  let resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
  // A result nothing reads (`x.add(cb);` over an `unknown` slot result) is
  // dropped by every arm.
  // dropped by every arm; so is an optional call's (`x?.dispose();`, whose checker type adds the chain's undefined).
  if ((!resultT || (isUnitType(resultT) && access.questionDotToken)) && ts.isExpressionStatement(call.parent)) resultT = VOID;
  if (!resultT || isUnitType(resultT)) return null;
  const loc = locOf(call);
  const receiver = lowerer.coerceInto(access.expression, lowerer.lowerExpr(access.expression), receiverT);
  const args = lowerer.completeArgs(call.arguments, shapes, loc, call);
  const helper = unionObjectMethodHelper(lowerer, call, receiverT, method, plans, shapes, resultT, loc);
  return { kind: "call", callee: helper, args: [receiver, ...args], type: resultT, loc };
}

function paramAbisEqual(left: readonly ParamShape[], right: readonly ParamShape[]): boolean {
  return left.length === right.length && left.every((shape, i) => {
    const other = right[i];
    return other !== undefined && typeEquals(shape.type, other.type) &&
      (shape.mode === other.mode || shape.type.kind === "dyn" &&
        (shape.mode === "required" || shape.mode === "omittable") &&
        (other.mode === "required" || other.mode === "omittable"));
  });
}

/** The JS-class sibling of union method dispatch: every arm stores the
 * named callable in a checked-dynamic field. A helper selects and retains
 * the field value before the dynCall evaluates its source arguments, so an
 * argument that overwrites the field cannot change this invocation. */
function lowerUnionObjectDynFieldCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
  receiverT: IrType & { kind: "union" },
): IrExpr | null {
  const def = lowerer.unions.get(receiverT.unionId);
  if (!def || def.arms.length < 2 || !def.arms.every((arm) => arm.kind === "object")) return null;
  const field = access.name.text;
  const plans: { arm: IrType & { kind: "object" }; info: ClassInfo }[] = [];
  for (const arm of def.arms as (IrType & { kind: "object" })[]) {
    const info = lowerer.classes.get(arm.className);
    if (!info || info.fields.get(field)?.kind !== "dyn") return null;
    plans.push({ arm, info });
  }
  if (call.arguments.some(ts.isSpreadElement)) {
    lowerer.unsupported("SC1090", call, "spread arguments in calls through 'unknown' values");
  }
  const loc = locOf(call);
  const receiver = lowerer.coerceInto(access.expression, lowerer.lowerExpr(access.expression), receiverT);
  const key = `${receiverT.unionId}:dyn-field:${field}`;
  const receiverLocal = lowerer.declareHiddenLocal("%unionCallReceiver", receiverT);
  const receiverRef = varRef(receiverLocal.id, receiverT, loc);
  let helper = lowerer.unionCallHelpers.get(key);
  if (!helper) {
    helper = keyedHelperName(lowerer, "%union.call", key);
    lowerer.unionCallHelpers.set(key, helper);
    const receiverRef = varRef("this.0", receiverT, loc);
    const branch = (plan: typeof plans[number]): IrStmt[] => {
      const concrete: IrExpr = {
        kind: "unionNarrow",
        unionId: receiverT.unionId,
        tag: lowerer.armTag(receiverT.unionId, plan.arm),
        value: receiverRef,
        type: plan.arm,
        loc,
      };
      return [{
        kind: "return",
        value: {
          kind: "fieldGet",
          obj: concrete,
          className: plan.info.def.name,
          field,
          type: DYN,
          loc,
        },
        loc,
      }];
    };
    let body = branch(plans[plans.length - 1]!);
    for (let i = plans.length - 2; i >= 0; i--) {
      const plan = plans[i]!;
      body = [{
        kind: "if",
        cond: {
          kind: "unionIsTag",
          unionId: receiverT.unionId,
          tag: lowerer.armTag(receiverT.unionId, plan.arm),
          negated: false,
          value: receiverRef,
          type: BOOL,
          loc,
        },
        then: branch(plan),
        else_: body,
        loc,
      }];
    }
    const params: IrParam[] = [
      { localId: "this.0", name: "this", type: receiverT },
    ];
    const locals: IrLocal[] = params.map((param) => ({ id: param.localId, name: param.name, type: param.type, mutable: false }));
    lowerer.liftedFns.push({ name: helper, params, returnType: DYN, locals, body, loc });
  }
  const callee: IrExpr = { kind: "call", callee: helper, args: [receiverRef], type: DYN, loc };
  const args = dynCallArgs(lowerer, call);
  return {
    kind: "seqExpr", stmts: [{ kind: "varDecl", localId: receiverLocal.id, init: receiver, loc }],
    result: { kind: "dynCall", callee, receiver: lowerer.coerceToExpected(receiverRef, DYN), calleeName: access.getText(), args, type: DYN, loc }, type: DYN, loc,
  };
}

function unionObjectMethodHelper(
  lowerer: Lowerer,
  sourceCall: ts.CallExpression,
  receiverT: IrType & { kind: "union" },
  method: string,
  plans: UnionMethodPlan[],
  shapes: readonly ParamShape[],
  resultT: IrType,
  loc: SrcLoc,
): string {
  const key = `${receiverT.unionId}:${method}:${shapes.map((shape) => `${shape.mode}:${typeKey(shape.type)}`).join(",")}:${typeKey(resultT)}`;
  const existing = lowerer.unionCallHelpers.get(key);
  if (existing) return existing;
  const name = keyedHelperName(lowerer, "%union.call", key);
  lowerer.unionCallHelpers.set(key, name);
  const receiver = varRef("this.0", receiverT, loc);
  const slotRefs = shapes.map((shape, i) => varRef(`a.${i}`, shape.type, loc));
  const branch = (plan: typeof plans[number]): IrStmt[] => {
    // Each arm takes the slot's arguments at its own parameter types.
    const argRefs = ("info" in plan ? plan.found.sig.params.map((param) => param.type) : plan.fieldType.params).map((own, i) => {
      const ref = slotRefs[i];
      if (!ref) return lowerer.undefinedArgFor(own, loc, sourceCall);
      return typeEquals(own, ref.type) ? ref : lowerer.coerceInto(sourceCall, ref, own);
    });
    const concrete: IrExpr = {
      kind: "unionNarrow",
      unionId: receiverT.unionId,
      tag: lowerer.armTag(receiverT.unionId, plan.arm),
      value: receiver,
      type: plan.arm,
      loc,
    };
    let invoke: IrExpr;
    if (!("info" in plan)) {
      const callee: IrExpr = { kind: "recordGet", obj: concrete, shapeId: plan.arm.shapeId, field: method, type: plan.fieldType, loc };
      invoke = { kind: "callValue", callee, args: argRefs, type: plan.fieldType.ret, loc };
    } else if (plan.found.declarer.builtinError) {
      invoke = errorToStringCall(lowerer, concrete);
    } else if (lowerer.overrideBelow(plan.info, method)) {
      lowerer.noteVirtualEdge(plan.info, method);
      invoke = {
        kind: "virtualCall",
        className: plan.info.def.name,
        method,
        args: [lowerer.upcastTo(concrete, plan.info.def.name), ...argRefs],
        type: plan.found.sig.ret,
        loc,
      };
    } else {
      lowerer.noteEdge(`%${plan.found.declarer.def.name}.${method}`);
      invoke = {
        kind: "call",
        callee: `%${plan.found.declarer.def.name}.${method}`,
        args: [lowerer.upcastTo(concrete, plan.found.declarer.def.name), ...argRefs],
        type: plan.found.sig.ret,
        loc,
      };
    }
    invoke = reconcileOverloadReturn(lowerer, sourceCall, invoke);
    const result = lowerer.coerceInto(sourceCall, invoke, resultT);
    return resultT.kind === "void"
      ? [{ kind: "exprStmt", expr: result, loc }, { kind: "return", value: null, loc }]
      : [{ kind: "return", value: result, loc }];
  };
  let body = branch(plans[plans.length - 1]!);
  for (let i = plans.length - 2; i >= 0; i--) {
    const plan = plans[i]!;
    body = [{
      kind: "if",
      cond: {
        kind: "unionIsTag",
        unionId: receiverT.unionId,
        tag: lowerer.armTag(receiverT.unionId, plan.arm),
        negated: false,
        value: receiver,
        type: BOOL,
        loc,
      },
      then: branch(plan),
      else_: body,
      loc,
    }];
  }
  const params: IrParam[] = [
    { localId: "this.0", name: "this", type: receiverT },
    ...shapes.map((shape, i) => ({ localId: `a.${i}`, name: `a${i}`, type: shape.type })),
  ];
  const locals: IrLocal[] = params.map((param) => ({ id: param.localId, name: param.name, type: param.type, mutable: false }));
  lowerer.liftedFns.push({ name, params, returnType: resultT, locals, body, loc });
  return name;
}

function lowerObjectAssignLiteralOntoTarget(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.arguments.length !== 2 || call.arguments.some(ts.isSpreadElement)) return null;
  let targetNode: ts.Expression = call.arguments[0]!;
  while (ts.isParenthesizedExpression(targetNode)) targetNode = targetNode.expression;
  let sourceNode: ts.Expression = call.arguments[1]!;
  while (ts.isParenthesizedExpression(sourceNode)) sourceNode = sourceNode.expression;
  if (ts.isObjectLiteralExpression(targetNode) || !ts.isObjectLiteralExpression(sourceNode)) return null;
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(targetNode));
  const plainRecord = (t: IrType | null | undefined): boolean => {
    if (t?.kind !== "record") return false;
    const shape = lowerer.shapes.get(t.shapeId);
    return !!shape && !shape.tuple && !shape.indexValue && !shapeHasAccessorSlots(shape);
  };
  const classy = mapped?.kind === "object" || plainRecord(mapped) ||
    (mapped?.kind === "union" && (lowerer.unions.get(mapped.unionId)?.arms.some((arm) => arm.kind === "object") ?? false));
  if (!classy) return null;
  const props: Array<{ name: string; value: ts.Expression }> = [];
  for (const prop of sourceNode.properties) {
    if (ts.isPropertyAssignment(prop) && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) {
      props.push({ name: prop.name.text, value: prop.initializer });
    } else if (ts.isShorthandPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
      const name: ts.Identifier = prop.name;
      props.push({ name: name.text, value: name });
    } else {
      return null;
    }
  }
  const loc = locOf(call);
  const target = lowerer.lowerExpr(targetNode);
  const heldTarget = lowerer.declareHiddenLocal("%assignTarget", target.type);
  const targetRef = varRef(heldTarget.id, target.type, loc);
  const stmts: IrStmt[] = [{ kind: "varDecl", localId: heldTarget.id, init: target, loc }];
  const values: IrExpr[] = [];
  for (const prop of props) {
    const value = lowerer.lowerExpr(prop.value);
    // A bare null or undefined has no local of its own type: its effects run here, in order, and the field gets the
    // literal.
    if (isUnitType(value.type)) {
      if (value.kind !== "unitLit") stmts.push({ kind: "exprStmt", expr: value, loc });
      values.push({ kind: "unitLit", unit: value.type.kind === "nullT" ? "null" : "undefined", type: value.type, loc });
      continue;
    }
    const held = lowerer.declareHiddenLocal("%assignValue", value.type);
    stmts.push({ kind: "varDecl", localId: held.id, init: value, loc });
    values.push(varRef(held.id, value.type, loc));
  }
  for (let i = 0; i < props.length; i++) {
    const fieldTarget = fieldTargetOnValue(lowerer, targetNode, targetRef, props[i]!.name);
    if (!fieldTarget) return null;
    stmts.push(lowerer.fieldSetStmt(fieldTarget, lowerer.coerceToExpected(values[i]!, fieldTarget.fieldType), loc, call));
  }
  return { kind: "seqExpr", stmts, result: targetRef, type: target.type, loc };
}

/** `Object.assign(target, source)` from a plain record onto a class instance, a plain record or a record-or-class union
 * (`Object.assign(camera.target, target)`): the target, the source, then each of the source's fields through the
 * target's own field, setter, or per-arm write. A source whose type classes or wider records also fit is a union: each
 * record the target can take copies, a wider one throws, and so does an instance, its own fields (not its accessors)
 * being the class's to list. Null when no record copies: an optional field (absent keys are not copied) or a field the
 * target does not have. */
function lowerObjectAssignRecordOntoTarget(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.arguments.length !== 2 || call.arguments.some(ts.isSpreadElement)) return null;
  const [targetNode, sourceNode] = [call.arguments[0]!, call.arguments[1]!];
  const plainShape = (t: IrType | null | undefined): import("../../ir/ir.js").IrRecordShape | null => {
    const shape = t?.kind === "record" ? lowerer.shapes.get(t.shapeId) : undefined;
    return shape && !shape.tuple && !shape.indexValue && !shapeHasAccessorSlots(shape) ? shape : null;
  };
  const armsOf = (t: IrType | null | undefined): readonly IrType[] => t?.kind === "union" ? lowerer.unions.get(t.unionId)?.arms ?? [] : [];
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(targetNode));
  if (mapped?.kind !== "object" && !plainShape(mapped) && !armsOf(mapped).some((arm) => arm.kind === "object")) return null;
  const sourceType = tryLowerExpression(lowerer, sourceNode)?.type;
  const arms = armsOf(sourceType);
  if (!arms.every((arm) => arm.kind === "record" || arm.kind === "object")) return null;
  const copyable = (t: IrType | undefined): import("../../ir/ir.js").IrRecordShape | null => {
    const shape = plainShape(t);
    return shape && !shape.fields.some((f) => isUnitType(f.type) || f.type.kind === "dyn" || f.type.kind === "jsval" ||
      (f.type.kind === "union" && lowerer.armTag(f.type.unionId, UNDEFINED_T) >= 0)) ? shape : null;
  };
  const records = (arms.length > 0 ? arms : [sourceType]).flatMap((type, tag) => {
    const shape = copyable(type);
    return type && shape ? [{ type, tag, shape }] : [];
  });
  if (records.length === 0) return null;
  const loc = locOf(call);
  const target = lowerer.lowerExpr(targetNode);
  const source = lowerer.lowerExpr(sourceNode);
  if (!typeEquals(source.type, sourceType!)) return null;
  const heldTarget = lowerer.declareHiddenLocal("%assignTarget", target.type);
  const heldSource = lowerer.declareHiddenLocal("%assignSource", source.type);
  const targetRef = varRef(heldTarget.id, target.type, loc);
  const sourceRef = varRef(heldSource.id, source.type, loc);
  const copiesOf = ({ type, tag, shape }: typeof records[number]): IrStmt[] | null => {
    const record: IrExpr = source.type.kind === "union"
      ? { kind: "unionNarrow", unionId: source.type.unionId, tag, value: sourceRef, type, loc }
      : sourceRef;
    const copies: IrStmt[] = [];
    for (const name of shape.declaredOrder ?? shape.fields.map((f) => f.name)) {
      const field = shape.fields.find((f) => f.name === name);
      const fieldTarget = field && fieldTargetOnValue(lowerer, targetNode, targetRef, name);
      if (!fieldTarget) return null;
      const value: IrExpr = { kind: "recordGet", obj: record, shapeId: shape.id, field: name, type: field.type, loc };
      const copy = lowerer.fieldSetStmt(fieldTarget, lowerer.coerceToExpected(value, fieldTarget.fieldType), loc, call);
      const present = mayBeUnset(lowerer, sourceNode, field) ? untypedFieldPresent(value, loc) : null;
      copies.push(present ? { kind: "if", cond: present, then: [copy], else_: null, loc } : copy);
    }
    return copies;
  };
  const stmts: IrStmt[] = [
    { kind: "varDecl", localId: heldTarget.id, init: target, loc },
    { kind: "varDecl", localId: heldSource.id, init: source, loc },
  ];
  if (source.type.kind !== "union") {
    const copies = copiesOf(records[0]!);
    return copies && { kind: "seqExpr", stmts: [...stmts, ...copies], result: targetRef, type: target.type, loc };
  }
  const unionId = source.type.unionId;
  const copied = records.flatMap((arm) => {
    const copies = copiesOf(arm);
    return copies ? [{ tag: arm.tag, copies }] : [];
  });
  if (copied.length === 0) return null;
  const refuse = "%assign.instance";
  if (!lowerer.liftedFns.some((f) => f.name === refuse)) {
    const message = "Object.assign from a class instance or a wider record whose type is an interface is not supported: copy its fields by name";
    const thrown: IrExpr = { kind: "libCall", fn: "error.new", args: [{ kind: "strLit", value: message, type: STRING, loc }], type: { kind: "object", className: "%TypeError" }, loc };
    lowerer.liftedFns.push({ name: refuse, params: [], returnType: VOID, locals: [], body: [{ kind: "throw", value: thrown, loc }], loc });
  }
  let choice: IrStmt[] = [{ kind: "exprStmt", expr: { kind: "call", callee: refuse, args: [], type: VOID, loc }, loc }];
  for (const { tag, copies } of copied.reverse()) {
    choice = [{ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: sourceRef, type: BOOL, loc }, then: copies, else_: choice, loc }];
  }
  return { kind: "seqExpr", stmts: [...stmts, ...choice], result: targetRef, type: target.type, loc };
}

/** An untyped argument of a global that converts what it is given (`parseInt(text || port)`, `isNaN(value)`), as the
 * checked-dynamic value the conversion reads; null for a typed one. */
function untypedArgument(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  const value = tryLowerExpression(lowerer, node);
  if (value?.type.kind === "dyn") return value;
  return value?.type.kind === "jsval" && nativeDyn() ? lowerer.coerceToExpected(value, DYN) : null;
}

/** A timer's delay: an absent one is 1 ms, and an untyped one converts as in JavaScript (undefined is no delay, "5" is 5). */
function timerDelay(lowerer: Lowerer, node: ts.Expression | undefined, loc: SrcLoc): IrExpr {
  if (!node) return { kind: "numLit", value: 1, type: F64, loc };
  const value = lowerer.lowerExpr(node);
  if (value.type.kind === "dyn") return numberOfUntyped(value, loc);
  if (value.type.kind !== "jsval") return value;
  return nativeDyn() ? numberOfUntyped(lowerer.coerceToExpected(value, DYN), loc)
    : lowerer.coerceToExpected({ kind: "jsOp", op: "plus", args: [value], type: JSVAL, loc }, F64);
}

function textOfUntyped(value: IrExpr, loc: SrcLoc): IrExpr {
  return { kind: "libCall", fn: "dyn.toStringCoerce", args: [value], type: STRING, loc };
}

function numberOfUntyped(value: IrExpr, loc: SrcLoc): IrExpr {
  return { kind: "libCall", fn: "dyn.toNumberCoerce", args: [value], type: F64, loc };
}

/** Whether the argument of the global isNaN or isFinite, in a JavaScript file, is a value other than a number that the
 * global converts (ToNumber: what Number(x) does, but for a BigInt, which throws there): a string, a boolean, null or
 * undefined, or a union of them and numbers. JavaScript hands these over freely (`!isNaN(value)` guarding a numeric
 * string); TypeScript's checker pins the argument to number, where the conversion is the identity. */
function convertsToNumberInJs(lowerer: Lowerer, arg: ts.Expression): boolean {
  if (!isJsSourceFile(arg.getSourceFile())) return false;
  const type = lowerer.typeOf(arg);
  const parts = (type.flags & ts.TypeFlags.Union) !== 0 ? type.getTypes() ?? [] : [type];
  const converts = ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  return parts.length > 0 && parts.every((t) => (t.flags & (converts | ts.TypeFlags.NumberLike)) !== 0) && parts.some((t) => (t.flags & converts) !== 0);
}

/** A file whose directive prologue says "use strict" (CJS bundles like React's):
 * strict code never aliases parameters through `arguments`. */
function hasUseStrictPrologue(sf: ts.SourceFile): boolean {
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt) || !ts.isStringLiteral(stmt.expression)) return false;
    if (stmt.expression.text === "use strict") return true;
  }
  return false;
}


/** The promise a `.then(...)` call produces. Through an optional chain
 * (`d?.lost?.then(f)`) the checker spells `Promise<R> | undefined`; the
 * present arm is the call's own promise (the chain supplies the absent arm). */
/** A promise reaction's handler argument whose checker type is `any` or `unknown` (an untyped parameter or value): the
 * checker's result type for the reaction is not the handler's. */
function untypedHandler(lowerer: Lowerer, node: ts.Expression): boolean {
  return (lowerer.typeOf(node).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
}

function promiseCallResultType(lowerer: Lowerer, call: ts.CallExpression): IrType | null {
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (mapped?.kind === "union") {
    const present = lowerer.stripUndefinedArm(mapped);
    if (present.kind === "promise") return present;
  }
  return mapped;
}

/** atob(data) / btoa(data), the standard-library globals, however the call spells them (`globalThis.btoa(x)` in
 * uint8array-extras too): str.atob / str.btoa (scr_string.c; WHATWG forgiving-base64, Node is the oracle). The argument
 * crosses as a dyn value: WebIDL ToString runs in the runtime over the dyn kind (Node's atob(null) decodes "null"), a
 * malformed input throws the catchable DOMException InvalidCharacterError, and the zero-argument call throws Node's
 * TypeError [ERR_MISSING_ARGS]. */
export function lowerBase64GlobalCall(lowerer: Lowerer, expr: ts.CallExpression, name: "atob" | "btoa" | string, loc: SrcLoc): IrExpr {
  if (expr.arguments.length === 0) {
    return { kind: "libCall", fn: "str.b64Missing", args: [], type: STRING, loc };
  }
  if (expr.arguments.length > 1) {
    lowerer.noLowering(`${name} with ${expr.arguments.length} arguments`, expr);
  }
  const argNode = expr.arguments[0]!;
  const v = lowerer.lowerExpr(argNode);
  let data: IrExpr;
  if (v.type.kind === "dyn") {
    data = v;
  } else if (v.kind === "unitLit" || (v.type.kind !== "jsval" && lowerer.dynConvertible(v.type))) {
    data = { kind: "dynFrom", value: v, type: DYN, loc };
  } else {
    lowerer.noLowering(
      `${name} with a '${lowerer.fmt(v.type)}' argument`,
      argNode,
      "string-convertible arguments lower (Node ToStrings the value — convert it explicitly)",
    );
  }
  return {
    kind: "libCall",
    fn: name === "atob" ? "str.atob" : "str.btoa",
    args: [data],
    type: STRING,
    loc,
  };
}
