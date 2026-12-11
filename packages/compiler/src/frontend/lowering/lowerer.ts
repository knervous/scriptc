// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { builtinImportCall } from "./import-call.js";
import { jsTypeIsDescription } from "./js-speculative-types.js";
import { numberTaintFor, numberTaintScan, scopeNumberTaint } from "./js-number-taint.js";
import { lowerWorkerMetadata } from "./builtins/workers.js";
import { constructedValue, type ConstructorReturnPlan } from "./constructor-returns.js";
import { keyedHelperName, setStableNameFiles, setStableNameRoot, stableFileName } from "./stable-names.js";
import { createHash } from "node:crypto";
import { intrinsicPragma } from "../../ir/intrinsic-libraries.js";
import { checkContracts } from "../../contracts/check.js";
import { collectContractAnnotations } from "../contract-types.js";
import { HEADER_PLACEHOLDER_CODE, objectModuleHash, objectModuleTag, type ObjectUnit } from "../../link/module-tag.js";
import { deferredSink, pageWorkerRoots, tsFencesEnabled, nativeAnyEnabled, undefinedSlots, browserTarget, jsTypedObjectsEnabled, wasmGcLaneTarget, llvmLaneTarget, nativePageWithoutEngine, defines, isDomLibFile, isNodeWebGlobalMirror, isNodeHostTypesFile, nodeHost, nativeDyn, pageBuffersStayPageEnabled, hostHandlesEnabled, interfaceClassArmsEnabled, stripSourceSites, sourcePathPrefixMap, sourceTextRoot, sourceTextPath, checkedJsdocEnabled, tsUntyped } from "../browser-target.js";
import { shareChecks } from "../../ir/shared-checks.js";
import { isUntypedVariable } from "./untyped-slots.js";
import { hasNoInstances, instancesOf, takesPlainObjects } from "./twin-classes.js";
import { withUnitArm } from "../type-mapper.js";
import { isAssertingCall } from "./generic-results.js";
import { withHeldMember, withHeldUnits } from "./null-slots.js";
import { bindOverriddenParam, bindSpreadParams } from "./override-abi.js";
import { trapUnimplementedVirtualCalls } from "./unimplemented-virtual.js";
import { stubRefusedFunctions } from "./partial-stubs.js";
import { lowerCompiledCtorValue, ensureArrayConstructorValue, ensureObjectConstructorValue, ensurePrimitiveCtorValues, ensureSymbolCtorValue, lowerReflectValue, lowerUtilTypeValue, pathModuleValue, builtinNamespaceValue, utilTypesModuleValue } from "./lower-builtin-values.js";
import { everyExprChild, everyStmtChild, transformStmtList } from "../../ir/traverse.js";
import { RuntimeOptionalLocals } from "./runtime-optional-locals.js";
import { sanitizeUnregisteredClassTypes } from "./sanitize-class-types.js";
import { dropReplacedCopies } from "./replaced-copies.js";
import { UnregisteredClassTypes } from "./unregistered-class-types.js";
import { isWidthSubtypeRecord, widensReducedRecords } from "./reduced-returns.js";
import { buildUnionNarrow } from "./union-narrow.js";
import { NarrowingStability } from "./narrowing-stability.js";
import { planUnionRetag, buildUnionRetag, planFittingUnionWrap, planRecordUnionWrap, planSharedUnionWrap, buildRecordUnionWrap, type RecordUnionWrapPlan } from "./union-retag.js";
import { TagLiterals } from "./tag-literals.js";
import type { WidthLift } from "./width-lift.js";
export type { WidthLift } from "./width-lift.js";
import { bindingInContext, captureContextBinding, declareContextLocal, declareContextThis, type FnCtx } from "./function-context.js";
export { newFnCtx, type FnCtx } from "./function-context.js";
import { newFnCtx } from "./function-context.js";
import type { FrontendServices } from "../services.js";
import { InternalCompilerError } from "../../errors.js";
import { defaultAfterUndefined, lowerStaticallyUndefinedArgument } from "./optional-arguments.js";
import { ClassDynamicDispatch, dispatchStateNames, trackClassFieldCreation } from "./class-dynamic-dispatch.js";
import { TupleReturnInliner } from "./tuple-return-inline.js";
import { DeferredModuleInitializers } from "./deferred-module-initializers.js";
import { earlyReadVarSymbols } from "./var-hoisting.js";
import { earlyClassReferences, earlyTdzBindings, type EarlyTdz } from "./module-tdz.js";
import { classInitFlagId, initCheck, lowerEarlyBindingFlags, type ClassInitFlag } from "./module-init-flags.js";
import { finalizeClassMethodValues, foldClassArms } from "./class-method-values.js";
import { applyHandleProperties } from "./handle-properties.js";
import type { ClassSymbolKey } from "./symbol-fields.js";
import type { HttpClientFnBinding } from "./lower-server.js";
/* AST + checker → IR.
 *
 * Invariants:
 * - Runs only on programs that passed preflight (tsc-clean), so the lowerer
 *   may assume the checker's guarantees (no undeclared identifiers, no
 *   ill-typed operators) and every remaining rejection is a *scriptc*
 *   limitation with its own SC1xxx/SC2xxx code.
 * - Collects ALL diagnostics instead of stopping at the first: an
 *   unsupported construct poisons its enclosing statement (PoisonError),
 *   the statement is skipped, and lowering continues. The user sees every
 *   blocker at once — this list is the seed of the coverage report.
 * - Lexical scoping is resolved here: locals get function-unique ids
 *   ("x.0", "x.1" for shadowing); the IR is scope-flat.
 */
import { resolve } from "node:path";
import { bindingSource } from "../binding-source.js";
import { tsgoPath } from "../dts-paths.js";
import * as ts from "../ts7/adapter.js";
import { fitsTags, interfaceArmsKey, isOpenInterface, scanInterfaceArms, tagsOfType, type InterfaceArmsTable } from "./interface-class-arms.js";
import { literalValues } from "../literal-values.js";
import { discriminantField, discriminantOwners, literalUnionArm, type UnionLiteral } from "../union-discriminants.js";
import type { ScrDiagnostic } from "../../diagnostics/diagnostic.js";
import {
  anyOpRequiresDynamicDiag,
  blockedBindingUseDiag,
  checkerPanicDiag,
  componentTypeDiag,
  isCheckerPanic,
  genericSignatureTypeDiag,
  indexSignatureTypeDiag,
  intersectionTypeDiag,
  noLoweringDiag,
  overloadedSignatureTypeDiag,
  recordShapeMismatchDiag,
  requiresDynamicApiDiag,
  requiresDynamicPackageDiag,
  requiresDynamicTypeDiag,
  unionMismatchDiag,
  UNSUPPORTED,
  unsupportedDiag,
  unsupportedTypeDiag,
} from "../../diagnostics/diagnostic.js";
import type {
  IrClassDef,
  IrExpr,
  IrFfiImport,
  IrFunction,
  IrGlobal,
  IrLocal,
  IrModule,
  IrIntrinsicModule,
  IrObjectClassView,
  IrParam,
  IrRecordShape,
  IrStmt,
  IrType,
  IrUnionDef,
  SrcLoc,
} from "../../ir/ir.js";
import { assignLegacyTiers } from "../../ir/tiers.js";
import { arrayOf, BOOL, CAUGHT, canAdaptDynFuncTo, canDynCheckTo, canConvertToDyn, dynHoldable, canCrossIslandBoundary, canExitIslandToType, canMarshalTypedFuncIntoIsland, DYN, DYN_HANDLE_KINDS, F64, isDynTypedRefType, isJsonSafeType, isJsonStringifySafeType, isPrimitiveCollectionKey, isSupportedMapKey, isSupportedMapValue, isUndefinedArmedUnion, isUnitType, JSVAL, NULL_T, RUNTIME_ERROR_CLASSES, STRING, sortArms, sortArmsTotal, typeEquals, UNDEFINED_T, VOID, isOpaqueCrossingType, recordTextCodecClass } from "../../ir/ir.js";
import { type DynamicImportResolution, type NpmBuiltinUse, type NpmLazyTrap } from "../npm.js";
import { provenanceActive } from "../provenance-registry.js";
import {
  ambientDtsPath,
  canonicalBuiltinModule,
  type StartupCrash,
  cjsExportAssignmentOf,
  cjsExportDiscardReason,
  fallbackDtsPath,
  isCjsExportTableLiteral,
  isCjsJsFile,
  isJsSourceFile,
  isModuleExportsAccess,
  isNodeEsmFile,
  isNodeTypesPath,
  locOf,
  orderedImportsOf,
  overridesDtsPath,
  npmStaticDepSf7,
  requireSpecOf,
  resolveImport,
  workspacePackageOfPath,
  untypedPageJs,
} from "../program.js";
import { retrying, untypedValue } from "./expressions/untyped-retry.js";
import {
  containsRecord,
  containsUnion,
  describeComponentBlocker,
  describeRecordMemberBlocker,
  formatIrType,
  ISLAND_AMBIENT_TYPES,
  isConstAssertionTypeNode,
  isUnitOnlyTsType,
  jsOpenObjectType,
  isolatedFromContext,
  mapType,
  recordLayoutKey,
  mapTypeOwn,
  ShapeRegistry,
  type DeclaredOrderPriorityRef,
  typeKey,
  type TypeMapperCtx,
  UnionRegistry,
  withUndefinedArm as withUndefinedArmCanonical,
  noteContextResolution,
  contextResolutionCount,
  erasedParamCount,
  untypedSlotType,
  ERASED,
} from "../type-mapper.js";
import { type CompoundOp, type IslandFnEntry, boundaryIntoIslandMsg, boundaryOutOfIslandMsg, type BuiltinModuleFn, builtinConstLit, builtinModuleConstOf, builtinModulesArrayLit, builtinFenceHintOf, builtinModuleFnOf, stdlibMemberFence, isStdlibMember, isStdlibSymbol, isStdlibGlobal, stdlibGlobalNameOf, stdlibGlobalAliasNameOf, stdlibGlobalMember, nodeTypesOnlySymbol } from "./surfaces.js";
import { appendPageWorkerModules, type FileParts, splitFiles, collectProgram, collectNpmImports, collectJsonImports, moduleArtifacts, collectGlobals, declSymbolOf, defaultExportSymbolOf, importRetryModules, lowerFileInit, lowerDefaultExport, buildMain, ensureMemberReaders, appendDynamicImportModules, appendTypeOnlyClassModules, appendForkModules, appendWorkerModules, nameNodeFetch } from "./lower-modules.js";
import { LiteralTexts } from "./literal-texts.js";
import { withoutUnreachedFunctions } from "../../ir/function-references.js";
import { prepareCjsModuleGraph } from "./lower-node-module.js";
import { withErasedMethodParams, type ClassInfo, type ClassMethodSignature, type ClassIteratorInfo, type GenericClassInfo, registerBuiltinErrorClasses, registerBuiltinEmitterClass, registerBuiltinStreamClasses, builtinErrorInfoOf, builtinEmitterInfoOf, builtinStreamInfoOf, analyzeClassDecoration, classIteratorDrainCall, classIteratorNextCall, classIteratorOf, classIteratorOpenCall, classIteratorRestDrainCall, classMemberNameOf, classValueRef, collectClassShape, exactClassOfReceiver, collectClassShapeInner, ctorAbiEquals, findMethodOn, findStaticOn, findGenericMethodOn, findGenericStaticOn, genericClassInstanceType, isSubclassOf, inHierarchy, overrideBelow, staticShadowBelow, upcastTo, classModuleNeverRuns, lowerClassMembers, lowerClassCtor, lowerClassExpression, lowerClassExpressionInfo, lowerClassMethodMember, lowerClassValueProperty, lowerStaticMethod, throwingSetterFn, undefinedGetterFn, fieldAccessorFn, fieldInitStmts, lowerStaticFieldInits, lowerStaticFieldRead, lowerDerivedCtorBody, superCallStmt, lowerSuperMethodCall, superThisRef, lowerSuperAccessorRead, lowerSuperAccessorWrite, inheritsBuiltinErrorCtor, inheritsBuiltinEmitterCtor, errorConstructorArgs, lowerNew, accessorCall } from "./lower-classes.js";
import { type MixinFnShape, mixinCallClassInfoOf, mixinIntersectionInstanceType } from "./lower-mixins.js";
import { hasExplicitJsDocReturn, implicitAnyParamSymbolsOf } from "./lower-calls.js";
import { tryLowerExpression } from "./expressions/try-lower-expression.js";
import { rewriteCheckedJsdocCalls, typedClonesOf } from "./checked-jsdoc.js";
import { type ParamShape, type FnSig, type GenericFnInfo, type GenericInstance, bindingNeverReassigned, bodyReadsArguments, funcTypeFromParamShapes, implicitMonoFile, isThisParameter, paramShape, paramShapes, checkDefaultParamBodyType, completeArgs, wrappedUndefined, undefinedArgFor, requireExactArityValue, bodyReturnType, declaredReturnType, collectSignature, collectSignatureInner, collectGenericSignature, genericFnOf, lowerGenericCall, lowerGenericFnValue, inferTypeParamBindings, lowerGenericInstance, lowerCall, lowerFfiCall, lowerTimersMemberCall, lowerPromiseMethodCall, lowerFilterNarrowCall, isTopLevelFnSymbol, lowerNestedFunctionDecl, lambdaSignature, lowerLambda, lowerFunction, validateFfiImports } from "./lower-calls.js";
import { lowerArrayMethodCall, lowerMapMethodCall, lowerMapForEachCall, buildMapForEachFn, lowerRecordOvfCaptureHelper, lowerEnvToPairsHelper, lowerSetMethodCall, lowerSetForEachCall, buildSetForEachFn } from "./lower-containers.js";
import { isFreshPageArrayBuffer, isPageArrayBufferType, lowerBufferStaticCall, lowerBytesMethodCall, lowerBytesNew, untypedArgViewOf } from "./containers/bytes.js";
import { lowerRegexMethodCall, lowerStringMethodCall } from "./containers/string-and-regexp.js";
import { lowerStreamModuleCall } from "./lower-stream.js";
import { lowerEmitOverrideSpec, type ComputedEventPattern, type EmitSpecCtx, type EmitSpecRequest, type EventSig } from "./lower-event-emitter.js";
import { builtinImportOf, createRequireBindingDecl, createRequireNamespaceDecl, createRequireProgramModuleOf, createRequireSpecOf, stripTypeCasts, lowerBuiltinModuleCall, lowerNodeModuleCall, lowerTimersPromisesSetInterval, lowerFsToUnixTimestampCall, lowerFsLadderCall, lowerChildArgsArg, lowerSpawnSyncCall, lowerSpawnCall, lowerExecFileCall, lowerExecSyncCall, recordToEnvPairs, lowerJsonMethodCall, fencedBuiltinImportOf, lowerCryptoComposedCall, lowerUrlMethodCall, lowerSearchParamsMethodCall, lowerStatsMethodCall, lowerChildMethodCall, lowerAtomicsCall, lowerBuiltinExtraProperty, registerPromisifiedBuiltinDecl, isPromisifyCall, lowerExecFileAsyncCall, execFileAsyncHelper, lowerStringDecoderMethodCall, strdecHelper, lowerReadlineMethodCall, lowerDcChannelMethodCall, lowerDcChannelProperty, lowerAlsMethodCall, lowerDcTracingChannelMethodCall, lowerDcTracingChannelProperty, lowerJsonProperty, lowerErrorCodeProperty, lowerProcessProperty, isProcessEnv, envValueType, lowerProcessEnvGet, lowerProcessMethodCall, lowerProcessOptionalMethodCall, lowerTimeoutMethodCall, envSnapshotHelper, isConsoleLog, consoleCallMember, lowerNumberStaticCall, lowerNumberStaticProperty, lowerDateCall, lowerTextCodecCall, lowerCryptoModuleCall, lowerFsConstantsProperty, lowerBuiltinConstantsProperty, builtinConstantBindingOf, builtinConstantsDestructureDecl, lowerProcessStreamProperty, lowerStringStaticCall, lowerStringLastIndexOfCall, lowerPromiseStaticCall, lowerFsUrlPath } from "./lower-builtins.js";
import { untypedForPage, fenceFetchObjectAssignment, fenceFetchObjectBinding, fenceStaticAbortControllerMemberRead, fenceStaticHeadersIteration, fenceStaticHeadersMember, fenceStaticReadableStreamMember, fenceStaticResponseMember, fenceUnsupportedFetchConstructorMember, isIslandExpr, islandFuncValueFence, islandRegexpOf, jsvalIn, requireDynamicApi, islandGlobalFnOf, lowerAbortControllerNew, lowerDynamicHeadersIteratorCall, lowerDynamicHeadersSpread, lowerDynamicImportCall, lowerFetchCall, lowerFetchElementMethodCall, lowerResponseNew, lowerFetchWebNew, lowerStaticFetchCompanionCall, lowerStaticAbortControllerCall, lowerStaticAbortSignalListenerCall, lowerStaticReadableStreamCancelCall, lowerStaticReadableStreamControllerCall, lowerStaticReadableStreamNew, lowerStaticReadableStreamReaderCall, lowerStaticResponseCall, lowerIslandMethodCall, lowerMathProperty, npmPackageOf, npmMemberFence, npmPackageOfSymbol } from "./lower-island.js";
import { lowerHttpHeadersElement, lowerNetModuleCall, lowerServerMethodCall, lowerServerProperty, lowerTlsRootCertificates } from "./lower-server.js";
import { lowerDgramDnsModuleCall, lowerDgramMethodCall } from "./lower-dgram.js";
import { lowerNodeTestModuleCall, lowerTestDirectCall, lowerTestMethodCall, lowerTestCtxProperty } from "./lower-test.js";
import { lowerAssertModuleCall, lowerAssertDirectCall } from "./lower-assert.js";
import { lowerUtilModuleCall } from "./lower-inspect.js";
import { lowerSystemErrorMapValue } from "./lower-system-errors.js";
import { lowerComptime, comptimeBakeable, rejectComptimeCaptures, comptimeValueToIr } from "./lower-comptime.js";
import { pushDeclDestrCheck, lowerStmts, hasJsTypeAnnotation, jsDescribedUntyped, noteBlockedBindings, isBlockedBinding, lowerScopedBlock, predeclareForwardCapture, predeclareForwardFnDecl, predeclareForwardVar, lowerStmt, lowerVarStatement, lowerDestructuringDecl, lowerDestructuringAssignParts, lowerBindingPattern, lowerJsvalBindingPattern, checkBindingElement, bindPatternTarget, isParseArgsDynCheckerType, lowerVarDeclList, lowerVarDecl, lowerSwitch, lowerTry, lowerExprStatement, lowerForOf, lowerForStatement, isStrictSourceFile } from "./lower-stmts.js";
import { type FieldTarget, lowerExpr, maybeNarrow, lowerUnitComparison, lowerNullishCoalesce, lowerCondition, ensureBool, requireTruthyUnion, eqComparableUnion, lowerIntrinsicProperty, lowerArrayLiteral, lowerElementAccess, lowerElementWrite, lowerRecordKeyRead, ensureString, lowerTemplate, lowerAsExpression, lowerPrefixUnary, lowerBinary, lowerCaughtTypeofTest, caughtRead, caughtLocalOf, caughtToString, lowerInstanceOf, lowerRegexLiteral, lowerFieldRead, lowerUnionProperty, fieldTarget, fieldGetExpr, fieldSetStmt, fieldWriteType, lowerFieldCompound, uniqueSymbolKeyOf } from "./lower-exprs.js";
import { finishOptionalChain, isOptionalChainTail, lowerOptionalChain } from "./expressions/optional-chains.js";
import { foldedStringKeyOf, lowerDynObjectLiteral, lowerObjectLiteral, lowerShorthandValue, rejectThisInObjectMethod } from "./expressions/object-literals.js";
import type { ExpandoMembers } from "./lower-expando.js";
import { lowerRecordFieldCall, lowerObjectMethodCall } from "./lower-calls.js";
import { fenceCrossBlockNsRef, nsPathPrefix } from "./lower-namespaces.js";
import { numLit, varRef } from "../../ir/build.js";
import { isSafeToRepeat } from "./expressions/evaluation-safety.js";
import { splitNumericWebs } from "../../ir/numeric-webs.js";
import { lowerTernaryFenced } from "./lower-exprs.js";
import { cjsExportsObject } from "./cjs-exports-object.js";
import { entryIsCommonJs } from "./entry-format.js";
import { isPageClassBase } from "./page-class-base.js";

/** Entry function name. '%' cannot appear in a TS identifier, so a user
 * function can never collide with it (mangling is injective per prefix). */
export const ENTRY_NAME = "%main";

interface GenericDemandOwner {
  priority?: readonly [phase: number, order: number];
  functionDemands: GenericInstance[];
  classDemands: ClassInfo[];
}

export class PoisonError extends Error {}

/** A function-shaped value that exists only in the compiler's static
 * projection graph. Declared-function aliases point at the original
 * immortal closure/direct-call target; adapters describe a call rewrite
 * whose JavaScript function object does not otherwise need storage. */
export type StaticCallableProjection =
  | { kind: "declared-function"; signature: FnSig }
  | { kind: "builtin-function"; module: string; member: string }
  | { kind: "promisified-exec-file" }
  | { kind: "promisified-builtin"; module: string; member: string };

/** Own-property lookup for the surface tables. They are plain object
 * literals, so a bare `table[name]` would also find Object.prototype
 * members ("toLocaleString", "constructor", "valueOf") — genuine member
 * NAMES user code can spell now that the real lib declares them; treating
 * an inherited function as a table entry would mis-lower or ICE. */
/** The standard library's typed-array and DataView instance types (each member of a union one of them). */
const BUFFER_VIEW_TYPE_NAMES = new Set(["Uint8Array", "Uint8ClampedArray", "Int8Array", "Uint16Array", "Int16Array", "Uint32Array", "Int32Array", "Float32Array", "Float64Array", "DataView"]);
/** experimentalPageBuffersStayPage: whether `node`, in JavaScript, is a typed array or DataView that the rule reads as an
 * untyped value (typeOf answers unknown for it). Its lowered value may still be a compiled view (a `new Uint8Array(n)`,
 * a `Uint8Array.from(...)`), whose members then read as untyped code reads them. */
export function jsBufferViewUntyped(lowerer: Lowerer, node: ts.Expression): boolean {
  return pageBuffersStayPageEnabled() && isJsSourceFile(node.getSourceFile()) && isBufferViewType(lowerer, lowerer.checker.getTypeAtLocation(node));
}

function isBufferViewType(lowerer: Lowerer, t: ts.Type): boolean {
  let members: readonly ts.Type[];
  try {
    members = (t.flags & ts.TypeFlags.Union) !== 0 ? t.getTypes() ?? [] : [t];
  } catch (e) {
    // typescript-go panics describing some unions' members (a flatMap answering `[[k, v]]` or `[]`: "TypeData is
    // *checker.TypeReference, not *checker.TupleType"). A union the checker cannot describe is no page buffer;
    // the value keeps the type it has without this rule.
    if (isCheckerPanic(e)) return false;
    throw e;
  }
  return members.length > 0 && members.every((m) => {
    const sym = m.getSymbol();
    return sym !== undefined && BUFFER_VIEW_TYPE_NAMES.has(sym.name) && lowerer.isStdlibSymbol(sym);
  });
}

export function own<T>(table: Record<string, T | undefined>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

/* ── the island boundary, in one voice ────────────────────────────────
 * Whether a value can cross between the static world and the island is
 * ONE question — canCrossIslandBoundary (ir.ts), asked here through
 * boundarySafe() — and each rejected direction has ONE message builder,
 * so the rule and its wording cannot drift apart across the implicit
 * coercion path, the explicit marshal path, and the exact-type fence. */

export interface LowerStats {
  /** Statements the lowerer attempted (nested statements count individually;
   * statements inside a poisoned construct were never reached and don't). */
  statementsTotal: number;
  statementsFailed: number;
  /** Statements that LOWERED but contain island constructs (jsOp/jsExit —
   * package calls, island-backed lib members): they compile, but their
   * work runs in the embedded engine. Only a --dynamic analysis produces
   * these; coverage renders them as "compile dynamically". */
  statementsIsland: number;
  /** Functions whose signature couldn't be analyzed (bodies not counted). */
  functionsSkipped: number;
}

/** IrStmt discriminants — the island walk below must not descend into
 * NESTED statements (each is counted individually by its own lowerStmts
 * visit; descending would attribute a nested island statement to every
 * enclosing construct too). The top-level statement object itself is
 * always visited. */
const IR_STMT_KINDS = new Set([
  "varDecl", "assign", "exprStmt", "if", "while", "doWhile", "switch",
  "arraySet", "arraySetLength", "arraySetUndefined", "arrayDelete", "forOf", "return", "fieldSet", "recordSet", "break",
  "continue", "block", "tryCatch", "throw", "rethrow", "runtimeFence",
]);

/** Every identifier a binding name binds: the identifier itself, or all
 * identifiers of a (possibly nested) destructuring pattern in source
 * order. */
export function boundIdentifiersOf(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  const out: ts.Identifier[] = [];
  for (const el of name.elements) {
    // Elisions: OmittedExpression in 5.9.3, a NAMELESS BindingElement in 7
    // (the parity battery's pinned finding 2) — both spell "no binding".
    if (ts.isOmittedExpression(el) || el.name === undefined) continue;
    out.push(...boundIdentifiersOf(el.name));
  }
  return out;
}

/** Inspect executable children directly, without boxing the statement tree
 * into checked-dynamic storage just to calculate coverage. */
export function stmtUsesIsland(stmts: IrStmt | IrStmt[]): boolean {
  // Keep the accounting boundary at the source statement: nested statement
  // lists are counted by their own lowerStmts invocation.
  const nested = (stmt: IrStmt): boolean =>
    IR_STMT_KINDS.has(stmt.kind) || everyStmtChild(stmt, expr, nested);
  const expr = (node: IrExpr): boolean => {
    if (node.kind === "jsOp" || node.kind === "jsExit" || node.kind === "jsBridgePromise" ||
        (node.kind === "libCall" && (node.fn === "island.eval" || node.fn === "island.import" ||
          node.fn === "island.importDyn" || node.fn === "island.castFail"))) return false;
    return everyExprChild(node, expr, nested);
  };
  if (Array.isArray(stmts)) return !stmts.every((stmt) => everyStmtChild(stmt, expr, nested));
  return !everyStmtChild(stmts, expr, nested);
}

export interface LowerResult {
  /** Present iff diagnostics is empty. */
  module: IrModule | null;
  diagnostics: ScrDiagnostic[];
  /** JS statements whose compile fences DEFERRED to runtime (runtimeFence
   * statements in the module) — off the build, on the coverage report. */
  runtimeFences: ScrDiagnostic[];
  stats: LowerStats;
  /** --provenance-sources only: per-file statement attribution (the
   * coverage report aggregates it per provenance package). */
  statsByFile?: Map<string, { total: number; failed: number; island: number }>;
  /** --provenance-sources only: diagnostics of elided pure-annotated dead
   * consts in fetched source modules — off the build, on the report. */
  provenanceElided?: ScrDiagnostic[];
  /** Coverage only (LowerOptions.coverage): the unreached remainder,
   * lowered in a throwaway pass — blockers in it can never fail a build. */
  unreached?: { diagnostics: ScrDiagnostic[]; stats: LowerStats };
  /** Contract types (contracts/check.ts): performance warnings, InlineArray
   * fields that keep ordinary arrays (SC6105). */
  contractWarnings?: ScrDiagnostic[];
  /** --dynamic only: every Node builtin the embedded npm graph imports,
   * shimmed or not — the coverage report's island honesty. */
  npmBuiltins?: NpmBuiltinUse[];
  /** --dynamic only: unresolvable specifiers reached ONLY by require()/
   * import() edges — the build embeds Node's call-time error as a runtime
   * trap; the coverage report lists them beside the builtins. */
  npmLazyTraps?: NpmLazyTrap[];
}

export interface LowerOptions {
  /** Parser/checker services owned by the load; required for npm graph analysis. */
  frontendServices?: FrontendServices | undefined;
  /** --dynamic: the island engine is linked, so island constructs
   * (__island_eval) may lower. Off by default — without it they produce a
   * requires-dynamic diagnostic instead. */
  dynamic?: boolean;
  /** Coverage: additionally lower the unreached remainder (bodies nothing
   * on the entry path reaches) in a throwaway pass and report its
   * diagnostics and stats under `unreached` — the whole-program analysis
   * builds deliberately gave up. */
  coverage?: boolean;
  /** The platform the build TARGETS ("win32" under a windows cross triple,
   * the host platform otherwise — see buildTargetPlatform in index.ts).
   * The whole program compiles for one platform, so the platform-keyed
   * surfaces are compile-time constants: on win32 the bare path module
   * binds path.win32 (Node on Windows IS path.win32) and path.sep /
   * path.delimiter / os.EOL lower as the win32 literals; path.posix and
   * path.win32 keep answering THEIR platform everywhere, like Node's. */
  targetPlatform?: string;
  /** Node's startup refusal (LoadResult.startupCrash — preflight's
   * resolution walk and named-import link checks): the program
   * compiles to that startup crash. */
  startupCrash?: StartupCrash | null;
  /** LIBRARY mode's reachability roots: the profile-mapped exports of the
   * entry module. Executable builds root at the entry's top level alone
   * (an unreferenced export dead-strips); a library's exports are called from
   * OUTSIDE the graph, so discovery seeds them alongside the init
   * bodies. Names are the entry file's unqualified declaration names. */
  libRoots?: readonly string[];
  /** Separate compilation (link/object.ts): lower the entry as one object unit. See LowererMode.objectUnit. */
  objectUnit?: ObjectUnit;
  /** WasmGcLink.sharedRuntime: modules compiled on their own pass each other untyped values, class instances included. */
  sharedRuntime?: boolean;
  /** Outbound native FFI declarations from a validated format-1 manifest.
   * Calls of their exact ambient TypeScript bindings lower to direct C ABI
   * imports; without this option ambient declarations keep Node's ordinary
   * ReferenceError behavior. */
  ffiImports?: readonly IrFfiImport[];
  /** LIBRARY mode's host-callback surface marker: the `ffiImports` above
   * are profile-declared callback channels, not native-manifest bindings.
   * Flips the binding diagnostics to the library flavor (SC4024), keeps a
   * channel legal when no program declaration references it (an unused
   * channel is capacity, not an error), and refuses a CALL of any other
   * program-authored signature-only ambient function with the callback
   * teaching instead of the ambient ReferenceError lowering. */
  libraryCallbacks?: boolean;
  /** A piece linked against another module's FFI surface (wasmLink.ffiModule): the manifest is that module's whole
   * export surface, and a binding the program never declares is unused capacity, not a broken input (each piece
   * declares only what it calls). Declared bindings are validated exactly as before. */
  ffiManifestCapacity?: boolean;
  /** Coverage-only external host type surfaces. Their declarations inform
   * the checker, while every runtime value use remains an SC1010 fence. */
  externalTypes?: ReadonlyMap<string, string>;
  /** The mapped entries plus relative declaration dependencies, attributed
   * to their owning external specifier. */
  externalTypeSpecifiersByFile?: ReadonlyMap<string, readonly string[]>;
}

interface RuntimeFenceFallback {
  code: `SC${number}`;
  message: string;
}

interface RuntimeFenceBase {
  /** Used only by catches that can legitimately have no fresh diagnostic. */
  fallback?: RuntimeFenceFallback;
  /** Legacy function-body fences throw the diagnostic text without a site suffix. */
  bareMessage?: boolean;
  /** The closure-probe fallback historically applies inside diagnostic captures. */
  allowDiagSink?: boolean;
}

interface RuntimeFenceStatementTarget extends RuntimeFenceBase {
  kind: "statement";
}

interface RuntimeFenceFunctionTarget extends RuntimeFenceBase {
  kind: "function";
  name: string | (() => string);
  params?: IrParam[];
  returnType: IrType;
  paramsMutable?: boolean;
  async?: true;
  generator?: NonNullable<IrFunction["generator"]>;
}

interface RuntimeFenceClosureTarget extends Omit<RuntimeFenceFunctionTarget, "kind"> {
  kind: "closure";
  type: IrType & { kind: "func" };
}

type RuntimeFenceTarget =
  | RuntimeFenceStatementTarget
  | RuntimeFenceFunctionTarget
  | RuntimeFenceClosureTarget;

/** The Lowerer's pass configuration (see lowerToIr). */
export interface LowererMode {
  frontendServices?: FrontendServices | undefined;
  /** Names of bodies a prior reachability pass reached; null lowers everything. */
  reachable?: ReadonlySet<string> | null;
  /** Coverage remainder: lower ONLY bodies outside `reachable`, skip the
   * always-reachable init bodies and module building, and report deferred
   * collection diagnostics nothing flushed. */
  remainder?: boolean;
  /** Symbols whose deferred diagnostics reachable emit already flushed —
   * the remainder must not report them a second time. */
  alreadyFlushed?: ReadonlySet<ts.Symbol>;
  /** The build's target platform (LowerOptions.targetPlatform — lowerToIr
   * passes it to every pass). Defaults to the host. */
  targetPlatform?: string;
  /** Node's startup refusal (preflight's resolution walk / named-import
   * link checks): %main opens with exactly this throw, before any
   * module init — Node refuses the whole graph before anything evaluates,
   * so nothing runs. */
  startupCrash?: StartupCrash | null;
  /** The build's outbound native FFI declarations. */
  ffiImports?: readonly IrFfiImport[];
  /** LowerOptions.libraryCallbacks (see there). */
  libraryCallbacks?: boolean;
  /** LowerOptions.ffiManifestCapacity (see there). */
  ffiManifestCapacity?: boolean;
  /** Statically resolved child_process.fork program roots, in stable target-id order. */
  forkTargets?: readonly ts.SourceFile[];
  /** Statically resolved node:worker_threads Worker entry roots, in stable worker-root order. */
  workerTargets?: readonly ts.SourceFile[];
  /** Program-validated ambient declaration symbols for each FFI name.
   * Undefined in discovery's legacy call-local validation path. */
  ffiBindingSymbols?: ReadonlyMap<string, ReadonlySet<ts.Symbol>>;
  /** LowerOptions.externalTypes, threaded through every lowering pass. */
  externalTypes?: ReadonlyMap<string, string>;
  /** LowerOptions.externalTypeSpecifiersByFile, shared by every pass. */
  externalTypeSpecifiersByFile?: ReadonlyMap<string, readonly string[]>;
  /** Separate compilation: every file's symbols are tagged by its path relative to the object root instead of by its
   * position in this program, so two objects that both see a module name its symbols alike, and the entry's own
   * declarations are reachability roots (other objects call them). */
  objectUnit?: ObjectUnit;
}


/** Object units' interface-arms scans, by checker program (one per source revision: the shared host replaces its
 * programs when a file changes) and then by the entry and the target switches the scan reads
 * (Lowerer.prepareInterfaceClassArms). */
const interfaceArmsByProgram = new WeakMap<ts.Program, Map<string, InterfaceArmsTable>>();

function directExternalTypeSpecifiersByFile(
  externalTypes: ReadonlyMap<string, string>,
): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const [specifier, file] of externalTypes) {
    const key = tsgoPath(resolve(file));
    const owners = out.get(key);
    if (owners === undefined) out.set(key, [specifier]);
    else if (!owners.includes(specifier)) owners.push(specifier);
  }
  return out;
}

/** Build lowering runs as a reachability worklist over the ts.Program:
 *
 * 1. REACHABLE EMIT — a worklist computes the set of reachable bodies.
 *    Seeds are
 *    the per-file init bodies (module top-level statements always run, in
 *    import order); lowering a body yields IR whose call/closure/new/
 *    virtualCall nodes are the edges that enqueue further bodies. The pass
 *    retains that IR. Once the graph closes, those functions are assembled in
 *    deterministic declaration order beside the already-lowered init,
 *    generic-instance, and lifted bodies. Checker-backed IR construction
 *    therefore happens once instead of once for discovery and again for
 *    emission.
 *
 * `coverage: true` adds a second pass — the REMAINDER — that lowers only
 * the bodies reachable emit did NOT mark (plus deferred collection
 * diagnostics nothing flushed), reported separately: whole-program analysis without
 * letting unreached code fail builds. */
export function lowerToIr(
  program: ts.Program,
  entry: ts.SourceFile,
  moduleOrder: ts.SourceFile[],
  options: LowerOptions = {},
): LowerResult {
  // Keys name the program's files relative to its checkout, so names agree between checkouts.
  setStableNameFiles([entry.fileName, ...moduleOrder.map((file) => file.fileName)]);
  if (options.objectUnit) setStableNameRoot(options.objectUnit.root);
  const phaseTiming = process.env["SCRIPTC_TIMING"] === "1";
  const phaseStarted = performance.now();
  let phaseLast = phaseStarted;
  const timing = (phase: string, detail: Record<string, unknown> = {}): void => {
    if (!phaseTiming) return;
    const now = performance.now();
    const event: Record<string, unknown> = {
      phase,
      phase_ms: Math.round((now - phaseLast) * 10) / 10,
      total_ms: Math.round((now - phaseStarted) * 10) / 10,
    };
    for (const key of Object.keys(detail)) event[key] = detail[key];
    process.stderr.write(`scriptc lowering ${JSON.stringify(event)}\n`);
    phaseLast = now;
  };
  const dynamic = options.dynamic ?? false;
  const targetPlatform = options.targetPlatform ?? process.platform;
  const startupCrash = options.startupCrash ?? null;
  // Modules reachable only through literal import() of the program's own
  // files join the compiled graph here, ONCE, before any
  // pass constructs (nothing calls their %init at startup — the import()
  // site's namespace builder does, on the engine microtask, Node's
  // evaluation point for them). Inadmissible static cycles inside the
  // added subgraph are minted here and handed to reachable emit after this
  // extension of the shared array; no later pass re-walks the subgraph.
  const extraModuleCycleDiags: ScrDiagnostic[] = [];
  const cycleKeys = new Set<string>();
  const forkTargets: ts.SourceFile[] = [];
  const workerTargets: ts.SourceFile[] = [];
  const onExtraCycle = (cycle: string, reason: string): void => {
    const key = `${cycle}\0${reason}`;
    if (cycleKeys.has(key)) return;
    cycleKeys.add(key);
    extraModuleCycleDiags.push(
      unsupportedDiag("SC1016", { file: entry.fileName, start: 0, end: 0 }, `circular imports (${cycle}; ${reason})`),
    );
  };
  for (let pass = 0; pass < 32; pass++) {
    const before = moduleOrder.length;
    appendDynamicImportModules(program, moduleOrder, onExtraCycle);
    // A class imported only as a type: the program collects the class alone (collectTypeOnlyClassFiles), since its module
    // and the modules that one imports never run. An object unit compiles them, because another object may make an instance,
    // and so does a module that shares its runtime with others. (Plain links carry numbers, bytes and text.)
    if (options.objectUnit || options.sharedRuntime) appendTypeOnlyClassModules(program, moduleOrder, onExtraCycle);
    // Under the Node host realm, child_process.fork and worker_threads' Worker are the host's: their entries are
    // separate programs (an Electron app's other layers), not roots of this one.
    if (!nodeHost()) {
      appendForkModules(program, moduleOrder, forkTargets, onExtraCycle);
      appendWorkerModules(program, moduleOrder, workerTargets, onExtraCycle);
    }
    if (pageWorkerRoots().length > 0) appendPageWorkerModules(program, moduleOrder, [], onExtraCycle);
    if (moduleOrder.length === before) break;
    if (pass === 31) throw new Error("dynamic import and fork module discovery did not converge");
  }
  const ffiImports = options.ffiImports ?? [];
  const libraryCallbacks = options.libraryCallbacks ?? false;
  const ffiManifestCapacity = options.ffiManifestCapacity ?? false;
  const externalTypes = options.externalTypes ?? new Map<string, string>();
  const externalTypeSpecifiersByFile = options.externalTypeSpecifiersByFile ??
    directExternalTypeSpecifiersByFile(externalTypes);
  const validation = new Lowerer(program, entry, moduleOrder, dynamic, {
    frontendServices: options.frontendServices,
    targetPlatform,
    startupCrash,
    ffiImports,
    libraryCallbacks,
    ffiManifestCapacity,
    forkTargets,
    workerTargets,
    externalTypes,
    externalTypeSpecifiersByFile,
    ...(options.objectUnit ? { objectUnit: options.objectUnit } : {}),
  });
  const ffiValidation = validateFfiImports(validation);
  timing("ffi-validate");
  // Reachability must use the same exact-symbol ownership as FFI validation.
  // Otherwise a local function shadowing a configured ambient name is mistaken for FFI
  // while computing reachability, even though ordinary lowering would
  // correctly handle it as TypeScript. FFI-free builds reuse the validation
  // lowerer because validation is an immediate no-op there.
  const reachableEmit = ffiImports.length === 0
    ? validation
    : new Lowerer(program, entry, moduleOrder, dynamic, {
        frontendServices: options.frontendServices,
        targetPlatform,
        startupCrash,
        ffiImports,
        libraryCallbacks,
        ffiManifestCapacity,
        forkTargets,
        workerTargets,
        externalTypes,
        externalTypeSpecifiersByFile,
        ffiBindingSymbols: ffiValidation.symbolsByName,
        ...(options.objectUnit ? { objectUnit: options.objectUnit } : {}),
      });
  for (const d of extraModuleCycleDiags) reachableEmit.pushDiag(d);
  for (const d of ffiValidation.diagnostics) reachableEmit.pushDiag(d);
  const emitted = reachableEmit.emitReachable(options.libRoots);
  const { reachable } = emitted;
  let result = emitted.result;
  let resultLowerer = reachableEmit;
  timing("reachable-emit", { reachable: reachable.size });
  // A generic class-rest support decision can depend on record metadata
  // whose historical owner is discovered only while retained bodies lower.
  // If the settled answer is a fence, rerun the ordinary reachable emit so
  // the PoisonError occurs in its original statement window: later
  // declarators stay unvisited, bindings block, cascades and stats match the
  // historical compiler. This is a rare compatibility fallback; programs
  // without such a settled fence retain checker-backed IR exactly once.
  if (reachableEmit.requiresHistoricalOrderRelower) {
    const emit = new Lowerer(program, entry, moduleOrder, dynamic, {
      frontendServices: options.frontendServices,
      reachable,
      targetPlatform,
      startupCrash,
      ffiImports,
      libraryCallbacks,
      ffiManifestCapacity,
      forkTargets,
      workerTargets,
      ffiBindingSymbols: ffiValidation.symbolsByName,
      externalTypes,
      externalTypeSpecifiersByFile,
      ...(options.objectUnit ? { objectUnit: options.objectUnit } : {}),
    });
    for (const d of extraModuleCycleDiags) emit.pushDiag(d);
    for (const d of ffiValidation.diagnostics) emit.pushDiag(d);
    result = emit.run();
    resultLowerer = emit;
    timing("historical-order-relower");
  }
  // A piece compiled from part of a library can reach an abstract method no class in it implements: a call that can
  // never run becomes a fence (unimplemented-virtual.ts), not an invalid virtualCall.
  if (result.module) {
    // No instance of a class can exist when its module never runs, or (outside an object unit, whose classes other
    // objects may construct) when the program never reaches its constructor: the reachability that already dropped
    // such a class's overrides (noteVirtualEdge), so a call left without them is a proven-unreachable SC9003.
    const neverInstantiated = new Set<string>();
    for (const info of resultLowerer.classes.values()) {
      if (classModuleNeverRuns(resultLowerer, info) || (!options.objectUnit && !resultLowerer.classCanBeConstructed(info))) neverInstantiated.add(info.def.name);
    }
    trapUnimplementedVirtualCalls(result.module, neverInstantiated);
    // Lowering lifts functions it later stops using (a fused pipeline's stage loops, a helper a rebuilt call replaced,
    // a callback lowered once per attempt). The module keeps the lifted functions its code and metadata still reach
    // (ir/function-references.ts); the tables were derived before, so they are unchanged. Not for an object unit: its
    // partition, dispatchers and COMDATs are read by other objects' links. Not in the emitter's all-functions probe mode.
    if (!options.objectUnit && !process.env["WASMGC_ALL_FUNCTIONS"] && process.env["SCRIPTC_KEEP_UNREACHED_LIFTED"] !== "1") {
      const lifted = new Set<string>();
      for (const fn of resultLowerer.liftedFns) lifted.add(fn.name);
      result.module.functions = withoutUnreachedFunctions(result.module, lifted, options.libRoots ?? []).functions;
      timing("unreached-lifted-drop");
    }
  }
  // Contract types (@scriptc/types and the int intrinsic library): the
  // written annotations, checked against the finished IR (contracts/check.ts)
  // on every backend. Acyclic object types name the IR unit the program
  // lowered them to; a type the module never uses has no unit (mapping it now
  // only touches the lowerer's tables, never the finished module).
  if (result.module) {
    const lowered = result.module;
    const contracts = collectContractAnnotations(program.getTypeChecker(), moduleOrder, (type) => {
      let mapped: IrType | null = null;
      try {
        mapped = resultLowerer.mapTypeOf(type);
      } catch {
        mapped = null;
      }
      if (mapped?.kind === "object")
        return lowered.classes?.some((c) => c.name === mapped.className) ? `object:${mapped.className}` : null;
      if (mapped?.kind === "record")
        return lowered.records?.some((r) => r.id === mapped.shapeId) ? `record:${mapped.shapeId}` : null;
      if (mapped?.kind === "union")
        return lowered.unions?.some((u) => u.id === mapped.unionId) ? `union:${mapped.unionId}` : null;
      return null;
    });
    timing("contract-annotations", { found: contracts.count });
    if (contracts.diagnostics.length > 0)
      result = { ...result, module: null, diagnostics: [...result.diagnostics, ...contracts.diagnostics] };
    else if (contracts.count > 0) {
      const sourceTexts = new Map(moduleOrder.map((sf) => [sf.fileName, sf.text] as const));
      // Every intrinsic library module (any `@scriptc-intrinsics` pragma) states
      // its own contracts as facts its tests establish.
      const trustedFiles = new Set(moduleOrder.filter((sf) => intrinsicPragma(sf.text) !== null).map((sf) => sf.fileName));
      const checked = checkContracts(lowered, contracts, sourceTexts, {
        library: options.libRoots !== undefined,
        trustedFiles,
      });
      timing("contracts");
      if (checked.diagnostics.length > 0)
        result = { ...result, module: null, diagnostics: [...result.diagnostics, ...checked.diagnostics] };
      else {
        if (checked.contracts) lowered.contracts = { ...lowered.contracts, ...checked.contracts };
        if (checked.warnings.length > 0) result = { ...result, contractWarnings: checked.warnings };
      }
    }
  }
  if (options.coverage !== true) return result;
  const remainder = new Lowerer(program, entry, moduleOrder, dynamic, {
    frontendServices: options.frontendServices,
    reachable,
    remainder: true,
    alreadyFlushed: resultLowerer.flushedSymbols,
    targetPlatform,
    ffiImports,
    libraryCallbacks,
    ffiManifestCapacity,
    forkTargets,
    workerTargets,
    ffiBindingSymbols: ffiValidation.symbolsByName,
    externalTypes,
    externalTypeSpecifiersByFile,
    ...(options.objectUnit ? { objectUnit: options.objectUnit } : {}),
  });
  const rem = remainder.run();
  return { ...result, unreached: { diagnostics: rem.diagnostics, stats: rem.stats } };
}

/** The island-handle type a `import(...)` initializer gives a binding
 * whose DECLARED type has no static mapping (`Promise<typeof
 * import("./m")>` — module-namespace types don't map): the direct form
 * holds the static promise-of-handle, the awaited form holds the handle
 * itself. Null for every other initializer shape. */
export function importCallHandleType(lowerer: Lowerer, expr: ts.Expression | undefined): IrType | null {
  if (!expr) return null;
  // A builtin of the compiler's own library: its namespace, not a handle.
  const builtin = builtinImportCall(lowerer, expr);
  if (builtin) return builtin.type;
  let e = expr;
  let awaited = false;
  for (;;) {
    if (ts.isParenthesizedExpression(e)) {
      e = e.expression;
    } else if (ts.isAwaitExpression(e)) {
      awaited = true;
      e = e.expression;
    } else {
      break;
    }
  }
  if (ts.isCallExpression(e) && e.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return awaited ? JSVAL : { kind: "promise", inner: JSVAL };
  }
  return null;
}

/** The native namespace type produced by a literal static import() of a
 * compiled program module or supported Node builtin. This syntax-level
 * fallback is used where the checker exposes an anonymous builtin-module
 * object type with no stable module symbol (locals/globals are still
 * represented nominally by the value they actually receive). */
export function staticImportNamespaceType(lowerer: Lowerer, expr: ts.Expression | undefined): IrType | null {
  if (!expr || (lowerer.dynamic && !browserTarget())) return null;
  const imported = builtinImportCall(lowerer, expr);
  if (imported) return imported.type;
  let e = expr;
  let awaited = false;
  for (;;) {
    if (ts.isParenthesizedExpression(e)) e = e.expression;
    else if (ts.isAwaitExpression(e)) {
      awaited = true;
      e = e.expression;
    } else break;
  }
  if (!ts.isCallExpression(e) || e.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  const arg = e.arguments[0];
  if (!arg || !ts.isStringLiteralLike(arg)) return null;
  const builtin = canonicalBuiltinModule(arg.text);
  let moduleId: string | null = builtin === null ? null : `builtin:${builtin}`;
  if (moduleId === null) {
    const symbol = lowerer.checker.getSymbolAtLocation(arg);
    const source = symbol && lowerer.checker.declarationsOf(symbol).find(
      (decl): decl is ts.SourceFile => ts.isSourceFile(decl) && !decl.isDeclarationFile,
    );
    if (
      source && !source.fileName.endsWith(".cts") && !isCjsJsFile(source, lowerer.program) &&
      lowerer.moduleOrder.includes(source)
    ) {
      moduleId = `file:${tsgoPath(resolve(source.fileName))}`;
    }
  }
  if (moduleId === null) return null;
  const ns: IrType = { kind: "moduleNs", moduleId };
  return awaited ? ns : { kind: "promise", inner: ns };
}

/** True when `expr` is a call that resolved to an overload SIGNATURE of a
 * source-implemented function whose implementation returns an island value
 * (`any` under --dynamic): tsc never checks overload return types against
 * the body — only the implementation signature is checked — so the
 * overload's return is an unverifiable claim about an island value. The
 * binding stores the HANDLE instead of trap-extracting the claimed type
 * (reconcileOverloadReturn keeps the call jsval by the same rule), and
 * uses dispatch to engine ops — exactly the value Node's binding holds.
 * Ambient (.d.ts) declarations never reach this: they have no compiled
 * implementation, so their calls lower through the island/builtin paths
 * whose validated exits keep the checker-trust trap. */
export function uncheckedOverloadHandleCall(lowerer: Lowerer, expr: ts.Expression | undefined): boolean {
  if (!lowerer.dynamic || !expr) return false;
  let e = expr;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  // Tagged templates are calls too (tag(strings, ...values)) and resolve
  // overload sets the same way — foo1`${1}` against a TemplateStringsArray
  // overload of an any-returning implementation stores the handle.
  if (!ts.isCallExpression(e) && !ts.isTaggedTemplateExpression(e)) return false;
  const rsig = lowerer.checker.getResolvedSignature(e);
  const rdecl = rsig ? lowerer.checker.signatureDeclaration(rsig) : undefined;
  if (!rsig || !rdecl) return false;
  if (!(ts.isFunctionDeclaration(rdecl) || ts.isMethodDeclaration(rdecl)) || rdecl.body) return false;
  const name = rdecl.name;
  const symbol = name ? lowerer.checker.getSymbolAtLocation(name) : undefined;
  if (!symbol) return false;
  const impl = lowerer.checker
    .declarationsOf(symbol)
    .find((d) => (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) && (d as ts.FunctionDeclaration).body !== undefined);
  if (!impl) return false;
  const implSig = lowerer.checker.getSignatureFromDeclaration(impl);
  if (!implSig) return false;
  return lowerer.mapTypeOf(lowerer.checker.getReturnTypeOfSignature(implSig))?.kind === "jsval";
}

/** The JavaScript declaration fallback for unmappable binding types (see
 * irTypeOf): `any` and every other inference residue is the checked-
 * dynamic 'unknown' kind, and array types keep their array-ness with the
 * fallback applied to the ELEMENT (any[]/never[] evolving arrays become
 * unknown[], so length/push/index still lower). Null for TypeScript
 * files and for void (no value exists to represent). */
/** A JS-file type carrying `never[]` (or a never element) ANYWHERE in its
 * array/tuple/union structure: tsc's inference residue for evolving and
 * information-free shapes — the bare `const gb = []` (never[]), the mixed
 * command tuple `['pwd', []]` ((string | never[])[]). never's f64
 * representation (mapType's uninhabited stance, sound for genuinely dead
 * TS reads) must not capture these VALUES — a later dyn push would
 * dynCheck strings into a number array, a union arm would re-tag as
 * number[] and fence. Callers treat a tainted type as unmappable so the
 * checked-dynamic fallbacks apply, the pre-never-mapping behavior. Bare
 * `never` at the ROOT stays out (`for (const v of [])`'s loop var — the
 * dead read the f64 mapping is FOR). */
export function neverTaintedJsType(lowerer: Lowerer, node: ts.Node, t: ts.Type): boolean {
  if (!isJsSourceFile(node.getSourceFile())) return false;
  const walk = (x: ts.Type, depth: number): boolean => {
    if (depth === 0) return false;
    if (x.isUnionType()) return ts.constituentTypes(x).some((a) => walk(a, depth - 1));
    if (lowerer.checker.isArrayType(x) || lowerer.checker.isTupleType(x)) {
      return lowerer.checker
        .getTypeArguments(x as ts.TypeReference)
        .some((a) => (a.flags & ts.TypeFlags.Never) !== 0 || walk(a, depth - 1));
    }
    return false;
  };
  return walk(t, 4);
}

/** The dyn undefined value — what an uninitialized checked-dynamic
 * binding holds (JS: declared bindings read `undefined` before any
 * assignment). A NULL dyn slot is a trap, never a value, so every dyn
 * binding that is READABLE before its first assignment must start here:
 * `let x;` declarations, hoisted `var`s (function and module scope,
 * forward captures included), and the implicit-return completion
 * (lower-calls' own copy of this pattern predates the helper). */
export function dynUndefinedExpr(loc: SrcLoc): IrExpr {
  return {
    kind: "dynFrom",
    value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc },
    type: DYN,
    loc,
  };
}

/** An always-throwing Node-parity error expression (the error.nodeThrow
 * libCall — the lowered form of arms Node rejects unconditionally:
 * ERR_INVALID_THIS receivers, ERR_MISSING_ARGS arity ladders, the
 * symbol-to-string TypeError). kind 0 Error / 1 TypeError / 2 RangeError;
 * an empty code means no code slot. `type` is the replaced expression's
 * own (never materialized — the global.undefRead pattern). */
/** Whether a statement list opens with the "use strict" directive (the directive prologue). */
function strictDirective(statements: readonly ts.Statement[]): boolean {
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
    if (statement.expression.text === "use strict") return true;
  }
  return false;
}

export function nodeThrowExpr(kind: 0 | 1 | 2 | 5, code: string, message: string, type: IrType, loc: SrcLoc): IrExpr {
  return {
    kind: "libCall",
    fn: "error.nodeThrow",
    args: [
      { kind: "numLit", value: kind, type: F64, loc },
      { kind: "strLit", value: code, type: STRING, loc },
      { kind: "strLit", value: message, type: STRING, loc },
    ],
    type,
    loc,
  };
}

/** The post-validation fence STRING a validation-ladder Chk libCall
 * throws after its Node-order checks pass: the same SC2020 text the
 * per-statement runtime fence would have thrown (message + "[code at
 * file:line]"), rendered eagerly so the runtime can throw it verbatim
 * (scr_throw_lowering_fence). The diagnostic joins the runtime-fence
 * ledger exactly like a deferred statement fence — nothing silently
 * drops off the coverage report. */
export function ladderFenceExpr(lowerer: Lowerer, surface: string, node: ts.Node, hint?: string): IrExpr {
  const loc = locOf(node);
  const d = noLoweringDiag(surface, loc, hint);
  lowerer.runtimeFences.push(d);
  const sf = node.getSourceFile();
  const pos = ts.getLineAndCharacterOfPosition(sf, loc.start);
  return {
    kind: "strLit",
    value: stripSourceSites() ? `${d.message} [${d.code}]` : `${d.message} [${d.code} at ${sourceTextPath(loc.file)}:${pos.line + 1}]`,
    type: STRING,
    loc,
  };
}

/** experimentalTsUntyped: what a check was made of, for a place that takes any value. A member its type requires can be
 * missing from untyped data (`product.name` of an unfinished object): JavaScript passes the undefined on. */
export function uncheckedValue(expr: IrExpr): IrExpr {
  return tsUntyped() && expr.kind === "dynCheck" && expr.value.type.kind === "dyn" && !expr.partialView ? expr.value : expr;
}

/** The checked-dynamic declaration fallback for unmappable binding types
 * (see irTypeOf), two gates over one story:
 *
 * JAVASCRIPT files: `any` and every other inference residue is the
 * checked-dynamic 'unknown' kind, and array types keep their array-ness
 * with the fallback applied to the ELEMENT (any[]/never[] evolving arrays
 * become unknown[], so length/push/index still lower).
 *
 * TYPESCRIPT files: genuine checker-`any` residue ONLY — a bare `any`
 * binding (`flags & Any`), or a single-call-signature function type whose
 * only unmappable pieces are `any` (`(value: any) => value is string` —
 * the arrow the binding holds lowers those params to dyn, so the binding
 * keeps its func-ness with the same per-piece fallback). The honest
 * static subset of `any` is a binding whose VALUES are dyn-representable:
 * the binding is 'unknown' storage with the boundary conversions
 * coerceToExpected already applies (dynFrom into the slot, validated
 * dynCheck out) and per-site SC2011 fences for the operations the checked-dynamic tree
 * cannot carry JS-exactly (the island still lifts those). Every OTHER
 * unmappable TS type keeps its own diagnostic — annotations exist there,
 * and the fence names the real blocker. `--dynamic` builds never reach
 * this fallback for `any` (mapType answers jsval first).
 *
 * Null for void (no value exists to represent). */
export function dynFallbackType(lowerer: Lowerer, node: ts.Node, t: ts.Type): IrType | null {
  if (t.flags & ts.TypeFlags.Void) return null;
  if (!isJsSourceFile(node.getSourceFile())) {
    if (t.flags & ts.TypeFlags.Any) return DYN;
    const symbol = t.getSymbol();
    const args = symbol && lowerer.isStdlibSymbol(symbol) ? lowerer.checker.getTypeArguments(t as ts.TypeReference) : [];
    if (symbol?.name === "Promise" && args[0] && args[0].flags & ts.TypeFlags.Any) return jsFallbackPromiseType(lowerer, t);
    if (symbol && ["Generator", "AsyncGenerator", "IterableIterator"].includes(symbol.name) && args.some((arg) => arg.flags & ts.TypeFlags.Any)) return jsFallbackGeneratorType(lowerer, t);
    if (lowerer.checker.isArrayType(t) && ((lowerer.checker.getTypeArguments(t as ts.TypeReference)[0]?.flags ?? 0) & ts.TypeFlags.Any) !== 0) return DYN;
    // TS single-call-signature function types: per-piece fallback, but
    // ONLY `any` pieces fall to dyn — any other unmappable piece keeps
    // the whole type's own fence.
    return anyPiecedFuncType(lowerer, node, t) ?? untypedSlotType(t, (type) => lowerer.mapTypeOf(type));
  }
  const promise = jsFallbackPromiseType(lowerer, t);
  if (promise) return promise;
  const generator = jsFallbackGeneratorType(lowerer, t);
  if (generator) return generator;
  const symbol = t.getSymbol();
  if ((symbol?.name === "Map" || symbol?.name === "ReadonlyMap") && lowerer.isStdlibSymbol(symbol)) {
    const args = lowerer.checker.getTypeArguments(t as ts.TypeReference);
    if (args.length === 2) {
      const key = lowerer.mapTypeOf(args[0]!);
      const value = lowerer.mapTypeOf(args[1]!);
      return {
        kind: "map",
        key: key && isSupportedMapKey(key, key.kind === "union" ? lowerer.unions.get(key.unionId)?.arms : undefined) ? key : DYN,
        value: value && isSupportedMapValue(value) ? value : DYN,
      };
    }
  }
  // JS inference commonly spells a callback field initialized to null as
  // `((value: any) => any) | null`. Preserve the callable arm and its
  // checked-dynamic pieces instead of collapsing the whole slot to dyn.
  // Besides keeping direct calls static, this leaves closure captures
  // visible to the native cycle collector (a dyn-boxed closure edge is
  // intentionally opaque to it).
  if (t.isUnionType()) {
    const arms: IrType[] = [];
    let functions = 0;
    for (const part of ts.constituentTypes(t)) {
      if (part.flags & ts.TypeFlags.Null) {
        arms.push(NULL_T);
        continue;
      }
      if (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) {
        arms.push(UNDEFINED_T);
        continue;
      }
      const mapped = lowerer.mapTypeOf(part) ?? jsFallbackFunctionType(lowerer, node, part);
      if (mapped?.kind !== "func") {
        functions = -1;
        break;
      }
      functions++;
      arms.push(mapped);
    }
    if (functions === 1 && arms.length > 1) {
      const canonical = [...new Map(arms.map((arm) => [typeKey(arm), arm])).entries()]
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
        .map(([, arm]) => arm);
      return canonical.length === 1
        ? canonical[0]!
        : { kind: "union", unionId: lowerer.unions.intern(canonical) };
    }
  }
  if (lowerer.checker.isArrayType(t)) {
    const elem = lowerer.checker.getTypeArguments(t as ts.TypeReference)[0];
    const elemTainted =
      elem !== undefined &&
      ((elem.flags & ts.TypeFlags.Never) !== 0 || neverTaintedJsType(lowerer, node, elem));
    const mappedElem = elem !== undefined && !elemTainted ? lowerer.mapTypeOf(elem) : null;
    // A mappable element keeps the static array; an unmappable one makes
    // the WHOLE value dyn (the checked-dynamic tree has real arrays — length/index/push
    // read through the keyed-dyn paths; dyn-element STATIC arrays have no
    // backend representation).
    if (mappedElem) return { kind: "array", elem: mappedElem };
  }
  // A PURE single-call-signature type (an implicit-any JS function —
  // `exports.check = function (certs) {...}`, common/tls's shape): keep
  // its func-ness like arrays keep array-ness, with the fallback applied
  // per PIECE — unmappable params/returns become the checked-dynamic
  // kind, so direct calls stay static calls and value uses cross the
  // boundary by boxing (canBoxFuncIntoDyn). Generics, rest params,
  // construct signatures, overloads, and function-with-properties shapes
  // stay out (the whole value falls to dyn below, where every reached
  // use meets its own fence or boxes as-is).
  const fallbackFunction = jsFallbackFunctionType(lowerer, node, t);
  if (fallbackFunction !== null) return fallbackFunction;
  return DYN;
}

/** An inferred JS promise keeps its asynchronous ABI even when its payload
 * has no fixed shape. The settled value crosses the checked native boundary. */
function jsFallbackPromiseType(lowerer: Lowerer, t: ts.Type): IrType | null {
  const symbol = t.getSymbol();
  if (symbol?.name !== "Promise" || !lowerer.isStdlibSymbol(symbol)) return null;
  const inner = lowerer.checker.getTypeArguments(t as ts.TypeReference)[0];
  return inner ? { kind: "promise", inner: lowerer.mapTypeOf(inner) ?? DYN } : null;
}

/** An inferred generator with channels outside the typed result union
 * keeps its fiber ABI and carries yielded/resumed values as checked values. */
function jsFallbackGeneratorType(lowerer: Lowerer, t: ts.Type): IrType | null {
  const symbol = t.getSymbol();
  if (!symbol || !["Generator", "AsyncGenerator", "IterableIterator"].includes(symbol.name) ||
      !lowerer.isStdlibSymbol(symbol)) return null;
  const [yielded, returned, resumed] = lowerer.checker.getTypeArguments(t as ts.TypeReference);
  const unit = ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Never;
  return {
    kind: "generator",
    ...(symbol.name === "AsyncGenerator" ? { async: true as const } : {}),
    yieldT: yielded && yielded.flags & ts.TypeFlags.Never ? VOID : DYN,
    retT: !returned || returned.flags & unit ? VOID : DYN,
    nextT: !resumed || resumed.flags & unit ? UNDEFINED_T : DYN,
  };
}

function jsFallbackFunctionType(lowerer: Lowerer, node: ts.Node, t: ts.Type): IrType | null {
  const sig = pureSingleCallSignatureOf(lowerer, t);
  if (!sig) return null;
  const params = sig.getParameters().map((p): IrType => {
    const pt = lowerer.checker.getTypeOfSymbolAtLocation(p, node);
    let mapped = lowerer.mapTypeOf(pt) ?? DYN;
    // The fallback must preserve the same completed ABI as mapType and
    // lambdaSignature: a spelled optional/defaulted parameter accepts an
    // omitted call, represented by an undefined arm in its fixed native
    // slot. JS inference reports the body type (`boolean` for
    // `enabled = true`) rather than that call-site type, so recover the
    // syntactic optionality from the parameter declaration.
    const decl = lowerer.checker.valueDeclarationOf(p);
    mapped = jsOpenObjectType(decl, mapped, lowerer.shapes, lowerer.unions);
    const optional =
      decl !== undefined &&
      ts.isParameter(decl) &&
      (decl.questionToken !== undefined || decl.initializer !== undefined);
    if (
      optional &&
      mapped.kind !== "dyn" &&
      mapped.kind !== "jsval" &&
      !lowerer.bareUndefinedArmedUnion(mapped)
    ) {
      mapped = lowerer.withUndefinedArm(mapped);
    }
    return mapped;
  });
  const retT = lowerer.checker.getReturnTypeOfSignature(sig);
  const sigDecl = lowerer.checker.signatureDeclaration(sig);
  const jsUnitReturn = sigDecl !== undefined && isJsSourceFile(sigDecl.getSourceFile()) &&
    (retT.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0;
  const ret: IrType = jsUnitReturn ? DYN : retT.flags & ts.TypeFlags.Void ? VOID
    : lowerer.mapTypeOf(retT) ?? jsFallbackPromiseType(lowerer, retT) ?? jsFallbackGeneratorType(lowerer, retT) ?? DYN;
  return { kind: "func", params, ret };
}

/** Recover a JavaScript variadic callable's native ABI from its declaration.
 * Rest parameters and an implicit `arguments` array must keep their packing
 * convention when the function flows through a value or an export. */
function jsArgumentsFunctionType(lowerer: Lowerer, t: ts.Type): IrType | null {
  if (!(t.flags & ts.TypeFlags.Object)) return null;
  const sigs = lowerer.checker.getCallSignatures(t);
  if (sigs.length !== 1 || sigs[0]!.getTypeParameters().length !== 0 || lowerer.checker.getConstructSignatures(t).length !== 0 || lowerer.checker.getPropertiesOfType(t).length !== 0) return null;
  const decl = lowerer.checker.signatureDeclaration(sigs[0]!);
  if (
    decl === undefined || !(ts.isFunctionDeclaration(decl) || ts.isFunctionExpression(decl) || ts.isArrowFunction(decl)) ||
    !isJsSourceFile(decl.getSourceFile())
  ) return null;
  const hasRest = decl.parameters.some((p) => p.dotDotDotToken !== undefined);
  if (!hasRest && (ts.isArrowFunction(decl) || !bodyReadsArguments(decl) ||
      decl.parameters.length > 0 && !isNodeEsmFile(decl.getSourceFile(), lowerer.program))) return null;
  const shapes = paramShapes(lowerer, decl.parameters);
  const retType = lowerer.checker.getReturnTypeOfSignature(sigs[0]!);
  const ret = retType.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)
    ? DYN
    : retType.flags & ts.TypeFlags.Void ? VOID : lowerer.mapTypeOf(retType) ?? DYN;
  return funcTypeFromParamShapes(hasRest ? shapes : [...shapes, { type: DYN, mode: "arguments" }], ret);
}

/** The one call signature of a PURE function type — single signature, no
 * properties, no construct signatures, no type parameters, no rest params
 * (declared or synthesized from an `arguments` read). Null for every
 * other shape. The structural gate both dynFallbackType arms share. */
function pureSingleCallSignatureOf(lowerer: Lowerer, t: ts.Type): ts.Signature | null {
  if (!(t.flags & ts.TypeFlags.Object)) return null;
  const sigs = lowerer.checker.getCallSignatures(t);
  if (
    sigs.length === 1 &&
    lowerer.checker.getPropertiesOfType(t).length === 0 &&
    lowerer.checker.getConstructSignatures(t).length === 0 &&
    sigs[0]!.getTypeParameters().length === 0 &&
    sigs[0]!.getParameters().every(
      (p) => {
        const pDecl = lowerer.checker.valueDeclarationOf(p);
        return !pDecl || !ts.isParameter(pDecl) || pDecl.dotDotDotToken === undefined;
      },
    ) &&
    // A SYNTHESIZED rest param (tsc's `arguments` inference — no
    // valueDeclaration to carry the dotDotDot): param-count mismatch
    // against the signature's declaration; the whole value stays dyn.
    (() => {
      const sigDecl = lowerer.checker.signatureDeclaration(sigs[0]!);
      const declParams = sigDecl !== undefined && ts.isFunctionLike(sigDecl) ? sigDecl.parameters : undefined;
      if (declParams !== undefined && declParams.length !== sigs[0]!.getParameters().length) return false;
      // tsgo never synthesizes the `arguments` pseudo-rest into the
      // inferred signature (5.9.3 did — the count mismatch above was the
      // whole detector there), so ask the declaration's body directly.
      return !(sigDecl !== undefined && ts.isFunctionLike(sigDecl) && bodyReadsArguments(sigDecl));
    })()
  ) {
    return sigs[0]!;
  }
  return null;
}

/** The TS arm's function-shape fallback: a pure single-call-signature
 * type whose only UNMAPPABLE pieces are `any`-flavored keeps its
 * func-ness with those pieces as dyn (`(value: any) => value is string`
 * — the arrow the binding holds lowers its params through the same
 * irTypeOf fallback, so the binding type and the closure type agree).
 * A piece that fails to map for any other reason answers null — the
 * whole type keeps its own diagnostic. */
function anyPiecedFuncType(lowerer: Lowerer, node: ts.Node, t: ts.Type): IrType | null {
  const sig = pureSingleCallSignatureOf(lowerer, t);
  if (!sig) return null;
  const params: IrType[] = [];
  for (const p of sig.getParameters()) {
    const pt = lowerer.checker.getTypeOfSymbolAtLocation(p, node);
    const mapped = lowerer.mapTypeOf(pt) ?? (pt.flags & ts.TypeFlags.Any ? DYN : null);
    if (!mapped || mapped.kind === "void") return null;
    params.push(mapped);
  }
  const retT = lowerer.checker.getReturnTypeOfSignature(sig);
  const ret: IrType | null =
    retT.flags & (ts.TypeFlags.Void | ts.TypeFlags.Never) ? VOID
    : lowerer.mapTypeOf(retT) ?? (retT.flags & ts.TypeFlags.Any ? DYN : null);
  if (!ret) return null;
  return { kind: "func", params, ret };
}

/** The JS `Function.prototype.name` of an expression flowing into a dyn
 * slot. Immutable identifier aliases retain their creation-site name; property
 * reads answer the referenced name. Named function expressions
 * their own name, anonymous function/arrow expressions their
 * NamedEvaluation home (a variable initializer or property assignment).
 * Null when nothing names the value (the box stays anonymous). */
export function jsFuncNameOf(node: ts.Node, lowerer?: Lowerer): string | null {
  let n: ts.Node = node;
  while (ts.isParenthesizedExpression(n)) n = n.expression;
  const seen = new Set<ts.Symbol>();
  while (lowerer && ts.isIdentifier(n)) {
    const symbol = lowerer.resolveValueSymbol(n);
    if (!symbol || seen.has(symbol)) break;
    seen.add(symbol);
    const declaration = lowerer.checker.valueDeclarationOf(symbol);
    if (declaration && ts.isFunctionDeclaration(declaration)) { n = declaration; break; }
    if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer ||
        (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) === 0) break;
    n = declaration.initializer;
    while (ts.isParenthesizedExpression(n)) n = n.expression;
  }
  if (ts.isIdentifier(n)) return n.text;
  if (ts.isPropertyAccessExpression(n)) return n.name.text;
  if ((ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n)) && n.name) return n.name.text;
  if (ts.isFunctionExpression(n) || ts.isArrowFunction(n)) {
    const p = n.parent;
    if (p && ts.isVariableDeclaration(p) && p.initializer === n && ts.isIdentifier(p.name)) {
      return p.name.text;
    }
    if (p && ts.isBindingElement(p) && p.initializer === n && ts.isIdentifier(p.name)) {
      return p.name.text;
    }
    if (p && ts.isPropertyAssignment(p) && p.initializer === n && ts.isIdentifier(p.name)) {
      return p.name.text;
    }
  }
  return null;
}

/** A function's JS `length`: its parameters before the first one with a
 * default or a rest (a TypeScript `this` parameter is not one). */
export function jsLengthOf(params: readonly ts.ParameterDeclaration[]): number {
  let n = 0;
  for (const p of params) {
    if (ts.isIdentifier(p.name) && p.name.text === "this") continue;
    if (p.initializer || p.dotDotDotToken) break;
    n++;
  }
  return n;
}

/** The JS name of an object-literal method or accessor ("m", "get x", "set x"),
 * when its key is an identifier or string/number literal. */
export function jsMethodNameOf(node: ts.Node): string | undefined {
  if (!ts.isMethodDeclaration(node) && !ts.isGetAccessorDeclaration(node) && !ts.isSetAccessorDeclaration(node)) return undefined;
  const key = node.name;
  const text = ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key) ? key.text : undefined;
  if (text === undefined) return undefined;
  return ts.isGetAccessorDeclaration(node) ? `get ${text}` : ts.isSetAccessorDeclaration(node) ? `set ${text}` : text;
}

function nodeInside(n: ts.Node, ancestor: ts.Node): boolean {
  for (let p: ts.Node | undefined = n; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/** Debugging aid: SCRIPTC_LOWER_SHUFFLE_SEED=<n> lowers each wave of reachable bodies in an order drawn from that seed
 * instead of discovery order. Output assembly is ordered independently of it, so any IR difference between seeds is
 * state one body's lowering leaves for another. Ported from upstream scriptc 3b5e23361. */
function lowerShuffle(): ((wave: string[]) => void) | null {
  const raw = process.env["SCRIPTC_LOWER_SHUFFLE_SEED"];
  if (raw === undefined || raw === "") return null;
  // mulberry32
  let state = Number.parseInt(raw, 10) >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (wave) => {
    for (let index = wave.length - 1; index > 0; index--) {
      const other = Math.floor(next() * (index + 1));
      const swap = wave[index]!;
      wave[index] = wave[other]!;
      wave[other] = swap;
    }
  };
}

/** `fns` sorted by name; functions of one name keep their order. */
function byName(fns: readonly IrFunction[]): IrFunction[] {
  return [...fns].sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

/** SCRIPTC_JS_TYPED_LOCALS=1 (with typed JS class instances on): typed JS class instances also for ordinary local consts
 * and for instances whose checker type does not map (experiment, off by default). */
export function typedJsLocals(): boolean {
  return jsTypedObjectsEnabled() && process.env["SCRIPTC_JS_TYPED_LOCALS"] === "1";
}

/** A map keyed by AST node whose entries are visible only while the function context that set them is current (see
 * Lowerer.chainRecvByNode). */
export class FnScopedNodeMap<V> {
  /** Per node, the value per owning function context: a context's set and delete never touch another's entry. */
  private readonly entries = new Map<ts.Node, Map<unknown, V>>();
  private count = 0;
  constructor(private readonly current: () => unknown) {}
  get(node: ts.Node): V | undefined {
    return this.entries.get(node)?.get(this.current());
  }
  has(node: ts.Node): boolean {
    return this.entries.get(node)?.has(this.current()) ?? false;
  }
  set(node: ts.Node, value: V): this {
    let owners = this.entries.get(node);
    if (owners === undefined) this.entries.set(node, (owners = new Map()));
    const owner = this.current();
    if (!owners.has(owner)) this.count++;
    owners.set(owner, value);
    return this;
  }
  delete(node: ts.Node): boolean {
    const owners = this.entries.get(node);
    if (owners === undefined || !owners.delete(this.current())) return false;
    this.count--;
    if (owners.size === 0) this.entries.delete(node);
    return true;
  }
  /** Entries of every context (a change in it says an entry was set or deleted somewhere). */
  get size(): number {
    return this.count;
  }
}
/** The set form of FnScopedNodeMap. */
export class FnScopedNodeSet {
  private readonly map: FnScopedNodeMap<true>;
  constructor(current: () => unknown) { this.map = new FnScopedNodeMap<true>(current); }
  has(node: ts.Node): boolean { return this.map.has(node); }
  add(node: ts.Node): this { this.map.set(node, true); return this; }
  delete(node: ts.Node): boolean { return this.map.delete(node); }
}

/** null, undefined, or a union of the two. */
function onlyEmpty(type: ts.Type): boolean {
  const unit = (t: ts.Type): boolean => (t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0;
  return unit(type) || type.isUnionType() && ts.constituentTypes(type).every(unit);
}

export class Lowerer {
  readonly frontendServices: FrontendServices | undefined;
  readonly checker: ts.TypeChecker;
  readonly diags: ScrDiagnostic[] = [];
  readonly fnSigsBySymbol = new Map<ts.Symbol, FnSig>();
  /** Immutable callable aliases and compiler-generated adapters. The map
   * is symbol-keyed, so shadowing and cross-module imports keep the same
   * exact binding discipline as globals/functions. */
  readonly staticCallables = new Map<ts.Symbol, StaticCallableProjection>();
  readonly genericFnsBySymbol = new Map<ts.Symbol, GenericFnInfo>();
  /** Object-literal GENERIC methods (`{ m<T>(x: T) {...} }`), interned by
   * their function-like node — instances ride the same monomorphization
   * queue (objLitGenericFnInfoOf). */
  readonly objLitGenericFns = new Map<ts.Node, GenericFnInfo>();
  /** Generic arrow/function-expression INITIALIZERS of never-reassigned
   * bindings (`const f = <T>(x: T) => x`), interned by the function-like
   * node — registered in genericFnsBySymbol under the binding's symbol
   * (and a named function expression's own inner name), so calls and
   * pinned values resolve through genericFnOf exactly like top-level
   * generic function declarations (bindingGenericFnInfoOf). */
  readonly bindingGenericFns = new Map<ts.Node, GenericFnInfo>();
  /** Per-symbol result of the never-reassigned file scan
   * (bindingNeverReassigned — object-literal generic-method receivers). */
  readonly neverReassignedCache = new Map<ts.Symbol, boolean>();
  /** Syntactic writes indexed once per JS scope. Symbol and RHS type
   * checks remain contextual to each binding probe. */
  readonly jsBindingWritesByOwner = new Map<ts.Node, Map<string, ts.BinaryExpression[]>>();
  /** TRAP bindings: declarations whose initializer provably throws before
   * producing a value (its chain roots at an ambient-undefined name —
   * ambientUndefVarRootOf). Module init unwinds at the declaration, so no
   * reference to the binding can ever execute; the statement lowers to the
   * root's throw, no storage exists, and references lower to the same
   * trap shape (never reached — sound whatever the type). */
  readonly trapBindings = new Set<ts.Symbol>();
  /** NULLISH bindings of unmappable (generic-signature) types: `const i:
   * I<A & B> = null as any` — the binding provably holds null/undefined
   * forever (every write's RHS is nullish too), so no storage exists and
   * each READ knows the value. Member reads and method calls through one
   * lower to Node's exact TypeError ("Cannot read properties of null
   * (reading 'fn')"); nullish-to-nullish flows lower to nothing. The map
   * answers which unit the binding holds (the TypeError names it). Null
   * entries cache probed non-qualifiers. */
  readonly nullishBindings = new Map<ts.Symbol, "null" | "undefined" | null>();
  /** DEAD bindings of unmappable types: never READ anywhere in the
   * program, declared with no initializer or a value-only one (a function
   * literal), every write's RHS side-effect-free. Node materializes the
   * value and drops it — zero observable effect — so the declaration and
   * its writes lower to nothing, and no type fence fires for a value the
   * program never consumes. */
  readonly deadBindings = new Set<ts.Symbol>();
  /** IMPLICIT-ANY function-value bindings (npm-static JS — `const knownBy
   * = (cmd) => ...`), by their VariableDeclaration: the registered info,
   * or null for probed non-qualifiers (implicitLocalFnNodeOf). */
  readonly implicitLocalFns = new Map<ts.Node, GenericFnInfo | null>();
  /** Monomorphization worklist: instances queued by call sites, drained in
   * run() (processing an instance body can queue more). */
  readonly instantiationQueue: { info: GenericFnInfo; inst: GenericInstance }[] = [];
  /** The generic instance whose body is lowering now: an instance it requests is one link deeper in its chain. */
  currentGenericInstance: GenericInstance | null = null;
  /** Historical emit rank of the retained declaration/init body currently
   * lowering, and the earliest such owner that demanded each generic
   * instance. Reachability can encounter a later caller first; the minimum
   * rank recovers the old emitter's source-order monomorphization queue. */
  private genericDemandOwner: GenericDemandOwner | null = null;
  private readonly genericDemandRoots: GenericDemandOwner[] = [];
  private readonly genericFunctionDemandOwner = new Map<GenericInstance, GenericDemandOwner>();
  private readonly genericClassDemandOwner = new Map<ClassInfo, GenericDemandOwner>();
  private readonly genericDemandPriority = new Map<GenericInstance, DeclaredOrderPriorityRef>();
  private readonly genericClassDemandPriority = new Map<ClassInfo, DeclaredOrderPriorityRef>();

  private withGenericDemandOwner<T>(
    owner: GenericDemandOwner,
    fn: () => T,
  ): T {
    const previous = this.genericDemandOwner;
    this.genericDemandOwner = owner;
    try {
      return fn();
    } finally {
      this.genericDemandOwner = previous;
    }
  }

  noteGenericInstanceDemand(inst: GenericInstance): void {
    const owner = this.genericDemandOwner;
    owner?.functionDemands.push(inst);
    const ref = this.genericDemandPriority.get(inst) ?? { rank: [4, Number.MAX_SAFE_INTEGER] };
    const currentRank = owner?.priority;
    if (currentRank && (
      currentRank[0] < ref.rank[0]! ||
      (currentRank[0] === ref.rank[0] && currentRank[1] < (ref.rank[1] ?? 0))
    )) {
      ref.rank = currentRank;
    }
    this.genericDemandPriority.set(inst, ref);
  }

  noteGenericClassInstanceDemand(info: ClassInfo): void {
    const owner = this.genericDemandOwner;
    owner?.classDemands.push(info);
    const ref = this.genericClassDemandPriority.get(info) ?? { rank: [4, Number.MAX_SAFE_INTEGER] };
    const currentRank = owner?.priority;
    if (currentRank && (
      currentRank[0] < ref.rank[0]! ||
      (currentRank[0] === ref.rank[0] && currentRank[1] < (ref.rank[1] ?? 0))
    )) {
      ref.rank = currentRank;
    }
    this.genericClassDemandPriority.set(info, ref);
  }

  /** The old emitter lowered all reachable declarations in source order,
   * then every init, before draining generic instances FIFO. Reorder the
   * retained queue from those recorded demands before any generic body
   * lowers, so immediate support decisions see the same shape metadata too. */
  private restoreGenericInstanceOrder(from = 0): void {
    const tail = this.instantiationQueue.slice(from);
    const discoveryOrder = new Map(tail.map((entry, index) => [entry.inst, index] as const));
    tail.sort((left, right) => {
      const a = this.genericDemandPriority.get(left.inst)?.rank;
      const b = this.genericDemandPriority.get(right.inst)?.rank;
      if (a !== undefined && b !== undefined) {
        const phase = a[0]! - b[0]!;
        if (phase !== 0) return phase;
        const order = a[1]! - b[1]!;
        if (order !== 0) return order;
      } else if (a !== undefined) {
        return -1;
      } else if (b !== undefined) {
        return 1;
      }
      return discoveryOrder.get(left.inst)! - discoveryOrder.get(right.inst)!;
    });
    this.instantiationQueue.splice(from, tail.length, ...tail);
  }

  /** The classes in table order. Generic instances are added as bodies demand them, so they keep the slots they hold and
   * fill them in the order of their settled demand ranks. Ported from upstream scriptc 3b5e23361. */
  classesInTableOrder(): ClassInfo[] {
    const all = [...this.classes.values()];
    const slots = all.flatMap((info, index) => (this.genericClassDemandPriority.has(info) ? [index] : []));
    const ranked = slots
      .map((index) => all[index]!)
      .sort((left, right) => {
        const a = this.genericClassDemandPriority.get(left)!.rank;
        const b = this.genericClassDemandPriority.get(right)!.rank;
        return a[0]! - b[0]! || a[1]! - b[1]!;
      });
    slots.forEach((slot, index) => (all[slot] = ranked[index]!));
    return all;
  }

  /** Helpers that every site asking for them shares (shareHelper). */
  private readonly sharedHelpers = new Set<IrFunction>();
  /** Spans that name a declaration, not the site that asked for a shared helper (a fence's member or class, which is
   * the same whichever site builds the helper first): settleSharedHelperLocations keeps them, so the fence receipt and
   * the release gate can say where a fenced member is. */
  readonly declarationSpans = new WeakSet<SrcLoc>();
  private readonly sharedHelperNames = new Set<string>();
  /** Marks a helper, or the lifted helpers of a name, as shared by every site that asks for it. A shared helper is built
   * for whichever site asks first, so once lowering finishes its locations are replaced by one that names no site. */
  shareHelper(helper: IrFunction | string): void {
    if (typeof helper === "string") this.sharedHelperNames.add(helper);
    else this.sharedHelpers.add(helper);
  }
  /** Gives each shared helper the location of the entry file's start: the helpers marked by shareHelper, and those
   * interned by key in the helper tables. */
  private settleSharedHelperLocations(): void {
    const loc: SrcLoc = { file: this.entry.fileName, start: 0, end: 0 };
    const interned = new Set<string>([...this.sharedHelperNames, ...this.classMethodValueHelpers]);
    for (const table of [
      this.arrHofHelpers, this.unionCallHelpers, this.widthHelpers, this.assertHelpers, this.inspectHelpers,
      this.retagHelpers, this.narrowHelpers, this.widthNarrowHelpers, this.downcastHelpers, this.iterDrainHelpers, this.jsinHelpers,
      this.mapHofHelpers, this.setHofHelpers, this.spHofHelpers, this.primitiveCtorFns, this.builtinCallableValueFns,
    ])
      for (const name of table.values()) interned.add(name);
    for (const fn of [...this.liftedFns, ...this.implicitFns]) if (interned.has(fn.name)) this.sharedHelpers.add(fn);
    const seen = new Set<object>();
    const visit = (node: unknown): void => {
      if (typeof node !== "object" || node === null || seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        for (const item of node) visit(item);
        return;
      }
      const record = node as Record<string, unknown>;
      for (const key of Object.keys(record)) {
        if (key === "loc") { if (!this.declarationSpans.has(record[key] as SrcLoc)) record[key] = loc; }
        else if (key !== "type") visit(record[key]);
      }
    };
    for (const fn of this.sharedHelpers) visit(fn);
  }

  private restoreGenericClassInstanceOrder(from = 0): void {
    const tail = this.genericClassInstances.slice(from);
    const discoveryOrder = new Map(tail.map((info, index) => [info, index] as const));
    tail.sort((left, right) => {
      const a = this.genericClassDemandPriority.get(left)?.rank;
      const b = this.genericClassDemandPriority.get(right)?.rank;
      if (a !== undefined && b !== undefined) {
        const phase = a[0]! - b[0]!;
        if (phase !== 0) return phase;
        const order = a[1]! - b[1]!;
        if (order !== 0) return order;
      } else if (a !== undefined) {
        return -1;
      } else if (b !== undefined) {
        return 1;
      }
      return discoveryOrder.get(left)! - discoveryOrder.get(right)!;
    });
    this.genericClassInstances.splice(from, tail.length, ...tail);
  }

  private settleGenericDemandPriorities(): void {
    const functionQueue: GenericInstance[] = [];
    const classQueue: ClassInfo[] = [];
    const seenFunctions = new Set<GenericInstance>();
    const seenClasses = new Set<ClassInfo>();
    const enqueue = (owner: GenericDemandOwner): void => {
      for (const info of owner.classDemands) {
        if (seenClasses.has(info)) continue;
        seenClasses.add(info);
        classQueue.push(info);
      }
      for (const inst of owner.functionDemands) {
        if (seenFunctions.has(inst)) continue;
        seenFunctions.add(inst);
        functionQueue.push(inst);
      }
    };
    for (const root of [...this.genericDemandRoots].sort((a, b) => {
      const left = a.priority!;
      const right = b.priority!;
      return left[0] - right[0] || left[1] - right[1];
    })) enqueue(root);
    let classIndex = 0;
    let functionIndex = 0;
    let order = 0;
    while (classIndex < classQueue.length || functionIndex < functionQueue.length) {
      while (classIndex < classQueue.length) {
        const info = classQueue[classIndex++]!;
        this.genericClassDemandPriority.get(info)!.rank = [4, order++];
        const owner = this.genericClassDemandOwner.get(info);
        if (owner) enqueue(owner);
      }
      while (functionIndex < functionQueue.length) {
        const inst = functionQueue[functionIndex++]!;
        this.genericDemandPriority.get(inst)!.rank = [4, order++];
        const owner = this.genericFunctionDemandOwner.get(inst);
        if (owner) enqueue(owner);
      }
    }
    for (const info of this.genericClassInstances) {
      const ref = this.genericClassDemandPriority.get(info);
      if (ref && ref.rank[1] === Number.MAX_SAFE_INTEGER) ref.rank = [4, order++];
    }
    for (const { inst } of this.instantiationQueue) {
      const ref = this.genericDemandPriority.get(inst);
      if (ref && ref.rank[1] === Number.MAX_SAFE_INTEGER) ref.rank = [4, order++];
    }
  }
  /** Non-null while an instance body lowers: type-parameter symbol →
   * concrete IR type, consulted inside mapType's recursion. */
  typeParamBindings: Map<ts.Symbol, IrType> | null = null;
  localClassInstantiations: { owner: ts.FunctionLikeDeclaration; name: string }[] = [];
  /** The ts-level twin of typeParamBindings, non-null while a CALL-keyed
   * instance body lowers: type-parameter symbol → the bound CHECKER type,
   * consulted where the mapped IrType has already widened away information
   * the body needs — indexed accesses (`T[K]` needs K's literal key) and
   * keyed record reads (`o[k]` where k's type is a literal-bound K). */
  typeParamTsBindings: Map<ts.Symbol, ts.Type> | null = null;
  /** Non-null while an IMPLICIT-ANY instance body lowers (npm-static JS —
   * lower-calls' implicit-monomorphization section): bound param symbol →
   * the call site's checker type, consulted by typeOf for identifier
   * references the checker still types `any`. The implicit twin of
   * typeParamBindings — the checker has no `T` to substitute, so the
   * binding rides the node-type accessor instead of mapType. */
  implicitParamTypes: Map<ts.Symbol, ts.Type> | null = null;
  /** IMPLICIT-ANY instances lowered EAGERLY at first demand (their return
   * types are inferred from the body — the call site needs them settled),
   * collected here for run()'s function list (the liftedFns discipline). */
  readonly implicitFns: IrFunction[] = [];
  /** Specializations whose callers take the untyped instance instead, with the specializations and closures lowered for their
   * bodies (replaced-copies.ts). */
  readonly replacedCopies = new Set<string>();
  /** ALIASED-TYPEOF narrowing (npm-static JS — ms's `var type = typeof
   * val; if (type === 'string') ...`): while a branch such a test proves
   * lowers, the tested operand's symbol maps to the proven ARM's checker
   * type here, and typeOf answers it — the checker only narrows const
   * aliases, so this carries the var/let form the checker cannot.
   * Scoped strictly by narrowingAliases (lowerIf / lowerCondition). */
  readonly aliasNarrowTypes = new Map<ts.Symbol, ts.Type>();
  /** These caches belong to this lowering pass. The program already owns
   * their symbol/node keys; no module-level cache should retain a pass. */
  readonly classSymbolKeys = new Map<ts.Symbol, ClassSymbolKey | null>();
  readonly registeredClassSymbols = new Map<string, ts.Symbol>();
  readonly httpClientFnBindings = new Map<ts.Symbol, HttpClientFnBinding>();
  streamPropMutatedSyms: Set<ts.Symbol> | null = null;
  requestInitPropMutatedSyms: Set<ts.Symbol> | null = null;
  emitterEventTable: Map<string, EventSig> | null = null;
  emitterComputedPatterns: ComputedEventPattern[] = [];
  /** Locals widened beyond the checker's type because an inferred indexed
   * read can be absent at runtime. Bare reads preserve that union until a
   * surrounding JavaScript guard/default consumes it. */
  readonly runtimeOptionalLocals = new RuntimeOptionalLocals();
  /** Bindings kept `T | null` though the checker types them T (an unannotated `const d = rec[k] ?? null`, lowerVarDecl). */
  readonly keptNullLocals = new Set<IrLocal>();
  /** An effectful switch test can change the original binding after the
   * discriminant was captured. A case match narrows the captured value,
   * not that mutable binding; preserve its tagged representation on reads. */
  readonly unstableSwitchBindings = new Set<ts.Symbol>();
  /** Whether a checker narrowing of a mutable member or closure-assigned binding still holds at its use (calls do not reset TypeScript's
   * narrowing). Stale ones read the declared storage or check it. */
  readonly narrowing = new NarrowingStability(this);
  /** Reads of exposed constructor fields kept as their stored union (see lowerFieldRead). */
  readonly rawExposedReads = new WeakSet<IrExpr>();
  /** All storage slots widened for runtime absence, including slots whose
   * current control-flow branch has temporarily narrowed the value. */
  readonly runtimeOptionalStorageLocals = new Set<IrLocal>();
  /** `var` bindings code can read before their first store (var-hoisting.ts): their storage holds undefined until then. */
  readonly earlyReadVars = new Set<ts.Symbol>();
  /** The references of those vars that can run before the first store; the other reads see a stored value and take the checker's narrowed type. */
  readonly earlyReadRefs = new Set<ts.Identifier>();
  /** Module-scope let/const/class bindings code can read before their declaration ran (module-tdz.ts). */
  earlyTdz: EarlyTdz = { lexical: new Set(), classes: new Map(), vars: new Set() };
  /** Globals whose checker-bare type was widened because an indexed read can
   * carry undefined at runtime. Identifier reads keep the union tag so
   * typeof and later boundaries observe the real value. */
  readonly runtimeOptionalGlobals = new Set<IrGlobal>();
  /** Bindings whose unchecked string arithmetic can produce either a number
   * (NaN for an absent read) or a string. Preserve that result union at bare
   * reads instead of applying the checker-bare string narrowing adapter. */
  readonly runtimeOptionalArithmeticLocals = new Set<IrLocal>();
  readonly runtimeOptionalArithmeticGlobals = new Set<IrGlobal>();
  /** Binding symbols whose IR storage type was widened by the indexed-read
   * prepass. This includes explicit annotations: unchecked TS annotations do
   * not prove that an array property read produced a value. */
  readonly runtimeOptionalBindingTypes = new Map<ts.Symbol, IrType>();
  /** Every binding and class-field symbol the indexed-read prepass found
   * assigned a possibly missing value (upstream 0027fa3226): locals and
   * fields declared exactly `T | undefined` keep their stored union where
   * the checker's assignment narrowing would drop the undefined arm. */
  readonly runtimeOptionalAssignedSymbols = new Set<ts.Symbol>();
  /** Untyped JavaScript (untypedPageJs) whose value, or whose function's result, the indexed-read prepass found can be a
   * missing element: the checker's type of it leaves undefined out. */
  untypedMayMiss: (node: ts.Node) => boolean = () => false;
  untypedReturnMayMiss: (decl: ts.SignatureDeclaration) => boolean = () => false;
  /** Generic function, arrow and method declarations whose body can return
   * an indexed read that misses (upstream 56e472a225). Each instance's
   * result admits undefined (genericCallInstance, declaredReturnType). */
  readonly runtimeOptionalGenericReturns = new Set<ts.Node>();
  /** experimentalTsUntyped: the functions and methods that can answer a missing element. */
  missingElementReturns: ReadonlySet<ts.Symbol> = new Set();
  /** Generic calls whose argument at a bare type-parameter slot (`id(xs[i])`
   * into `v: T`) can be a missing element, with the type parameters bound
   * there (upstream 4b5a661921). The call's instance binds each to its type
   * with undefined (genericCallInstance), as a declared function's parameter
   * widens. */
  readonly runtimeOptionalGenericArguments = new Map<ts.CallExpression, Set<ts.Symbol>>();
  /** A generic result widened by runtimeOptionalGenericReturns; an async
   * body's promise stays present and settles with undefined. */
  runtimeOptionalGenericReturnType(decl: ts.Node, mapped: IrType): IrType {
    if (!this.runtimeOptionalGenericReturns.has(decl)) return mapped;
    return mapped.kind === "promise"
      ? { kind: "promise", inner: this.runtimeOptionalType(mapped.inner) }
      : this.runtimeOptionalType(mapped);
  }
  /** Concise callback/lambda returns promoted by the HOF callback prepass;
   * arrows have no declaration symbol to key in fnSigsBySymbol. */
  readonly runtimeOptionalFunctionReturns = new Map<ts.Node, IrType>();
  /** Intrinsic callback slots can supply a destination for fresh return
   * literals, such as a reduce accumulator with recursive union fields. */
  readonly contextualFunctionReturns = new Map<ts.Node, IrType>();
  /** Arithmetic over an unchecked string read can answer either NaN or a
   * string. Bindings and returns use this marker to retain that result union
   * through checker-bare string annotations. */
  readonly runtimeOptionalArithmeticTypes = new Map<ts.Node, IrType>();
  /** Record fields promoted to an undefined-armed union by an indexed-read
   * value. The key is the concrete emitted shape and field name. */
  readonly runtimeOptionalFields = new Set<string>();
  /** The property names the program deletes from untyped values (every `delete` in JavaScript, and in TypeScript a delete
   * whose receiver is `any`), and whether any deletes by computed key (every name): a class field under one of them is
   * an own property only while it was not deleted, so `key in instance` asks the instance (deletableClassField) rather
   * than answering from the declaration. A typed receiver's delete cannot reach a class instance (a record's is the
   * record's; a class's own is refused). Computed once, over every module. */
  private deletedNames: { names: Set<string>; computed: boolean } | null = null;
  mayBeDeletedProperty(name: string): boolean {
    if (this.deletedNames === null) {
      const found = { names: new Set<string>(), computed: false };
      for (const sf of this.moduleOrder) ts.walkPreorder(sf, (node) => {
        if (!ts.isDeleteExpression(node)) return;
        let target = node.expression;
        while (ts.isParenthesizedExpression(target) || ts.isNonNullExpression(target)) target = target.expression;
        if (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) return;
        if (!isJsSourceFile(sf) && !(this.typeOf(target.expression).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))) return;
        if (ts.isPropertyAccessExpression(target)) found.names.add(target.name.text);
        else if (ts.isElementAccessExpression(target)) {
          const key = target.argumentExpression;
          if (ts.isStringLiteralLike(key)) found.names.add(key.text);
          else if (ts.isNumericLiteral(key)) found.names.add(String(Number(key.text)));
          else found.computed = true;
        }
      });
      this.deletedNames = found;
    }
    return this.deletedNames.computed || this.deletedNames.names.has(name);
  }
  /** Callback pattern parameters carry an optional source without making
   * every name destructured from a present source optional. */
  readonly runtimeOptionalPatternTypes = new Map<ts.Node, IrType>();
  readonly runtimeOptionalReduceTypes = new Map<ts.CallExpression, IrType>();
  /** Capture entries and their origin share one mutable box. Normalize each
   * entry to the origin so writes and flow proofs stay synchronized. */
  readonly runtimeOptionalRoots = new Map<IrLocal, IrLocal>();

  runtimeOptionalRootOf(local: IrLocal): IrLocal {
    return this.runtimeOptionalRoots.get(local) ?? local;
  }

  runtimeOptionalBindingType(node: ts.Node): IrType | null;
  runtimeOptionalBindingType(node: ts.Node, fallback: IrType): IrType;
  runtimeOptionalBindingType(node: ts.Node, fallback?: IrType): IrType | null {
    // A JavaScript binding the boundary rule made dyn already holds every value, the missing ones included.
    if (fallback?.kind === "dyn" && (jsTypeIsDescription(node) || tsUntyped() && isUntypedVariable(this, node))) return fallback;
    const patternType = this.runtimeOptionalPatternTypes.get(node);
    if (patternType) return patternType;
    const symbol = ts.isIdentifier(node) ? this.resolveValueSymbol(node) : this.checker.getSymbolAtLocation(node);
    if (!symbol) return fallback ?? null;
    const known = this.runtimeOptionalBindingTypes.get(symbol);
    if (known) return known;
    // A module-scope function alias is collected as a global before the
    // optional-read fixed point settles. Derive its promoted function ABI
    // directly from the aliased declaration as a final read-side hook, so
    // the initializer cannot fall back to a narrowing adapter.
    if (ts.isIdentifier(node) && fallback?.kind === "func") {
      const decl = this.checker.valueDeclarationOf(symbol);
      if (decl && ts.isVariableDeclaration(decl) && !decl.type && !hasJsTypeAnnotation(decl) && decl.initializer) {
        let init: ts.Expression = decl.initializer;
        while (ts.isParenthesizedExpression(init)) init = init.expression;
        if (ts.isIdentifier(init)) {
          const source = this.resolveValueSymbol(init);
          const sig = source ? this.fnSigsBySymbol.get(source) : undefined;
          if (sig) {
            return {
              ...fallback,
              params: sig.params.filter((p) => p.mode !== "dynRest" && p.mode !== "arguments").map((p) => p.type),
              ret: sig.returnType,
            };
          }
        }
      }
    }
    return fallback ?? null;
  }

  runtimeOptionalIdentifierValue(node: ts.Expression): { value: IrExpr; present: IrType; unionId: string } | null {
    if (!ts.isIdentifier(node) || this.chainRecvByNode.has(node)) return null;
    const local = this.resolveLocal(node);
    const symbol = this.resolveValueSymbol(node);
    const storage = local ?? (symbol ? this.globalsBySymbol.get(symbol) : undefined);
    if (!storage || storage.type.kind !== "union" || this.armTag(storage.type.unionId, UNDEFINED_T) < 0) return null;
    const present = this.stripUndefinedArm(storage.type);
    if (isUnitType(present)) return null;
    return { value: varRef(storage.id, storage.type, locOf(node)), present, unionId: storage.type.unionId };
  }

  /** Recover the original optional union when a checked single-arm helper
   * was installed before a strict property consumer could name its member.
   * Recovery covers member reads and storage roots marked by the
   * optional-read analysis, so ordinary assertions keep their generic
   * checked-narrow behavior. */
  runtimeOptionalSourceValue(node: ts.Expression, value: IrExpr): IrExpr | null {
    let origin: ts.Expression = node;
    while (ts.isParenthesizedExpression(origin)) origin = origin.expression;
    let optionalOrigin = ts.isElementAccessExpression(origin) || ts.isPropertyAccessExpression(origin);
    if (ts.isIdentifier(origin)) {
      const local = this.resolveLocal(origin);
      const root = local ? this.runtimeOptionalRootOf(local) : null;
      const global = this.globalOf(origin);
      optionalOrigin =
        (!!root && this.runtimeOptionalStorageLocals.has(root)) ||
        (!!global && (this.isRuntimeOptionalGlobal(global) ||
          (global.type.kind === "union" && this.armTag(global.type.unionId, UNDEFINED_T) >= 0)));
    }
    if (!optionalOrigin) return null;

    // A checked JavaScript indexed read can already be boxed. The checker
    // calls the element present, but that inference is not a runtime guard.
    if (isJsSourceFile(node.getSourceFile()) && value.kind === "dynCheck" && value.value.type.kind === "dyn") return value.value;

    let source = value;
    if (
      value.kind === "call" &&
      this.checkedNarrowHelpers.has(value.callee) &&
      value.args.length === 1 &&
      value.args[0]?.type.kind === "union"
    ) {
      source = value.args[0];
    }
    return source.type.kind === "union" && this.armTag(source.type.unionId, UNDEFINED_T) >= 0
      ? source
      : null;
  }

  /** A strict property or method receiver over an array-derived optional
   * value. Reuse a plain read directly or stabilize an effectful receiver
   * once, throw Node's member-read TypeError for a unit arm, and extract the
   * expected present arm otherwise. */
  runtimeOptionalPropertyReceiver(
    node: ts.Expression,
    value: IrExpr,
    expected: IrType,
    member: string,
  ): IrExpr | null {
    const source = this.runtimeOptionalSourceValue(node, value);
    return source && this.presentReceiver(node, source, expected, member);
  }

  /** The `expected` arm of a receiver that may hold null or undefined, which throw what reading (or writing) `member` of them throws. */
  presentReceiver(node: ts.Expression, source: IrExpr, expected: IrType, member: string, writes = false): IrExpr | null {
    if (source.type.kind !== "union") return null;
    const def = this.unions.get(source.type.unionId);
    const valueTag = this.armTag(source.type.unionId, expected);
    if (
      !def ||
      valueTag < 0 ||
      !def.arms.every((arm) => typeEquals(arm, expected) || isUnitType(arm))
    ) return null;

    const loc = locOf(node);
    const repeatSource = isSafeToRepeat(source);
    const stable = repeatSource ? null : this.declareHiddenLocal("%propertyRecv", source.type);
    const stableRef = (): IrExpr => repeatSource ? source : varRef(stable!.id, source.type, loc);
    let result: IrExpr = {
      kind: "unionNarrow",
      unionId: source.type.unionId,
      tag: valueTag,
      value: stableRef(),
      type: expected,
      loc,
    };
    for (let i = def.arms.length - 1; i >= 0; i--) {
      const arm = def.arms[i];
      if (!arm || !isUnitType(arm)) continue;
      const unit = arm.kind === "nullT" ? "null" : "undefined";
      result = {
        kind: "ternary",
        cond: {
          kind: "unionIsTag",
          unionId: source.type.unionId,
          tag: i,
          negated: false,
          value: stableRef(),
          type: BOOL,
          loc,
        },
        then: nodeThrowExpr(1, "", writes ? `Cannot set properties of ${unit} (setting '${member}')` : `Cannot read properties of ${unit} (reading '${member}')`, expected, loc),
        else_: result,
        type: expected,
        loc,
      };
    }
    if (stable === null) return result;
    return {
      kind: "seqExpr",
      stmts: [{ kind: "varDecl", localId: stable.id, init: source, loc }],
      result,
      type: expected,
      loc,
    };
  }

  runtimeOptionalFieldKey(shapeId: string, field: string): string {
    return `${shapeId}:${field}`;
  }

  isRuntimeOptionalField(shapeId: string, field: string): boolean {
    return this.runtimeOptionalFields.has(this.runtimeOptionalFieldKey(shapeId, field));
  }

  isRuntimeOptionalGlobal(global: IrGlobal): boolean {
    return this.runtimeOptionalGlobals.has(global);
  }

  isRuntimeOptionalArithmeticGlobal(global: IrGlobal): boolean {
    return this.runtimeOptionalArithmeticGlobals.has(global);
  }

  /** The union produced when an unchecked array read reaches a typed slot
   * whose checker type is the corresponding bare arm. */
  /** The record a fresh literal was written as, for one whose fields kept a possible undefined (runtimeOptionalWidening). */
  readonly literalWrittenAs = new WeakMap<IrExpr, IrType>();

  runtimeOptionalWidening(actual: IrType, expected: IrType): IrType | null {
    if (actual.kind !== "union" || this.armTag(actual.unionId, UNDEFINED_T) < 0) return null;
    return typeEquals(this.stripUndefinedArm(actual), expected) ? actual : null;
  }

  runtimeOptionalType(t: IrType): IrType {
    if (t.kind === "union") return this.armTag(t.unionId, UNDEFINED_T) >= 0 ? t : this.withUndefinedArmOf(t) ?? t;
    if (t.kind === "void" || t.kind === "dyn" || t.kind === "jsval" || t.kind === "generator") return t;
    return this.withUndefinedArm(t);
  }

  promoteRuntimeOptionalParameter(node: ts.Node, type: IrType): IrType {
    const widened = this.runtimeOptionalType(type);
    const symbol = this.checker.getSymbolAtLocation(node);
    if (symbol) this.runtimeOptionalBindingTypes.set(symbol, widened);
    return widened;
  }

  promoteRuntimeOptionalFunctionReturn(node: ts.Node, type: IrType): IrType {
    const widened = this.runtimeOptionalType(type);
    this.runtimeOptionalFunctionReturns.set(node, widened);
    return widened;
  }

  runtimeOptionalFunctionReturnType(node: ts.Node, fallback: IrType): IrType {
    return this.runtimeOptionalFunctionReturns.get(node) ?? fallback;
  }

  /** Promote one field of a record storage shape to the value's runtime
   * type. Shapes are immutable by identity, so this interns a sibling shape
   * and records the field as runtime-optional for property-read narrowing. */
  runtimeOptionalRecordField(type: IrType, field: string, fieldType: IrType): IrType {
    if (type.kind !== "record") return type;
    const shape = this.shapes.get(type.shapeId);
    if (!shape) return type;
    const existing = shape.fields.find((f) => f.name === field);
    if (!existing || typeEquals(existing.type, fieldType)) {
      if (existing) this.runtimeOptionalFields.add(this.runtimeOptionalFieldKey(type.shapeId, field));
      return type;
    }
    const shapeId = this.shapes.intern(
      shape.fields.map((f) => ({ name: f.name, type: f.name === field ? fieldType : f.type })),
      shape.tuple === true,
      shape.indexValue,
      shape.declaredOrder,
    );
    this.runtimeOptionalFields.add(this.runtimeOptionalFieldKey(shapeId, field));
    return { kind: "record", shapeId };
  }


  /** Runs `fn` with the given aliased-typeof narrows applied (and restored
   * after) — the branch-scoping primitive. */
  narrowingAliases<T>(narrows: readonly { sym: ts.Symbol; tsArm: ts.Type }[], fn: () => T): T {
    if (narrows.length === 0) return fn();
    const saved = narrows.map((n) => [n.sym, this.aliasNarrowTypes.get(n.sym)] as const);
    for (const n of narrows) this.aliasNarrowTypes.set(n.sym, n.tsArm);
    try {
      return fn();
    } finally {
      for (const [sym, old] of saved) {
        if (old === undefined) this.aliasNarrowTypes.delete(sym);
        else this.aliasNarrowTypes.set(sym, old);
      }
    }
  }
  /** Non-null while an instance body lowers: appended to every diagnostic
   * so a body error names WHICH instantiation triggered it. */
  instantiationContext: string | null = null;
  /** True while re-lowering a base function's 2nd+ instance: the same source
   * statements were already counted for the first instance. */
  suppressStats = false;
  /** Synthetic array-HOF loop functions (map/filter/forEach desugar),
   * interned per method + element/callback-result type: key → fn name. */
  readonly arrHofHelpers = new Map<string, string>();
  /** Per-arm calls through union-typed class receivers, interned by the
   * receiver union, member, completed argument ABI, and result type. */
  readonly unionCallHelpers = new Map<string, string>();
  /** Derived shape metadata that depends on another shape's declaration
   * order. These settle before helper bodies rebuild from that metadata. */
  readonly shapeOrderMetadataFinalizers: (() => void)[] = [];
  /** Settled generic class-rest metadata requires the historical emit
   * fallback so its fence can poison the original statement atomically. */
  requiresHistoricalOrderRelower = false;
  /** Helpers that snapshot shape declaration order into their bodies.
   * Reachability lowers inits before the declarations they discover, so
   * these rebuild after the worklist restores historical shape metadata. */
  readonly shapeOrderHelperFinalizers: (() => void)[] = [];
  /** Emit-override specializations (`%C.emit:<event>` — lower-event-emitter.ts's
   * emit-overrides block): interned names, the drive-loop queue, and the
   * currently-lowering specialization's context (the super-forward
   * interception reads it). */
  readonly emitSpecDone = new Set<string>();
  readonly emitSpecQueue: EmitSpecRequest[] = [];
  emitSpecCtx: EmitSpecCtx | null = null;
  /** Width-coercion helpers (%rec.width.N / %arr.width.N), interned per
   * (from, to) shape pair — see widthCoerce. */
  readonly widthHelpers = new Map<string, string>();
  /** Each name keyedHelperName made, with a second hash of its key. */
  readonly keyedNameKeys = new Map<string, number>();
  /** (fromShape, toShape) pairs whose width plan is being computed — the
   * cycle guard for RECURSIVE shapes (a self-referential record narrowing
   * into a self-referential subset). Re-entering an in-progress pair
   * answers "assume coercible" (the greatest fixed point: every OTHER
   * constraint of the cycle is still checked by the outer call, and the
   * built helper terminates because recordWidthHelper interns its name
   * before building the body, so the recursive reference resolves to the
   * helper itself). */
  private readonly widthPlanning = new Set<string>();

  /** Interned node:assert helpers (deep-equality comparisons keyed by
   * typeKey, throws wrappers keyed by callback type + expected class) —
   * the widthHelpers pattern with its own namespace. */
  readonly assertHelpers = new Map<string, string>();
  /** util.inspect's per-type traversal helpers (%util.insp.N), interned
   * by typeKey — the assertHelpers pattern with its own namespace. */
  readonly inspectHelpers = new Map<string, string>();
  /** Union re-tag helpers (%union.retag.N), interned per (from, to)
   * unionId pair — see unionRetagHelper. */
  readonly retagHelpers = new Map<string, string>();
  /** Copy-only routes depend on the two union contracts and discriminator
   * layouts, without recursive width assumptions or evolving class members. */
  private readonly copyRetagHelpers = new Map<string, { name: string; shapes: number; unions: number }>();
  private readonly unionLiteralOwners = new Map<string, { owners: Map<string, number> | null; shapes: number; unions: number }>();
  private readonly strippedUndefinedArms = new Map<string, { type: IrType; unions: number }>();
  private readonly addedUndefinedArms = new Map<string, { type: IrType | null; unions: number }>();
  /** dynHoldable / canDynCheckTo answers by typeKey. A fresh query depends only on the type, the record and union tables
   * and the target flags; the tables change meaning only when a recursive placeholder is finalized or retired (their
   * revisions), so the memo is dropped whenever either revision moves. The class dispatchers ask these for the same
   * member types over and over (17 s of a large program's lowering, unmemoized). */
  private readonly dynPredicates = new Map<string, boolean>();
  private dynPredicatesRevision = "";
  private readonly stdlibSymbols = new Map<ts.Symbol, boolean>();
  /** Method adapter names are owned by class-method-values. Looking them
   * up must not scan and retain every unrelated lifted function. */
  readonly classMethodValueHelpers = new Set<string>();
  /** The program makes a Proxy: class tests and method receivers look behind one (class-dynamic-dispatch.ts). */
  proxiesMade = false;
  readonly classMethodValueSelections = new Map<string, import("./class-method-values.js").ClassMethodValueSelection>();
  /** Callee names of every interned coercion helper whose CALL mints a
   * FRESH closure per evaluation (%fn.width.*, %fn.adapt.*,
   * %fnval.spawnres.*). Registered at the mint site — NOT recovered by
   * name-prefix matching — because retained-FFI release identity is the
   * runtime closure pointer: a coercion adapter allocates a different
   * closure at the registration and release sites, so lowerFfiCall must
   * refuse these forms at compile time (SC5003). Any new closure-minting
   * adapter helper MUST add its name here, or the identity guard silently
   * reopens and the mismatch surfaces as a runtime release trap instead. */
  readonly freshClosureAdapters = new Set<string>();
  /** Symbols bound by `const process = globalThis.process` (and the other
   * stdlib-global snapshot spellings): pure alias plumbing — receiver
   * checks resolve through this map (stdlibGlobalNameOf), declarations
   * emit nothing. */
  readonly stdlibGlobalAliases = new Map<ts.Symbol, string>();
  /** CJS export-table ACCESSORS (`module.exports = { get path() {...} }`),
   * lifted lazily as module-level functions and interned per accessor
   * declaration: member reads call the getter (lower-exprs). */
  readonly cjsAccessorFns = new Map<ts.Node, { fnName: string; type: IrType & { kind: "func" } }>();
  readonly narrowHelpers = new Map<string, string>();
  /** Each class's constructor return plan by class name
   * (constructor-returns.ts); null when no return can yield an object. */
  readonly constructorReturnPlans = new Map<string, ConstructorReturnPlan | null>();
  /** `%union.narrow.width` helpers by `${unionId}:${tag}` (widthNarrowHelper). */
  readonly widthNarrowHelpers = new Map<string, string>();
  /** Unions widenReducedReturn produced: only these read through the
   * width-converting extraction (widthNarrowHelper). */
  readonly widenedReturns = new Set<string>();
  /** Checked class downcasts (`base as Sub`), interned per (from, to) pair. */
  readonly downcastHelpers = new Map<string, string>();
  /** Exact members of narrowHelpers produced by narrowedArmHelper. This
   * lets property consumers recognize an earlier checked extraction by
   * provenance instead of relying on its generated-name prefix. */
  private readonly checkedNarrowHelpers = new Set<string>();
  /** Interned `%iter.drain.<n>` helpers (classIteratorDrainCall): one per
   * receiver class — the eager drain of a class iterable's protocol into
   * a fresh element array, behind array/call spreads. */
  readonly iterDrainHelpers = new Map<string, string>();
  /** Island-lift builder helpers (%jsin.rec.N / %jsin.arr.N /
   * %jsin.elems.N), interned per source type — see jsvalLiftExpr. */
  readonly jsinHelpers = new Map<string, string>();
  /** Synthetic Map.forEach loop functions, interned per key/value type +
   * callback arity: key → fn name (see lowerMapForEachCall). */
  readonly mapHofHelpers = new Map<string, string>();
  /** Synthetic Set.forEach loop functions, interned per element type +
   * callback arity/return — Map's pattern. */
  readonly setHofHelpers = new Map<string, string>();
  /** Synthetic URLSearchParams.forEach loop functions, interned per
   * callback arity/return — Map's pattern over the sp index walk. */
  readonly spHofHelpers = new Map<string, string>();
  /** The primitive-constructor VALUES (`String`/`Number`/`Boolean` as
   * bare identifiers — CLI option tables store and compare them): one
   * synthesized coercion function per constructor and typed/dyn ABI,
   * interned here so references under one source-world ABI are the SAME
   * zero-capture closure (see primitiveCtorClosure). */
  readonly primitiveCtorFns = new Map<string, string>();
  /** Builtin-module FUNCTIONS admitted as values by their surface-table
   * entries. The resolved runtime function plus ABI is the identity key,
   * so named imports, namespace reads, CommonJS bindings, and alias chains
   * all reuse one immortal zero-capture closure. */
  readonly builtinCallableValueFns = new Map<string, string>();
  /** Optional-chain lowering state. While a chain body lowers, the guarded
   * receiver NODE reads as a chainRecv (typed by the narrowed arm) instead
   * of re-lowering, its checker type reads non-nullish (typeOf), and the
   * node carrying the ?. token is marked handled so the receiver-typed
   * lowerings stop declining it (chainBlocked). */
  //
  // The entries belong to the function being lowered when they were set (the top of fnStack). A chain's body can lower
  // another copy of the same function, for instance when the function passes itself as an argument of the chained call
  // (`o.f?.(build)` inside `build`) and the reference lowers its body again: that copy sees none of the outer chain's
  // entries, so its own chain over the same nodes lowers as its own.
  readonly chainRecvByNode = new FnScopedNodeMap<IrExpr>(() => this.fnStack[this.fnStack.length - 1]);
  readonly chainNarrowedType = new FnScopedNodeMap<ts.Type>(() => this.fnStack[this.fnStack.length - 1]);
  readonly chainHandled = new FnScopedNodeSet(() => this.fnStack[this.fnStack.length - 1]);
  /** for-of-over-matchAll bindings whose `.index` reads the companion-index
   * array: binding SYMBOL → the hidden number[] of match start indices plus
   * the hidden cursor holding THIS iteration's position (registered while
   * the loop body lowers; the property path serves `m.index` as
   * idxs[cur] — computed only at an actual read, so a drain row is never
   * touched for bodies that ignore it). */
  readonly matchAllIndexBindings = new Map<ts.Symbol, { idxsLocalId: string; curLocalId: string }>();
  /** STORED matchAll drains: `const rows = s.matchAll(re)` lowers through
   * matchAllInto with a hidden companion index array, registered here so a
   * later `for (const m of rows)` in the SAME function serves `m.index`
   * (the ctx guard keeps hidden locals out of closures — a cross-function
   * walk falls back to the plain array walk and the fence). */
  readonly matchAllDrainIndexes = new Map<ts.Symbol, { idxsLocalId: string; ctx: FnCtx }>();
  /** STORED numeric value iterators: `const it = numbers.values()` (and
   * the equivalent `[Symbol.iterator]()` spelling) over number[] or a
   * represented typed array has no first-class IR value, so its statically
   * known protocol state lives in hidden source/cursor/done locals. A
   * later for-of in the SAME function reads and advances them.
   * `doneLocalId` is sticky: once next() observes the end, later source
   * changes do not revive the exhausted iterator, exactly like Node. */
  readonly numericIterators = new Map<
    ts.Symbol,
    { sourceLocalId: string; sourceType: IrType; indexLocalId: string; doneLocalId: string; ctx: FnCtx }
  >();
  /** Keyed by program-wide qualified class name (what IR object types carry). */
  readonly classes = new Map<string, ClassInfo>();
  readonly classBySymbol = new Map<ts.Symbol, ClassInfo>();
  /** Named method slots observed before class collection need a callable
   * ABI and shared prototype descriptors instead of call-site specialization. */
  readonly prototypeMethodAccesses = new Map<string, ts.Node>();
  /** The observed names that are only read through a prototype (`Base.prototype.m.call(this)`, `var f = C.prototype.m`)
   * and that no code anywhere assigns, deletes or defines: their slot is materialized for the read, but nothing can
   * replace or shadow the method, so a call `x.m()` stays a direct one (replaceableMethod). */
  readonly prototypeMethodReadsOnly = new Set<string>();
  /** Whether a method named `name` may be replaced or shadowed at run time: observed, and not only read. */
  replaceableMethod(name: string): boolean {
    return this.prototypeMethodAccesses.has(name) && !this.prototypeMethodReadsOnly.has(name);
  }
  /** Inferred JS methods participating in an override chain keep a vtable
   * ABI instead of call-site specialization. Filled before class collection. */
  readonly virtualJsMethods = new Set<ts.MethodDeclaration>();
  /** Descendant writes must widen the original JS field before collecting
   * any class layout; base and derived instances share its storage ABI. */
  readonly inheritedJsFieldWrites = new Map<ts.ClassDeclaration | ts.ClassExpression, Map<string, ts.Expression[]>>();
  /** JS classes a statement outside the body reassigns a declared static method or accessor of (`C.Parse = fn`):
   * their statics are live constructor properties, so the reassignment is the one every call then reads. */
  readonly reassignedStaticClasses = new Map<ts.ClassDeclaration | ts.ClassExpression, Set<string>>();
  /** Expressions whose value lands in untyped static storage (a class value's own property or its static bag): a
   * function value there is called with JS arity, missing arguments arriving as undefined, so its optional and
   * defaulted parameters need no completed-signature slot. */
  readonly dynStaticSlotValues = new Set<ts.Node>();
  /** Largest fixed argument list below a JS method, discovered before any
   * base vtable signature is collected. Unused checked slots carry undefined. */
  readonly virtualJsMethodArity = new Map<ts.MethodDeclaration, number>();
  readonly checkedVirtualJsMethods = new Set<ts.MethodDeclaration>();
  readonly checkedVirtualJsAccessors = new Set<ts.GetAccessorDeclaration | ts.SetAccessorDeclaration>();
  readonly checkedVirtualJsValueReturns = new Set<ts.MethodDeclaration>();
  /** Those whose chain has an async method and one that answers no promise: the result is untyped (JsAsyncOverrides). */
  readonly untypedAsyncResults = new Set<ts.MethodDeclaration>();
  /** The class whose members are lowering — `super` binds lexically to it
   * (arrows inside methods lower within this window, so they see it too). */
  currentClass: ClassInfo | null = null;
  /** While a method of a class over a page constructor lowers (page-class-base.ts): its `super.name(...)` calls. */
  pageClassSuper: ((call: ts.CallExpression, access: ts.PropertyAccessExpression) => IrExpr) | null = null;
  /** The `#private` fields of classes over page constructors (page-class-base.ts): per class, each field's WeakMap
   * global. */
  readonly pageClassPrivates = new Map<ts.ClassLikeDeclaration, Map<string, string>>();
  /** A class over a built-in collection (Map, Set) was lowered: on the LLVM lane the handle tables hold its instances'
   * program prototypes (handle-properties.ts installs them). */
  pageClassBuiltinBase = false;
  readonly globalsBySymbol = new Map<ts.Symbol, IrGlobal>();
  /** Expando function members (`foo.bar = 12` on a module-level function
   * or callable const): per function symbol, each written member's module
   * global — string keys for spelled/folded names, ts.Symbols for
   * unique-symbol keys (lower-expando.ts). */
  readonly expandoMembers = new Map<ts.Symbol, ExpandoMembers>();
  /** CJS export globals ALSO key by their declaration NODE: the checker
   * hands importers a distinct (late-bound) symbol for `module.exports`
   * property exports — different object, same declaration — so globalOf
   * falls back through the shared node (collectGlobals registers both). */
  readonly globalsByDeclNode = new Map<ts.Node, IrGlobal>();
  readonly globalsList: IrGlobal[] = [];
  /** npm-import init statements (--dynamic), keyed by file AND import
   * declaration: the island.import assignments/side-effect loads for that
   * statement. lowerFileInit splices them into the importing file's %init
   * header at the statement's position — Node evaluates each imported
   * module (island packages included) where the import appears, so an
   * `import "polyfill"` before an `import "./app.js"` runs the package
   * top-level BEFORE app's init, not after. */
  readonly npmInitActions = new Map<ts.SourceFile, Map<ts.Statement, IrStmt[]>>();
  /** Per-file %init header statements that bind a host module's values for a `require` of it (lower-modules.ts
   * collectNestedHostRequires): at module entry, before the file's imports run, whatever its first statement is. */
  readonly hostRequireActions = new Map<ts.SourceFile, IrStmt[]>();
  /** Per-file %init PRELUDE statements for JSON imports: bakeable DATA
   * assignments with no observable evaluation order of their own —
   * prepended by lowerFileInit so the bindings are live before any
   * top-level statement runs. */
  readonly jsonInitActions = new Map<ts.SourceFile, IrStmt[]>();
  /** The embedded npm runtime graph (collectNpmImports), attached to the
   * emitted module. Null without npm imports or without --dynamic. */
  npmEmbedded: IrModule["embedded"] | null = null;
  npmBuiltins: NpmBuiltinUse[] | null = null;
  npmLazyTraps: NpmLazyTrap[] | null = null;
  /** Dynamic `import("literal")` resolutions, keyed
   * `fileName\u0000specifier` (collectDynamicImports fills it during npm
   * collection; lowerDynamicImportCall reads it per site). */
  readonly dynImports = new Map<string, DynamicImportResolution>();
  /** createRequire-require resolutions of BARE npm specifiers, keyed
   * `fileName\u0000specifier` (collectCreateRequires fills it during npm
   * collection under --dynamic — the require-condition entry key plus its
   * embedded format; lowerCreateRequireCall reads it per site; "" marks a
   * failed resolution already reported at collection). */
  readonly createRequireImports = new Map<string, { entryKey: string; format: "esm" | "cjs" | "json" } | "">();
  /** Packages whose import a native page program refused (no engine to run them; collectNpmImports reported it at the
   * import): a use of one of their bindings is refused the same way, not as an unknown binding form. */
  readonly engineRefusedPackages = new Set<string>();
  /** Module → the name of its synthesized namespace-BUILDER function
   * (lowerOwnModuleImport): every `import()` of the same program module
   * shares one builder. */
  readonly dynNsBuilders = new Map<ts.SourceFile, string>();
  /** Parameters forced to the island-handle type (jsval) regardless of
   * their checker type: then-handler params whose settled value is an
   * engine handle (a dynamic import's namespace object) — paramShape's
   * early-out. */
  readonly jsvalParamOverrides = new Set<ts.ParameterDeclaration>();
  readonly checkedCallbackParams = new Set<ts.ParameterDeclaration>();
  /** Inline Promise.then parameters whose contextual type is a builtin
   * module namespace anonymous object. The settled native token is the
   * ABI truth even when the checker type has no stable module symbol. */
  readonly moduleNsParamOverrides = new Map<ts.ParameterDeclaration, IrType & { kind: "moduleNs" }>();
  /** File → qualifier prefix: "" for the entry, "%mI." otherwise. */
  readonly fileTag = new Map<ts.SourceFile, string>();
  /** Program files reached only through type-only imports (never in
   * moduleOrder, so never initialized): their classes are still collected,
   * because a record type here may hold one of their instances. */
  readonly typeOnlyClassFiles: ts.SourceFile[] = [];
  /** The same files on a native page, where their classes are not collected: no instance can exist, so what a program
   * holds under such a type is an object that stands in for one (`{ world } as never`), and the type is a page type. */
  readonly neverRunClassFiles = new Set<ts.SourceFile>();
  /** Embedded fork roots and their private startup ids. */
  readonly forkTargets: readonly ts.SourceFile[];
  readonly forkTargetIdByPath = new Map<string, number>();
  /** node:worker_threads entry roots and their worker.root() ids. */
  readonly workerTargets: readonly ts.SourceFile[];
  /** A worker piece's further page workers (CompileBaseOptions.pageWorkers), in the order of their entry symbols after
   * the entry's own. */
  readonly pageWorkerTargets: readonly ts.SourceFile[];
  readonly workerTargetIdByPath = new Map<string, number>();
  /** Set by any lowering that needs the worker runtime: the module is then
   * emitted with `workers: true` (thread-local module state, the worker
   * entry and the SCR_WORKERS runtime units). */
  usesWorkers = false;
  /** Namespace ModuleBlocks this program lowers, filled by splitFiles:
   * "flattened" — an instantiated namespace whose body joined the file's
   * parts (members resolve statically); "typeOnly" — a skipped
   * non-instantiated one (its only value members are import= aliases,
   * still resolved statically). Ambient blocks never register — their
   * members keep the ReferenceError/fence paths (lower-namespaces.ts). */
  readonly nsBlocks = new Map<ts.Node, "flattened" | "typeOnly">();
  /** File → its %init function name, filled by prepareModuleInits before
   * any body lowers: import headers and inline require statements call
   * dependency inits by these names. */
  readonly initNameOf = new Map<ts.SourceFile, string>();
  /** CommonJS module objects are scalar handles into the runtime registry.
   * IDs are assigned in deterministic module order before any body lowers;
   * the feature gate stays false for programs that never inspect the graph. */
  readonly cjsModuleIdOf = new Map<ts.SourceFile, number>();
  readonly cjsModuleFiles: ts.SourceFile[] = [];
  cjsModuleGraphEnabled = false;
  /** File → the id of its run-once guard global (a bool module global,
   * false at program start). Every non-entry module gets one: its %init
   * may be called from several importers/requirers, and the guard is what
   * makes each call after the first a Node-style cache hit. The entry has
   * none — %main calls it exactly once (a dependency edge back to the
   * entry would be a fenced cycle). */
  readonly moduleGuardOf = new Map<ts.SourceFile, string>();
  /** lower-modules.ts importRetryModules, made on first use. */
  importRetryModules: ReadonlySet<ts.SourceFile> | null = null;
  /** Files whose module evaluation is asynchronous: direct top-level
   * await/for-await modules plus their static ESM importers. Their %init
   * bodies run on fibers and every async dependency edge awaits the
   * dependency promise before the importer body starts. Synchronous files
   * stay synchronous — adding even an already-settled await would insert
   * an observable microtask hop. */
  readonly asyncInitFiles = new Set<ts.SourceFile>();
  /** Async module → its cached evaluation-promise global. The emitted
   * spawn wrapper fills this on first evaluation and returns a retained
   * reference on cache hits, matching Node's one ModuleJob promise per
   * module even across diamonds and concurrent dynamic imports. */
  readonly modulePromiseOf = new Map<ts.SourceFile, string>();
  /** Async import-cycle member → the cycle's deterministic graph
   * representative. Used to recognize internal SCC edges; this is NOT
   * necessarily the runtime evaluation root, because a dynamically-only
   * cycle can first be entered through any member. */
  readonly asyncCycleRepresentativeOf = new Map<ts.SourceFile, ts.SourceFile>();
  /** Async import-cycle member → the shared completion-promise global for
   * its SCC. Every member's spawn wrapper temporarily publishes its own
   * promise while eager recursive evaluation unwinds; the outermost
   * wrapper (the member actually requested first at runtime) writes last
   * and therefore becomes the cycle's evaluation root. Dynamic imports
   * wait on this shared verdict rather than a build-time-selected member. */
  readonly asyncCyclePromiseOf = new Map<ts.SourceFile, string>();
  /** Record-shape interner: canonical (name-sorted) field list → shapeId.
   * Threaded into every mapType call; its `shapes` array becomes
   * IrModule.records. */
  readonly shapes = new ShapeRegistry();
  /** Union interner: canonical (typeKey-sorted) arm list → unionId.
   * Threaded into every mapType call; its `unions` array becomes
   * IrModule.unions. An arm's index in the canonical list is its runtime
   * tag. */
  readonly unions = new UnionRegistry();
  /** Context-free successful type mappings. See TypeMapperCtx.typeMemo. */
  readonly typeMemo = new Map<string, IrType>();
  /** Per-arm dispatch over a union receiver: expression nodes already
   * evaluated into temps (each use answers a fresh read of the temp), and the
   * receiver type a builtin lowering should assume for a node. */
  readonly exprSubstitutions = new Map<ts.Node, () => IrExpr>();
  readonly receiverTypeOverrides = new Map<ts.Node, IrType>();
  /** interfaceClassArms: the flows into structural types the scan found
   * (scanInterfaceArms, before collection), keyed by arms-free shape. */
  interfaceArms: InterfaceArmsTable | null = null;
  /** interfaceClassArms: types whose arms are being resolved (a reference
   * back to one is its recursive union), and resolved answers. */
  private readonly armsBuilding = new Set<ts.Type>();
  private readonly armsMemo = new Map<ts.Type, IrType>();
  /** The recursive-reference types handed out for a type while its arms resolve (rewritten in place if the type turns out to have one arm). */
  private readonly armsRefs = new Map<ts.Type, IrType[]>();
  /** Types whose arms wait on a narrower record still under construction (see resolveInterfaceArms): the references handed out meanwhile. */
  private readonly armsDeferred = new Map<ts.Type, IrType[]>();
  /** interfaceClassArms: union id → the reached shape whose own record arm
   * it keeps (what an object literal of that type builds). */
  readonly armsUnionBase = new Map<string, string>();
  /** Layouts of records that took slots for the optional fields of the types they flow into (noteGainedLayout). */
  private readonly gainedLayouts = new Set<string>();
  private readonly tagLiterals = new TagLiterals(() => this.moduleOrder);
  readonly ambient = ambientDtsPath();
  readonly overridesAmbient = overridesDtsPath();
  readonly fallbackAmbient = fallbackDtsPath();
  /** The one mapType context: registries + hooks, assembled in the
   * constructor (typeParamResolver reads the CURRENT instantiation bindings
   * through `this`, so the same ctx serves generic bodies too). */
  readonly typeCtx: TypeMapperCtx;

  readonly stats: LowerStats = {
    statementsTotal: 0,
    statementsFailed: 0,
    statementsIsland: 0,
    functionsSkipped: 0,
  };

  /** Reachability edge sink: every resolution of
   * a reference to a lowerable body reports its name here — recorded even
   * when the enclosing statement later poisons. */
  onEdge: ((name: string) => void) | null = null;
  /** Set while noting SPECULATIVE edges (bodies a page facade could call,
   * class bridge): a body first reached this way that fails to lower is
   * omitted, its diagnostics becoming runtime fences, until a real edge
   * reaches it. See emitReachable. */
  speculativeEdges = false;
  deferredModuleInitializers: DeferredModuleInitializers | null = null;

  // Stack of function contexts (bottom = the function being declared at
  // top level, top = the innermost nested function currently lowering).
  fnStack: FnCtx[] = [];
  readonly liftedFns: IrFunction[] = [];
  /** Where the helpers' tables and functions stand now (forgetHelpersSince). */
  helperMark(): number[] {
    return [this.liftedFns.length, ...this.helperTables().map((table) => table.size)];
  }
  private helperTables(): ReadonlyArray<Map<string, string>> {
    return [this.arrHofHelpers, this.unionCallHelpers, this.widthHelpers, this.assertHelpers, this.inspectHelpers, this.retagHelpers, this.narrowHelpers, this.widthNarrowHelpers, this.downcastHelpers,
      this.iterDrainHelpers, this.jsinHelpers, this.mapHofHelpers, this.setHofHelpers, this.spHofHelpers];
  }
  /** A helper is named before its body is made, so that it can call itself. Where making it was refused, and the refusal is
   * worked around, the name goes again: the next use would call a function that doesn't exist. */
  forgetHelpersSince([functions, ...sizes]: number[]): void {
    let made: Set<string> | undefined;
    this.helperTables().forEach((table, i) => {
      if (table.size === sizes[i]) return;
      made ??= new Set(this.liftedFns.slice(functions).map((fn) => fn.name));
      let at = 0;
      for (const [key, name] of table) if (at++ >= sizes[i]! && !made.has(name)) table.delete(key);
    });
  }
  /** One Error-method helper belongs to this lowering session. Its cached
   * dispatch revision needs no weak-key identity or process-global state. */
  errorMethodDispatchRevision: string | null = null;
  errorPropertyDispatchRevision: string | null = null;
  /** The lowering unit whose name scopes the closures it lifts (closureName). */
  private closureRoot = "%pre";
  private readonly closureNameCounts = new Map<string, number>();

  /** Runs `fn` with the closures it lifts named under `root`. */
  withClosureRoot<T>(root: string, fn: () => T): T {
    const previous = this.closureRoot;
    this.closureRoot = root;
    try {
      return fn();
    } finally {
      this.closureRoot = previous;
    }
  }

  /** The name of a closure (or optional-chain local, with prefix "chain") lifted for the source at `loc`: `<prefix>.<hash>` of the current
   * lowering unit, the location and `suffix`, then `suffix`. A unit that lifts several for the same location and suffix numbers them in
   * the order it lifts them, so a name depends on its unit, not on which units lowered before it. */
  closureName(loc: SrcLoc, suffix = "", prefix = "%fn"): string {
    const key = `${this.closureRoot}|${stableFileName(loc.file)}:${loc.start}:${loc.end}|${suffix}`;
    const first = keyedHelperName(this, prefix, key);
    const seen = this.closureNameCounts.get(first) ?? 0;
    this.closureNameCounts.set(first, seen + 1);
    return (seen === 0 ? first : keyedHelperName(this, prefix, `${key}|${seen}`)) + suffix;
  }
  readonly preparedClassFactories = new Map<ts.ArrowFunction | ts.FunctionExpression, IrExpr>();
  readonly preparingClassFactories = new Set<ts.ArrowFunction | ts.FunctionExpression>();

  /** Statement lists currently mid-lowering, innermost last: the forward-
   * capture machinery needs to know which later statements of an OPEN list
   * a symbol's declaration sits in, which scope frame list-level declarations
   * register into, and where to insert predeclarations before closures or
   * earlier source statements need them. */
  readonly activeStmtLists: {
    stmts: readonly ts.Statement[];
    index: number;
    ctx: FnCtx;
    frame: Map<ts.Symbol, IrLocal>;
    out: IrStmt[];
    /** The declarators of the variable statement being lowered that are lowered and not yet in `out`. */
    declarators?: IrStmt[] | undefined;
  }[] = [];
  /** Arguments of fs calls that are file URLs (lowerFsUrlPath). */
  readonly fsUrlPaths = new Set<ts.Expression>();
  /** Per-file `var` module globals whose type carries an undefined arm:
   * lowerFileInit assigns them the interned undefined right after the
   * run-once guard — JS hoists module vars to `undefined` at entry, so a
   * function called above the declaration statement reads that, never a
   * NULL slot. Filled by collectGlobals. */
  readonly varGlobalEntryInits = new Map<ts.SourceFile, IrGlobal[]>();

  get ctx(): FnCtx {
    const top = this.fnStack[this.fnStack.length - 1];
    if (!top) throw new InternalCompilerError("lowerer bug: no active function context");
    return top;
  }

  get scopes(): Map<ts.Symbol, IrLocal>[] {
    return this.ctx.scopes;
  }

  /** Names of bodies a prior reachability pass reached; null lowers everything. */
  readonly reachable: ReadonlySet<string> | null;
  /** Reachability computed by this same Lowerer when retained worklist IR
   * is assembled directly. The configured reachable set remains null so
   * demand-driven instance lowering keeps its existing gates. */
  reachableForArtifacts: ReadonlySet<string> | null = null;
  /** Constructors retained by the active worklist. A boxed base receiver
   * can contain any retained descendant, but importing its declaration
   * alone does not make every descendant constructible. */
  private constructedClasses: Set<string> | null = null;
  private readonly virtualEdges = new Map<ClassInfo, Set<string>>();

  classCanBeConstructed(info: ClassInfo): boolean {
    return this.constructedClasses === null || this.constructedClasses.has(info.def.name) ||
      info.genericInstance !== undefined || info.mixinInstance !== undefined;
  }
  /** Coverage remainder mode: the reachability gate inverts (see wantBody)
   * and no module is built. */
  readonly remainder: boolean;
  /** Deferred collection diagnostics (failed signatures/class shapes) by
   * declaration symbol: an unreached declaration must not fail the build,
   * so its diagnostics wait until a reference makes them relevant. */
  readonly deferredDiags = new Map<ts.Symbol, ScrDiagnostic[]>();
  /** Deferred classes by qualified IR name — for flush sites that only
   * know the class name (typed receivers, module class retention). */
  readonly deferredClassByName = new Map<string, ts.Symbol>();
  /** Symbols whose deferred diagnostics THIS pass flushed (handed to the
   * coverage remainder as alreadyFlushed). */
  readonly flushedSymbols = new Set<ts.Symbol>();
  readonly alreadyFlushed: ReadonlySet<ts.Symbol>;
  /** The build's target platform ("win32" | "darwin" | "linux" | ...):
   * selects the platform-keyed builtin surfaces (builtinModuleFnsOf /
   * builtinModuleConstOf in surfaces.ts). */
  readonly targetPlatform: string;
  /** Statements %main runs first, found while the worklist was lowered (buildMain). */
  readonly entryPrelude: IrStmt[] = [];
  /** LowererMode.startupCrash — buildMain opens %main with the throw. */
  readonly startupCrash: StartupCrash | null;
  /** Outbound native bindings by their source-level ambient name. */
  readonly ffiImports: readonly IrFfiImport[];
  readonly libraryCallbacks: boolean;
  readonly ffiManifestCapacity: boolean;
  /** LowererMode.objectUnit: null in an ordinary whole-program build. */
  readonly objectUnit: ObjectUnit | null;
  /** Header mode (an object unit): set while a body another module owns is lowered, only for its signature and the
   * references the object records. Its own edges are not followed, so an object costs its module and the bodies it
   * calls directly, not its import closure (their objects lower them). */
  headerContext = false;
  /** Set while a header constructor lowers: its statements lower too (lowerClassCtor). */
  headerKeepsBody = false;
  /** A header body's stand-in: the signature stays (an object's reference key), the body is a trap no link reaches (the
   * owning module's object defines the function). Its callees, never lowered here, are then not named at all. */
  headerStub(fn: IrFunction): IrFunction {
    return { ...fn, body: [{ kind: "runtimeFence", code: HEADER_PLACEHOLDER_CODE, message: `${fn.name} is defined by its module's object (a header body)`, loc: fn.loc }] };
  }
  /** Generic instances lowered as headers (stubbed), with the lifted closures their header lowering left. */
  readonly stubbedInstances = new Map<GenericInstance, { fn: IrFunction; lifted: IrFunction[] }>();
  /** Generic class instances lowered as headers, by class name and by each member's function name. */
  readonly stubbedClassInstances = new Map<string, { info: ClassInfo; members: IrFunction[]; lifted: IrFunction[] }>();
  /** Header-only instances the object's own code has since asked for: re-lowered in full by the drain loop. */
  readonly instanceUpgrades: { info: GenericFnInfo; inst: GenericInstance }[] = [];
  /** An own-code request of an instance only header bodies asked for: it lowers in full (a stubbed one is re-lowered). */
  ownDemandOf(info: GenericFnInfo, inst: GenericInstance): void {
    inst.headerOnly = false;
    if (this.stubbedInstances.has(inst)) this.instanceUpgrades.push({ info, inst });
  }
  /** The closures a header body lifted (from index `since`) are part of it: stubbed alike. A keyed helper lifted then
   * (`%jsin.union.<hash>`, `%arr.map.<key>`) is interned, shared with every later use including the object's own code,
   * and stays: it is a COMDAT. Only per-site closures (`%fn.<hash>`) are stubbed. */
  stubLiftedSince(since: number): void {
    // In place: lifted functions are also tracked by identity (sharedHelpers).
    for (let i = since; i < this.liftedFns.length; i++) {
      const fn = this.liftedFns[i]!;
      if (fn.name.startsWith("%fn.")) fn.body = this.headerStub(fn).body;
    }
  }
  /** The module an object unit owns: ObjectUnit.module, else the entry. */
  ownModule(): ts.SourceFile {
    const module = this.objectUnit?.module;
    return (module !== undefined ? this.program.getSourceFile(module) : undefined) ?? this.entry;
  }
  /** The own module's symbol tag (`%m<hash>.`). */
  ownTag(): string { return this.fileTag.get(this.ownModule()) ?? ""; }
  /** Object mode lowers other modules as headers (signatures only). Not in a program-mode unit (one lowering of the
   * whole program, partitioned into every module's object), nor with SCRIPTC_OBJECT_FULL_CLOSURE=1 (the A/B: each
   * object lowers its whole program, owning only its module). */
  get objectHeaders(): boolean {
    return this.objectUnit !== null && this.objectUnit.mode !== "program" && process.env["SCRIPTC_OBJECT_FULL_CLOSURE"] !== "1";
  }
  /** Whether `name` (a unit or init) belongs to this object unit's module; always true outside object mode. The program's
   * `%main` belongs to the entry's object. */
  ownsUnit(name: string): boolean {
    if (!this.objectHeaders) return true;
    const tag = this.ownTag();
    if (name === "%main") return this.ownModule() === this.entry;
    return name.startsWith(tag) || name.startsWith(`%${tag}`);
  }
  readonly ffiImportsByName: ReadonlyMap<string, IrFfiImport>;
  /** Non-null after whole-program FFI declaration validation. */
  readonly ffiBindingSymbols: ReadonlyMap<string, ReadonlySet<ts.Symbol>> | null;
  /** Exact specifier mappings and their reverse declaration-file lookup. */
  readonly externalTypes: ReadonlyMap<string, string>;
  readonly externalTypeSpecifiersByFile: ReadonlyMap<string, readonly string[]>;
  /** Symbols a POISONED declaration statement would have bound: the
   * declaration's own diagnostic is already recorded, and no local/global
   * registered, so later references fall through every resolution step —
   * the fallthroughs report the inherited-blocker cascade (SC2004)
   * instead of misattributing the reference. */
  readonly blockedBindings = new Set<ts.Symbol>();
  /** True while collectProgram runs: resolution helpers must not flush
   * deferred diagnostics (collection itself resolves symbols — extends
   * clauses — and collection order must not decide what reports). */
  collecting = false;
  /** Non-null redirects pushDiag into a capture buffer (the deferred
   * collection wrapper). */
  diagSink: ScrDiagnostic[] | null = null;
  /** The capture buffer of a tryLowerExpression whose result the program keeps. A JavaScript function body lowered under it
   * fences its refused statements as it does outside a trial (lowerStmts); dropped, they left a function that did nothing. */
  trialSink: ScrDiagnostic[] | null = null;
  /** Diagnostics converted into runtimeFence statements (JS sources —
   * see lowerStmts): off the build, preserved here so coverage reporting
   * can still name every deferred fence. */
  readonly runtimeFences: ScrDiagnostic[] = [];
  /** --provenance-sources: diagnostics of ELIDED pure-annotated dead
   * consts in fetched source modules (lowerStmts's elision rule) — off
   * the build entirely (the statement lowers to its poisoned bindings and
   * nothing throws), preserved for the coverage report's provenance
   * section. */
  readonly provenanceElided: ScrDiagnostic[] = [];
  /** --provenance-sources: per-file statement attribution (mirrors the
   * stats counters, keyed by fileName) so the coverage report can answer
   * "did the PACKAGE's statements compile static?" per provenance
   * package. Only populated while the registry is active; the remainder
   * pass skips it (attribution describes the build). */
  readonly statsByFile = new Map<string, { total: number; failed: number; island: number }>();

  /** Bumps the per-file attribution counter (no-op unless provenance is
   * active and this is the emit/discovery lane — mirror the CALLER's
   * suppressStats guard, this method only gates remainder). */
  bumpFileStat(file: string, kind: "total" | "failed" | "island"): void {
    if (this.remainder || !provenanceActive()) return;
    let s = this.statsByFile.get(file);
    if (!s) this.statsByFile.set(file, (s = { total: 0, failed: 0, island: 0 }));
    if (kind === "total") s.total += 1;
    else if (kind === "failed") s.failed += 1;
    else s.island += 1;
  }

  constructor(
    readonly program: ts.Program,
    readonly entry: ts.SourceFile,
    readonly moduleOrder: ts.SourceFile[],
    readonly dynamic: boolean,
    mode: LowererMode = {},
  ) {
    this.shapes.canonKey = (t) => this.recursionIdentity(t);
    this.shapes.describe = (t) => this.describeType(t);
    this.unions.describe = (t) => this.describeType(t);
    this.unions.canonKey = (t) => this.unionIdentity(t);
    this.frontendServices = mode.frontendServices;
    this.reachable = mode.reachable ?? null;
    this.remainder = mode.remainder ?? false;
    this.alreadyFlushed = mode.alreadyFlushed ?? new Set();
    this.targetPlatform = mode.targetPlatform ?? process.platform;
    this.startupCrash = mode.startupCrash ?? null;
    this.ffiImports = mode.ffiImports ?? [];
    this.libraryCallbacks = mode.libraryCallbacks ?? false;
    this.ffiManifestCapacity = mode.ffiManifestCapacity ?? false;
    this.objectUnit = mode.objectUnit ?? null;
    this.forkTargets = mode.forkTargets ?? [];
    this.forkTargets.forEach((sf, id) => {
      this.forkTargetIdByPath.set(tsgoPath(resolve(sf.fileName)), id);
    });
    this.pageWorkerTargets = pageWorkerRoots().map((file) => {
      const source = program.getSourceFile(file);
      if (source === undefined) throw new Error(`the page worker ${file} is not in the program`);
      return source;
    });
    this.workerTargets = mode.workerTargets ?? [];
    this.workerTargets.forEach((sf, id) => {
      this.workerTargetIdByPath.set(tsgoPath(resolve(sf.fileName)), id);
    });
    this.ffiImportsByName = new Map(this.ffiImports.map((entry) => [entry.name, entry]));
    this.ffiBindingSymbols = mode.ffiBindingSymbols ?? null;
    this.externalTypes = mode.externalTypes ?? new Map();
    this.externalTypeSpecifiersByFile = mode.externalTypeSpecifiersByFile ??
      directExternalTypeSpecifiersByFile(this.externalTypes);
    this.checker = program.getTypeChecker();
    scopeNumberTaint(this.checker, this.program, [entry, ...moduleOrder.filter((sf) => sf !== entry)]);
    numberTaintScan(this.program, this.checker);
    this.typeCtx = {
      checker: this.checker,
      shapes: this.shapes,
      unions: this.unions,
      classNamer: this.classNamer,
      pageClass: (decl) => isPageClassBase(this, decl),
      resolveTypeParam: this.typeParamResolver,
      resolveTypeParamTs: this.typeParamTsResolver,
      genericClassInstance: (decl, ref, mapArgument) => this.genericClassInstanceType(decl, ref, mapArgument),
      ...(tsUntyped() ? { heldMember: (member: ts.Symbol, type: IrType) => withHeldMember(this, member, type), instancesOf: (decl: ts.ClassLikeDeclaration) => instancesOf(this, decl), hasNoInstances: (decl: ts.ClassLikeDeclaration) => hasNoInstances(this, decl), takesPlainObjects: (decl: ts.ClassLikeDeclaration) => takesPlainObjects(this, decl) } : {}),
      mixinClassInstance: (decl) =>
        this.mixinTypeContext && this.mixinTypeContext.classNode === decl
          ? { kind: "object", className: this.mixinTypeContext.className }
          : null,
      localClassInstance: (decl) => {
        // Computed heritage can close over parameters of its factory.
        // A speculative checker query outside that factory must not lower
        // the extends expression in the caller's lexical scope.
        if (!this.classes.has(this.classNamer(decl)) && !this.collectingExprClasses.has(decl) &&
            decl.heritageClauses?.some((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.some((base) => {
              const expression = base.expression;
              if (ts.isCallExpression(expression)) return true;
              if (ts.isIdentifier(expression) && this.isStdlibGlobal(expression, expression.text)) return false;
              const symbol = this.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(expression) ? expression.name : expression);
              const resolved = symbol && symbol.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
              if (ts.isPropertyAccessExpression(expression) && this.isStdlibGlobal(expression.expression, "globalThis") &&
                  this.builtinErrorInfoOf(resolved)) return false;
              if (resolved && this.classBySymbol.has(resolved)) return false;
              const mapped = this.mapTypeOf(this.typeOf(expression));
              return mapped?.kind !== "classval" || !this.classes.has(mapped.className);
            }))) return null;
        for (let parent: ts.Node | undefined = decl.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
          if (!ts.isFunctionDeclaration(parent) && !ts.isFunctionExpression(parent) &&
              !ts.isArrowFunction(parent) && !ts.isMethodDeclaration(parent)) continue;
          if (this.localClassInstantiations.some((entry) => entry.owner === parent)) break;
          if (parent.typeParameters?.length || (implicitMonoFile(parent.getSourceFile()) && implicitAnyParamSymbolsOf(this, parent))) return null;
        }
        const className = this.classNamer(decl);
        if (!this.collectingExprClasses.has(decl)) this.lowerClassExpressionInfo(decl);
        return { kind: "object", className };
      },
      mixinIntersectionInstance: (widened) => mixinIntersectionInstanceType(this, widened),
      isStdlibFile: this.isStdlibFile,
      armsFor: (type, raw) => this.resolveInterfaceArms(type, raw),
      extraRecordFields: (type) => {
        const table = this.interfaceArms;
        const key = table ? interfaceArmsKey(table, type, this.typeParamTsResolver) : null;
        return key ? table!.extraFields.get(key) ?? [] : [];
      },
      noteGainedLayout: (layout) => this.gainedLayouts.add(layout),
      armsBuildingHas: (type) => this.armsBuilding.has(type),
      noteArmsUnion: (unionId, shapeId) => this.armsUnionBase.set(unionId, shapeId),
      armsBaseOf: (unionId) => this.armsUnionBase.get(unionId),
      isNpmFile: this.isNpmFile,
      isExternalTypeFile: (sf) =>
        this.externalTypeSpecifiersByFile.has(tsgoPath(resolve(sf.fileName))),
      dynamic: this.dynamic,
      typeMemo: this.typeMemo,
      canMemoizeType: () =>
        this.typeParamBindings === null &&
        this.typeParamTsBindings === null &&
        this.mixinTypeContext === null,
      canMemoizeContextFree: () => this.mixinTypeContext === null,
      // fileTag is filled just below; the hook is only ever CALLED during
      // lowering, long after the constructor completes.
      isProgramFile: (sf) => this.fileTag.has(sf),
      neverRuns: (sf) => this.neverRunClassFiles.has(sf),
      moduleNamespaceId: (type) => this.moduleNamespaceIdOfType(type),
    };
    // Modules reachable only through literal import() joined
    // moduleOrder BEFORE any pass constructed — lowerToIr runs
    // appendDynamicImportModules once on the shared array (a per-pass run
    // here would repeatedly extend the graph and duplicate cycle reports).
    const unit = this.objectUnit;
    this.moduleOrder.forEach((sf, i) => {
      this.fileTag.set(sf, unit ? objectModuleTag(unit, sf.fileName) : sf === entry ? "" : `%m${i}.`);
    });
    if (this.moduleOrder.length === 0) this.fileTag.set(entry, unit ? objectModuleTag(unit, entry.fileName) : "");
    this.collectTypeOnlyClassFiles(entry);
    this.registerBuiltinErrorClasses();
    registerBuiltinEmitterClass(this);
    registerBuiltinStreamClasses(this);
  }

  registerBuiltinErrorClasses(): void {
    return registerBuiltinErrorClasses(this);
  }

  /** The nominal identity of a checker module-namespace type. Program
   * modules use their normalized absolute source name; supported builtins
   * use the lowering tables' canonical bare name. */
  moduleNamespaceIdOfType(type: ts.Type): string | null {
    let sym = type.getSymbol();
    if (!sym) return null;
    if (sym.flags & ts.SymbolFlags.Alias) sym = this.checker.getAliasedSymbol(sym);
    for (const decl of this.checker.declarationsOf(sym)) {
      if (
        ts.isSourceFile(decl) && !decl.isDeclarationFile &&
        !decl.fileName.endsWith(".cts") && !isCjsJsFile(decl, this.program) &&
        this.moduleOrder.includes(decl)
      ) {
        return `file:${tsgoPath(resolve(decl.fileName))}`;
      }
      if (ts.isModuleDeclaration(decl) && ts.isStringLiteral(decl.name)) {
        const builtin = canonicalBuiltinModule(decl.name.text);
        if (builtin !== null) return `builtin:${builtin}`;
      }
    }
    return null;
  }

  /** Walks every import specifier (type-only ones included, and `import("m")`
   * types) from the evaluated modules; files reached only that way are
   * tagged and recorded in typeOnlyClassFiles when they declare classes. */
  private collectTypeOnlyClassFiles(entry: ts.SourceFile): void {
    const evaluated = new Set(this.moduleOrder.length > 0 ? this.moduleOrder : [entry]);
    const seen = new Set<ts.SourceFile>(evaluated);
    const queue = [...evaluated];
    const specifiersOf = (sf: ts.SourceFile): string[] => {
      const out: string[] = [];
      for (const stmt of sf.statements) {
        if ((ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
          out.push(stmt.moduleSpecifier.text);
        }
      }
      ts.walkPreorder(sf, (node) => {
        if (node.kind === ts.SyntaxKind.ImportType) {
          const arg = (node as ts.ImportTypeNode).argument;
          if (arg && ts.isLiteralTypeNode(arg) && ts.isStringLiteral(arg.literal)) out.push(arg.literal.text);
        }
      });
      return out;
    };
    while (queue.length > 0) {
      const sf = queue.shift()!;
      for (const spec of specifiersOf(sf)) {
        const dep = resolveImport(this.program, sf, spec);
        if (!dep || seen.has(dep) || dep.isDeclarationFile || dep.fileName.endsWith(".json") || isCjsJsFile(dep, this.program)) continue;
        seen.add(dep);
        queue.push(dep);
        if (dep.statements.some(ts.isClassDeclaration)) {
          if (nativePageWithoutEngine() && !this.objectUnit) {
            this.neverRunClassFiles.add(dep);
            continue;
          }
          // An object names a type-only class file by its module tag: the file's own object (where it is the entry) does.
          this.fileTag.set(dep, this.objectUnit ? objectModuleTag(this.objectUnit, dep.fileName) : `%t${this.typeOnlyClassFiles.length}.`);
          this.typeOnlyClassFiles.push(dep);
        }
      }
    }
  }

  /** A program module's namespace flowing into a record type its exports
   * satisfy (`{ emitter: Emitter }` over a module exporting `emitter`): the
   * record holds the export values. Exact only while those bindings cannot
   * change — a namespace member is a live binding, a record field is not — so
   * every consumed export must be a `const`, a function, or a class
   * declaration; any other binding, an absent export, or a shape the
   * namespace cannot fill declines (the caller reports the mismatch). */
  private moduleNamespaceRecord(expr: IrExpr, expected: IrType & { kind: "record" }): IrExpr | null {
    const shape = this.shapes.get(expected.shapeId);
    if (!shape || shape.tuple || shape.indexValue || shape.fields.length === 0 || shape.fields.some((f) => f.name.startsWith("%"))) return null;
    const source = this.sourceFileOfModuleNamespace(expr.type);
    const moduleSymbol = source ? this.checker.getSymbolAtLocation(source) : undefined;
    if (!moduleSymbol) return null;
    const exports = new Map<string, ts.Symbol>();
    for (const candidate of this.checker.getExportsOfModule(moduleSymbol)) exports.set(candidate.name, candidate);
    const reads: { name: string; declared: ts.Identifier; type: IrType }[] = [];
    for (const field of shape.fields) {
      const exported = exports.get(field.name);
      const target = exported && exported.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(exported) : exported;
      const declaration = target ? this.checker.valueDeclarationOf(target) : undefined;
      if (!declaration || !declaration.name || !ts.isIdentifier(declaration.name)) return null;
      const immutable = ts.isVariableDeclaration(declaration)
        ? (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0
        : ts.isFunctionDeclaration(declaration) || ts.isClassDeclaration(declaration);
      if (!immutable) return null;
      reads.push({ name: field.name, declared: declaration.name, type: field.type });
    }
    const loc = expr.loc;
    const fields = reads.map((read) => ({ name: read.name, value: this.coerceToExpected(this.lowerExpr(read.declared), read.type) }));
    const literal: IrExpr = { kind: "recordLit", fields, type: expected, loc };
    return expr.kind === "moduleNsRef" ? literal
      : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc }], result: literal, type: expected, loc };
  }

  private moduleNamespacePromiseAdapter(from: IrType & { kind: "promise" }, to: IrType & { kind: "promise" }): string | null {
    const ns = from.inner, record = to.inner;
    if (ns.kind !== "moduleNs" || record.kind !== "record") return null;
    const key = `nsRecord:${ns.moduleId}:${record.shapeId}`;
    const existing = this.unionCallHelpers.get(key);
    if (existing) return existing;
    const loc = { file: this.entry.fileName, start: 0, end: 0 } as SrcLoc;
    const probe = this.moduleNamespaceRecord({ kind: "moduleNsRef", moduleId: ns.moduleId, type: ns, loc }, record);
    if (!probe) return null;
    const name = keyedHelperName(this, "%promise.nsRecord", key);
    this.unionCallHelpers.set(key, name);
    const fnType: IrType & { kind: "func" } = { kind: "func", params: [from], ret: to };
    const ctx = newFnCtx(true, null, fnType, record);
    ctx.isAsync = true;
    this.fnStack.push(ctx);
    try {
      const source: IrExpr = { kind: "varRef", localId: "p.0", type: from, loc };
      const awaited: IrExpr = { kind: "awaitExpr", value: source, type: ns, loc };
      const built = this.moduleNamespaceRecord({ kind: "moduleNsRef", moduleId: ns.moduleId, type: ns, loc }, record)!;
      this.liftedFns.push({
        name,
        params: [{ localId: "p.0", name: "p", type: from }],
        returnType: record,
        locals: [{ id: "p.0", name: "p", type: from, mutable: false }, ...ctx.locals],
        captures: ctx.captures ?? [],
        body: [{ kind: "exprStmt", expr: awaited, loc }, { kind: "return", value: built, loc }],
        async: true,
        loc,
      });
    } finally {
      this.fnStack.pop();
    }
    return name;
  }

  /** A promise of a program module's namespace into a promise untyped code holds (Babylon Lite's `Promise.all([import(
   * "./fragments/local-cubemap-fragment.js"), ...])`, whose entries the checker types `Promise<unknown>`): it settles
   * with the module's namespace object (moduleNamespaceObject), as JavaScript's import() does. Null when the namespace
   * has no object. */
  private moduleNamespacePromiseObject(from: IrType & { kind: "promise" }): string | null {
    const ns = from.inner;
    if (ns.kind !== "moduleNs") return null;
    const key = `nsObjectPromise:${ns.moduleId}`;
    const existing = this.unionCallHelpers.get(key);
    if (existing) return existing;
    const builder = this.moduleNamespaceObject(ns);
    if (builder === null) return null;
    const name = keyedHelperName(this, "%promise.nsObject", key);
    this.unionCallHelpers.set(key, name);
    const loc = { file: this.entry.fileName, start: 0, end: 0 } as SrcLoc;
    const to: IrType & { kind: "promise" } = { kind: "promise", inner: DYN };
    const fnType: IrType & { kind: "func" } = { kind: "func", params: [from], ret: to };
    const ctx = newFnCtx(true, null, fnType, DYN);
    ctx.isAsync = true;
    this.fnStack.push(ctx);
    try {
      const source: IrExpr = { kind: "varRef", localId: "p.0", type: from, loc };
      const awaited: IrExpr = { kind: "awaitExpr", value: source, type: ns, loc };
      this.liftedFns.push({
        name,
        params: [{ localId: "p.0", name: "p", type: from }],
        returnType: DYN,
        locals: [{ id: "p.0", name: "p", type: from, mutable: false }, ...ctx.locals],
        captures: ctx.captures ?? [],
        body: [{ kind: "exprStmt", expr: awaited, loc }, { kind: "return", value: { kind: "call", callee: builder, args: [], type: DYN, loc }, loc }],
        async: true,
        loc,
      });
    } finally {
      this.fnStack.pop();
    }
    return name;
  }

  /** A program module's namespace as a value untyped code holds (a dyn or page value): JavaScript's module namespace
   * object, built once per module and kept, so every import of the module gives the same object.
   * - Its prototype is null.
   * - Each export, in code-unit order of the names, is an enumerable, non-configurable accessor whose getter reads the
   *   exporter's live binding, so a read after the exporter reassigns an exported `let` sees the new value.
   * - Symbol.toStringTag is "Module" (not writable, enumerable or configurable).
   * - It is not extensible: a write, an added member or a delete of an export is a TypeError in module code.
   * The exports are accessors where the specification has writable data properties whose writes fail, so
   * Object.getOwnPropertyDescriptor shows a getter; every read, write, delete, key and test above is JavaScript's.
   * The operations are the dyn model's own (`dyn.objCreateNullProto`, `dyn.defineProperty`, `dyn.preventExtensions`),
   * so each model gives the object its semantics: a compiled object under native dyn, a page object under engine dyn.
   * Returns the builder's name, or null when the namespace is not a program module's or an export has no readable
   * binding (the conversion then stays as it was). */
  moduleNamespaceObject(type: IrType & { kind: "moduleNs" }): string | null {
    const key = `nsObject:${type.moduleId}`;
    const existing = this.unionCallHelpers.get(key);
    if (existing) return existing;
    const source = this.sourceFileOfModuleNamespace(type);
    const moduleSymbol = source ? this.checker.getSymbolAtLocation(source) : undefined;
    if (!source || !moduleSymbol) return null;
    // A CommonJS module as a value is its exports object.
    if (browserTarget() && nativeDyn() && isCjsJsFile(source, this.program)) return cjsExportsObject(this, source);
    const loc = { file: source.fileName, start: 0, end: 0 } as SrcLoc;
    // Each export's live read, by name. A namespace re-export (`export * as ns`) reads that module's namespace object;
    // a default expression (`export default <expr>`) its storage; any other binding its declared name.
    const reads: { name: string; read: () => IrExpr }[] = [];
    for (const exported of this.checker.getExportsOfModule(moduleSymbol)) {
      const target = exported.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(exported) : exported;
      if (!(target.flags & ts.SymbolFlags.Value)) continue;
      const stored = this.globalsBySymbol.get(exported) ?? this.globalsBySymbol.get(target);
      const nested = target.flags & ts.SymbolFlags.ValueModule
        ? this.checker.declarationsOf(target).find((d): d is ts.SourceFile => ts.isSourceFile(d) && !d.isDeclarationFile)
        : undefined;
      const declaration = this.checker.valueDeclarationOf(target);
      if (nested) {
        const nestedType = this.moduleNamespaceTypeOf(nested);
        if (this.sourceFileOfModuleNamespace(nestedType) === null) return null;
        reads.push({ name: exported.name, read: () => ({ kind: "moduleNsRef", moduleId: nestedType.moduleId, type: nestedType, loc }) });
      } else if (stored) {
        reads.push({ name: exported.name, read: () => ({ kind: "varRef", localId: stored.id, type: stored.type, loc }) });
      } else if (declaration?.name && ts.isIdentifier(declaration.name)) {
        const declared = declaration.name;
        reads.push({ name: exported.name, read: () => this.lowerExpr(declared) });
      } else {
        return null;
      }
    }
    reads.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const name = keyedHelperName(this, "%ns.object", key);
    // Registered before the getters are lowered: a getter that reads this module's own namespace finds it.
    this.unionCallHelpers.set(key, name);
    const cacheId = `${name.replace(/^%/, "%g.")}.value`, readyId = `${name.replace(/^%/, "%g.")}.ready`;
    this.globalsList.push({ id: cacheId, name: "%ns.object", type: DYN, mutable: true });
    this.globalsList.push({ id: readyId, name: "%ns.object.ready", type: BOOL, mutable: true });
    const dynOf = (value: IrExpr): IrExpr => ({ kind: "dynFrom", value, type: DYN, loc });
    const str = (value: string): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
    const define = (target: IrExpr, k: IrExpr, fields: { key: string; value: IrExpr }[]): IrStmt => ({ kind: "exprStmt", loc, expr: {
      kind: "libCall", fn: "dyn.defineProperty", type: DYN, loc,
      args: [target, k, { kind: "dynObjLit", fields: fields.map((f) => ({ key: str(f.key), value: f.value })), type: DYN, loc }],
    } });
    const object: IrExpr = { kind: "varRef", localId: "o.0", type: DYN, loc };
    const body: IrStmt[] = [
      { kind: "if", cond: { kind: "varRef", localId: readyId, type: BOOL, loc }, then: [{ kind: "return", value: { kind: "varRef", localId: cacheId, type: DYN, loc }, loc }], else_: null, loc },
      { kind: "varDecl", localId: "o.0", init: { kind: "libCall", fn: "dyn.objCreateNullProto", args: [], type: DYN, loc }, loc },
    ];
    const getterType: IrType & { kind: "func" } = { kind: "func", params: [], ret: DYN };
    for (const [index, entry] of reads.entries()) {
      const getter = `${name}.get${index}`;
      const ctx = newFnCtx(true, null, getterType, DYN);
      this.fnStack.push(ctx);
      try {
        // An export untyped code cannot hold as one value (a generic function: each call site instantiates it) reads as
        // a TypeError naming it; the namespace's other exports keep their getters.
        const savedSink = this.diagSink;
        const captured: ScrDiagnostic[] = [];
        this.diagSink = captured;
        let getterBody: IrStmt[];
        try {
          getterBody = [{ kind: "return", value: this.coerceToExpected(entry.read(), DYN), loc }];
          this.diagSink = savedSink;
          for (const diagnostic of captured) this.pushDiag(diagnostic);
        } catch (error) {
          if (!(error instanceof PoisonError)) throw error;
          const message = `the export '${entry.name}' cannot be read from the module namespace by untyped code (a generic function is instantiated per call: call it where it is imported)`;
          getterBody = [{ kind: "throw", value: { kind: "libCall", fn: "error.new", args: [{ kind: "strLit", value: message, type: STRING, loc }], type: { kind: "object", className: "%TypeError" }, loc }, loc }];
        } finally {
          this.diagSink = savedSink;
        }
        this.liftedFns.push({ name: getter, params: [], returnType: DYN, locals: [...ctx.locals], captures: ctx.captures ?? [], body: getterBody, loc });
      } finally {
        this.fnStack.pop();
      }
      body.push(define(object, dynOf(str(entry.name)), [
        { key: "get", value: dynOf({ kind: "closure", fnName: getter, captures: [], type: getterType, loc }) },
        { key: "enumerable", value: dynOf({ kind: "boolLit", value: true, type: BOOL, loc }) },
      ]));
    }
    body.push(
      define(object, dynOf({ kind: "libCall", fn: "sym.wellKnown", args: [str("toStringTag")], type: { kind: "symbol" }, loc }), [{ key: "value", value: dynOf(str("Module")) }]),
      { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.preventExtensions", args: [object], type: DYN, loc }, loc },
      { kind: "assign", localId: cacheId, value: object, loc },
      { kind: "assign", localId: readyId, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
      { kind: "return", value: object, loc },
    );
    this.liftedFns.push({ name, params: [], returnType: DYN, locals: [{ id: "o.0", name: "o", type: DYN, mutable: false }], captures: [], body, loc });
    return name;
  }

  /** The namespace type of a program module's source file. */
  moduleNamespaceTypeOf(source: ts.SourceFile): IrType & { kind: "moduleNs" } {
    return { kind: "moduleNs", moduleId: `file:${tsgoPath(resolve(source.fileName))}` };
  }

  sourceFileOfModuleNamespace(type: IrType): ts.SourceFile | null {
    if (type.kind !== "moduleNs" || !type.moduleId.startsWith("file:")) return null;
    const path = type.moduleId.slice("file:".length);
    return this.moduleOrder.find((sf) => tsgoPath(resolve(sf.fileName)) === path) ?? null;
  }

  builtinErrorInfoOf(symbol: ts.Symbol | null | undefined): ClassInfo | null {
    return builtinErrorInfoOf(this, symbol);
  }

  builtinEmitterInfoOf(symbol: ts.Symbol | null | undefined): ClassInfo | null {
    return builtinEmitterInfoOf(this, symbol);
  }

  builtinStreamInfoOf(symbol: ts.Symbol | null | undefined): ClassInfo | null {
    return builtinStreamInfoOf(this, symbol);
  }

  /** Program-wide qualified name for a top-level declaration. */
  qualify(sf: ts.SourceFile, name: string): string {
    return `${this.fileTag.get(sf) ?? ""}${name}`;
  }

  /** The IR name mapType gives class instance types — must agree with
   * collectClassShape's registration. Namespace-nested classes carry the
   * namespace path (nsPathPrefix), so `namespace A { export class C }`
   * and a top-level `class C` never collide. Class EXPRESSIONS name by
   * SOURCE POSITION (`%cx<start>.<name>`): deterministic across the
   * builds (no counter can drift between invocations),
   * program-unique through the file qualifier, and collision-free with
   * user identifiers ('%'). */
  readonly classNamer = (decl: ts.ClassLikeDeclaration): string => {
    const name = ts.isClassExpression(decl) || (() => {
      for (let parent: ts.Node | undefined = decl.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
        if (ts.isFunctionLike(parent)) return true;
      }
      return false;
    })()
      ? this.qualify(decl.getSourceFile(), `%cx${decl.getStart()}.${decl.name?.text ?? ""}`)
      : this.qualify(decl.getSourceFile(), nsPathPrefix(decl) + (decl.name ? decl.name.text : "%anon"));
    for (let index = this.localClassInstantiations.length - 1; index >= 0; index--) {
      const entry = this.localClassInstantiations[index]!;
      for (let parent: ts.Node | undefined = decl.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
        if (parent === entry.owner) return `${name}%${entry.name}`;
      }
    }
    return name;
  };

  /** Follows import aliases to the original declaration's symbol. Every
   * value reference resolves through here, so it doubles as the flush
   * point for deferred collection diagnostics: resolving a reference to a
   * broken declaration reports what collection deferred. */
  resolveValueSymbol(ident: ts.Identifier): ts.Symbol | null {
    let symbol = this.checker.getSymbolAtLocation(ident);
    // A shorthand property's NAME resolves to the property symbol; the
    // VALUE binding it reads is the checker's shorthand-value symbol
    // (the option-object parsers lower `{ cwd }` through the identifier).
    if (ident.parent && ts.isShorthandPropertyAssignment(ident.parent) && ident.parent.name === ident) {
      symbol = this.checker.getShorthandAssignmentValueSymbol(ident.parent) ?? symbol;
    }
    // createRequire's return type is intentionally `any`, so tsgo does not
    // make the binding an import alias. When the target replaces
    // module.exports with one represented scalar/function/class value,
    // reconnect the binding to that export symbol explicitly; ordinary
    // identifier/call/new/global paths then apply unchanged.
    const createdWhole = this.createRequireWholeExportSymbolOf(ident);
    if (createdWhole) symbol = createdWhole;
    const createdMember = this.createRequireDestructuredExportSymbolOf(ident);
    if (createdMember) symbol = createdMember;
    // tsgo synthesizes no expando symbol at a CJS MEMBER-EXPORT use site
    // (`common.GREETING` where the exporter attached GREETING with
    // `module.exports.GREETING = ...` — 5.9.3 answered the expando
    // property symbol here), but the exporter's MODULE symbol still
    // carries the member in its exports table; resolve through it so both
    // ends of the export key one symbol identity, like 5.9.3's.
    if (ident.parent && ts.isPropertyAccessExpression(ident.parent) && ident.parent.name === ident) {
      const recv = ident.parent.expression;
      if (ts.isIdentifier(recv) && this.cjsLocalModuleBindingOf(recv)) {
        const dep = this.localModuleBindingDepOf(recv);
        const exported = dep ? this.cjsModuleExportSymbol(dep, ident.text) : undefined;
        // A createRequire call is typed as `any`, so tsgo can manufacture a
        // transient property symbol with no relation to the target module.
        // Prefer the real export-table symbol whenever the receiver is a
        // proven static module binding; ordinary direct require aliases
        // resolve to the same identity.
        if (exported) symbol = exported;
      }
    }
    if (!symbol) return null;
    // Bare references across MERGED-namespace blocks fence here (Node's
    // transform throws ReferenceError where tsc's emit would qualify —
    // lower-namespaces.ts); a no-op for programs without namespaces.
    fenceCrossBlockNsRef(this, ident, symbol);
    if (symbol.flags & ts.SymbolFlags.Alias) {
      // SNAPSHOT aliases own storage keyed by the PRE-alias symbol
      // (`import x = N.y` of a mutable target — collectGlobals): the
      // reference reads the snapshot, never the live target, exactly like
      // Node's emitted `var x = N.y`. Only those aliases register this
      // way; every other alias resolves through to its declaration.
      if (this.globalsBySymbol.has(symbol)) {
        this.flushDeferred(symbol);
        return symbol;
      }
      // DEFAULT-SNAPSHOT storage lives on the EXPORTER'S default alias
      // symbol (`export default someLet` — collectGlobals registers the
      // Node-semantics snapshot there). getAliasedSymbol would resolve
      // PAST it to the live let; walk the default-import hops and stop at
      // the first default symbol carrying storage instead.
      const snap = this.defaultSnapshotSymbolOf(symbol);
      if (snap) {
        this.flushDeferred(snap);
        return snap;
      }
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    // CommonJS export plumbing: a binding that resolved to a PROPERTY of a
    // top-level `module.exports = { ... }` literal (shorthand, or a plain
    // identifier value — renames included) re-resolves to the local
    // declaration the property references. The export table is then pure
    // alias plumbing, exactly like an ESM export list: importers land on
    // the original function/const/class symbols and every existing
    // registry (globals, fn signatures, classes) applies unchanged.
    const cjsValue = this.cjsExportValueSymbol(symbol);
    if (cjsValue) symbol = cjsValue;
    this.flushDeferred(symbol);
    return symbol;
  }

  /** Whether this exact direct call belongs to a manifest-validated native
   * binding. Declaration classification uses this as a probe before normal
   * expression lowering: resolving must not flush deferred diagnostics or
   * trigger the merged-namespace fence just because it is asking ownership.
   * Call lowering remains the authority for every ABI and call-shape
   * diagnostic once this answers true. */
  ownsFfiCall(expr: ts.CallExpression): boolean {
    if (!ts.isIdentifier(expr.expression)) return false;
    const binding = this.ffiImportsByName.get(expr.expression.text);
    if (binding === undefined || this.ffiBindingSymbols === null) return false;
    const validSymbols = this.ffiBindingSymbols.get(binding.name);
    if (validSymbols === undefined) return false;
    const wasCollecting = this.collecting;
    this.collecting = true;
    try {
      const symbol = this.resolveValueSymbol(expr.expression);
      return symbol !== null && validSymbols.has(symbol);
    } finally {
      this.collecting = wasCollecting;
    }
  }

  /** The configured external host module owning an expression's runtime
   * value, or null. Alias chains are followed to their declaration file so
   * direct imports and local re-export facades classify identically. Type
   * references never call this helper and remain ordinary checker input. */
  externalTypeSpecifierOf(expr: ts.Expression): string | null {
    if (this.externalTypes.size === 0) return null;

    let value: ts.Expression = expr;
    while (
      ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value) ||
      ts.isTypeAssertion(value) ||
      ts.isNonNullExpression(value)
    ) {
      value = value.expression;
    }
    if (ts.isCallExpression(value)) {
      if (value.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const spec = value.arguments[0];
        return spec !== undefined && ts.isStringLiteralLike(spec) && this.externalTypes.has(spec.text)
          ? spec.text
          : null;
      }
      if (
        ts.isIdentifier(value.expression) &&
        value.expression.text === "require" &&
        value.arguments.length === 1
      ) {
        const spec = value.arguments[0]!;
        if (ts.isStringLiteralLike(spec) && this.externalTypes.has(spec.text)) return spec.text;
      }
      return this.externalTypeSpecifierOf(value.expression);
    }
    if (ts.isNewExpression(value)) return this.externalTypeSpecifierOf(value.expression);
    if (ts.isTaggedTemplateExpression(value)) {
      return this.externalTypeSpecifierOf(value.tag);
    }
    if (ts.isPropertyAccessExpression(value) || ts.isElementAccessExpression(value)) {
      // Follow the runtime RECEIVER, not the property's declaration: a
      // project-owned record may use an interface declared by the mapped
      // file and remains ordinary static data (`const x: HostType = ...;
      // x.field`). Only a value rooted in the imported module is external.
      const receiver = this.externalTypeSpecifierOf(value.expression);
      if (receiver !== null) return receiver;
      const member = ts.isPropertyAccessExpression(value)
        ? value.name.text
        : value.argumentExpression !== undefined && ts.isStringLiteralLike(value.argumentExpression)
          ? value.argumentExpression.text
          : null;
      return member !== null
        ? this.externalTypeSpecifierOfNamespaceMember(value.expression, member)
        : null;
    }
    if (!ts.isIdentifier(value)) return null;
    return this.externalTypeSpecifierOfSymbol(this.checker.getSymbolAtLocation(value));
  }

  /** The source file a checker-resolved module-specifier node names. The
   * checker path is preferred; resolveImport is the canonical fallback for
   * every project-module spelling. */
  private moduleSourceFileOf(from: ts.SourceFile, spec: ts.StringLiteral): ts.SourceFile | null {
    const moduleSymbol = this.checker.getSymbolAtLocation(spec);
    for (const decl of moduleSymbol ? this.checker.declarationsOf(moduleSymbol) : []) {
      if (ts.isSourceFile(decl)) return decl;
    }
    return resolveImport(this.program, from, spec.text);
  }

  /** Follow one project-module export through the checker's resolved export
   * table, then recover its exact external route where alias declarations
   * retain one. */
  private externalTypeSpecifierOfModuleExport(
    sf: ts.SourceFile,
    exportName: string,
    seenSymbols: Set<ts.Symbol>,
    seenExports: Set<string>,
  ): string | null {
    const exportKey = `${tsgoPath(resolve(sf.fileName))}\0${exportName}`;
    if (seenExports.has(exportKey)) return null;
    seenExports.add(exportKey);
    // Ask the checker which symbol the module ACTUALLY exports under this
    // name. Syntax-only `export *` scanning cannot answer shadowing: a local
    // or explicit export wins over a same-named star export, and a star
    // contributes only names its target really exports. The resolved symbol
    // retains route-aware ExportSpecifier/NamespaceExport declarations for
    // exact mappings, while star exports resolve to the mapped declaration
    // owner through externalTypeSpecifiersByFile.
    const moduleSymbol = this.checker.getSymbolAtLocation(sf);
    const exported = moduleSymbol?.getExports().get(ts.escapeLeadingUnderscores(exportName));
    return this.externalTypeSpecifierOfSymbol(exported, seenSymbols, seenExports);
  }

  private externalTypeSpecifierOfNamespaceMember(expr: ts.Expression, member: string): string | null {
    let value = expr;
    while (
      ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value) ||
      ts.isTypeAssertion(value) ||
      ts.isNonNullExpression(value)
    ) {
      value = value.expression;
    }
    if (!ts.isIdentifier(value)) return null;
    const symbol = this.checker.getSymbolAtLocation(value);
    const namespaceDecl = symbol
      ? this.checker.declarationsOf(symbol).find(ts.isNamespaceImport)
      : undefined;
    if (namespaceDecl === undefined) return null;
    const importDecl = namespaceDecl.parent?.parent;
    if (!ts.isImportDeclaration(importDecl) || !ts.isStringLiteral(importDecl.moduleSpecifier)) return null;
    if (this.externalTypes.has(importDecl.moduleSpecifier.text)) return importDecl.moduleSpecifier.text;
    const dep = this.moduleSourceFileOf(importDecl.getSourceFile(), importDecl.moduleSpecifier);
    return dep !== null && !dep.isDeclarationFile
      ? this.externalTypeSpecifierOfModuleExport(dep, member, new Set(), new Set())
      : null;
  }

  private externalTypeSpecifierOfSymbol(
    symbol: ts.Symbol | undefined,
    seenSymbols: Set<ts.Symbol> = new Set(),
    seenExports: Set<string> = new Set(),
  ): string | null {
    if (symbol === undefined || seenSymbols.has(symbol)) return null;
    seenSymbols.add(symbol);
    const declarations = this.checker.declarationsOf(symbol);

    // Route-aware alias hops run before declaration-file ownership. An
    // exact import must keep the specifier it actually named, rather than
    // inheriting whichever alias happened to register the shared file last.
    for (const decl of declarations) {
      let specNode: ts.Expression | undefined;
      let importedName: string | null = null;
      if (ts.isImportSpecifier(decl)) {
        const importDecl: ts.Node | undefined = decl.parent?.parent?.parent;
        if (ts.isImportDeclaration(importDecl)) specNode = importDecl.moduleSpecifier;
        importedName = (decl.propertyName ?? decl.name).text;
      } else if (ts.isImportClause(decl)) {
        if (ts.isImportDeclaration(decl.parent)) specNode = decl.parent.moduleSpecifier;
        importedName = "default";
      } else if (ts.isNamespaceImport(decl)) {
        const importDecl: ts.Node | undefined = decl.parent?.parent;
        if (ts.isImportDeclaration(importDecl)) specNode = importDecl.moduleSpecifier;
        importedName = null;
      } else if (ts.isExportSpecifier(decl)) {
        const exportDecl: ts.Node | undefined = decl.parent?.parent;
        if (ts.isExportDeclaration(exportDecl)) specNode = exportDecl.moduleSpecifier;
        importedName = (decl.propertyName ?? decl.name).text;
      } else if (ts.isNamespaceExport(decl)) {
        const exportDecl: ts.Node | undefined = decl.parent;
        if (ts.isExportDeclaration(exportDecl)) specNode = exportDecl.moduleSpecifier;
        importedName = "*";
      } else {
        continue;
      }
      if (specNode === undefined || !ts.isStringLiteral(specNode)) continue;
      if (this.externalTypes.has(specNode.text)) return specNode.text;
      // A namespace OBJECT from a project module is not wholly external;
      // property accesses resolve their selected member separately above.
      if (importedName === null) return null;
      const dep = this.moduleSourceFileOf(decl.getSourceFile(), specNode);
      return dep !== null && !dep.isDeclarationFile
        ? this.externalTypeSpecifierOfModuleExport(dep, importedName, seenSymbols, seenExports)
        : null;
    }

    for (const decl of declarations) {
      const owners = this.externalTypeSpecifiersByFile.get(
        tsgoPath(resolve(decl.getSourceFile().fileName)),
      );
      if (owners !== undefined && owners.length > 0) return owners[0]!;
    }
    if ((symbol.flags & ts.SymbolFlags.Alias) === 0) return null;
    return this.externalTypeSpecifierOfSymbol(
      this.checker.getAliasedSymbol(symbol),
      seenSymbols,
      seenExports,
    );
  }

  /** The default-snapshot storage symbol a DEFAULT-import alias chain
   * lands on, or null. A mutable entity-name default (`export default
   * someLet`) registers its Node-semantics snapshot global under the
   * exporter's default ALIAS symbol; the checker's getAliasedSymbol
   * resolves through that symbol to the live let, so this walk follows
   * the default hops syntactically — default import clauses, `{ default
   * as x }` specifiers, `export { default } from` re-exports — and stops
   * at the first default symbol carrying registered storage. Local
   * `export { x as default }` specifiers (no module specifier) are LIVE
   * bindings in Node and fall through to ordinary alias resolution. */
  private defaultSnapshotSymbolOf(alias: ts.Symbol): ts.Symbol | null {
    let sym: ts.Symbol | undefined = alias;
    for (let hop = 0; sym !== undefined && hop < 32; hop++) {
      if (hop > 0 && sym.flags & ts.SymbolFlags.Alias && this.globalsBySymbol.has(sym)) return sym;
      const d = this.checker
        .declarationsOf(sym)
        .find((x) => ts.isImportClause(x) || ts.isImportSpecifier(x) || ts.isExportSpecifier(x));
      let spec: ts.Expression | undefined;
      let name: string | undefined;
      if (d && ts.isImportClause(d) && ts.isImportDeclaration(d.parent)) {
        spec = d.parent.moduleSpecifier;
        name = "default";
      } else if (d && ts.isImportSpecifier(d)) {
        const idecl: ts.Node | undefined = d.parent?.parent?.parent;
        if (ts.isImportDeclaration(idecl)) spec = idecl.moduleSpecifier;
        name = (d.propertyName ?? d.name).text;
      } else if (d && ts.isExportSpecifier(d)) {
        const edecl: ts.Node | undefined = d.parent?.parent;
        if (ts.isExportDeclaration(edecl)) spec = edecl.moduleSpecifier;
        name = (d.propertyName ?? d.name).text;
      }
      if (d === undefined || spec === undefined || !ts.isStringLiteral(spec) || name !== "default") return null;
      const dep = resolveImport(this.program, d.getSourceFile(), spec.text);
      if (!dep) return null;
      sym = defaultExportSymbolOf(this, dep) ?? undefined;
    }
    return null;
  }

  /** A module's CJS export-table member symbol by NAME (the checker's
   * module-symbol exports map — present in tsgo even where no expando
   * property symbol exists at the attachment/use sites). */
  cjsModuleExportSymbol(sf: ts.SourceFile, name: string): ts.Symbol | undefined {
    const moduleSym = this.checker.getSymbolAtLocation(sf);
    const exports = moduleSym?.getExports();
    const direct = exports?.get(ts.escapeLeadingUnderscores(name));
    if (direct) return direct;
    // tsgo represents `module.exports = { ... }` as one `export=` symbol
    // and does not duplicate the object literal's properties into the
    // module export map. Resolve through that root type so createRequire's
    // any-typed namespace can recover the same property symbols an
    // ordinary direct require receives from checker inference.
    const root = exports?.get("export=" as ts.__String);
    return root ? this.checker.getPropertyOfType(this.checker.getTypeOfSymbol(root), name) : undefined;
  }

  /** The local VALUE symbol behind a CJS export-table property symbol —
   * see resolveValueSymbol. Null when `symbol` is not such a property (or
   * the property's value is not a plain identifier reference). */
  private cjsExportValueSymbol(symbol: ts.Symbol): ts.Symbol | null {
    const d = this.checker.declarationsOf(symbol)[0];
    if (!d) return null;
    // MEMBER-form class exports (`exports.C = C` — commander's error.js):
    // alias plumbing exactly like a table entry, so importers land on the
    // class declaration and the class registry applies unchanged (a class
    // VALUE global would fence — builtin-derived classes have no
    // first-class value form). Only CLASS targets re-resolve this way;
    // every other member export keeps its snapshot storage semantics.
    const memberClass = this.cjsMemberExportClassSymbol(d);
    if (memberClass) return memberClass;
    const isShorthand = ts.isShorthandPropertyAssignment(d);
    const isIdentProp = ts.isPropertyAssignment(d) && ts.isIdentifier(d.initializer);
    if (!isShorthand && !isIdentProp) return null;
    if (!ts.isObjectLiteralExpression(d.parent) || !isCjsExportTableLiteral(d.parent)) return null;
    let value = isShorthand
      ? this.checker.getShorthandAssignmentValueSymbol(d)
      : this.checker.getSymbolAtLocation((d as ts.PropertyAssignment).initializer as ts.Identifier);
    if (!value) return null;
    if (value.flags & ts.SymbolFlags.Alias) value = this.checker.getAliasedSymbol(value);
    return value;
  }

  /** The CLASS symbol a member-form CJS export declaration forwards to:
   * `d` (an export property symbol's declaration) sits in a top-level
   * `exports.C = <ident>` / `module.exports.C = <ident>` statement of a
   * JS module, the statement is not discarded by a later table, and the
   * identifier resolves to a class declaration. Null otherwise. */
  cjsMemberExportClassSymbol(d: ts.Node): ts.Symbol | null {
    const assign = ts.isBinaryExpression(d)
      ? d
      : ts.isPropertyAccessExpression(d) && d.parent !== undefined && ts.isBinaryExpression(d.parent)
        ? d.parent
        : null;
    if (!assign || assign.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return null;
    if (!ts.isIdentifier(assign.right)) return null;
    const stmt = assign.parent;
    if (!stmt || !ts.isExpressionStatement(stmt) || !ts.isSourceFile(stmt.parent)) return null;
    if (!isJsSourceFile(stmt.parent)) return null;
    const cjs = cjsExportAssignmentOf(stmt);
    if (cjs?.kind !== "member" || cjs.expr !== assign) return null;
    if (cjsExportDiscardReason(stmt) !== null) return null;
    let value = this.checker.getSymbolAtLocation(assign.right);
    if (!value) return null;
    if (value.flags & ts.SymbolFlags.Alias) value = this.checker.getAliasedSymbol(value);
    const isClass = this.checker
      .declarationsOf(value)
      .some((decl) => ts.isClassDeclaration(decl));
    return isClass ? value : null;
  }

  /** The CommonJS JS module a DEFAULT-import binding's declaration loads
   * (`import d from "./lib.cjs"`), or null: Node's ESM-CJS interop binds
   * the default to module.exports — exactly a require binding — so those
   * bindings ride the CJS namespace machinery below. ESM dependencies
   * (any .ts, ESM-syntax .js/.mjs) answer null and keep the ESM default
   * machinery. */
  private cjsDefaultImportDepOf(clause: ts.ImportClause): ts.SourceFile | null {
    const importDecl = clause.parent;
    if (!ts.isImportDeclaration(importDecl) || !ts.isStringLiteral(importDecl.moduleSpecifier)) {
      return null;
    }
    const spec = importDecl.moduleSpecifier.text;
    // Project aliases/self-references resolve through the same entry point as
    // relative imports; an opted-in --npm-static package is the fallback.
    const dep = resolveImport(this.program, importDecl.getSourceFile(), spec) ??
      npmStaticDepSf7(this.program, importDecl.getSourceFile(), spec);
    if (!dep || !isJsSourceFile(dep) || isNodeEsmFile(dep, this.program)) return null;
    return dep;
  }

  /** The compiled module behind a require-like namespace binding: an
   * ordinary CommonJS require declaration, a canonical createRequire
   * declaration, or an ESM default import of CommonJS. One resolver keeps
   * member-symbol fallback and namespace classification in lockstep. */
  localModuleBindingDepOf(expr: ts.Identifier): ts.SourceFile | null {
    // A shorthand member's own symbol is the property (`{ lib }`): the binding is its value's.
    const sym = expr.parent && ts.isShorthandPropertyAssignment(expr.parent) && expr.parent.name === expr
      ? this.checker.getShorthandAssignmentValueSymbol(expr.parent) : this.checker.getSymbolAtLocation(expr);
    const decls = sym ? this.checker.declarationsOf(sym) : [];
    const decl = decls.find(ts.isImportClause) ?? decls[0];
    if (!decl) return null;
    if (ts.isImportClause(decl)) return this.cjsDefaultImportDepOf(decl);
    if (!ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name) || !decl.initializer) return null;
    const directSpec = requireSpecOf(decl.initializer);
    if (directSpec !== null) {
      const dep = resolveImport(this.program, decl.getSourceFile(), directSpec, "require") ??
        npmStaticDepSf7(this.program, decl.getSourceFile(), directSpec, "require");
      return dep === null ? null : this.reexportedModuleOf(dep);
    }
    return createRequireProgramModuleOf(this, decl.initializer)?.dep ?? null;
  }

  /** The module a CommonJS module's exports ARE: itself, or, for a module whose whole export is
   * `module.exports = require("./impl")` (a NODE_ENV-switched entry once `define` folds its switch), the module it
   * re-exports, followed to the end of the chain. A namespace binding of the first is a namespace over the last's
   * export table. */
  private reexportedModuleOf(sf: ts.SourceFile): ts.SourceFile {
    for (let hops = 0; hops < 8 && isJsSourceFile(sf); hops++) {
      let spec: string | null = null;
      for (const stmt of sf.statements) {
        if (!ts.isExpressionStatement(stmt) || !ts.isBinaryExpression(stmt.expression)) continue;
        const e = stmt.expression;
        if (e.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !isModuleExportsAccess(e.left)) continue;
        let rhs: ts.Expression = e.right;
        while (ts.isParenthesizedExpression(rhs)) rhs = rhs.expression;
        const s = requireSpecOf(rhs);
        if (s === null || spec !== null) return sf; // not a re-export, or more than one whole export
        spec = s;
      }
      if (spec === null) return sf;
      const next = resolveImport(this.program, sf, spec, "require") ?? npmStaticDepSf7(this.program, sf, spec, "require");
      if (next === null || next === sf) return sf;
      sf = next;
    }
    return sf;
  }

  /** The represented single value behind a createRequire binding, or null
   * when the target is a namespace/table module. Collection has already
   * registered executable exports before entry-module uses lower, so the
   * registries are the authority for whether the export= value exists in
   * static storage or callable/class metadata. */
  private createRequireWholeExportSymbolOf(ident: ts.Identifier): ts.Symbol | null {
    const binding = this.checker.getSymbolAtLocation(ident);
    const decl = binding ? this.checker.declarationsOf(binding).find(ts.isVariableDeclaration) : undefined;
    if (!decl || !ts.isIdentifier(decl.name) || !decl.initializer) return null;
    const target = createRequireProgramModuleOf(this, decl.initializer);
    if (target === null) return null;
    const moduleSym = this.checker.getSymbolAtLocation(target.dep);
    let symbol = moduleSym?.getExports().get("export=" as ts.__String);
    if (!symbol) return null;
    const wholeAssignment = this.checker.declarationsOf(symbol).find((d): d is ts.BinaryExpression => {
      if (!ts.isBinaryExpression(d) || !ts.isExpressionStatement(d.parent) || !ts.isSourceFile(d.parent.parent)) return false;
      const exported = cjsExportAssignmentOf(d.parent);
      return exported?.kind === "table" && exported.obj === null && cjsExportDiscardReason(d.parent) === null;
    });
    if (wholeAssignment === undefined) return null;
    let rhs: ts.Expression = wholeAssignment.right;
    while (ts.isParenthesizedExpression(rhs)) rhs = rhs.expression;
    if (ts.isIdentifier(rhs)) {
      const value = this.checker.getSymbolAtLocation(rhs);
      if (value) {
        const resolved = value.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(value) : value;
        return resolved;
      }
    }
    if (symbol.flags & ts.SymbolFlags.Alias) symbol = this.checker.getAliasedSymbol(symbol);
    symbol = this.cjsExportValueSymbol(symbol) ?? symbol;
    return symbol;
  }

  /** The target export behind `const { member: local } = require("...")`
   * through createRequire. The binding is import-style alias plumbing;
   * plain identifiers, renames, and string-literal property names share the
   * target module's real export symbol. */
  private createRequireDestructuredExportSymbolOf(ident: ts.Identifier): ts.Symbol | null {
    const binding = this.checker.getSymbolAtLocation(ident);
    const element = binding ? this.checker.declarationsOf(binding).find(ts.isBindingElement) : undefined;
    if (!element || element.name === undefined || !ts.isIdentifier(element.name) || !ts.isObjectBindingPattern(element.parent)) return null;
    const declaration = element.parent.parent;
    if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) return null;
    const target = createRequireProgramModuleOf(this, declaration.initializer);
    if (target === null) return null;
    const property = element.propertyName;
    const name = property && (ts.isIdentifier(property) || ts.isStringLiteralLike(property))
      ? property.text
      : ident.text;
    return this.cjsModuleExportSymbol(target.dep, name) ?? null;
  }

  /** True when `expr` is an identifier bound by a top-level
   * `const x = require("./local")` of a project module — relative,
   * tsconfig-aliased, or package.json-mediated — or of a bare specifier
   * naming an opted-in --npm-static package (its CJS entry is a program
   * module, so the binding is the same namespace over the same export table), or by a
   * DEFAULT import of a CommonJS JS module (`import d from "./lib.cjs"`:
   * Node binds d to module.exports, the same value require answers).
   * Member accesses on it resolve through the export table (property
   * symbols → resolveValueSymbol); the bare value keeps the
   * namespace-object fence, like ESM namespace imports of builtins. */
  cjsLocalModuleBindingOf(expr: ts.Expression): boolean {
    if (!ts.isIdentifier(expr)) return false;
    const sym = this.checker.getSymbolAtLocation(expr);
    if (this.localModuleBindingDepOf(expr) === null) return false;
    if (this.createRequireWholeExportSymbolOf(expr) !== null) return false;
    // SINGLE-VALUE exporters (`module.exports = Countdown` / `= double` /
    // `= 42`): the requirer's binding IS the exported value, not a
    // namespace over an export table — the alias resolves straight to the
    // class/function/const declaration (or the scalar export= statement)
    // and every ordinary identifier path applies (new, calls, bare value).
    // Exported-const TABLES (a VariableDeclaration whose initializer is
    // the object literal) keep the namespace reading — member accesses
    // resolve through the table's property symbols.
    if (sym && sym.flags & ts.SymbolFlags.Alias) {
      const d = this.checker.declarationsOf(this.checker.getAliasedSymbol(sym))[0];
      if (d && (ts.isClassDeclaration(d) || ts.isFunctionDeclaration(d))) return false;
      if (d && ts.isVariableDeclaration(d)) {
        let init = d.initializer;
        while (init && ts.isParenthesizedExpression(init)) init = init.expression;
        if (!init || !ts.isObjectLiteralExpression(init)) return false;
      }
      // A represented whole export declares AT the `module.exports =`
      // statement itself. Scalar/function/factory-call roots register one
      // snapshot global on that declaration; table/Proxy replacements do
      // not. A binding whose declaration owns such storage is therefore a
      // single VALUE, not a namespace whose members must appear in Node's
      // CJS lexer export table.
      if (d && ts.isBinaryExpression(d)) {
        // A whole-module re-export (`module.exports = require("./impl")`): a namespace over the re-exported module's
        // export table (localModuleBindingDepOf follows it there).
        let rr: ts.Expression = d.right;
        while (ts.isParenthesizedExpression(rr)) rr = rr.expression;
        if (requireSpecOf(rr) !== null) return true;
        if (this.globalsByDeclNode.has(d)) return false;
        let r: ts.Expression = d.right;
        while (ts.isParenthesizedExpression(r)) r = r.expression;
        const scalar =
          ts.isNumericLiteral(r) || ts.isStringLiteral(r) || ts.isNoSubstitutionTemplateLiteral(r) ||
          r.kind === ts.SyntaxKind.TrueKeyword || r.kind === ts.SyntaxKind.FalseKeyword ||
          (ts.isPrefixUnaryExpression(r) && r.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(r.operand));
        if (scalar) return false;
      }
    }
    return true;
  }

  /** Assignment-target resolution: a function local (possibly captured) or
   * a module global. tsc has already rejected writes to consts. */
  resolveWritable(ident: ts.Identifier): IrLocal | null {
    const local = this.resolveLocal(ident);
    if (local?.type.kind === "caught") {
      // tsc admits writes (the binding types as `unknown`), but the
      // snapshot is read-only by design — bind a new local instead.
      this.unsupported("SC1090", ident, "assignments to catch bindings");
    }
    if (local) return local;
    const g = this.globalOf(ident);
    if (g) return g;
    return null;
  }

  fnSigOf(ident: ts.Identifier): FnSig | null {
    const symbol = this.resolveValueSymbol(ident);
    if (!symbol) return null;
    const projection = this.staticCallables.get(symbol);
    return this.fnSigsBySymbol.get(symbol) ??
      (projection?.kind === "declared-function" ? projection.signature : null);
  }

  globalOf(ident: ts.Identifier): IrGlobal | null {
    const symbol = this.resolveValueSymbol(ident);
    if (!symbol) return null;
    const g = this.globalsBySymbol.get(symbol);
    if (g) {
      if (g.type.kind === "func") g.type = this.runtimeOptionalBindingType(ident, g.type);
      return g;
    }
    for (const d of this.checker.declarationsOf(symbol)) {
      const byDecl = this.globalsByDeclNode.get(d);
      if (byDecl) return byDecl;
    }
    return null;
  }

  /** Module-scope let/const/class bindings code can read before their declaration ran (module-tdz.ts): lexical ones get an initialization
   * flag at their global, classes are refused (their uses have no checked form). */
  /** Sloppy-mode JavaScript sources of the program (IrModule.sloppyFiles). */
  sloppyFiles: string[] = [];
  /** The strict regions of the sloppy files (IrModule.sloppyStrictRanges). */
  sloppyStrictRanges: SrcLoc[] = [];
  computeSloppyFiles(parts: FileParts[]): void {
    const sloppy = parts.filter((fp) => !isStrictSourceFile(fp.sf));
    this.sloppyFiles = sloppy.map((fp) => fp.sf.fileName);
    this.sloppyStrictRanges = [];
    const visit = (node: ts.Node): void => {
      // A class body, and a function whose own body opens with the directive: strict code inside a sloppy file (its
      // nested functions with it, which the outer range covers).
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node) ||
          (ts.isFunctionLike(node) && "body" in node && node.body !== undefined && ts.isBlock(node.body as ts.Node) &&
            strictDirective((node.body as ts.Block).statements))) {
        this.sloppyStrictRanges.push(locOf(node));
        return;
      }
      ts.forEachChild(node, visit);
    };
    for (const fp of sloppy) ts.forEachChild(fp.sf, visit);
  }

  analyzeEarlyTdz(parts: FileParts[]): void {
    this.earlyTdz = earlyTdzBindings(this, parts.map((fp) => fp.sf));
  }

  /** Reads of the early module bindings (module-tdz.ts) that computed member names name. A key whose value the lowering takes
   * from its type leaves no read of its own; Node evaluates it where the object literal or class is, so a key read before
   * the binding's declaration ran throws there (module-init-flags.ts checks these reads). */
  earlyKeyReads(names: readonly (ts.Node | undefined)[]): IrStmt[] {
    if (this.earlyTdz.lexical.size === 0 && this.earlyTdz.classes.size === 0) return [];
    const out: IrStmt[] = [];
    for (const name of names) {
      if (name === undefined || !ts.isComputedPropertyName(name)) continue;
      ts.walkPreorder(name.expression, (node) => {
        if (ts.isFunctionLike(node) || ts.isClassExpression(node)) return "skip";
        if (!ts.isIdentifier(node)) return undefined;
        let symbol = this.checker.getSymbolAtLocation(node);
        if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = this.checker.getAliasedSymbol(symbol);
        if (symbol === undefined) return undefined;
        const loc = locOf(node);
        const g = this.earlyTdz.lexical.has(symbol) ? this.globalsBySymbol.get(symbol) : undefined;
        if (g !== undefined) out.push({ kind: "exprStmt", expr: { kind: "varRef", localId: g.id, type: g.type, loc }, loc });
        const info = this.earlyTdz.classes.has(symbol) ? this.classBySymbol.get(symbol) : undefined;
        if (info !== undefined) out.push(initCheck(classInitFlagId(info.def.name), node.text, loc));
        return undefined;
      });
    }
    return out;
  }

  /** `x instanceof K` of a class code can use before its declaration ran: K is read after x, even where the test folds to a
   * constant. */
  readEarlyClassOperand(right: ts.Expression, test: IrExpr): IrExpr {
    if (!ts.isIdentifier(right) || this.earlyTdz.classes.size === 0) return test;
    let symbol = this.checker.getSymbolAtLocation(right);
    if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = this.checker.getAliasedSymbol(symbol);
    const info = symbol !== undefined && this.earlyTdz.classes.has(symbol) ? this.classBySymbol.get(symbol) : undefined;
    if (info === undefined) return test;
    const loc = locOf(right);
    const t = this.declareHiddenLocal("%instanceofResult", BOOL);
    return {
      kind: "seqExpr",
      stmts: [
        { kind: "varDecl", localId: t.id, init: test, loc: test.loc },
        initCheck(classInitFlagId(info.def.name), right.text, loc),
      ],
      result: { kind: "varRef", localId: t.id, type: BOOL, loc: test.loc },
      type: BOOL, loc: test.loc,
    };
  }

  /** The initialization flags of the classes code can use before their declaration ran (module-init-flags.ts). A class
   * without a registered layout has no IR to check: refused. */
  earlyClassFlags(): ClassInitFlag[] {
    const out: ClassInitFlag[] = [];
    for (const [symbol, found] of this.earlyTdz.classes) {
      const info = this.classBySymbol.get(symbol);
      if (info === undefined) {
        this.pushDiag(unsupportedDiag("SC1090", locOf(found.reference),
          `uses of class '${found.name.text}' before its declaration runs (a ReferenceError in Node), for a class without a checked form`,
          "declare the class above the code that can run first"));
        continue;
      }
      out.push({ flagId: classInitFlagId(info.def.name), className: info.def.name, references: earlyClassReferences(this, symbol, this.moduleOrder) });
    }
    return out;
  }

  splitFiles(): FileParts[] {
    return splitFiles(this);
  }

  /** interfaceClassArms: before anything is collected, find the flows of
   * classes and narrower records into structural types, so every record
   * type mapped from here on takes its arms. */
  prepareInterfaceClassArms(parts: FileParts[]): void {
    if (!interfaceClassArmsEnabled() || this.interfaceArms) return;
    // Object units of one program share one scan (a batch compiles them all from one checker program): computed once,
    // like a ThinLTO combined summary. Every object sees the same table, so an interface maps to the same arms in each.
    const memoKey = JSON.stringify([this.entry.fileName, browserTarget(), nativeDyn(), nativeAnyEnabled(), hostHandlesEnabled(), stripSourceSites(), sourcePathPrefixMap(), sourceTextRoot(), [...defines()]]);
    let memos = this.objectUnit ? interfaceArmsByProgram.get(this.program) : undefined;
    if (this.objectUnit && !memos) interfaceArmsByProgram.set(this.program, (memos = new Map()));
    const memo = memos?.get(memoKey);
    this.interfaceArms = memo ?? scanInterfaceArms(this, parts);
    if (memos && !memo) memos.set(memoKey, this.interfaceArms);
    if (process.env.SCRIPTC_DEBUG_ICA) {
      const fieldsOf = (id: string): string => this.interfaceArms!.ctx.shapes.get(id)?.fields.map((f) => f.name).slice(0, 6).join(",") ?? "";
      for (const [shapeId, entry] of this.interfaceArms.entries) {
        console.error(`ICA ${shapeId} {${fieldsOf(shapeId)}}${entry.record ? " +record" : ""} <- ${[
          ...entry.classArms.map((arm) => arm.className), ...entry.genericArms.map((t) => this.checker.typeToString(t)), ...entry.sources.map((id) => `${id}{${fieldsOf(id)}}`)].join(" ")}`);
      }
    }
    this.typeMemo.clear();
    this.armsMemo.clear();
  }

  /** What a record type maps to under interfaceClassArms: the union of the
   * classes and narrower records flowing into it (and its own record when the
   * program builds one), or the raw record when nothing flows in. Each
   * narrower record is mapped here, by the same mapping as everything else;
   * it is an arm only when it can stand in for the type by reference (every
   * shared field reads as this type's field, every field it leaves out is
   * optional here), and otherwise it is copied in and this type keeps its
   * own record. A reference back to the type while its arms resolve (a
   * plugin whose method takes the material) is its recursive union. */
  resolveInterfaceArms(type: ts.Type, raw: IrType & { kind: "record" }): IrType {
    const table = this.interfaceArms;
    if (!table) return raw;
    const marks = table.brands.size > 0 ? table.brands.get(type.getSymbol()!) : undefined;
    if (marks) return marks;
    const named = tsUntyped() && this.typeParamBindings ? this.sameTypeOutside(table, type) : null;
    if (named) return mapType(named, this.typeCtx) ?? raw;
    const finished = this.unions.recursiveUnionFor(type);
    if (finished !== undefined) return this.unions.collapsed.get(finished) ?? { kind: "union", unionId: finished };
    if (this.armsBuilding.has(type)) {
      const ref: IrType = { kind: "union", unionId: this.unions.recursiveRef(type) };
      const refs = this.armsRefs.get(type);
      if (refs) refs.push(ref); else this.armsRefs.set(type, [ref]);
      return ref;
    }
    const memoizable = this.typeCtx.canMemoizeType?.() ?? true;
    const memo = memoizable ? this.armsMemo.get(type) : undefined;
    if (memo) return memo;
    const key = interfaceArmsKey(table, type, this.typeParamTsResolver);
    const entry = key ? table.entries.get(key) : undefined;
    if (isOpenInterface(table, type, entry, this.classNamer, this.checker)) {
      if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-UNTYPED ${this.checker.typeToString(type).slice(0, 100)} ${key} ${entry ? "lacks one" : "no flow"}`);
      return DYN;
    }
    if (!entry) return raw;
    this.armsBuilding.add(type);
    try {
      // A tagged type (`{ type: "ready" }`) takes the classes and records that can have its tag.
      const tags = tagsOfType(type, this.checker);
      const tagged = (source: ts.Type): boolean => tags.length === 0 || fitsTags(source, tags, this.checker);
      const arms: IrType[] = entry.classArms.filter((arm) => {
        const types = tags.length === 0 ? [] : table.classTypesOf(arm.className);
        return types.length === 0 || types.some(tagged);
      });
      // Generic class instantiations: the real class is named by the lowering's
      // own mapping of the checker type (an unbound or unmappable instantiation
      // is no arm).
      for (const generic of entry.genericArms) {
        if (!tagged(generic)) continue;
        const own = isolatedFromContext(() => mapTypeOwn(generic, this.typeCtx));
        if (own?.kind !== "object" || own.className.startsWith("%scan.") || !this.classes.has(own.className)) continue;
        if (!arms.some((arm) => typeEquals(arm, own))) arms.push(own);
      }
      // A subclass of another arm is already covered by it (upcast, virtual
      // dispatch): keep the ancestor only.
      for (let i = arms.length - 1; i >= 0; i--) {
        const arm = arms[i]!;
        if (arm.kind !== "object") continue;
        if (arms.some((other) => other !== arm && other.kind === "object" && this.isSubclassOf(arm.className, other.className))) arms.splice(i, 1);
      }
      let record = entry.record;
      let unfinished: string | null = null;
      for (const source of entry.sources) {
        for (const sourceType of (tags.length === 0 ? table.typesOf.get(source) : [...table.allTypesOf.get(source) ?? []].filter(tagged).slice(0, 16)) ?? []) {
          const own = isolatedFromContext(() => mapTypeOwn(sourceType, this.typeCtx));
          if (own?.kind !== "record") continue;
          // A source whose own mapping is still open (this type is reached from inside one of its fields) has no fields yet:
          // whether it stands in cannot be decided, and deciding "no" would depend on which type the program mapped first.
          if (own.shapeId !== raw.shapeId && this.shapes.isPending(own.shapeId)) { unfinished ??= own.shapeId; continue; }
          if (own.shapeId === raw.shapeId) record = true;
          else if (!this.recordStandsIn(own.shapeId, raw.shapeId)) record = true;
          else if (!arms.some((arm) => typeEquals(arm, own))) arms.push(own);
        }
      }
      if (unfinished !== null) {
        // Answer the type's recursive union now and settle it once that source's mapping closes (its arms are decided on the
        // finished shape, so the answer is the same whatever order the program reaches the two types in).
        const ref: IrType = { kind: "union", unionId: this.unions.recursiveRef(type) };
        const refs = [...(this.armsRefs.get(type) ?? []), ref];
        this.armsDeferred.set(type, refs);
        this.shapes.whenFinalized(unfinished, () => {
          const waiting = this.armsDeferred.get(type);
          if (!waiting) return;
          this.armsDeferred.delete(type);
          this.armsRefs.set(type, waiting);
          try { this.resolveInterfaceArms(type, raw); } finally { this.armsRefs.delete(type); }
        });
        return ref;
      }
      if (arms.length === 0) record = true;
      if (record && !arms.some((arm) => typeEquals(arm, raw))) arms.push(raw);
      sortArmsTotal(arms);
      let answer: IrType;
      if (this.unions.recursivePending(type)) {
        const id = this.unions.finalizeRecursive(type, arms);
        if (arms.length === 1) {
          // Nothing but the record flows into the type: the recursive references handed out while its arms resolved were optimistic. A
          // single-arm union is never a type, so each of them becomes the record in place (every holder shares the reference object).
          const only = arms[0]!;
          for (const ref of this.armsRefs.get(type) ?? []) {
            for (const key of Object.keys(ref)) delete (ref as unknown as Record<string, unknown>)[key];
            Object.assign(ref, only);
          }
          this.unions.retireSingleArm(id, only);
          answer = only;
        } else answer = { kind: "union", unionId: id };
      } else if (arms.length === 1) {
        answer = arms[0]!;
      } else {
        answer = { kind: "union", unionId: this.unions.intern(arms) };
      }
      if (answer.kind === "union" && record) this.armsUnionBase.set(answer.unionId, raw.shapeId);
      if (memoizable) this.armsMemo.set(type, answer);
      return answer;
    } finally {
      this.armsBuilding.delete(type);
      this.armsRefs.delete(type);
    }
  }

  private readonly typesOutside = new Map<ts.Symbol, Map<string, ts.Type>>();
  /** experimentalTsUntyped: inside an instantiation, the type that names the same thing outside it (`Renderer<T>` in a
   * `List<number>` is the `Renderer<number>` its caller passes), so both have the classes that flow into it. */
  private sameTypeOutside(table: InterfaceArmsTable, type: ts.Type): ts.Type | null {
    const symbol = type.getAliasSymbol() ?? type.getSymbol(), identity = symbol && table.typesNaming(symbol).length > 0 ? this.recursionIdentity(type) : undefined;
    if (!symbol || identity === undefined) return null;
    let types = this.typesOutside.get(symbol);
    if (!types) {
      this.typesOutside.set(symbol, (types = new Map()));
      const bindings = this.typeParamBindings, tsBindings = this.typeParamTsBindings;
      this.typeParamBindings = this.typeParamTsBindings = null;
      try {
        for (const outside of table.typesNaming(symbol)) {
          const own = isolatedFromContext(() => this.recursionIdentityOf(outside));
          if (own !== undefined && !types.has(own)) types.set(own, outside);
        }
      } finally {
        this.typeParamBindings = bindings;
        this.typeParamTsBindings = tsBindings;
      }
    }
    const outside = types.get(identity);
    return outside && outside !== type ? outside : null;
  }

  /** A narrower record can stand in for a wider shape by reference when every
   * field it shares reads as the wider field's type (the same type, or arms
   * of it: `string` into `string | undefined`, one builder record into the
   * builders union), and every field it leaves out is optional there. */
  private recordStandsIn(from: string, into: string): boolean {
    const own = this.shapes.get(from)?.fields;
    const wanted = this.shapes.get(into)?.fields;
    if (!own || !wanted) return false;
    const armsOf = (t: IrType): readonly IrType[] => t.kind === "union" ? this.unions.get(t.unionId)?.arms ?? [] : [t];
    const readsAs = (t: IrType, field: IrType): boolean =>
      typeEquals(t, field) || field.kind === "union" && armsOf(t).every((arm) => armsOf(field).some((w) => typeEquals(arm, w)));
    return wanted.every((field) => {
      const mine = own.find((f) => f.name === field.name);
      // A literal's get/set accessor answers for a DATA field (tsc lets a
      // live accessor satisfy it): its getter reads as the field's type and
      // a setter, if any, takes it. Reads and writes dispatch per arm.
      if (!mine && !field.name.startsWith("%")) {
        const getter = own.find((f) => f.name === `%get:${field.name}`)?.type;
        const setter = own.find((f) => f.name === `%set:${field.name}`)?.type;
        if (getter?.kind === "func" && readsAs(getter.ret, field.type) &&
            (setter === undefined || (setter.kind === "func" && setter.params.length === 1 && typeEquals(setter.params[0]!, getter.ret)))) return true;
      }
      if (!mine) return field.type.kind === "dyn" || field.type.kind === "jsval" || armsOf(field.type).some((arm) => arm.kind === "undefinedT");
      return typeEquals(mine.type, field.type) ||
        field.type.kind === "union" && armsOf(mine.type).every((arm) => armsOf(field.type).some((w) => typeEquals(arm, w)));
    });
  }

  collectProgram(parts: FileParts[]): void {
    return collectProgram(this, parts);
  }

  /** Names every file's %init and registers the run-once guard globals
   * (EVERY module, the entry included: an admissible import cycle can
   * close back on the entry, whose init call must be the cache hit Node's
   * revisit is — not a recursion) BEFORE any body lowers: function bodies
   * and init bodies alike may contain require statements that lower to
   * calls of these names. Runs in every pass so the ids are
   * deterministic. */
  prepareModuleInits(parts: FileParts[]): void {
    // An object unit names each init by its module's tag (`%init.<hash>`): another object calls it by that name.
    const unit = this.objectUnit;
    parts.forEach((fp, i) => this.initNameOf.set(fp.sf, unit ? `%init.${objectModuleHash(unit, fp.sf.fileName)}` : `%init.${i}`));
    for (const fp of parts) {
      const rawTag = this.fileTag.get(fp.sf) ?? "";
      const tag = rawTag === "" ? "e." : rawTag.replace(/^%/, "");
      // '%' cannot appear in a user identifier, so the id can never
      // collide with a collected module global of the same file.
      const id = `%g.${tag}%loaded`;
      this.moduleGuardOf.set(fp.sf, id);
      this.globalsList.push({ id, name: "%loaded", type: BOOL, mutable: true });
      if (llvmLaneTarget() && importRetryModules(this).has(fp.sf))
        this.globalsList.push({ id: `${id}%error`, name: "%error", type: CAUGHT, mutable: true }, { id: `${id}%failed`, name: "%failed", type: BOOL, mutable: true });
    }

    // A module is intrinsically async when an await/for-await occurs
    // outside every nested function-like boundary. Then propagate that
    // status backwards through STATIC ESM edges: Node does not start an
    // importer's body until each async dependency has completed. CJS
    // import/require edges deliberately do not propagate — Node refuses
    // require(esm) when the graph contains top-level await, and the call
    // sites below keep that as a named unsupported boundary.
    for (const fp of parts) {
      let found = false;
      ts.walkPreorder(fp.sf, (node) => {
        if (node !== fp.sf && ts.isFunctionLike(node)) return "skip";
        if (
          ts.isAwaitExpression(node) ||
          (ts.isForOfStatement(node) && node.awaitModifier !== undefined)
        ) {
          found = true;
          return "stop";
        }
        return undefined;
      });
      if (found) this.asyncInitFiles.add(fp.sf);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const fp of parts) {
        if (this.asyncInitFiles.has(fp.sf) || !isNodeEsmFile(fp.sf, this.program)) continue;
        if (orderedImportsOf(this.program, fp.sf).some(({ dep }) => dep !== null && this.asyncInitFiles.has(dep))) {
          this.asyncInitFiles.add(fp.sf);
          changed = true;
        }
      }
    }
    for (const fp of parts) {
      if (!this.asyncInitFiles.has(fp.sf)) continue;
      const rawTag = this.fileTag.get(fp.sf) ?? "";
      const tag = rawTag === "" ? "e." : rawTag.replace(/^%/, "");
      const id = `%g.${tag}%initPromise`;
      this.modulePromiseOf.set(fp.sf, id);
      this.globalsList.push({
        id,
        name: "%initPromise",
        type: { kind: "promise", inner: VOID },
        mutable: true,
      });
    }

    const orderIndex = new Map(parts.map((fp, i) => [fp.sf, i] as const));
    const partSet = new Set(parts.map((fp) => fp.sf));
    const staticDeps = (sf: ts.SourceFile): ts.SourceFile[] => {
      const dependencies: ts.SourceFile[] = [];
      for (const { dep } of orderedImportsOf(this.program, sf)) {
        if (dep !== null && dep !== sf && partSet.has(dep)) dependencies.push(dep);
      }
      return dependencies;
    };

    // Tarjan SCCs over the same static graph. The last postorder member is
    // a deterministic COMPONENT representative for internal-edge tests
    // and global naming. The runtime evaluation root can differ: a cycle
    // reached only through import() starts at whichever member is actually
    // requested first, not whichever import() site preflight discovered
    // first. The shared cycle-promise slot below is filled by the emitted
    // spawn wrappers so it records that runtime choice.
    let nextIndex = 0;
    const indexOf = new Map<ts.SourceFile, number>();
    const lowOf = new Map<ts.SourceFile, number>();
    const stack: ts.SourceFile[] = [];
    const onStack = new Set<ts.SourceFile>();
    const visit = (sf: ts.SourceFile): void => {
      const at = nextIndex++;
      indexOf.set(sf, at);
      lowOf.set(sf, at);
      stack.push(sf);
      onStack.add(sf);
      for (const dep of staticDeps(sf)) {
        if (!indexOf.has(dep)) {
          visit(dep);
          lowOf.set(sf, Math.min(lowOf.get(sf)!, lowOf.get(dep)!));
        } else if (onStack.has(dep)) {
          lowOf.set(sf, Math.min(lowOf.get(sf)!, indexOf.get(dep)!));
        }
      }
      if (lowOf.get(sf) !== indexOf.get(sf)) return;
      const component: ts.SourceFile[] = [];
      for (;;) {
        const member = stack.pop()!;
        onStack.delete(member);
        component.push(member);
        if (member === sf) break;
      }
      if (component.length < 2 || !component.some((member) => this.asyncInitFiles.has(member))) return;
      const root = component.reduce((a, b) => orderIndex.get(a)! > orderIndex.get(b)! ? a : b);
      const rawTag = this.fileTag.get(root) ?? "";
      const tag = rawTag === "" ? "e." : rawTag.replace(/^%/, "");
      const cyclePromiseId = `%g.${tag}%cyclePromise`;
      this.globalsList.push({
        id: cyclePromiseId,
        name: "%cyclePromise",
        type: { kind: "promise", inner: VOID },
        mutable: true,
      });
      for (const member of component) {
        if (this.asyncInitFiles.has(member)) {
          this.asyncCycleRepresentativeOf.set(member, root);
          this.asyncCyclePromiseOf.set(member, cyclePromiseId);
        }
      }
    };
    for (const fp of parts) if (!indexOf.has(fp.sf)) visit(fp.sf);
  }

  /** The lowering of a CommonJS `require("./local")` occurrence: a call of
   * the required module's run-once %init at exactly this statement's
   * position — Node's inline evaluation, with the guard supplying the
   * cache-hit behavior for every require after the first. Bare specifiers
   * naming an opted-in --npm-static package resolve to that package's
   * program entry (the same edge preflight admitted — bundle dists require
   * their external dependencies by name). Null for everything else
   * (builtins load nothing; the rest kept its preflight fence). */
  requireInitStmt(spec: string, node: ts.Node): IrStmt | null {
    // Project requires resolve within the program; another bare require can
    // be a program-module edge when it names an opted-in --npm-static package
    // (one package requiring another — the resolution answered its shipped
    // JS, the file is in the module order, and the reads alias its globals).
    // Without the guarded %init call at this position
    // those globals stay uninitialized: the dep's module body would never
    // run.
    const dep = resolveImport(this.program, node.getSourceFile(), spec, "require") ??
      npmStaticDepSf7(this.program, node.getSourceFile(), spec, "require");
    if (!dep || dep.fileName.endsWith(".json")) return null;
    if (this.asyncInitFiles.has(dep)) {
      this.unsupported(
        "SC1090",
        node,
        `require() of '${spec}' (its ES-module graph uses top-level await; use import() instead)`,
      );
    }
    const initName = this.initNameOf.get(dep);
    if (initName === undefined) return null;
    const loc = locOf(node);
    const init: IrStmt = {
      kind: "exprStmt",
      expr: { kind: "call", callee: initName, args: [], type: VOID, loc },
      loc,
    };
    const parentModule = this.cjsModuleIdOf.get(node.getSourceFile());
    const childModule = this.cjsModuleIdOf.get(dep);
    if (parentModule === undefined || childModule === undefined) return init;
    return {
      kind: "block",
      body: [
        {
          kind: "exprStmt",
          expr: {
            kind: "libCall",
            fn: "module.link",
            args: [numLit(parentModule, loc), numLit(childModule, loc)],
            type: VOID,
            loc,
          },
          loc,
        },
        init,
      ],
      loc,
    };
  }

  /** True when this body should lower: everything with no reachable set,
   * the marked bodies in an externally-gated pass, and exactly the
   * UNMARKED bodies in the coverage remainder. */
  wantBody(name: string): boolean {
    if (this.reachable === null) return true;
    return this.remainder ? !this.reachable.has(name) : this.reachable.has(name);
  }

  collectNpmImports(parts: FileParts[]): void {
    return collectNpmImports(this, parts);
  }

  collectJsonImports(parts: FileParts[]): void {
    return collectJsonImports(this, parts);
  }

  /** Discover the unchecked-array values that cross static ABI/storage
   * boundaries before any function body or module initializer is emitted.
   * TypeScript's default indexed-access type is a useful source annotation,
   * but it is not a runtime proof; promoting only the affected slots keeps
   * the rest of the dense ABI unchanged. */
  analyzeRuntimeOptionalArrayReads(parts: FileParts[]): void {
    const optionalSymbols = new Set<ts.Symbol>();
    const optionalReturns = new Set<ts.Symbol>(), nullReturns = new Set<ts.Symbol>();
    const arithmeticReturns = new Map<ts.Symbol, IrType>();
    const optionalParams = new Map<ts.Symbol, Set<number>>();
    const optionalFields = new Map<ts.Symbol, Set<string>>();
    const dynamicObjectEntryRows = new Set<ts.Symbol>();
    const sourceFiles = parts.map((p) => p.sf);
    const fnDecls = parts.flatMap((p) => p.fnDecls);
    // This fixed-point scan intentionally sees deferred bodies before
    // reachability is known. Batch their binding queries through the
    // facade's panic fence, then keep lookup free of lowering side effects:
    // resolveValueSymbol also flushes deferred diagnostics and applies
    // merged-namespace fences, whose authority remains ordinary lowering.
    this.checker.prefetchSymbolRoots(sourceFiles);
    const symbolOf = (node: ts.Node): ts.Symbol | null => {
      const s = this.checker.getSymbolAtLocation(node);
      if (!s) return null;
      return s.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(s) : s;
    };
    const signatureOf = (node: ts.Identifier): FnSig | null => {
      const symbol = symbolOf(node);
      if (!symbol) return null;
      const projection = this.staticCallables.get(symbol);
      return this.fnSigsBySymbol.get(symbol) ??
        (projection?.kind === "declared-function" ? projection.signature : null);
    };
    const functionDeclBySymbol = new Map<ts.Symbol, ts.FunctionLikeDeclaration>();
    type RuntimeSig = {
      params: ParamShape[];
      returnType: IrType;
      top?: FnSig;
      // Keep the complete method record: return promotion mutates the
      // class registry, so a narrower structural copy would lose the write.
      method?: ClassMethodSignature;
    };
    if (tsUntyped()) this.missingElementReturns = optionalReturns;
    const signatureBySymbol = new Map<ts.Symbol, RuntimeSig>();
    const methodFamilies = new Map<string, ts.Symbol[]>();
    const familyBySymbol = new Map<ts.Symbol, ts.Symbol[]>();
    const optionalMethodFamilies = new Set<ts.Symbol[]>();
    /** experimentalTsUntyped: a method's signature in each instantiation of its class. */
    const instanceSignatures = new Map<ts.Symbol, ClassMethodSignature[]>();
    for (const [symbol, sig] of this.fnSigsBySymbol) signatureBySymbol.set(symbol, { params: sig.params, returnType: sig.returnType, top: sig });
    for (const decl of fnDecls) {
      const symbol = declSymbolOf(this, decl);
      if (symbol) functionDeclBySymbol.set(symbol, decl);
    }
    for (const sf of sourceFiles) {
      ts.walkPreorder(sf, (node) => {
        if (
          (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) &&
          node.body && node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
        ) {
          const symbol = symbolOf(node.name);
          if (symbol) functionDeclBySymbol.set(symbol, node);
        }
      });
    }
    for (const info of this.classes.values()) {
      for (const { mName, member } of this.classMethodMembers(info, true)) {
        if (!member.name || !(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) continue;
        const symbol = symbolOf(member.name);
        const sig = info.methods.get(mName);
        if (symbol && sig) {
          signatureBySymbol.set(symbol, { params: sig.params, returnType: sig.ret, method: sig });
          if (tsUntyped()) instanceSignatures.set(symbol, [...(instanceSignatures.get(symbol) ?? []), sig]);
          let root = info;
          for (let base = info.base; base; base = base.base) if (base.methods.has(mName)) root = base;
          // (experimentalTsUntyped: the instantiations of a generic base are one family, as their members are one symbol.)
          const key = `${tsUntyped() && root.decl ? this.classNamer(root.decl) : root.def.name}:${mName}`;
          const family = methodFamilies.get(key) ?? [];
          family.push(symbol);
          methodFamilies.set(key, family);
          familyBySymbol.set(symbol, family);
        }
      }
      // Static methods never share a dispatch slot: each is its own family.
      if (info.staticMethods) {
        for (const sig of info.staticMethods.values()) {
          const name = sig.member.name;
          if (!(ts.isIdentifier(name) || ts.isStringLiteral(name))) continue;
          const symbol = symbolOf(name);
          if (symbol && !signatureBySymbol.has(symbol)) signatureBySymbol.set(symbol, { params: sig.params, returnType: sig.ret, method: sig });
        }
      }
    }
    const peel = (node: ts.Expression): ts.Expression => {
      let e = node;
      while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isTypeAssertion(e) || ts.isNonNullExpression(e)) {
        e = e.expression;
      }
      return e;
    };
    const callableSymbols = new Map<ts.Expression, ts.Symbol | null>();
    const callableSymbolOf = (node: ts.Expression): ts.Symbol | null => {
      const cached = callableSymbols.get(node);
      if (cached !== undefined) return cached;
      let symbol = symbolOf(ts.isPropertyAccessExpression(node) ? node.name : node);
      if (symbol === null || signatureBySymbol.has(symbol)) {
        callableSymbols.set(node, symbol);
        return symbol;
      }
      const seen = new Set<ts.Symbol>();
      while (symbol && !signatureBySymbol.has(symbol) && !seen.has(symbol)) {
        seen.add(symbol);
        const declaration = this.checker.valueDeclarationOf(symbol);
        if (declaration && ts.isMethodDeclaration(declaration)) {
          symbol = symbolOf(declaration.name);
        } else if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer && ts.isIdentifier(peel(declaration.initializer))) {
          symbol = symbolOf(peel(declaration.initializer));
        } else break;
      }
      callableSymbols.set(node, symbol);
      return symbol;
    };
    const explicitlyNonNull = (node: ts.Expression): boolean => {
      let e = node;
      while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isTypeAssertion(e) || ts.isNonNullExpression(e)) {
        if (ts.isNonNullExpression(e)) return true;
        e = e.expression;
      }
      return false;
    };
    const isArrayRead = (node: ts.Expression): boolean => {
      const e = peel(node);
      if (!ts.isElementAccessExpression(e)) return false;
      const receiver = this.mapTypeOf(this.typeOf(e.expression));
      // (experimentalTsUntyped: a read by an index signature, `table[key]`, misses as an element's does.)
      return receiver?.kind === "array" || untypedPageJs(e) && untypedIndexedRead(e) ||
        tsUntyped() && receiver?.kind === "record" && this.shapes.get(receiver.shapeId)?.indexValue !== undefined && untypedIndexedRead(e);
    };
    /** experimentalTsUntyped: `return map.get(key)` of a `Map<K, any>`, or of a const that holds it. The checker's
     * `any | undefined` is `any`, which fits a result type without undefined. */
    const untypedLookup = (node: ts.Expression): boolean => {
      if (!tsUntyped() || explicitlyNonNull(node)) return false;
      let e = peel(node);
      if (ts.isIdentifier(e)) {
        const symbol = symbolOf(e), declaration = symbol ? this.checker.valueDeclarationOf(symbol) : undefined;
        if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer || (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) === 0) return false;
        e = peel(declaration.initializer);
      }
      if (!ts.isCallExpression(e) || !ts.isPropertyAccessExpression(e.expression) || e.expression.name.text !== "get") return false;
      const receiver = this.checker.getTypeAtLocation(e.expression.expression).getSymbol()?.name;
      return (receiver === "Map" || receiver === "WeakMap" || receiver === "ReadonlyMap") && (this.checker.getTypeAtLocation(e).flags & ts.TypeFlags.Any) !== 0;
    };
    // Untyped JavaScript's `table[k]`, `text[i]` and `bytes[i]` miss as an array's read does, where the checker knows no
    // property of that name.
    const untypedIndexedRead = (e: ts.ElementAccessExpression): boolean => {
      const receiver = this.checker.getTypeAtLocation(e.expression), key = this.checker.getTypeAtLocation(e.argumentExpression);
      if ((receiver.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return false;
      return !(key.isStringLiteralType() || key.isNumberLiteralType()) || this.checker.getPropertyOfType(receiver, String(key.value)) === undefined;
    };
    const isDynamicObjectEntryRead = (node: ts.Expression): boolean => {
      const read = peel(node);
      if (!ts.isElementAccessExpression(read) || !ts.isIdentifier(read.expression)) return false;
      const source = symbolOf(read.expression);
      const declaration = source ? this.checker.valueDeclarationOf(source) : undefined;
      if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) return false;
      const init = peel(declaration.initializer);
      if (!ts.isCallExpression(init) || !ts.isPropertyAccessExpression(init.expression)) return false;
      if (init.expression.name.text !== "entries" || !this.isStdlibGlobal(init.expression.expression, "Object")) return false;
      const object = init.arguments[0];
      const objectType = object ? this.mapTypeOf(this.typeOf(object)) : null;
      return objectType?.kind === "dyn" || objectType?.kind === "jsval";
    };
    const addUndefined = (t: IrType): IrType => {
      if (t.kind === "union") return this.armTag(t.unionId, UNDEFINED_T) >= 0 ? t : this.withUndefinedArmOf(t) ?? t;
      if (t.kind === "void" || t.kind === "dyn" || t.kind === "jsval" || t.kind === "generator") return t;
      return this.withUndefinedArm(t);
    };
    // A generic function's parameter slots and result that are declared as
    // one of its type parameters and nothing else (`v: T`, `): T`), for the
    // type parameters the signature uses only that way. An argument that
    // can be a missing element then binds the type parameter with undefined
    // for that call's instance: the parameter holds the value Node passes,
    // and no other slot of the signature changes its layout. A constrained
    // type parameter keeps the checker's binding, since the body may use
    // what the constraint promises.
    type BareSlots = { params: (ts.Symbol | null)[]; result: ts.Symbol | null };
    const bareSlots = new Map<ts.Node, BareSlots | null>();
    const bareTypeParameterSlots = (info: GenericFnInfo): BareSlots | null => {
      const decl = info.decl;
      const cached = bareSlots.get(decl);
      if (cached !== undefined) return cached;
      const compute = (): BareSlots | null => {
        if (info.implicitParams || isJsSourceFile(decl.getSourceFile())) return null;
        const elsewhere = new Set<ts.Symbol>();
        const named = (node: ts.Node | undefined): ts.Symbol | null => {
          if (!node || !ts.isTypeReferenceNode(node) || !ts.isIdentifier(node.typeName)) return null;
          if ((node.typeArguments?.length ?? 0) > 0) return null;
          const symbol = symbolOf(node.typeName);
          return symbol && info.typeParams.includes(symbol) ? symbol : null;
        };
        const mentions = (root: ts.Node | undefined): void => {
          if (!root) return;
          ts.walkPreorder(root, (node) => {
            const symbol = named(node);
            if (symbol) elsewhere.add(symbol);
          });
        };
        (decl.typeParameters ?? []).forEach((declaration, i) => {
          const symbol = info.typeParams[i];
          if (symbol && declaration.constraint) elsewhere.add(symbol);
          mentions(declaration.constraint);
          mentions(declaration.defaultType);
        });
        const params = decl.parameters.map((parameter) => {
          const plain = !parameter.dotDotDotToken && !parameter.questionToken && !parameter.initializer;
          const symbol = plain && ts.isIdentifier(parameter.name) ? named(parameter.type) : null;
          if (!symbol) mentions(parameter.type);
          return symbol;
        });
        let result = named(decl.type);
        if (!result && decl.type) mentions(decl.type);
        if (!decl.type) {
          // An inferred result is the type parameter itself, or a type that
          // cannot mention one.
          const signature = this.checker.getSignatureFromDeclaration(decl);
          const returned = signature ? this.checker.getReturnTypeOfSignature(signature) : null;
          if (!returned) return null;
          if ((returned.flags & ts.TypeFlags.TypeParameter) !== 0) {
            const symbol = returned.getSymbol();
            result = symbol && info.typeParams.includes(symbol) ? symbol : null;
            if (!result) return null;
          } else if ((returned.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.BooleanLike |
              ts.TypeFlags.NumberLike | ts.TypeFlags.StringLike | ts.TypeFlags.BigIntLike)) === 0) return null;
        }
        const bare = params.map((symbol) => (symbol && !elsewhere.has(symbol) ? symbol : null));
        if (!bare.some((symbol) => symbol !== null)) return null;
        return { params: bare, result: result && !elsewhere.has(result) ? result : null };
      };
      let slots: BareSlots | null = null;
      try { slots = compute(); } catch (err) { if (!(err instanceof PoisonError)) throw err; }
      bareSlots.set(decl, slots);
      return slots;
    };
    /** A generic call whose result is the type parameter a possibly missing
     * argument bound: the call answers that argument's value. */
    const genericResultMayBeMissing = (call: ts.CallExpression): boolean => {
      const bound = this.runtimeOptionalGenericArguments.get(call);
      if (!bound) return false;
      if (!ts.isIdentifier(call.expression) && !ts.isPropertyAccessExpression(call.expression)) return false;
      const symbol = callableSymbolOf(call.expression);
      const info = symbol ? this.genericFnsBySymbol.get(symbol) : undefined;
      const result = info ? bareTypeParameterSlots(info)?.result : null;
      return !!result && bound.has(result);
    };
    const fieldName = (node: ts.PropertyAccessExpression): string => node.name.text;
    const admitsUndefined = (t: ts.Type): boolean => (t.flags & ts.TypeFlags.Undefined) !== 0 ||
      (t.isUnionType() && ts.constituentTypes(t).some((arm) => (arm.flags & ts.TypeFlags.Undefined) !== 0));
    /** A variable or parameter declared with a type that admits undefined, read where the checker's control flow has
     * narrowed undefined away. */
    const checkerNarrowedPastUndefined = (symbol: ts.Symbol, use: ts.Identifier): boolean => {
      const declaration = this.checker.valueDeclarationOf(symbol);
      if (declaration === undefined || !(ts.isVariableDeclaration(declaration) || ts.isParameter(declaration)) || !ts.isIdentifier(declaration.name)) return false;
      try {
        return admitsUndefined(this.typeOf(declaration.name)) && !admitsUndefined(this.typeOf(use));
      } catch {
        return false;
      }
    };
    /** experimentalTsUntyped: `list[3]?.name` where the types say the element is there. The `?.` is in the source because it
     * may not be, and the checker leaves undefined out of the result. */
    const chainsPastItsType = (node: ts.Expression): boolean => {
      if (!tsUntyped()) return false;
      for (let e = node; ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e); e = e.expression) {
        if (!e.questionDotToken) continue;
        const type = this.checker.getTypeAtLocation(e.expression);
        if ((type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0 &&
            !(type.isUnionType() ? ts.constituentTypes(type) : [type]).some((arm) => (arm.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) !== 0)) return true;
      }
      return false;
    };
    /** experimentalTsUntyped: `return (this.commands[id] || null)` where the checker says the key is there, and a function that
     * answers the result of one that does this: the result can be null too. */
    const answersNull = (node: ts.Expression): boolean => {
      if (!tsUntyped() || isJsSourceFile(node.getSourceFile())) return false;
      const e = peel(node);
      if (ts.isConditionalExpression(e)) return answersNull(e.whenTrue) || answersNull(e.whenFalse);
      if (ts.isCallExpression(e) && (ts.isIdentifier(e.expression) || ts.isPropertyAccessExpression(e.expression))) {
        const symbol = callableSymbolOf(e.expression);
        return symbol !== null && nullReturns.has(symbol);
      }
      return ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) &&
        peel(e.right).kind === ts.SyntaxKind.NullKeyword && mayBeOptional(e.left);
    };
    const mayBeOptional = (node: ts.Expression): boolean => {
      // `xs[i]!` is the explicit proven-present form. Its array read keeps
      // the established dense bounds trap and must not promote the enclosing
      // function/global ABI to `T | undefined`.
      if (explicitlyNonNull(node)) return false;
      const e = peel(node);
      if (isArrayRead(e) || chainsPastItsType(e)) return true;
      if (ts.isCallExpression(e) && this.runtimeOptionalReduceTypes.has(e)) return true;
      if (ts.isCallExpression(e) && genericResultMayBeMissing(e)) return true;
      if (
        ts.isCallExpression(e) && e.arguments.length === 0 &&
        ts.isPropertyAccessExpression(e.expression) &&
        e.expression.name.text === "stringify" && this.isStdlibGlobal(e.expression.expression, "JSON")
      ) return true;
      if (
        ts.isCallExpression(e) &&
        ts.isPropertyAccessExpression(e.expression) &&
        (e.expression.name.text === "pop" || e.expression.name.text === "shift") &&
        this.mapTypeOf(this.typeOf(e))?.kind === "union" &&
        this.armTag((this.mapTypeOf(this.typeOf(e)) as IrType & { kind: "union" }).unionId, UNDEFINED_T) >= 0
      ) return true;
      if (ts.isIdentifier(e)) {
        const symbol = symbolOf(e);
        if (symbol === null || !optionalSymbols.has(symbol)) return false;
        // A binding whose own declared type admits undefined (`const h = free.pop()`) is one the checker tracks: where
        // its control flow has removed undefined (`if (h !== undefined) return h`), the test that removed it ran.
        return !checkerNarrowedPastUndefined(symbol, e);
      }
      // A read of a class field assigned a missing value (optionalInstanceField).
      if (ts.isPropertyAccessExpression(e)) {
        const symbol = symbolOf(e.name);
        if (symbol && optionalSymbols.has(symbol)) return true;
      }
      if (ts.isCallExpression(e) && ts.isIdentifier(e.expression)) {
        const symbol = callableSymbolOf(e.expression);
        return symbol !== null && optionalReturns.has(symbol);
      }
      if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
        const symbol = callableSymbolOf(e.expression);
        return symbol !== null && optionalReturns.has(symbol);
      }
      if (ts.isConditionalExpression(e)) {
        return mayBeOptional(e.whenTrue) || mayBeOptional(e.whenFalse);
      }
      // Awaiting a call of an async function whose promise settles with a
      // missing element answers that element (upstream 4b5a661921).
      if (ts.isAwaitExpression(e) && ts.isCallExpression(peel(e.expression))) return mayBeOptional(e.expression);
      if (ts.isBinaryExpression(e)) {
        const op = e.operatorToken.kind;
        // Nullish/falsy left values select the fallback, so only that
        // fallback can make the whole expression undefined.
        if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return mayBeOptional(e.right) || answersNull(e);
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) return mayBeOptional(e.left) || mayBeOptional(e.right);
      }
      if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
        const symbol = symbolOf(e.expression);
        const fields = symbol === null ? undefined : optionalFields.get(symbol);
        return fields?.has(fieldName(e)) ?? false;
      }
      return false;
    };
    // Generic bodies (upstream 56e472a225): element types are type
    // parameters with no IR mapping yet, so an optional value there is an
    // element read of an array or a read of a string index signature, judged
    // on checker types alone.
    const genericClassMethods: ts.MethodDeclaration[] = [];
    for (const sf of sourceFiles) {
      if (isJsSourceFile(sf) || sf.isDeclarationFile) continue;
      ts.walkPreorder(sf, (node) => {
        if (!ts.isClassDeclaration(node)) return undefined;
        const genericClass = (node.typeParameters?.length ?? 0) > 0;
        for (const member of node.members) {
          if (ts.isMethodDeclaration(member) && member.body && (genericClass || (member.typeParameters?.length ?? 0) > 0)) {
            genericClassMethods.push(member);
          }
        }
        return undefined;
      });
    }
    const typeOrNull = (node: ts.Node): ts.Type | null => {
      try { return this.typeOf(node); } catch (err) { if (err instanceof PoisonError) return null; throw err; }
    };
    const genericIndexedRead = (node: ts.Expression): boolean => {
      const e = peel(node);
      if (!ts.isElementAccessExpression(e) || explicitlyNonNull(node)) return false;
      const read = typeOrNull(e);
      if (!read || (read.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Any)) !== 0) return false;
      if (read.isUnionType() && ts.constituentTypes(read).some((t) => (t.flags & ts.TypeFlags.Undefined) !== 0)) return false;
      const receiver = typeOrNull(e.expression);
      if (!receiver || this.checker.isTupleType(receiver)) return false;
      if (this.checker.isArrayType(receiver)) return true;
      const key = e.argumentExpression;
      if ((ts.isStringLiteral(key) || ts.isNumericLiteral(key)) && this.checker.getPropertyOfType(receiver, key.text) !== undefined) return false;
      return this.checker.getIndexInfosOfType(receiver).some((info) => (info.keyType.flags & ts.TypeFlags.StringLike) !== 0);
    };
    // Fork: no reassignment/presence-proof analysis here, so a binding
    // counts only when it is a const (upstream: never reassigned and not
    // proven present). The checks below stay on checker types and the
    // analysis sets; they never ask mapTypeOf about a type parameter.
    const genericMayBeOptional = (node: ts.Expression): boolean => {
      if (explicitlyNonNull(node)) return false;
      const e = peel(node);
      if (ts.isConditionalExpression(e)) return genericMayBeOptional(e.whenTrue) || genericMayBeOptional(e.whenFalse);
      if (ts.isBinaryExpression(e)) {
        const op = e.operatorToken.kind;
        if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return genericMayBeOptional(e.right);
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) return genericMayBeOptional(e.left) || genericMayBeOptional(e.right);
        return false;
      }
      if (ts.isIdentifier(e)) {
        const symbol = symbolOf(e);
        if (!symbol) return false;
        if (optionalSymbols.has(symbol)) return true;
        const decl = this.checker.valueDeclarationOf(symbol);
        return decl !== undefined && ts.isVariableDeclaration(decl) && decl.initializer !== undefined &&
          ts.isIdentifier(decl.name) && (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) !== 0 &&
          genericIndexedRead(decl.initializer);
      }
      if (ts.isCallExpression(e) && (ts.isIdentifier(e.expression) || ts.isPropertyAccessExpression(e.expression))) {
        const symbol = callableSymbolOf(e.expression);
        return symbol !== null && optionalReturns.has(symbol);
      }
      return genericIndexedRead(e);
    };
    const optionalStringArithmeticType = (node: ts.Expression): IrType | null => {
      const e = peel(node);
      if (!ts.isBinaryExpression(e) || e.operatorToken.kind !== ts.SyntaxKind.PlusToken) return null;
      const stringArrayRead = (part: ts.Expression): boolean => {
        const p = peel(part);
        if (!ts.isElementAccessExpression(p)) return false;
        const t = this.mapTypeOf(this.typeOf(part));
        if (t?.kind !== "string") return false;
        const recv = this.mapTypeOf(this.typeOf(p.expression));
        return recv?.kind === "array" && recv.elem.kind === "string";
      };
      const primitive = (part: ts.Expression): boolean => {
        const t = this.mapTypeOf(this.typeOf(part));
        return t?.kind === "f64" || t?.kind === "string";
      };
      if (!stringArrayRead(e.left) && !stringArrayRead(e.right)) return null;
      if (!(primitive(e.left) || stringArrayRead(e.left)) || !(primitive(e.right) || stringArrayRead(e.right))) return null;
      return { kind: "union", unionId: this.unions.intern([F64, STRING]) };
    };
    const noteField = (decl: ts.VariableDeclaration, name: string): boolean => {
      if (!ts.isIdentifier(decl.name)) return false;
      const symbol = symbolOf(decl.name);
      if (!symbol) return false;
      return noteFieldSymbol(symbol, name);
    };
    /** An instance field of a TypeScript class whose declared storage is
     * exactly `T | undefined`: an assignment from a missing read stores the
     * undefined arm while the checker narrows later reads to `T`. */
    const optionalInstanceField = (symbol: ts.Symbol): boolean => {
      const decl = this.checker.valueDeclarationOf(symbol);
      if (!decl || !ts.isPropertyDeclaration(decl) || !ts.isIdentifier(decl.name)) return false;
      if (ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Static) return false;
      const sf = decl.getSourceFile();
      if (isJsSourceFile(sf) || sf.isDeclarationFile) return false;
      const mapped = this.mapTypeOf(this.typeOf(decl.name));
      if (mapped?.kind !== "union" || this.armTag(mapped.unionId, UNDEFINED_T) < 0) return false;
      const arms = this.unions.get(mapped.unionId)?.arms ?? [];
      return arms.length === 2 && arms.every((arm) => arm.kind === "undefinedT" || !isUnitType(arm));
    };
    const noteFieldSymbol = (symbol: ts.Symbol, name: string): boolean => {
      const set = optionalFields.get(symbol) ?? new Set<string>();
      const before = set.size;
      set.add(name);
      optionalFields.set(symbol, set);
      return set.size !== before;
    };
    const scanPattern = (name: ts.BindingName, init: ts.Expression): boolean => {
      if (!ts.isArrayBindingPattern(name)) return false;
      const sourceType = this.mapTypeOf(this.typeOf(init));
      if (sourceType?.kind !== "array") return false;
      let changed = false;
      name.elements.forEach((el) => {
        if (ts.isOmittedExpression(el) || el.name === undefined || el.dotDotDotToken) return;
        if (ts.isIdentifier(el.name)) {
          const symbol = symbolOf(el.name);
          if (symbol && !el.initializer && !optionalSymbols.has(symbol)) {
            optionalSymbols.add(symbol);
            // Indexed flow facts can survive a mutating method call in the
            // checker. The array's element ABI describes every value a
            // position may hold after that call, so bind from that type.
            const mapped = sourceType.elem;
            if (mapped && mapped.kind !== "void" && mapped.kind !== "dyn" && mapped.kind !== "jsval") {
              const widened = mapped.kind === "union" ? this.withUndefinedArmOf(mapped) : this.withUndefinedArm(mapped);
              if (widened) {
                this.runtimeOptionalBindingTypes.set(symbol, widened);
                const global = this.globalsBySymbol.get(symbol);
                if (global) {
                  global.type = widened;
                  this.runtimeOptionalGlobals.add(global);
                }
              }
            }
            changed = true;
          }
        }
      });
      return changed;
    };
    const hofCallbackIndices = (name: string, hasInitialValue: boolean): number[] | null => {
      if (name === "reduce" || name === "reduceRight") return hasInitialValue ? [1] : [0, 1];
      if (
        name === "map" || name === "filter" || name === "forEach" ||
        name === "find" || name === "findIndex" || name === "findLast" ||
        name === "findLastIndex" || name === "some" || name === "every" ||
        name === "flatMap"
      ) return [0];
      return null;
    };
    // Syntax does not change during the fixed point. Reuse its return sites
    // while recomputing their optionality from each pass's current bindings.
    const returnSites = new Map<ts.FunctionLikeDeclaration, ts.Expression[]>();
    const returnsOf = (fn: ts.FunctionLikeDeclaration): ts.Expression[] => {
      const cached = returnSites.get(fn);
      if (cached !== undefined) return cached;
      const expressions: ts.Expression[] = [];
      returnSites.set(fn, expressions);
      if (!fn.body) return expressions;
      if (!ts.isBlock(fn.body)) {
        expressions.push(fn.body as ts.Expression);
      }
      ts.walkPreorder(fn.body, (node) => {
        if (node !== fn.body && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node))) return "skip";
        if (ts.isReturnStatement(node) && node.expression) expressions.push(node.expression);
        return undefined;
      });
      return expressions;
    };
    const bodyReturnsOptional = (fn: ts.FunctionLikeDeclaration): boolean => {
      if (fn.body && !ts.isBlock(fn.body)) return mayBeOptional(fn.body as ts.Expression);
      let found = false;
      for (const expression of returnsOf(fn)) if (mayBeOptional(expression)) found = true;
      return found;
    };
    // From here on: the scan itself collects the classes function bodies declare.
    this.untypedMayMiss = (node) => untypedPageJs(node) && mayBeOptional(node as ts.Expression);
    this.untypedReturnMayMiss = (decl) => untypedPageJs(decl) && "body" in decl && returnsOf(decl as ts.FunctionLikeDeclaration).some(mayBeOptional);
    // A function declared inside another function or a block (upstream
    // 4b5a661921). Lowering gives it a lambda's signature
    // (lowerNestedFunctionDecl), so its parameters and result widen the way a
    // function-valued const's do, and a call of it behaves as a call of the
    // same declaration at module level. Generic and JavaScript declarations
    // keep their own paths.
    const nestedFunctionDeclaration = (symbol: ts.Symbol): ts.FunctionDeclaration | null => {
      const declaration = this.checker.valueDeclarationOf(symbol);
      return declaration !== undefined && ts.isFunctionDeclaration(declaration) && declaration.body !== undefined &&
        declaration.name !== undefined && this.checker.declarationsOf(symbol).length === 1 &&
        (declaration.typeParameters?.length ?? 0) === 0 && !signatureBySymbol.has(symbol) &&
        !functionDeclBySymbol.has(symbol) && !this.genericFnsBySymbol.has(symbol) &&
        !isJsSourceFile(declaration.getSourceFile())
        ? declaration
        : null;
    };
    const jsLambdas: ts.FunctionLikeDeclaration[] = [];
    // TypeScript lambdas keep the checker's inferred return type, which spells a missing read (or a var read before its first store) as its bare
    // type. Their closures return the runtime result instead (upstream bf17c23af).
    const tsLambdas: ts.FunctionLikeDeclaration[] = [];
    for (const sf of sourceFiles) {
      const js = isJsSourceFile(sf);
      if (!js && sf.isDeclarationFile) continue;
      ts.walkPreorder(sf, (node) => {
        if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) (js ? jsLambdas : tsLambdas).push(node);
        else if (!js && ts.isFunctionDeclaration(node) && node.name) {
          const symbol = symbolOf(node.name);
          if (symbol && nestedFunctionDeclaration(symbol) === node) tsLambdas.push(node);
        }
      });
    }
    for (const [symbol, signature] of signatureBySymbol) {
      const declaration = functionDeclBySymbol.get(symbol);
      if (!declaration || !isJsSourceFile(declaration.getSourceFile())) continue;
      const checked = this.checker.getSignatureFromDeclaration(declaration);
      const checkedReturn = checked ? this.checker.getReturnTypeOfSignature(checked) : null;
      // Checker-known optional results already narrow at each use. Only
      // propagate undefined that JavaScript's runtime ABI adds beyond them.
      if (checkedReturn && ((checkedReturn.flags & ts.TypeFlags.Undefined) !== 0 ||
          checkedReturn.isUnionType() && ts.constituentTypes(checkedReturn).some((arm) => (arm.flags & ts.TypeFlags.Undefined) !== 0))) continue;
      if (signature.returnType.kind === "union" && this.armTag(signature.returnType.unionId, UNDEFINED_T) >= 0) optionalReturns.add(symbol);
    }
    const promoteHofCallback = (
      callback: ts.Expression,
      parameterIndices: readonly number[],
      seen = new Set<ts.Symbol>(),
      // The nested function declaration a direct call names. As an array
      // method's callback such a declaration keeps its declared parameters.
      called: ts.FunctionDeclaration | null = null,
    ): boolean => {
      let changed = false;
      const checkerTypeContainsTypeParameter = (type: ts.Type): boolean => {
        if ((type.flags & ts.TypeFlags.TypeParameter) !== 0) return true;
        return type.isUnionType() && ts.constituentTypes(type).some(checkerTypeContainsTypeParameter);
      };
      const promoteNode = (fn: ts.FunctionLikeDeclaration): void => {
        for (const parameterIndex of parameterIndices) {
          if (parameterIndex === undefined) continue;
          const parameter = fn.parameters[parameterIndex];
          if (!parameter) continue;
          const symbol = ts.isIdentifier(parameter.name) ? symbolOf(parameter.name) : null;
          const checkerType = this.typeOf(parameter.name);
          const mapped = this.mapTypeOf(checkerType);
          // Generic callbacks are monomorphized by their call-site binder.
          // During this prepass the type parameter has no static ABI yet;
          // asking irTypeOf to invent one poisons otherwise valid generic
          // value/HOF programs. Leave that parameter at its generic
          // signature and let the normal instantiation path specialize it.
          const current = mapped ??
            (checkerTypeContainsTypeParameter(checkerType) ? null : this.irTypeOf(parameter.name));
          if (!current) continue;
          if (!ts.isIdentifier(parameter.name)) {
            const widened = this.runtimeOptionalType(current);
            const previous = this.runtimeOptionalPatternTypes.get(parameter.name);
            this.runtimeOptionalPatternTypes.set(parameter.name, widened);
            if (!previous || !typeEquals(previous, widened)) changed = true;
          }
          if (symbol) {
            const widened = this.runtimeOptionalType(current);
            const previous = this.runtimeOptionalBindingTypes.get(symbol);
            this.runtimeOptionalBindingTypes.set(symbol, widened);
            if (!previous || !typeEquals(previous, widened)) changed = true;
            if (!optionalSymbols.has(symbol)) {
              optionalSymbols.add(symbol);
              changed = true;
            }
          }
        }
        const fnType = this.mapTypeOf(this.typeOf(fn));
        if (fnType?.kind === "func" && bodyReturnsOptional(fn)) {
          const widenedReturn = this.runtimeOptionalType(fnType.ret);
          const previousReturn = this.runtimeOptionalFunctionReturnType(fn, fnType.ret);
          this.runtimeOptionalFunctionReturns.set(fn, widenedReturn);
          if (!typeEquals(previousReturn, widenedReturn)) changed = true;
        }
      };
      if (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback) || ts.isFunctionDeclaration(callback) || ts.isMethodDeclaration(callback)) {
        promoteNode(callback);
        return changed;
      }
      const callbackName = ts.isIdentifier(callback)
        ? callback
        : ts.isPropertyAccessExpression(callback)
          ? callback.name
          : null;
      if (!callbackName) return false;
      const symbol = symbolOf(callbackName);
      if (!symbol || seen.has(symbol)) return false;
      // Generic function values are pinned and monomorphized by the normal
      // contextual-value path when the HOF lowers its callback. Promoting
      // their type-parameter body here either asks for an impossible
      // monomorphic ABI or poisons valid generic value programs.
      if (this.genericFnsBySymbol.has(symbol)) return false;
      seen.add(symbol);
      const declaration = this.checker.valueDeclarationOf(symbol);
      if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) {
        if (promoteHofCallback(peel(declaration.initializer), parameterIndices, seen)) changed = true;
      }
      const sig = signatureBySymbol.get(symbol);
      if (sig) {
        for (const parameterIndex of parameterIndices) {
          if (parameterIndex === undefined) continue;
          if (!sig.params[parameterIndex]) continue;
          const before = sig.params[parameterIndex]!.type;
          sig.params[parameterIndex]!.type = this.runtimeOptionalType(before);
          if (!typeEquals(before, sig.params[parameterIndex]!.type)) changed = true;
        }
      }
      const fn = functionDeclBySymbol.get(symbol) ?? called;
      if (fn) promoteNode(fn);
      const valueType = this.runtimeOptionalBindingTypes.get(symbol) ?? this.mapTypeOf(this.typeOf(callback));
      if (valueType?.kind === "func") {
        const params = valueType.params.slice();
        for (const parameterIndex of parameterIndices) {
          if (parameterIndex === undefined) continue;
          if (params[parameterIndex]) params[parameterIndex] = this.runtimeOptionalType(params[parameterIndex]!);
        }
        const promoted: IrType = { ...valueType, params };
        const previous = this.runtimeOptionalBindingTypes.get(symbol);
        this.runtimeOptionalBindingTypes.set(symbol, promoted);
        if (!previous || !typeEquals(previous, promoted)) changed = true;
        const global = this.globalsBySymbol.get(symbol);
        if (global) global.type = promoted;
        // A callback-typed parameter used by a native array HOF changes
        // the containing function's own call ABI. Record that edge in the
        // already-collected signature as well as on the body binding, so a
        // caller can promote the concrete callback value it supplies on a
        // later fixed-point pass (`wrapper(xs, predicate)` ->
        // `xs.some(predicate)`).
        if (declaration && ts.isParameter(declaration)) {
          const owner = declaration.parent;
          let ownerSymbol: ts.Symbol | null = null;
          if (ts.isFunctionDeclaration(owner)) ownerSymbol = declSymbolOf(this, owner) ?? null;
          else if (
            (ts.isMethodDeclaration(owner) || ts.isGetAccessorDeclaration(owner) || ts.isSetAccessorDeclaration(owner)) &&
            owner.name
          ) ownerSymbol = symbolOf(owner.name);
          const ownerSig = ownerSymbol ? signatureBySymbol.get(ownerSymbol) : undefined;
          const ownerIndex = ts.isFunctionLike(owner) ? owner.parameters.indexOf(declaration) : -1;
          const slot = ownerIndex >= 0 ? ownerSig?.params[ownerIndex] : undefined;
          if (slot && !typeEquals(slot.type, promoted)) {
            slot.type = promoted;
            changed = true;
          }
        }
      }
      return changed;
    };
    const callbackReturnsOptional = (callback: ts.Expression, seen = new Set<ts.Symbol>()): boolean => {
      const node = peel(callback);
      if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return bodyReturnsOptional(node);
      const symbol = symbolOf(ts.isPropertyAccessExpression(node) ? node.name : node);
      if (!symbol || seen.has(symbol)) return false;
      seen.add(symbol);
      const fn = functionDeclBySymbol.get(symbol);
      if (fn) return bodyReturnsOptional(fn);
      const decl = this.checker.valueDeclarationOf(symbol);
      return !!decl && ts.isVariableDeclaration(decl) && !!decl.initializer && callbackReturnsOptional(decl.initializer, seen);
    };
    const scanSites = new Map<ts.SourceFile, ts.Node[]>();
    const sitesOf = (sf: ts.SourceFile): ts.Node[] => {
      const cached = scanSites.get(sf);
      if (cached !== undefined) return cached;
      const nodes: ts.Node[] = [];
      ts.walkPreorder(sf, (node) => {
        if (ts.isVariableDeclaration(node) || ts.isBinaryExpression(node) || ts.isCallExpression(node)) nodes.push(node);
      });
      scanSites.set(sf, nodes);
      return nodes;
    };
    const scanFile = (sf: ts.SourceFile): boolean => {
      let changed = false;
      const scan = (node: ts.Node): void => {
        if (ts.isVariableDeclaration(node)) {
          if (node.initializer) {
            if (ts.isIdentifier(node.name) && isDynamicObjectEntryRead(node.initializer)) {
              const symbol = symbolOf(node.name);
              if (symbol && !dynamicObjectEntryRows.has(symbol)) {
                dynamicObjectEntryRows.add(symbol);
                changed = true;
              }
            } else if (ts.isIdentifier(node.name) && mayBeOptional(node.initializer)) {
              const symbol = symbolOf(node.name);
              if (symbol && !optionalSymbols.has(symbol)) {
                optionalSymbols.add(symbol);
                changed = true;
              }
            }
            if (ts.isIdentifier(node.name)) {
              const valueSymbol = ts.isIdentifier(peel(node.initializer))
                ? symbolOf(peel(node.initializer))
                : ts.isPropertyAccessExpression(peel(node.initializer))
                  ? symbolOf((peel(node.initializer) as ts.PropertyAccessExpression).name)
                  : null;
              const symbol = symbolOf(node.name);
              const sourceSig = valueSymbol ? signatureBySymbol.get(valueSymbol) : undefined;
              const sourceOptional =
                !!sourceSig &&
                (optionalReturns.has(valueSymbol!) ||
                  (sourceSig.returnType.kind === "union" && this.armTag(sourceSig.returnType.unionId, UNDEFINED_T) >= 0) ||
                  sourceSig.params.some((p) => p.type.kind === "union" && this.armTag(p.type.unionId, UNDEFINED_T) >= 0));
              if (symbol && valueSymbol && sourceOptional) {
                const aliasNew = !optionalReturns.has(symbol);
                if (aliasNew) optionalReturns.add(symbol);
                if (aliasNew) changed = true;
                const valueType = this.mapTypeOf(this.typeOf(node.name));
                if (valueType?.kind === "func" && sourceSig) {
                  const promotedFn: IrType = {
                    ...valueType,
                    params: sourceSig.params.map((p) => p.type),
                    ret: sourceSig.returnType,
                  };
                  const previous = this.runtimeOptionalBindingTypes.get(symbol);
                  if (!previous || !typeEquals(previous, promotedFn)) {
                    this.runtimeOptionalBindingTypes.set(symbol, promotedFn);
                    const global = this.globalsBySymbol.get(symbol);
                    if (global) global.type = promotedFn;
                    changed = true;
                  }
                }
              }
            }
            if (scanPattern(node.name, node.initializer)) changed = true;
            if (ts.isIdentifier(node.name) && ts.isObjectLiteralExpression(peel(node.initializer))) {
              const object = peel(node.initializer) as ts.ObjectLiteralExpression;
              for (const prop of object.properties) {
                if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) continue;
                const name = prop.name;
                if (!name || !(ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name))) continue;
                const value = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name as ts.Expression;
                if (mayBeOptional(value) && noteField(node, name.text)) changed = true;
              }
            }
          }
        }
        if (
          ts.isBinaryExpression(node) &&
          (node.operatorToken.kind === ts.SyntaxKind.EqualsToken ||
            node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken ||
            node.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken ||
            node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken) &&
          mayBeOptional(node.right)
        ) {
          if (ts.isIdentifier(node.left)) {
            const symbol = symbolOf(node.left);
            if (symbol && !optionalSymbols.has(symbol)) {
              optionalSymbols.add(symbol);
              changed = true;
            }
          } else if (ts.isPropertyAccessExpression(node.left)) {
            const field = symbolOf(node.left.name);
            if (field && !optionalSymbols.has(field) && optionalInstanceField(field)) {
              // The checker narrows the field to the assigned read's bare
              // type, but the stored value can be undefined: reads keep the
              // stored union (runtimeOptionalClassField).
              optionalSymbols.add(field);
              changed = true;
            } else if (ts.isIdentifier(node.left.expression)) {
              const symbol = symbolOf(node.left.expression);
              if (symbol && noteFieldSymbol(symbol, node.left.name.text)) changed = true;
            }
          }
        }
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const callbackIndices = hofCallbackIndices(node.expression.name.text, node.arguments.length >= 2);
          const callback = node.arguments[0];
          if (callbackIndices !== null && callback !== undefined && !ts.isSpreadElement(callback)) {
            const receiverNode = node.expression.expression;
            const receiverTs = this.typeOf(receiverNode);
            let receiver = this.mapTypeOf(receiverTs);
            // An array method after an optional-chain guard only runs on the
            // present receiver. The checker includes the chain's short-circuit
            // undefined in intermediate call types, so use the same narrowed
            // receiver the method lowerer sees when promoting HOF callbacks.
            if (
              receiver?.kind === "union" &&
              (node.expression.questionDotToken !== undefined || isOptionalChainTail(this, node))
            ) {
              receiver = this.mapTypeOf(this.checker.getNonNullableType(receiverTs));
            }
            const tuple = receiver?.kind === "record" && this.shapes.get(receiver.shapeId)?.tuple === true;
            // A JS/evolving-any array may have acquired a precise FLOW type
            // at this call while its actual binding remains a checked-dynamic
            // array. Its callback consumes DYN values through runtime method
            // dispatch, so widening that callback to the native array value
            // ABI makes it impossible to box back into DYN. Judge a simple
            // binding by its declaration type, the same storage fact local
            // declaration lowering uses.
            let nativeArrayReceiver = receiver?.kind === "array" || tuple;
            if (nativeArrayReceiver && ts.isIdentifier(receiverNode)) {
              const receiverSymbol = symbolOf(receiverNode);
              const declaration = receiverSymbol ? this.checker.valueDeclarationOf(receiverSymbol) : undefined;
              if (declaration && ts.isVariableDeclaration(declaration)) {
                const declared = this.mapTypeOf(this.typeOf(declaration.name));
                if (declared?.kind !== "array" && !(declared?.kind === "record" && this.shapes.get(declared.shapeId)?.tuple === true)) {
                  nativeArrayReceiver = false;
                }
              }
            }
            if (nativeArrayReceiver) {
              if (promoteHofCallback(callback, callbackIndices)) changed = true;
              const method = node.expression.name.text;
              if ((method === "reduce" || method === "reduceRight") &&
                  (node.arguments.length < 2 || callbackReturnsOptional(callback))) {
                if (promoteHofCallback(callback, [0, 1])) changed = true;
                const result = this.runtimeOptionalType(this.irTypeOf(node));
                const previous = this.runtimeOptionalReduceTypes.get(node);
                if (!previous || !typeEquals(previous, result)) {
                  this.runtimeOptionalReduceTypes.set(node, result);
                  changed = true;
                }
              }
            }
          }
        }
        if (
          ts.isCallExpression(node) &&
          (ts.isIdentifier(node.expression) || ts.isPropertyAccessExpression(node.expression))
        ) {
          const symbol = callableSymbolOf(node.expression);
          if (!symbol) return;
          const sig = signatureBySymbol.get(symbol);
          if (!sig) {
            // A generic function has one signature per instance. A possibly
            // missing argument at a slot declared as a bare type parameter
            // binds that parameter with undefined for this call's instance.
            const generic = this.genericFnsBySymbol.get(symbol);
            if (generic) {
              const slots = bareTypeParameterSlots(generic);
              if (!slots || node.arguments.some(ts.isSpreadElement)) return;
              node.arguments.forEach((arg, i) => {
                const parameter = slots.params[i];
                if (!parameter || !mayBeOptional(arg)) return;
                let bound = this.runtimeOptionalGenericArguments.get(node);
                if (!bound) this.runtimeOptionalGenericArguments.set(node, (bound = new Set()));
                if (bound.has(parameter)) return;
                bound.add(parameter);
                changed = true;
              });
              return;
            }
            // A direct call of a function-valued const (`const show = (n:
            // number) => ...`) or of a function declared inside another
            // function (upstream 4b5a661921): a possibly missing argument
            // widens that parameter, as for a callback the same value is
            // passed as. Fork: a const binding stands in for upstream's
            // never-reassigned analysis.
            if (!ts.isIdentifier(node.expression)) return;
            const declaration = this.checker.valueDeclarationOf(symbol);
            const value = nestedFunctionDeclaration(symbol) ??
              (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer &&
                (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0
                ? peel(declaration.initializer)
                : null);
            if (!value || !(ts.isArrowFunction(value) || ts.isFunctionExpression(value) || ts.isFunctionDeclaration(value))) return;
            // Optional, defaulted and rest parameters keep their own ABI. A
            // declaration's signature is its own (lambdaSignature), so its
            // plain parameters widen beside them; a function-valued const's
            // binding type is not rebuilt around such a slot.
            const ownAbi = (parameter: ts.ParameterDeclaration): boolean =>
              parameter.questionToken !== undefined || parameter.initializer !== undefined || parameter.dotDotDotToken !== undefined;
            if (ts.isFunctionDeclaration(value) ? node.arguments.some(ts.isSpreadElement) : value.parameters.some(ownAbi)) return;
            const indices = node.arguments.flatMap((arg, i) =>
              !ts.isSpreadElement(arg) && value.parameters[i] !== undefined && !ownAbi(value.parameters[i]!) && mayBeOptional(arg) ? [i] : []);
            if (indices.length > 0 &&
                promoteHofCallback(node.expression, indices, undefined, ts.isFunctionDeclaration(value) ? value : null)) changed = true;
            return;
          }
          // JSDoc describes the usual value, not a runtime arity check.
          // A short JavaScript call still passes undefined. Widen only the
          // observed slots before bodies lower so both caller and callee
          // agree on that value's representation.
          const callee = functionDeclBySymbol.get(symbol);
          if (callee && isJsSourceFile(callee.getSourceFile()) && !node.arguments.some(ts.isSpreadElement)) {
            for (let i = 0; i < sig.params.length; i++) {
              const arg = node.arguments[i];
              if (arg && (this.typeOf(arg).flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) === 0) continue;
              const family = familyBySymbol.get(symbol);
              if (family) optionalMethodFamilies.add(family);
              for (const target of familyBySymbol.get(symbol) ?? [symbol]) {
                const shape = signatureBySymbol.get(target)?.params[i];
                if (!shape || shape.mode !== "required") continue;
                const widened = addUndefined(shape.type);
                if (typeEquals(shape.type, widened)) continue;
                shape.type = widened;
                const parameter = functionDeclBySymbol.get(target)?.parameters[i];
                if (parameter) {
                  for (const bound of boundIdentifiersOf(parameter.name)) {
                    const boundSymbol = symbolOf(bound);
                    if (boundSymbol) {
                      optionalSymbols.add(boundSymbol);
                      if (ts.isIdentifier(parameter.name)) this.runtimeOptionalBindingTypes.set(boundSymbol, shape.type);
                    }
                  }
                }
                changed = true;
              }
            }
          }
          const restAt = sig.params.findIndex((shape) =>
            shape.mode === "rest" || shape.mode === "dynRest" || shape.mode === "islandRest" || shape.mode === "arguments");
          node.arguments.forEach((arg, argumentIndex) => {
              const i = restAt >= 0 && argumentIndex >= restAt ? restAt : argumentIndex;
              const shape = sig.params[i];
              const callbackSlot = shape?.type;
              if (callbackSlot?.kind === "func" && !ts.isSpreadElement(arg)) {
                const optionalCallbackParams = callbackSlot.params.flatMap((type, index) =>
                  type.kind === "union" && this.armTag(type.unionId, UNDEFINED_T) >= 0 ? [index] : []);
                if (optionalCallbackParams.length > 0 && promoteHofCallback(arg, optionalCallbackParams)) {
                  changed = true;
                }
              }
              if (ts.isSpreadElement(arg) || !mayBeOptional(arg) || !shape) return;
              if (i === restAt) {
                // A rest binding always receives an array. An unchecked
                // argument can make its elements undefined, not the pack.
                // Keep every virtual implementation on the same array ABI.
                for (const target of familyBySymbol.get(symbol) ?? [symbol]) {
                  const rest = signatureBySymbol.get(target)?.params[i];
                  if (rest?.mode !== "rest" || rest.type.kind !== "array") continue;
                  const widened = arrayOf(addUndefined(rest.type.elem));
                  if (typeEquals(rest.type, widened)) continue;
                  rest.type = widened;
                  const parameter = functionDeclBySymbol.get(target)?.parameters[i];
                  if (parameter && ts.isIdentifier(parameter.name)) {
                    const bound = symbolOf(parameter.name);
                    if (bound) this.runtimeOptionalBindingTypes.set(bound, widened);
                  }
                  changed = true;
                }
                return;
              }
              // A virtual slot has one argument representation, even when
              // the unchecked read reaches only a base-typed call site.
              // Promote every implementation and its parameter bindings so
              // downstream calls and returns see the same optional value.
              const family = familyBySymbol.get(symbol);
              if (family) optionalMethodFamilies.add(family);
              for (const target of family ?? [symbol]) {
                const parameterShape = signatureBySymbol.get(target)?.params[i];
                if (!parameterShape) continue;
                parameterShape.type = addUndefined(parameterShape.type);
                const set = optionalParams.get(target) ?? new Set<number>();
                const before = set.size;
                set.add(i);
                optionalParams.set(target, set);
                if (set.size !== before) {
                  changed = true;
                  const parameter = functionDeclBySymbol.get(target)?.parameters[i];
                  if (parameter) {
                    for (const bound of boundIdentifiersOf(parameter.name)) {
                      const boundSymbol = symbolOf(bound);
                      if (boundSymbol && !optionalSymbols.has(boundSymbol)) {
                        optionalSymbols.add(boundSymbol);
                        changed = true;
                      }
                    }
                  }
                }
              }
          });
        }
      };
      for (const node of sitesOf(sf)) scan(node);
      return changed;
    };
    const scanReturns = (symbol: ts.Symbol, decl: ts.FunctionLikeDeclaration): boolean => {
      let changed = false;
      for (const expression of returnsOf(decl)) {
        // (noteGenericReturn looks at generic functions and the methods of generic classes.)
        const generic = (decl.typeParameters?.length ?? 0) > 0 || ts.isMethodDeclaration(decl) && ts.isClassDeclaration(decl.parent) && (decl.parent.typeParameters?.length ?? 0) > 0;
        if ((mayBeOptional(expression) || !generic && untypedLookup(expression)) && !optionalReturns.has(symbol)) {
          optionalReturns.add(symbol);
          changed = true;
        }
        if (!nullReturns.has(symbol) && answersNull(expression)) {
          nullReturns.add(symbol);
          changed = true;
        }
        const arithmetic = optionalStringArithmeticType(expression);
        if (arithmetic && !arithmeticReturns.has(symbol)) {
          arithmeticReturns.set(symbol, arithmetic);
          changed = true;
        }
      }
      return changed;
    };
    // A `var` that code can read before its first store holds undefined there, whatever its declared type.
    // Import-cycle members read each other's vars before their declarations ran too (module-tdz.ts).
    for (const symbol of new Set([...earlyReadVarSymbols(this, sourceFiles, this.earlyReadRefs), ...this.earlyTdz.vars])) {
      const declaration = this.checker.valueDeclarationOf(symbol);
      let mapped: IrType | null = null;
      try { mapped = declaration && ts.isVariableDeclaration(declaration) ? this.mapTypeOf(this.typeOf(declaration.name)) : null; } catch { mapped = null; }
      if (mapped?.kind === "record" && recordTextCodecClass(this.shapes.get(mapped.shapeId)!)) continue; // text codec bindings keep their own presence-checked storage
      // A JS binding holding a collection or class instance keeps its storage: JS builds those values checked-dynamic,
      // and the undefined-armed typed slot could not take them (react-dom's `var nonDelegatedEvents = new Set(…)`).
      if (declaration && isJsSourceFile(declaration.getSourceFile()) &&
          (mapped?.kind === "set" || mapped?.kind === "map" || mapped?.kind === "object")) continue;
      optionalSymbols.add(symbol);
      this.earlyReadVars.add(symbol);
    }
    let changed = true;
    while (changed) {
      changed = false;
      // An analysis pre-pass: a type it cannot map skips the file (the real
      // lowering reports the diagnostic at the use).
      for (const sf of sourceFiles) {
        try { if (scanFile(sf)) changed = true; } catch (err) { if (!(err instanceof PoisonError)) throw err; }
      }
      for (const [symbol, decl] of functionDeclBySymbol) if (scanReturns(symbol, decl)) changed = true;
      const noteGenericReturn = (symbol: ts.Symbol, decl: ts.FunctionLikeDeclaration): void => {
        if (optionalReturns.has(symbol) || isJsSourceFile(decl.getSourceFile())) return;
        if (!returnsOf(decl).some((returned) => genericMayBeOptional(returned) || untypedLookup(returned))) return;
        optionalReturns.add(symbol);
        this.runtimeOptionalGenericReturns.add(decl);
        changed = true;
      };
      for (const [symbol, info] of this.genericFnsBySymbol) noteGenericReturn(symbol, info.decl);
      // Generic methods and methods of a generic class collect with their
      // class, after this analysis; their result admits undefined there.
      for (const method of genericClassMethods) {
        const symbol = method.name ? symbolOf(method.name) : null;
        if (symbol) noteGenericReturn(symbol, method);
      }
      for (const fn of tsLambdas) {
        // An annotated return is the author's contract, as for parameters.
        // A nested function declaration widens an annotated result too, as
        // the same declaration does at module level (scanReturns).
        const declared = ts.isFunctionDeclaration(fn);
        if ((fn.type && !declared) || !bodyReturnsOptional(fn)) continue;
        let mapped: IrType | null = null;
        try { mapped = this.mapTypeOf(this.typeOf(fn)); } catch (err) { if (!(err instanceof PoisonError)) throw err; }
        if (mapped?.kind !== "func") continue;
        const previous = this.runtimeOptionalFunctionReturnType(fn, mapped.ret);
        // The name calls of this function go through: a declaration's own,
        // or the unannotated binding a lambda initializes.
        const binding = fn.parent;
        const bindingName = declared
          ? (fn as ts.FunctionDeclaration).name
          : ts.isVariableDeclaration(binding) && binding.initializer === fn && !binding.type && ts.isIdentifier(binding.name)
            ? binding.name
            : undefined;
        const bindingSymbol = bindingName && ts.isIdentifier(bindingName) ? symbolOf(bindingName) : null;
        // An async function called through its name settles its promise with
        // the missing element, as an async declaration at module level does;
        // an inline async callback keeps the slot's promise type.
        if (previous.kind === "promise" && bindingSymbol) {
          const settled: IrType = { kind: "promise", inner: this.runtimeOptionalType(previous.inner) };
          if (!typeEquals(previous, settled)) {
            this.runtimeOptionalFunctionReturns.set(fn, settled);
            changed = true;
          }
          if (!optionalReturns.has(bindingSymbol)) {
            optionalReturns.add(bindingSymbol);
            changed = true;
          }
          continue;
        }
        // Async, generator and void bodies keep their own result shapes.
        if (previous.kind === "promise" || previous.kind === "generator" || previous.kind === "void") continue;
        const next = this.runtimeOptionalType(previous);
        if (!typeEquals(previous, next)) {
          this.runtimeOptionalFunctionReturns.set(fn, next);
          changed = true;
        }
        // Calls through the lambda's own binding (`const get = () => v; get()`) produce the same optional result as a
        // declared function's. The result may have been widened before this pass, with the function's parameter
        // (promoteHofCallback): the binding answers the widened result either way.
        if (bindingSymbol && !typeEquals(next, mapped.ret) && next.kind === "union" && this.armTag(next.unionId, UNDEFINED_T) >= 0 &&
            !optionalReturns.has(bindingSymbol)) {
          optionalReturns.add(bindingSymbol);
          changed = true;
        }
      }
      for (const fn of jsLambdas) {
        if (!bodyReturnsOptional(fn)) continue;
        const mapped = this.mapTypeOf(this.typeOf(fn));
        if (mapped?.kind !== "func") continue;
        const previous = this.runtimeOptionalFunctionReturnType(fn, mapped.ret);
        if (previous.kind === "generator") continue;
        const next = previous.kind === "promise"
          ? { ...previous, inner: this.runtimeOptionalType(previous.inner) }
          : this.runtimeOptionalType(previous);
        if (!typeEquals(previous, next)) {
          this.runtimeOptionalFunctionReturns.set(fn, next);
          changed = true;
        }
      }
      // Every implementation of a virtual slot must retain the same ABI,
      // including when just one body forwards an omitted parameter.
      // (experimentalTsUntyped: or answers a missing element.)
      if (tsUntyped()) for (const family of methodFamilies.values()) if (family.some((symbol) => symbol !== family[0])) optionalMethodFamilies.add(family);
      for (const family of optionalMethodFamilies) {
        if (!family.some((symbol) => optionalReturns.has(symbol))) continue;
        if (family.some((symbol) => nullReturns.has(symbol))) for (const symbol of family) nullReturns.add(symbol);
        for (const symbol of family) {
          if (!optionalReturns.has(symbol)) {
            optionalReturns.add(symbol);
            changed = true;
          }
        }
      }
    }
    for (const [symbol, sig] of signatureBySymbol) {
      const params = optionalParams.get(symbol);
      if (params) {
        for (const i of params) {
          const shape = sig.params[i];
          if (shape) shape.type = addUndefined(shape.type);
        }
      }
      if (optionalReturns.has(symbol)) {
        const missing = (type: IrType): IrType => nullReturns.has(symbol) ? withUnitArm(addUndefined(type), "nullT", this.unions) ?? addUndefined(type) : addUndefined(type);
        const next = sig.returnType.kind === "promise"
          ? { kind: "promise" as const, inner: missing(sig.returnType.inner) }
          : missing(sig.returnType);
        sig.returnType = next;
        if (sig.top) sig.top.returnType = next;
        if (sig.method) sig.method.ret = next;
        for (const own of instanceSignatures.get(symbol) ?? []) {
          if (own !== sig.method) own.ret = own.ret.kind === "promise" ? { kind: "promise", inner: addUndefined(own.ret.inner) } : addUndefined(own.ret);
        }
        // Instantiations made later answer the same.
        if (instanceSignatures.has(symbol)) for (const decl of this.checker.declarationsOf(symbol)) {
          const owner = decl.parent;
          if (owner && (ts.isClassDeclaration(owner) || ts.isClassExpression(owner)) && owner.typeParameters) this.runtimeOptionalGenericReturns.add(decl);
        }
      }
      const arithmetic = arithmeticReturns.get(symbol);
      if (arithmetic && sig.returnType.kind !== "promise") {
        sig.returnType = arithmetic;
        if (sig.top) sig.top.returnType = arithmetic;
        if (sig.method) sig.method.ret = arithmetic;
        const decl = functionDeclBySymbol.get(symbol);
        if (decl) this.runtimeOptionalFunctionReturns.set(decl, arithmetic);
      }
    }
    for (const [declaration, global] of this.globalsByDeclNode) {
      if (global.type.kind !== "func" || !ts.isBinaryExpression(declaration) || !isJsSourceFile(declaration.getSourceFile())) continue;
      const value = peel(declaration.right);
      if (!ts.isFunctionExpression(value) && !ts.isArrowFunction(value)) continue;
      global.type = { ...global.type, ret: this.runtimeOptionalFunctionReturnType(value, global.type.ret) };
    }
    for (const sf of sourceFiles) {
      // A construct the mapping refuses records its diagnostic and poisons: the rest of this file's walk is moot.
      try {
      ts.walkPreorder(sf, (node) => {
        if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name)) return;
        const symbol = symbolOf(node.name);
        if (!symbol) return;
        if (!node.type && !hasJsTypeAnnotation(node) && node.initializer &&
            (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
            (isJsSourceFile(sf) || this.runtimeOptionalFunctionReturns.has(node.initializer))) {
          const global = this.globalsBySymbol.get(symbol);
          if (global?.type.kind === "func") global.type = { ...global.type, ret: this.runtimeOptionalFunctionReturnType(node.initializer, global.type.ret) };
          // A binding whose parameter a possibly missing argument widened
          // (promoteHofCallback) carries its own function type, built from
          // the checker's result: it takes the widened result as well, so a
          // call through the binding is typed as the closure it calls.
          const promoted = this.runtimeOptionalBindingTypes.get(symbol);
          if (promoted?.kind === "func") {
            this.runtimeOptionalBindingTypes.set(symbol, { ...promoted, ret: this.runtimeOptionalFunctionReturnType(node.initializer, promoted.ret) });
          }
        }
        if (!node.type && !hasJsTypeAnnotation(node) && node.initializer && ts.isIdentifier(node.initializer)) {
          const global = this.globalsBySymbol.get(symbol);
          const current = global?.type ?? this.mapTypeOf(this.typeOf(node.name));
          const source = current?.kind === "func" ? signatureOf(node.initializer) : null;
          if (source && current?.kind === "func") {
            const promoted: IrType = { ...current, params: source.params.filter((param) => param.mode !== "dynRest" && param.mode !== "arguments").map((param) => param.type), ret: source.returnType };
            this.runtimeOptionalBindingTypes.set(symbol, promoted);
            if (global) global.type = promoted;
          }
        }
        // A module-level `let` declared without an initializer holds undefined from its declaration until the first
        // assignment, and a function may read it then (tsc's definite-assignment analysis does not reach into
        // functions: a renderer's `let create: Factory; ... if (!create) create = await load()`).
        if (!node.initializer && ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Let) !== 0 &&
            ts.isVariableStatement(node.parent.parent) && ts.isSourceFile(node.parent.parent.parent) && this.globalsBySymbol.has(symbol)) {
          optionalSymbols.add(symbol);
        }
        const fields = optionalFields.get(symbol);
        if (!dynamicObjectEntryRows.has(symbol) && !optionalSymbols.has(symbol) && !fields) return;
        const current = this.mapTypeOf(this.typeOf(node.name));
        if (!current) return;
        let promoted = dynamicObjectEntryRows.has(symbol) ? DYN : current;
        if (!dynamicObjectEntryRows.has(symbol) && optionalSymbols.has(symbol)) promoted = addUndefined(promoted);
        if (promoted.kind === "func" && node.initializer && ts.isIdentifier(node.initializer)) {
          const sourceSig = signatureOf(node.initializer);
          if (sourceSig) {
            promoted = {
              ...promoted,
              params: sourceSig.params.filter((p) => p.mode !== "dynRest").map((p) => p.type),
              ret: sourceSig.returnType,
            };
          }
        }
        if (fields && promoted.kind === "record") {
          for (const field of fields) {
            const source = promoted.kind === "record"
              ? this.shapes.get(promoted.shapeId)?.fields.find((f) => f.name === field)
              : undefined;
            if (!source) continue;
            promoted = this.runtimeOptionalRecordField(promoted, field, addUndefined(source.type));
          }
        }
        if (!typeEquals(promoted, current)) {
          const global = ts.isIdentifier(node.name) ? this.globalOf(node.name) : this.globalsBySymbol.get(symbol);
          // A global registered dyn (the JavaScript boundary rule's, an untyped variable's, the checked-dynamic
          // fallback's) already holds undefined; the checker's type would narrow it again, after bodies lowered
          // against dyn and before its declaration statement makes it dyn once more.
          if (global && global.type.kind === "dyn") return;
          this.runtimeOptionalBindingTypes.set(symbol, promoted);
          if (global) {
            global.type = promoted;
            this.runtimeOptionalGlobals.add(global);
          }
        } else if (promoted.kind === "union" && this.armTag(promoted.unionId, UNDEFINED_T) >= 0) {
          const global = ts.isIdentifier(node.name) ? this.globalOf(node.name) : this.globalsBySymbol.get(symbol);
          if (global) this.runtimeOptionalGlobals.add(global);
        }
      });
      } catch (err) { if (!(err instanceof PoisonError)) throw err; }
    }
    for (const symbol of optionalSymbols) this.runtimeOptionalAssignedSymbols.add(symbol);
  }

  run(): LowerResult {
    const parts = this.splitFiles();
    this.narrowing.setFiles(parts.map((fp) => fp.sf));
    // The coverage remainder deliberately visits every body that reachable
    // emit skipped. Those files are already phase-managed, so an ordinary
    // checker miss would stay a one-node IPC query instead of falling back
    // to the facade's whole-file batch. Coverage has no dead-body boundary
    // to preserve: prime each complete file now, reusing the answers the
    // reachable pass already memoized and batching only the cold remainder.
    if (this.remainder) {
      for (const fp of parts) this.checker.prefetchSourceFile(fp.sf);
    }
    this.prepareInterfaceClassArms(parts);
    this.analyzeEarlyTdz(parts);
    this.computeSloppyFiles(parts);
    this.collectProgram(parts);
    this.analyzeRuntimeOptionalArrayReads(parts);
    // Decorated classes analyze AFTER the whole collection pass: a
    // decorator's return type may name a subclass declared below the
    // class, and reference lowering needs each class's rebindability
    // (valueGlobalId) settled before any body lowers.
    for (const info of this.classes.values()) analyzeClassDecoration(this, info);
    this.prepareModuleInits(parts);
    prepareCjsModuleGraph(this, parts);

    const functions: IrFunction[] = [];
    for (const fp of parts) {
      for (const decl of fp.fnDecls) {
        // Overload signatures / ambient declarations are type-world (no
        // body to lower — and they share the implementation's symbol, so
        // counting them as skips would double-count the declaration).
        if (!decl.body) continue;
        // Generic functions have no body of their own: they are lowered
        // per-instantiation, on demand, from the worklist below.
        const declSymbol = declSymbolOf(this, decl);
        if (declSymbol && this.genericFnsBySymbol.has(declSymbol)) continue;
        // Mixin functions likewise: no signature, no body of their own —
        // calls instantiate the class inside per site (lower-mixins.ts).
        if (this.mixinFnShapes.get(decl)) continue;
        const sig = declSymbol ? this.fnSigsBySymbol.get(declSymbol) : undefined;
        // A body nothing reaches never lowers: its constructs can't fail
        // the build and it leaves no trace in the emitted LLVM.
        if (sig && !this.wantBody(sig.name)) continue;
        const fn = this.lowerFunction(decl);
        if (fn) functions.push(fn);
        else if (this.countsSkips()) this.stats.functionsSkipped++;
      }
      for (const decl of fp.classDecls) {
        const info = this.classes.get(this.classNamer(decl));
        if (info) functions.push(...this.lowerClassMembers(info));
        else if (this.countsSkips()) this.stats.functionsSkipped++;
      }
    }

    // Each file's top-level statements form its run-once init function.
    // %main calls only the ENTRY's init: each init's hoisted import header
    // runs its dependencies (npm island loads at their import positions),
    // inline require statements call theirs mid-body, and the guards make
    // revisits cache hits — Node's evaluation order over the WHOLE graph
    // falls out of the nesting. The coverage remainder skips them — they
    // are reachable by definition, already counted by reachable emit.
    if (!this.remainder) {
      for (const fp of parts) {
        functions.push(this.lowerFileInit(fp.sf, fp.topStmts, this.initNameOf.get(fp.sf)!));
      }
      functions.push(this.buildMain());
    }
    // Class EXPRESSIONS collected while the inits lowered: their members
    // lower here, wantBody-gated like declaration members (nested class
    // expressions inside these bodies are fenced, so the list is stable).
    // Monomorphization worklists: every site above queued the generic
    // instances it needs — function instances (calls, pinned values) and
    // class instantiations (type references) — and lowering any instance
    // body can queue more of EITHER kind (generic functions constructing
    // generic classes, generic methods calling generic functions) — the
    // index loops run to the joint fixpoint. Same-key recursion re-uses
    // its own entry; polymorphic recursion is cut off by
    // MAX_GENERIC_DEPTH (generic classes by MAX_GENERIC_INSTANCES).
    {
      let ec = 0;
      let gc = 0;
      let gi = 0;
      let es = 0;
      ensureMemberReaders(this);
      const classDispatch = new ClassDynamicDispatch();
      this.objectDispatch = classDispatch;
      // Scalar replacement of fresh tuples destructured at once (tuple-return-inline.ts), on native dyn.
      const tupleInliner = nativeDyn() && process.env["SCRIPTC_NO_TUPLE_INLINE"] !== "1" ? new TupleReturnInliner((u, a) => this.armTag(u, a)) : null;
      let dispatchChanged = !this.remainder;
      while (
        dispatchChanged ||
        ec < this.exprClasses.length ||
        gc < this.genericClassInstances.length ||
        gi < this.instantiationQueue.length ||
        es < this.emitSpecQueue.length
      ) {
        while (ec < this.exprClasses.length) {
          functions.push(...this.lowerClassMembers(this.exprClasses[ec++]!));
        }
        while (gc < this.genericClassInstances.length) {
          functions.push(...this.lowerClassMembers(this.genericClassInstances[gc++]!));
        }
        while (gi < this.instantiationQueue.length) {
          const { info, inst } = this.instantiationQueue[gi++]!;
          // A body-level poison outside the per-statement catches (a
          // generic method's this/super fence, a fenced parameter
          // default): the diagnostic is recorded — the instance skips
          // like a signature-blocked function (lowerFunction's rule).
          try {
            functions.push(this.lowerGenericInstance(info, inst));
          } catch (e) {
            if (!(e instanceof PoisonError)) throw e;
          }
        }
        // Emit-override specializations queued by the emit sites above (a
        // body can queue more — the super-forward chain — and generic
        // instances of its own; the joint fixpoint covers both).
        while (es < this.emitSpecQueue.length) {
          try {
            const fn = lowerEmitOverrideSpec(this, this.emitSpecQueue[es++]!);
            if (fn) functions.push(fn);
          } catch (e) {
            if (!(e instanceof PoisonError)) throw e;
          }
        }
        if (tupleInliner && !this.remainder) tupleInliner.process([...functions, ...this.liftedFns, ...this.implicitFns]);
        dispatchChanged = !this.remainder && classDispatch.process(this, [
          ...functions, ...this.liftedFns, ...this.implicitFns,
        ]);
      }
    }
    // Lambdas lifted while lowering any of the above (plus synthetic
    // array-HOF loop functions, which ride the same list), and the
    // implicit-any instances lowered eagerly at their first call sites.
    // The native host's compiled Array constructor value (the emitter's inherited `constructor` of an array, `Array` read as a value).
    if (hostHandlesEnabled() && nativeDyn()) { ensureArrayConstructorValue(this, { file: "", start: 0, end: 0 }); ensureObjectConstructorValue(this, { file: "", start: 0, end: 0 }); ensurePrimitiveCtorValues(this, { file: "", start: 0, end: 0 }); ensureSymbolCtorValue(this, { file: "", start: 0, end: 0 }); }
    functions.push(...this.liftedFns);
    functions.push(...this.implicitFns);

    if (this.remainder) {
      // Deferred collection diagnostics nothing flushed — declarations no
      // reference ever made relevant. They belong to the unreached group
      // (collection order keeps them deterministic).
      for (const [symbol, diags] of this.deferredDiags) {
        if (this.alreadyFlushed.has(symbol)) continue;
        for (const d of diags) this.pushDiag(d);
      }
      return {
        module: null,
        diagnostics: this.diags,
        runtimeFences: this.runtimeFences,
        stats: this.stats,
        ...(this.statsByFile.size > 0 ? { statsByFile: this.statsByFile } : {}),
        ...(this.provenanceElided.length > 0 ? { provenanceElided: this.provenanceElided } : {}),
        ...(this.npmBuiltins ? { npmBuiltins: this.npmBuiltins } : {}),
        ...(this.npmLazyTraps ? { npmLazyTraps: this.npmLazyTraps } : {}),
      };
    }

    return this.finishModule(functions);
  }

  /** Final retention, pruning, and module assembly shared by ordinary emit
   * and the retained reachability worklist. */
  finishModule(functions: IrFunction[]): LowerResult {
    nameNodeFetch(this, functions);
    // experimentalCheckedJsdoc: calls whose trusted arguments are held at their types take the typed clones.
    if (checkedJsdocEnabled()) rewriteCheckedJsdocCalls(functions, typedClonesOf(this));
    finalizeClassMethodValues(this, functions);
    trackClassFieldCreation(this, functions);
    foldClassArms(this, functions);
    // JavaScript that can add own properties to a runtime handle installs its property table (LLVM lane).
    applyHandleProperties(this, functions);

    // Globals typed by a class that never REGISTERED (a JS class whose
    // collection fenced — Symbol-keyed fields, an unsupported base): the
    // declaration statement and every use compiled to runtime fences, but
    // the collection-time global still carries the object type, and the
    // emitter would name a struct that does not exist — invalid C, the
    // compile-C escape family. The storage is dead by construction (the
    // initializing assign never lowered; reads cascade to their own
    // fences), so drop it — guarded by a reference scan, with the
    // validator's registration check as the backstop for anything that
    // does slip through with a live reference.
    const unregistered = new UnregisteredClassTypes(
      (id) => this.shapes.get(id), (id) => this.unions.get(id), (name) => this.classes.has(name),
    );
    const brokenGlobals = this.globalsList.filter((g) => unregistered.has(g.type));
    const brokenLocalFns = functions.filter((fn) =>
      fn.locals.some((l) => unregistered.has(l.type)),
    );
    if (brokenGlobals.length > 0 || brokenLocalFns.length > 0) {
      const referencedIn = (root: unknown): Set<string> => {
        const referenced = new Set<string>();
        const scan = (node: unknown): void => {
          if (node === null || typeof node !== "object") return;
          if (Array.isArray(node)) {
            for (const item of node) scan(item);
            return;
          }
          const rec = node as Record<string, unknown>;
          const id = rec["localId"];
          if (typeof id === "string") referenced.add(id);
          const catchId = rec["catchLocalId"];
          if (typeof catchId === "string") referenced.add(catchId);
          // Closure captures name their source locals as PLAIN STRINGS
          // (captures: string[]) — a captured broken-class local is live.
          if ((rec["kind"] === "closure" || rec["kind"] === "classRef") && Array.isArray(rec["captures"])) {
            for (const c of rec["captures"]) if (typeof c === "string") referenced.add(c);
          }
          for (const key of Object.keys(rec)) scan(rec[key]);
        };
        scan(root);
        return referenced;
      };
      if (brokenGlobals.length > 0) {
        const referenced = referencedIn(functions);
        for (const g of brokenGlobals) {
          if (referenced.has(g.id)) continue; // live reference — validator reports
          const i = this.globalsList.indexOf(g);
          if (i >= 0) this.globalsList.splice(i, 1);
        }
      }
      // LOCALS left behind the same way (`const countdown = new Countdown(...)`
      // inside an init body whose declaration fenced): the emitter declares
      // every local at function top, so an unreferenced one typed by the
      // unregistered class is the identical invalid-C escape.
      for (const fn of brokenLocalFns) {
        // Params and captures list their locals by id too — never prune
        // those out from under them.
        const referenced = referencedIn([fn.body, fn.params, fn.captures ?? [], fn.classCaptures ?? []]);
        fn.locals = fn.locals.filter(
          (l) => referenced.has(l.id) || !unregistered.has(l.type),
        );
      }
    }

    // Computed before the module gate: retention resolves every class name
    // the emitted program references, flushing deferred class diagnostics
    // that a reached type makes relevant.
    const artifacts = this.moduleArtifacts(functions);
    // Types still naming a class that never REGISTERED after retention's
    // flush (JS graphs whose class fences deferred to runtime — the
    // sentence-walker's path params, printer tables whose func-typed
    // fields spell the fenced class): the emitter would name a struct
    // that does not exist — the compile-C escape family. No instance of
    // such a class can ever exist (every construction site fenced), so
    // the slots are inert by construction: rewrite each to the f64 dummy
    // placeholder (boxNewC's uncollected-class stance, applied to unboxed
    // slots), uniformly across params/locals/globals/fields/body types so
    // every producer and consumer agrees. Programs with no unregistered
    // reference are untouched — byte-stability holds.
    const classFlags = this.earlyClassFlags();
    // Every registration path of an early lexical binding's storage carries its initialization flag (module-tdz.ts).
    for (const symbol of this.earlyTdz.lexical) {
      const g = this.globalsBySymbol.get(symbol);
      if (g !== undefined) g.tdzFlag = true;
    }
    // experimentalTsFences: what collection refused and no statement reported (a class no lowered code reaches) joins the
    // deferred list too; code that does use such a declaration has thrown its own refusal. Internal errors still fail.
    if (tsFencesEnabled()) {
      const captured = this.diags.splice(0);
      this.diags.push(...captured.filter((d) => d.code === "SC9001"));
      this.runtimeFences.push(...captured.filter((d) => d.code !== "SC9001"));
    }
    const module: IrModule | null =
      this.diags.length > 0
        ? null
        : {
            irVersion: 17, ...(browserTarget() ? { browser: true as const } : {}),
            // Node runs a CommonJS main synchronously: its first checkpoint drains nextTick callbacks before promise jobs.
            ...(!wasmGcLaneTarget() && entryIsCommonJs(this.entry) ? { commonJsEntry: true } : {}),
            ...(this.sloppyFiles.length > 0 ? { sloppyFiles: this.sloppyFiles } : {}),
            ...(this.sloppyStrictRanges.length > 0 ? { sloppyStrictRanges: this.sloppyStrictRanges } : {}),
            sourceFile: this.entry.fileName,
            functions,
            classes: artifacts.classes,
            records: artifacts.records,
            ...((): { closedStringFields?: string[] } => {
              const ids = new Set(artifacts.records.map((r) => r.id));
              const closed = this.shapes.closedStringFields().filter((k) => ids.has(k.slice(0, k.indexOf("."))));
              return closed.length ? { closedStringFields: closed } : {};
            })(),
            unions: artifacts.unions,
            // Globals made while bodies lowered (class prototypes, static data, template strings) are listed by id, not by when a body asked.
            globals: [...this.globalsList].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
            ...(this.npmEmbedded ? { embedded: this.npmEmbedded } : {}),
            entry: ENTRY_NAME,
            ...(this.usesWorkers ? { workers: true } : {}),
            ...(this.ffiImports.length > 0 ? { ffiImports: [...this.ffiImports] } : {}),
            ...((): { intrinsics?: IrIntrinsicModule[] } => {
              const out: IrIntrinsicModule[] = [];
              for (const sf of this.moduleOrder) {
                const tag = this.fileTag.get(sf);
                const pragma = tag ? intrinsicPragma(sf.text) : null;
                if (pragma) out.push({ tag: tag!, ...pragma, file: sf.fileName });
              }
              return out.length ? { intrinsics: out } : {};
            })(),
            ...(this.objectUnit ? {
              objectHierarchy: this.objectHierarchy(), objectDispatch: this.objectDispatchState(), ...this.objectRevision(),
              ...(this.objectArmsDigest() !== null ? { objectArms: this.objectArmsDigest()! } : {}),
              objectUnits: this.objectUnitNames,
              objectDeferred: this.deferredModuleInitializers?.deferredKeys() ?? [],
              objectDemands: [...this.deferredModuleInitializers?.foreignDemands ?? []].sort(),
            } : {}),
          };
    // Not in object mode: another unit may name a copy without having lowered its body.
    if (module && !this.objectUnit) dropReplacedCopies(module, this.replacedCopies);
    if (module) sanitizeUnregisteredClassTypes(module, (name) => this.classes.has(name), tsFencesEnabled());
    if (module && tsFencesEnabled()) stubRefusedFunctions(module);
    if (module && tsUntyped()) shareChecks(module);
    // Early classes are checked through initialization flags on both lanes; the LLVM backend checks early lexical bindings that
    // way too, where the WasmGC emitter checks their tdzFlag itself (module-init-flags.ts).
    if (module) {
      lowerEarlyBindingFlags(module, new Map([...this.initNameOf].map(([sf, name]) => [sf.fileName, name])), !wasmGcLaneTarget(), classFlags);
    }
    // Execution tiers from the final bodies (ir/tiers.ts): upstream's validator
    // holds static-tier functions to the boundary vocabulary (invariant I1).
    // A function's tier is not serialized and no backend of this fork reads it.
    assignLegacyTiers(functions);
    deferredSink()?.(this.runtimeFences);
    return {
      module,
      diagnostics: this.diags,
      runtimeFences: this.runtimeFences,
      stats: this.stats,
      ...(this.statsByFile.size > 0 ? { statsByFile: this.statsByFile } : {}),
      ...(this.provenanceElided.length > 0 ? { provenanceElided: this.provenanceElided } : {}),
      ...(this.npmBuiltins ? { npmBuiltins: this.npmBuiltins } : {}),
      ...(this.npmLazyTraps ? { npmLazyTraps: this.npmLazyTraps } : {}),
    };
  }

  /** True when `t` (recursively) names a class instance type with no
   * registered ClassInfo — the shape of a JS class whose collection fenced.
   * Used by run()'s global pruning; shapes/unions recurse with a seen-set
   * (interned ids can nest). */
  typeNamesUnregisteredClass(t: IrType, seen: Set<string> = new Set()): boolean {
    switch (t.kind) {
      case "object":
        return !this.classes.has(t.className);
      case "array":
      case "set":
        return this.typeNamesUnregisteredClass(t.elem, seen);
      case "map":
        return (
          this.typeNamesUnregisteredClass(t.key, seen) ||
          this.typeNamesUnregisteredClass(t.value, seen)
        );
      case "promise":
        return this.typeNamesUnregisteredClass(t.inner, seen);
      case "func":
        return (
          t.params.some((p) => this.typeNamesUnregisteredClass(p, seen)) ||
          this.typeNamesUnregisteredClass(t.ret, seen)
        );
      case "record": {
        if (seen.has(t.shapeId)) return false;
        seen.add(t.shapeId);
        const shape = this.shapes.get(t.shapeId);
        if (!shape) return false;
        if (shape.indexValue && this.typeNamesUnregisteredClass(shape.indexValue, seen)) return true;
        return shape.fields.some((f) => this.typeNamesUnregisteredClass(f.type, seen));
      }
      case "union": {
        if (seen.has(t.unionId)) return false;
        seen.add(t.unionId);
        const def = this.unions.get(t.unionId);
        return !!def && def.arms.some((a) => this.typeNamesUnregisteredClass(a, seen));
      }
      default:
        return false;
    }
  }

  /** Whether run() counts a signature-blocked declaration in
   * stats.functionsSkipped: whole-program passes and the coverage
   * remainder do; an externally-gated emit pass leaves the counting to the
   * remainder (the declaration was never reached). */
  countsSkips(): boolean {
    return this.reachable === null || this.remainder;
  }

  /* ── reachability ─────────────────────────────────────────────────── */

  /** Reachable emit: computes the set of body names the program's entry
   * reaches and retains each body IR as it lowers. Seeds are the per-file
   * init bodies (top-level statements always run); edges fire from
   * RESOLUTION sites while a body lowers (noteEdge /
   * noteVirtualEdge) — direct calls, closure creation (a taken closure may
   * be called indirectly), `new`, super calls, accessor invocations, and
   * virtual dispatch. Recording at resolution time (not off the produced
   * IR) keeps edges from statements that later poison, so the callee's own
   * diagnostics still surface — the collect-everything invariant. Generic
   * instances ride the existing monomorphization queue (already
   * demand-driven) and lifted lambdas lower inline with their enclosing
   * body; both fire edges through the same hooks and are not units
   * themselves. */
  emitReachable(extraRoots?: readonly string[]): { reachable: Set<string>; result: LowerResult } {
    const stampOn = process.env["SCRIPTC_TIMING"] === "1";
    let stampLast = performance.now();
    const stamp = (phase: string): void => {
      if (!stampOn) return;
      const now = performance.now();
      process.stderr.write(`scriptc lowering ${JSON.stringify({ phase: `emitReachable.${phase}`, phase_ms: Math.round((now - stampLast) * 10) / 10 })}\n`);
      stampLast = now;
    };
    this.deferredModuleInitializers = new DeferredModuleInitializers();
    const parts = this.splitFiles();
    stamp("splitFiles");
    this.narrowing.setFiles(parts.map((fp) => fp.sf));
    // Direct lowering callers do not necessarily run program preflight.
    // Establish the same managed header/top-level batch here before
    // collection, while the production path simply finds warm memos.
    this.checker.prefetchSourceFileStructures(parts.map((fp) => fp.sf));
    // Signature collection may read the initializer type of a default whose
    // body type still admits undefined (for example `value =
    // process.env.VALUE`). The expression executes only when reached, but
    // that type query is mandatory now; batch hot defaults across ordinary
    // declarations before collectProgram visits their signatures.
    this.checker.prefetchCollectionTypes(
      parts.flatMap((fp) =>
        fp.fnDecls
          .filter((decl) => decl.body !== undefined && decl.typeParameters === undefined)
          .flatMap((decl) =>
            decl.parameters.flatMap((param) => param.initializer ? [param.initializer] : []),
          ),
      ),
    );
    // JavaScript class shapes are partly declared by constructor-body
    // assignments. Batch those collection-time queries across declarations
    // before collectProgram visits them one by one; reached body lowering
    // will reuse the same answers later.
    stamp("prefetch");
    this.prefetchClassCollection(parts.flatMap((fp) => fp.classDecls));
    stamp("prefetchClassCollection");
    const collectionEdges = new Set<string>();
    this.onEdge = (name) => { collectionEdges.add(name); };
    this.prepareInterfaceClassArms(parts);
    stamp("prepareInterfaceClassArms");
    this.analyzeEarlyTdz(parts);
    stamp("analyzeEarlyTdz");
    this.computeSloppyFiles(parts);
    stamp("computeSloppyFiles");
    this.collectProgram(parts);
    stamp("collectProgram");
    this.analyzeRuntimeOptionalArrayReads(parts);
    stamp("analyzeRuntimeOptionalArrayReads");
    // Decorated classes analyze post-collection here too: the %init seeds
    // lower the decoration calls, whose edges (decorator bodies, construct
    // thunks) reachable emit must see.
    for (const info of this.classes.values()) analyzeClassDecoration(this, info);
    this.prepareModuleInits(parts);
    prepareCjsModuleGraph(this, parts);
    stamp("prepareModuleInits+cjs");

    // Every lowerable body, by emitted-function name. The names double as
    // retained-function keys and are deterministic by construction
    // (qualified declaration names).
    const units = new Map<string, {
      order: number;
      roots: readonly ts.Node[];
      lower: () => IrFunction | null;
    }>();
    const bodyRoots = (...roots: (ts.Node | undefined | null)[]): ts.Node[] =>
      roots.filter((root) => root !== undefined && root !== null);
    const functionRoots = (decl: ts.FunctionLikeDeclaration): ts.Node[] => bodyRoots(
      ...decl.parameters.map((param) => param.initializer),
      decl.body,
    );
    const classCtorRoots = (info: ClassInfo): ts.Node[] => bodyRoots(
      ...(info.ctor?.parameters ?? []).map((param) => param.initializer),
      info.ctor?.body,
      ...info.fieldOrder.map((field) => field.initializer),
    );
    const classMemberRoots = (info: ClassInfo): ts.Node[] => {
      const roots = classCtorRoots(info);
      for (const { member } of this.classMethodMembers(info)) roots.push(...functionRoots(member));
      if (info.staticMethods) {
        for (const { member } of info.staticMethods.values()) roots.push(...functionRoots(member));
      }
      return roots;
    };
    let unitOrder = 0;
    for (const fp of parts) {
      for (const decl of fp.fnDecls) {
        // Overload signatures share the implementation's symbol (and so
        // its FnSig): only the with-body declaration is the unit, or the
        // signature's closure would shadow the implementation's.
        if (!decl.body) continue;
        const declSymbol = declSymbolOf(this, decl);
        if (!declSymbol || this.genericFnsBySymbol.has(declSymbol)) continue;
        const sig = this.fnSigsBySymbol.get(declSymbol);
        if (sig) {
          units.set(sig.name, {
            order: unitOrder++,
            roots: functionRoots(decl),
            lower: () => this.lowerFunction(decl),
          });
        }
      }
    }
    for (const info of this.classes.values()) {
      if (info.builtinError) continue; // runtime-provided; nothing lowers
      // Generic-class INSTANTIATIONS (and mixin instantiations) are
      // demand-driven, not units: their members lower unconditionally in
      // the instance drain below — the generic-fn instance rule.
      if (info.genericInstance || info.mixinInstance) continue;
      const cName = info.def.name;
      // A FAMILY has no constructor function and no instance members —
      // only its statics are units.
      if (!info.generic) {
        units.set(`%${cName}.constructor`, {
          order: unitOrder++,
          roots: classCtorRoots(info),
          // A class with no declaration (a type-only one) has no constructor to lower; only an object's header scan can
          // name its unit.
          lower: () => (info.localClass && !info.localClass.ready) || (info.decl === null && info.ctor === null) ? null : this.lowerClassCtor(info),
        });
        for (const { mName, member } of this.classMethodMembers(info)) {
          units.set(`%${cName}.${mName}`, {
            order: unitOrder++,
            roots: functionRoots(member),
            lower: () => info.localClass && !info.localClass.ready ? null : this.lowerClassMethodMember(info, member),
          });
        }
        for (const prop of info.throwingSetters) {
          units.set(`%${cName}.set:${prop}`, {
            order: unitOrder++,
            roots: [],
            lower: () => this.throwingSetterFn(info, prop),
          });
        }
        for (const prop of info.undefinedGetters ?? []) {
          units.set(`%${cName}.get:${prop}`, {
            order: unitOrder++,
            roots: [],
            lower: () => undefinedGetterFn(this, info, prop),
          });
        }
        for (const half of info.fieldAccessors ?? []) {
          units.set(`%${cName}.${half}`, {
            order: unitOrder++,
            roots: [],
            lower: () => fieldAccessorFn(this, info, half),
          });
        }
      }
      if (info.staticMethods) {
        for (const [name, entry] of info.staticMethods) {
          units.set(`%${cName}.static:${name}`, {
            order: unitOrder++,
            roots: functionRoots(entry.member),
            lower: () => lowerStaticMethod(this, info, name),
          });
        }
      }
    }
    // The old emit pass visited each file's functions and then its classes,
    // before every module init. Retained reachability discovers those
    // bodies from the inits, but first-seen record metadata still has to
    // follow that old order: Object.keys/JSON/inspect observe a shape's
    // declaredOrder. Keep output sorting separate — this rank controls only
    // that observable metadata.
    const metadataPriority = new Map<string, readonly [phase: number, order: number]>();
    let declarationMetadataOrder = 0;
    const rank = (name: string): void => {
      if (units.has(name) && !metadataPriority.has(name)) {
        metadataPriority.set(name, [1, declarationMetadataOrder++]);
      }
    };
    for (const fp of parts) {
      for (const decl of fp.fnDecls) {
        if (!decl.body) continue;
        const symbol = declSymbolOf(this, decl);
        if (symbol && !this.genericFnsBySymbol.has(symbol)) {
          const sig = this.fnSigsBySymbol.get(symbol);
          if (sig) rank(sig.name);
        }
      }
      for (const decl of fp.classDecls) {
        const info = this.classes.get(this.classNamer(decl));
        if (!info) continue;
        const cName = info.def.name;
        rank(`%${cName}.constructor`);
        for (const { mName } of this.classMethodMembers(info)) rank(`%${cName}.${mName}`);
        if (info.staticMethods) {
          for (const name of info.staticMethods.keys()) rank(`%${cName}.static:${name}`);
        }
        for (const prop of info.throwingSetters) rank(`%${cName}.set:${prop}`);
        for (const half of info.fieldAccessors ?? []) rank(`%${cName}.${half}`);
      }
    }
    // Defensive fallback for declaration-like units registered outside
    // FileParts; they still precede init bodies in the old emit pass.
    for (const name of units.keys()) rank(name);
    let expressionMetadataOrder = 0;
    let instanceMetadataOrder = 0;
    const demandOwner = (priority?: readonly [number, number]): GenericDemandOwner => {
      const owner: GenericDemandOwner = {
        ...(priority ? { priority } : {}),
        functionDemands: [],
        classDemands: [],
      };
      if (priority) this.genericDemandRoots.push(owner);
      return owner;
    };
    const reachable = new Set<string>();
    this.constructedClasses = new Set();
    const queue: string[] = [];
    const loweredUnits = new Map<string, IrFunction>();
    const initFunctions: IrFunction[] = [];
    const instanceFunctions: IrFunction[] = [];
    // Each finished function's long string literals become the one string
    // of their text (literal-texts.ts), with the functions it lifted.
    const literalTexts = new LiteralTexts();
    const internLiteralTexts = (fn: IrFunction | null): void => {
      if (fn !== null) literalTexts.intern(fn);
      literalTexts.internAdded(initFunctions);
      literalTexts.internAdded(instanceFunctions);
      literalTexts.internAdded(this.liftedFns);
      literalTexts.internAdded(this.implicitFns);
    };
    // Speculative units (see speculativeEdges): reached only by speculative
    // edges, or by edges their own lowering fired. A real edge promotes a
    // unit and everything its speculative lowering reached; a promoted unit
    // that had been dropped lowers again, for real.
    const speculative = new Set<string>(), dropped = new Set<string>(), speculativeCallees = new Map<string, Set<string>>();
    let loweringSpeculative: string | null = null;
    const promote = (name: string): void => {
      if (!speculative.delete(name)) return;
      if (dropped.delete(name)) queue.push(name);
      for (const callee of speculativeCallees.get(name) ?? []) promote(callee);
    };
    this.onEdge = (name: string): void => {
      // A header body's edges stay unexplored (Lowerer.headerContext).
      if (this.headerContext) return;
      const spec = this.speculativeEdges || loweringSpeculative !== null;
      if (loweringSpeculative !== null) {
        let callees = speculativeCallees.get(loweringSpeculative);
        if (!callees) speculativeCallees.set(loweringSpeculative, callees = new Set());
        callees.add(name);
      }
      if (reachable.has(name)) { if (!spec) promote(name); return; }
      reachable.add(name);
      if (spec) speculative.add(name);
      if (units.has(name)) queue.push(name);
      if (this.constructedClasses && name.endsWith(".constructor")) {
        this.constructedClasses.add(name.slice(1, -".constructor".length));
        for (const [owner, methods] of this.virtualEdges) for (const method of methods) this.noteVirtualEdge(owner, method);
      }
    };
    // Class EXPRESSIONS collect while init bodies lower (below): their
    // member units register the moment collection finishes — before any
    // edge to them can fire (references require the collected class).
    this.onExprClassCollected = (info: ClassInfo): void => {
      const cName = info.def.name;
      const register = (
        name: string,
        roots: readonly ts.Node[],
        lower: () => IrFunction | null,
      ): void => {
        units.set(name, { order: unitOrder++, roots, lower });
        if (reachable.has(name)) queue.push(name);
        metadataPriority.set(name, [3, expressionMetadataOrder++]);
      };
      register(`%${cName}.constructor`, classCtorRoots(info), () => info.localClass && !info.localClass.ready ? null : this.lowerClassCtor(info));
      for (const { mName, member } of this.classMethodMembers(info)) {
        register(
          `%${cName}.${mName}`,
          functionRoots(member),
          () => info.localClass && !info.localClass.ready ? null : this.lowerClassMethodMember(info, member),
        );
      }
      if (info.staticMethods) for (const [name, entry] of info.staticMethods) {
        register(
          `%${cName}.static:${name}`,
          functionRoots(entry.member),
          () => lowerStaticMethod(this, info, name),
        );
      }
      for (const prop of info.throwingSetters) {
        register(`%${cName}.set:${prop}`, [], () => this.throwingSetterFn(info, prop));
      }
      for (const prop of info.undefinedGetters ?? []) {
        register(`%${cName}.get:${prop}`, [], () => undefinedGetterFn(this, info, prop));
      }
      for (const half of info.fieldAccessors ?? []) {
        register(`%${cName}.${half}`, [], () => fieldAccessorFn(this, info, half));
      }
    };
    for (const name of collectionEdges) this.onEdge(name);
    // Generic instances queued by the bodies above lower here (an instance
    // body fires edges of its own and can queue further instances of
    // either kind — function instances and class instantiations drain to
    // the joint fixpoint).
    let instLowered = 0;
    let clsInstLowered = 0;
    let specLowered = 0;
    const drainInstances = (): void => {
      while (
        instLowered < this.instantiationQueue.length ||
        clsInstLowered < this.genericClassInstances.length ||
        specLowered < this.emitSpecQueue.length
      ) {
        while (clsInstLowered < this.genericClassInstances.length) {
          const waveEnd = this.genericClassInstances.length;
          this.checker.prefetchRoots(
            this.genericClassInstances.slice(clsInstLowered, waveEnd).flatMap(classMemberRoots),
          );
          while (clsInstLowered < waveEnd) {
            const info = this.genericClassInstances[clsInstLowered++]!;
            const owner = demandOwner();
            this.genericClassDemandOwner.set(info, owner);
            const ref = this.genericClassDemandPriority.get(info) ?? { rank: [4, instanceMetadataOrder++] };
            this.genericClassDemandPriority.set(info, ref);
            // Header mode: a generic class instance's members lower as headers unless its family is the object's own module;
            // the declare pass below lowers in full the ones the object's surviving code names (they are COMDATs it carries).
            const header = this.objectHeaders &&
              !(info.genericInstance && this.ownsUnit(`%${info.genericInstance.family.def.name}.`));
            const wasHeader = this.headerContext, liftedBefore = this.liftedFns.length;
            this.headerContext = header;
            try {
              const members = this.withGenericDemandOwner(owner, () =>
                this.shapes.withDeclaredOrderPriority(ref, () => this.withClosureRoot(info.def.name, () => this.lowerClassMembers(info))));
              if (header) {
                for (const fn of members) fn.body = this.headerStub(fn).body;
                this.stubLiftedSince(liftedBefore);
                const stubbed = { info, members, lifted: this.liftedFns.slice(liftedBefore).filter((f) => f.name.startsWith("%fn.")) };
                this.stubbedClassInstances.set(info.def.name, stubbed);
                for (const fn of members) this.stubbedClassInstances.set(fn.name, stubbed);
              }
              instanceFunctions.push(...members);
              internLiteralTexts(null);
            } finally { this.headerContext = wasHeader; }
          }
        }
        while (instLowered < this.instantiationQueue.length) {
          const waveEnd = this.instantiationQueue.length;
          this.checker.prefetchRoots(
            this.instantiationQueue
              .slice(instLowered, waveEnd)
              .flatMap(({ info }) => functionRoots(info.decl)),
          );
          while (instLowered < waveEnd) {
            const { info, inst } = this.instantiationQueue[instLowered++]!;
            const owner = demandOwner();
            this.genericFunctionDemandOwner.set(inst, owner);
            const ref = this.genericDemandPriority.get(inst) ?? { rank: [4, instanceMetadataOrder++] };
            this.genericDemandPriority.set(inst, ref);
            // Body-level poisons skip the instance after retaining the
            // diagnostic and every edge fired before poisoning.
            // Header mode: an instance only header bodies asked for lowers as one (its signature, a stub body).
            const header = inst.headerOnly === true && this.objectHeaders;
            const wasHeader = this.headerContext, liftedBefore = this.liftedFns.length;
            this.headerContext = header;
            try {
              const fn = this.withGenericDemandOwner(owner, () =>
                this.shapes.withDeclaredOrderPriority(ref, () => this.withClosureRoot(inst.name, () => this.lowerGenericInstance(info, inst))));
              if (header) {
                fn.body = this.headerStub(fn).body;
                this.stubLiftedSince(liftedBefore);
                this.stubbedInstances.set(inst, { fn, lifted: this.liftedFns.slice(liftedBefore).filter((f) => f.name.startsWith("%fn.")) });
              }
              instanceFunctions.push(fn);
              internLiteralTexts(null);
            } catch (e) {
              if (!(e instanceof PoisonError)) throw e;
            } finally { this.headerContext = wasHeader; }
          }
        }
        // Emit-override specialization bodies fire edges of their own
        // (the super-forward chain, closures, generic calls) — lower them
        // exactly like generic instances.
        while (specLowered < this.emitSpecQueue.length) {
          const waveEnd = this.emitSpecQueue.length;
          // A wave's specializations lower by class and event, not in the order bodies asked for them.
          const wave = this.emitSpecQueue.slice(specLowered, waveEnd);
          const specKey = ({ info, event }: { info: ClassInfo; event: string }): string => `${info.def.name}\0${event}`;
          wave.sort((left, right) => (specKey(left) < specKey(right) ? -1 : specKey(left) > specKey(right) ? 1 : 0));
          this.emitSpecQueue.splice(specLowered, wave.length, ...wave);
          this.checker.prefetchRoots(
            this.emitSpecQueue
              .slice(specLowered, waveEnd)
              .flatMap(({ info }) =>
                info.emitOverride ? functionRoots(info.emitOverride.decl) : []),
          );
          while (specLowered < waveEnd) {
            try {
              const fn = this.shapes.withDeclaredOrderPriority(
                [4, instanceMetadataOrder++],
                () => {
                  const spec = this.emitSpecQueue[specLowered++]!;
                  return this.withClosureRoot(`%emit.${spec.info.def.name}.${spec.event}`, () => lowerEmitOverrideSpec(this, spec));
                },
              );
              if (fn) instanceFunctions.push(fn);
              internLiteralTexts(null);
            } catch (e) {
              if (!(e instanceof PoisonError)) throw e;
            }
          }
        }
      }
    };

    // Module inits are the unconditional root wave. Structure prefetch
    // already covered ordinary top-level expressions, but this full-root
    // pass also picks up nested/lifted function bodies and the class
    // declaration-time code that splitFiles hoists out of topStmts.
    this.checker.prefetchRoots([
      ...parts.flatMap((fp) => fp.topStmts),
      ...[...this.classes.values()].flatMap((info) => [
        ...info.staticFields.flatMap((field) => field.initializer ?? []),
        ...(info.staticBlocks ?? []),
        ...(info.classDecorators?.nodes ?? []),
      ]),
    ]);
    parts.forEach((fp, index) => {
      const priority = [2, index] as const;
      const owner = demandOwner(priority);
      // Another module's init lowers as a header (its object owns it).
      const wasHeader = this.headerContext, liftedBefore = this.liftedFns.length;
      this.headerContext = this.objectHeaders && fp.sf !== this.ownModule();
      try {
        const init = this.withGenericDemandOwner(
          owner,
          () => this.shapes.withDeclaredOrderPriority(
            priority,
            () => this.withClosureRoot(this.initNameOf.get(fp.sf)!, () => this.lowerFileInit(fp.sf, fp.topStmts, this.initNameOf.get(fp.sf)!)),
          ),
        );
        initFunctions.push(this.headerContext ? this.headerStub(init) : init);
        internLiteralTexts(null);
      } finally {
        if (this.headerContext) this.stubLiftedSince(liftedBefore);
        this.headerContext = wasHeader;
      }
    });
    // LIBRARY mode's extra reachability roots (LowerOptions.libRoots): the
    // profile-mapped exports are called from outside the graph, so they
    // seed the worklist beside the init bodies. Unknown names are inert
    // (the export-map resolution reports them as SC4002 later).
    for (const root of extraRoots ?? []) this.onEdge?.(root);
    // Roots (Astra §15.4: one reached-root policy). A program-mode unit lowers what the program reaches, as a
    // whole-program build does. A header-mode unit cannot see which of its module's units other modules call (their
    // bodies are headers), so it roots the units its seed object defined (ObjectUnit.roots: the program reached those),
    // or, with no seed, every unit of its module. Code that later needs an absent body is a link refusal asking for a
    // reseed (LinkError.requests).
    if (this.objectUnit && this.objectUnit.mode !== "program") {
      const tag = this.ownTag(), roots = this.objectUnit.roots, known = new Set(this.objectUnit.knownUnits ?? []);
      const own = [...units.keys()].filter((name) => name.startsWith(tag) || name.startsWith(`%${tag}`));
      if (roots) {
        for (const name of roots) if (units.has(name)) this.onEdge?.(name);
        // A unit the seed's module did not declare is new since (an added method, say): other modules' code may reach it
        // through edges this lowering suppresses (their bodies are headers here), so it is a root too, speculatively.
        const wasSpeculative = this.speculativeEdges;
        this.speculativeEdges = true;
        try { for (const name of own) if (!known.has(name)) this.onEdge?.(name); } finally { this.speculativeEdges = wasSpeculative; }
      } else for (const name of own) this.onEdge?.(name);
    }
    this.objectUnitNames = [...units.keys()].filter((name) => /^%{0,2}m\d+\./.test(name)).sort();
    const shuffle = lowerShuffle();
    const drainUnits = (): void => {
      while (queue.length > 0) {
        const wave = queue.splice(0);
        shuffle?.(wave);
        this.checker.prefetchRoots(wave.flatMap((name) => units.get(name)!.roots));
        for (const name of wave) {
          // A body-level poison outside the per-statement catches (a fenced
          // constructor/method parameter default lowered by declareParams):
          // every edge fired before poisoning remains retained; the diagnostic
          // stays recorded and the member stays omitted.
          const spec = speculative.has(name), diagsBefore = this.diags.length;
          if (spec) loweringSpeculative = name;
          let fn: IrFunction | null = null;
          try {
            const unit = units.get(name)!;
            const priority = metadataPriority.get(name) ?? [3, expressionMetadataOrder++];
            const owner = demandOwner(priority);
            const header = !this.ownsUnit(name);
            const wasHeader = this.headerContext, liftedBefore = this.liftedFns.length;
            this.headerContext = header;
            try {
              fn = this.withGenericDemandOwner(
                owner,
                () => this.shapes.withDeclaredOrderPriority(priority, () => this.withClosureRoot(name, unit.lower)),
              );
              if (fn && header) fn = this.headerStub(fn);
            } finally {
              if (header) this.stubLiftedSince(liftedBefore);
              this.headerContext = wasHeader;
            }
          } catch (e) {
            if (!(e instanceof PoisonError)) throw e;
          } finally {
            loweringSpeculative = null;
          }
          // A speculative body that does not lower cleanly is omitted (the
          // page sees an explicit refusal for it); its diagnostics move to
          // the runtime fences. ICEs stay build errors.
          const failed = spec && this.diags.length > diagsBefore;
          if (failed) {
            const captured = this.diags.splice(diagsBefore);
            this.diags.push(...captured.filter((d) => d.code === "SC9001"));
            this.runtimeFences.push(...captured.filter((d) => d.code !== "SC9001"));
            dropped.add(name);
            loweredUnits.delete(name);
          } else if (fn) loweredUnits.set(name, fn);
          internLiteralTexts(failed ? null : fn);
        }
      }
    };
    stamp("unit setup");
    drainUnits();
    stamp("initial drainUnits");
    this.restoreGenericInstanceOrder();
    this.restoreGenericClassInstanceOrder();
    // Generic bodies can reach ordinary declarations, whose bodies can in
    // turn queue more instances. Continue to the joint fixpoint; the initial
    // queue above is the only portion whose discovery order differed from
    // historical emit order.
    // Extra roots make a library graph, which is async_free (no event loop links in), except on the browser target:
    // a page module's exports run on the page's event loop, so its generators and async methods stay reachable.
    ensureMemberReaders(this);
    this.asyncFreeGraph = extraRoots !== undefined && !browserTarget();
    const classDispatch = new ClassDynamicDispatch(this.asyncFreeGraph);
    this.objectDispatch = classDispatch;
    if (this.objectUnit?.seedBagClasses) classDispatch.adoptSeedLayouts(this, this.objectUnit.seedBagClasses);
    // Native dyn: a reused untyped local's number-only runs become f64
    // locals before dispatch picks number-key paths for them.
    const websDone = new WeakSet<IrFunction>();
    // Scalar replacement of fresh tuples destructured at once (tuple-return-inline.ts), before dispatch reads the packs.
    const tupleInliner = nativeDyn() && process.env["SCRIPTC_NO_TUPLE_INLINE"] !== "1" ? new TupleReturnInliner((u, a) => this.armTag(u, a)) : null;
    const splitWebs = (fns: IrFunction[]) => { if (nativeDyn()) for (const fn of fns) if (!websDone.has(fn)) { websDone.add(fn); splitNumericWebs(fn); } };
    // Units in declaration order and lifted/implicit functions by name, so the passes below meet functions, and the
    // classes they collect, in an order that does not depend on lowering order.
    const unitsInOrder = (): IrFunction[] =>
      [...loweredUnits].sort(([left], [right]) => units.get(left)!.order - units.get(right)!.order).map(([, fn]) => fn);
    const passInputs = (): IrFunction[] => [
      ...unitsInOrder(), ...initFunctions, ...byName(instanceFunctions), ...byName(this.liftedFns), ...byName(this.implicitFns),
    ];
    for (;;) {
      drainInstances();
      stamp("loop drainInstances");
      splitWebs(passInputs());
      stamp("loop splitWebs");
      tupleInliner?.process(passInputs());
      const initializerChanged = this.deferredModuleInitializers.process(this, passInputs());
      stamp("loop deferredModuleInitializers");
      const dispatchChanged = classDispatch.process(this, passInputs());
      stamp(`loop classDispatch.process (queue ${queue.length}, dispatch ${dispatchChanged}, initializers ${initializerChanged}, functions ${loweredUnits.size + initFunctions.length + instanceFunctions.length + this.liftedFns.length + this.implicitFns.length})`);
      // Header mode: an instance stubbed as a header that own code has since asked for lowers in full, in place of its stub
      // (its stubbed closures leave first, so the full lowering lifts them under the same names).
      while (this.instanceUpgrades.length > 0) {
        const { info, inst } = this.instanceUpgrades.shift()!;
        const stubbed = this.stubbedInstances.get(inst);
        if (!stubbed) continue;
        this.stubbedInstances.delete(inst);
        for (const closure of stubbed.lifted) { const at = this.liftedFns.indexOf(closure); if (at >= 0) this.liftedFns.splice(at, 1); }
        const at = instanceFunctions.indexOf(stubbed.fn);
        try {
          const fn = this.withClosureRoot(inst.name, () => this.lowerGenericInstance(info, inst));
          if (at >= 0) instanceFunctions[at] = fn; else instanceFunctions.push(fn);
        } catch (e) {
          if (!(e instanceof PoisonError)) throw e;
        }
      }
      // Header mode: code that survives (own, COMDAT, helpers a header body interned) may name a unit no edge lowered
      // (the edge fired inside a header body). Each such unit lowers too, as a header: its signature declares it.
      let upgraded = false;
      if (this.objectHeaders && queue.length === 0) {
        const named = new Set<string>();
        const classUpgrades = new Set<{ info: ClassInfo; members: IrFunction[]; lifted: IrFunction[] }>();
        const collect = (value: unknown): void => {
          if (typeof value === "string") {
            if (units.has(value) && !reachable.has(value)) named.add(value);
            const stubbedClass = this.stubbedClassInstances.get(value);
            if (stubbedClass) classUpgrades.add(stubbedClass);
            return;
          }
          if (Array.isArray(value)) { for (const item of value) collect(item); return; }
          if (value !== null && typeof value === "object") for (const item of Object.values(value)) collect(item);
        };
        for (const fn of passInputs()) if (!(fn.body.length === 1 && fn.body[0]!.kind === "runtimeFence" && fn.body[0]!.code === HEADER_PLACEHOLDER_CODE)) collect(fn.body);
        for (const name of named) { reachable.add(name); queue.push(name); }
        // A stubbed class instance the surviving code names lowers in full in place of its stubs (its stubbed closures
        // leave first); the next round scans the new bodies in turn.
        for (const stubbed of classUpgrades) {
          this.stubbedClassInstances.delete(stubbed.info.def.name);
          for (const fn of stubbed.members) this.stubbedClassInstances.delete(fn.name);
          for (const closure of stubbed.lifted) { const at = this.liftedFns.indexOf(closure); if (at >= 0) this.liftedFns.splice(at, 1); }
          const full = this.withClosureRoot(stubbed.info.def.name, () => this.lowerClassMembers(stubbed.info));
          const byName = new Map(full.map((fn) => [fn.name, fn]));
          for (let i = 0; i < instanceFunctions.length; i++) {
            const replacement = stubbed.members.includes(instanceFunctions[i]!) ? byName.get(instanceFunctions[i]!.name) : undefined;
            if (replacement) { instanceFunctions[i] = replacement; byName.delete(replacement.name); }
          }
          instanceFunctions.push(...byName.values());
          upgraded = true;
        }
      }
      if (queue.length === 0 && !dispatchChanged && !initializerChanged && !upgraded) break;
      drainUnits();
      stamp("loop drainUnits");
      this.restoreGenericInstanceOrder(instLowered);
      this.restoreGenericClassInstanceOrder(clsInstLowered);
    }
    stamp("fixpoint done");
    classDispatch.shareGenerated(this);
    // Omitted speculative bodies are not reachable: no class lists them.
    for (const name of dropped) reachable.delete(name);
    const orderedUnits = unitsInOrder();
    this.settleGenericDemandPriorities();
    this.shapes.settleDeclaredOrderPriorities();
    for (const finalize of this.shapeOrderMetadataFinalizers) finalize();
    for (const finalize of this.shapeOrderHelperFinalizers) finalize();
    // The native host's compiled Array constructor value (see the other assembly path).
    if (hostHandlesEnabled() && nativeDyn()) { ensureArrayConstructorValue(this, { file: "", start: 0, end: 0 }); ensureObjectConstructorValue(this, { file: "", start: 0, end: 0 }); ensurePrimitiveCtorValues(this, { file: "", start: 0, end: 0 }); ensureSymbolCtorValue(this, { file: "", start: 0, end: 0 }); }
    this.settleSharedHelperLocations();
    // Lifted and implicit functions are created in lowering order; they are assembled by name.
    const functions = [
      ...orderedUnits,
      ...initFunctions,
      this.buildMain(),
      ...byName(instanceFunctions),
      ...byName(this.liftedFns),
      ...byName(this.implicitFns),
    ];
    stamp("settle/order metadata");
    // The worklist can leave a virtual site with only its base method.
    // Devirtualize after construction/override reachability has settled. Not in object mode: `reachable` there covers
    // one module's lowering (header mode follows no foreign edges), not the linked world, so it proves nothing.
    if (!this.objectUnit) for (const fn of functions) fn.body = transformStmtList(fn.body, { stmt: (statement) => statement, expr: (expression) => {
      if (expression.kind !== "virtualCall") return expression;
      const info = this.classes.get(expression.className);
      const method = info && this.findMethodOn(info, expression.method);
      if (!method || method.sig.abstract || [...this.classes.values()].some((candidate) =>
        this.isSubclassOf(candidate.def.name, expression.className) && candidate.def.name !== expression.className &&
        candidate.methods.has(expression.method) && reachable.has(`%${candidate.def.name}.${expression.method}`))) return expression;
      return { kind: "call", callee: `%${method.declarer.def.name}.${expression.method}`,
        args: [this.upcastTo(expression.args[0]!, method.declarer.def.name), ...expression.args.slice(1)], type: expression.type, loc: expression.loc };
    } });
    stamp("devirtualize");
    this.reachableForArtifacts = reachable;
    const finished = this.finishModule(functions);
    stamp("finishModule");
    return { reachable, result: finished };
  }

  /** Reachability hook (see emitReachable): fires when lowering resolves a
   * reference to a lowerable body. */
  noteEdge(name: string): void {
    if (this.onEdge) this.onEdge(name);
  }

  /** Discovery hook for virtual dispatch: a virtualCall on `info`'s static
   * class reaches the nearest declaration at/above it plus every override
   * on a STRICT descendant (receivers of sibling branches can't flow into
   * this call site; a virtualCall through their own static classes marks
   * them). */
  noteVirtualEdge(info: ClassInfo, method: string): void {
    if (!this.onEdge) return;
    if (this.constructedClasses) {
      const methods = this.virtualEdges.get(info) ?? new Set<string>();
      methods.add(method);
      this.virtualEdges.set(info, methods);
    }
    const above = this.findMethodOn(info, method);
    if (above) this.noteEdge(`%${above.declarer.def.name}.${method}`);
    const below = (c: ClassInfo): void => {
      for (const s of c.subclasses) {
        if (this.classCanBeConstructed(s) && s.methods.has(method)) this.noteEdge(`%${s.def.name}.${method}`);
        below(s);
      }
    };
    below(info);
  }

  moduleArtifacts(functions: IrFunction[]): {
    classes: IrClassDef[];
    records: IrRecordShape[];
    unions: IrUnionDef[];
  } {
    return moduleArtifacts(this, functions);
  }

  /* ── diagnostics plumbing ─────────────────────────────────────────── */

  /** Converts diagnostics recorded since `diagsBefore` into a runtime
   * fence. ICEs stay on the compile-diagnostic path; every other captured
   * diagnostic moves to the runtime-fence ledger. Function targets share
   * the same capture-free trap-function construction, while statement
   * targets return the fence inline. Null means the conversion was not
   * eligible (probe mode, no diagnostic/fallback, or an ICE). */
  deferToRuntimeFence(
    diagsBefore: number,
    node: ts.Node,
    target: RuntimeFenceStatementTarget,
  ): IrStmt | null;
  deferToRuntimeFence(
    diagsBefore: number,
    node: ts.Node,
    target: RuntimeFenceFunctionTarget,
  ): IrFunction | null;
  deferToRuntimeFence(
    diagsBefore: number,
    node: ts.Node,
    target: RuntimeFenceClosureTarget,
  ): IrExpr | null;
  deferToRuntimeFence(
    diagsBefore: number,
    node: ts.Node,
    target: RuntimeFenceTarget,
  ): IrStmt | IrFunction | IrExpr | null {
    if (
      (this.diagSink !== null && target.allowDiagSink !== true) ||
      (this.diags.length <= diagsBefore && target.fallback === undefined)
    ) {
      return null;
    }
    const captured = this.diags.splice(diagsBefore);
    if (!tsFencesEnabled() && captured.some((d) => d.code === "SC9001")) {
      this.diags.push(...captured);
      return null;
    }
    this.runtimeFences.push(...captured);

    const first = captured[0];
    const loc = locOf(node);
    const code = first?.code ?? target.fallback!.code;
    const baseMessage = first?.message ?? target.fallback!.message;
    const messageLoc = first?.loc ?? loc;
    const source = first
      ? this.program.getSourceFile(messageLoc.file) ?? node.getSourceFile()
      : node.getSourceFile();
    const pos = ts.getLineAndCharacterOfPosition(source, messageLoc.start);
    const fence: IrStmt = {
      kind: "runtimeFence",
      code,
      message: target.bareMessage
        ? baseMessage
        : stripSourceSites() ? `${baseMessage} [${code}]` : `${baseMessage} [${code} at ${sourceTextPath(messageLoc.file)}:${pos.line + 1}]`,
      loc,
    };
    if (target.kind === "statement") return fence;

    const params = target.params ?? [];
    const targetName = target.name;
    const name = typeof targetName === "function" ? targetName() : targetName;
    const fn: IrFunction = {
      name,
      params,
      returnType: target.returnType,
      locals: params.map((p) => ({
        id: p.localId,
        name: p.name,
        type: p.type,
        mutable: target.paramsMutable ?? false,
      })),
      body: [fence],
      loc,
    };
    if (target.async) fn.async = true;
    if (target.generator) fn.generator = target.generator;
    if (target.kind === "function") return fn;

    fn.captures = [];
    this.liftedFns.push(fn);
    return { kind: "closure", fnName: fn.name, captures: [], type: target.type, loc };
  }

  /** All diagnostics land here; while a generic instance body is lowering,
   * the instantiation context is appended so the user knows which concrete
   * types made the (source-anchored) construct fail. */
  pushDiag(diag: ScrDiagnostic): void {
    const d = this.instantiationContext
      ? { ...diag, message: `${diag.message} (${this.instantiationContext})` }
      : diag;
    // Deferred collection: the wrapper decides whether these ever report
    // (a reference flushes them; unreferenced declarations stay silent in
    // builds and report under coverage's unreached group).
    if (this.diagSink) {
      this.diagSink.push(d);
      return;
    }
    // One site, one report: some declarations map a type twice (module
    // globals pre-register before their initializers lower) — an exact
    // duplicate (code + span + message) adds noise, not information.
    if (
      this.diags.some(
        (p) =>
          p.code === d.code &&
          p.loc.start === d.loc.start &&
          p.loc.end === d.loc.end &&
          p.message === d.message,
      )
    ) {
      return;
    }
    this.diags.push(d);
  }

  unsupported(
    code: keyof typeof UNSUPPORTED & `SC${number}`,
    node: ts.Node,
    featureOverride?: string,
    hintOverride?: string,
  ): never {
    this.pushDiag(unsupportedDiag(code, locOf(node), featureOverride, hintOverride));
    // Debug aid: which lowering path refused the form.
    if (typeof process !== "undefined" && process.env?.SCRIPTC_DEBUG_UNSUPPORTED) console.error(new Error(`unsupported ${code} ${featureOverride ?? ""}`).stack);
    throw new PoisonError();
  }

  externalHostFence(specifier: string, node: ts.Node, valueUse = true): never {
    this.unsupported(
      "SC1010",
      node,
      valueUse
        ? `values from the '${specifier}' external host module (types supplied by --external-types, but no runtime implementation or scriptc lowering was provided)`
        : `the '${specifier}' external host module (types supplied by --external-types, but no runtime implementation or scriptc lowering was provided)`,
      `the declaration mapping is analysis-only: coverage continues through project code, while executing ${valueUse ? "this value" : "this module"} requires an embedder integration with explicit runtime semantics`,
    );
  }

  /** The dynamic-family fence for an OPERATION on an `any`-origin
   * checked-dynamic value that only the engine can execute (operators,
   * iteration, computed member names, ...). Carries SC2011 — the same
   * code as the `any` type fence — so the coverage report groups it with
   * the dynamic-capable family and the two-tier retry knows the island
   * lifts the site. Use exactly when the blocking operand IS dyn-typed
   * and its checker type is `any`-flavored; genuine `unknown` keeps the
   * SC1100-family fences (tsc constrains what unknown can do, so those
   * sites are checker-error territory, not engine territory). */
  anyOpFence(feature: string, node: ts.Node): never {
    this.pushDiag(anyOpRequiresDynamicDiag(feature, locOf(node)));
    throw new PoisonError();
  }

  /** True when this expression's CHECKER type is `any`-flavored — the
   * gate anyOpFence's call sites use to tell `any`-origin dyn values
   * (the engine could run the operation) from genuine `unknown` ones. */
  anyOrigin(node: ts.Node): boolean {
    return (this.typeOf(node).flags & ts.TypeFlags.Any) !== 0;
  }

  badType(node: ts.Node, type: ts.Type): never {
    if (typeof process !== "undefined" && process.env?.SCRIPTC_DEBUG_UNSUPPORTED) console.error(new Error(`badType ${this.checker.typeToString(type)} at ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}:${node.getText().slice(0, 50)}`).stack);

    const widened = this.checker.getBaseTypeOfLiteralType(type);
    // Types declared by the ADOPTED @types/node (Buffer, NodeJS.Timeout,
    // the undici Response, ...) are supported-surface provenance, not npm
    // packages — their values never lower, so the honest blame is the
    // SC2020-family fence naming @types/node. Checked FIRST: Buffer has
    // an index signature and would otherwise get the misleading use-a-Map
    // hint below, and no user-side remedy the other messages suggest
    // applies to node-typed values.
    const typeSym = widened.getAliasSymbol() ?? widened.getSymbol();
    if (this.nodeTypesOnlySymbol(typeSym)) {
      this.pushDiag(noLoweringDiag(this.checker.typeToString(type), locOf(node), undefined, true));
      throw new PoisonError();
    }
    // Engine-backed ambient TYPES in a STATIC build report the per-site
    // SC2012 rather than the generic supported-types recitation. Native
    // fetch values map earlier to checked-dynamic handles and do not reach
    // here; constructor objects such as Headers still can.
    if (
      !this.dynamic &&
      typeSym &&
      (ISLAND_AMBIENT_TYPES as readonly string[]).includes(typeSym.name) &&
      this.isStdlibSymbol(typeSym)
    ) {
      this.pushDiag(requiresDynamicApiDiag(`a value of type '${typeSym.name}'`, locOf(node)));
      throw new PoisonError();
    }
    // ENUM OBJECTS (`typeof e` — a numeric enum's type carries the
    // reverse-map index signature, a string enum's just its members):
    // shaped like a hybrid record, but the enum identifier has no value
    // lowering, so the honest fence names the construct in the same voice
    // as the per-site identifier fence — never the index-signature
    // recitation.
    if (typeSym && (typeSym.flags & ts.SymbolFlags.Enum) !== 0) {
      this.pushDiag(
        unsupportedDiag(
          "SC1090",
          locOf(node),
          `enum objects as values ('${typeSym.name}' — member reads like '${typeSym.name}.X' compile to constants; the object itself has no runtime representation)`,
        ),
      );
      throw new PoisonError();
    }
    // Would-be records with INDEX SIGNATURES (`Record<string, T>`,
    // `{ [k: string]: T }`) get the index-signature fence (SC2006) naming
    // the supported key/value domain instead of the generic
    // supported-types recitation.
    if (
      widened.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection) &&
      this.checker.getCallSignatures(widened).length === 0 &&
      this.checker.getConstructSignatures(widened).length === 0 &&
      !this.checker.isTupleType(widened) &&
      !this.checker.isArrayLikeType(widened) &&
      this.checker.getIndexInfosOfType(widened).length > 0
    ) {
      // STANDARD-LIBRARY interface/class types that carry index signatures
      // (the typed arrays — Int8Array..Float16Array): the honest story is
      // the lib fence naming the type (SC2020 — only the supported surface
      // compiles), not a use-a-Map hint no user can act on. NOMINAL lib
      // declarations only: a lib-declared ALIAS or mapped type
      // (`Record<string, object>`) is still a data shape whose own story
      // (the value type, the key domain) the fences below tell better.
      const ownSym = widened.getSymbol();
      if (
        ownSym &&
        this.checker.declarationsOf(ownSym).some(
          (d) =>
            (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
            this.isStdlibFile(d.getSourceFile()),
        )
      ) {
        this.pushDiag(noLoweringDiag(this.checker.typeToString(type), locOf(node)));
        throw new PoisonError();
      }
      // The MEASURED island probe, same mechanism as the general dynamic
      // reroute below: an index-signature shape the dynamic mapping
      // accepts (an `any`-valued signature absorbing into an island
      // object, jsval-entangled members) reports the retry-eligible
      // SC2011 choice instead of the static recitation.
      if (
        !this.dynamic &&
        !(widened.flags & ts.TypeFlags.Any) &&
        mapType(widened, { ...this.typeCtx, dynamic: true }) !== null
      ) {
        this.pushDiag(requiresDynamicTypeDiag(this.checker.typeToString(type), locOf(node)));
        throw new PoisonError();
      }
      this.pushDiag(indexSignatureTypeDiag(this.checker.typeToString(type), locOf(node)));
      throw new PoisonError();
    }
    // Package-declared types in a STATIC build: name the package, not the
    // type — the per-package requires-dynamic diagnostic (and the coverage
    // report's one-line-per-package attribution). Under --dynamic these
    // types map to jsval, so reaching here means the type is genuinely
    // unrepresentable (a jsval union arm, a jsval array element) — the
    // generic type message tells that story better.
    if (!this.dynamic) {
      const pkg = this.npmPackageOf(widened);
      if (pkg) {
        this.pushDiag(requiresDynamicPackageDiag(pkg, locOf(node)));
        throw new PoisonError();
      }
    }
    // A type that keeps a GENERIC call signature (`<T>(x: T) => T` slots,
    // stored generic functions, higher-order-generic call results): the
    // pointed monomorphization message instead of the recitation. Union
    // arms count — a `(<T>(x: T) => T) | undefined` slot is the same
    // story through its callable arm. After the package check: a
    // package-declared generic signature stays the package's story.
    {
      const parts = widened.isUnionType() ? ts.constituentTypes(widened) : [widened];
      if (
        parts.some((p) =>
          this.checker.getCallSignatures(p).some((s) => s.getTypeParameters().length > 0),
        )
      ) {
        this.pushDiag(genericSignatureTypeDiag(this.checker.typeToString(type), locOf(node)));
        throw new PoisonError();
      }
    }
    // A type the DYNAMIC mapping accepts (`any[]`, records/functions with
    // `any`-typed members, .d.ts-declared shapes whose values are island
    // handles): the honest per-site story is the dynamic-family choice, not
    // the supported-types recitation — proved by re-running mapType with
    // `dynamic: true`, never guessed from the type text. Probing is safe
    // here: a diagnostic means this build already failed, so anything the
    // probe interns or registers on the way is never emitted. Checked LAST
    // so every more specific story above (island ambients, index
    // signatures, per-package attribution, generic signatures) keeps its
    // own fence class. Bare `any` is excepted: unsupportedTypeDiag's own
    // SC2011 arm tells that story with the stronger stay-static remedy
    // ('unknown' + a checked cast).
    if (
      !this.dynamic &&
      !(widened.flags & ts.TypeFlags.Any) &&
      mapType(widened, { ...this.typeCtx, dynamic: true }) !== null
    ) {
      this.pushDiag(requiresDynamicTypeDiag(this.checker.typeToString(type), locOf(node)));
      throw new PoisonError();
    }
    // STANDARD-LIBRARY nominal provenance, decided once: interface/class
    // declarations in the lib's own files (Date, ArrayBuffer, WeakMap, the
    // iterator/constructor interfaces). Such types report the SC2020 story
    // below — the same one the index-signature-carrying lib types above
    // tell — rather than an overload/record claim no user can act on.
    const stdlibOwnSym = widened.getSymbol();
    const stdlibNominal =
      stdlibOwnSym !== undefined &&
      this.checker.declarationsOf(stdlibOwnSym).some(
        (d) =>
          (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
          this.isStdlibFile(d.getSourceFile()),
      );
    // OVERLOADED call signatures (SC2007) — after the generic branch, so a
    // generic overload set keeps the monomorphization story: a value of a
    // multi-signature type has no single compiled signature to hold.
    if (!stdlibNominal && this.checker.getCallSignatures(widened).length > 1) {
      this.pushDiag(overloadedSignatureTypeDiag(this.checker.typeToString(type), locOf(node)));
      throw new PoisonError();
    }
    // INTERSECTIONS that resolved to no lowering (SC2008). The ones that
    // compile never get here: member intersections intern through the
    // record path, callable hybrids map to '%call' records, and pinned
    // mixin instantiations resolve by chain structure.
    if (widened.isIntersectionType()) {
      this.pushDiag(intersectionTypeDiag(this.checker.typeToString(type), locOf(node)));
      throw new PoisonError();
    }
    // SUPPORTED shapes over a component outside its slot (SC2009): the
    // Map/Set domains, array/tuple elements, union arms, function
    // parameters/returns. The container is not the blocker — name the
    // component instead of reciting the supported set. Checked BEFORE the
    // lib claim so Map/Set/Promise instantiation failures keep their
    // component story (describeComponentBlocker always answers for those
    // heads).
    {
      const detail = describeComponentBlocker(widened, this.typeCtx);
      if (detail !== null) {
        this.pushDiag(componentTypeDiag(this.checker.typeToString(type), detail, locOf(node)));
        throw new PoisonError();
      }
    }
    // STANDARD-LIBRARY nominal types with no lowering at all: the SC2020
    // story, naming the type — and for the families with a WHY, the same
    // pointed reason the identifier/constructor chokepoints teach.
    if (stdlibNominal) {
      const intlHint =
        "Intl formatter values have no representation — the COMPOSED en-US forms lower: " +
        'new Intl.NumberFormat("en-US").format(x) and x.toLocaleString("en-US") with default options; ' +
        "the rest is ICU locale data the binary does not carry";
      const typeHints: Record<string, string | undefined> = {
        ArrayBuffer:
          "no free-standing ArrayBuffer value exists — typed arrays own their storage " +
          "(new Uint8Array(n) allocates; new Uint8Array(new ArrayBuffer(n)) erases the buffer into the view)",
        SharedArrayBuffer:
          "no shared-memory threads exist in a compiled program — Uint8Array is the byte storage",
        NumberFormat: intlHint,
        DateTimeFormat: intlHint,
        DurationFormat: intlHint,
        PluralRules: intlHint,
        Collator: intlHint,
        ListFormat: intlHint,
        RelativeTimeFormat: intlHint,
        Segmenter: intlHint,
        DisplayNames: intlHint,
        TextEncoder:
          "TextEncoder instances support encode(string) and encode(); other codec operations require a dedicated lowering",
        TextDecoder:
          "TextDecoder instances support recognized labels, fatal/ignoreBOM option literals, and streaming UTF-8/UTF-16/single-byte decode; runtime option objects remain unsupported",
      };
      this.pushDiag(
        noLoweringDiag(this.checker.typeToString(type), locOf(node), typeHints[stdlibOwnSym?.name ?? ""]),
      );
      throw new PoisonError();
    }
    // USER record shapes blocked by ONE member (SC2009's record arm):
    // name the member and its type.
    {
      const detail = describeRecordMemberBlocker(widened, this.typeCtx);
      if (detail !== null) {
        this.pushDiag(componentTypeDiag(this.checker.typeToString(type), detail, locOf(node)));
        throw new PoisonError();
      }
    }
    this.pushDiag(unsupportedTypeDiag(this.checker.typeToString(type), locOf(node)));
    throw new PoisonError();
  }

  /** The lib fence (SC2020): a reached use of standard-library surface
   * nothing lowers. Poisons the statement like every other rejection.
   * `sym`, when given, picks the wording: surface declared only by the
   * adopted @types/node is blamed at @types/node. */
  noLowering(surface: string, node: ts.Node, hint?: string, sym?: ts.Symbol | null): never {
    this.pushDiag(noLoweringDiag(surface, locOf(node), hint, this.nodeTypesOnlySymbol(sym)));
    throw new PoisonError();
  }

  stdlibMemberFence(access: ts.PropertyAccessExpression): void {
    return stdlibMemberFence(this, access);
  }

  fenceStaticResponseMember(
    access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    use: "read" | "call",
  ): IrExpr | null {
    return fenceStaticResponseMember(this, access, use);
  }

  fenceUnsupportedFetchConstructorMember(
    access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  ): IrExpr | null {
    return fenceUnsupportedFetchConstructorMember(this, access);
  }

  fenceStaticHeadersMember(
    access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    use: "read" | "call",
  ): IrExpr | null {
    return fenceStaticHeadersMember(this, access, use);
  }

  fenceStaticAbortControllerMemberRead(
    access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  ): IrExpr | null {
    return fenceStaticAbortControllerMemberRead(this, access);
  }

  fenceStaticHeadersIteration(node: ts.Node): void {
    return fenceStaticHeadersIteration(this, node);
  }

  fenceFetchObjectAssignment(
    target: ts.ObjectLiteralExpression,
    source: ts.Expression,
  ): void {
    return fenceFetchObjectAssignment(this, target, source);
  }

  lowerDynamicHeadersIteratorCall(
    call: ts.CallExpression,
    access: ts.ElementAccessExpression,
  ): IrExpr | null {
    return lowerDynamicHeadersIteratorCall(this, call, access);
  }

  lowerDynamicHeadersSpread(
    node: ts.Expression,
    type: IrType & { kind: "array" },
  ): IrExpr | null {
    return lowerDynamicHeadersSpread(this, node, type);
  }

  fenceStaticReadableStreamMember(
    access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    use: "read" | "call",
  ): IrExpr | null {
    return fenceStaticReadableStreamMember(this, access, use);
  }

  /** `C.name` where `name` is a declared static of a JS class that code outside the body reassigns. */
  isReassignedStatic(access: ts.PropertyAccessExpression): boolean {
    const symbol = this.checker.getSymbolAtLocation(access.name);
    for (const decl of symbol ? this.checker.declarationsOf(symbol) : []) {
      const cls = decl.parent;
      if ((ts.isClassDeclaration(cls) || ts.isClassExpression(cls)) && this.reassignedStaticClasses.get(cls)?.has(access.name.text)) return true;
    }
    return false;
  }

  /** A static field of a JavaScript class whose only known value is null or undefined (`static instance = null;`, filled
   * by a static method through `this`): untyped code on the native page lane stores anything in it, so its slot and its
   * reads are untyped. `name` is the member's name, in its declaration or in an access. */
  emptyStatic(name: ts.Node, type = this.checker.getTypeAtLocation(name)): boolean {
    if (!nativePageWithoutEngine() || !nativeAnyEnabled() || !isJsSourceFile(name.getSourceFile())) return false;
    if (!onlyEmpty(type)) return false;
    const symbol = this.checker.getSymbolAtLocation(name);
    return (symbol ? this.checker.declarationsOf(symbol) : []).some((d) => ts.isPropertyDeclaration(d) &&
      ts.getModifiers(d)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword));
  }

  /** A call the checker types as null or undefined alone, of a JavaScript function with an inferred return: the function
   * returns an untyped value (declaredReturnType), so the call answers one. */
  private emptyCall(call: ts.CallExpression, type: ts.Type): boolean {
    if (!nativePageWithoutEngine() || !nativeAnyEnabled() || !isJsSourceFile(call.getSourceFile()) || !onlyEmpty(type)) return false;
    const signature = this.checker.getResolvedSignature(call);
    const decl = signature ? this.checker.signatureDeclaration(signature) : undefined;
    return decl !== undefined && isJsSourceFile(decl.getSourceFile()) && !(decl as ts.SignatureDeclaration).type && !hasExplicitJsDocReturn(decl as ts.SignatureDeclaration);
  }

  typeOf(node: ts.Node): ts.Type {
    if (ts.isPropertyAccessExpression(node) && isJsSourceFile(node.getSourceFile())) {
      const receiver = node.expression.kind === ts.SyntaxKind.ThisKeyword && this.fnStack.length > 0
        ? this.peekThis()?.type : this.mapTypeOf(this.checker.getTypeAtLocation(node.expression));
      const checkedThis = node.expression.kind === ts.SyntaxKind.ThisKeyword && this.fnStack.length > 0 && receiver?.kind === "dyn"
        ? this.currentClass : null;
      if (receiver?.kind === "object" && this.classes.get(receiver.className)?.fields.get(node.name.text)?.kind === "dyn" ||
          checkedThis?.fields.get(node.name.text)?.kind === "dyn") {
        return this.checker.getUnknownType();
      }
    }
    // A reassigned static (`VertexData.CreatePlane = CreatePlaneVertexData` over a throwing placeholder) reads and
    // answers whatever was assigned: the placeholder declaration's type says nothing about it.
    if (this.reassignedStaticClasses.size > 0 && isJsSourceFile(node.getSourceFile())) {
      const access = ts.isCallExpression(node) ? node.expression : node;
      if (ts.isPropertyAccessExpression(access) && ts.isIdentifier(access.name) && this.isReassignedStatic(access)) {
        return this.checker.getUnknownType();
      }
    }
    // A checked JS method receives its actual call-site receiver. Its
    // declaration's inferred class type must not turn property reads back
    // into native field loads when the method is borrowed by another object.
    if (node.kind === ts.SyntaxKind.ThisKeyword && isJsSourceFile(node.getSourceFile()) &&
        this.fnStack.length > 0 && this.peekThis()?.type.kind === "dyn") return this.checker.getUnknownType();
    // Inside an optional-chain body the guarded receiver is typed by its
    // NON-NULLISH type (the chain's tag test proved it), so every
    // receiver-kind check downstream sees the narrowed arm.
    const narrowed = this.chainNarrowedType.get(node);
    if (narrowed) return narrowed;
    // A stale narrowing of a mutable member or closure-assigned binding in an absence/type test (or a slot accepting the declared type)
    // reads as declared, so the test inspects the stored value.
    const widened = this.narrowing.widenedType(node);
    if (widened) return widened;
    const t = this.checker.getTypeAtLocation(node);
    if (ts.isPropertyAccessExpression(node) && this.emptyStatic(node.name, t)) return this.checker.getUnknownType();
    if (ts.isCallExpression(node) && this.emptyCall(node, t)) return this.checker.getUnknownType();
    // experimentalPageBuffersStayPage: in JavaScript a typed array or DataView is an untyped value (its operations take
    // the dyn paths: a compiled array's own arms, a page view's page operations). Checked into compiled bytes, a page
    // view of a page ArrayBuffer would be copied, and writes through the copy would never reach the page.
    if (pageBuffersStayPageEnabled() && isJsSourceFile(node.getSourceFile()) && isBufferViewType(this, t)) return this.checker.getUnknownType();
    // ALIASED-TYPEOF narrowing: inside a branch a `type === 'string'`
    // test proves (type = typeof val, both never reassigned), references
    // to the tested operand answer the proven arm — the var/let alias
    // form the checker only narrows for consts. Checked before the
    // implicit-param hook: a branch narrow is strictly more specific
    // than a call-site binding.
    if (this.aliasNarrowTypes.size > 0 && ts.isIdentifier(node)) {
      const sym = this.checker.getSymbolAtLocation(node);
      const arm = sym !== undefined ? this.aliasNarrowTypes.get(sym) : undefined;
      if (arm !== undefined) return arm;
    }
    // IMPLICIT-ANY instance bodies: an identifier reference to a BOUND
    // param answers the call site's concrete type wherever the checker
    // still says `any` (there is no `T` for mapType to substitute — the
    // binding rides here instead). Where tsc's own flow analysis DID
    // narrow the `any` (typeof/instanceof guards), a narrow CONSISTENT
    // with the binding wins — it IS the binding, an arm of it, or a
    // subclass; a CONTRADICTING narrow is the statically-dead branch of a
    // typeof dispatch this instantiation cannot take, and answering the
    // bound type there keeps dead branches on honest fences instead of
    // lowering the live value under a lying type.
    if (this.implicitParamTypes !== null && ts.isIdentifier(node)) {
      const sym = this.checker.getSymbolAtLocation(node);
      const bound = sym !== undefined ? this.implicitParamTypes.get(sym) : undefined;
      if (bound !== undefined && bound !== t) {
        if (t.flags & ts.TypeFlags.Any) return bound;
        const narrowedIr = this.mapTypeOf(t);
        const boundIr = this.mapTypeOf(bound);
        if (narrowedIr === null || boundIr === null) return bound;
        if (typeEquals(narrowedIr, boundIr)) return t;
        // A checked value can contain any runtime kind. A checker-proven
        // branch narrow therefore cannot contradict this specialization;
        // reads still validate the payload through maybeNarrow.
        if (boundIr.kind === "dyn") {
          // JSDoc and initializer inference are declaration types, not flow
          // proofs. A checked specialization must not reinstate those
          // stale layouts (mutable/null slots and heterogeneous JS arrays).
          const declaration = sym && this.checker.valueDeclarationOf(sym);
          const declared = declaration && ts.isParameter(declaration)
            ? this.mapTypeOf(this.checker.getTypeAtLocation(declaration.name)) : null;
          return declared && typeEquals(declared, narrowedIr) ? bound : t;
        }
        // A union binding narrowed to one of its arms (typeof/equality
        // guards over string|number bindings) — the narrow is truth.
        if (boundIr.kind === "union") {
          const arms = this.unions.get(boundIr.unionId)?.arms ?? [];
          const nArms =
            narrowedIr.kind === "union" ? (this.unions.get(narrowedIr.unionId)?.arms ?? [narrowedIr]) : [narrowedIr];
          if (nArms.every((n) => arms.some((a) => typeEquals(a, n)))) return t;
          return bound;
        }
        // An instanceof narrow to a SUBCLASS of the bound class — truth.
        if (
          boundIr.kind === "object" && narrowedIr.kind === "object" &&
          this.isSubclassOf(narrowedIr.className, boundIr.className)
        ) {
          return t;
        }
        return bound;
      }
    }
    return t;
  }

  /** mapType with this Lowerer's registries and (while a generic instance
   * body lowers) type-parameter bindings threaded through. A supplied mapper
   * retains interface-view substitutions while sharing ABI normalization. */
  mapTypeOf(t: ts.Type, mapper?: (type: ts.Type) => IrType | null): IrType | null {
    const mapped = mapper ? mapper(t) : mapType(t, this.typeCtx);
    return mapped === null || mapped.kind === "func" ? jsArgumentsFunctionType(this, t) ?? mapped : mapped;
  }

  /** The one position where a contextual UNION must not be adopted over the
   * expression's own: the LEFT operand of `&&`, `||`, or `??`. Adopting a
   * contextual union is normally safe because tsc proved the value
   * assignable to the slot; that proof does not exist here, because tsc
   * builds a logical operator's result by DROPPING the left's falsy (or
   * nullish) arms. `const s: string | null = (c ? env : undefined) || null`
   * contextually types the ternary `string | null` while its value is
   * `string | undefined` — adopting that strands the very arm the operator
   * exists to answer, throwing where Node yields the default. Such operands
   * represent by their own union; the operator's own lowering re-tags on
   * the branch where the dropped arms are gone. Narrow by design: only the
   * union choice is unsound here. A contextual ARRAY still types the
   * element, and an unmappable own type still falls back to the context. */
  inLogicalLeftPosition(node: ts.Expression): boolean {
    let n: ts.Node = node;
    while (n.parent && ts.isParenthesizedExpression(n.parent)) n = n.parent;
    const p = n.parent;
    if (!p || !ts.isBinaryExpression(p) || p.left !== n) return false;
    const k = p.operatorToken.kind;
    return (
      k === ts.SyntaxKind.AmpersandAmpersandToken ||
      k === ts.SyntaxKind.BarBarToken ||
      k === ts.SyntaxKind.QuestionQuestionToken
    );
  }

  /** True when a ?. token blocks this lowering — i.e. it is NOT the one an
   * active optional-chain lowering is currently handling. Every receiver-
   * typed lowering that supports chained receivers guards with this
   * instead of a raw questionDotToken check. */
  chainBlocked(
    ...nodes: (ts.CallExpression | ts.PropertyAccessExpression | ts.ElementAccessExpression)[]
  ): boolean {
    return nodes.some((n) => n.questionDotToken !== undefined && !this.chainHandled.has(n));
  }

  /** formatIrType with this Lowerer's registries (records and unions expand
   * to their structure in diagnostics). */
  fmt(t: IrType): string {
    return formatIrType(t, this.shapes, this.unions);
  }

  /** Whether an IR value has JavaScript Array identity. Homogeneous arrays
   * use the native array representation; non-empty fixed tuples use a
   * positional record shape so their slots can keep distinct types, but
   * Array.isArray must still answer true for both representations. */
  isArrayValueType(t: IrType): boolean {
    return t.kind === "array" || (t.kind === "record" && this.shapes.get(t.shapeId)?.tuple === true);
  }

  /** Runtime tags of every JavaScript-array arm in one union. Kept beside
   * isArrayValueType so Array.isArray's predicate and its narrowing bridge
   * cannot disagree about fixed tuple arms. */
  arrayValueTags(unionId: string): number[] {
    const def = this.unions.get(unionId);
    return def ? def.arms.flatMap((arm, tag) => (this.isArrayValueType(arm) ? [tag] : [])) : [];
  }

  /** Checked JSON conversion excludes undefined array slots because JSON
   * text cannot preserve that distinction. */
  jsonSafe(t: IrType): boolean {
    return isJsonSafeType(
      t,
      (id) => this.shapes.get(id),
      (id) => this.unions.get(id),
    );
  }

  jsonStringifySafe(t: IrType): boolean {
    return isJsonStringifySafeType(
      t,
      (id) => this.shapes.get(id),
      (id) => this.unions.get(id),
    );
  }

  /** True when a type is a BARE undefined-armed union — the one JSON-unsafe
   * shape whose rejections deserve their own wording: Node's stringify of
   * bare undefined is not a string at all and JSON text never matches the
   * arm, so exactness is unreachable and the fixes (narrow first / null arm
   * / make it an optional record FIELD, where drop-and-absent semantics ARE
   * Node's) are specific. Record fields don't count: an undefined-armed
   * union in field position is JSON-safe (isJsonSafeType), so a record that
   * still fails the fence does so for some other reason. */
  bareUndefinedArmedUnion(t: IrType): boolean {
    return isUndefinedArmedUnion(t, (id) => this.unions.get(id));
  }

  /** canCrossIslandBoundary with this Lowerer's registries — THE test
   * behind every marshal/exit decision (the implicit coercions, jsvalIn,
   * the checked island-exit cast). Rejections that follow a false answer
   * speak through boundaryIntoIslandMsg / boundaryOutOfIslandMsg. */
  boundarySafe(t: IrType): boolean {
    return canCrossIslandBoundary(
      t,
      (id) => this.shapes.get(id),
      (id) => this.unions.get(id),
    );
  }

  /** canExitIslandToType with this Lowerer's registries — the EXIT
   * direction's slightly wider test (bare undefined-armed unions of
   * JSON-safe data arms exit; the engine's undefined takes the undefined
   * arm before the JSON round trip). */
  boundaryExitSafe(t: IrType): boolean {
    return canExitIslandToType(
      t,
      (id) => this.shapes.get(id),
      (id) => this.unions.get(id),
    );
  }

  isIslandExpr(node: ts.Expression): boolean {
    return isIslandExpr(this, node);
  }

  /** True when this node's CHECKER type is proven `any[]`/`unknown[]`,
   * directly or through the intersection tsc builds for a readonly tuple
   * union (`(Model | readonly [Model, Command]) & any[]`; TS7 distributes
   * this over the union arms). These are forms of the `arg is any[]`
   * Array.isArray predicate; the VALUE behind them can still be a real
   * static array/tuple (maybeNarrow's bridge extracts the union's one
   * array-valued arm), so receiver-typed dispatch falls back to the LOWERED
   * type under this test. */
  checkerAnyArray(node: ts.Expression): boolean {
    return this.checkerAnyArrayType(this.typeOf(node));
  }

  /** Type-level half of checkerAnyArray, for narrowing sites that already
   * queried the checker type from a general AST node. */
  checkerAnyArrayType(t: ts.Type): boolean {
    const isAnyArray = (part: ts.Type): boolean =>
      this.checker.isArrayType(part) &&
      ((this.checker.getTypeArguments(part as ts.TypeReference)[0]?.flags ?? 0) &
        (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
    const visit = (part: ts.Type): boolean => {
      if (isAnyArray(part)) return true;
      // 5.9 leaves `(U) & any[]` as one intersection; 7 distributes it
      // into `(A & any[]) | (B & any[])`. An intersection is array-proven
      // when one constituent is; a union is array-proven only when EVERY
      // arm is, so an ordinary `any[] | string` never qualifies.
      if ((part.flags & ts.TypeFlags.Intersection) !== 0) {
        return ts.constituentTypes(part).some(visit);
      }
      if (part.isUnionType()) return ts.constituentTypes(part).every(visit);
      return false;
    };
    return visit(t);
  }

  /** The lowered static array/tuple value behind checkerAnyArray's
   * synthetic `any[]` spelling. Array.isArray can leave readonly tuple
   * unions as intersections that do not map directly, while maybeNarrow
   * still extracts the runtime-proven array arm from the original union.
   * Receiver dispatchers use this bridge instead of the synthetic type. */
  checkerArrayValue(node: ts.Expression): IrExpr | null {
    if (!this.checkerAnyArray(node)) return null;
    const value = this.lowerExpr(node);
    return this.isArrayValueType(value.type) ? value : null;
  }

  /** Substitutes a bound type parameter anywhere inside mapType's recursion
   * (`T`, `T[]`, `{ v: T }`, `(x: T) => T` all resolve). Inert outside
   * generic instantiation. */
  /** A generic alias / interface instantiation's identity for recursive shape ids: its declaration and the MAPPED type arguments
   * (`Update<S, A>` in an instantiation binding both to dyn is the identity of `Update<unknown, unknown>`), so every spelling of one
   * instantiation shares one recursive shape. Undefined for a type with no such identity. */
  private identityMemo = new Map<ts.Type, { key: string | undefined; sensitive: boolean; erased: boolean }>();
  private unionIdentityMemo = new Map<ts.Type, { key: string | undefined; sensitive: boolean; erased: boolean }>();
  private identityMemoScope = "";
  /** The memos of the instantiations left most recently (experimentalTsUntyped asks for an identity inside one all the time). */
  private readonly identityMemos = new Map<string, [typeof this.identityMemo, typeof this.unionIdentityMemo]>();
  /** The current generic instantiation's bindings as a string ("" outside one). */
  private instantiationScope(): string {
    const bindings = this.typeParamBindings, tsBindings = this.typeParamTsBindings;
    if ((!bindings || bindings.size === 0) && (!tsBindings || tsBindings.size === 0)) return "";
    return [...(bindings ?? [])].map(([sym, type]) => `${sym.name}=${type === ERASED ? "erased" : typeKey(type)}`).join(";") + "|" +
      [...(tsBindings ?? [])].map(([sym, type]) => `${sym.name}=${this.checker.typeToString(type)}`).join(";");
  }
  /** The printed type and where it is declared: stable across lowering orders (see the registries' placeholder ids). */
  describeType(t: ts.Type): string {
    const symbol = t.getAliasSymbol() ?? t.getSymbol();
    const decl = symbol !== undefined ? this.checker.declarationsOf(symbol)[0] : undefined;
    const where = decl !== undefined ? `${stableFileName(decl.getSourceFile().fileName)}:${decl.pos}` : "";
    return `${this.checker.typeToString(t)}|${where}`;
  }

  recursionIdentity(t: ts.Type): string | undefined {
    // Memoized per instantiation (the arguments map under the current bindings); a type met again while its own arguments
    // are mapping answers undefined (the checker type object stands).
    const scope = this.instantiationScope();
    if (this.identityMemoScope !== scope) {
      if (tsUntyped()) {
        this.identityMemos.delete(this.identityMemoScope);
        this.identityMemos.set(this.identityMemoScope, [this.identityMemo, this.unionIdentityMemo]);
        if (this.identityMemos.size > 256) this.identityMemos.delete(this.identityMemos.keys().next().value!);
      }
      [this.identityMemo, this.unionIdentityMemo] = this.identityMemos.get(scope) ?? [new Map(), new Map()];
      this.identityMemoScope = scope;
    }
    const hit = this.identityMemo.get(t);
    if (hit !== undefined) {
      // The memo skips the argument mapping, which is where a type parameter's resolution registers: keep that visible, or a
      // frame that depends on the instantiation would be memoized as context-free.
      if (hit.sensitive) noteContextResolution(hit.erased);
      return hit.key;
    }
    const before = contextResolutionCount(), erasedBefore = erasedParamCount();
    const key = this.recursionIdentityOf(t);
    this.identityMemo.set(t, { key, sensitive: contextResolutionCount() !== before, erased: erasedParamCount() !== erasedBefore });
    return key;
  }

  private recursionIdentityOf(t: ts.Type): string | undefined {
    const alias = t.getAliasSymbol();
    const aliasArgs = t.getAliasTypeArguments();
    let symbol: ts.Symbol | undefined, args: readonly ts.Type[] | undefined;
    if (alias !== undefined && aliasArgs !== undefined && aliasArgs.length > 0) { symbol = alias; args = aliasArgs; }
    else if ((t.flags & ts.TypeFlags.Object) !== 0 && ((t as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference) !== 0) {
      const typeArgs = this.checker.getTypeArguments(t as ts.TypeReference);
      const own = t.getSymbol();
      if (own !== undefined && typeArgs.length > 0) { symbol = own; args = typeArgs; }
    }
    if (symbol === undefined || args === undefined) return undefined;
    const decl = this.checker.declarationsOf(symbol)[0];
    const keys: string[] = [];
    for (const arg of args) {
      const mapped = this.mapTypeOf(arg);
      if (mapped === null) return undefined;
      keys.push(typeKey(mapped));
    }
    return `${symbol.name}@${decl?.getSourceFile().fileName ?? ""}:${decl?.pos ?? 0}<${keys.join(",")}>`;
  }

  /** A union's identity for recursive union ids: its constituents' identities (see recursionIdentity). */
  unionIdentity(t: ts.Type): string | undefined {
    if (!t.isUnionType()) return undefined;
    this.recursionIdentity(t); // refreshes the memos when the bindings moved
    const hit = this.unionIdentityMemo.get(t);
    if (hit !== undefined) {
      if (hit.sensitive) noteContextResolution(hit.erased);
      return hit.key;
    }
    const before = contextResolutionCount(), erasedBefore = erasedParamCount();
    const key = this.unionIdentityOf(t);
    this.unionIdentityMemo.set(t, { key, sensitive: contextResolutionCount() !== before, erased: erasedParamCount() !== erasedBefore });
    return key;
  }

  private unionIdentityOf(t: ts.Type): string | undefined {
    const keys: string[] = [];
    for (const part of ts.constituentTypes(t)) {
      const key = this.recursionIdentity(part);
      if (key !== undefined) { keys.push(key); continue; }
      if ((part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike)) !== 0) { keys.push(this.checker.typeToString(part)); continue; }
      return undefined;
    }
    return keys.sort().join("|");
  }

  readonly typeParamResolver = (t: ts.Type): IrType | null => {
    if (!(t.flags & ts.TypeFlags.TypeParameter)) return null;
    // A type parameter met with no binding in scope still makes the mapping context-dependent (the same type maps differently
    // inside an instantiation): it must not be memoized as context-free.
    noteContextResolution();
    if (!this.typeParamBindings) return null;
    const sym: ts.Symbol | undefined = t.getSymbol();
    return (sym && this.typeParamBindings.get(sym)) ?? null;
  };

  /** The ts-level twin of typeParamResolver: the bound CHECKER type of a
   * type parameter in the current instantiation (typeParamTsBindings), for
   * the resolutions where mapType's widening already dropped what the body
   * needs (indexed accesses over literal-bound keys). Inert outside
   * call-keyed generic instantiation. */
  readonly typeParamTsResolver = (t: ts.Type): ts.Type | null => {
    if (!this.typeParamTsBindings || !(t.flags & ts.TypeFlags.TypeParameter)) return null;
    noteContextResolution();
    const sym: ts.Symbol | undefined = t.getSymbol();
    return (sym && this.typeParamTsBindings.get(sym)) ?? null;
  };

  irTypeOf(node: ts.Node): IrType {
    if (!tsUntyped()) return this.declaredIrTypeOf(node);
    return isUntypedVariable(this, node) ? DYN : withHeldUnits(this, node, this.declaredIrTypeOf(node));
  }

  private declaredIrTypeOf(node: ts.Node): IrType {
    const t = this.typeOf(node);
    // JS inference can leave mutable fields, accessor parameters and
    // locals at null/undefined despite later writes. Keep mutable native
    // storage instead of a slot restricted to the initializer's unit value.
    if (isJsSourceFile(node.getSourceFile()) && (t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0) return DYN;
    // A JS binding the checker narrowed to never on the web host under native dyn (`const { publish } = useScene()`,
    // where useScene returns a context value the checker believed always null, React being page JavaScript): never
    // describes no value, and the page's object is there at runtime, so the binding holds any value.
    if ((tsUntyped() || isJsSourceFile(node.getSourceFile()) && browserTarget() && nativeDyn()) && (t.flags & ts.TypeFlags.Never) !== 0) return DYN;
    // A never-tainted JS type (neverTaintedJsType) maps — never rides as
    // f64 — but must not: pre-empt the mapping so the JS fallback below
    // answers instead.
    const mapped = neverTaintedJsType(this, node, t) ? null : this.mapTypeOf(t);
    if (!mapped) {
      // Typed JS class instances (experiment): a constructed instance's type comes from its value even when the
      // checker's instance type has no static mapping (a member of an unmappable type).
      const constructed = typedJsLocals() ? this.jsConstructedInstanceType(node) : null;
      if (constructed) return constructed;
      const argumentsType = jsArgumentsFunctionType(this, t);
      if (argumentsType !== null) return argumentsType;
      // The checked-dynamic declaration fallback (dynFallbackType): a
      // JAVASCRIPT binding of any inference residue, or a TypeScript
      // binding of genuine checker-`any`, becomes the checked-dynamic
      // kind instead of a compile fence — 'unknown' with the boundary
      // checks coerceToExpected already applies (dynFrom into the slot,
      // validated dynCheck out) and per-site fences for operations dyn
      // cannot carry. JS arrays keep their array-ness (any[]/never[]
      // evolving arrays become unknown[]), so length/push/index still
      // lower.
      const dyn = dynFallbackType(this, node, t);
      if (dyn) return dyn;
      if (browserTarget() && isJsSourceFile(node.getSourceFile())) return DYN;
      this.badType(node, t);
    }
    // Browser target: JavaScript objects keep engine identity. Only scalar
    // types stay static; objects, arrays and functions are engine values.
    if (browserTarget() && isJsSourceFile(node.getSourceFile()) && (mapped!.kind === "dyn" || !this.browserScalarType(mapped!))) {
      const constructed = this.jsConstructedInstanceType(node);
      if (constructed) return constructed;
      if (!this.browserScalarType(mapped!)) return DYN;
    }
    return jsOpenObjectType(node, mapped, this.shapes, this.unions);
  }

  /* Browser target: minified JavaScript reuses one variable for values of
   * different kinds (`var isHidden = !1; ... isHidden = 31 - clz32(lane)`).
   * A JS binding keeps a static scalar type only when every value written to
   * it has one of that type's kinds; the writes of each scope are classified
   * once (by checker type) and cached. */
  holdsUndefined(t: IrType): boolean {
    return t.kind === "dyn" || t.kind === "jsval" || t.kind === "union" && this.armTag(t.unionId, UNDEFINED_T) >= 0;
  }
  private readonly jsWriteKinds = new WeakMap<ts.Node, Map<ts.Symbol, Set<string>>>();
  jsWritesAgree(nameNode: ts.Identifier, t: IrType): boolean {
    const symbol = this.checker.getSymbolAtLocation(nameNode);
    if (!symbol) return true;
    // A value that can be a missing element (the indexed-read prepass): the checker's type of it leaves undefined out.
    if (this.runtimeOptionalAssignedSymbols.has(symbol) && untypedPageJs(nameNode) && !this.holdsUndefined(t)) return false;
    let scope: ts.Node = nameNode;
    while (scope.parent && !ts.isSourceFile(scope) && !ts.isFunctionLike(scope)) scope = scope.parent;
    // A `var` hoists to its function; module-scope vars are written anywhere in the file.
    if (!ts.isSourceFile(scope)) {
      const decl = this.checker.valueDeclarationOf(symbol);
      if (decl && !ts.isParameter(decl) && ts.isSourceFile(decl.getSourceFile()) && !nodeInside(decl, scope)) scope = decl.getSourceFile();
    }
    const kindsOf = (u: IrType): Set<string> => {
      const out = new Set<string>();
      const add = (a: IrType) => out.add(a.kind === "f64" ? "number" : a.kind === "bool" ? "boolean" : a.kind === "string" ? "string" : a.kind === "undefinedT" || a.kind === "nullT" ? "unit" : "other");
      if (u.kind === "union") for (const a of this.unions.get(u.unionId)?.arms ?? []) add(a); else add(u);
      return out;
    };
    let table = this.jsWriteKinds.get(scope);
    if (!table) {
      table = new Map();
      const classify = (e: ts.Expression): string => {
        // A number untyped arithmetic produced may be a BigInt (js-number-taint.ts).
        if (numberTaintFor(this.checker).maybe(e)) return "other";
        const ty = this.checker.getTypeAtLocation(e);
        const f = ty.flags;
        if (f & (ts.TypeFlags.NumberLike)) return "number";
        if (f & ts.TypeFlags.StringLike) return "string";
        if (f & ts.TypeFlags.BooleanLike) return "boolean";
        if (f & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) return "unit";
        if ((f & ts.TypeFlags.Union) !== 0) {
          const parts = new Set(ts.constituentTypes(ty).map((p) => p.flags & ts.TypeFlags.NumberLike ? "number" : p.flags & ts.TypeFlags.StringLike ? "string" : p.flags & ts.TypeFlags.BooleanLike ? "boolean" : p.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null) ? "unit" : "other"));
          return parts.size === 1 ? [...parts][0]! : "mixed";
        }
        return "other";
      };
      const note = (id: ts.Identifier, kind: string) => {
        const sym = this.checker.getSymbolAtLocation(id);
        if (!sym) return;
        let set = table!.get(sym);
        if (!set) table!.set(sym, set = new Set());
        set.add(kind);
      };
      const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n) && ts.isIdentifier(n.left)) {
          const op = n.operatorToken.kind;
          if (op === ts.SyntaxKind.EqualsToken) note(n.left, classify(n.right));
          else if (op === ts.SyntaxKind.PlusEqualsToken) note(n.left, classify(n.right) === "number" && classify(n.left) === "number" ? "number" : "mixed");
          else if (op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment) note(n.left, "number");
          else if (op === ts.SyntaxKind.BarBarEqualsToken || op === ts.SyntaxKind.AmpersandAmpersandEqualsToken || op === ts.SyntaxKind.QuestionQuestionEqualsToken) note(n.left, "mixed");
        } else if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && ts.isIdentifier(n.operand) &&
            (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) {
          note(n.operand, "number");
        } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
          note(n.name, classify(n.initializer));
        } else if (ts.isForInStatement(n) && !ts.isVariableDeclarationList(n.initializer)) {
          // `for (k in o)` into an existing binding writes each key, a string (React's cloneElement reuses its
          // `var propName`, declared below with a number, as the key).
          let target: ts.Node = n.initializer;
          while (ts.isParenthesizedExpression(target)) target = target.expression;
          if (ts.isIdentifier(target)) note(target, "string");
        }
        ts.forEachChild(n, visit);
      };
      visit(scope);
      this.jsWriteKinds.set(scope, table);
    }
    const writes = table.get(symbol);
    if (!writes) return true;
    const allowed = kindsOf(t);
    for (const k of writes) if (k === "mixed" || k === "other" ? !allowed.has("other") : !allowed.has(k)) return false;
    return true;
  }

  /** Typed JS class instances (jsTypedObjectsEnabled: browser target with native dyn, on by default): the class instance type of a
   * JavaScript `const` whose initializer constructs a lowered JavaScript class (`const rq = new ObservableQuat(…)`), where
   * nothing can make the value anything else: the class binding is never reassigned and no constructor of its chain
   * returns a value. A type a JSDoc annotation gives is a hint JavaScript never checks, so it is never used. Ordinary
   * function-local `const` declarations and bindings whose checker type has no static mapping take this rule only with
   * SCRIPTC_JS_TYPED_LOCALS=1 as well (see typedJsLocals). Null otherwise. */
  jsConstructedInstanceType(node: ts.Node): IrType | null {
    if (!jsTypedObjectsEnabled() || !ts.isIdentifier(node)) return null;
    const decl = node.parent;
    if (!ts.isVariableDeclaration(decl) || decl.name !== node || !decl.initializer) return null;
    if (!ts.isVariableDeclarationList(decl.parent) || (decl.parent.flags & ts.NodeFlags.Const) === 0) return null;
    if (/@type\b/.test(decl.getSourceFile().text.slice(decl.parent.parent?.pos ?? decl.parent.pos, decl.getStart()))) return null;
    let init: ts.Expression = decl.initializer;
    while (ts.isParenthesizedExpression(init)) init = init.expression;
    if (!ts.isNewExpression(init) || !ts.isIdentifier(init.expression)) return null;
    const classDecl = this.stableJsClassOf(init.expression, 0);
    if (!classDecl) return null;
    const className = this.classNamer(classDecl);
    return this.classes.has(className) ? { kind: "object", className } : null;
  }

  /** The JavaScript class an identifier always names: a class declaration, or a `const`/never-assigned binding of a class
   * expression, whose constructor chain returns no value. */
  private stableJsClassOf(id: ts.Identifier, depth: number): ts.ClassLikeDeclaration | null {
    if (depth > 8) return null;
    const raw = this.checker.getSymbolAtLocation(id);
    const sym = raw && raw.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(raw) : raw;
    const decls = sym ? this.checker.declarationsOf(sym) : [];
    if (decls.length !== 1) return null;
    const d = decls[0]!;
    let cls: ts.ClassLikeDeclaration | null = null;
    if (ts.isClassDeclaration(d)) cls = d;
    else if (ts.isVariableDeclaration(d) && d.initializer && ts.isClassExpression(d.initializer) && ts.isIdentifier(d.name)) {
      if (!this.neverAssigned(d.name)) return null;
      cls = d.initializer;
    }
    if (!cls || !isJsSourceFile(cls.getSourceFile())) return null;
    const ctor = cls.members.find((m) => ts.isConstructorDeclaration(m)) as ts.ConstructorDeclaration | undefined;
    let returns = false;
    const visit = (n: ts.Node): void => { if (returns || ts.isFunctionLike(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n)) return; if (ts.isReturnStatement(n) && n.expression) returns = true; else n.forEachChild(visit); };
    ctor?.body?.forEachChild(visit);
    if (returns) return null;
    const base = cls.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;
    if (base && !(ts.isIdentifier(base) && this.stableJsClassOf(base, depth + 1))) return null;
    return cls;
  }

  /** Whether a module or function binding is never the target of an assignment in its own file. */
  private readonly assignedNames = new WeakMap<ts.SourceFile, Set<string>>();
  private neverAssigned(name: ts.Identifier): boolean {
    const sf = name.getSourceFile();
    let set = this.assignedNames.get(sf);
    if (!set) {
      set = new Set<string>();
      const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(n.left)) set!.add(n.left.text);
        if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && ts.isIdentifier(n.operand)) set!.add(n.operand.text);
        n.forEachChild(visit);
      };
      sf.forEachChild(visit);
      this.assignedNames.set(sf, set);
    }
    return !set.has(name.text);
  }

  /** Types a browser-target JS binding keeps static: numbers, strings,
   * booleans and unions of those with undefined/null. */
  browserScalarType(t: IrType): boolean {
    if (t.kind === "f64" || t.kind === "bool" || t.kind === "string" || t.kind === "dyn") return true;
    // Unit-only types (`var x = null`) are placeholders for later values.
    if (t.kind === "union") {
      const arms = this.unions.get(t.unionId)?.arms ?? [];
      return arms.every(a => a.kind === "f64" || a.kind === "bool" || a.kind === "string" || a.kind === "undefinedT" || a.kind === "nullT") &&
        arms.some(a => a.kind === "f64" || a.kind === "bool" || a.kind === "string");
    }
    return false;
  }

  /** Exact-shape enforcement (SC2002). Records are monomorphic structs, so
   * everywhere a value flows into a typed slot (call arg, initializer,
   * assignment, field, return) the shapes must MATCH — or width-coerce:
   * coerceToExpected already ran widthCoerce (the copy-reshape family),
   * so what reaches here is the RESIDUE its rules decline, and the
   * diagnostic names the first blocking rule (describeRecordWidthBlocker).
   * Non-record mismatches are not reachable through tsc-clean programs; the
   * validator ICEs on them as the usual backstop. */
  requireExactShape(node: ts.Node, actual: IrType, expected: IrType): void {
    if (typeEquals(actual, expected)) return;
    // dyn mismatches first. A dyn ('unknown') value flowing into a typed
    // slot needs a CHECKED cast — the hint points at `as <type>`; tsc
    // usually rejects this before we do, so the fence is mostly defensive.
    // The reverse — a TYPED value flowing into an 'unknown' slot
    // (`const u: unknown = 5`, an unknown-typed param/return) — IS tsc-clean
    // and rejected here: a typed value has no dynamic representation
    // (constructing a dyn from static values is deliberately out this
    // round; only JSON.parse results are dyn).
    if (actual.kind === "dyn") {
      this.unsupported(
        "SC1100",
        node,
        `passing 'unknown' values where '${this.fmt(expected)}' is expected`,
      );
    }
    if (expected.kind === "dyn") {
      // Function values BOX into dyn when their signature crosses
      // (canBoxFuncIntoDyn — coerceToExpected already converted those), so
      // reaching here with a func means a param/result type outside the
      // conversion domains, a generic signature's residue, or an overload
      // set — name the shape instead of the generic typed-to-unknown
      // wording.
      if (actual.kind === "func") {
        this.unsupported(
          "SC1101",
          node,
          `passing '${this.fmt(actual)}' function values into 'unknown' slots (a parameter or result type has no dynamic representation — only JSON-safe data, Uint8Array, undefined-armed unions of those, 'unknown', and functions over the same set cross)`,
        );
      }
      this.unsupported("SC1101", node);
    }
    // jsval mismatches surviving coerceToExpected involve a type with no
    // island representation (in) or no validated exit (out).
    if (actual.kind === "jsval") {
      this.unsupported("SC1090", node, boundaryOutOfIslandMsg(this.fmt(expected)));
    }
    if (expected.kind === "jsval") {
      this.unsupported("SC1090", node, boundaryIntoIslandMsg(this.fmt(actual)));
    }
    // Class-value mismatches: the pointed stories — a widening whose
    // constructor ABIs differ (construction through the slot would
    // dispatch a mismatched signature), or a structural flow between
    // unrelated classes (nominal identity is the IR's only class
    // subtyping, instances and values alike).
    if (actual.kind === "classval" && expected.kind === "classval") {
      const sub = this.classes.get(actual.className);
      const sup = this.classes.get(expected.className);
      if (sub && sup && this.isSubclassOf(actual.className, expected.className)) {
        this.unsupported(
          "SC1090",
          node,
          `class values whose constructor signatures differ ('${this.fmt(actual)}' into a '${this.fmt(expected)}' slot: construction through the slot completes against the base signature, which '${sub.def.jsName ?? actual.className}' does not share — declare matching constructor parameters)`,
        );
      }
      this.unsupported(
        "SC1090",
        node,
        `structurally-typed class-value flows ('${this.fmt(actual)}' into a '${this.fmt(expected)}' slot: only a class and its subclasses share a slot — extend the base class)`,
      );
    }
    // Union-involving mismatches first: a union flowing into a different
    // union's slot (even a superset) would need a runtime re-tag — its own
    // diagnostic, not the record one. Arm-into-union coercions were already
    // wrapped by coerceToExpected before this check runs.
    if (containsUnion(actual) || containsUnion(expected)) {
      this.pushDiag(unionMismatchDiag(this.fmt(expected), this.fmt(actual), locOf(node)));
      throw new PoisonError();
    }
    if (containsRecord(actual) || containsRecord(expected)) {
      // A record→record pair gets the pointed story: WHICH width rule
      // declined (a field that doesn't lift, a required field with no
      // source, an index signature that could hold the completed key).
      const detail =
        actual.kind === "record" && expected.kind === "record"
          ? (this.describeRecordWidthBlocker(actual.shapeId, expected.shapeId) ?? undefined)
          : undefined;
      this.pushDiag(recordShapeMismatchDiag(this.fmt(expected), this.fmt(actual), locOf(node), detail));
      throw new PoisonError();
    }
    // Everything else — a plain-kind mismatch like a string flowing into a
    // class-instance slot — is tsc-rejected in the lowering world and only
    // reaches here through preflight's project-world second chance (e.g. a
    // Promise reject called with a non-Error reason, clean under the lib's
    // `reason?: any`). The honest fence; silence would hand the emitter a
    // reinterpret and the validator an ICE.
    this.unsupported(
      "SC1090",
      node,
      `'${this.fmt(actual)}' values where '${this.fmt(expected)}' is expected`,
    );
  }

  /** Unwraps a HYBRID (function-with-properties) record to its callable:
   * a record whose shape carries the reserved `%call` func field reads
   * that field; anything else returns unchanged. The consumer half of
   * type-mapper.ts's chalk-shape mapping — call paths and func-slot coercions
   * share it. */
  hybridCallUnwrap(expr: IrExpr): IrExpr {
    if (expr.type.kind !== "record") return expr;
    const shape = this.shapes.get(expr.type.shapeId);
    const call = shape?.fields.find((f) => f.name === "%call");
    if (!call || call.type.kind !== "func") return expr;
    return { kind: "recordGet", obj: expr, shapeId: expr.type.shapeId, field: "%call", type: call.type, loc: expr.loc };
  }

  /** The tag of the union arm equal to `arm`, or -1 (unknown union / no
   * such arm). Arm lists are canonical (typeKey-sorted) and interned, so
   * this is THE tag for that (union, arm) pair program-wide — every wrap,
   * narrow, and tag test agrees by construction. */
  armTag(unionId: string, arm: IrType): number {
    return this.unions.armTag(unionId, arm);
  }

  /** Literal ownership depends only on the union contract and record layouts.
   * Recheck it when recursive placeholders close, not for every literal. */
  literalUnionArm(unionId: string, values: readonly UnionLiteral[]): (IrType & { kind: "record" }) | null {
    const def = this.unions.get(unionId);
    if (!def || values.length === 0) return null;
    let cached = this.unionLiteralOwners.get(unionId);
    if (!cached || cached.shapes !== this.shapes.revision || cached.unions !== this.unions.revision) {
      cached = { owners: discriminantOwners(def, (id) => this.shapes.get(id)), shapes: this.shapes.revision, unions: this.unions.revision };
      this.unionLiteralOwners.set(unionId, cached);
    }
    return literalUnionArm(def, values, (id) => this.shapes.get(id), cached.owners) ?? this.sharedTagArms(def, values)[0] ?? null;
  }

  /** The field whose literals tell a union's members apart: its discriminator's, or the one its members share over several
   * layouts each (SharedUnionTags). */
  unionTagField(def: IrUnionDef): string | undefined {
    return def.discriminant?.field ?? this.unions.sharedTagsOf(def.id)?.field;
  }

  /** Both unions keep their members apart by the same field over several layouts each: a value's arm is already its member's. */
  private sameUnionTags(from: IrUnionDef, to: IrUnionDef): boolean {
    const field = this.unions.sharedTagsOf(from.id)?.field;
    return this.unionTagField(to) === undefined || (field !== undefined && field === this.unionTagField(to));
  }

  private sharedTagArms(def: IrUnionDef, values: readonly UnionLiteral[]): (IrType & { kind: "record" })[] {
    const shared = def.discriminant ? undefined : this.unions.sharedTagsOf(def.id);
    const [first, ...rest] = values.map((value) => shared?.arms.get(JSON.stringify(value)));
    if (!shared || !first || rest.some((arms) => arms !== first)) return [];
    return first.filter((arm): arm is IrType & { kind: "record" } => arm.kind === "record" && this.armTag(def.id, arm) >= 0 &&
      discriminantField(this.shapes.get(arm.shapeId), shared.field) !== null);
  }

  /** Implicit union construction. Wherever a value flows into a typed slot
   * (initializer, assignment, call argument, return, field write, record
   * literal field, ternary arm) whose expected type is a union and the
   * value's type is one of its arms, wrap it in a `unionWrap` carrying the
   * arm's canonical tag. Same-union values pass through untouched; anything
   * else (including a DIFFERENT union) is left for requireExactShape, which
   * rejects union mismatches with SC2003. */
  /** Engine typed-array views over a page ArrayBuffer (lowerNew), by IR node. */
  readonly pageViews = new WeakMap<IrExpr, ts.NewExpression>();
  /** A page view entering a compiled typed array would be a silent copy that
   * no longer aliases the page's storage: refused with the exact fix. */
  refusePageViewExit(expr: IrExpr, expected: IrType): void {
    if (expected.kind !== "bytes" && !(expected.kind === "union" && this.unions.get(expected.unionId)?.arms.some((a) => a.kind === "bytes"))) return;
    const node = this.pageViews.get(expr);
    if (!node) return;
    const name = ts.isIdentifier(node.expression) ? node.expression.text : "TypedArray";
    this.noLowering(
      `new ${name} over a page ArrayBuffer`,
      node,
      "a compiled typed array cannot alias page storage; copy the bytes out first — " +
        `new ${name}(buffer.slice(0)) — so the copy is the only referent, or keep the view in an 'any'-typed binding`,
    );
  }

  /** `Number` / `String` / `Boolean` / `BigInt` entering an untyped slot is the ONE constructor value
   * `x.constructor` answers for a primitive (identity), callable with any argument. */
  primitiveCtorIdentity(expr: IrExpr): IrExpr | null {
    if (expr.kind !== "closure" || !browserTarget() || !nativeDyn()) return null;
    const m = /^%builtin\.(String|Number|Boolean|BigInt)(\.dyn)?$/.exec(expr.fnName);
    if (!m || ![...this.primitiveCtorFns.values()].includes(expr.fnName)) return null;
    const canonical = m[1]!;
    if (nativePageWithoutEngine() && nativeAnyEnabled()) return canonical === "BigInt" ? null : lowerCompiledCtorValue(this, canonical, expr.loc);
    if (!hostHandlesEnabled()) return { kind: "jsOp", op: "globalGet", name: canonical, args: [], type: JSVAL, loc: expr.loc };
    return canonical === "BigInt" ? null : { kind: "call", callee: `%builtin.${canonical}.ctorValue`, args: [], type: DYN, loc: expr.loc };
  }

  /** A static value boxed into an 'unknown' (dyn) slot. A record with
   * fields (or an index signature), an array, and a union holding one box
   * as a live typed reference (boxesByReference), so a checked cast back to
   * the same type recovers the original (identity, WeakMap/Set keys, later
   * writes); the rest copy.
   * Shared by the direct conversion (coerceToExpected) and the width
   * family's dynIn lift, so a value boxes the same way whether it enters
   * the slot itself or as a field of a reshaped record (`{ _state: r }`
   * returned through a `(...) => { _state: any }` slot). */
  dynFromValue(expr: IrExpr, loc: SrcLoc): IrExpr {
    return { kind: "dynFrom", value: expr, type: DYN, loc, ...(this.boxesByReference(expr.type) ? { liveRef: true as const } : {}) };
  }

  /** dynFromValue's rule: a record with fields (or an index signature), an
   * array, or a union with such an arm. The union case is the common one:
   * an array element bound by for-of or read with `.at()`/`find()`, a Map
   * lookup or an optional field is typed `T | undefined`, and a `T` arm
   * must box as itself as it does on its own (the live union adapter boxes
   * the record and array arms by reference and the rest by value). */
  boxesByReference(type: IrType): boolean {
    if (type.kind === "array") return true;
    if (type.kind === "record") {
      const shape = this.shapes.get(type.shapeId);
      return !!shape && (shape.fields.length > 0 || shape.indexValue !== undefined);
    }
    if (type.kind === "union") return this.unions.get(type.unionId)?.arms.some((arm) => this.boxesByReference(arm)) ?? false;
    return false;
  }

  /** experimentalTsUntyped: untyped data is checked as what is expected, not as another type first: a missing text as
   * undefined where `string | undefined` is. */
  private checkedOnce(expr: IrExpr, expected: IrType): IrExpr {
    return expected.kind === "dyn" || expected.kind === "union" && expr.type.kind !== "union" &&
      this.unions.get(expected.unionId)?.arms.every((arm) => isUnitType(arm) || typeEquals(arm, expr.type)) ? uncheckedValue(expr) : expr;
  }

  coerceToExpected(expr: IrExpr, expected: IrType): IrExpr {
    if (expr.kind === "dynCheck") expr = this.checkedOnce(expr, expected);
    // A union of a class and its subclasses (or of several subclasses) into a slot of that base class: each arm upcasts.
    if (expr.type.kind === "union" && expected.kind === "object") {
      const helper = this.unionUpcastHelper(expr.type.unionId, expected.className, expr.loc);
      if (helper !== null) return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    if (expr.kind === "closure" && (expected.kind === "dyn" || expected.kind === "jsval")) {
      const ctor = this.primitiveCtorIdentity(expr);
      if (ctor) return this.coerceToExpected(ctor, expected);
    }
    this.refusePageViewExit(expr, expected);
    if (expr.type.kind === "moduleNs" && expected.kind === "record") {
      const record = this.moduleNamespaceRecord(expr, expected);
      if (record) return record;
    }
    // `import("./m")` into a loader of `Promise<{ emitter: Emitter }>`: the
    // promise settles with the namespace; the record is built from its
    // exports once the module has linked and run.
    if (expr.type.kind === "promise" && expr.type.inner.kind === "moduleNs" && expected.kind === "promise" && expected.inner.kind === "record") {
      const adapter = this.moduleNamespacePromiseAdapter(expr.type, expected);
      if (adapter) return { kind: "call", callee: adapter, args: [expr], type: expected, loc: expr.loc };
    }
    // (Into a promise of an untyped value, or an untyped value itself: Babylon Lite's `needsEsm ?
    // import("./shadow-fragment-esm.js") : null`, joined with null into one untyped value.)
    if (expr.type.kind === "promise" && expr.type.inner.kind === "moduleNs" &&
        (expected.kind === "promise" && expected.inner.kind === "dyn" || expected.kind === "dyn")) {
      const adapter = this.moduleNamespacePromiseObject(expr.type);
      if (adapter) {
        const settled: IrExpr = { kind: "call", callee: adapter, args: [expr], type: { kind: "promise", inner: DYN }, loc: expr.loc };
        return expected.kind === "dyn" ? this.coerceToExpected(settled, DYN) : settled;
      }
    }
    // A builtin module's namespace into an untyped slot (native): the module object (builtinNamespaceValue), the same
    // object for every use, its members the module's own. Before, it entered as its id, a string.
    if (expr.type.kind === "moduleNs" && (expected.kind === "dyn" || expected.kind === "jsval") && expr.type.moduleId.startsWith("builtin:") && llvmLaneTarget() && nativeDyn()) {
      const object = builtinNamespaceValue(this, expr.type.moduleId.slice("builtin:".length), "namespace", expr.loc);
      const value: IrExpr | null = !object ? null : expr.kind === "moduleNsRef" ? object
        : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc: expr.loc }], result: object, type: DYN, loc: expr.loc };
      if (value) return expected.kind === "dyn" ? value : this.coerceToExpected(value, expected);
    }
    // A program module's namespace into a slot untyped code holds (a dyn or page value): the module's namespace
    // object (moduleNamespaceObject), the same object for every import.
    if (expr.type.kind === "moduleNs" && (expected.kind === "dyn" || expected.kind === "jsval")) {
      const builder = this.moduleNamespaceObject(expr.type);
      if (builder !== null) {
        const object: IrExpr = { kind: "call", callee: builder, args: [], type: DYN, loc: expr.loc };
        const value: IrExpr = expr.kind === "moduleNsRef" ? object
          : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc: expr.loc }], result: object, type: DYN, loc: expr.loc };
        return expected.kind === "dyn" ? value : this.coerceToExpected(value, expected);
      }
    }
    // Island boundary, both directions. IN: any static value flowing into
    // an any-typed slot marshals implicitly (tsc allows the assignment;
    // the marshal is where its semantics live). OUT: an 'any' value
    // flowing into a typed slot compiles to a VALIDATED exit — like every
    // dyn→static edge, trust-but-verify: a lying `any` throws a catchable
    // TypeError instead of corrupting memory (SEMANTICS.md). Unmarshalable
    // and unextractable types fall through to requireExactShape's fences.
    if (expected.kind === "jsval" && expr.type.kind !== "jsval") {
      // Bare unit literals: the engine's own undefined/null (units have no
      // other producers, so dropping the operand loses nothing).
      if (isUnitType(expr.type)) {
        return { kind: "jsOp", op: expr.type.kind === "undefinedT" ? "undefLit" : "nullLit", args: [], type: JSVAL, loc: expr.loc };
      }
      // A void value (a call of a function that returns nothing, as an argument): it runs for its effect, and the
      // engine's undefined is what crosses, as JavaScript passes the call's undefined.
      if (expr.type.kind === "void") {
        return {
          kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc: expr.loc }],
          result: { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc: expr.loc }, type: JSVAL, loc: expr.loc,
        };
      }
      // A CHECKED-DYNAMIC (dyn/'unknown') value entering the island (the
      // `isJson ? JSON.parse(text) : islandParser(text)` config ternary):
      // the dyn tree deep-copies into engine values — data kinds only; a
      // dyn carrying a boxed function/handle/promise throws the catchable
      // TypeError at runtime (trust-but-verify, like every boundary).
      if (expr.type.kind === "dyn") {
        // Plain native (TS any is a page value): a compiled ArrayBuffer cannot be stored there as itself (it would be a byte view).
        const store = browserTarget() && nativeDyn() && !nativeAnyEnabled();
        return { kind: "jsMarshal", value: expr, type: JSVAL, ...(store ? { bufferStore: true as const } : {}), loc: expr.loc };
      }
      const crossed = untypedForPage(this, expr);
      if (crossed) return { kind: "jsMarshal", value: crossed, type: JSVAL, loc: expr.loc };
      if (this.boundarySafe(expr.type)) {
        return { kind: "jsMarshal", value: expr, type: JSVAL, loc: expr.loc };
      }
      // Closures cross as host functions when their signature marshals —
      // the same shapes jsvalIn admits at call arguments (`const f: any =
      // (x: number) => x * 3` is the declaration-slot spelling of the
      // package-callback pattern).
      if (
        expr.type.kind === "func" &&
        canMarshalTypedFuncIntoIsland(expr.type, (id) => this.shapes.get(id), (id) => this.unions.get(id))
      ) {
        return { kind: "jsMarshal", value: expr, type: JSVAL, loc: expr.loc };
      }
      // jsval-BEARING composites (a record holding `any` fields, an array
      // of such records) have no JSON marshal but an honest per-field
      // island construction — see jsvalLiftExpr.
      if (this.jsvalLiftable(expr.type)) {
        return this.jsvalLiftExpr(expr, expr.loc);
      }
      // A RegExp flowing into an 'any' slot: the fresh-engine-RegExp
      // rebuild (see jsvalIn's regex rule); computed regex values fall
      // through to requireExactShape's fence.
      if (expr.type.kind === "regex") {
        const re = islandRegexpOf(expr);
        if (re) return re;
      }
      // Browser target: every typed value has an engine form (functions as
      // wrappers, data copied field by field, instances by reference).
      if (browserTarget()) return { kind: "jsMarshal", value: expr, type: JSVAL, loc: expr.loc };
      return expr;
    }
    if (expr.type.kind === "jsval" && expected.kind !== "jsval") {
      // The jsval→dyn crossing (the world unification's engine-handle
      // kind): an 'any'-typed engine value flowing into an 'unknown'/
      // 'object'/JS-residue slot wraps BY REFERENCE as the checked-dynamic tree's island
      // kind — engine scalars normalize to native dyn kinds at wrap time,
      // typeof/truthiness/String()/=== route to the engine, un-armed dyn
      // walks fence loudly, and the value unwraps back identity-preserved
      // (scr_jsval_from_dyn). Monotone under evolution/widening: a value
      // wraps once at its first dyn edge and stays valid through every
      // subsequent dyn slot; narrowing never changes representation.
      // This wrap RETIRES the silent-wrong-answer fence-closure box for
      // jsval members of dyn object literals (lowerDynObjectLiteral's
      // coercion lands here first).
      if (expected.kind === "dyn") {
        return { kind: "dynFromJsval", value: expr, type: DYN, loc: expr.loc };
      }
      // An island value flowing into a PROMISE-typed slot (the inferred
      // `loadPlugins` return — `Promise.all(...)` lowered engine-side
      // against a Promise<any[]> inference): the island→static promise
      // bridge — the engine promise settles a fresh static promise (void
      // fulfillments drop, `any[]`-declared fulfillments exit
      // Array.isArray-gated by reference at the settle, 'any' parks as an
      // island handle). Only inner shapes the bridge can deliver take the
      // arm; the rest keep the exit fence with the type named.
      if (
        expected.kind === "promise" &&
        (expected.inner.kind === "void" ||
          expected.inner.kind === "jsval" ||
          (expected.inner.kind === "array" && expected.inner.elem.kind === "jsval"))
      ) {
        return { kind: "jsBridgePromise", value: expr, type: expected, loc: expr.loc };
      }
      // The exit set: everything round-trippable, plus bare undefined-armed
      // unions of JSON-safe data arms (the engine's undefined takes the
      // undefined arm before the JSON detour) — canExitIslandToType.
      if (this.boundaryExitSafe(expected)) {
        return { kind: "jsExit", value: expr, type: expected, loc: expr.loc };
      }
      // Browser target: a checked exit to any type (functions become
      // trampolines, compiled instances come back by type test).
      if (browserTarget() && expected.kind !== "void") return { kind: "jsExit", value: expr, type: expected, loc: expr.loc };
      return expr;
    }
    // A TYPED value flowing into an 'unknown' slot (`const u: unknown = 5`,
    // an unknown-typed param/return, a dyn-valued index slot): the
    // static→dyn conversion — dynFrom, a DEEP COPY (the jsMarshal aliasing
    // stance intoIndexValueSlot documents; SEMANTICS.md). Bare
    // undefined/null literals store the dyn unit values. Types outside the
    // dyn's domain (bytes, classes, Maps, ...) fall through to
    // requireExactShape's SC1101 fence.
    // A promise into a union whose one promise arm has another payload (`let pending: Promise<unknown> | null` given a
    // `Promise<void>`): it converts as it would into that promise alone.
    if (expected.kind === "union" && expr.type.kind === "promise" && this.armTag(expected.unionId, expr.type) < 0) {
      const promises = this.unions.get(expected.unionId)?.arms.filter((arm) => arm.kind === "promise") ?? [];
      if (promises.length === 1 && this.coercibleValue(expr.type, promises[0]!)) {
        const converted = this.coerceToExpected(expr, promises[0]!);
        if (typeEquals(converted.type, promises[0]!)) return this.coerceToExpected(converted, expected);
      }
    }
    // Promise payloads may widen at a checked return boundary, including
    // arrays inferred as tuple results by Promise.all. Keep both payload
    // ABIs explicit: box settlement, then validate the destination payload.
    if (expected.kind === "promise" && expected.inner.kind !== "void" && expr.type.kind === "promise" &&
        !typeEquals(expected, expr.type) && this.dynConvertible(expr.type) &&
        canDynCheckTo(expected, (id) => this.shapes.get(id), (id) => this.unions.get(id))) {
      return { kind: "dynCheck", value: this.coerceToExpected(expr, DYN), type: expected, loc: expr.loc };
    }
    // Promise<never> return holding a `return Promise.reject(value)` the
    // dyn arm typed promise<dyn>): awaiting through the slot ignores the
    // fulfillment payload (scr_await_void) and rejections flow untyped,
    // so the value passes through — one C representation, no adapter.
    if (
      expected.kind === "promise" &&
      expected.inner.kind === "void" &&
      expr.type.kind === "promise" &&
      expr.type.inner.kind !== "void"
    ) {
      return { kind: "promiseVoidWiden", value: expr, type: expected, loc: expr.loc };
    }
    if (expected.kind === "dyn" && expr.type.kind !== "dyn") {
      // Native void calls still have a JavaScript value: undefined. Keep
      // the call's effects before exposing that value to checked JS code.
      if (expr.type.kind === "void") {
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc: expr.loc }],
          result: dynUndefinedExpr(expr.loc), type: DYN, loc: expr.loc };
      }
      // Preserve the concrete class so checked property/method dispatch
      // discovers user Error subclasses. Runtime boxing selects the live
      // view by vtable even when an error first crosses through its base.
      if (expr.type.kind === "object" && this.errorHierarchyClassOf(expr.type.className)) {
        return {
          kind: "dynFrom",
          value: expr,
          type: DYN,
          loc: expr.loc,
        };
      }
      if (expr.kind === "unitLit" || this.dynConvertible(expr.type)) {
        return this.dynFromValue(expr, expr.loc);
      }
      // Browser target: dyn values are engine values; every type converts.
      if (browserTarget()) return { kind: "dynFrom", value: expr, type: DYN, loc: expr.loc };
      return expr;
    }
    // A dyn ('unknown') ACTUAL flowing into a typed slot the checker
    // approved (an assertion function's narrowing, the error-any world's
    // forgiven chains): the VALIDATED extraction — dynCheck, the
    // checked-cast machinery, applied automatically. Trust-but-verify,
    // exactly the island exit's stance: a value that doesn't match the
    // slot's type throws a catchable TypeError instead of misreading the
    // payload. Only dynCheck's own domain (JSON-representable types,
    // undefined-armed unions of those, bytes<u8>, the %Error root)
    // converts; everything else keeps requireExactShape's SC1100 fence.
    if (expr.type.kind === "dyn" && expected.kind !== "dyn") {
      if (this.dynCheckable(expected)) {
        return { kind: "dynCheck", value: expr, type: expected, loc: expr.loc };
      }
      return expr;
    }
    // A HYBRID (function-with-properties) record flowing into a plain
    // func slot extracts its reserved %call field — the chalk shape's
    // "the value IS callable" half (type-mapper.ts's hybrid mapping).
    if (expected.kind === "func" && expr.type.kind === "record") {
      const un = this.hybridCallUnwrap(expr);
      if (un !== expr && typeEquals(un.type, expected)) return un;
    }
    // A zero-param function whose RETURN is a wider record array than the
    // slot's (`getRoutes: () => cachedRoutes` against `() => Narrow[]`):
    // the interned width adapter wraps it — each call maps the result
    // through the per-element record width copy.
    if (
      expected.kind === "func" &&
      expr.type.kind === "func" &&
      !typeEquals(expr.type, expected) &&
      expr.type.params.length === 0 &&
      expected.params.length === 0
    ) {
      const adapter = this.funcReturnWidthAdapter(expr.type, expected, expr.loc);
      if (adapter) {
        return { kind: "call", callee: adapter, args: [expr], type: expected, loc: expr.loc };
      }
    }
    // JS func-into-func mismatches ride the checked-dynamic function
    // boundary: box the value (dynFrom), adapt to the slot (dynCheck) —
    // the thunk delivers JS arity exactly (extras ignored, missing args
    // the undefined dyn value), so `return _return` fits _mustCallInner's
    // inferred (unknown) => unknown slot even though the wrapper declares
    // (). JS files only: TypeScript signatures keep the exact-shape
    // fences (a mismatch there is a compile-time story, not a boundary).
    if (expected.kind === "func" && expr.type.kind === "func" && !typeEquals(expr.type, expected)) {
      const sf = this.program.getSourceFile(expr.loc.file);
      // The plain WasmGC lane (no browser) has no checked-dynamic function boundary (no dyn calls): the general
      // adapter below wraps the function statically when its pieces convert.
      if (sf !== undefined && isJsSourceFile(sf) && wasmGcLaneTarget() && !browserTarget()) {
        const adapter = this.funcCoerceAdapter(expr.type, expected, expr.loc);
        if (adapter) return { kind: "call", callee: adapter, args: [expr], type: expected, loc: expr.loc };
      }
      if (
        sf !== undefined && isJsSourceFile(sf) &&
        dynHoldable(expr.type, (id) => this.shapes.get(id), (id) => this.unions.get(id)) &&
        canAdaptDynFuncTo(expected, (id) => this.shapes.get(id), (id) => this.unions.get(id))
      ) {
        return {
          kind: "dynCheck",
          value: { kind: "dynFrom", value: expr, type: DYN, loc: expr.loc },
          type: expected,
          loc: expr.loc,
        };
      }
    }
    // A spawnSync-runner value (`defaultRunner` — its inferred return is
    // the opaque spawnRes) flowing into a slot whose signature returns
    // the structural result record tsc accepted: the interned adapter
    // forwards the call and converts the result field-wise.
    if (expected.kind === "func" && expr.type.kind === "func" && !typeEquals(expr.type, expected)) {
      const adapter = this.spawnResFnAdapter(expr.type, expected, expr.loc);
      if (adapter) {
        return { kind: "call", callee: adapter, args: [expr], type: expected, loc: expr.loc };
      }
    }
    // The GENERAL function-value adapter (funcCoerceAdapter): a function
    // whose signature differs from the slot's only by coercible pieces —
    // fewer parameters (JS ignores extras: `load(function () {})` into an
    // `(x?: string) => void` slot), parameters/results that wrap into
    // union arms, re-tag union-to-union, take a checked narrow, or cross
    // the dyn boundary — wraps in a fresh closure applying exactly those
    // conversions per call. Runs after the specialized adapters above so
    // their pointed shapes keep winning.
    if (expected.kind === "func" && expr.type.kind === "func" && !typeEquals(expr.type, expected)) {
      const adapter = this.funcCoerceAdapter(expr.type, expected, expr.loc);
      if (adapter) {
        return { kind: "call", callee: adapter, args: [expr], type: expected, loc: expr.loc };
      }
      // A function with a rest parameter whose result differs (`run: async (...args: unknown[]) => …` as `run(...args:
      // unknown[]): unknown`) goes through its untyped value.
      if (tsUntyped() && dynHoldable(expr.type, (id) => this.shapes.get(id), (id) => this.unions.get(id)) &&
          canAdaptDynFuncTo(expected, (id) => this.shapes.get(id), (id) => this.unions.get(id))) {
        return { kind: "dynCheck", value: { kind: "dynFrom", value: expr, type: DYN, loc: expr.loc }, type: expected, loc: expr.loc };
      }
    }
    // Derived-into-base widening: a legal implicit upcast (prefix layout —
    // a pointer reinterpret). Exactness stays required in every other
    // direction; there is never an implicit DOWNcast.
    if (
      expected.kind === "object" &&
      expr.type.kind === "object" &&
      expr.type.className !== expected.className &&
      this.isSubclassOf(expr.type.className, expected.className)
    ) {
      return { kind: "upcast", value: expr, type: expected, loc: expr.loc };
    }
    // CLASS-VALUE widening (classval:D into a classval:C slot): the same
    // pointer with only the static type changing — legal exactly when D
    // strictly descends from C AND the two completed constructor ABIs
    // agree, the invariant `newValue` completion against C's one
    // signature rests on. Mismatches fall through to requireExactShape's
    // pointed class-value fences.
    if (
      expected.kind === "classval" &&
      expr.type.kind === "classval" &&
      expr.type.className !== expected.className &&
      this.isSubclassOf(expr.type.className, expected.className)
    ) {
      const sub = this.classes.get(expr.type.className);
      const sup = this.classes.get(expected.className);
      // A generic FAMILY as the destination (`new () => Box<any>` slots):
      // no `%<family>.constructor` exists for the validator's ABI check
      // and no completion target is meaningful — the exact-shape fence
      // downstream names the class-value flow instead.
      if (sub && sup && !sup.generic && this.ctorAbiEquals(sub, sup)) {
        return { kind: "upcast", value: expr, type: expected, loc: expr.loc };
      }
    }
    if (expected.kind !== "union" || typeEquals(expr.type, expected)) {
      // A UNION value flowing into one of its own ARMS: the checker
      // proved the narrowing (control flow through a destructured
      // binding, `d ?? (d = ...)`, a predicate call — tsc typed the SITE
      // as the arm; the IR value still carries the declaration's union)
      // — the CHECKED extraction, exactly `x!`'s machinery: the proven
      // arm's payload comes out, every other arm throws the catchable
      // TypeError (divergence 38's lying-assertion stance — sound
      // narrowing never reaches them).
      if (
        expr.type.kind === "union" &&
        !isUnitType(expected) &&
        expected.kind !== "void" &&
        this.armTag(expr.type.unionId, expected) >= 0
      ) {
        // A function's widened inferred return (widenReducedReturn) also
        // holds records with more fields; those convert instead of throwing.
        const helper = widensReducedRecords(this, expected, expr.type)
          ? this.widthNarrowHelper(expr.type.unionId, expected, expr.loc)
          : this.narrowedArmHelper(expr.type.unionId, expected, expr.loc);
        if (helper) {
          return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
        }
      }
      // The same, into a SUBCLASS of one of the union's class arms (a guard
      // or assertion narrowed `SceneNode` to `Mesh`, whose class is a subclass
      // of the arm the union holds): the checked arm extraction, then the
      // checked class downcast.
      if (expr.type.kind === "union" && expected.kind === "object") {
        const viaDowncast = this.narrowedDowncast(expr, expected);
        if (viaDowncast) return viaDowncast;
        // And into an ANCESTOR of one of its class arms (`Sub | undefined`, which the checker proved defined, into a
        // `Base` slot): the checked arm extraction, then the upcast.
        const viaUpcast = this.narrowedUpcast(expr, expected);
        if (viaUpcast) return viaUpcast;
      }
      if (!typeEquals(expr.type, expected)) {
        const w = this.widthCoerce(expr, expected);
        if (w) return w;
        // A UNIT (null/undefined) flowing into a plain non-nullable slot
        // the checker approved (`null!` casts, non-strict assignments):
        // the stranded-source stance (divergence 38) without a union in
        // sight — the flow compiles to the catchable TypeError, where
        // Node lets the impossible value ride until (unless) it is used.
        const trap = this.strandedUnitTrap(expr, expected, expr.loc);
        if (trap) return trap;
      }
      return expr;
    }
    if (expr.type.kind === "union") {
      // A DIFFERENT union flowing into this slot: re-tag at runtime when
      // every arm maps (unionRetagHelper); anything unmappable falls
      // through to requireExactShape's SC2003.
      const helper = this.unionRetagHelper(expr.type.unionId, expected.unionId, expr.loc);
      if (helper) {
        return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
      }
      return expr;
    }
    if (expr.type.kind === "void") {
      // A void CALL RESULT flowing into a union with an undefined arm
      // (`var r = foo({})` where foo returns void — tsc's void slots map
      // to undefined-armed unions): JS's void value IS undefined, so the
      // wrap takes the undefined arm. The backends evaluate the void
      // operand for its effects and produce the interned unit instance
      // (the unionWrap void-payload rule).
      const undefTag = this.armTag(expected.unionId, UNDEFINED_T);
      if (undefTag >= 0) {
        return { kind: "unionWrap", unionId: expected.unionId, tag: undefTag, value: expr, type: expected, loc: expr.loc };
      }
      return expr;
    }
    const tag = this.armTag(expected.unionId, expr.type);
    if (tag >= 0 && expr.type.kind === "record" && expr.kind !== "recordLit") {
      const helper = this.recordUnionWrapHelper(expr.type, expected.unionId, expr.loc);
      if (helper) return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    if (tag < 0) {
      // A derived class flowing into a union with a base-class arm widens
      // first (nearest ancestor arm wins), then wraps like any arm value.
      if (expr.type.kind === "object") {
        for (let c = this.classes.get(expr.type.className)?.base ?? null; c; c = c.base) {
          const baseTag = this.armTag(expected.unionId, { kind: "object", className: c.def.name });
          if (baseTag >= 0) {
            const widened = this.upcastTo(expr, c.def.name);
            return { kind: "unionWrap", unionId: expected.unionId, tag: baseTag, value: widened, type: expected, loc: expr.loc };
          }
        }
      }
      // A derived CLASS VALUE against a union with a base classval arm
      // (`typeof Base | undefined` slots receiving D): the same nearest-
      // ancestor widening, gated by the constructor-ABI rule; a mismatch
      // falls through to the union fence.
      if (expr.type.kind === "classval") {
        const sub = this.classes.get(expr.type.className);
        for (let c = sub?.base ?? null; c; c = c.base) {
          const baseTag = this.armTag(expected.unionId, { kind: "classval", className: c.def.name });
          if (baseTag >= 0) {
            if (!sub || !this.ctorAbiEquals(sub, c)) break;
            const widened: IrExpr = { kind: "upcast", value: expr, type: { kind: "classval", className: c.def.name }, loc: expr.loc };
            return { kind: "unionWrap", unionId: expected.unionId, tag: baseTag, value: widened, type: expected, loc: expr.loc };
          }
        }
      }
      // A function value against a union with ONE function arm (`F | null`
      // slots receiving an arrow whose inferred return differs from F's: an
      // import() thunk into a loader of a record promise): the value converts
      // to that arm like a function-typed slot would, then wraps.
      if (expr.type.kind === "func") {
        const funcArms = (this.unions.get(expected.unionId)?.arms ?? []).filter((arm) => arm.kind === "func");
        if (funcArms.length === 1) {
          const converted = this.coerceToExpected(expr, funcArms[0]!);
          const convertedTag = this.armTag(expected.unionId, converted.type);
          if (convertedTag >= 0) return { kind: "unionWrap", unionId: expected.unionId, tag: convertedTag, value: converted, type: expected, loc: expr.loc };
        }
      }
      // A width-coercible value against a union: coerce into the SINGLE
      // width-liftable arm, then wrap like any arm value (widthLiftPlan's
      // liftWrap — several candidate arms are ambiguous and decline).
      const lift = this.widthLiftPlan(expr.type, expected);
      if (lift) return this.applyWidthLift(lift, expr, expected, expr.loc);
      // Arms OUTSIDE widthLiftPlan's domain keep the historic per-arm
      // widthCoerce probe (first match): index-signature record arms (the
      // overflow CAPTURE helper owns their reshapes) and `any[]` arms
      // (the island-boundary per-element lift). Bounded to those arm
      // shapes so the plan's ambiguity rule for record/array lifts is
      // never undone by a first-match fallback.
      {
        const def = this.unions.get(expected.unionId);
        if (def) {
          for (let i = 0; i < def.arms.length; i++) {
            const arm = def.arms[i]!;
            const boundaryArm =
              (arm.kind === "record" && this.shapes.get(arm.shapeId)?.indexValue !== undefined) ||
              (arm.kind === "array" && arm.elem.kind === "jsval");
            if (!boundaryArm) continue;
            const w = this.widthCoerce(expr, arm);
            if (w) {
              return { kind: "unionWrap", unionId: expected.unionId, tag: i, value: w, type: expected, loc: expr.loc };
            }
          }
        }
      }
      // A checker-approved value the union CANNOT represent: a unit
      // (`getV(): Foo | Bar { return null! }`, `null as any as T`), or a
      // record/array with NO width-lift candidate at all (`{} as
      // InstanceOne | InstanceTwo`). Every one is a LYING assertion —
      // tsc accepted the flow only through a cast/assertion our arm list
      // proves impossible — so it compiles to the stranded-arm TRAP
      // (divergence 38's stance: the catchable TypeError at the flow,
      // where Node lets the impossible value ride). AMBIGUOUS width
      // candidates stay compile fences: honest code lands there.
      // An ARRAY flowing into a union whose one array-like arm is a TUPLE (`matrix as Affine` where the asserted type
      // keeps an undefined arm, and `matrix` is the array the tuple-or-array union maps to): the tuple built from the
      // array (widthCoerce's %arr.tup), wrapped into its arm.
      if (expr.type.kind === "array") {
        const arms = this.unions.get(expected.unionId)?.arms ?? [];
        const tuples = arms.map((arm, at) => ({ arm, at })).filter(({ arm }) => arm.kind === "record" && this.shapes.get(arm.shapeId)?.tuple === true);
        if (tuples.length === 1 && !arms.some((arm) => arm.kind === "array")) {
          const built = this.widthCoerce(expr, tuples[0]!.arm);
          if (built) return { kind: "unionWrap", unionId: expected.unionId, tag: tuples[0]!.at, value: built, type: expected, loc: expr.loc };
        }
      }
      {
        const trap = this.strandedCoercionTrap(expr, expected, expr.loc);
        if (trap) return trap;
      }
      return expr;
    }
    return { kind: "unionWrap", unionId: expected.unionId, tag, value: expr, type: expected, loc: expr.loc };
  }

  /** Copy-based structural WIDTH coercion — a `Full` record flowing into a
   * narrower `{ id }` slot, or `Full[]` into `{ id }[]` (the Pick-typed
   * display-table pattern): TS's width subtyping is free on erased types,
   * but monomorphic structs must RESHAPE, so the value is rebuilt with the
   * subset of fields copied — per element, via an interned helper, for
   * arrays. A deliberate divergence from JS's aliasing (SEMANTICS.md 35,
   * next to the marshal-copy stance): mutations through the narrowed value
   * don't reach the original and vice versa. Exactly two flows coerce —
   * record→record and record-array→record-array, each target field copied
   * from a same-named source field whose type matches exactly or LIFTS
   * into the target field's union (see recordWidthHelper); anything
   * deeper keeps the exactness fences. Null when the pair isn't
   * width-coercible. */
  /** A width copy of a record keeps the source's integrity level (a frozen record's copy is frozen): only where the target has the level. */
  inheritRecordLevel(copy: IrExpr, source: IrExpr, loc: SrcLoc): IrExpr {
    if (!(browserTarget() && nativeDyn())) return copy;
    return { kind: "libCall", fn: "record.inherit", args: [copy, source], type: copy.type, loc };
  }

  widthCoerce(expr: IrExpr, expected: IrType): IrExpr | null {
    if (expected.kind === "record" && expr.type.kind === "record") {
      // Index-signature pairs reshape through the overflow CAPTURE helper
      // (the `Object.fromEntries(e) as ModelPricing` pattern — declared
      // collisions validate at runtime); plain shapes keep the field-copy
      // width helper. Each declines the other's shapes.
      const helper =
        this.recordWidthHelper(expr.type.shapeId, expected.shapeId, expr.loc) ??
        lowerRecordOvfCaptureHelper(this, expr.type.shapeId, expected.shapeId, expr.loc) ??
        this.indexRecordClosedHelper(expr.type.shapeId, expected.shapeId, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    // A CLASS INSTANCE flowing into a record slot (`new Point(0, 0)` into
    // `{ x: number; y: number }` — tsc's structural view of classes): the
    // same field-projecting copy, each target field read off the instance.
    if (expected.kind === "record" && expr.type.kind === "object") {
      const helper = this.objRecordWidthHelper(expr.type.className, expected.shapeId, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    // A RECORD flowing into a class-instance slot (`{x: 0, y: 0}` into
    // `A.Point` — the parameter-property data-class pattern): construction
    // IS the projection when the constructor is nothing but parameter
    // properties (recordToClassPlan's gates).
    if (expected.kind === "object" && expr.type.kind === "record") {
      const helper = this.recordClassWidthHelper(expr.type.shapeId, expected.className, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    // A CLASS VALUE flowing into a record slot (`var f: ShapeFactory =
    // Shape` — an interface matched by the class's STATIC side): the
    // record captures the statics — fields as copies, methods as the
    // zero-capture closures `const f = C.m` builds. Direct classRef
    // sources only: the projection reads no runtime value, so an effectful
    // source expression would lose its evaluation.
    if (expected.kind === "record" && expr.type.kind === "classval" && expr.kind === "classRef") {
      return this.classStaticsProjection(expr.type.className, expected.shapeId, expr.loc);
    }
    if (expected.kind === "array" && expr.type.kind === "array" && expected.elem.kind !== "jsval") {
      const same = this.sameList(expr, expected);
      if (same) return same;
      const helper = this.arrayWidthHelper(expr.type, expected, expr.loc);
      if (helper) return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
      // The EMPTY-array lift (widthLiftPlan's emptyArr rule), top-level:
      // `cmd.aliases` typed `(null | undefined)[]` (an `aliases: []`
      // table) flowing into a `string[]` slot.
      const lift = this.widthLiftPlan(expr.type, expected);
      if (lift?.how !== "emptyArr") return null;
      return this.applyWidthLift(lift, expr, expected, expr.loc);
    }
    // A TUPLE flowing into an array slot (`const NAMES = [...] as const`
    // assigned to a `readonly T[]` — the const-table pattern): TS erases
    // the arity for free; the monomorphic tuple REBUILDS as a fresh array,
    // each position's value lifted into the element type (the same copy
    // stance as every width coercion — later mutations don't alias).
    if (expected.kind === "array" && expr.type.kind === "record" && expected.elem.kind !== "jsval") {
      const helper = this.tupleArrayWidthHelper(expr.type.shapeId, expected, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    // An ARRAY asserted to a TUPLE (`[1, 3, 5].map(...) as Vec3`, `numbers(v, "vanish", 2) as [number, number]`):
    // the tuple builds from the array's leading positions, each lifted into its slot (the copy stance of the tuple
    // into array rule above: later writes through the array do not reach it). An array shorter than the tuple throws
    // a RangeError rather than leaving a typed slot without a value.
    if (expected.kind === "record" && expr.type.kind === "array") {
      const helper = this.arrayTupleWidthHelper(expr.type, expected.shapeId, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    // An `any[]` slot: any liftable element becomes one island handle per
    // element (the messages-array pattern — records holding `any` content).
    if (
      expected.kind === "array" &&
      expected.elem.kind === "jsval" &&
      expr.type.kind === "array" &&
      expr.type.elem.kind !== "jsval"
    ) {
      const helper = this.arrayToJsvalArrayHelper(expr.type.elem, expr.loc);
      if (!helper) return null;
      return { kind: "call", callee: helper, args: [expr], type: expected, loc: expr.loc };
    }
    return null;
  }

  /** One step of the recursive width-lift relation: how a `src`-typed
   * value enters a `dst`-typed slot under the copy-reshape family. The
   * pure planning side — nothing interns here, so whole plans validate
   * before any helper exists. The cases, in order:
   *   copy      — exact same type (typeEquals), the field/element moves as is
   *   retag     — union into union, every arm mapped (unionRetagMappable —
   *               identity arms and compatible payload conversions; a shared
   *               discriminant may select different record destinations)
   *   wrap      — a non-unit arm value into a union that contains it
   *   discriminantWrap — identical recursive layouts distinguished by
   *               their literal field value rather than their storage id
   *   liftWrap  — a record/array value into a union with NO identical arm
   *               but exactly ONE arm it width-lifts into (the findRoute
   *               rule applied at every level; several candidates are
   *               ambiguous and decline)
   *   width     — record into a strict-subset record (recordWidthPlan,
   *               recursively — NESTED width)
   *   arr       — array into array whose element pair lifts (per-element
   *               copy loop, arrayWidthHelper)
   *   dynIn     — a typed value into an 'unknown' (dyn) slot — the same
   *               static→dyn deep copy coerceToExpected applies top-level
   *   upcast    — a derived class instance into a base-typed slot (the
   *               prefix-layout pointer reinterpret, no copy)
   *   funcAdapt — a function into a slot whose signature differs only by
   *               CLEAN mechanical conversions (cleanFuncAdaptable); the
   *               stranded (trap-only) dispositions stay out of the plan
   * Null when the pair isn't in the relation — callers keep their fences. */
  widthLiftPlan(src: IrType, dst: IrType): WidthLift | null {
    if (typeEquals(src, dst)) return { how: "copy" };
    // An 'unknown' (dyn) DESTINATION slot: the static→dyn conversion —
    // dynFrom, a DEEP COPY (`{ v: 5 }` into `{ v: unknown }`, `number[]`
    // into `unknown[]` — tsc's top type over the width family's copies).
    if (dst.kind === "dyn" && src.kind !== "dyn" && this.dynConvertible(src)) {
      return { how: "dynIn" };
    }
    // The inverse for arrays: a DYN-held array (the browser mapping of an
    // empty `[]` literal's `never[]`, which carries no element contract)
    // flowing into a typed array slot tsc accepts it for — the VALIDATED
    // extraction (dynCheck), so an empty array comes out empty and any
    // element a dyn-typed path pushed is checked against the slot's type.
    // The same checked extraction into a scalar or record slot (a value the lowering holds as dyn - an untyped hook's result, a
    // field of a record built from untyped values - where the checker's declared type is concrete): validated at the boundary.
    if (src.kind === "dyn" && (dst.kind === "array" || dst.kind === "f64" || dst.kind === "string" || dst.kind === "bool" || dst.kind === "record" || dst.kind === "union") &&
        canDynCheckTo(dst, (id) => this.shapes.get(id), (id) => this.unions.get(id))) {
      return { how: "dynOut" };
    }
    if (dst.kind === "union") {
      if (src.kind === "union") {
        return this.unionRetagMappable(src.unionId, dst.unionId) ? { how: "retag" } : null;
      }
      // A unit-typed source can't wrap here (unionWrap requires the
      // LITERAL unit — and no lowered shape carries a bare unit field).
      if (isUnitType(src)) return null;
      const tag = this.armTag(dst.unionId, src);
      const def = this.unions.get(dst.unionId);
      if (!def) return null;
      if (tag >= 0) {
        const shape = src.kind === "record" ? this.shapes.get(src.shapeId) : undefined;
        if (shape && src.kind === "record" && this.recordUnionWrapPlan(src, def)) return { how: "discriminantWrap" };
        return { how: "wrap", tag };
      }
      const candidates: { tag: number; arm: IrType; lift: WidthLift }[] = [];
      def.arms.forEach((arm, i) => {
        if (isUnitType(arm)) return;
        const sameFamily =
          (src.kind === "record" && arm.kind === "record") ||
          (src.kind === "array" && arm.kind === "array") ||
          (src.kind === "func" && arm.kind === "func") ||
          (src.kind === "object" && arm.kind === "object") ||
          // Tuples already lift into ordinary array slots. Consider that
          // same conversion when the array is an arm of a union too.
          (src.kind === "record" && this.shapes.get(src.shapeId)?.tuple === true && arm.kind === "array") ||
          (src.kind === "object" && arm.kind === "record") ||
          (src.kind === "record" && arm.kind === "object");
        const lift = sameFamily ? this.widthLiftPlan(src, arm) : null;
        if (lift) candidates.push({ tag: i, arm, lift });
      });
      let selected = candidates;
      if (selected.length > 1 && src.kind === "record") {
        const source = this.shapes.get(src.shapeId);
        // An inferred JS union may widen its tag while retaining variants
        // with and without a value. Prefer the unique layout whose omitted
        // fields are explicitly undefined, rather than filling an optional
        // unknown slot and making both variants look equally compatible.
        const absentOnly = selected.filter(({ arm }) => {
          if (!source || arm.kind !== "record") return false;
          const target = this.shapes.get(arm.shapeId);
          return target !== undefined && target.fields.every((field) => {
            if (source.fields.some((present) => present.name === field.name)) return true;
            return isUnitType(field.type) || field.type.kind === "union" &&
              this.unions.get(field.type.unionId)?.arms.every(isUnitType) === true;
          });
        });
        // A record arm that has a field of every name the source has (tuples keep positional layouts).
        const keepsEveryField = (arm: IrType): boolean => {
          const target = arm.kind === "record" ? this.shapes.get(arm.shapeId) : undefined;
          return source !== undefined && target !== undefined && !source.tuple && !target.tuple &&
            source.fields.every((field) => target.fields.some((kept) => kept.name === field.name));
        };
        // That layout does not win when it holds the record only by dropping fields and another arm keeps every
        // field (`{ kind; type }` beside `{ kind; name; adapts?: true; type }`): the value is not its variant
        // (upstream scriptc 6f373b983b).
        if (absentOnly.length === 1 && !(!keepsEveryField(absentOnly[0]!.arm) && selected.some(({ arm }) => keepsEveryField(arm))))
          selected = absentOnly;
        // A record whose fields some arm keeps every one of: that arm is the value's own layout, widened; the others
        // hold it only by dropping fields. Prefer the unique lossless arm with the record's own field count, then the
        // unique one that also declares optional fields the record lacks, which complete as absent.
        if (selected.length > 1) {
          // Not an arm that needs a field the record may lack, where an interface-arms union's own record takes it as it is
          // (`{ damage?; tune }` into `{ damage; tune? } | { damage? }`).
          const declared = this.armsUnionBase.get(dst.unionId);
          const total = selected.some(({ arm }) => arm.kind === "record" && arm.shapeId === declared && !this.mayLackFor(src, arm));
          const lossless = selected.filter(({ arm }) => keepsEveryField(arm) && !(total && this.mayLackFor(src, arm)));
          const exact = lossless.filter(({ arm }) => arm.kind === "record" && this.shapes.get(arm.shapeId)?.fields.length === source?.fields.length);
          if (exact.length === 1) selected = exact;
          else if (exact.length === 0 && lossless.length === 1) selected = lossless;
        }
        // An interface-arms union keeps the declared shape's own record as the copy target: a source that is compatible
        // with several of its arms (a narrower record nothing builds) copies into that one. A union of message types can
        // be that same union (`{ type: "ready" } | { type: "lost"; zone }`, where both flow into a `{ type: string }`):
        // an arm that keeps every field goes first, and so do the tags.
        const base = this.armsUnionBase.get(dst.unionId);
        if (selected.length > 1 && base !== undefined && !this.recordUnionWrapPlan(src, def, candidates)) {
          const own = selected.filter(({ arm }) => arm.kind === "record" && arm.shapeId === base);
          if (own.length === 1) selected = own;
        }
      }
      // A derived class against several ancestor arms (`CameraNode |
      // SceneNode`): the nearest ancestor takes it, as a wrap of a derived
      // value into a base-typed slot always has.
      if (selected.length > 1 && src.kind === "object") {
        const nearest = selected.filter(({ arm }) => arm.kind === "object" &&
          !selected.some((other) => other.arm.kind === "object" && other.arm.className !== arm.className &&
            this.isSubclassOf(other.arm.className, arm.className)));
        if (nearest.length === 1) selected = nearest;
      }
      if (candidates.length > 1 && src.kind === "record" && (selected.length > 1 || this.writtenForOtherArm(selected[0]!.arm, src.shapeId, def)) &&
          this.recordUnionWrapPlan(src, def, candidates)) return { how: "discriminantWrap" };
      // (experimentalTsUntyped: two members with the same names, one of them with an untyped field where the other has its
      // type: the one that takes each field without a check.)
      if (selected.length > 1 && src.kind === "record" && tsUntyped()) {
        const unchecked = selected.filter(({ arm }) => arm.kind === "record" && this.shapes.get(src.shapeId)?.fields.every((field) => {
          const slot = this.shapes.get(arm.shapeId)?.fields.find((other) => other.name === field.name), lift = slot && this.widthLiftPlan(field.type, slot.type);
          return lift && lift.how !== "dynOut" && lift.how !== "narrow";
        }));
        if (unchecked.length === 1) selected = unchecked;
      }
      if (selected.length !== 1) return null;
      return { how: "liftWrap", tag: selected[0]!.tag, arm: selected[0]!.arm };
    }
    // A UNION source into a slot that is ONE of its arms (a width copy
    // whose target field narrowed — the option-table choices shape:
    // `value: boolean | string` copying into a `value: string` slot the
    // checker approved): the CHECKED extraction — narrowedArmHelper,
    // exactly `x!`'s machinery — the proven arm's payload comes out, any
    // other arm throws the catchable TypeError (divergence 38's stance).
    if (src.kind === "union" && !isUnitType(dst) && dst.kind !== "void" && this.armTag(src.unionId, dst) >= 0) {
      return { how: "narrow" };
    }
    // A DERIVED instance into a BASE-typed slot (`{ p: Q }` copying into
    // `{ p: P }`): the same implicit upcast coerceToExpected performs at
    // top level — prefix layout, a pointer reinterpret, no copy.
    if (
      dst.kind === "object" &&
      src.kind === "object" &&
      this.isSubclassOf(src.className, dst.className)
    ) {
      return { how: "upcast" };
    }
    // A FUNCTION into a slot whose signature differs only by CLEAN
    // mechanical conversions (fewer params — JS ignores extras — and
    // coercibleValue pieces): the general function-value adapter, plan-
    // gated to the clean subset. The stranded (trap-only) dispositions
    // funcCoerceAdapter also builds stay TOP-LEVEL only: a width plan
    // never promises a bridge that can only throw.
    if (dst.kind === "func" && src.kind === "func" && this.cleanFuncAdaptable(src, dst)) {
      return { how: "funcAdapt" };
    }
    if (dst.kind === "record" && src.kind === "record") {
      return this.recordWidthPlan(src.shapeId, dst.shapeId) !== null ? { how: "width" } : null;
    }
    if (dst.kind === "record" && src.kind === "union") {
      // A union of records can share a structural destination without
      // choosing one payload layout in advance. Plan every arm: omitted
      // destination fields need the ordinary optional-field completion,
      // and a required field missing from any arm still rejects the pair.
      const from = this.unions.get(src.unionId);
      if (!from || from.arms.length === 0 || !from.arms.every((arm) => arm.kind === "record")) return null;
      const key = `unionWidth:${src.unionId}:${dst.shapeId}`;
      if (this.widthPlanning.has(key)) return { how: "unionWidth" };
      this.widthPlanning.add(key);
      try {
        return from.arms.every((arm) => this.widthLiftPlan(arm, dst) !== null) ? { how: "unionWidth" } : null;
      } finally {
        this.widthPlanning.delete(key);
      }
    }
    if (dst.kind === "record" && src.kind === "object") {
      return this.objToRecordPlan(src.className, dst.shapeId) !== null ? { how: "objWidth" } : null;
    }
    if (dst.kind === "object" && src.kind === "record") {
      return this.recordToClassPlan(src.shapeId, dst.className) !== null ? { how: "clsWidth" } : null;
    }
    if (dst.kind === "array" && src.kind === "array") {
      if (this.widthLiftPlan(src.elem, dst.elem) !== null) return { how: "arr" };
      // The EMPTY-array lift: a unit-only element type (`readonly []`
      // mapped as the unit-element array, `(null | undefined)[]`) has no
      // per-element conversion into a data element — but the only value
      // such a slot honestly holds in the width family is EMPTY, so the
      // lift is a fresh empty array of the target type, guarded by a
      // runtime non-empty trap (the checked-extraction stance).
      if (this.unitOnlyElem(src.elem) && dst.elem.kind !== "jsval" && !this.unitOnlyElem(dst.elem)) {
        return { how: "emptyArr" };
      }
      return null;
    }
    // A TUPLE flowing into an array FIELD/ELEMENT (`aliases: ["ls"]` into
    // an `aliases: string[]` slot): per-position lifts, the top-level
    // tuple-into-array coercion applied recursively.
    if (dst.kind === "array" && src.kind === "record" && dst.elem.kind !== "jsval") {
      const from = this.shapes.get(src.shapeId);
      if (from?.tuple && from.fields.every((f) => this.widthLiftPlan(f.type, dst.elem) !== null)) {
        return { how: "tupleArr" };
      }
      return null;
    }
    return null;
  }

  /** True for the unit-only element types (`(null | undefined)[]`, the
   * `readonly []` mapping): a union whose every arm is a unit. */
  unitOnlyElem(t: IrType): boolean {
    if (t.kind !== "union") return false;
    const def = this.unions.get(t.unionId);
    return def !== undefined && def.arms.every((a) => isUnitType(a));
  }

  /** The build side of widthLiftPlan: the IrExpr converting `value` into
   * `dst` under a plan the caller validated. Interns whatever helpers the
   * lift needs (planned first, so the interns cannot fail — a failure here
   * is a lowerer bug, not a user diagnostic). */
  applyWidthLift(lift: WidthLift, value: IrExpr, dst: IrType, loc: SrcLoc): IrExpr {
    switch (lift.how) {
      case "copy":
        return value;
      case "wrap": {
        if (dst.kind !== "union") throw new InternalCompilerError("lowerer bug: wrap lift against a non-union");
        return { kind: "unionWrap", unionId: dst.unionId, tag: lift.tag, value, type: dst, loc };
      }
      case "discriminantWrap": {
        if (dst.kind !== "union" || value.type.kind !== "record") throw new InternalCompilerError("lowerer bug: record discriminator lift shape");
        const helper = this.recordUnionWrapHelper(value.type, dst.unionId, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned record discriminator lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "retag": {
        if (dst.kind !== "union" || value.type.kind !== "union") throw new InternalCompilerError("lowerer bug: retag lift shape");
        const retag = this.unionRetagHelper(value.type.unionId, dst.unionId, loc);
        if (!retag) throw new InternalCompilerError("lowerer bug: planned retag lift failed to intern");
        return { kind: "call", callee: retag, args: [value], type: dst, loc };
      }
      case "liftWrap": {
        if (dst.kind !== "union") throw new InternalCompilerError("lowerer bug: liftWrap lift against a non-union");
        const inner = this.widthLiftPlan(value.type, lift.arm) ?? this.downcastLift(value.type, lift.arm);
        if (!inner) throw new InternalCompilerError("lowerer bug: planned liftWrap arm stopped lifting");
        const lifted = this.applyWidthLift(inner, value, lift.arm, loc);
        return { kind: "unionWrap", unionId: dst.unionId, tag: lift.tag, value: lifted, type: dst, loc };
      }
      case "width": {
        if (dst.kind !== "record" || value.type.kind !== "record") throw new InternalCompilerError("lowerer bug: width lift shape");
        const helper = this.recordWidthHelper(value.type.shapeId, dst.shapeId, loc) ??
          (this.shapes.get(dst.shapeId)?.indexValue ? lowerRecordOvfCaptureHelper(this, value.type.shapeId, dst.shapeId, loc) : null);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned width lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "unionWidth": {
        if (dst.kind !== "record" || value.type.kind !== "union") throw new InternalCompilerError("lowerer bug: union width lift shape");
        const helper = this.unionRecordWidthHelper(value.type.unionId, dst, loc);
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "arr": {
        if (dst.kind !== "array" || value.type.kind !== "array") throw new InternalCompilerError("lowerer bug: arr lift shape");
        const same = this.sameList(value, dst);
        if (same) return same;
        const helper = this.arrayWidthHelper(value.type, dst, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned arr lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "tupleArr": {
        if (dst.kind !== "array" || value.type.kind !== "record") throw new InternalCompilerError("lowerer bug: tupleArr lift shape");
        const helper = this.tupleArrayWidthHelper(value.type.shapeId, dst, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned tupleArr lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "emptyArr": {
        if (dst.kind !== "array" || value.type.kind !== "array") throw new InternalCompilerError("lowerer bug: emptyArr lift shape");
        const helper = this.emptyArrayLiftHelper(value.type, dst, loc);
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "objWidth": {
        if (dst.kind !== "record" || value.type.kind !== "object") throw new InternalCompilerError("lowerer bug: objWidth lift shape");
        const helper = this.objRecordWidthHelper(value.type.className, dst.shapeId, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned objWidth lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "clsWidth": {
        if (dst.kind !== "object" || value.type.kind !== "record") throw new InternalCompilerError("lowerer bug: clsWidth lift shape");
        const helper = this.recordClassWidthHelper(value.type.shapeId, dst.className, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned clsWidth lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "narrow": {
        if (value.type.kind !== "union") throw new InternalCompilerError("lowerer bug: narrow lift on a non-union");
        const helper = this.copiedRecordNarrowHelper(value.type.unionId, dst, loc) ?? this.narrowedArmHelper(value.type.unionId, dst, loc);
        if (!helper) throw new InternalCompilerError("lowerer bug: planned narrow lift failed to intern");
        return { kind: "call", callee: helper, args: [value], type: dst, loc };
      }
      case "dynIn": {
        if (dst.kind !== "dyn") throw new InternalCompilerError("lowerer bug: dynIn lift against a non-dyn slot");
        return this.dynFromValue(value, loc);
      }
      case "dynOut": {
        if (value.type.kind !== "dyn") throw new InternalCompilerError("lowerer bug: dynOut lift from a non-dyn value");
        return { kind: "dynCheck", value, type: dst, loc };
      }
      case "upcast": {
        if (dst.kind !== "object" || value.type.kind !== "object") throw new InternalCompilerError("lowerer bug: upcast lift shape");
        return this.upcastTo(value, dst.className);
      }
      case "downcast": {
        if (dst.kind !== "object" || value.type.kind !== "object") throw new InternalCompilerError("lowerer bug: downcast lift shape");
        return { kind: "call", callee: this.downcastHelper(value.type, dst, loc), args: [value], type: dst, loc };
      }
      case "funcAdapt": {
        if (dst.kind !== "func" || value.type.kind !== "func") throw new InternalCompilerError("lowerer bug: funcAdapt lift shape");
        const adapter = this.funcCoerceAdapter(value.type, dst, loc);
        if (!adapter) throw new InternalCompilerError("lowerer bug: planned funcAdapt lift failed to intern");
        return { kind: "call", callee: adapter, args: [value], type: dst, loc };
      }
      default: {
        const _exhaustive: never = lift;
        void _exhaustive;
        throw new InternalCompilerError("unreachable");
      }
    }
  }

  /** Dispatch a structural copy from its runtime union tag. Each record
   * payload has its own field offsets and optional-field completions;
   * interpreting all arms as the destination layout would corrupt memory.
   * Intern before descending so recursive record unions can reuse it. */
  unionRecordWidthHelper(fromId: string, target: IrType & { kind: "record" }, loc: SrcLoc): string {
    const key = `unionWidth:${fromId}:${target.shapeId}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%union.record", key);
    this.widthHelpers.set(key, name);
    const type: IrType = { kind: "union", unionId: fromId };
    const value = varRef("value.0", type, loc);
    const from = this.unions.get(fromId);
    if (!from) throw new InternalCompilerError("lowerer bug: missing record union");
    const body: IrStmt[] = [];
    from.arms.forEach((arm, tag) => {
      const lift = this.widthLiftPlan(arm, target);
      if (!lift || arm.kind !== "record") throw new InternalCompilerError("lowerer bug: invalid union record plan");
      const narrowed: IrExpr = { kind: "unionNarrow", unionId: fromId, tag, value, type: arm, loc };
      body.push({
        kind: "if",
        cond: { kind: "unionIsTag", unionId: fromId, tag, negated: false, value, type: BOOL, loc },
        then: [{ kind: "return", value: this.applyWidthLift(lift, narrowed, target, loc), loc }],
        else_: null, loc,
      });
    });
    body.push({
      kind: "throw",
      value: {
        kind: "libCall", fn: "error.new",
        args: [{ kind: "strLit", value: "invalid record union tag", type: STRING, loc }],
        type: { kind: "object", className: "%TypeError" }, loc,
      },
      loc,
    });
    this.liftedFns.push({
      name, params: [{ localId: "value.0", name: "value", type }], returnType: target,
      locals: [{ id: "value.0", name: "value", type, mutable: false }], body, loc,
    });
    return name;
  }

  /** Interned `%rec.width.<n>(r)` — builds the target shape from a source
   * record by copying fields: every target field must exist on the source
   * with the EXACT same type, or with a type that LIFTS under
   * widthLiftPlan — an arm value wraps (`text: string` into
   * `text?: string`), a whole union re-tags (unionRetagMappable), a field
   * whose own record/array type needs narrowing reshapes RECURSIVELY
   * (nested width — the copy stance applies per level), and a MISSING
   * optional-flavored field completes to its undefined arm (the
   * literal-completion rule). TUPLES width-coerce too, arity-exact (TS
   * permits no other tuple width): per-position lifts, never completion.
   * Index-signature SOURCES narrow here like any wider record — declared
   * fields copy, the overflow drops with the width (missing target
   * fields decline: the overflow could hold them). Index-signature
   * TARGETS keep the overflow CAPTURE helper (widthCoerce's other arm).
   * Null when the shapes don't relate that way. */
  /** The pure planning half of recordWidthHelper — every target field's
   * lift, or null when the pair isn't width-coercible. Callers that must
   * validate a WHOLE plan before interning anything (the retag helper's
   * per-arm width lifts) probe with this. */
  recordWidthPlan(fromId: string, toId: string, withoutNumbers = false): Map<string, { src: IrType; lift: WidthLift } | { absent: true; utag: number } | { absentDyn: true } | { absentJs: true } | { absentNumber: true }> | null {
    const from = this.shapes.get(fromId);
    const to = this.shapes.get(toId);
    // INDEX-SIGNATURE sources narrow like any wider record — the target
    // fields copy off the declared struct slots and the overflow drops
    // with the rest of the width (divergence 36's stance; the absent-
    // completion rule below is the one extra fence). Index-signature
    // TARGETS keep the overflow CAPTURE helper (widthCoerce's other arm):
    // a fresh hybrid needs keyed writes, not a field-list literal.
    if (!from || !to || to.indexValue) return null;
    // Tuple↔record pairs never relate; tuple↔tuple only arity-exact.
    if (!!from.tuple !== !!to.tuple) return null;
    if (from.tuple && from.fields.length !== to.fields.length) return null;
    const key = `${fromId}:${toId}`;
    // Recursive shapes: an in-progress pair re-entered through its own
    // fields answers "assume coercible" — see widthPlanning.
    if (this.widthPlanning.has(key)) return new Map();
    this.widthPlanning.add(key);
    try {
      type FieldLift = { src: IrType; lift: WidthLift } | { absent: true; utag: number } | { absentDyn: true } | { absentJs: true } | { absentNumber: true };
      const plan = new Map<string, FieldLift>();
      for (const tf of to.fields) {
        const ff = from.fields.find((f) => f.name === tf.name);
        if (!ff) {
          // A target field MISSING on the source: legal exactly when it is
          // optional-flavored (an undefined-armed union) — the unset field
          // IS the undefined arm, the same rule literal completion applies
          // — or 'unknown' (a dyn slot holds the dyn undefined, exactly
          // the absent-property read: the options-record call shape
          // against `{ plugins: unknown, ... }`). Never for tuples: a
          // completed position would change .length and JSON where Node
          // keeps the source arity. Never for INDEX-SIGNATURE sources:
          // the overflow may hold this very key at runtime (tsc lets the
          // signature satisfy optional target members), so completing to
          // undefined would drop a value Node keeps — the pair stays
          // fenced.
          if (from.tuple || from.indexValue) return null;
          if (tf.type.kind === "dyn") {
            plan.set(tf.name, { absentDyn: true });
            continue;
          }
          // A page-value slot (`lodArgsBuffer?: GPUBuffer`, mapped to the
          // host value with no undefined arm of its own) holds the page's
          // undefined — the absent-property read's answer, as for 'unknown'.
          if (tf.type.kind === "jsval") {
            plan.set(tf.name, { absentJs: true });
            continue;
          }
          if (withoutNumbers && tf.type.kind === "f64") {
            plan.set(tf.name, { absentNumber: true });
            continue;
          }
          if (tf.type.kind !== "union") return null;
          const def = this.unions.get(tf.type.unionId);
          const utag = def ? def.arms.findIndex((a) => a.kind === "undefinedT") : -1;
          if (utag < 0) return null;
          plan.set(tf.name, { absent: true, utag });
          continue;
        }
        const lift = this.widthLiftPlan(ff.type, tf.type);
        if (!lift) return null;
        plan.set(tf.name, { src: ff.type, lift });
      }
      return plan;
    } finally {
      this.widthPlanning.delete(key);
    }
  }

  /** Post-hoc classifier for SC2002's record→record residue: WHY the
   * width family (recordWidthPlan and the overflow capture — widthCoerce's
   * two record arms) declined this pair — the FIRST blocking rule, named.
   * Pure description on the failure path (the site already carries the
   * rejection): mirrors the planners' gates, never changes what coerces,
   * and answers null when no pointed story applies (the generic message
   * stands). */
  describeRecordWidthBlocker(fromId: string, toId: string): string | null {
    const from = this.shapes.get(fromId);
    const to = this.shapes.get(toId);
    if (!from || !to) return null;
    if (to.indexValue) {
      // The overflow CAPTURE's gates (lowerRecordOvfCaptureHelper).
      if (from.tuple || to.tuple) return "a tuple cannot reshape into an index-signature record";
      const tIv = to.indexValue;
      const slotOk = (t: IrType): boolean =>
        typeEquals(t, tIv) ||
        (tIv.kind === "dyn" && (t.kind === "dyn" || this.dynConvertible(t))) ||
        this.widthLiftPlan(t, tIv) !== null;
      const consumed = new Set<string>();
      for (const tf of to.fields) {
        const sf = from.fields.find((f) => f.name === tf.name);
        if (sf) {
          if (this.widthLiftPlan(sf.type, tf.type) !== null) {
            consumed.add(tf.name);
            continue;
          }
          return `field '${tf.name}': '${this.fmt(sf.type)}' does not lift into '${this.fmt(tf.type)}'`;
        }
        if (tf.type.kind !== "union" || this.armTag(tf.type.unionId, UNDEFINED_T) < 0) {
          return `the expected field '${tf.name}' is required and the source has no field to copy into it`;
        }
        if (tIv.kind === "dyn" ? !this.dynConvertible(tf.type) : !typeEquals(tf.type, tIv)) {
          return `the expected field '${tf.name}' ('${this.fmt(tf.type)}') cannot take a runtime key collision from the '${this.fmt(tIv)}' signature slot`;
        }
      }
      for (const ff of from.fields) {
        if (consumed.has(ff.name)) continue;
        if (!slotOk(ff.type)) {
          return `the source field '${ff.name}' ('${this.fmt(ff.type)}') cannot enter the expected '[key: string]: ${this.fmt(tIv)}' slot`;
        }
      }
      if (from.indexValue && !slotOk(from.indexValue)) {
        return `the source's '[key: string]: ${this.fmt(from.indexValue)}' slot cannot enter the expected '[key: string]: ${this.fmt(tIv)}' slot`;
      }
      // The dispatch-writes gate: runtime-keyed writes can collide with a
      // declared field whose type is not the slot's.
      const dispatchWrites =
        from.indexValue !== undefined ||
        from.fields.some((ff) => !consumed.has(ff.name) && to.fields.some((f) => f.name === ff.name));
      if (dispatchWrites) {
        const bad = to.fields.find((f) =>
          tIv.kind === "dyn" ? !this.dynConvertible(f.type) : !typeEquals(f.type, tIv),
        );
        if (bad) {
          return `runtime-keyed writes can collide with the expected field '${bad.name}' ('${this.fmt(bad.type)}'), which cannot take a '${this.fmt(tIv)}' slot value`;
        }
      }
      return null;
    }
    // The field-copy plan's gates (recordWidthPlan).
    if (!!from.tuple !== !!to.tuple) return null;
    if (from.tuple && from.fields.length !== to.fields.length) {
      return `tuple arities differ (${from.fields.length} vs ${to.fields.length}; TS permits no tuple width)`;
    }
    for (const tf of to.fields) {
      const ff = from.fields.find((f) => f.name === tf.name);
      if (!ff) {
        if (from.tuple) return null;
        if (from.indexValue) {
          return `'${tf.name}' is not a declared field of the source, and the source's index signature could hold it at runtime (a completed undefined would drop that value)`;
        }
        if (tf.type.kind === "dyn" || tf.type.kind === "jsval") continue;
        if (tf.type.kind !== "union" || this.armTag(tf.type.unionId, UNDEFINED_T) < 0) {
          return `the expected field '${tf.name}' is missing on the source and is not optional`;
        }
        continue;
      }
      if (this.widthLiftPlan(ff.type, tf.type) === null) {
        const gap = this.innermostLiftGap(ff.type, tf.type, tf.name);
        return `field '${gap.path}': '${this.fmt(gap.src)}' does not lift into '${this.fmt(gap.dst)}'${gap.why}`;
      }
    }
    return null;
  }

  /** Where inside a pair that does not lift the mismatch is: the first field, position or element that fails, followed
   * down to the pair whose own parts all lift, with how many arms of a union took the value when that is the reason. */
  private innermostLiftGap(src: IrType, dst: IrType, path: string, seen = new Set<string>()): { path: string; src: IrType; dst: IrType; why: string } {
    const here = { path, src, dst, why: "" };
    const key = `${typeKey(src)}:${typeKey(dst)}`;
    if (seen.has(key)) return here;
    seen.add(key);
    const into = (from: IrType, to: IrType, at: string) => this.widthLiftPlan(from, to) === null ? this.innermostLiftGap(from, to, at, seen) : null;
    const shape = src.kind === "record" ? this.shapes.get(src.shapeId) : undefined;
    if (dst.kind === "union") {
      const arms = (this.unions.get(dst.unionId)?.arms ?? []).filter((arm) => !isUnitType(arm));
      if (src.kind === "union") {
        for (const arm of this.unions.get(src.unionId)?.arms ?? [])
          if (!isUnitType(arm) && this.widthLiftPlan(arm, dst) === null) return this.innermostLiftGap(arm, dst, path, seen);
        return here;
      }
      const fits = arms.filter((arm) => this.widthLiftPlan(src, arm) !== null).length;
      if (fits > 1) return { ...here, why: ` (${fits} members of the union fit it equally)` };
      return (arms.length === 1 ? into(src, arms[0]!, path) : null) ?? here;
    }
    if (dst.kind === "array" && src.kind === "array") return into(src.elem, dst.elem, `${path}[]`) ?? here;
    if (dst.kind === "array" && shape?.tuple) {
      for (const f of shape.fields) {
        const gap = into(f.type, dst.elem, `${path}.${f.name}`);
        if (gap) return gap;
      }
      return here;
    }
    const to = dst.kind === "record" ? this.shapes.get(dst.shapeId) : undefined;
    for (const tf of to?.fields ?? []) {
      const ff = shape?.fields.find((f) => f.name === tf.name);
      const gap = ff ? into(ff.type, tf.type, `${path}.${tf.name}`) : null;
      if (gap) return gap;
    }
    return here;
  }

  /** A record asserted to be one whose required numbers it lacks (`spawn as never` into a `Spawn` parameter, `row as Spawn`),
   * on a native page: the copy's missing numbers are undefined (missing-numbers.ts). Null where the ordinary copy works, or
   * something else is in the way. Only for an assertion: where a layout is chosen by its fields, a missing number counts. */
  recordWithoutNumbers(value: IrExpr, target: IrType | null): IrExpr | null {
    if (!nativePageWithoutEngine() || value.type.kind !== "record" || target?.kind !== "record") return null;
    if (value.type.shapeId === target.shapeId || this.recordWidthPlan(value.type.shapeId, target.shapeId)) return null;
    const helper = this.recordWidthHelper(value.type.shapeId, target.shapeId, value.loc, true);
    return helper ? { kind: "call", callee: helper, args: [value], type: target, loc: value.loc } : null;
  }

  recordWidthHelper(fromId: string, toId: string, loc: SrcLoc, withoutNumbers = false): string | null {
    const from = this.shapes.get(fromId);
    const to = this.shapes.get(toId);
    if (!from || !to) return null;
    // Plan every target field BEFORE interning anything (interned helpers
    // are part of the emitted program; a later field's failure must not
    // orphan one).
    const plan = this.recordWidthPlan(fromId, toId, withoutNumbers);
    if (!plan) return null;
    const key = `rec${withoutNumbers ? ".numbers" : ""}:${fromId}:${toId}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%rec.width", key);
    // Interned BEFORE the body builds: a recursive nested-width field
    // (self-referential shapes) resolves to this helper itself.
    this.widthHelpers.set(key, name);
    const fromT: IrType = { kind: "record", shapeId: fromId };
    const toT: IrType = { kind: "record", shapeId: toId };
    const r: IrExpr = { kind: "varRef", localId: "r.0", type: fromT, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "r.0", name: "r", type: fromT }],
      returnType: toT,
      locals: [{ id: "r.0", name: "r", type: fromT, mutable: true }],
      body: [
        {
          kind: "return",
          value: this.inheritRecordLevel({
            kind: "recordLit",
            fields: to.fields.map((f) => {
              const lift = plan.get(f.name)!;
              if ("absentDyn" in lift) {
                // The unset 'unknown' field: the dyn undefined — exactly
                // the absent-property read's answer.
                return { name: f.name, value: dynUndefinedExpr(loc) };
              }
              if ("absentJs" in lift) {
                // The unset page-value field: the page's undefined.
                return { name: f.name, value: { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc } };
              }
              if ("absentNumber" in lift) return { name: f.name, value: { kind: "libCall", fn: "num.undefined", args: [], type: F64, loc } };
              if ("absent" in lift) {
                if (f.type.kind !== "union") throw new InternalCompilerError("lowerer bug: absent lift against a non-union field");
                // The unset optional field: build the undefined arm.
                return {
                  name: f.name,
                  value: {
                    kind: "unionWrap",
                    unionId: f.type.unionId,
                    tag: lift.utag,
                    value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc },
                    type: f.type,
                    loc,
                  } satisfies IrExpr,
                };
              }
              const get: IrExpr = { kind: "recordGet", obj: r, shapeId: fromId, field: f.name, type: lift.src, loc };
              return { name: f.name, value: this.applyWidthLift(lift.lift, get, f.type, loc) };
            }),
            type: toT,
            loc,
          }, r, loc),
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** Interned `%arr.width.<n>(a)` — the per-element copy loop over
   * widthLiftPlan's element lift: out = []; n = a.length; for (...)
   * out.push(lift(a[i])); return out. Record elements reshape
   * (recordWidthHelper), union elements wrap or re-tag (`number[]` into
   * `(number | undefined)[]`), nested arrays recurse. Null when the
   * element pair isn't width-liftable. */
  /** Interned `%tup.arr.<n>(t)` — rebuilds a TUPLE as an ARRAY: positions
   * read in order, each lifted into the element type under widthLiftPlan.
   * Null unless the source shape really is a tuple whose every position
   * lifts (records with named fields never relate to arrays). */
  /** Interned `%idx.rec(r)`: a STRING-KEYED record (`Object.fromEntries(POST_STAGES.map(...))`) asserted to a CLOSED
   * record of named fields (`as Record<PostStage, boolean>`): each declared field reads its key (a missing key traps, as
   * recordKeyGet does for declared-only reads) and lifts into the field's type. Null unless the source is a pure index
   * record and the target a closed, non-tuple shape whose every field the index value lifts into. */
  indexRecordClosedHelper(fromId: string, toId: string, loc: SrcLoc): string | null {
    const from = this.shapes.get(fromId), to = this.shapes.get(toId);
    if (!from || !to || !from.indexValue || from.fields.length > 0 || from.tuple || to.indexValue || to.tuple || to.fields.length === 0) return null;
    const indexValue = from.indexValue;
    const lifts: WidthLift[] = [];
    for (const f of to.fields) {
      const lift = this.widthLiftPlan(indexValue, f.type);
      if (!lift) return null;
      lifts.push(lift);
    }
    const key = `idxrec:${fromId}:${toId}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%idx.rec", key);
    this.widthHelpers.set(key, name);
    const fromT: IrType = { kind: "record", shapeId: fromId }, toT: IrType = { kind: "record", shapeId: toId };
    const r: IrExpr = { kind: "varRef", localId: "r.0", type: fromT, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "r.0", name: "r", type: fromT }],
      returnType: toT,
      locals: [{ id: "r.0", name: "r", type: fromT, mutable: true }],
      body: [{
        kind: "return", loc,
        value: {
          kind: "recordLit", type: toT, loc,
          fields: to.fields.map((f, i) => ({
            name: f.name,
            value: this.applyWidthLift(lifts[i]!, { kind: "recordKeyGet", obj: r, shapeId: fromId, key: { kind: "strLit", value: f.name, type: STRING, loc }, overflowOnly: true, type: indexValue, loc }, f.type, loc),
          })),
        },
      }],
      loc,
    });
    return name;
  }

  /** Interned `%arr.tup.<n>(a)`: an ARRAY rebuilt as a TUPLE (widthCoerce's array-asserted-to-tuple rule): positions
   * 0..n-1 read and lifted into their slots, a RangeError when the array is shorter. Null unless the target shape is a
   * tuple whose every slot the element lifts into. */
  arrayTupleWidthHelper(fromT: IrType & { kind: "array" }, toId: string, loc: SrcLoc): string | null {
    const to = this.shapes.get(toId);
    if (!to || !to.tuple || to.fields.length === 0) return null;
    const fields = [...to.fields].sort((a, b) => Number(a.name) - Number(b.name));
    if (fields.some((f, i) => f.name !== String(i))) return null;
    const lifts: WidthLift[] = [];
    for (const f of fields) {
      const lift = this.widthLiftPlan(fromT.elem, f.type);
      if (!lift) return null;
      lifts.push(lift);
    }
    const key = `arrtup:${typeKey(fromT)}:${toId}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%arr.tup", key);
    this.widthHelpers.set(key, name);
    const toT: IrType = { kind: "record", shapeId: toId };
    const a: IrExpr = { kind: "varRef", localId: "a.0", type: fromT, loc };
    const length: IrExpr = { kind: "arrIntrinsic", method: "length", receiver: a, args: [], type: F64, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "a.0", name: "a", type: fromT }],
      returnType: toT,
      locals: [{ id: "a.0", name: "a", type: fromT, mutable: true }],
      body: [
        {
          kind: "if",
          cond: { kind: "bin", op: "<", left: length, right: { kind: "numLit", value: fields.length, type: F64, loc }, type: BOOL, loc },
          then: [{ kind: "exprStmt", expr: nodeThrowExpr(2, "", `An array shorter than ${fields.length} elements cannot be read as a ${fields.length}-element tuple`, VOID, loc), loc }],
          else_: null,
          loc,
        },
        {
          kind: "return",
          value: {
            kind: "recordLit",
            fields: fields.map((f, i) => ({
              name: f.name,
              value: this.applyWidthLift(lifts[i]!, { kind: "arrayGet", arr: a, index: { kind: "numLit", value: i, type: F64, loc }, type: fromT.elem, loc }, f.type, loc),
            })),
            type: toT,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  tupleArrayWidthHelper(fromId: string, toT: IrType & { kind: "array" }, loc: SrcLoc): string | null {
    const from = this.shapes.get(fromId);
    if (!from || !from.tuple) return null;
    const fields = [...from.fields].sort((a, b) => Number(a.name) - Number(b.name));
    const lifts: WidthLift[] = [];
    for (const f of fields) {
      const lift = this.widthLiftPlan(f.type, toT.elem);
      if (!lift) return null;
      lifts.push(lift);
    }
    const key = `tuparr:${fromId}:${typeKey(toT.elem)}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%tup.arr", key);
    this.widthHelpers.set(key, name);
    const fromT: IrType = { kind: "record", shapeId: fromId };
    const t: IrExpr = { kind: "varRef", localId: "t.0", type: fromT, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "t.0", name: "t", type: fromT }],
      returnType: toT,
      locals: [{ id: "t.0", name: "t", type: fromT, mutable: true }],
      body: [
        {
          kind: "return",
          value: {
            kind: "arrayLit",
            elems: fields.map((f, i) =>
              this.applyWidthLift(
                lifts[i]!,
                { kind: "recordGet", obj: t, shapeId: fromId, field: f.name, type: f.type, loc },
                toT.elem,
                loc,
              ),
            ),
            type: toT,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** Interned `%arr.empty.<n>(a)` — the EMPTY-array lift's build side: a
   * unit-only-element array reshapes into any data-element array by
   * answering a FRESH empty array, after a runtime non-empty trap (a
   * genuinely inhabited `(null | undefined)[]` cannot reshape — the
   * catchable-TypeError stance every checked extraction takes). */
  emptyArrayLiftHelper(fromT: IrType & { kind: "array" }, toT: IrType & { kind: "array" }, loc: SrcLoc): string {
    const key = `emptyarr:${typeKey(fromT.elem)}:${typeKey(toT.elem)}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%arr.empty", key);
    this.widthHelpers.set(key, name);
    const a: IrExpr = { kind: "varRef", localId: "a.0", type: fromT, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "a.0", name: "a", type: fromT }],
      returnType: toT,
      locals: [{ id: "a.0", name: "a", type: fromT, mutable: true }],
      body: [
        {
          kind: "if",
          cond: {
            kind: "bin",
            op: "!==",
            left: { kind: "arrIntrinsic", method: "length", receiver: a, args: [], type: F64, loc },
            right: { kind: "numLit", value: 0, type: F64, loc },
            type: BOOL,
            loc,
          },
          then: [
            {
              kind: "throw",
              value: {
                kind: "libCall",
                fn: "error.new",
                args: [{ kind: "strLit", value: `expected ${this.fmt(toT)} (a non-empty ${this.fmt(fromT)} has no elements the target can hold)`, type: STRING, loc }],
                type: { kind: "object", className: "%TypeError" },
                loc,
              },
              loc,
            },
          ],
          else_: [],
          loc,
        },
        { kind: "return", value: { kind: "arrayLit", elems: [], type: toT, loc }, loc },
      ],
      loc,
    });
    return name;
  }

  /** experimentalTsUntyped: a `T[]` given where a `(T | null)[]` is expected is the same list, so what the other side
   * writes into it arrives (`lines.fill(result)`). A class instance, a record and null are all one pointer. */
  private sameList(value: IrExpr, dst: IrType & { kind: "array" }): IrExpr | null {
    return value.type.kind === "array" && this.isSameList(value.type, dst) ? { kind: "upcast", value, type: dst, loc: value.loc } : null;
  }
  isSameList(src: IrType & { kind: "array" }, dst: IrType & { kind: "array" }): boolean {
    if (!tsUntyped() || dst.elem.kind !== "union") return false;
    const { elem } = src, rest = (this.unions.get(dst.elem.unionId)?.arms ?? []).filter((arm) => !isUnitType(arm));
    return rest.length === 1 && typeEquals(rest[0]!, elem) && (elem.kind === "record" || elem.kind === "object" && this.classes.get(elem.className)?.def.runtime !== true && this.classes.has(elem.className));
  }

  arrayWidthHelper(fromT: IrType & { kind: "array" }, toT: IrType & { kind: "array" }, loc: SrcLoc,): string | null {
    const fromElem = fromT.elem;
    const toElem = toT.elem;
    const elemLift = this.widthLiftPlan(fromElem, toElem);
    if (!elemLift || elemLift.how === "copy") return null;
    const key = `arr:${typeKey(fromElem)}:${typeKey(toElem)}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%arr.width", key);
    this.widthHelpers.set(key, name);
    const arrT: IrType = { kind: "array", elem: fromElem };
    const outT: IrType = { kind: "array", elem: toElem };

    const f64: IrType = { kind: "f64" };
    this.liftedFns.push({
      name,
      params: [{ localId: "a.0", name: "a", type: arrT }],
      returnType: outT,
      locals: [
        { id: "a.0", name: "a", type: arrT, mutable: true },
        { id: "out.0", name: "out", type: outT, mutable: false },
        { id: "n.0", name: "n", type: f64, mutable: false },
        { id: "i.0", name: "i", type: f64, mutable: true },
      ],
      body: [
        { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
        {
          kind: "varDecl",
          localId: "n.0",
          init: { kind: "arrIntrinsic", method: "length", receiver: varRef("a.0", arrT, loc), args: [], type: f64, loc },
          loc,
        },
        {
          kind: "for",
          init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
          cond: { kind: "bin", op: "<", left: varRef("i.0", f64, loc), right: varRef("n.0", f64, loc), type: BOOL, loc },
          update: {
            kind: "assign",
            localId: "i.0",
            value: { kind: "bin", op: "+", left: varRef("i.0", f64, loc), right: numLit(1, loc), type: f64, loc },
            loc,
          },
          body: [
            {
              kind: "exprStmt",
              expr: {
                kind: "arrIntrinsic",
                method: "push",
                receiver: varRef("out.0", outT, loc),
                args: [
                  this.applyWidthLift(
                    elemLift,
                    { kind: "arrayGet", arr: varRef("a.0", arrT, loc), index: varRef("i.0", f64, loc), type: fromElem, loc },
                    toElem,
                    loc,
                  ),
                ],
                type: f64,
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
    });
    return name;
  }

  /** The planning half of objRecordWidthHelper — how a CLASS INSTANCE
   * projects into a record shape (tsc's structural view of classes makes
   * `new Point(0,0)` flow into `{x: number; y: number}` slots). Every
   * target field must be a plain instance FIELD on the class (inherited
   * included) whose type lifts, or a missing optional-flavored field
   * completing to its undefined arm — but never a field the class
   * satisfies through a METHOD or accessor (bound method references have
   * no lowering; the plan declines instead of projecting a lie). Builtin
   * runtime layouts (the Error/EventEmitter/stream chains) decline: their
   * fields aren't plain emitted storage. */
  objToRecordPlan(className: string, toId: string): Map<string, { src: IrType; lift: WidthLift } | { absent: true; utag: number }> | null {
    const info = this.classes.get(className);
    const to = this.shapes.get(toId);
    if (!info || !to || to.indexValue || to.tuple) return null;
    // Reserved slots (%call hybrids, %get:/%set: accessor closures) are
    // not projectable storage.
    if (to.fields.some((f) => f.name.startsWith("%"))) return null;
    for (let c: ClassInfo | null = info; c; c = c.base) {
      if (c.builtinError || c.builtinEmitter || c.builtinStream !== undefined || c.def.runtime) return null;
    }
    const key = `obj:${className}:${toId}`;
    if (this.widthPlanning.has(key)) return new Map();
    this.widthPlanning.add(key);
    try {
      const plan = new Map<string, { src: IrType; lift: WidthLift } | { absent: true; utag: number }>();
      for (const tf of to.fields) {
        // A method/accessor satisfying the checker has no projectable
        // value — decline the whole plan, field or not.
        if (
          findMethodOn(this, info, tf.name) ||
          findMethodOn(this, info, `get:${tf.name}`) ||
          findGenericMethodOn(this, info, tf.name)
        ) {
          return null;
        }
        const ft = info.fields.get(tf.name);
        if (ft === undefined) {
          if (tf.type.kind !== "union") return null;
          const def = this.unions.get(tf.type.unionId);
          const utag = def ? def.arms.findIndex((a) => a.kind === "undefinedT") : -1;
          if (utag < 0) return null;
          plan.set(tf.name, { absent: true, utag });
          continue;
        }
        const lift = this.widthLiftPlan(ft, tf.type);
        if (!lift) return null;
        plan.set(tf.name, { src: ft, lift });
      }
      return plan;
    } finally {
      this.widthPlanning.delete(key);
    }
  }

  /** Interned `%obj.width.<n>(o)` — builds a record from a class
   * instance's fields under objToRecordPlan: the width-copy stance
   * (divergence 305 — a fresh record, mutations don't alias, extra class
   * members drop). */
  objRecordWidthHelper(className: string, toId: string, loc: SrcLoc): string | null {
    const to = this.shapes.get(toId);
    if (!to) return null;
    const plan = this.objToRecordPlan(className, toId);
    if (!plan) return null;
    const key = `obj:${className}:${toId}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%obj.width", key);
    this.widthHelpers.set(key, name);
    const fromT: IrType = { kind: "object", className };
    const toT: IrType = { kind: "record", shapeId: toId };
    const o: IrExpr = { kind: "varRef", localId: "o.0", type: fromT, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "o.0", name: "o", type: fromT }],
      returnType: toT,
      locals: [{ id: "o.0", name: "o", type: fromT, mutable: true }],
      body: [
        {
          kind: "return",
          value: {
            kind: "recordLit",
            fields: to.fields.map((f) => {
              const lift = plan.get(f.name)!;
              if ("absent" in lift) {
                if (f.type.kind !== "union") throw new InternalCompilerError("lowerer bug: absent lift against a non-union field");
                return {
                  name: f.name,
                  value: {
                    kind: "unionWrap",
                    unionId: f.type.unionId,
                    tag: lift.utag,
                    value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc },
                    type: f.type,
                    loc,
                  } satisfies IrExpr,
                };
              }
              const get: IrExpr = { kind: "fieldGet", obj: o, className, field: f.name, type: lift.src, loc };
              return { name: f.name, value: this.applyWidthLift(lift.lift, get, f.type, loc) };
            }),
            type: toT,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** The planning half of recordClassWidthHelper — how a RECORD enters a
   * class-instance slot. Construction IS the projection, so the class
   * must be a pure parameter-property data class: its own trivial
   * constructor (every parameter a parameter property, empty body), no
   * other fields, no methods/accessors anywhere in the chain (a
   * fabricated instance must carry no behavior the record lacks), no
   * decoration, no base beyond a generic FAMILY ancestor (fieldless and
   * methodless by construction). Each constructor parameter takes the
   * same-named source field under widthLiftPlan, or — omittable params —
   * the absent undefined arm. One entry per constructor parameter, in
   * parameter order. */
  recordToClassPlan(fromId: string, className: string): ({ field: string; src: IrType; lift: WidthLift } | { absent: true })[] | null {
    const from = this.shapes.get(fromId);
    const info = this.classes.get(className);
    if (!from || !info || from.indexValue || from.tuple) return null;
    if (from.fields.some((f) => f.name.startsWith("%"))) return null;
    if (!info.decl || info.def.abstract || info.def.runtime || info.generic) return null;
    if (info.builtinError || info.builtinEmitter || info.builtinStream !== undefined) return null;
    if (info.classDecorators) return null;
    if (info.base && !(info.base.generic && !info.base.base)) return null;
    for (let c: ClassInfo | null = info; c; c = c.base) {
      // experimentalTsUntyped: a plain object has the methods of Object.prototype, so a class whose only method is
      // toString takes one.
      const own = [...c.methods.keys()].filter((name) => !(tsUntyped() && /^(toString|toLocaleString|valueOf)$/.test(name)));
      if (
        own.length > 0 ||
        (c.genericMethods?.size ?? 0) > 0 ||
        (c.symbolFields?.size ?? 0) > 0 ||
        c.throwingSetters.length > 0 ||
        (c.def.abstractMethods?.length ?? 0) > 0
      ) {
        return null;
      }
    }
    if (!info.ctor || info.ctor.body === undefined || info.ctor.body.statements.length > 0) return null;
    const props = info.paramProps ?? [];
    if (props.length !== info.ctorParams.length) return null;
    // Every layout field must come from a parameter property (no declared
    // fields with initializers the projection would silently prefer).
    if (info.def.fields.length !== props.length) return null;
    const key = `cls:${fromId}:${className}`;
    if (this.widthPlanning.has(key)) return [];
    this.widthPlanning.add(key);
    try {
      const plan: ({ field: string; src: IrType; lift: WidthLift } | { absent: true })[] = [];
      for (let i = 0; i < props.length; i++) {
        const shape = info.ctorParams[i];
        if (!shape || (shape.mode !== "required" && shape.mode !== "omittable")) return null;
        const name = props[i]!.name;
        const ff = from.fields.find((f) => f.name === name);
        if (!ff) {
          if (shape.mode !== "omittable" || shape.type.kind !== "union") return null;
          const def = this.unions.get(shape.type.unionId);
          if (!def || !def.arms.some((a) => a.kind === "undefinedT")) return null;
          plan.push({ absent: true });
          continue;
        }
        const lift = this.widthLiftPlan(ff.type, shape.type);
        if (!lift) return null;
        plan.push({ field: name, src: ff.type, lift });
      }
      return plan;
    } finally {
      this.widthPlanning.delete(key);
    }
  }

  /** Interned `%cls.width.<n>(r)` — `new C(r.p1, ..., r.pn)` under
   * recordToClassPlan: the record's fields become the trivial
   * constructor's arguments (divergence 305's copy stance — a fresh
   * instance, mutations don't alias, and `instanceof C` answers true
   * where Node's plain object answers false). */
  recordClassWidthHelper(fromId: string, className: string, loc: SrcLoc): string | null {
    const info = this.classes.get(className);
    if (!info) return null;
    const plan = this.recordToClassPlan(fromId, className);
    if (!plan) return null;
    const key = `cls:${fromId}:${className}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%cls.width", key);
    this.widthHelpers.set(key, name);
    this.noteEdge(`%${className}.constructor`);
    const fromT: IrType = { kind: "record", shapeId: fromId };
    const toT: IrType = { kind: "object", className };
    const r: IrExpr = { kind: "varRef", localId: "r.0", type: fromT, loc };
    const args = plan.map((entry, i): IrExpr => {
      const shape = info.ctorParams[i]!;
      if ("absent" in entry) {
        const u = this.wrappedUndefined(shape.type, loc);
        if (!u) throw new InternalCompilerError("lowerer bug: planned absent ctor arg has no undefined arm");
        return u;
      }
      const get: IrExpr = { kind: "recordGet", obj: r, shapeId: fromId, field: entry.field, type: entry.src, loc };
      return this.applyWidthLift(entry.lift, get, shape.type, loc);
    });
    this.liftedFns.push({
      name,
      params: [{ localId: "r.0", name: "r", type: fromT }],
      returnType: toT,
      locals: [{ id: "r.0", name: "r", type: fromT, mutable: true }],
      body: [
        { kind: "return", value: this.coerceToExpected(constructedValue(this, info, { kind: "new", className, args, type: toT, loc }), toT), loc },
      ],
      loc,
    });
    return name;
  }

  /** A CLASS VALUE's statics projected into a record shape (`var f:
   * ShapeFactory = Shape`): the record literal capturing static FIELDS as
   * copies of their globals and static METHODS as the zero-capture
   * closures `const f = C.m` builds (params all required — value-form
   * completion rules stay out of coercions). Inherited statics resolve
   * like JS's class-object prototype walk. Divergence 305's copy stance:
   * later writes to a writable static field don't flow into the record
   * (Node aliases the one class object). Null when any target field has
   * no projectable static. */
  classStaticsProjection(className: string, toId: string, loc: SrcLoc): IrExpr | null {
    const info = this.classes.get(className);
    const to = this.shapes.get(toId);
    if (!info || !to || to.indexValue || to.tuple) return null;
    if (to.fields.some((f) => f.name.startsWith("%"))) return null;
    if (info.generic || !info.decl) return null;
    const fields: { name: string; value: IrExpr }[] = [];
    for (const tf of to.fields) {
      if (findGenericStaticOn(this, info, tf.name)) return null;
      const found = findStaticOn(this, info, tf.name);
      if (!found) {
        if (tf.type.kind !== "union") return null;
        const u = this.wrappedUndefined(tf.type, loc);
        if (!u) return null;
        fields.push({ name: tf.name, value: u });
        continue;
      }
      if (found.field !== undefined) {
        const read: IrExpr = { kind: "varRef", localId: found.field.globalId, type: found.field.type, loc };
        const lift = this.widthLiftPlan(found.field.type, tf.type);
        if (!lift) return null;
        fields.push({ name: tf.name, value: this.applyWidthLift(lift, read, tf.type, loc) });
        continue;
      }
      if (found.method.params.some((p) => p.mode !== "required")) return null;
      const funcType: IrType = {
        kind: "func",
        params: found.method.params.map((p) => p.type),
        ret: found.method.ret,
      };
      const lift = this.widthLiftPlan(funcType, tf.type);
      if (!lift) return null;
      const fnName = `%${found.declarer.def.name}.static:${tf.name}`;
      this.noteEdge(fnName);
      const closure: IrExpr = { kind: "closure", fnName, captures: [], type: funcType, loc };
      fields.push({ name: tf.name, value: this.applyWidthLift(lift, closure, tf.type, loc) });
    }
    return { kind: "recordLit", fields, type: { kind: "record", shapeId: toId }, loc };
  }

  /** Interned `%fn.width.<n>(f)` — the function-RETURN width adapter: a
   * zero-param `() => Wide[]` value flowing into a `() => Narrow[]` slot
   * (the createProxyServer getRoutes shape) wraps in a fresh closure that
   * calls the original and maps the result through the per-element record
   * width copy (%arr.width). The adapter is a factory lifted function
   * whose param the returned closure captures; each invocation of the
   * adapted value builds a FRESH array of narrowed records (the width
   * machinery's copy stance — callers see the values, not the identity).
   * Null when the return shapes aren't width-coercible; bounded to
   * zero-param signatures (the one observed site — widening needs a
   * param-forwarding story nothing drives yet). */
  funcReturnWidthAdapter(fromT: IrType & { kind: "func" }, toT: IrType & { kind: "func" }, loc: SrcLoc,): string | null {
    if (fromT.params.length !== 0 || toT.params.length !== 0) return null;
    if (fromT.ret.kind !== "array" || toT.ret.kind !== "array") return null;
    const mapper = this.arrayWidthHelper(fromT.ret, toT.ret, loc);
    if (!mapper) return null;
    const key = `fn:${typeKey(fromT.ret.elem)}:${typeKey(toT.ret.elem)}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%fn.width", key);
    this.widthHelpers.set(key, name);
    this.freshClosureAdapters.add(name); // wraps `f` in a new closure per call

    const impl = `${name}.impl`;
    // The returned closure's body: call the captured original, width-map.
    this.liftedFns.push({
      name: impl,
      params: [],
      returnType: toT.ret,
      captures: [{ localId: "f.0", name: "f", type: fromT }],
      locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
      body: [
        {
          kind: "return",
          value: {
            kind: "call",
            callee: mapper,
            args: [
              {
                kind: "callValue",
                callee: { kind: "varRef", localId: "f.0", type: fromT, loc },
                receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc },
                args: [],
                type: fromT.ret,
                loc,
              },
            ],
            type: toT.ret,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
    // The factory: box the incoming function value, mint the closure.
    this.liftedFns.push({
      name,
      params: [{ localId: "f.0", name: "f", type: fromT }],
      returnType: toT,
      locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
      body: [
        {
          kind: "return",
          value: { kind: "closure", fnName: impl, captures: ["f.0"], type: toT, loc },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** Whether a `src`-typed VALUE converts into a `dst` slot through the
   * coercions coerceToExpected applies mechanically — the PURE probe
   * behind funcCoerceAdapter (nothing interns): exact types, arm wraps
   * into unions, whole-union re-tags (unionRetagMappable), checked
   * single-arm narrows, void into an undefined-armed union, and the dyn
   * boundary in both directions (dynFrom / dynCheck's JSON-safe domain).
   * Deliberately EXCLUDES the trap-only stranded conversions — an adapter
   * that could only ever throw is a fence, not a bridge. */
  /** A dyn value converts into `expected` by dynCheck (coerceToExpected's dyn-out rule; function adapters probe it). */
  dynCheckable(expected: IrType): boolean {
    const undefArmedOk =
      expected.kind === "union" &&
      (this.unions
        .get(expected.unionId)
        ?.arms.every(
          (a) =>
            a.kind === "undefinedT" ||
            this.jsonSafe(a) ||
            isDynTypedRefType(a) ||
            DYN_HANDLE_KINDS.has(a.kind),
        ) ??
        false);
    const bytesOk = expected.kind === "bytes" && expected.elem === "u8";
    const errorOk = expected.kind === "object" && expected.className === "%Error";
    // Program and runtime class instances can return only from a
    // compiler-owned typed-reference capsule. A parsed/plain dyn object
    // fails the runtime check; an exact capsule unwraps the original
    // instance and preserves identity.
    const classOk = isDynTypedRefType(expected);
    // ADAPTABLE function targets (the checked-dynamic function
    // boundary's OUT direction — `const wrapped: F = mustCall(fn)`):
    // check callable-kind, then unwrap an identical boxed signature
    // directly or adapt through a per-target shim that dynChecks
    // arguments/results per F.
    const funcOk =
      expected.kind === "func" &&
      canAdaptDynFuncTo(expected, (id) => this.shapes.get(id), (id) => this.unions.get(id));
    const handleOk = DYN_HANDLE_KINDS.has(expected.kind);
    return canDynCheckTo(expected, (id) => this.shapes.get(id), (id) => this.unions.get(id)) || undefArmedOk || bytesOk || errorOk || classOk || funcOk || handleOk || browserTarget() && expected.kind !== "void";
  }

  coercibleValue(src: IrType, dst: IrType): boolean {
    if (typeEquals(src, dst)) return true;
    // A program module namespace into the record its exports fill, alone or
    // as a promise payload (coerceToExpected's moduleNamespaceRecord rule).
    if (src.kind === "moduleNs" && dst.kind === "record") {
      return this.moduleNamespaceRecord({ kind: "moduleNsRef", moduleId: src.moduleId, type: src, loc: { file: this.entry.fileName, start: 0, end: 0 } as SrcLoc }, dst) !== null;
    }
    if (src.kind === "promise" && dst.kind === "promise" && src.inner.kind === "moduleNs" && dst.inner.kind === "record") {
      return this.coercibleValue(src.inner, dst.inner);
    }
    // The island boundary joins the mechanical set: values that MARSHAL
    // in (units, the checked-dynamic deep copy, JSON-safe data, liftable
    // composites, marshalable closures — coerceToExpected's jsval-IN
    // block) and island handles whose exits VALIDATE (boundaryExitSafe) —
    // the `defaultFallback(cfg) { return { login, id, scopes } }` shape,
    // whose slot returns a package ('any') type.
    if (dst.kind === "jsval") {
      return (
        src.kind !== "jsval" &&
        (isUnitType(src) ||
          src.kind === "dyn" ||
          this.boundarySafe(src) ||
          this.jsvalLiftable(src) ||
          (src.kind === "func" &&
            canMarshalTypedFuncIntoIsland(src, (id) => this.shapes.get(id), (id) => this.unions.get(id))))
      );
    }
    // An island value into a dyn slot wraps by reference (coerceToExpected's
    // jsval->dyn edge, dynFromJsval): a `() => any` arrow meeting a
    // `() => unknown` slot adapts, it is not a stranded fence.
    if (src.kind === "jsval") return dst.kind === "dyn" || this.boundaryExitSafe(dst);
    if (dst.kind === "dyn") return src.kind !== "dyn" && this.dynConvertible(src);
    if (src.kind === "dyn") {
      // The checked-dynamic OUT direction: whatever coerceToExpected
      // converts by dynCheck (an adaptable func slot takes its per-target
      // shim — the production/development function-choice ternary shape; a
      // record result on the browser target its checked layout — a
      // resolver typed by a branded interface returning `{ _state: s }`
      // through a `(...) => Resolved` slot).
      return this.dynCheckable(dst);
    }
    // A promise into a promise of another payload (`() => Promise<string>` in a `() => Promise<unknown>` slot):
    // coerceToExpected drops the payload for `void`, and converts it on settlement otherwise.
    if (src.kind === "promise" && dst.kind === "promise" && !typeEquals(src, dst)) {
      return dst.inner.kind === "void" ? src.inner.kind !== "void"
        : this.dynConvertible(src) && canDynCheckTo(dst, (id) => this.shapes.get(id), (id) => this.unions.get(id));
    }
    // A class instance into a slot of one of its base classes is an upcast (coerceToExpected's upcast lift): a
    // `(...) => Derived` function invoked through a `(...) => Base` slot hands over its result unchanged.
    if (src.kind === "object" && dst.kind === "object" && src.className !== dst.className && this.isSubclassOf(src.className, dst.className)) return true;
    // A composite into a composite through the width family (a record into a narrower record with its function fields
    // adapted, a class instance into a record, a record into the one union arm it lifts into): coerceToExpected applies
    // the same plan, and none of these can only throw. A library's uniform target reaching a page facade's
    // `(target: InstanceUniformTarget) => void` was a stranded adapter for want of this (every caller failed).
    const composite = (t: IrType) => t.kind === "record" || t.kind === "object" || t.kind === "array";
    if (composite(src) && (composite(dst) || dst.kind === "union") && this.widthLiftPlan(src, dst) !== null) return true;
    // A function into a function slot whose pieces differ only by clean conversions (a value-returning arrow where the
    // slot's result is `() => void`): coerceToExpected adapts it through funcCoerceAdapter, so a function RESULT of
    // such a type converts too (11-01: `on: (h) => () => seen.push(x)` against `on(h): () => void` stranded the call).
    if (src.kind === "func" && dst.kind === "func" && this.cleanFuncAdaptable(src, dst)) return true;
    if (dst.kind === "union") {
      if (src.kind === "union") return this.unionRetagMappable(src.unionId, dst.unionId);
      if (src.kind === "void") return this.armTag(dst.unionId, UNDEFINED_T) >= 0;
      return !isUnitType(src) && this.armTag(dst.unionId, src) >= 0;
    }
    if (src.kind === "union") {
      return !isUnitType(dst) && dst.kind !== "void" && this.armTag(src.unionId, dst) >= 0;
    }
    return false;
  }

  /** True when a `src` function value enters a `dst` slot through
   * funcCoerceAdapter with NO stranded (trap-only) piece: no rest packs,
   * no surplus source params, every slot parameter converts into the
   * wrapped function's own type, and the result converts back (a void
   * slot drops it; a void result answers the exact JS undefined for
   * dyn/jsval slots). The width family's func gate — widthLiftPlan
   * bridges only signatures whose every call succeeds by construction. */
  cleanFuncAdaptable(src: IrType & { kind: "func" }, dst: IrType & { kind: "func" }): boolean {
    if (src.rest === true || dst.rest === true) return false;
    if (!this.surplusParamsOmittable(src, dst)) return false;
    for (let i = 0; i < Math.min(src.params.length, dst.params.length); i++) {
      if (!this.coercibleValue(dst.params[i]!, src.params[i]!)) return false;
    }
    // A void slot drops the result. The native island holds a page result
    // as a handle the drop would strand; under the browser target it is a
    // GC reference and dropping it is exact.
    if (dst.ret.kind === "void") return src.ret.kind !== "jsval" || browserTarget();
    if (this.coercibleValue(src.ret, dst.ret)) return true;
    return src.ret.kind === "void" && (dst.ret.kind === "dyn" || dst.ret.kind === "jsval");
  }

  /** Interned `%fn.adapt.<n>(f)` — the GENERAL function-value adapter: a
   * `fromT` function value flowing into a `toT` slot whose pieces differ
   * only by coercibleValue conversions. The slot's callers pass toT's
   * parameters: the wrapper takes them, converts the first
   * fromT.params.length into the wrapped function's own types (surplus
   * slot parameters are DROPPED — JS's extra-argument rule), calls it,
   * and converts the result back (a void slot drops the result; a void
   * result wraps as the slot union's undefined arm). Rest signatures on
   * either side decline (the pack shapes don't line up mechanically).
   * Null when any piece is outside coercibleValue — the exactness fences
   * stay. */
  /** The wrapped function's parameters past the slot's are optional
   * (each admits undefined, a page-value slot the page's own): the adapter
   * passes undefined for them, as a
   * JS call with fewer arguments does (a defaulted one then takes its
   * default). */
  surplusParamsOmittable(src: IrType & { kind: "func" }, dst: IrType & { kind: "func" }): boolean {
    for (let i = dst.params.length; i < src.params.length; i++) {
      if (this.unassignedSlotInit(src.params[i]!, { file: "", start: 0, end: 0 }) === null) return false;
    }
    return true;
  }

  funcCoerceAdapter(fromT: IrType & { kind: "func" }, toT: IrType & { kind: "func" }, loc: SrcLoc): string | null {
    // A typed-rest function (`(...args: number[]) => number`) into a fixed-arity slot: the slot's
    // trailing parameters pack into the rest array, each converting to its element type.
    const restSlot = fromT.rest === true && fromT.restAbi === "typed" && toT.rest !== true
      ? fromT.params[fromT.params.length - 1] : undefined;
    const packRest = restSlot?.kind === "array" && toT.params.length >= fromT.params.length - 1;
    const restElem = packRest ? restSlot.elem : undefined;
    const fixedCount = fromT.params.length - 1;
    // A fixed-arity function into a typed-rest slot (`(event, path: string) => ...` where `(event: any, ...args: any[])
    // => unknown` is expected): the slot's leading parameters pass as they are, and each further parameter of the
    // function takes the rest array's element at its place, converting to its type. A parameter the call leaves out is
    // undefined, or a TypeError when its type cannot hold undefined.
    const slotRest = fromT.rest !== true && toT.rest === true && toT.restAbi === "typed" ? toT.params[toT.params.length - 1] : undefined;
    const unpackRest = slotRest?.kind === "array";
    const slotFixed = toT.params.length - 1;
    const slotRestElem = unpackRest ? slotRest.elem : undefined;
    // The same into an untyped-rest slot (`...args: any[]` where `any` is the compiled dynamic value): the surplus arrives
    // in the hidden dynamic array, and each further parameter reads its place there (undefined past the end).
    const unpackDyn = fromT.rest !== true && toT.rest === true && toT.restAbi === undefined && toT.argumentsAll !== true;
    if ((fromT.rest === true && !packRest) || (toT.rest === true && !unpackRest && !unpackDyn)) return null;
    if (packRest) {
      for (let i = fixedCount; i < toT.params.length; i++) if (!this.coercibleValue(toT.params[i]!, restElem!)) return null;
    } else if (unpackRest) {
      for (let i = slotFixed; i < fromT.params.length; i++) if (!this.coercibleValue(slotRestElem!, fromT.params[i]!)) return null;
    } else if (unpackDyn) {
      for (let i = toT.params.length; i < fromT.params.length; i++) if (!this.coercibleValue(DYN, fromT.params[i]!)) return null;
    } else if (!this.surplusParamsOmittable(fromT, toT)) return null;
    // Piece dispositions beyond coercibleValue, all CHECKER-APPROVED
    // function compatibilities (bivariant method params under the suite's
    // non-strict settings, `() => never` throwers displayed as void by
    // the type mapping, void functions into unknown/any-returning slots):
    // - strandParams: some parameter cannot convert — the assignment
    //   compiles, INVOKING the slot throws the stranded TypeError (a
    //   never-called mismatched callback is exact; divergence 38's stance
    //   extended to calls).
    // - voidRet "dyn"/"jsval": calling yields JS's undefined — the exact
    //   undefined dyn/engine value after the call's effects.
    // - voidRet "strand": a void result where the slot promises a typed
    //   value — the call runs (a `never` thrower never comes back, so the
    //   trap is unreachable there), then the stranded TypeError.
    let strandParams = false;
    const narrowedParams = new Map<number, ReadonlySet<number>>();
    const partialDynParams = new Map<number, IrType>();
    for (let i = 0; i < (packRest ? fixedCount : unpackRest ? Math.min(fromT.params.length, slotFixed) : Math.min(fromT.params.length, toT.params.length)); i++) {
      const actual = toT.params[i]!;
      const expected = fromT.params[i]!;
      if (this.coercibleValue(actual, expected)) continue;
      if (actual.kind === "union" && expected.kind === "dyn") {
        const arms = this.unions.get(actual.unionId)?.arms.filter((arm) => this.dynConvertible(arm)) ?? [];
        if (arms.length > 0) {
          partialDynParams.set(i, arms.length === 1 ? arms[0]! : { kind: "union", unionId: this.unions.intern(arms) });
          continue;
        }
      }
      // A stored native builtin can have a narrower supported overload
      // than its public declaration. Preserve every supported union arm
      // and reject only an invocation carrying an unsupported arm. This
      // is the union counterpart of the checked single-arm extraction.
      if (actual.kind === "union" && expected.kind === "union") {
        const source = this.unions.get(actual.unionId);
        const target = this.unions.get(expected.unionId);
        if (source && target && target.arms.every((arm) => this.armTag(actual.unionId, arm) >= 0)) {
          narrowedParams.set(i, new Set(source.arms.flatMap((arm, tag) => this.armTag(expected.unionId, arm) < 0 ? [tag] : [])));
          continue;
        }
      }
      strandParams = true;
    }
    let voidRet: "dyn" | "jsval" | "strand" | null = null;
    let strandRet = false;
    if (toT.ret.kind !== "void" && !this.coercibleValue(fromT.ret, toT.ret)) {
      if (fromT.ret.kind !== "void") {
        // A RESULT that cannot convert — the strandParams stance, result
        // side (the production/development function-choice ternary: the
        // untaken arm's result shape never lands in the slot's): the
        // assignment compiles, INVOKING the slot runs the function and
        // throws the stranded TypeError where its result would convert.
        strandRet = true;
      } else {
        voidRet = toT.ret.kind === "dyn" ? "dyn" : toT.ret.kind === "jsval" ? "jsval" : "strand";
      }
    }
    if (toT.ret.kind === "void" && fromT.ret.kind === "jsval" && !browserTarget()) return null;
    const key = `fnadapt:${typeKey(fromT)}:${typeKey(toT)}`;
    const existing = this.retagHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%fn.adapt", key);
    this.retagHelpers.set(key, name);
    this.freshClosureAdapters.add(name); // wraps `f` in a new closure per call

    const impl = `${name}.impl`;
    const paramTypes = unpackDyn ? [...toT.params, DYN] : toT.params;
    const params: IrParam[] = paramTypes.map((t, i) => ({ localId: `a.${i}`, name: `a${i}`, type: t }));
    const strandThrow = (why: string): IrStmt => ({
      kind: "throw",
      value: {
        kind: "libCall",
        fn: "error.new",
        args: [{ kind: "strLit", value: why, type: STRING, loc }],
        type: { kind: "object", className: "%TypeError" },
        loc,
      },
      loc,
    });
    let body: IrStmt[];
    const restGuards: IrStmt[] = [];
    if (strandParams) {
      body = [
        strandThrow(
          `a '${this.fmt(fromT)}' function invoked through a '${this.fmt(toT)}' slot (the parameter types cannot convert — the checker's loose function compatibility admitted the assignment, but the call has no exact lowering)`,
        ),
      ];
    } else {
      const args = fromT.params.map((pt, i) => {
        // The rest array: the slot's trailing parameters, in order.
        if (packRest && i === fixedCount) {
          const elems = toT.params.slice(fixedCount).map((t, k): IrExpr => this.coerceToExpected({ kind: "varRef", localId: `a.${fixedCount + k}`, type: t, loc }, restElem!));
          return { kind: "arrayLit", elems, type: pt, loc } as IrExpr;
        }
        // A parameter the slot passes in its rest array: the element at its place, else undefined (checked above).
        if (unpackRest && i >= slotFixed) {
          const rest: IrExpr = { kind: "varRef", localId: `a.${slotFixed}`, type: slotRest, loc };
          const index: IrExpr = { kind: "numLit", value: i - slotFixed, type: F64, loc };
          const element = this.coerceToExpected({ kind: "arrayGet", arr: rest, index, type: slotRestElem!, loc }, pt);
          const absent = this.unassignedSlotInit(pt, loc);
          if (absent === null) {
            restGuards.push({
              kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "arrayHas", arr: rest, index, type: BOOL, loc }, type: BOOL, loc } as IrExpr,
              then: [strandThrow(`a '${this.fmt(fromT)}' function invoked through a '${this.fmt(toT)}' slot without its parameter ${i + 1}, whose type cannot hold undefined`)],
              else_: null, loc,
            });
            return element;
          }
          return { kind: "ternary", cond: { kind: "arrayHas", arr: rest, index, type: BOOL, loc }, then: element, else_: absent, type: pt, loc } as IrExpr;
        }
        if (unpackDyn && i >= toT.params.length) {
          const rest: IrExpr = { kind: "varRef", localId: `a.${toT.params.length}`, type: DYN, loc };
          const key: IrExpr = { kind: "strLit", value: String(i - toT.params.length), type: STRING, loc };
          return this.coerceToExpected({ kind: "dynKeyGet", value: rest, key, type: DYN, loc }, pt);
        }
        // A parameter the slot does not pass: undefined (surplusParamsOmittable).
        if (i >= toT.params.length) return this.unassignedSlotInit(pt, loc)!;
        const aRef: IrExpr = { kind: "varRef", localId: `a.${i}`, type: toT.params[i]!, loc };
        const partial = partialDynParams.get(i);
        if (partial && aRef.type.kind === "union") {
          const source = this.unions.get(aRef.type.unionId)!;
          const supported = partial.kind === "union" ? this.unions.get(partial.unionId)!.arms : [partial];
          const rejected = new Set(source.arms.flatMap((arm, tag) => supported.some((accepted) => typeEquals(accepted, arm)) ? [] : [tag]));
          const narrow = partial.kind === "union"
            ? this.unionRetagHelper(aRef.type.unionId, partial.unionId, loc, rejected)
            : this.narrowedArmHelper(aRef.type.unionId, partial, loc);
          if (!narrow) throw new InternalCompilerError("lowerer bug: partial callable parameter stopped narrowing");
          return this.coerceToExpected({ kind: "call", callee: narrow, args: [aRef], type: partial, loc }, pt);
        }
        const narrowed = narrowedParams.get(i);
        const helper = narrowed && aRef.type.kind === "union" && pt.kind === "union"
          ? this.unionRetagHelper(aRef.type.unionId, pt.unionId, loc, narrowed)
          : null;
        const converted: IrExpr = helper
          ? { kind: "call", callee: helper, args: [aRef], type: pt, loc }
          : this.coerceToExpected(aRef, pt);
        if (!typeEquals(converted.type, pt)) throw new InternalCompilerError("lowerer bug: probed fn-adapter param stopped coercing");
        return converted;
      });
      const call: IrExpr = {
        kind: "callValue",
        callee: { kind: "varRef", localId: "f.0", type: fromT, loc },
        receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc },
        args,
        type: fromT.ret,
        loc,
      };
      if (toT.ret.kind === "void") {
        body = [
          { kind: "exprStmt", expr: call, loc },
          { kind: "return", value: null, loc },
        ];
      } else if (voidRet === "dyn") {
        body = [
          { kind: "exprStmt", expr: call, loc },
          { kind: "return", value: dynUndefinedExpr(loc), loc },
        ];
      } else if (voidRet === "jsval") {
        body = [
          { kind: "exprStmt", expr: call, loc },
          { kind: "return", value: { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }, loc },
        ];
      } else if (voidRet === "strand") {
        body = [
          { kind: "exprStmt", expr: call, loc },
          strandThrow(
            `a void result where the '${this.fmt(toT)}' slot promises '${this.fmt(toT.ret)}' (a thrower typed 'never' never reaches this; a genuinely void function has no result to hand over)`,
          ),
        ];
      } else if (strandRet) {
        body = [
          { kind: "exprStmt", expr: call, loc },
          strandThrow(
            `a '${this.fmt(fromT)}' function invoked through a '${this.fmt(toT)}' slot (the result cannot convert to '${this.fmt(toT.ret)}' — the checker's loose function compatibility admitted the assignment, but the call has no exact lowering)`,
          ),
        ];
      } else {
        const result = this.coerceToExpected(call, toT.ret);
        if (!typeEquals(result.type, toT.ret)) throw new InternalCompilerError("lowerer bug: probed fn-adapter return stopped coercing");
        body = [{ kind: "return", value: result, loc }];
      }
    }
    if (restGuards.length > 0) body = [...restGuards, ...body];
    this.liftedFns.push({
      name: impl,
      params,
      returnType: toT.ret,
      captures: [{ localId: "f.0", name: "f", type: fromT }],
      locals: [
        { id: "f.0", name: "f", type: fromT, mutable: false, boxed: true },
        ...paramTypes.map((t, i) => ({ id: `a.${i}`, name: `a${i}`, type: t, mutable: false })),
      ],
      body,
      loc,
    });
    this.liftedFns.push({
      name,
      params: [{ localId: "f.0", name: "f", type: fromT }],
      returnType: toT,
      locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
      body: [
        {
          kind: "return",
          value: { kind: "closure", fnName: impl, captures: ["f.0"], adapts: true, type: toT, loc },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** The spawnSync-runner VALUE adapter's plan — a function returning the
   * opaque spawnRes flowing into a slot whose signature returns the
   * STRUCTURAL result record tsc accepted (`defaultRunner` into a
   * `CommandRunner` param: `{ status: number | null; stdout?: string;
   * stderr?: string; error?: Error }`). Parameters must agree pairwise;
   * each target field must be one of the spawnRes reads (status, stdout,
   * stderr, error) at its exact lowered type — string fields optionally
   * undefined-armed. Null when the pair isn't this shape. Pure: callers
   * probe before interning. */
  spawnResFnAdapterPlan(fromT: IrType & { kind: "func" }, toT: IrType & { kind: "func" },): { field: string; build: (r: IrExpr, loc: SrcLoc) => IrExpr }[] | null {
    if (!Array.isArray(fromT.params) || !Array.isArray(toT.params)) return null; // defensive: degenerate func types
    if (fromT.params.length !== toT.params.length) return null;
    if (!fromT.params.every((p, i) => typeEquals(p, toT.params[i]!))) return null;
    if (fromT.ret.kind !== "spawnRes" || toT.ret.kind !== "record") return null;
    const shape = this.shapes.get(toT.ret.shapeId);
    if (!shape || shape.tuple || shape.indexValue) return null;
    const statusT: IrType = { kind: "union", unionId: this.unions.intern([F64, { kind: "nullT" }]) };
    const errorT: IrType = { kind: "union", unionId: this.unions.intern([{ kind: "object", className: "%Error" }, UNDEFINED_T]) };
    const strOptT: IrType = { kind: "union", unionId: this.unions.intern([STRING, UNDEFINED_T]) };
    const plan: { field: string; build: (r: IrExpr, loc: SrcLoc) => IrExpr }[] = [];
    for (const f of shape.fields) {
      if (f.name === "status" && typeEquals(f.type, statusT)) {
        plan.push({ field: f.name, build: (r, loc) => ({ kind: "libCall", fn: "spawnRes.status", args: [r], type: statusT, loc }) });
        continue;
      }
      if ((f.name === "stdout" || f.name === "stderr") && (typeEquals(f.type, strOptT) || f.type.kind === "string")) {
        const fn = f.name === "stdout" ? ("spawnRes.stdout" as const) : ("spawnRes.stderr" as const);
        const strTag = this.armTag(strOptT.kind === "union" ? strOptT.unionId : "", STRING);
        plan.push({
          field: f.name,
          build: (r, loc) => {
            const read: IrExpr = { kind: "libCall", fn, args: [r], type: STRING, loc };
            return f.type.kind === "string"
              ? read
              : { kind: "unionWrap", unionId: (f.type as IrType & { kind: "union" }).unionId, tag: strTag, value: read, type: f.type, loc };
          },
        });
        continue;
      }
      if (f.name === "error" && typeEquals(f.type, errorT)) {
        plan.push({ field: f.name, build: (r, loc) => ({ kind: "libCall", fn: "spawnRes.error", args: [r], type: errorT, loc }) });
        continue;
      }
      return null;
    }
    return plan;
  }

  /** Interned `%fnval.spawnres.<n>(f)` — the runner-value adapter: a
   * fresh closure of the TARGET signature forwarding its arguments to the
   * captured function and converting the opaque spawnRes result into the
   * target's structural record (one eager read per declared field —
   * spawnResFnAdapterPlan's set). Divergence caveat: stdout/stderr read
   * as the captured text ("" when nothing was captured, e.g. stdio
   * "inherit") where Node stores null. */
  spawnResFnAdapter(fromT: IrType & { kind: "func" }, toT: IrType & { kind: "func" }, loc: SrcLoc,): string | null {
    const plan = this.spawnResFnAdapterPlan(fromT, toT);
    if (!plan) return null;
    if (toT.ret.kind !== "record") return null;
    const key = `fnspawn:${typeKey(fromT)}:${typeKey(toT)}`;
    const existing = this.widthHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%fnval.spawnres", key);
    this.widthHelpers.set(key, name);
    this.freshClosureAdapters.add(name); // wraps `f` in a new closure per call

    const impl = `${name}.impl`;
    const params: IrParam[] = toT.params.map((p, i) => ({ localId: `p${i}.0`, name: `p${i}`, type: p }));
    const rRef: IrExpr = { kind: "varRef", localId: "r.0", type: fromT.ret, loc };
    this.liftedFns.push({
      name: impl,
      params,
      returnType: toT.ret,
      captures: [{ localId: "f.0", name: "f", type: fromT }],
      locals: [
        { id: "f.0", name: "f", type: fromT, mutable: false, boxed: true },
        ...params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
        { id: "r.0", name: "r", type: fromT.ret, mutable: false },
      ],
      body: [
        {
          kind: "varDecl",
          localId: "r.0",
          init: {
            kind: "callValue",
            callee: { kind: "varRef", localId: "f.0", type: fromT, loc },
            receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc },
            args: params.map((p): IrExpr => ({ kind: "varRef", localId: p.localId, type: p.type, loc })),
            type: fromT.ret,
            loc,
          },
          loc,
        },
        {
          kind: "return",
          value: {
            kind: "recordLit",
            fields: plan.map((entry) => ({ name: entry.field, value: entry.build(rRef, loc) })),
            type: toT.ret,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
    this.liftedFns.push({
      name,
      params: [{ localId: "f.0", name: "f", type: fromT }],
      returnType: toT,
      locals: [{ id: "f.0", name: "f", type: fromT, mutable: false, boxed: true }],
      body: [
        {
          kind: "return",
          value: { kind: "closure", fnName: impl, captures: ["f.0"], type: toT, loc },
          loc,
        },
      ],
      loc,
    });
    return name;
  }

  /** A record into a union's one record arm, where that arm has an index signature (`Prototype | undefined` given to
   * `{ id: string; [key: string]: unknown } | undefined`): the copy a plain slot of that type makes (the overflow capture),
   * which widthLiftPlan leaves out so that it never competes with another record arm. */
  private indexRecordArmLift(src: IrType, dst: IrType, to: IrUnionDef): WidthLift | null {
    const records = src.kind === "record" ? to.arms.filter((arm) => arm.kind === "record") : [];
    const arm = records[0];
    if (src.kind !== "record" || records.length !== 1 || arm?.kind !== "record" || !this.shapes.get(arm.shapeId)?.indexValue) return null;
    if (dst.kind === "union") return this.indexRecordArmLift(src, arm, to) ? { how: "liftWrap", tag: to.arms.indexOf(arm), arm } : null;
    if (!typeEquals(dst, arm)) return null;
    const key = `idxarm:${src.shapeId}:${arm.shapeId}`;
    if (this.widthPlanning.has(key)) return null;
    this.widthPlanning.add(key);
    try {
      return this.describeRecordWidthBlocker(src.shapeId, arm.shapeId) === null ? { how: "width" } : null;
    } finally {
      this.widthPlanning.delete(key);
    }
  }

  /** Validate the complete union conversion before interning helpers.
   * Recursive width plans close through the same in-progress pair guard;
   * no optimistic result is memoized after that planning stack unwinds. */
  unionRetagMappable(fromId: string, toId: string): boolean {
    const from = this.unions.get(fromId);
    const to = this.unions.get(toId);
    if (!from || !to) return false;
    const key = `u:${fromId}:${toId}`;
    if (this.widthPlanning.has(key)) return true;
    this.widthPlanning.add(key);
    try {
      return planUnionRetag(from, to, (id) => this.shapes.get(id),
        (src, dst) => this.widthLiftPlan(src, dst) ?? this.indexRecordArmLift(src, dst, to)) !== null;
    } finally {
      this.widthPlanning.delete(key);
    }
  }

  /** A checker-NARROWED union flowing into a different union: `typeof r
   * === "string" || Buffer.isBuffer(r)` proves the record arm of r away,
   * then `{ data: r }` needs `Buffer | string | Rec` in a `Buffer | string`
   * slot. Control-flow narrowing to a sub-union erases at lowering, so the
   * IR value still carries the wide union — but the SITE's checker type
   * names exactly the arms still possible, and every one of those must
   * exist in both unions. The stranded arms compile to trap cases exactly
   * like stranded units (divergence 38's trust-the-checker stance): sound
   * narrowing never reaches them, a lying cast throws a catchable
   * TypeError instead of smuggling an unrepresentable arm. Null when the
   * site type isn't a genuine sub-union of the source (the SC2003 fence
   * stays). */
  /** `u as V` across unions whose arms do not nest (a structural supertype
   * asserted to a structural subtype): the CHECKED re-tag. Source arms the
   * destination can carry convert as usual; the others throw the catchable
   * TypeError when the value actually is one (the lying-assertion stance of
   * `u as Arm` and class downcasts: JS would let the value ride on and fail
   * at its first use). Null when every arm maps (nothing to check), or none
   * does (the assertion could never succeed — the plain fence stands). */
  checkedRetagHelper(fromId: string, toId: string, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    const to = this.unions.get(toId);
    if (!from || !to) return null;
    const all = from.arms.map((_, i) => i);
    const unmappable = new Set<number>();
    for (const i of all) {
      const others = new Set(all.filter((j) => j !== i));
      const key = `u:${fromId}:${toId}:chk${i}`;
      if (this.widthPlanning.has(key)) continue;
      this.widthPlanning.add(key);
      try {
        const plan = planUnionRetag(from, to, (id) => this.shapes.get(id), (src, dst) => this.downcastingLift(src, dst) ?? this.indexRecordArmLift(src, dst, to), others, undefined, this.sameUnionTags(from, to));
        if (plan === null) unmappable.add(i);
      } finally {
        this.widthPlanning.delete(key);
      }
    }
    if (unmappable.size === 0 || unmappable.size === all.length) return null;
    return this.unionRetagHelper(fromId, toId, loc, unmappable, true);
  }

  narrowedRetagHelper(node: ts.Node, fromId: string, toId: string, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    if (!from || !this.unions.get(toId)) return null;
    const siteT = this.mapTypeOf(this.typeOf(node));
    if (!siteT) return null;
    const siteArms = siteT.kind === "union" ? this.unions.get(siteT.unionId)?.arms : [siteT];
    if (!siteArms || siteArms.length === 0) return null;
    const allowed = new Set<number>();
    let downcasts = false;
    for (const a of siteArms) {
      let fi = this.armTag(fromId, a);
      if (fi < 0 && a.kind === "object") {
        // A guard or assertion narrowed to a subclass of an arm: that arm
        // is possible, and its value downcasts at the re-tag.
        fi = from.arms.findIndex((arm) => arm.kind === "object" && this.isSubclassOf(a.className, arm.className));
        if (fi >= 0) downcasts = true;
      }
      if (fi < 0 && a.kind === "record" && from.arms.some((arm) => arm.kind === "record")) {
        // A user type guard narrowed an interface-typed value to a sub-interface: its structural record
        // arms have no identical source arm (the source's record arm is the wider supertype shape and
        // cannot supply the narrower one's fields). Those source arms strand and trap, like the
        // other arms the checker type rules out.
        continue;
      }
      if (fi < 0) return null; // not a narrowing of the source union
      allowed.add(fi);
    }
    if (allowed.size === 0) return null;
    const trappable = new Set<number>();
    from.arms.forEach((_, i) => {
      if (!allowed.has(i)) trappable.add(i);
    });
    if (trappable.size === 0 && !downcasts) return null; // nothing stranded: the plain re-tag already declined
    return this.unionRetagHelper(fromId, toId, loc, trappable, downcasts);
  }

  /** The stranded-UNIT trap for PLAIN (non-union) slots: a null/undefined
   * value flowing into a non-nullable typed slot the checker approved —
   * `null!` and `null as any as T` casts, and the non-strict world's
   * legal `let s: string = null`. The compiled representation has no null
   * to carry, so the FLOW throws the catchable stranded TypeError
   * (divergence 38's stance: Node lets the impossible value ride until it
   * is used; the trap surfaces at the assignment instead). Unit sources
   * only — they are pure, so the nullary helper evaluates nothing. */
  strandedUnitTrap(expr: IrExpr, expected: IrType, loc: SrcLoc): IrExpr | null {
    if (!isUnitType(expr.type)) return null;
    if (
      expected.kind === "union" || expected.kind === "void" || expected.kind === "dyn" ||
      expected.kind === "jsval" || isUnitType(expected)
    ) {
      return null;
    }
    const what = expr.type.kind === "undefinedT" ? "undefined" : "null";
    const key = `strandunit:${typeKey(expected)}:${expr.type.kind}${browserTarget() ? `:${loc.file}:${loc.start}` : ""}`;
    let name = this.retagHelpers.get(key);
    if (!name) {
      name = keyedHelperName(this, "%unit.strand", key);
      this.retagHelpers.set(key, name);
      this.liftedFns.push({
        name,
        params: [],
        returnType: expected,
        locals: [],
        body: [
          {
            kind: "throw",
            value: {
              kind: "libCall",
              fn: "error.new",
              args: [
                {
                  kind: "strLit",
                  value: `${what} is not representable in a '${this.fmt(expected)}' slot (a value narrowed or asserted past the type still held it)${browserTarget() && !stripSourceSites() ? ` [${sourceTextPath(loc.file).replace(/.*node_modules\//, "")}:${loc.start}]` : ""}`,
                  type: STRING,
                  loc,
                },
              ],
              type: { kind: "object", className: "%TypeError" },
              loc,
            },
            loc,
          },
        ],
        loc,
      });
    }
    return { kind: "call", callee: name, args: [], type: expected, loc };
  }

  /** The STRANDED-SOURCE trap: a checker-approved value flowing into a
   * union that cannot represent it (armTag < 0, no class widening, no
   * width lift). Only shapes that PROVE a lying assertion trap: unit
   * sources (null/undefined literals smuggled through `null!` / `as any`
   * casts), and record/array sources with ZERO same-family width-lift
   * candidates among the arms — an AMBIGUOUS lift (several candidates)
   * stays a compile fence, because honest code lands there. The interned
   * helper evaluates the operand (JS evaluates it too) and throws the
   * stranded-arm TypeError verbatim. Null when the shape doesn't prove
   * the lie. */
  strandedCoercionTrap(expr: IrExpr, expected: IrType & { kind: "union" }, loc: SrcLoc): IrExpr | null {
    const def = this.unions.get(expected.unionId);
    if (!def) return null;
    const src = expr.type;
    let what: string;
    if (isUnitType(src)) {
      what = src.kind === "undefinedT" ? "undefined" : "null";
    } else if (src.kind === "f64" || src.kind === "bool" || src.kind === "string") {
      // A SCALAR the union has no arm for (`4 as any as X`, a generic
      // dummy for an unmappable instantiation): no widening exists at
      // all, so the mismatch proves the lie the same way a unit does.
      what = `a '${this.fmt(src)}' value`;
    } else if (src.kind === "record" || src.kind === "array") {
      // Zero width-lift candidates proves no honest mapping was missed.
      const candidates = def.arms.filter(
        (arm) =>
          ((src.kind === "record" && arm.kind === "record") || (src.kind === "array" && arm.kind === "array")) &&
          this.widthLiftPlan(src, arm) !== null,
      );
      if (candidates.length !== 0) return null;
      // An arm with exactly the source's member names whose FUNCTION members differ in type (a generic instantiation flowing into a wider one,
      // TS's method covariance) is an honest assignment the width machinery cannot reshape yet: a compile-time refusal, never a runtime trap.
      if (src.kind === "record") {
        const srcShape = this.shapes.get(src.shapeId);
        const covered = def.arms.find((arm) => {
          if (arm.kind !== "record" || !srcShape || srcShape.tuple) return false;
          const armShape = this.shapes.get(arm.shapeId);
          if (!armShape || armShape.tuple || armShape.fields.length < 2 || armShape.fields.length !== srcShape.fields.length) return false;
          let funcDiffers = false;
          for (const f of armShape.fields) {
            const g = srcShape.fields.find((x) => x.name === f.name);
            if (!g) return false;
            if (f.type.kind === "func" && g.type.kind === "func" && !typeEquals(f.type, g.type)) funcDiffers = true;
          }
          return funcDiffers;
        });
        if (covered !== undefined) return null;
      }
      // (experimentalTsUntyped: a literal `as const` with a tuple where the type has a list, `{ args: [...] } as const`: the
      // value as untyped code sees it, checked. That is a copy.)
      if (tsUntyped() && this.dynConvertible(src) && this.dynCheckable(expected))
        return this.coerceToExpected(this.coerceToExpected(expr, DYN), expected);
      what = `a '${this.fmt(src)}' value`;
    } else {
      return null;
    }
    // Unit sources have no runtime payload and are pure — the helper is
    // nullary (unit-typed ABI params have no representation); ref sources
    // pass through so the operand still evaluates, exactly JS.
    const takesOperand = !isUnitType(src);
    // Browser builds name the site (as the slot trap does): one helper per site, so each trap says where it is.
    const site = browserTarget() && !stripSourceSites() ? ` [${sourceTextPath(loc.file).replace(/.*node_modules\//, "")}:${loc.start}]` : "";
    const key = `strand:${expected.unionId}:${typeKey(src)}${site}`;
    let name = this.retagHelpers.get(key);
    if (!name) {
      name = keyedHelperName(this, "%union.strand", key);
      this.retagHelpers.set(key, name);
      const toT: IrType = { kind: "union", unionId: expected.unionId };
      this.liftedFns.push({
        name,
        params: takesOperand ? [{ localId: "v.0", name: "v", type: src }] : [],
        returnType: toT,
        locals: takesOperand ? [{ id: "v.0", name: "v", type: src, mutable: false }] : [],
        body: [
          {
            kind: "throw",
            value: {
              kind: "libCall",
              fn: "error.new",
              args: [
                {
                  kind: "strLit",
                  value: `${what} is not representable in the target union (a value narrowed or asserted past it still held it)${site}`,
                  type: STRING,
                  loc,
                },
              ],
              type: { kind: "object", className: "%TypeError" },
              loc,
            },
            loc,
          },
        ],
        loc,
      });
    }
    return { kind: "call", callee: name, args: isUnitType(src) ? [] : [expr], type: expected, loc };
  }

  /** How a record's own tag field picks its arm of a discriminated union: between arms of one layout, between the arms
   * it converts into when none has its layout, and between both when its layout is not its own (gainedLayouts: a
   * `{ kind, by }` with the slots of a wider variant is not that variant; TagLiterals: the program writes records of this
   * layout with another arm's tag). Null where the layout alone decides. */
  private recordUnionWrapPlan(source: IrType & { kind: "record" }, to: IrUnionDef, known?: readonly { tag: number; lift: WidthLift }[]): RecordUnionWrapPlan | null {
    const shape = this.shapes.get(source.shapeId);
    if (!shape) return null;
    const shapeOf = (id: string) => this.shapes.get(id);
    const same = planRecordUnionWrap(shape, to, shapeOf);
    const shared = to.discriminant ? undefined : this.unions.sharedTagsOf(to.id);
    if (same || !(to.discriminant || shared)) return same;
    if (this.armTag(to.id, source) >= 0 && !(this.gainedLayouts.size > 0 && this.gainedLayouts.has(recordLayoutKey(shape.fields))) &&
        !this.writtenForOtherArm(source, source.shapeId, to)) return null;
    const fits = known ?? to.arms.flatMap((arm, tag) => {
      const lift = arm.kind === "record" ? this.widthLiftPlan(source, arm) : null;
      return lift ? [{ tag, lift }] : [];
    });
    if (fits.length < 2) return null;
    return shared ? planSharedUnionWrap(shape, to, shapeOf, fits, shared) : planFittingUnionWrap(shape, to, shapeOf, fits);
  }

  /** Does the program write records of this layout with the tag of an arm other than `arm`? */
  private writtenForOtherArm(arm: IrType, shapeId: string, to: IrUnionDef): boolean {
    const shape = this.shapes.get(shapeId), field = this.unionTagField(to);
    if (!shape || field === undefined) return false;
    for (const value of this.tagLiterals.valuesOf(shape.fields, field) ?? []) {
      const owner = this.literalUnionArm(to.id, [value]);
      if (owner && !typeEquals(owner, arm) && !this.sharedTagArms(to, [value]).some((other) => typeEquals(other, arm))) return true;
    }
    return false;
  }

  recordUnionWrapHelper(source: IrType & { kind: "record" }, toId: string, loc: SrcLoc): string | null {
    const to = this.unions.get(toId);
    const plan = to ? this.recordUnionWrapPlan(source, to) : null;
    if (!to || !plan) return null;
    const key = `recordWrap:${source.shapeId}:${toId}`;
    const existing = this.retagHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%record.wrap", key);
    this.retagHelpers.set(key, name);
    this.liftedFns.push(buildRecordUnionWrap(name, source, to, plan, loc,
      (lift, value, dst) => this.applyWidthLift(lift, value, dst, loc)));
    return name;
  }

  /** Can a value of `src` hold undefined or null, itself or in a field or element, where `dst` has no place for it? Its copy
   * into `dst` then throws. */
  private mayLackFor(src: IrType, dst: IrType, depth = 0): boolean {
    if (depth > 6 || typeEquals(src, dst) || dst.kind === "dyn" || dst.kind === "jsval") return false;
    const armsOf = (t: IrType): readonly IrType[] => t.kind === "union" ? this.unions.get(t.unionId)?.arms ?? [] : [t];
    const homes = armsOf(dst);
    return armsOf(src).some((arm) => {
      if (homes.some((home) => typeEquals(home, arm))) return false;
      if (isUnitType(arm)) return true;
      const fits = homes.filter((home) => home.kind === arm.kind);
      return fits.length > 0 && fits.every((home) => {
        if (arm.kind === "array" && home.kind === "array") return this.mayLackFor(arm.elem, home.elem, depth + 1);
        if (arm.kind !== "record" || home.kind !== "record") return false;
        const from = this.shapes.get(arm.shapeId)?.fields, to = this.shapes.get(home.shapeId)?.fields ?? [];
        return to.some((field) => {
          const own = from?.find((f) => f.name === field.name);
          return own !== undefined && this.mayLackFor(own.type, field.type, depth + 1);
        });
      });
    });
  }

  /** The checked downcast a narrowing or assertion adds to the width lifts: a
   * class value into a subclass slot (the runtime class test is the check). */
  private downcastLift(src: IrType, dst: IrType): WidthLift | null {
    return src.kind === "object" && dst.kind === "object" && src.className !== dst.className &&
      this.isSubclassOf(dst.className, src.className) ? { how: "downcast" } : null;
  }

  /** widthLiftPlan extended with checked downcasts, for the narrowing and
   * assertion re-tags: a source class arm becomes the one destination arm
   * that is its subclass (nothing else if several are). */
  private downcastingLift(src: IrType, dst: IrType): WidthLift | null {
    const plain = this.widthLiftPlan(src, dst);
    if (plain) return plain;
    if (src.kind !== "object") return null;
    if (dst.kind === "object") return this.downcastLift(src, dst);
    if (dst.kind !== "union") return null;
    const candidates = (this.unions.get(dst.unionId)?.arms ?? []).flatMap((arm, tag) =>
      arm.kind === "object" && this.downcastLift(src, arm) !== null ? [{ tag, arm }] : []);
    return candidates.length === 1 ? { how: "liftWrap", tag: candidates[0]!.tag, arm: candidates[0]!.arm } : null;
  }

  unionRetagHelper(fromId: string, toId: string, loc: SrcLoc, trappable?: ReadonlySet<number>, downcast = false): string | null {
    const from = this.unions.get(fromId);
    const to = this.unions.get(toId);
    if (!from || !to) return null;
    const request = `${fromId}:${toId}:${trappable === undefined ? "" : [...trappable].sort((a, b) => a - b).join(".")}${downcast ? ":down" : ""}`;
    const cached = this.copyRetagHelpers.get(request);
    if (cached && cached.shapes === this.shapes.revision && cached.unions === this.unions.revision) return cached.name;
    const lift = (src: IrType, dst: IrType) => (downcast ? this.downcastingLift(src, dst) : this.widthLiftPlan(src, dst)) ?? this.indexRecordArmLift(src, dst, to);
    // Destination arms that are subclasses of a source class arm (the runtime class test routes them).
    const subclassArms = (src: IrType): { tag: number; className: string }[] => src.kind !== "object" ? [] :
      to.arms.flatMap((arm, tag) => arm.kind === "object" && this.downcastLift(src, arm) !== null ? [{ tag, className: arm.className }] : []);
    const plan = planUnionRetag(from, to, (id) => this.shapes.get(id), lift, trappable, subclassArms, this.sameUnionTags(from, to));
    if (plan === null) return null;
    // The registry pair determines every route; only checker-proven
    // stranded arms vary by site. Publish the name before building widths
    // so recursive records and arrays can call this same helper.
    const stranded: number[] = [];
    plan.forEach((arm, tag) => { if (arm.kind === "trap") stranded.push(tag); });
    const key = `${fromId}:${toId}:${stranded.join(".")}${downcast ? ":down" : ""}`;
    const existing = this.retagHelpers.get(key);
    const name = existing ?? keyedHelperName(this, "%union.retag", key);
    if (!existing) {
      this.retagHelpers.set(key, name);
      this.liftedFns.push(buildUnionRetag(name, from, to, plan, loc,
        (lift, value, dst) => this.applyWidthLift(lift, value, dst, loc), (type) => this.fmt(type), !wasmGcLaneTarget()));
    }
    // Width routes still revalidate on every request. Only a complete plan
    // of exact payload copies and site-proven traps can bypass planning.
    if (plan.every((arm) => arm.kind === "trap" || arm.kind !== "classes" && arm.kind !== "tagged" && (arm.kind === "direct"
      ? arm.route.lift.how === "copy" : arm.routes.every((route) => route.lift.how === "copy")))) {
      this.copyRetagHelpers.set(request, { name, shapes: this.shapes.revision, unions: this.unions.revision });
    }
    return name;
  }

  /** Interned `%union.narrow.<n>(u)` — the CHECKED single-arm extraction
   * behind `x!` on union values: the asserted arm's payload comes out
   * (+1 for ref arms, like any unionNarrow), and every OTHER arm throws
   * the catchable TypeError — divergence 38's lying-assertion stance (an
   * unchecked unionNarrow would misread the payload where JS lets the
   * impossible value flow on). Null when the target isn't a non-unit arm
   * of the union — those uses keep their erasure/fences. */
  /** `%downcast.<n>(v)`: the class test, then the trusted reinterpret to
   * the subclass; a value of another class throws the catchable TypeError
   * (a lying `as`, the checked union-arm stance). */
  downcastHelper(from: IrType & { kind: "object" }, to: IrType & { kind: "object" }, loc: SrcLoc): string {
    const key = `${from.className}>${to.className}`;
    const existing = this.downcastHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%downcast", key);
    this.downcastHelpers.set(key, name);
    const input: IrExpr = { kind: "varRef", localId: "v.0", type: from, loc };
    this.liftedFns.push({
      name,
      params: [{ localId: "v.0", name: "v", type: from }],
      returnType: to,
      locals: [{ id: "v.0", name: "v", type: from, mutable: false }],
      body: [
        {
          kind: "if",
          cond: { kind: "unary", op: "!", operand: { kind: "instanceOf", value: input, className: to.className, type: BOOL, loc }, type: BOOL, loc },
          then: [{
            kind: "throw",
            value: {
              kind: "libCall", fn: "error.new",
              args: [{ kind: "strLit", value: `a '${this.fmt(from)}' value is not a '${this.fmt(to)}' (a downcast asserted past its class)`, type: STRING, loc }],
              type: { kind: "object", className: "%TypeError" }, loc,
            },
            loc,
          }],
          else_: null,
          loc,
        },
        { kind: "return", value: { kind: "downcast", value: input, type: to, loc }, loc },
      ],
      loc,
    });
    return name;
  }

  narrowedDowncast(expr: IrExpr, target: IrType & { kind: "object" }): IrExpr | null {
    if (expr.type.kind !== "union" || this.armTag(expr.type.unionId, target) >= 0) return null;
    const arms = this.unions.get(expr.type.unionId)?.arms ?? [];
    const ancestors = arms.filter((arm): arm is IrType & { kind: "object" } =>
      arm.kind === "object" && this.isSubclassOf(target.className, arm.className));
    if (ancestors.length !== 1) return null;
    const ancestor = ancestors[0]!;
    const extract = this.narrowedArmHelper(expr.type.unionId, ancestor, expr.loc);
    if (!extract) return null;
    const arm: IrExpr = { kind: "call", callee: extract, args: [expr], type: ancestor, loc: expr.loc };
    return { kind: "call", callee: this.downcastHelper(ancestor, target, expr.loc), args: [arm], type: target, loc: expr.loc };
  }

  /** A union whose one class arm derives from `target` (the other arms units or arms the checker proved absent),
   * into a `target` slot: the checked extraction of that arm (every other arm throws the catchable TypeError, as for
   * `x!`), then the prefix-layout upcast. Null when the union holds `target` itself or more than one descendant. */
  narrowedUpcast(expr: IrExpr, target: IrType & { kind: "object" }): IrExpr | null {
    if (expr.type.kind !== "union" || this.armTag(expr.type.unionId, target) >= 0) return null;
    const arms = this.unions.get(expr.type.unionId)?.arms ?? [];
    const descendants = arms.filter((arm): arm is IrType & { kind: "object" } =>
      arm.kind === "object" && this.isSubclassOf(arm.className, target.className));
    if (descendants.length !== 1) return null;
    const arm = descendants[0]!;
    const extract = this.narrowedArmHelper(expr.type.unionId, arm, expr.loc);
    if (!extract) return null;
    const value: IrExpr = { kind: "call", callee: extract, args: [expr], type: arm, loc: expr.loc };
    return { kind: "upcast", value, type: target, loc: expr.loc };
  }

  /** Whether a checked extraction of a union's record also takes the union's other records (narrowedArmHelper). */
  takesOtherRecords(from: IrUnionDef, target: IrType): boolean {
    return tsUntyped() && target.kind === "record" && this.unionTagField(from) === undefined && this.dynConvertible(target) &&
      from.arms.some((arm) => arm.kind === "record" && arm.shapeId !== target.shapeId && this.dynConvertible(arm));
  }

  narrowedArmHelper(fromId: string, target: IrType, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    if (!from || isUnitType(target)) return null;
    const tag = this.armTag(fromId, target);
    if (tag < 0) return null;
    // Undefined slots: a number slot holds the undefined arm as JavaScript's undefined (num.undefined) instead of trapping.
    // A string slot holds it as the null string (str.undefined), the representation `string | undefined` already has.
    const holdsUndefined = (target.kind === "f64" || target.kind === "string") && undefinedSlots() && wasmGcLaneTarget() && from.arms.some((a) => a.kind === "undefinedT");
    const key = `${fromId}:${tag}${holdsUndefined ? ":u" : ""}`;
    const existing = this.narrowHelpers.get(key);
    if (existing) {
      this.checkedNarrowHelpers.add(existing);
      return existing;
    }
    const name = keyedHelperName(this, "%union.narrow", key);
    this.narrowHelpers.set(key, name);
    this.checkedNarrowHelpers.add(name);
    // experimentalTsUntyped: `if (!isMenu(delegate)) return delegate as Delegate`, with a literal that was made as the other
    // record of the union. Both fit the same objects, so it is converted. (A tag tells other unions' records apart.)
    const converted = this.takesOtherRecords(from, target)
      ? (_tag: number, payload: IrExpr): IrExpr | null => payload.type.kind === "record" && this.dynConvertible(payload.type) ? this.coerceToExpected({ kind: "dynFrom", value: payload, type: DYN, loc }, target) : null : null;
    const fn = buildUnionNarrow(name, from, target, loc, (type) => this.fmt(type),
      holdsUndefined ? (target.kind === "string" ? { kind: "libCall", fn: "str.undefined", args: [], type: STRING, loc } : { kind: "libCall", fn: "num.undefined", args: [], type: F64, loc }) : null, converted);
    if (!fn) throw new InternalCompilerError("lowerer bug: invalid checked union extraction");
    this.liftedFns.push(fn);
    return name;
  }

  /** Interned `%union.upcast.<n>(u)`: a union whose every arm is the class `className` or one of its subclasses, as a
   * `className` value (each arm's payload, upcast). Null when an arm is anything else (a unit, a primitive, an unrelated class). */
  unionUpcastHelper(fromId: string, className: string, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    if (!from || from.arms.length === 0) return null;
    // Unit arms (an element read's undefined) are the checked extraction's: a TypeError, as narrowedArmHelper's.
    const upcasts = (arm: IrType) => arm.kind === "object" && (arm.className === className || this.isSubclassOf(arm.className, className));
    if (!from.arms.every((arm) => upcasts(arm) || isUnitType(arm)) || !from.arms.some(upcasts)) return null;
    const key = `${fromId}:${className}`;
    const existing = this.narrowHelpers.get(`upcast:${key}`);
    if (existing) return existing;
    const name = keyedHelperName(this, "%union.upcast", key);
    this.narrowHelpers.set(`upcast:${key}`, name);
    const inputType: IrType = { kind: "union", unionId: from.id };
    const input: IrExpr = { kind: "varRef", localId: "u.0", type: inputType, loc };
    const target: IrType = { kind: "object", className };
    const body: IrStmt[] = from.arms.map((arm, tag): IrStmt => ({
      kind: "if", cond: { kind: "unionIsTag", unionId: from.id, tag, negated: false, value: input, type: BOOL, loc },
      then: [upcasts(arm)
        ? { kind: "return", value: this.upcastTo({ kind: "unionNarrow", unionId: from.id, tag, value: input, type: arm, loc }, className), loc }
        : { kind: "throw", value: { kind: "libCall", fn: "error.new", type: { kind: "object", className: "%TypeError" }, loc,
          args: [{ kind: "strLit", value: `${arm.kind === "undefinedT" ? "undefined" : "null"} is not representable in the target union (a value narrowed or asserted past it still held it)`, type: STRING, loc }] }, loc }],
      else_: null, loc,
    }));
    body.push({ kind: "throw", value: { kind: "strLit", value: "scriptc: internal error: invalid union tag", type: STRING, loc }, loc });
    this.liftedFns.push({
      name, params: [{ localId: "u.0", name: "u", type: inputType }], returnType: target,
      locals: [{ id: "u.0", name: "u", type: inputType, mutable: false }], body, loc,
    });
    return name;
  }

  /** Interned `%union.narrow.width.<n>(u)`: the checked extraction of a
   * record arm from a union that also holds records whose fields strictly
   * include the arm's (a function's widened inferred return, see
   * widenReducedReturn). Those arms convert like any record width coercion;
   * every other arm throws like narrowedArmHelper's. */
  widthNarrowHelper(fromId: string, target: IrType, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    if (!from || target.kind !== "record") return null;
    const tag = this.armTag(fromId, target);
    if (tag < 0) return null;
    const key = `${fromId}:${tag}`;
    const existing = this.widthNarrowHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%union.narrow.width", key);
    this.widthNarrowHelpers.set(key, name);
    const fn = buildUnionNarrow(name, from, target, loc, (type) => this.fmt(type), null, (armTag, payload) => {
      const arm = from.arms[armTag]!;
      if (!isWidthSubtypeRecord(this, arm, target)) return null;
      const lift = this.widthLiftPlan(arm, target);
      return lift === null ? null : this.applyWidthLift(lift, payload, target, loc);
    });
    if (!fn) throw new InternalCompilerError("lowerer bug: invalid checked union extraction");
    this.liftedFns.push(fn);
    return name;
  }

  /** Interned `%union.narrow.copied.<n>(u)`: the checked extraction of a record arm inside a width copy (`(P | Like)[]`
   * asserted to be `P[]`), on a native page. A record of another arm is laid out again as the target, as the copy around
   * it does with every record, and throws only when it lacks what the target requires: to JavaScript it is the same
   * object either way. Null elsewhere. */
  private copiedRecordNarrowHelper(fromId: string, target: IrType, loc: SrcLoc): string | null {
    const from = this.unions.get(fromId);
    if (!from || target.kind !== "record" || !nativePageWithoutEngine() || this.shapes.get(target.shapeId)?.tuple) return null;
    const convertible = (arm: IrType): boolean => arm.kind === "record" && !typeEquals(arm, target) && !this.shapes.get(arm.shapeId)?.tuple &&
      (this.widthLiftPlan(arm, target) !== null || this.dynConvertible(arm) && this.dynCheckable(target));
    if (!from.arms.some(convertible)) return null;
    const key = `${fromId}:${this.armTag(fromId, target)}:copied`;
    const existing = this.widthNarrowHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%union.narrow.copied", key);
    this.widthNarrowHelpers.set(key, name);
    const fn = buildUnionNarrow(name, from, target, loc, (type) => this.fmt(type), null, (armTag, payload) => {
      const arm = from.arms[armTag]!;
      if (!convertible(arm)) return null;
      const lift = this.widthLiftPlan(arm, target);
      return lift === null ? this.coerceToExpected(this.coerceToExpected(payload, DYN), target) : this.applyWidthLift(lift, payload, target, loc);
    });
    if (!fn) throw new InternalCompilerError("lowerer bug: invalid checked union extraction");
    this.liftedFns.push(fn);
    return name;
  }

  /** The DEFERRED-INIT field read (`stream!: T` assigned past the
   * constructor's top level — the slot is `T | undefined`): interned
   * `%deferred.read.<n>(u)` extracting the declared type. SCALAR arms
   * whose JS-undefined behavior a unit default reproduces read that
   * default — bool false (conditions are exact: undefined and false are
   * both falsy; only printing/strict-equality could tell) and f64 NaN
   * (arithmetic and conditions exact) — while string and REF arms keep
   * the checked-extraction TRAP: JS itself TypeErrors the first member
   * use of such an undefined, so the catchable TypeError at the read is
   * the same failure, named earlier (SEMANTICS.md). */
  deferredReadHelper(fromId: string, target: IrType, loc: SrcLoc): string | null {
    if (target.kind !== "bool" && target.kind !== "f64") {
      return this.narrowedArmHelper(fromId, target, loc);
    }
    const from = this.unions.get(fromId);
    const tag = this.armTag(fromId, target);
    const utag = from ? from.arms.findIndex((a) => a.kind === "undefinedT") : -1;
    if (!from || tag < 0 || utag < 0) return null;
    const key = `deferred:${fromId}:${tag}`;
    const existing = this.narrowHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%deferred.read", key);
    this.narrowHelpers.set(key, name);
    const dflt: IrExpr = target.kind === "bool"
      ? { kind: "boolLit", value: false, type: BOOL, loc }
      : { kind: "numLit", value: NaN, type: F64, loc };
    const fn = buildUnionNarrow(name, from, target, loc, (type) => this.fmt(type), dflt);
    if (!fn) throw new InternalCompilerError("lowerer bug: invalid deferred union extraction");
    this.liftedFns.push(fn);
    return name;
  }

  /** True when a static value can become ONE island value: jsval itself,
   * anything boundary-safe (the deep JSON marshal), a record whose fields
   * all can (built as an island OBJECT literal, field by field), or an
   * array of such (built as an island ARRAY, element by element). The
   * lift beyond boundarySafe exists for jsval-BEARING composites —
   * `{ role: string; content: any[] }[]` flowing into an `any[]` slot —
   * which have no JSON serialization (a handle isn't JSON) but an honest
   * per-field construction. Recursion terminates: recursive shapes are
   * rejected at mapping time. */
  jsvalLiftable(t: IrType, visiting: Set<string> = new Set()): boolean {
    if (t.kind === "jsval") return true;
    if (this.boundarySafe(t)) return true;
    // Typed arrays and URLs marshal IN without joining the round-trip
    // (JSON) set: an engine typed-array copy / an engine URL from href.
    if (t.kind === "bytes" || t.kind === "url") return true;
    // Checked-dynamic values deep-copy in (scr_jsval_from_dyn — data
    // kinds; a boxed function/handle/promise throws at runtime).
    if (t.kind === "dyn") return true;
    // Marshalable CLOSURES cross as host functions — a record carrying
    // methods (the service-registry entry: `{ label, load: () =>
    // Promise<any>, defaultFallback: (cfg) => any }`) lifts field by
    // field like any other.
    if (t.kind === "func") {
      return canMarshalTypedFuncIntoIsland(t, (id) => this.shapes.get(id), (id) => this.unions.get(id));
    }
    if (t.kind === "record") {
      const shape = this.shapes.get(t.shapeId);
      if (!shape || shape.tuple) return false;
      // Recursive shapes reaching here answer FALSE: this branch is the
      // per-field island lift (jsval/bytes-bearing composites — the
      // JSON-safe ones already answered true through boundarySafe, where
      // a cyclic value throws the circular TypeError at the marshal), and
      // the lift helpers walk values with no circular guard — fencing the
      // TYPE is the honest answer.
      if (visiting.has(t.shapeId)) return false;
      visiting.add(t.shapeId);
      // An INDEX-SIGNATURE record lifts when its value slot does (dyn
      // included): declared fields write first, then the overflow keys.
      if (shape.indexValue && !this.jsvalLiftable(shape.indexValue, visiting)) return false;
      return shape.fields.every((f) => !f.name.startsWith("%") && this.jsvalLiftable(f.type, visiting));
    }
    if (t.kind === "array") return this.jsvalLiftable(t.elem, visiting);
    // A union crossing IN lifts arm by arm (a runtime tag switch — see
    // unionToJsvalHelper) when every arm does: unit arms become the
    // engine's own undefined/null (which is why bare undefined-armed
    // unions lift here despite being JSON-unsafe), the rest lift as
    // themselves. Arms never nest unions, so this terminates (recursive
    // knots pass through records, guarded above).
    // A union that reaches itself through a container arm (`type Nest =
    // Nest[] | null`, `type Json = string | Json[]`) answers FALSE on the
    // way back in, as a recursive record does: the lift helpers walk values
    // with no circular guard. The key leaves the set on the way out, so a
    // union met twice side by side is asked twice.
    if (t.kind === "union") {
      const def = this.unions.get(t.unionId);
      if (!def) return false;
      const key = `union:${t.unionId}`;
      if (visiting.has(key)) return false;
      visiting.add(key);
      try {
        return def.arms.every((a) => isUnitType(a) || this.jsvalLiftable(a, visiting));
      } finally {
        visiting.delete(key);
      }
    }
    return false;
  }

  /** A jsval-typed expression carrying `e`'s value into the island —
   * jsvalLiftable's constructive side. Primitives and JSON-safe composites
   * keep the jsMarshal deep copy; jsval-bearing records and arrays go
   * through interned per-type builder helpers (%jsin.*), so the operand is
   * always evaluated exactly once (as the helper's argument). */
  jsvalLiftExpr(e: IrExpr, loc: SrcLoc): IrExpr {
    if (e.type.kind === "jsval") return e;
    if (this.boundarySafe(e.type)) {
      return { kind: "jsMarshal", value: e, type: JSVAL, loc };
    }
    if (e.type.kind === "bytes" || e.type.kind === "url") {
      return { kind: "jsMarshal", value: e, type: JSVAL, loc };
    }
    if (e.type.kind === "record") {
      const helper = this.recordToJsvalHelper(e.type.shapeId, loc);
      return { kind: "call", callee: helper, args: [e], type: JSVAL, loc };
    }
    if (e.type.kind === "array") {
      const helper = this.arrayToJsvalHelper(e.type.elem, loc);
      return { kind: "call", callee: helper, args: [e], type: JSVAL, loc };
    }
    if (e.type.kind === "union") {
      const helper = this.unionToJsvalHelper(e.type.unionId, loc);
      return { kind: "call", callee: helper, args: [e], type: JSVAL, loc };
    }
    // Checked-dynamic values and marshalable closures ride jsMarshal
    // directly (the checked-dynamic tree deep copy / the host-function wrap).
    if (e.type.kind === "dyn" || e.type.kind === "func") {
      return { kind: "jsMarshal", value: e, type: JSVAL, loc };
    }
    throw new InternalCompilerError(`lowerer bug: jsvalLiftExpr of unliftable ${e.type.kind}`);
  }

  /** Interned `%jsin.union.<n>(u)` — the runtime tag switch marshaling a
   * union value INTO the island: unit arms become the engine's own
   * undefined/null (JS-exact — `{ instructions: undefined }` crossing in
   * has the property present and undefined, exactly what the source
   * spells), every other arm narrows and lifts as itself (strings by
   * value, JSON-safe composites as deep copies, typed arrays as engine
   * typed-array copies, URLs as engine URL instances). Caller must have
   * checked jsvalLiftable. */
  unionToJsvalHelper(unionId: string, loc: SrcLoc): string {
    const key = `union:${unionId}`;
    const existing = this.jsinHelpers.get(key);
    if (existing) return existing;
    const def = this.unions.get(unionId);
    if (!def) throw new InternalCompilerError(`lowerer bug: jsval lift of unknown union ${unionId}`);
    const name = keyedHelperName(this, "%jsin.union", key);
    this.jsinHelpers.set(key, name);
    const fromT: IrType = { kind: "union", unionId };
    const u: IrExpr = { kind: "varRef", localId: "u.0", type: fromT, loc };
    const body: IrStmt[] = [];
    def.arms.forEach((arm, i) => {
      const cond: IrExpr = { kind: "unionIsTag", unionId, tag: i, negated: false, value: u, type: BOOL, loc };
      const value: IrExpr = isUnitType(arm)
        ? { kind: "jsOp", op: arm.kind === "undefinedT" ? "undefLit" : "nullLit", args: [], type: JSVAL, loc }
        : this.jsvalLiftExpr({ kind: "unionNarrow", unionId, tag: i, value: u, type: arm, loc }, loc);
      body.push({ kind: "if", cond, then: [{ kind: "return", value, loc }], else_: null, loc });
    });
    // Unreachable when tags are exhaustive (they are, by construction);
    // satisfies the all-paths-return rule and keeps a corrupted tag loud.
    body.push({
      kind: "throw",
      value: { kind: "strLit", value: "scriptc: internal error: invalid union tag", type: STRING, loc },
      loc,
    });
    this.liftedFns.push({
      name,
      params: [{ localId: "u.0", name: "u", type: fromT }],
      returnType: JSVAL,
      locals: [{ id: "u.0", name: "u", type: fromT, mutable: true }],
      body,
      loc,
    });
    return name;
  }

  /** Interned `%jsin.rec.<n>(r)` — builds an island OBJECT from a
   * jsval-bearing record: marshaled key strings, each field lifted through
   * jsvalLiftExpr (jsval fields pass as handles, JSON-safe fields deep-copy,
   * nested composites recurse through their own helpers). Caller must have
   * checked jsvalLiftable. */
  recordToJsvalHelper(shapeId: string, loc: SrcLoc): string {
    const key = `rec:${shapeId}`;
    const existing = this.jsinHelpers.get(key);
    if (existing) return existing;
    const shape = this.shapes.get(shapeId);
    if (!shape) throw new InternalCompilerError(`lowerer bug: jsval lift of unknown shape ${shapeId}`);
    const name = keyedHelperName(this, "%jsin.rec", key);
    this.jsinHelpers.set(key, name);
    const recT: IrType = { kind: "record", shapeId };
    const r: IrExpr = { kind: "varRef", localId: "r.0", type: recT, loc };
    const args: IrExpr[] = [];
    for (const f of shape.fields) {
      args.push({
        kind: "jsMarshal",
        value: { kind: "strLit", value: f.name, type: STRING, loc },
        type: JSVAL,
        loc,
      });
      args.push(
        this.jsvalLiftExpr(
          { kind: "recordGet", obj: r, shapeId, field: f.name, type: f.type, loc },
          loc,
        ),
      );
    }
    const lit: IrExpr = { kind: "jsOp", op: "objLit", args, type: JSVAL, loc };
    if (!shape.indexValue) {
      this.liftedFns.push({
        name,
        params: [{ localId: "r.0", name: "r", type: recT }],
        returnType: JSVAL,
        locals: [{ id: "r.0", name: "r", type: recT, mutable: true }],
        body: [{ kind: "return", value: lit, loc }],
        loc,
      });
      return name;
    }
    // An INDEX-SIGNATURE shape: the declared pairs build the object, then
    // the overflow map's live keys append in JS own-key order (setIdx —
    // runtime keys have no property-name literal).
    const iv = shape.indexValue;
    const f64: IrType = { kind: "f64" };
    const ksT = arrayOf(STRING);

    const kRef = varRef("k.0", STRING, loc);
    this.liftedFns.push({
      name,
      params: [{ localId: "r.0", name: "r", type: recT }],
      returnType: JSVAL,
      locals: [
        { id: "r.0", name: "r", type: recT, mutable: true },
        { id: "out.0", name: "out", type: JSVAL, mutable: false },
        { id: "ks.0", name: "ks", type: ksT, mutable: false },
        { id: "i.0", name: "i", type: f64, mutable: true },
        { id: "k.0", name: "k", type: STRING, mutable: false },
      ],
      body: [
        { kind: "varDecl", localId: "out.0", init: lit, loc },
        { kind: "varDecl", localId: "ks.0", init: { kind: "recordOvfKeys", obj: r, shapeId, type: ksT, loc }, loc },
        {
          kind: "for",
          init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
          cond: {
            kind: "bin",
            op: "<",
            left: varRef("i.0", f64, loc),
            right: { kind: "arrIntrinsic", method: "length", receiver: varRef("ks.0", ksT, loc), args: [], type: f64, loc },
            type: BOOL,
            loc,
          },
          update: { kind: "assign", localId: "i.0", value: { kind: "bin", op: "+", left: varRef("i.0", f64, loc), right: numLit(1, loc), type: f64, loc }, loc },
          body: [
            { kind: "varDecl", localId: "k.0", init: { kind: "arrayGet", arr: varRef("ks.0", ksT, loc), index: varRef("i.0", f64, loc), type: STRING, loc }, loc },
            {
              kind: "exprStmt",
              expr: {
                kind: "jsOp",
                op: "setIdx",
                args: [
                  varRef("out.0", JSVAL, loc),
                  { kind: "jsMarshal", value: kRef, type: JSVAL, loc },
                  this.jsvalLiftExpr({ kind: "recordKeyGet", obj: r, shapeId, key: kRef, overflowOnly: true, type: iv, loc }, loc),
                ],
                type: VOID,
                loc,
              },
              loc,
            },
          ],
          loc,
        },
        { kind: "return", value: varRef("out.0", JSVAL, loc), loc },
      ],
      loc,
    });
    return name;
  }

  /** Interned `%jsin.arr.<n>(a)` — builds ONE island ARRAY from a native
   * array whose elements lift: out = []; for (...) out[i] = lift(a[i]);
   * return out. The index marshals by value like any number. Caller must
   * have checked jsvalLiftable of the element. */
  arrayToJsvalHelper(elem: IrType, loc: SrcLoc): string {
    const key = `arr:${typeKey(elem)}`;
    const existing = this.jsinHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%jsin.arr", key);
    this.jsinHelpers.set(key, name);
    const arrT: IrType = { kind: "array", elem };
    const f64: IrType = { kind: "f64" };

    this.liftedFns.push({
      name,
      params: [{ localId: "a.0", name: "a", type: arrT }],
      returnType: JSVAL,
      locals: [
        { id: "a.0", name: "a", type: arrT, mutable: true },
        { id: "out.0", name: "out", type: JSVAL, mutable: false },
        { id: "n.0", name: "n", type: f64, mutable: false },
        { id: "i.0", name: "i", type: f64, mutable: true },
      ],
      body: [
        { kind: "varDecl", localId: "out.0", init: { kind: "jsOp", op: "arrLit", args: [], type: JSVAL, loc }, loc },
        {
          kind: "varDecl",
          localId: "n.0",
          init: { kind: "arrIntrinsic", method: "length", receiver: varRef("a.0", arrT, loc), args: [], type: f64, loc },
          loc,
        },
        {
          kind: "for",
          init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
          cond: { kind: "bin", op: "<", left: varRef("i.0", f64, loc), right: varRef("n.0", f64, loc), type: BOOL, loc },
          update: {
            kind: "assign",
            localId: "i.0",
            value: { kind: "bin", op: "+", left: varRef("i.0", f64, loc), right: numLit(1, loc), type: f64, loc },
            loc,
          },
          body: [
            // A hole stays absent in the page copy (`i in x`, Object.keys): only present slots are written.
            {
              kind: "if",
              cond: { kind: "arrayHas", arr: varRef("a.0", arrT, loc), index: varRef("i.0", f64, loc), type: BOOL, loc },
              then: [{
                kind: "exprStmt",
                expr: {
                  kind: "jsOp",
                  op: "setIdx",
                  args: [
                    varRef("out.0", JSVAL, loc),
                    { kind: "jsMarshal", value: varRef("i.0", f64, loc), type: JSVAL, loc },
                    this.jsvalLiftExpr(
                      { kind: "arrayGet", arr: varRef("a.0", arrT, loc), index: varRef("i.0", f64, loc), type: elem, loc },
                      loc,
                    ),
                  ],
                  type: { kind: "void" },
                  loc,
                },
                loc,
              }],
              else_: null,
              loc,
            },
          ],
          loc,
        },
        { kind: "exprStmt", expr: { kind: "jsOp", op: "setProp", name: "length", args: [varRef("out.0", JSVAL, loc), { kind: "jsMarshal", value: varRef("n.0", f64, loc), type: JSVAL, loc }], type: { kind: "void" }, loc }, loc },
        { kind: "return", value: varRef("out.0", JSVAL, loc), loc },
      ],
      loc,
    });
    return name;
  }

  /** Interned `%jsin.elems.<n>(a)` — a NATIVE array of island handles from
   * a native array whose elements lift: the `any[]`-slot coercion (each
   * element becomes one island value; the array stays static). Null when
   * the element doesn't lift. */
  arrayToJsvalArrayHelper(fromElem: IrType, loc: SrcLoc): string | null {
    if (fromElem.kind === "jsval" || !this.jsvalLiftable(fromElem)) return null;
    const key = `elems:${typeKey(fromElem)}`;
    const existing = this.jsinHelpers.get(key);
    if (existing) return existing;
    const name = keyedHelperName(this, "%jsin.elems", key);
    this.jsinHelpers.set(key, name);
    const arrT: IrType = { kind: "array", elem: fromElem };
    const outT: IrType = { kind: "array", elem: JSVAL };
    const f64: IrType = { kind: "f64" };

    this.liftedFns.push({
      name,
      params: [{ localId: "a.0", name: "a", type: arrT }],
      returnType: outT,
      locals: [
        { id: "a.0", name: "a", type: arrT, mutable: true },
        { id: "out.0", name: "out", type: outT, mutable: false },
        { id: "n.0", name: "n", type: f64, mutable: false },
        { id: "i.0", name: "i", type: f64, mutable: true },
      ],
      body: [
        { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
        {
          kind: "varDecl",
          localId: "n.0",
          init: { kind: "arrIntrinsic", method: "length", receiver: varRef("a.0", arrT, loc), args: [], type: f64, loc },
          loc,
        },
        {
          kind: "for",
          init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
          cond: { kind: "bin", op: "<", left: varRef("i.0", f64, loc), right: varRef("n.0", f64, loc), type: BOOL, loc },
          update: {
            kind: "assign",
            localId: "i.0",
            value: { kind: "bin", op: "+", left: varRef("i.0", f64, loc), right: numLit(1, loc), type: f64, loc },
            loc,
          },
          body: [
            {
              kind: "exprStmt",
              expr: {
                kind: "arrIntrinsic",
                method: "push",
                receiver: varRef("out.0", outT, loc),
                args: [
                  this.jsvalLiftExpr(
                    { kind: "arrayGet", arr: varRef("a.0", arrT, loc), index: varRef("i.0", f64, loc), type: fromElem, loc },
                    loc,
                  ),
                ],
                type: f64,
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
    });
    return name;
  }

  jsvalIn(e: IrExpr, node: ts.Node): IrExpr {
    return jsvalIn(this, e, node);
  }

  /** THE coercion path for values flowing into a typed slot: union arms
   * wrap implicitly (coerceToExpected), then the exact-type fence runs
   * (SC2002 for record shapes, SC2003 for unions). Every slot-directed
   * lowering goes through here (via lowerExprExpecting) or calls this
   * directly when the expression was already lowered. */
  coerceInto(node: ts.Node, expr: IrExpr, expected: IrType): IrExpr {
    if (expr.kind === "dynCheck") expr = this.checkedOnce(expr, expected);
    // A Set of promises into a Set of `Promise<unknown>` (a UI renderer's `settledAll(retirements)`, which re-reads the live
    // set while it waits, so a copy would miss later additions): one runtime type, as every promise is one reference
    // whatever it settles with, so the same set passes as it is. A promise of void settles with undefined, which an
    // untyped reader takes as it is.
    if (expr.type.kind === "set" && expected.kind === "set" && expr.type.elem.kind === "promise" && expected.elem.kind === "promise" &&
        expected.elem.inner.kind === "dyn" && (expr.type.elem.inner.kind === "void" || expr.type.elem.inner.kind === "dyn")) {
      return { kind: "upcast", value: expr, type: expected, loc: expr.loc };
    }
    // A call typed `never` where a value is expected (`typeof v === "number" ? v : fail(path, "a number")`, a UI renderer's
    // stage validators): the call is the exit (it throws or never comes back), so it runs as a statement, and the throw
    // after it, typed as the slot, is unreachable.
    if (expr.type.kind === "void" && expected.kind !== "void") {
      let bare: ts.Node = node;
      while (ts.isParenthesizedExpression(bare)) bare = bare.expression;
      if (ts.isCallExpression(bare) && (this.typeOf(bare).flags & ts.TypeFlags.Never) !== 0) {
        return {
          kind: "seqExpr", stmts: [{ kind: "exprStmt", expr, loc: expr.loc }],
          result: nodeThrowExpr(1, "", "unreachable: a never-returning call returned", expected, expr.loc), type: expected, loc: expr.loc,
        };
      }
    }
    // A value stored as `T | undefined` (an element read the analysis keeps a hole arm for) that the checker proves
    // present (`rows ? rows[2] : [0, 0, 1]` spread into a number[], a UI renderer's composition), flowing into a slot of
    // another type: the held arm, then that arm's conversion.
    if (expr.type.kind === "union" && expected.kind !== "union" && expected.kind !== "dyn" && expected.kind !== "jsval" && expected.kind !== "void") {
      const arms = this.unions.get(expr.type.unionId)?.arms ?? [];
      const valued = arms.filter((a) => !isUnitType(a));
      const proven = !ts.constituentTypes(this.typeOf(node)).some((t) => (t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) !== 0);
      if (valued.length === 1 && proven && !typeEquals(valued[0]!, expected) && (valued[0]!.kind === "record" || valued[0]!.kind === "array")) {
        const arm = valued[0]!;
        const held: IrExpr = { kind: "unionNarrow", unionId: expr.type.unionId, tag: this.armTag(expr.type.unionId, arm), value: expr, type: arm, loc: expr.loc };
        return this.coerceInto(node, held, expected);
      }
    }
    // A comma sequence's value is its last element (`return f(), null`):
    // coerce that element, not the sequence as a whole.
    if (expr.kind === "seqExpr" && !expr.generatorDelegate && !typeEquals(expr.type, expected)) {
      const result = this.coerceInto(node, expr.result, expected);
      return { ...expr, result, type: result.type };
    }
    // A value flow has narrowed to null and/or undefined (`if (call === null) return only({ ...m, call })`), written
    // into a slot of exactly those units: maybeNarrow keeps it union-typed (a unit arm has no payload), so it converts
    // here by which unit it holds. The checker proves no other arm is present; reading the binding has no effect.
    if (expected.kind === "union" && expr.type.kind === "union" && isUnitOnlyTsType(this.typeOf(node))) {
      const want = this.unions.get(expected.unionId)?.arms ?? [];
      const hasNull = want.some((arm) => arm.kind === "nullT");
      const hasUndefined = want.some((arm) => arm.kind === "undefinedT");
      if (want.length > 0 && want.every(isUnitType) && (hasNull || hasUndefined)) {
        const loc = expr.loc;
        const nullValue = this.coerceToExpected({ kind: "unitLit", unit: "null", type: NULL_T, loc }, expected);
        const undefinedValue = this.coerceToExpected({ kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, expected);
        if (!hasUndefined) return nullValue;
        if (!hasNull) return undefinedValue;
        const isUndefined = this.lowerUnitComparison(expr, { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, false, loc);
        if (isUndefined) return { kind: "ternary", cond: isUndefined, then: undefinedValue, else_: nullValue, type: expected, loc };
      }
    }
    // A union destination can accept the binding's tagged storage directly.
    // The checker's single-arm flow type can be stale after a callback writes
    // the binding. Extracting that arm and wrapping it again would discard the
    // actual tag and could read a different record layout. Retag the stored
    // value instead; ordinary coercion checks any excluded destination arms.
    // Explicit assertions keep their own conversion and validation.
    if (expected.kind === "union" && expr.kind === "unionNarrow") {
      let source = node;
      while (ts.isParenthesizedExpression(source) || ts.isSatisfiesExpression(source)) source = source.expression;
      if (ts.isIdentifier(source) || ts.isShorthandPropertyAssignment(source)) expr = expr.value;
    }
    // A fresh literal can retain a wider runtime-optional field after its
    // initial contextual layout was chosen. Its known discriminator still
    // selects the destination arm; validate that payload before wrapping.
    // Work with the already lowered value so property effects run once.
    // A type assertion keeps the literal's own record layout, which can equal another arm's layout
    // (`{ kind: "return", value, loc } as Stmt` when a `throw` arm has the same fields), so assertions are looked
    // through as well (upstream 4d417da7b).
    if (expr.type.kind === "record" && expected.kind === "union") {
      // Without a discriminator (`{ binding, resource: { buffer: list[i] } }`, where `resource` takes several layouts with
      // a `buffer`): the arm the literal was written as.
      const written = this.literalWrittenAs.get(expr);
      if (written && this.armTag(expected.unionId, written) >= 0 && this.armTag(expected.unionId, expr.type) < 0) expr = this.coerceInto(node, expr, written);
    }
    if (expr.type.kind === "record" && expected.kind === "union") {
      let literal = node;
      while (ts.isParenthesizedExpression(literal) || ts.isSatisfiesExpression(literal) || ts.isAsExpression(literal) || ts.isTypeAssertion(literal)) literal = literal.expression;
      const def = this.unions.get(expected.unionId);
      const tagField = def && this.unionTagField(def);
      if (def && tagField !== undefined && ts.isObjectLiteralExpression(literal)) {
        const property = this.checker.getPropertyOfType(this.typeOf(literal), tagField);
        if (property && !(property.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor))) {
          const values = literalValues(this.checker.getTypeOfSymbol(property));
          const arm = values && this.literalUnionArm(def.id, values);
          const built = expr.type;
          if (arm && !this.sharedTagArms(def, values).some((own) => typeEquals(own, built))) expr = this.coerceInto(node, expr, arm);
        }
      }
    }
    if (expected.kind === "dyn") {
      const contextual = this.checker.getContextualType(node);
      const parts = contextual?.isUnionType() ? ts.constituentTypes(contextual) : contextual ? [contextual] : [];
      const errorOptions = parts.some((part) => {
        const sym = part.getAliasSymbol() ?? part.getSymbol();
        return sym?.name === "ErrorOptions" && this.isStdlibSymbol(sym);
      });
      if (errorOptions) {
        const actual = this.typeOf(node);
        for (const part of actual.isUnionType() ? ts.constituentTypes(actual) : [actual]) {
          const cause = this.checker.getPropertyOfType(part, "cause");
          if (cause && cause.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) {
            this.unsupported("SC1090", node, "Error options with a cause accessor (use a data property)");
          }
        }
      }
    }
    // A DataView is a bytes<u8> value at the IR level: crossing into WasmGC's untyped code
    // it would become a Uint8Array (other members, typeof and instanceof). Refuse there. The
    // native runtime's dynamic values keep the DataView.
    if (wasmGcLaneTarget() && !llvmLaneTarget() && (expected.kind === "dyn" || expected.kind === "jsval") && expr.type.kind === "bytes" && expr.type.elem === "u8") {
      const actual = this.typeOf(node), sym = actual.getSymbol();
      if (sym?.name === "DataView" && this.isStdlibSymbol(sym)) {
        this.unsupported("SC1090", node, "a DataView passed to untyped code (it would cross as a Uint8Array; keep it in DataView-typed bindings)");
      }
    }
    // A typed array handed to a page function's ArrayBuffer-only parameter (a page method read through a declared
    // facade, `device.sendReport(id, bytes)` with `data: BufferSource`) takes jsvalIn's unshared copy, as a lib.dom
    // call does: coerceToExpected has no node to read the declared parameter from.
    const unshared = expected.kind === "jsval" && expr.type.kind === "bytes" ? this.jsvalIn(expr, node) : null;
    let e = unshared?.kind === "jsMarshal" && unshared.unshared ? unshared
      : this.dynamic && expr.type.kind === "dyn" && expected.kind === "array" && expected.elem.kind === "jsval"
      ? { kind: "jsExit" as const, value: this.jsvalIn(expr, node), type: expected, loc: expr.loc }
      : this.coerceToExpected(expr, expected);
    // Existing JavaScript arrays retain mutations and identity across checked
    // slots. Fresh literals have no prior identity and use checked storage
    // directly, so later writes can change their inferred element type.
    let literal = node;
    while (ts.isParenthesizedExpression(literal)) literal = literal.expression;
    if (isJsSourceFile(node.getSourceFile()) && !ts.isArrayLiteralExpression(literal) &&
        e.kind === "dynFrom" && e.value.type.kind === "array") {
      e = { ...e, liveRef: true };
    }
    // An 'any' value PROVABLY null/undefined (the unit literal itself, or
    // a read of a binding nothing ever assigns a non-unit value) flowing
    // implicitly into a primitive slot: the validated exit refuses units
    // unconditionally, so every run would throw the boundary TypeError
    // where Node proceeds silently. A failure certain at compile time is
    // a fence, not a runtime surprise. Explicit casts keep their runtime
    // checked-cast semantics (the cast lowering builds its own jsExit
    // before this runs, so `e !== expr` skips them), and union/composite
    // targets keep the runtime exit (an undefined-armed union ACCEPTS the
    // engine's undefined; composite validation is dynCheck's business).
    if (
      e !== expr && e.kind === "jsExit" &&
      (e.type.kind === "f64" || e.type.kind === "string" || e.type.kind === "bool")
    ) {
      const unit = this.provenUnitAnyOf(node, e.value);
      if (unit !== null) {
        this.unsupported(
          "SC1090",
          node,
          `an 'any' value that is always ${unit} flowing into a '${this.fmt(expected)}' slot (nothing in the program gives this value another shape, and the island boundary's validated exit refuses ${unit} — every run would throw a TypeError where Node proceeds silently)`,
          `give the binding a value other than ${unit} before this use, or keep the slot's type 'any'`,
        );
      }
    }
    // A closure that just BOXED into dyn takes its best-effort JS name
    // from the source node (identifier reads, named function expressions,
    // NamedEvaluation through a variable initializer) — inspect prints
    // [Function: name] and call errors spell it, like Node.
    if (e.kind === "dynFrom" && e.value.type.kind === "func" && e.fnName === undefined) {
      const name = jsFuncNameOf(node, this);
      if (name !== null) e = { ...e, fnName: name };
    }
    // A union the plain re-tag declined (stranded NON-unit arms): when the
    // node's CHECKER type proves those arms away, they trap instead — the
    // sub-union narrowing bridge (narrowedRetagHelper).
    if (e.type.kind === "union" && expected.kind === "union" && !typeEquals(e.type, expected)) {
      const helper = this.narrowedRetagHelper(node, e.type.unionId, expected.unionId, e.loc);
      if (helper) {
        e = { kind: "call", callee: helper, args: [e], type: expected, loc: e.loc };
      }
      // Shipped JavaScript can select overloads using runtime brand data
      // that its JSDoc union does not narrow. Preserve the numeric/string/
      // boolean destination check, just as for an unknown-typed argument;
      // never reinterpret an object payload as a scalar union arm.
      if (e.type.kind === "union" && !typeEquals(e.type, expected) && isJsSourceFile(node.getSourceFile()) &&
          this.dynConvertible(e.type)) {
        const sourceArms = this.unions.get(e.type.unionId)?.arms ?? [];
        const targetArms = this.unions.get(expected.unionId)?.arms ?? [];
        if (sourceArms.some(isDynTypedRefType) && targetArms.length > 0 &&
            targetArms.every((arm) => isUnitType(arm) || arm.kind === "f64" || arm.kind === "string" || arm.kind === "bool") &&
            targetArms.some((arm) => !isUnitType(arm) && sourceArms.some((source) => typeEquals(source, arm)))) {
          e = this.coerceToExpected(this.coerceToExpected(e, DYN), expected);
        }
      }
    }
    // A JS FUNC value outside the island marshal set flowing into a
    // jsval slot (`withPlugins(getSupportInfoWithoutPlugins, 0)` — a
    // wrapper built at module init around a function the run may never
    // call): the crossing defers to a call-time fence closure instead of
    // stopping the statement — jsvalIn's deferral, the implicit-coercion
    // spelling.
    if (expected.kind === "jsval" && e.type.kind === "func" && !typeEquals(e.type, expected)) {
      const diagsBefore = this.diags.length;
      try {
        this.requireExactShape(node, e.type, expected);
      } catch (err) {
        if (!(err instanceof PoisonError)) throw err;
        const fence = islandFuncValueFence(this, diagsBefore, node);
        if (fence) return fence;
        throw err;
      }
      return e;
    }
    // Browser target: a compiled reference with no data marshal crosses into
    // JavaScript as an opaque reference (identity kept), and comes back
    // through a type-tested exit.
    if (browserTarget() && !typeEquals(e.type, expected)) {
      if (expected.kind === "jsval" && isOpaqueCrossingType(e.type)) return { kind: "jsMarshal", value: e, type: JSVAL, opaque: true, loc: e.loc };
      if (e.type.kind === "jsval" && isOpaqueCrossingType(expected)) return { kind: "jsExit", value: e, type: expected, opaque: true, loc: e.loc };
      // A nullable reference (`Entity | null`): the absent arms cross as the
      // page's null/undefined, the reference as the opaque object.
      if (expected.kind === "jsval" && e.type.kind === "union") {
        const crossed = this.nullableOpaqueIntoPage(e);
        if (crossed) return crossed;
      }
      if (e.type.kind === "jsval" && expected.kind === "union") {
        const back = this.nullableOpaqueFromPage(e, expected);
        if (back) return back;
      }
    }
    this.requireExactShape(node, e.type, expected);
    return e;
  }

  /** Browser target: every arm of the union crosses into the page by itself
   * (a unit, a scalar, JSON-safe data, or a compiled reference kept by
   * identity), so the union as a whole does — the backend marshals by tag. */
  unionArmsCross(unionId: string): boolean {
    const arms = this.unions.get(unionId)?.arms;
    if (!arms || arms.length === 0) return false;
    return arms.every((arm) => isUnitType(arm) || arm.kind === "f64" || arm.kind === "string" || arm.kind === "bool" || arm.kind === "func" ||
      this.boundarySafe(arm) || isOpaqueCrossingType(arm));
  }

  /** The one opaque-crossing arm of a union whose other arms are null/undefined. */
  nullableOpaqueArm(unionId: string): { arms: IrType[]; refTag: number } | null {
    const arms = this.unions.get(unionId)?.arms ?? [];
    const refs = arms.map((arm, tag) => ({ arm, tag })).filter(({ arm }) => !isUnitType(arm));
    if (refs.length !== 1 || !isOpaqueCrossingType(refs[0]!.arm)) return null;
    return { arms, refTag: refs[0]!.tag };
  }

  /** `Entity | null` into the page: null/undefined as themselves, the reference opaque. */
  nullableOpaqueIntoPage(e: IrExpr): IrExpr | null {
    if (e.type.kind !== "union") return null;
    const unionId = e.type.unionId;
    const found = this.nullableOpaqueArm(unionId);
    if (!found) return null;
    const loc = e.loc;
    const held = this.declareHiddenLocal("%toPage", e.type);
    const ref = (): IrExpr => ({ kind: "varRef", localId: held.id, type: e.type, loc });
    let result: IrExpr = { kind: "jsMarshal", value: { kind: "unionNarrow", unionId, tag: found.refTag, value: ref(), type: found.arms[found.refTag]!, loc }, type: JSVAL, opaque: true, loc };
    found.arms.forEach((arm, tag) => {
      if (tag === found.refTag) return;
      const lit: IrExpr = { kind: "jsOp", op: arm.kind === "nullT" ? "nullLit" : "undefLit", args: [], type: JSVAL, loc };
      result = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc }, then: lit, else_: result, type: JSVAL, loc };
    });
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: e, loc }], result, type: JSVAL, loc };
  }

  /** A page value back into `Entity | null`: the page's null/undefined pick the
   * matching absent arm (either one when only one exists), anything else
   * unwraps to the reference through the type-tested opaque exit. */
  nullableOpaqueFromPage(e: IrExpr, expected: IrType): IrExpr | null {
    if (expected.kind !== "union") return null;
    const unionId = expected.unionId;
    const found = this.nullableOpaqueArm(unionId);
    if (!found) return null;
    const loc = e.loc;
    const held = this.declareHiddenLocal("%fromPage", JSVAL);
    const ref = (): IrExpr => ({ kind: "varRef", localId: held.id, type: JSVAL, loc });
    const refArm = found.arms[found.refTag]!;
    const unitTags = found.arms.map((arm, tag) => ({ arm, tag })).filter(({ tag }) => tag !== found.refTag);
    const wrap = (value: IrExpr): IrExpr => this.coerceToExpected(value, expected);
    let result: IrExpr = wrap({ kind: "jsExit", value: ref(), type: refArm, opaque: true, loc });
    for (const unit of ["undefinedT", "nullT"] as const) {
      const target = unitTags.find(({ arm }) => arm.kind === unit) ?? unitTags[0]!;
      const lit: IrExpr = { kind: "jsOp", op: unit === "nullT" ? "nullLit" : "undefLit", args: [], type: JSVAL, loc };
      const unitValue: IrExpr = wrap({ kind: "unitLit", unit: target.arm.kind === "nullT" ? "null" : "undefined", type: target.arm, loc } as IrExpr);
      result = { kind: "ternary", cond: { kind: "jsOp", op: "eq", args: [ref(), lit], type: BOOL, loc }, then: unitValue, else_: result, type: expected, loc };
    }
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: e, loc }], result, type: expected, loc };
  }

  /** The unit an 'any' expression PROVABLY holds on every run, or null
   * when no proof exists. Two spellings prove: the lowered value IS the
   * engine unit literal (`null as any`, an any-contextual `undefined`),
   * or the node is an identifier whose every declaration is a plain,
   * non-ambient `var`/`let`/`const` declarator under a variable STATEMENT
   * (catch bindings, for-of/for-in cursors, parameters, and imports all
   * fail this shape test — each receives values from elsewhere), each
   * initializer absent or unit-typed by the checker (a unit TYPE has
   * exactly one value, so syntax doesn't matter), and nothing in the
   * declaring file ever assigns it — bindingNeverReassigned, the same
   * file-scan proof the generic-binding machinery leans on (ESM import
   * bindings are read-only, so cross-file writes don't exist). A hoisted
   * `var` read before its unit-initialized statement holds undefined —
   * also a unit — so the mixed case reports both names. */
  provenUnitAnyOf(node: ts.Node, value: IrExpr): string | null {
    if (value.kind === "jsOp" && value.args.length === 0) {
      if (value.op === "undefLit") return "undefined";
      if (value.op === "nullLit") return "null";
    }
    let n: ts.Node = node;
    while (ts.isParenthesizedExpression(n)) n = n.expression;
    if (!ts.isIdentifier(n)) return null;
    const sym = this.resolveValueSymbol(n);
    if (!sym) return null;
    const decls = this.checker.declarationsOf(sym);
    if (decls.length === 0) return null;
    const units = new Set<string>();
    let allConst = true;
    let firstDecl: ts.VariableDeclaration | null = null;
    for (const d of decls) {
      if (
        !ts.isVariableDeclaration(d) ||
        !ts.isIdentifier(d.name) ||
        !ts.isVariableDeclarationList(d.parent) ||
        !ts.isVariableStatement(d.parent.parent) ||
        d.getSourceFile().isDeclarationFile ||
        (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) !== 0
      ) {
        return null;
      }
      firstDecl ??= d;
      if ((ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) === 0) allConst = false;
      if (d.initializer === undefined) {
        units.add("undefined");
      } else {
        const t = this.typeOf(d.initializer);
        if (!isUnitOnlyTsType(t)) return null;
        for (const p of t.isUnionType() ? ts.constituentTypes(t) : [t]) {
          units.add((p.flags & ts.TypeFlags.Null) !== 0 ? "null" : "undefined");
        }
      }
      // A hoisted `var` with a unit initializer still reads `undefined`
      // between module/function entry and its statement.
      if ((ts.getCombinedNodeFlags(d) & (ts.NodeFlags.Const | ts.NodeFlags.Let)) === 0) {
        units.add("undefined");
      }
    }
    if (!allConst && !bindingNeverReassigned(this, sym, firstDecl!)) return null;
    return [...units].sort().join(" or ");
  }

  /** A key conversion may rebox or upcast a reference, but must never copy
   * its referent. Apply the ordinary checked narrowing to absent arms from
   * runtime-optional reads; only present reference arms participate here. */
  lowerCollectionKey(node: ts.Expression, expected: IrType, role: "key" | "value" = "key"): IrExpr {
    if (expected.kind === "dyn") {
      // A cast says nothing at run time (`map.get(mesh.material as object)`): the key is the value under it, boxed by
      // reference like any other key.
      let bare = node;
      while (ts.isParenthesizedExpression(bare) || ts.isAsExpression(bare) || ts.isTypeAssertion(bare) ||
        ts.isNonNullExpression(bare) || ts.isSatisfiesExpression(bare)) bare = bare.expression;
      // Lowered on its own and then boxed whole, so the conversion is the key's outermost step (a getter's read can
      // come back as a ternary over its arms, each boxed by copy if they are converted one by one).
      const fresh = ts.isObjectLiteralExpression(bare) || ts.isArrayLiteralExpression(bare);
      const own = fresh ? null : this.lowerExpr(bare);
      const value = own === null ? this.lowerExprExpecting(bare, expected) : own.type.kind === "dyn" ? own : this.coerceToExpected(own, expected);
      // An adapting promise changes identity, while the Error boundary
      // snapshots mutable fields. Neither is a live collection reference.
      const copiesReference = (type: IrType): boolean =>
        (type.kind === "promise" && type.inner.kind !== "dyn") ||
        (type.kind === "object" && (RUNTIME_ERROR_CLASSES.has(type.className) || this.isSubclassOf(type.className, "%Error"))) ||
        (type.kind === "union" && (this.unions.get(type.unionId)?.arms.some(copiesReference) ?? false));
      // A stored value may take the copying conversion (a promise read back adapts, as any dyn read of one does);
      // a key may not, since the copy is another key.
      if (value.kind === "dynFrom" && copiesReference(value.value.type)) {
        if (role === "value") return value;
        this.noLowering("collection slot conversion requiring an Error snapshot or promise adapter", node,
          "use a collection with the original reference type; checked collection slots require identity-preserving conversions");
      }
      // Collections expose the stored reference again. Preserve records,
      // arrays and byte views rather than taking the ordinary dyn snapshot.
      const hasLiveReference = (type: IrType): boolean =>
        type.kind === "record" || type.kind === "array" || type.kind === "bytes" ||
        (type.kind === "union" && (this.unions.get(type.unionId)?.arms.some(hasLiveReference) ?? false));
      if (value.kind === "dynFrom" && hasLiveReference(value.value.type)) {
        return { ...value, liveRef: true };
      }
      return value;
    }
    let literal = node;
    while (ts.isParenthesizedExpression(literal)) literal = literal.expression;
    // Fresh literals have no previous outer identity to preserve. Build them
    // for their storage layout, just as ordinary contextual literals do.
    if (ts.isObjectLiteralExpression(literal) || ts.isArrayLiteralExpression(literal) ||
        isPrimitiveCollectionKey(expected, expected.kind === "union" ? this.unions.get(expected.unionId)?.arms : undefined)) {
      return this.lowerExprExpecting(node, expected);
    }
    let value = this.lowerExpr(node);
    // A key the checker narrowed to a sub-union of its storage union (a type guard or `!== null` check): the
    // arms the checker rules out strand and trap; the possible arms re-tag with their references intact.
    if (value.type.kind === "union" && expected.kind === "union" && !typeEquals(value.type, expected)) {
      const helper = this.narrowedRetagHelper(node, value.type.unionId, expected.unionId, value.loc);
      if (helper) value = { kind: "call", callee: helper, args: [value], type: expected, loc: value.loc };
    }
    const valueArms = value.type.kind === "union" ? this.unions.get(value.type.unionId)?.arms ?? [] : [value.type];
    // Primitive checks and reboxing preserve values, including tag-only
    // null/undefined keys. Identity restrictions apply only to references.
    if (valueArms.length > 0 && valueArms.every((arm) => isPrimitiveCollectionKey(arm))) {
      return this.coerceInto(node, value, expected);
    }
    // Assertions can perform their own conversion before slot coercion.
    // Inspect the assertion chain so a width copy cannot hide behind its
    // already-converted result type. Union-arm checks only unwrap a box.
    let asserted = literal;
    while (ts.isAsExpression(asserted) || ts.isTypeAssertion(asserted) || ts.isNonNullExpression(asserted) || ts.isParenthesizedExpression(asserted)) {
      if (ts.isAsExpression(asserted) || ts.isTypeAssertion(asserted)) {
        const from = this.mapTypeOf(this.typeOf(asserted.expression));
        const to = this.mapTypeOf(this.checker.getTypeFromTypeNode(asserted.type));
        if (from?.kind === "dyn" || from?.kind === "jsval" || (from?.kind === "record" && to?.kind === "record" && !typeEquals(from, to))) {
          this.noLowering("collection key assertion requiring a structural copy or dynamic conversion", asserted,
            "use the original reference with the same type as the collection key");
        }
      }
      asserted = asserted.expression;
    }
    const source = (value.type.kind === "union" ? this.unions.get(value.type.unionId)?.arms ?? [] : [value.type]).filter((type) => !isUnitType(type));
    const target = expected.kind === "union" ? this.unions.get(expected.unionId)?.arms ?? [] : [expected];
    const preservesIdentity = source.length > 0 && source.every((from) => target.some((to) =>
      typeEquals(from, to) || (from.kind === "object" && to.kind === "object" && this.isSubclassOf(from.className, to.className))));
    if (!preservesIdentity || value.kind === "dynCheck" || value.kind === "jsExit") {
      this.noLowering(`collection key conversion from '${this.fmt(value.type)}' to '${this.fmt(expected)}' requiring a structural copy or dynamic conversion`, node,
        "use the same reference type for the key and collection; copying a key would change its identity");
    }
    return this.coerceInto(node, value, expected);
  }

  /** Lower for a known destination, then apply ordinary value coercion.
   * Fresh arrays and records use the destination layout directly. */
  lowerExprExpecting(node: ts.Expression, expected: IrType | undefined): IrExpr {
    if (!expected || !tsUntyped() || isJsSourceFile(node.getSourceFile())) return this.lowerExprFor(node, expected);
    // An untyped destination takes the value itself, without the checks of the assertions around it.
    if (expected.kind === "dyn") while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) && !isConstAssertionTypeNode(node.type) || ts.isTypeAssertion(node)) node = node.expression;
    if (expected.kind === "dyn" || expected.kind === "void") return this.lowerExprFor(node, expected);
    // `lexer.tokenizer = <any>[]` for a map by name: an empty list that only gets named members.
    const map = expected.kind === "record" ? this.shapes.get(expected.shapeId) : undefined;
    if (map?.indexValue && map.fields.length === 0 && (ts.isAsExpression(node) || ts.isTypeAssertion(node))) {
      let list: ts.Expression = node;
      while (ts.isParenthesizedExpression(list) || ts.isAsExpression(list) || ts.isTypeAssertion(list)) list = list.expression;
      if (ts.isArrayLiteralExpression(list) && list.elements.length === 0) return { kind: "recordLit", fields: [], type: expected, loc: locOf(node) };
    }
    const chosen = this.eitherList(node, expected);
    if (chosen) return chosen;
    // A value the destination's type has no conversion for goes through its untyped value, which keeps the same object
    // wherever the two types have one layout.
    return retrying(this, node, () => this.lowerExprFor(node, expected), () => {
      const value = untypedValue(this, node);
      return value && this.coerceInto(node, value, expected);
    });
  }

  /** `this.around = config.around || this.auto` with lists of two types: each side becomes the destination's list by itself.
   * (The choice as one value would be a union of both lists, of which the destination is only one.) */
  private eitherList(node: ts.Expression, expected: IrType): IrExpr | null {
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    if (expected.kind !== "array" || !ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.BarBarToken && node.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) return null;
    const from = this.mapTypeOf(this.typeOf(node.left)), other = this.mapTypeOf(this.typeOf(node.right));
    const arms = from?.kind === "union" ? this.unions.get(from.unionId)?.arms ?? [] : [], list = arms.filter((arm) => !isUnitType(arm));
    if (list.length !== 1 || list[0]!.kind !== "array" || other?.kind !== "array" || typeEquals(list[0]!, other)) return null;
    const value = this.lowerExpr(node.left), loc = locOf(node);
    if (value.type.kind !== "union") return null;
    const tag = this.armTag(value.type.unionId, list[0]!);
    if (tag < 0) return null;
    const { unionId } = value.type, held = this.declareHiddenLocal("%either", value.type), read = varRef(held.id, value.type, loc);
    const then = this.coerceInto(node.left, { kind: "unionNarrow", unionId, tag, value: read, type: list[0]!, loc }, expected);
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: value, loc }], type: expected, loc,
      result: { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: read, type: BOOL, loc }, then, else_: this.lowerExprExpecting(node.right, expected), type: expected, loc } };
  }

  private lowerExprFor(node: ts.Expression, expected: IrType | undefined): IrExpr {
    // These wrappers do not change the value or its inferred type. Keep a
    // fresh literal visible to destination-directed construction. Assertions
    // retain their own checked conversion and must not be erased here.
    while (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression;
    if (expected && this.fsUrlPaths.has(node)) return this.coerceInto(node, lowerFsUrlPath(this, node), expected);
    if (expected) {
      if (ts.isConditionalExpression(node)) return lowerTernaryFenced(this, node, expected);
      const fresh = this.emptyCollectionFor(node, expected);
      if (fresh) return this.coerceInto(node, fresh, expected);
    }
    if (expected?.kind === "array") {
      let x: ts.Expression = node;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      // Fresh arrays are built for the actual destination, including
      // nested literals whose checker context names a wider recursive
      // union. Existing arrays still go through ordinary value coercion.
      if (ts.isArrayLiteralExpression(x)) {
        return this.coerceInto(node, this.lowerArrayLiteral(x, expected), expected);
      }
    }
    if (expected?.kind === "record") {
      let x = node;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      if (ts.isObjectLiteralExpression(x)) {
        return this.coerceInto(node, this.lowerObjectLiteral(x, expected), expected);
      }
    }
    if (expected?.kind === "union" && ts.isObjectLiteralExpression(node)) {
      const def = this.unions.get(expected.unionId);
      const tagField = def && this.unionTagField(def);
      if (def && tagField !== undefined) {
        const property = this.checker.getPropertyOfType(this.typeOf(node), tagField);
        if (property && !(property.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor))) {
          const values = literalValues(this.checker.getTypeOfSymbol(property));
          const arm = values && this.literalUnionArm(def.id, values);
          if (arm) return this.coerceInto(node, this.lowerObjectLiteral(node, arm), expected);
        }
      }
    }
    // An OBJECT LITERAL against a checked-dynamic slot in a JS file (the
    // getSupportInfo options argument — a dyn-ABI param), or against the
    // standard native option-bag types in TypeScript: the value's world IS the
    // checked-dynamic tree — build the dyn literal directly.
    if (expected?.kind === "dyn") {
      let x: ts.Expression = node;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      // A fresh dense array entering a checked slot has no typed aliases.
      // Construct its actual storage here so identity and WeakMap lifetime
      // belong to the array the program keeps, rather than a typed snapshot.
      if (ts.isArrayLiteralExpression(x) && x.elements.every((element) => !ts.isSpreadElement(element) && !ts.isOmittedExpression(element))) {
        return { kind: "dynArrLit", elems: x.elements.map((element) => this.lowerExprExpecting(element, DYN)), type: DYN, loc: locOf(x) };
      }
      const contextual = this.checker.getContextualType(x);
      const widened = contextual ? this.checker.getBaseTypeOfLiteralType(contextual) : undefined;
      const parts = widened?.isUnionType() ? ts.constituentTypes(widened) : widened ? [widened] : [];
      const builtinOption = (name: string): boolean => parts.some((part) => {
        const sym = part.getAliasSymbol() ?? part.getSymbol();
        return sym?.name === name && this.isStdlibSymbol(sym);
      });
      if (ts.isObjectLiteralExpression(x)) {
        if (isJsSourceFile(x.getSourceFile()) || builtinOption("RequestInit") || builtinOption("ErrorOptions") || builtinOption("SpawnOptions") ||
            !this.mapTypeOf(this.typeOf(x)) ||
            // An accessor stays an accessor only on an untyped object.
            tsUntyped() && x.properties.some(ts.isAccessor) ||
            // The value of an untyped variable (untyped-slots.ts), a Proxy's handler among them.
            tsUntyped() && ts.isVariableDeclaration(x.parent) && x.parent.initializer === x && isUntypedVariable(this, x.parent.name) ||
            // A spread literal handed to `any`: the record desugar fences conditional
            // and ordered spreads, but JavaScript composes them left to right onto a
            // fresh object, which is exactly the dyn literal.
            (contextual !== undefined && (contextual.flags & ts.TypeFlags.Any) !== 0 && x.properties.some((p) => ts.isSpreadAssignment(p))) ||
            // An empty literal handed to `any` (`this.items = {}` for a field typed any): a map its keys are added to
            // later, as JavaScript builds it. Its own closed shape (`{}`: no slots) would take every key as an expando,
            // about ten times slower than the dyn object a JavaScript file gets for the same line.
            (nativeDyn() && contextual !== undefined && (contextual.flags & ts.TypeFlags.Any) !== 0 && x.properties.length === 0)) {
          return lowerDynObjectLiteral(this, x);
        }
        // A TypeScript literal stored through a dyn reference (`bag.gltf = {}`,
        // `bag.gltf ??= {}` where `bag` is an index-signature object that maps
        // to dyn) is built for the checker's own destination, as JavaScript
        // would see it later: a contextual record type gives the literal that
        // record's slots (its absent optional members can be written later),
        // and a contextual object type that is itself dyn (an index-signature
        // bag, a shape of `unknown` members) gives an extensible dyn object
        // (new keys can be added later). Either way a
        // later member write through dyn finds somewhere to land; the
        // literal's own closed shape (`{}`: no slots) never could.
        if (nativeDyn() && contextual !== undefined && (contextual.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0) {
          const target = this.checker.getNonNullableType(contextual);
          if (!target.isUnionType() && (target.flags & ts.TypeFlags.Object) !== 0) {
            const mapped = this.mapTypeOf(target);
            if (mapped?.kind === "record" && !this.shapes.get(mapped.shapeId)?.tuple) {
              const literal = x, typed = (): IrExpr => this.coerceInto(node, this.lowerObjectLiteral(literal, mapped), DYN);
              // A literal without all the type's fields (`const made = <Full>{ id: 1 }`, the rest written later).
              return tsUntyped() ? retrying(this, literal, typed, () => lowerDynObjectLiteral(this, literal)) : typed();
            }
            if (mapped?.kind === "dyn") {
              return lowerDynObjectLiteral(this, x);
            }
          }
        }
      }
    }
    // A fresh array can use the unique array-family destination inside a
    // union too. In nullable recursive fields the checker can report the
    // whole union as context: an identity lift of that context does not
    // mean the literal's independently inferred element layout fits.
    // Construct the elements for the selected arm before wrapping it.
    // When several array arms fit a fresh literal, any complete element
    // layout is valid: the new array has no existing aliases to preserve.
    if (expected?.kind === "union") {
      let x: ts.Expression = node;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      if (ts.isArrayLiteralExpression(x)) {
        // Elements beyond bare null/undefined literals can never live in
        // a unit-only-element array — a checker type that degraded to one
        // (`[]`-flavored inference over a populated literal) carries no
        // element information.
        const nonUnitElems = x.elements.some(
          (el) =>
            !ts.isOmittedExpression(el) &&
            el.kind !== ts.SyntaxKind.NullKeyword &&
            !(ts.isIdentifier(el) && el.text === "undefined"),
        );
        const def = this.unions.get(expected.unionId);
        const arms = (def?.arms ?? []).filter(
          (a) =>
            (a.kind === "array" && !(nonUnitElems && this.unitOnlyElem(a.elem))) ||
            (a.kind === "record" &&
              !!this.shapes.get(a.shapeId)?.tuple &&
              this.shapes.get(a.shapeId)!.fields.length === x.elements.length &&
              !x.elements.some(ts.isSpreadElement)),
        );
        let arm = arms.length === 1 ? arms[0] : undefined;
        if (!arm && arms.length > 1 && x.elements.length > 0 &&
            x.elements.every((el) => !ts.isSpreadElement(el) && !ts.isOmittedExpression(el))) {
          const ownType = this.mapTypeOf(this.typeOf(x));
          arm = arms.find((candidate) => ownType !== null && typeEquals(candidate, ownType));
          if (!arm) {
            const elements = x.elements.map((el) => tryLowerExpression(this, el));
            arm = arms.find((candidate) => candidate.kind === "array" &&
              elements.every((element) => element !== null && this.widthLiftPlan(element.type, candidate.elem) !== null));
          }
        }
        if (arm) {
          const built = this.lowerArrayLiteral(x, arm as IrType & { kind: "array" } | (IrType & { kind: "record" }));
          return this.coerceInto(node, built, expected);
        }
      }
    }
    let e = this.lowerExpr(node);
    if (expected?.kind === "union" && this.armTag(expected.unionId, UNDEFINED_T) >= 0 || expected?.kind === "dyn" && isJsSourceFile(node.getSourceFile())) {
      // A destination that accepts undefined must retain an unchecked
      // read's storage value even when the checker still calls it present.
      e = this.runtimeOptionalSourceValue(node, e) ?? e;
    }
    return expected ? this.coerceInto(node, e, expected) : e;
  }

  /** An unannotated empty collection has no existing elements or aliases
   * that constrain its layout. An explicit type argument still wins. */
  emptyCollectionFor(node: ts.Expression, expected: IrType): IrExpr | null {
    let value = node;
    while (ts.isParenthesizedExpression(value)) value = value.expression;
    if (!ts.isNewExpression(value) || !ts.isIdentifier(value.expression) || (value.typeArguments?.length ?? 0) !== 0) return null;
    // experimentalTsUntyped: `let list: [] | undefined = JSON.parse(text); this.names = new Set(list || [])`. The checker sees
    // a set of never, and the list has the destination's elements.
    const given = value.arguments?.length === 1 && expected.kind === "set" && tsUntyped() && value.expression.text === "Set" ? value.arguments[0]! : null;
    if ((value.arguments?.length ?? 0) !== 0 && !given) return null;
    const symbol = this.resolveValueSymbol(value.expression);
    if (!symbol || !this.isStdlibSymbol(symbol)) return null;
    if (given && expected.kind === "set") {
      const elem = this.checker.getTypeArguments(this.typeOf(value) as ts.TypeReference)[0];
      if (!elem || (elem.flags & ts.TypeFlags.Never) === 0) return null;
      const list = untypedValue(this, given), seed = list && this.coerceToExpected(list, { kind: "array", elem: expected.elem });
      return seed ? { kind: "setNew", seed, type: expected, loc: locOf(value) } : null;
    }
    const kind = symbol.name === "Map" ? "map" : symbol.name === "Set" ? "set" : null;
    if (!kind) return null;
    const arms = expected.kind === "union" ? this.unions.get(expected.unionId)?.arms ?? [] : [expected];
    const candidates = arms.filter((arm) => arm.kind === kind);
    if (candidates.length !== 1) return null;
    const type = candidates[0]!;
    return type.kind === "map" ? { kind: "mapNew", type, loc: locOf(value) }
      : type.kind === "set" ? { kind: "setNew", type, loc: locOf(value) } : null;
  }

  /** A value flowing into an index-signature VALUE slot (an overflow
   * literal entry, a dynamic-keyed record write). dyn slots (`unknown`
   * signatures — ModelPricing's) take a dyn conversion: dyn values pass
   * through, JSON-safe static values convert with dynFrom (a deep copy —
   * the jsMarshal aliasing stance), everything else keeps the dyn-boundary
   * fence. Typed slots ride the ordinary coercion path (union slots wrap
   * arm values, exactness enforced). */
  intoIndexValueSlot(value: IrExpr, indexValue: IrType, node: ts.Node): IrExpr {
    if (indexValue.kind !== "dyn") return this.coerceInto(node, value, indexValue);
    if (value.type.kind === "dyn") return value;
    // Bare `undefined`/`null` literals store the dyn unit values (JS keeps
    // the key; JSON.stringify drops an undefined-valued one, like Node).
    if (value.kind === "unitLit") {
      return { kind: "dynFrom", value, type: DYN, loc: value.loc };
    }
    // An ISLAND ('any') value: the by-reference jsval→dyn wrap — the same
    // edge coerceToExpected converts (dyn slots accept engine values).
    if (value.type.kind === "jsval") {
      return { kind: "dynFromJsval", value, type: DYN, loc: value.loc };
    }
    if (!this.dynConvertible(value.type)) {
      this.unsupported(
        "SC1100",
        node,
        `storing '${this.fmt(value.type)}' values under an 'unknown'-valued index signature (only numbers, strings, booleans, and JSON-safe records/arrays/unions convert)`,
      );
    }
    return this.dynFromValue(value, value.loc);
  }

  /** IR-level `t | undefined` through the shared canonicalizer — the
   * declared result type of an index-signature read under
   * noUncheckedIndexedAccess. Null when the type cannot take the arm. */
  withUndefinedArmOf(t: IrType): IrType | null {
    if (t.kind !== "union") return withUndefinedArmCanonical(t, this.unions);
    const cached = this.addedUndefinedArms.get(t.unionId);
    if (cached && cached.unions === this.unions.revision) return cached.type;
    // As with removing undefined, repeated optional-read propagation can
    // reuse the exact union transformation until a recursive contract closes.
    // An unknown id is not cached: a later interning can create it.
    if (!this.unions.get(t.unionId)) return null;
    const type = withUndefinedArmCanonical(t, this.unions);
    this.addedUndefinedArms.set(t.unionId, { type, unions: this.unions.revision });
    return type;
  }

  /** True when a static type converts to a dyn value (the dynFrom
   * walker's domain): JSON-safe, bytes<u8> (Uint8Array/Buffer — the checked-dynamic tree's
   * bytes kind, payload copied; stdin chunks into unknown-typed helpers),
   * an undefined-armed union whose other arms are JSON-safe — the
   * undefined arm becomes the undefined dyn singleton — or a BOXABLE
   * function type (the checked-dynamic function boundary: the closure
   * crosses as the checked-dynamic tree's callable kind, identity preserved). */
  /** A compiled class instance with a `[Symbol.iterator]` method (any declared shape): the native object model iterates it through the checked
   * iterator protocol once it enters dyn as itself. */
  isIterableObject(t: IrType): boolean {
    if (t.kind !== "object" || !browserTarget() || !nativeDyn()) return false;
    const info = this.classes.get(t.className);
    return info !== undefined && this.findMethodOn(info, "sym:iterator") !== undefined;
  }

  dynConvertible(t: IrType): boolean {
    return this.dynPredicate("holdable", t);
  }

  /** canDynCheckTo over the module's tables, memoized like dynConvertible. */
  canDynCheckToMemo(t: IrType): boolean {
    return this.dynPredicate("checkable", t);
  }

  private dynPredicate(kind: "holdable" | "checkable", t: IrType): boolean {
    const revision = `${this.shapes.revision}:${this.unions.revision}`;
    if (revision !== this.dynPredicatesRevision) {
      this.dynPredicates.clear();
      this.dynPredicatesRevision = revision;
    }
    const key = `${kind}:${typeKey(t)}`;
    let result = this.dynPredicates.get(key);
    if (result === undefined) {
      const getRecord = (id: string) => this.shapes.get(id), getUnion = (id: string) => this.unions.get(id);
      result = kind === "holdable" ? dynHoldable(t, getRecord, getUnion) : canDynCheckTo(t, getRecord, getUnion);
      this.dynPredicates.set(key, result);
    }
    return result;
  }

  /** The value of a `return` statement. In an async function `return p`
   * where p is a promise flattens (JS: the returned promise's settlement
   * becomes the async function's result), so it lowers exactly as
   * `return await p` — the awaitExpr parks the fiber and re-throws
   * rejections, which IS the flattening. Everything else flows into the
   * function's return slot through the usual coercion path. */
  /** The value of `return <expr>` against the context's declared return —
   * or NULL for a bare return: `return undefined`/`return null` in a
   * void-returning function (`{ bar() { return undefined } }`, inferred
   * `() => null` shapes whose return maps to void) hands the caller JS's
   * undefined, which the void slot drops. Units are pure literals, so
   * nothing evaluates; unit-typed non-literals keep the fences. */
  lowerReturnValue(node: ts.Expression): IrExpr | null {
    const expected = this.ctx.returnType;
    // A return slot supplies the same construction layout as an argument
    // or initializer. In particular, contextual callbacks can return fresh
    // arrays of recursive unions and nullable, unannotated collections.
    // Async returns still resolve a promise before converting its payload.
    if (expected.kind === "bool" && tsUntyped() && this.answersTruth(node)) return this.lowerCondition(node);
    if (!this.ctx.isAsync && expected.kind !== "void") return this.lowerExprExpecting(node, expected);
    // Fresh JS objects returned through a checked-native ABI use that
    // storage directly, just like arguments and variable initializers.
    // Contextual types (such as Proxy descriptors' symbol-valued fields)
    // must not force an intermediate record with incompatible field slots.
    let literal = node;
    while (ts.isParenthesizedExpression(literal)) literal = literal.expression;
    if (expected.kind === "dyn" && isJsSourceFile(node.getSourceFile()) && ts.isObjectLiteralExpression(literal)) {
      return this.lowerExprExpecting(node, expected);
    }
    const e = this.lowerExpr(node);
    if (expected.kind === "void" && e.kind === "unitLit") return null;
    if (this.ctx.isAsync && e.type.kind === "promise" && expected.kind !== "promise") {
      const awaited: IrExpr = { kind: "awaitExpr", value: e, type: e.type.inner, loc: e.loc };
      return this.coerceInto(node, awaited, expected);
    }
    // A page promise returned from an async function is adopted, as JS does
    // (`return blob.text()`): bridged and awaited like `await` (lower-exprs),
    // then its settled value converts into the declared slot.
    if (this.ctx.isAsync && e.type.kind === "jsval" && expected.kind !== "promise" && this.isThenableType(this.typeOf(node))) {
      const mapped = this.mapTypeOf(this.typeOf(node));
      const inner: IrType = mapped?.kind === "promise" && mapped.inner.kind === "void" ? VOID : JSVAL;
      const awaited: IrExpr = { kind: "awaitExpr", value: { kind: "jsBridgePromise", value: e, type: { kind: "promise", inner }, loc: e.loc }, type: inner, loc: e.loc };
      return inner.kind === "void" ? awaited : this.coerceInto(node, awaited, expected);
    }
    // The same for a checked-dynamic value the checker types as a thenable
    // (a page global's promise read through globalThis): awaited like `await v`.
    if (this.ctx.isAsync && e.type.kind === "dyn" && expected.kind !== "promise" && expected.kind !== "dyn" && this.isThenableType(this.typeOf(node))) {
      const awaited: IrExpr = { kind: "libCall", fn: "async.awaitDyn", args: [e], type: DYN, loc: e.loc };
      return this.coerceInto(node, awaited, expected);
    }
    if (this.ctx.isAsync && expected.kind !== "promise" && this.adoptsThenable(e.type, node)) {
      return this.coerceInto(node, { kind: "libCall", fn: "async.awaitDyn", args: [this.coerceToExpected(e, DYN)], type: DYN, loc: e.loc }, expected);
    }
    const adopted = expected.kind !== "promise" ? this.adoptReturnedUnion(e) : null;
    if (adopted) return this.coerceInto(node, adopted, expected);
    return this.coerceInto(node, e, expected);
  }

  /** experimentalTsUntyped: `return thing && thing.ready`, declared boolean. The value can be another than the types say
   * (undefined, null, "", an object): the function answers whether it is true. */
  private answersTruth(node: ts.Expression): boolean {
    let value = node;
    while (ts.isParenthesizedExpression(value)) value = value.expression;
    if (isAssertingCall(this, value)) return true;
    return ts.isBinaryExpression(value) && (value.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || value.operatorToken.kind === ts.SyntaxKind.BarBarToken) &&
      !isJsSourceFile(node.getSourceFile()) && [this.typeOf(value)].flatMap((type) => type.isUnionType() ? ts.constituentTypes(type) : [type]).every((part) => (part.flags & ts.TypeFlags.BooleanLike) !== 0);
  }

  /** A compiled object with a `then` of its own, where the runtime adopts thenables (native any on the native page lane). */
  adoptsThenable(type: IrType, node: ts.Node): boolean {
    return (type.kind === "object" || type.kind === "record") && browserTarget() && llvmLaneTarget() && nativeAnyEnabled() && this.dynConvertible(type) && this.isThenableType(this.typeOf(node));
  }

  /** `return v` in an async function where v's type is a union with a promise arm (a `Promise<void> | undefined`
   * module binding narrowed only by the checker): JS resolves the function's promise WITH v, adopting it when it is a
   * thenable, so v is awaited through its dyn form (async.awaitDyn: a promise is awaited, any other value resolves as
   * itself). Null for anything else. */
  adoptReturnedUnion(e: IrExpr): IrExpr | null {
    if (!this.ctx.isAsync || e.type.kind !== "union") return null;
    const arms = this.unions.get(e.type.unionId)?.arms ?? [];
    if (!arms.some((arm) => arm.kind === "promise") || !this.dynConvertible(e.type)) return null;
    return { kind: "libCall", fn: "async.awaitDyn", args: [{ kind: "dynFrom", value: e, type: DYN, loc: e.loc }], type: DYN, loc: e.loc };
  }

  /** A checker type with a callable `then` (Promise, PromiseLike, a thenable). */
  isThenableType(type: ts.Type): boolean {
    const parts = type.isUnionType() ? ts.constituentTypes(type) : [type];
    return parts.length > 0 && parts.every((part) => {
      const then = this.checker.getPropertyOfType(part, "then");
      return !!then && this.checker.getCallSignatures(this.checker.getTypeOfSymbol(then)).length > 0;
    });
  }

  /** `return <expr>` lowered as a STATEMENT against the declared return.
   * Void-returning contexts get the JS drop: a contextually void-typed
   * function may return a value (`fv = function() { return 0; }` into a
   * `() => void` slot) — the expression evaluates for its effects, the
   * caller never sees a value, so the return goes out bare. Async
   * void-inner returns still resolve a returned promise first. */
  lowerReturnStmt(node: ts.Expression, loc: SrcLoc): IrStmt {
    const expected = this.ctx.returnType;
    if (expected.kind === "void") {
      let e = this.lowerExpr(node);
      if (this.ctx.isAsync && e.type.kind === "promise") {
        e = { kind: "awaitExpr", value: e, type: e.type.inner, loc: e.loc };
      } else if (this.ctx.isAsync && e.type.kind === "jsval" && this.isThenableType(this.typeOf(node))) {
        // The thenables lowerReturnValue adopts, adopted here too: JS resolves an async function's promise with the returned
        // thenable also where its result is void (VS Code's `return cancelablePromise` in AsyncDataTree.doRefreshSubTree, whose
        // caller awaits the refresh before it renders). A page promise is bridged and awaited.
        e = { kind: "awaitExpr", value: { kind: "jsBridgePromise", value: e, type: { kind: "promise", inner: VOID }, loc: e.loc }, type: VOID, loc: e.loc };
      } else if (this.ctx.isAsync && (e.type.kind === "dyn" && this.isThenableType(this.typeOf(node)) || this.adoptsThenable(e.type, node))) {
        // An untyped thenable, or an instance of a class with `then` (CancelablePromise), is awaited through its dyn form.
        e = { kind: "libCall", fn: "async.awaitDyn", args: [this.coerceToExpected(e, DYN)], type: DYN, loc: e.loc };
      }
      e = this.adoptReturnedUnion(e) ?? e;
      if (e.kind === "unitLit") return { kind: "return", value: null, loc };
      if (e.type.kind === "void") return { kind: "return", value: e, loc };
      return {
        kind: "block",
        body: [
          { kind: "exprStmt", expr: e, loc },
          { kind: "return", value: null, loc },
        ],
        loc,
      };
    }
    // `return fail("…")` through a call typed `never`: the call is the exit (it
    // throws or never comes back), so it evaluates as a statement; the throw
    // after it is unreachable and only gives the block its exit.
    let bare: ts.Expression = node;
    while (ts.isParenthesizedExpression(bare)) bare = bare.expression;
    if (ts.isCallExpression(bare) && (this.typeOf(bare).flags & ts.TypeFlags.Never) !== 0) {
      const call = this.lowerExpr(bare);
      if (call.type.kind === "void") {
        return {
          kind: "block",
          body: [
            { kind: "exprStmt", expr: call, loc },
            { kind: "throw", value: { kind: "libCall", fn: "error.new", args: [{ kind: "strLit", value: "unreachable: a never-returning call returned", type: STRING, loc }], type: { kind: "object", className: "%TypeError" }, loc }, loc },
          ],
          loc,
        };
      }
    }
    // An async function's `return c ? p : v` with a promise on one side and a plain value on the other: JavaScript
    // adopts whichever it returns, but the two together (`Promise<T> | T`) have no compiled union. Each side returns on
    // its own, as `if (c) return p; else return v;` does.
    if (this.ctx.isAsync && ts.isConditionalExpression(bare) && this.mixesThenable(this.typeOf(bare))) {
      return {
        kind: "if", cond: this.lowerCondition(bare.condition),
        then: [this.lowerReturnStmt(bare.whenTrue, loc)], else_: [this.lowerReturnStmt(bare.whenFalse, loc)], loc,
      };
    }
    return { kind: "return", value: this.lowerReturnValue(node), loc };
  }

  /** A union some of whose constituents are thenable (isThenableType) and some not. */
  mixesThenable(type: ts.Type): boolean {
    if (!type.isUnionType()) return false;
    const thenable = ts.constituentTypes(type).map((part) => this.isThenableType(part));
    return thenable.includes(true) && thenable.includes(false);
  }

  maybeNarrow(expr: IrExpr, node: ts.Node): IrExpr {
    return maybeNarrow(this, expr, node);
  }

  lowerUnitComparison(left: IrExpr,
    right: IrExpr,
    negated: boolean,
    loc: SrcLoc,): IrExpr | null {
    return lowerUnitComparison(this, left, right, negated, loc);
  }

  lowerNullishCoalesce(expr: ts.BinaryExpression, loc: SrcLoc): IrExpr {
    return lowerNullishCoalesce(this, expr, loc);
  }

  lowerOptionalChain(expr: ts.CallExpression | ts.PropertyAccessExpression | ts.ElementAccessExpression,): IrExpr {
    return lowerOptionalChain(this, expr);
  }

  finishOptionalChain(expr: ts.Expression,
    id: string,
    receiver: IrExpr,
    body: IrExpr,
    loc: SrcLoc,): IrExpr {
    return finishOptionalChain(this, expr, id, receiver, body, loc);
  }

  /* ── functions ────────────────────────────────────────────────────── */

  /** The union without `t`'s undefined arm (unchanged when there is none, or
   * when `t` isn't a union). The body-facing type of a defaulted parameter:
   * tsc types uses of `x: string | undefined = "hi"` as plain `string` inside
   * the body — the default removes exactly the undefined possibility. */
  stripUndefinedArm(t: IrType): IrType {
    if (t.kind !== "union") return t;
    const cached = this.strippedUndefinedArms.get(t.unionId);
    if (cached && cached.unions === this.unions.revision) return cached.type;
    const def = this.unions.get(t.unionId);
    if (!def || this.armTag(t.unionId, UNDEFINED_T) < 0) return t;
    const rest = def.arms.filter((a): boolean => a.kind !== "undefinedT");
    // Removing an arm keeps canonical (typeKey-sorted) order.
    const type: IrType = rest.length === 1 ? rest[0]! : { kind: "union", unionId: this.unions.transform(def, rest) };
    this.strippedUndefinedArms.set(t.unionId, { type, unions: this.unions.revision });
    return type;
  }

  /** The interned `T | undefined` union over a non-union arm type — the ABI
   * type of a defaulted parameter, and the result type of lookups that may
   * miss (process.env reads). "undefined" sorts last among all arm typeKeys,
   * so the sorted pair is always [t, undefined]. */
  withUndefinedArm(t: IrType): IrType {
    const arms = sortArms([t, UNDEFINED_T]);
    return { kind: "union", unionId: this.unions.intern(arms) };
  }

  paramShape(param: ts.ParameterDeclaration): ParamShape {
    return paramShape(this, param);
  }

  checkDefaultParamBodyType(param: ts.ParameterDeclaration, bodyType: IrType): void {
    return checkDefaultParamBodyType(this, param, bodyType);
  }

  paramShapes(params: readonly ts.ParameterDeclaration[]): ParamShape[] {
    return paramShapes(this, params);
  }

  completeArgs(argNodes: readonly ts.Expression[],
    shapes: readonly ParamShape[],
    loc: SrcLoc,
    blame: ts.Node,): IrExpr[] {
    return completeArgs(this, argNodes, shapes, loc, blame);
  }

  wrappedUndefined(type: IrType, loc: SrcLoc): IrExpr | null {
    return wrappedUndefined(this, type, loc);
  }

  /** The entry value of a binding JS initializes to `undefined` (an
   * initializer-less declaration, a hoisted `var` before its statement):
   * undefined-armed unions hold the interned undefined arm, and 'any'
   * slots hold the ENGINE's undefined — tsc's definite-assignment
   * analysis never guards `any` reads, so a jsval slot IS readable before
   * any assignment and must never stay a C-level NULL (a validated exit
   * or engine op on NULL is memory-unsafe, not a TypeError). Null for
   * every other type: tsc rejects their pre-assignment reads. */
  unassignedSlotInit(type: IrType, loc: SrcLoc): IrExpr | null {
    // A checked-dynamic (`unknown` / `any`) slot holds the dyn undefined: an omitted trailing parameter of that type is exactly it.
    if (type.kind === "dyn" && nativeDyn()) return dynUndefinedExpr(loc);
    if (type.kind === "jsval") {
      return { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc };
    }
    return this.wrappedUndefined(type, loc);
  }

  undefinedArgFor(type: IrType, loc: SrcLoc, blame: ts.Node): IrExpr {
    return undefinedArgFor(this, type, loc, blame);
  }

  requireExactArityValue(blame: ts.Node,
    contextual: ts.Node | null,
    shapes: readonly ParamShape[],
    funcType: IrType,): void {
    return requireExactArityValue(this, blame, contextual, shapes, funcType);
  }

  bodyReturnType(isAsync: boolean, declared: IrType): IrType {
    return bodyReturnType(this, isAsync, declared);
  }
  genBodyReturnType(declared: IrType): IrType {
    return declared.kind === "generator" ? declared.retT : declared;
  }

  declaredReturnType(decl: ts.SignatureDeclaration, blame: ts.Node): IrType {
    return declaredReturnType(this, decl, blame);
  }

  /** Runs one declaration's collection with diagnostics captured: on
   * poison, they DEFER under the declaration's symbol instead of failing
   * the build — an unreached broken declaration costs nothing; the first
   * reference flushes them (flushDeferred). A declaration with no name
   * symbol reports eagerly (nothing could ever reference it). */
  collectDeferring(symbolOf: () => ts.Symbol | undefined, collect: () => void): ts.Symbol | null {
    const sink: ScrDiagnostic[] = [];
    const previousSink = this.diagSink;
    this.diagSink = sink;
    try {
      collect();
      return null;
    } catch (e) {
      this.diagSink = previousSink;
      const symbol = (() => {
        // symbolOf queries the checker too — a second panic must not
        // escape the fence that is handling the first.
        try {
          return symbolOf() ?? null;
        } catch {
          return null;
        }
      })();
      // An upstream tsgo panic reached through this declaration's queries
      // (the 1e999 JSON-marshal signature crossed collectSignature): the
      // declaration poisons under a source-anchored diagnostic, deferred
      // like any collection fence — never a crashed CLI.
      if (isCheckerPanic(e)) {
        const decl = symbol ? this.checker.declarationsOf(symbol)[0] : undefined;
        sink.push(checkerPanicDiag(
          e.message.split("\n", 1)[0]!,
          decl ? locOf(decl) : { file: this.entry.fileName, start: 0, end: 0 },
        ));
      } else if (!(e instanceof PoisonError)) {
        throw e;
      }
      if (!symbol) {
        for (const d of sink) this.pushDiag(d);
        return null;
      }
      // SCRIPTC_DEBUG_BLOCKED=1: why a declaration was refused, also when only its uses are reported later.
      if (process.env["SCRIPTC_DEBUG_BLOCKED"]) console.error(`BLOCKED ${symbol.name} ${this.checker.declarationsOf(symbol)[0]?.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${sink.map((d) => `${d.code} ${d.message.slice(0, 300)}`).join(" / ")}`);
      const list = this.deferredDiags.get(symbol) ?? [];
      list.push(...sink);
      this.deferredDiags.set(symbol, list);
      return symbol;
    } finally {
      this.diagSink = previousSink;
    }
  }

  /** Pushes a symbol's deferred collection diagnostics: lowering resolved
   * a reference to it, so the declaration is part of what the entry runs.
   * The reference site then proceeds exactly as before (its own rejection
   * may follow) — reached-but-broken declarations report the same set of
   * diagnostics the eager collector historically produced. */
  flushDeferred(symbol: ts.Symbol): void {
    if (this.collecting) return;
    const diags = this.deferredDiags.get(symbol);
    if (!diags) return;
    this.deferredDiags.delete(symbol);
    if (this.alreadyFlushed.has(symbol)) return; // the emit pass reported these
    this.flushedSymbols.add(symbol);
    this.flushLog.push([symbol, diags]);
    for (const d of diags) this.pushDiag(d);
  }

  /** The declarations flushed so far, with their diagnostics; a retry whose fallback worked takes its own back. */
  private readonly flushLog: [ts.Symbol, ScrDiagnostic[]][] = [];
  get flushMark(): number { return this.flushLog.length; }
  unflushSince(mark: number): void {
    for (const [symbol, diags] of this.flushLog.splice(mark)) {
      this.flushedSymbols.delete(symbol);
      this.deferredDiags.set(symbol, diags);
    }
  }

  flushDeferredClass(className: string): void {
    const symbol = this.deferredClassByName.get(className);
    if (symbol) this.flushDeferred(symbol);
  }

  /** An operation on an instance of a class whose declaration was refused: that refusal is reported, then this one. */
  refuseRejectedClass(node: ts.Node, what: string, type: IrType & { kind: "object" }): never {
    this.flushDeferredClass(type.className);
    return this.unsupported("SC1090", node, `${what} an instance of '${this.fmt(type)}', whose class declaration was refused (see its own diagnostic)`);
  }

  collectSignature(decl: ts.FunctionDeclaration): void {
    return collectSignature(this, decl);
  }

  collectSignatureInner(decl: ts.FunctionDeclaration): void {
    return collectSignatureInner(this, decl);
  }

  /* ── generic functions (monomorphization) ─────────────────────────── */

  collectGenericSignature(decl: ts.FunctionDeclaration): void {
    return collectGenericSignature(this, decl);
  }

  genericFnOf(ident: ts.Identifier): GenericFnInfo | null {
    return genericFnOf(this, ident);
  }

  lowerGenericCall(expr: ts.CallExpression, info: GenericFnInfo): IrExpr {
    return lowerGenericCall(this, expr, info);
  }

  lowerGenericFnValue(ref: ts.Expression, info: GenericFnInfo): IrExpr {
    return lowerGenericFnValue(this, ref, info);
  }

  inferTypeParamBindings(expr: ts.CallExpression,
    info: GenericFnInfo,
    rsig: ts.Signature,
    tsBindings?: Map<ts.Symbol, ts.Type>,): Map<ts.Symbol, IrType> {
    return inferTypeParamBindings(this, expr, info, rsig, tsBindings);
  }

  lowerGenericInstance(info: GenericFnInfo, inst: GenericInstance): IrFunction {
    const prev = this.currentGenericInstance;
    this.currentGenericInstance = inst;
    try {
      return lowerGenericInstance(this, info, inst);
    } finally {
      this.currentGenericInstance = prev;
    }
  }

  /* ── classes ──────────────────────────────────────────────────────── */

  /** Checker work class SHAPE collection performs inside otherwise
   * deferred JavaScript bodies. Constructor assignments declare fields,
   * so collection asks for each `this.x` symbol and RHS type even when the
   * constructor is unreachable. Keep that mandatory work batched without
   * sweeping unrelated dead method bodies. */
  private prefetchClassCollection(decls: readonly ts.ClassLikeDeclaration[]): void {
    const defaultTypeNodes: ts.Node[] = [];
    const typeNodes: ts.Node[] = [];
    const symbolRoots: ts.Node[] = [];
    for (const decl of decls) {
      for (const member of decl.members) {
        if (
          (ts.isConstructorDeclaration(member) ||
            ts.isMethodDeclaration(member) ||
            ts.isGetAccessor(member) ||
            ts.isSetAccessor(member)) &&
          (!ts.isMethodDeclaration(member) || member.typeParameters === undefined)
        ) {
          for (const param of member.parameters) {
            if (param.initializer) defaultTypeNodes.push(param.initializer);
          }
        }
      }
      if (!isJsSourceFile(decl.getSourceFile())) continue;
      for (const member of decl.members) {
        if (ts.isConstructorDeclaration(member)) {
          for (const param of member.parameters) {
            if (param.initializer) typeNodes.push(param.initializer);
          }
          for (const stmt of member.body?.statements ?? []) {
            if (!ts.isExpressionStatement(stmt) || !ts.isBinaryExpression(stmt.expression)) continue;
            if (stmt.expression.operatorToken.kind !== ts.SyntaxKind.EqualsToken) continue;
            const lhs = stmt.expression.left;
            if (
              (ts.isPropertyAccessExpression(lhs) || ts.isElementAccessExpression(lhs)) &&
              lhs.expression.kind === ts.SyntaxKind.ThisKeyword
            ) {
              symbolRoots.push(lhs);
              // Field inference normally uses the symbol's type, but its
              // panic/undefined fallback asks for the assignment node too.
              typeNodes.push(lhs, stmt.expression.right);
            }
          }
          continue;
        }
        if (
          ts.isMethodDeclaration(member) ||
          ts.isGetAccessor(member) ||
          ts.isSetAccessor(member)
        ) {
          for (const param of member.parameters) {
            if (param.initializer) typeNodes.push(param.initializer);
          }
          // npm-static implicit-any classification resolves body parameter
          // references while collecting the method's shape.
          if (implicitMonoFile(decl.getSourceFile()) && member.body) {
            symbolRoots.push(member.body);
          }
        }
      }
    }
    if (defaultTypeNodes.length > 0) {
      this.checker.prefetchCollectionTypes(defaultTypeNodes);
    }
    if (typeNodes.length > 0 || symbolRoots.length > 0) {
      this.checker.prefetchClassCollection(typeNodes, symbolRoots);
    }
  }

  collectClassShape(decl: ts.ClassDeclaration): void {
    return collectClassShape(this, decl);
  }

  collectClassShapeInner(decl: ts.ClassLikeDeclaration, jsNameOverride?: string,
    inst?: { family: ClassInfo; name: string; bindings: Map<ts.Symbol, IrType>; typeArgsText: string; ordinal: number },
    mixin?: { base: ClassInfo; name: string; call: ts.CallExpression; bindings: Map<ts.Symbol, IrType>; context: string; ordinal: number },): void {
    // Late class expressions and mixin/generic instances do not participate
    // in emitReachable's initial declaration wave. Prime their mandatory
    // shape queries at the collection boundary; initial declarations are
    // already warm and this is memo-free.
    this.prefetchClassCollection([decl]);
    return withErasedMethodParams(this, decl, () => collectClassShapeInner(this, decl, jsNameOverride, inst, mixin));
  }

  lowerClassExpressionInfo(expr: ts.ClassLikeDeclaration): ClassInfo {
    return lowerClassExpressionInfo(this, expr);
  }

  lowerClassExpression(expr: ts.ClassLikeDeclaration): IrExpr {
    return lowerClassExpression(this, expr);
  }

  /* ── the class graph (single inheritance) ─────────────────────────── */

  findMethodOn(info: ClassInfo | null,
    name: string,): { declarer: ClassInfo; sig: ClassMethodSignature } | null {
    return findMethodOn(this, info, name);
  }

  isSubclassOf(sub: string, sup: string): boolean {
    return isSubclassOf(this, sub, sup);
  }

  inHierarchy(info: ClassInfo): boolean {
    return inHierarchy(this, info);
  }

  /** Every module unit this lowering knew (IrModule.objectUnits): what a seed's module declared. */
  private objectUnitNames: string[] = [];
  /** The class dispatch state of the lowering in progress (objectDispatchState reads it). */
  private objectDispatch: ClassDynamicDispatch | null = null;
  /** A library graph (extra roots, not a page module): async_free, so no event-loop unit may link in (SC4005). */
  asyncFreeGraph = false;
  /** IrModule.objectDispatch: what this lowering's program-dependent dispatchers enumerate. */
  private objectDispatchState(): Record<string, string[]> {
    const state = this.objectDispatch ? dispatchStateNames(this.objectDispatch) : {};
    if (this.constructedClasses) state["constructedClasses"] = [...this.constructedClasses].sort();
    return state;
  }

  /** IrModule.objectSource/objectProgram/objectFiles: digests of the text this lowering read. */
  private objectRevision(): { objectSource: string; objectProgram: string; objectFiles: Record<string, string>; objectSources: Record<string, string>; objectReads: Record<string, string[]> } {
    const program = createHash("sha256"), objectFiles: Record<string, string> = {}, objectSources: Record<string, string> = {};
    const files = [...this.program.getSourceFiles()].sort((a, b) => (a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0));
    for (const sf of files) {
      program.update(sf.fileName).update("\0").update(sf.text).update("\0");
      const digest = createHash("sha256").update(sf.text).digest("hex");
      objectSources[sf.fileName] = digest;
      if (this.fileTag.get(sf)?.startsWith("%m")) objectFiles[sf.fileName] = digest;
    }
    // Read sets: each owned module's transitive closure over every module it names (static, type-only, re-export,
    // import()), as resolved for lowering. What a module's object consumed from other modules (types, constants,
    // inferred types, generic bodies) can only come from these.
    const owned = this.objectUnit?.mode === "program" ? files.filter((sf) => this.fileTag.get(sf)?.startsWith("%m")) : [this.ownModule()];
    const objectReads: Record<string, string[]> = {};
    for (const sf of owned) objectReads[sf.fileName] = [...this.readClosure(sf)].map((f) => f.fileName).sort();
    return { objectSource: createHash("sha256").update(this.ownModule().text).digest("hex"), objectProgram: program.digest("hex"), objectFiles, objectSources, objectReads };
  }

  private readonly readEdges = new Map<ts.SourceFile, ts.SourceFile[]>();
  /** The files `sf` names by module specifier (import and export declarations, type-only ones too, `import()` and
   * `import("…")` types), resolved as lowering resolves them. */
  private namedModules(sf: ts.SourceFile): ts.SourceFile[] {
    let edges = this.readEdges.get(sf);
    if (edges) return edges;
    const out = new Set<ts.SourceFile>();
    const add = (spec: string): void => { const dep = resolveImport(this.program, sf, spec); if (dep && dep !== sf) out.add(dep); };
    for (const stmt of sf.statements) {
      if ((ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) add(stmt.moduleSpecifier.text);
    }
    ts.walkPreorder(sf, (node) => {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) add(node.arguments[0].text);
      else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) add(node.argument.literal.text);
    });
    edges = [...out];
    this.readEdges.set(sf, edges);
    return edges;
  }
  private readClosure(sf: ts.SourceFile): Set<ts.SourceFile> {
    const seen = new Set<ts.SourceFile>([sf]), queue = [sf];
    while (queue.length > 0) for (const dep of this.namedModules(queue.pop()!)) if (!seen.has(dep)) { seen.add(dep); queue.push(dep); }
    return seen;
  }

  /** IrModule.objectArms: the interface-arms analysis (a whole-program fact) rendered without registry ids: per shape,
   * its field names, its class arms by name, and how many generic arms and narrower sources flow in. Two lowerings agree
   * on it exactly when no edit changed which classes flow into which structural types. */
  private objectArmsDigest(): string | null {
    const table = this.interfaceArms;
    if (!table) return null;
    const rows: string[] = [];
    for (const [id, entry] of table.entries) {
      const fields = (table.ctx.shapes.get(id)?.fields ?? []).map((f) => f.name).sort().join(",");
      rows.push(`${fields}|${entry.classArms.map((c) => c.className).sort().join(",")}|${entry.genericArms.length}|${entry.sources.length}`);
    }
    for (const [cls, extra] of table.classExtraFields) rows.push(`extra:${cls}|${extra.map((f) => f.name).sort().join(",")}`);
    return createHash("sha256").update(rows.sort().join("\n")).digest("hex");
  }

  /** IrModule.objectHierarchy: every class this lowering knew, as its dispatch decisions read it. */
  private objectHierarchy(): IrObjectClassView[] {
    const views: IrObjectClassView[] = [];
    for (const info of this.classes.values()) {
      if (info.def.runtime === true) continue;
      const members = [...info.methods].map(([name, sig]) => (sig.abstract === true ? `${name} abstract` : name));
      for (const name of info.genericMethods?.keys() ?? []) members.push(`${name} generic`);
      views.push({
        name: info.def.name, ...(info.base ? { base: info.base.def.name } : {}), members: members.sort(),
        ...(info.def.genericOf !== undefined ? { instance: true as const } : {}),
      });
    }
    return views.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  overrideBelow(info: ClassInfo, name: string): boolean {
    return overrideBelow(this, info, name);
  }

  upcastTo(expr: IrExpr, className: string): IrExpr {
    return upcastTo(this, expr, className);
  }

  /** True when `className` is the %Error root or any class inside its
   * hierarchy (builtin kinds and user `extends Error` subclasses). */
  errorHierarchyClassOf(className: string): boolean {
    if (className === "%Error" || RUNTIME_ERROR_CLASSES.has(className)) return true;
    for (let c = this.classes.get(className)?.base ?? null; c; c = c.base) {
      if (c.def.name === "%Error") return true;
    }
    return false;
  }

  classValueRef(info: ClassInfo, blame: ts.Node): IrExpr {
    return classValueRef(this, info, blame);
  }

  /** Class EXPRESSIONS collected this run, in first-encounter order: the
   * emit pass lowers their members after the init bodies (declaration
   * members ride fp.classDecls; expressions register only when their
   * containing statement lowers). */
  readonly exprClasses: ClassInfo[] = [];
  readonly exprClassInfoByName = new Map<string, ClassInfo>();
  /** Class expressions whose collection is IN FLIGHT — the reentrancy
   * guard for heritage-demanded collection (lowerClassExpressionInfo). */
  readonly collectingExprClasses = new Set<ts.ClassLikeDeclaration>();
  /** Static-init statements of class expressions inside the statement
   * currently lowering — lowerFileInit drains the buffer immediately
   * BEFORE that statement (JS's order for the supported whole-initializer
   * positions). */
  readonly pendingClassExprInits: IrStmt[] = [];
  readonly computedClassBases = new Map<string, { value: IrExpr; classInfo: ClassInfo }>();
  readonly computedCallableBases = new Map<ts.ClassLikeDeclaration, IrExpr>();
  /** Discovery hook: registers a just-collected expression class's member
   * bodies as worklist units (the units map is otherwise built before
   * lowering starts). Null in the emit pass. */
  onExprClassCollected: ((info: ClassInfo) => void) | null = null;

  /** Mixin functions (`(Base: T) => class extends Base {…}`) by their
   * function-like node: recognized shape, or null for checked
   * non-qualifiers (lower-mixins.ts). */
  readonly mixinFnShapes = new Map<ts.Node, MixinFnShape | null>();
  /** Mixin instantiations by CALL SITE (one class per once-evaluated call
   * — the class-expression identity rule); null marks a poisoned
   * instantiation so re-demands fence instead of half-collecting. */
  readonly mixinInstanceByCall = new Map<ts.CallExpression, ClassInfo | null>();
  /** Mixin calls whose instantiation is IN FLIGHT — the cyclic-extends
   * backstop (the collectingExprClasses rule). */
  readonly mixinCollectingCalls = new Set<ts.CallExpression>();
  /** Per mixin-class-node demand count: only the FIRST instantiation
   * counts statements toward coverage (the generic-instance rule). */
  readonly mixinOrdinals = new Map<ts.ClassLikeDeclaration, number>();
  /** The mixin instantiation whose source is CURRENTLY collecting or
   * lowering: mapType resolves the inner class node's own instance type
   * (`this` inside members, self-referential fields) to THIS
   * instantiation — the shared AST means the checker keeps answering the
   * one class node for every instantiation, like generic bindings. */
  mixinTypeContext: { classNode: ts.ClassLikeDeclaration; className: string } | null = null;
  /** PINNED mixin instantiations (const-binding / heritage call sites) by
   * their class node — the intersection resolver's candidate sets
   * (mixinIntersectionInstanceType). */
  readonly mixinInstancesByClassNode = new Map<ts.ClassLikeDeclaration, ClassInfo[]>();

  mixinCallClassInfoOf(call: ts.CallExpression): ClassInfo | null {
    return mixinCallClassInfoOf(this, call);
  }

  /** Generic classes (monomorphization by flow): declaration → the family's
   * instance table. Filled by collectClassShapeInner's family mode;
   * consulted by mapType's genericClassInstance hook. */
  readonly genericClassByDecl = new Map<ts.ClassLikeDeclaration, GenericClassInfo>();
  /** Generic families collected the moment a type first named an instantiation
   * (genericClassInstanceType), ahead of the declaration-order pass. */
  readonly familiesCollectedOnDemand = new Set<ts.ClassLikeDeclaration>();
  /** Declarations whose base is a computed expression (collected last). */
  computedClassDecls: ReadonlySet<ts.ClassDeclaration> = new Set();
  readonly familiesCollecting = new Set<ts.ClassLikeDeclaration>();
  /** Instantiations in demand order — the member-lowering worklist run()'s
   * monomorphization fixpoint drains (an instantiation's methods can
   * demand further instances of either kind). */
  readonly genericClassInstances: ClassInfo[] = [];
  /** Discovery hook: a generic-class instantiation collected mid-lowering
   * (instantiations are demand-driven, not units — their members lower in
   * the instance drain). Null everywhere today; reserved for symmetry with
   * onExprClassCollected should instantiations ever need eager
   * registration. */
  onLateClassCollected: ((info: ClassInfo) => void) | null = null;

  genericClassInstanceType(decl: ts.ClassLikeDeclaration, ref: ts.Type, mapArgument?: (type: ts.Type) => IrType | null): IrType | null {
    return genericClassInstanceType(this, decl, ref, mapArgument);
  }

  findStaticOn(info: ClassInfo | null, name: string): ReturnType<typeof findStaticOn> {
    return findStaticOn(this, info, name);
  }

  staticShadowBelow(info: ClassInfo, name: string): boolean {
    return staticShadowBelow(this, info, name);
  }

  ctorAbiEquals(sub: ClassInfo, sup: ClassInfo): boolean {
    return ctorAbiEquals(this, sub, sup);
  }

  exactClassOfReceiver(expr: ts.Expression): ClassInfo | null {
    return exactClassOfReceiver(this, expr);
  }

  lowerClassMembers(info: ClassInfo): IrFunction[] {
    return lowerClassMembers(this, info);
  }

  lowerStaticFieldInits(info: ClassInfo): IrStmt[] {
    return lowerStaticFieldInits(this, info);
  }

  /** Method-like members with their collected method-map names. Body
   * lowering omits abstract declarations; ABI analysis must include them
   * because an abstract-typed call selects the same virtual slot. */
  *classMethodMembers(
    info: ClassInfo,
    includeAbstract = false,
  ): Generator<{ mName: string; member: ts.MethodDeclaration | ts.AccessorDeclaration }> {
    if (!info.decl) return; // builtin error classes: runtime-provided bodies
    for (const member of info.decl.members) {
      const fnLike =
        ts.isMethodDeclaration(member) || ts.isGetAccessor(member) || ts.isSetAccessor(member)
          ? member
          : null;
      if (!fnLike) continue;
      // STATIC methods lower separately (`%C.static:m` via staticMethods;
      // accessors stay fenced per site) — and a static member SHARING an
      // instance member's name would match the instance entry in
      // info.methods below and lower a second body under the same %C.name
      // (the duplicate-function ICE, signature 10).
      const mods = ts.canHaveModifiers(fnLike) ? ts.getModifiers(fnLike) : undefined;
      if (mods?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) continue;
      // Computed method names resolve exactly like collection did
      // (classMemberNameOf — folded keys and the sym:iterator slot);
      // unresolvable ones never collected, so they skip here too.
      const baseName = classMemberNameOf(this, fnLike.name);
      if (baseName === null) continue;
      const mName = ts.isMethodDeclaration(fnLike) ? baseName : `${ts.isGetAccessor(fnLike) ? "get" : "set"}:${baseName}`;
      const signature = info.methods.get(mName);
      if (!signature || (!fnLike.body && !(includeAbstract && signature.abstract))) continue;
      yield { mName, member: fnLike };
    }
  }

  lowerClassCtor(info: ClassInfo): IrFunction {
    // A header constructor keeps its statements (the derived-constructor lowering needs its super() call); its edges
    // stay unexplored.
    const kept = this.headerKeepsBody;
    this.headerKeepsBody = true;
    try { return lowerClassCtor(this, info); } finally { this.headerKeepsBody = kept; }
  }

  lowerClassMethodMember(info: ClassInfo,
    fnLike: ts.MethodDeclaration | ts.AccessorDeclaration,): IrFunction | null {
    return lowerClassMethodMember(this, info, fnLike);
  }

  throwingSetterFn(info: ClassInfo, prop: string): IrFunction {
    return throwingSetterFn(this, info, prop);
  }

  fieldInitStmts(info: ClassInfo, thisLocal: IrLocal): IrStmt[] {
    return fieldInitStmts(this, info, thisLocal);
  }

  lowerDerivedCtorBody(info: ClassInfo, thisLocal: IrLocal, forward?: IrExpr[]): IrStmt[] {
    return lowerDerivedCtorBody(this, info, thisLocal, forward);
  }

  superCallStmt(info: ClassInfo,
    thisLocal: IrLocal,
    args: IrExpr[],
    loc: SrcLoc,): IrStmt {
    return superCallStmt(this, info, thisLocal, args, loc);
  }

  /** Declares the this parameter in the function's dedicated binding slot.
   * Arrow captures use the same boxing and threading as named bindings. */
  declareThis(type: IrType): IrLocal {
    return declareContextThis(this.ctx, type);
  }

  lowerFunction(decl: ts.FunctionDeclaration): IrFunction | null {
    return lowerFunction(this, decl);
  }

  collectGlobals(sf: ts.SourceFile, topStmts: ts.Statement[]): void {
    return collectGlobals(this, sf, topStmts);
  }

  lowerFileInit(sf: ts.SourceFile, stmts: ts.Statement[], name: string): IrFunction {
    return lowerFileInit(this, sf, stmts, name);
  }

  lowerDefaultExport(stmt: ts.ExportAssignment): IrStmt | null {
    return lowerDefaultExport(this, stmt);
  }

  buildMain(): IrFunction {
    return buildMain(this);
  }

  /* ── scoping and captures ─────────────────────────────────────────── */

  declareLocal(nameNode: ts.Node, name: string, type: IrType, mutable: boolean): IrLocal {
    const symbol = this.checker.getSymbolAtLocation(nameNode);
    const local = declareContextLocal(this.ctx, name, type, mutable, symbol, bindingSource(nameNode));
    // A binding declared `T | undefined` that receives a missing read: the
    // checker narrows it to `T` after the assignment, but the stored value
    // can be undefined. Track it like widened storage so bare reads keep
    // the union until a guard proves presence.
    // Only a binding whose own annotation spells the union (`let n: number | undefined`): an unannotated `const
    // last = xs[i]` already has the missing-element machinery, and tracking it here kept the union through reads a
    // guard proved present (`last && … ? last : …` then `stored[i] = …`: bytesSet on a union, client render seam).
    const declaration = nameNode.parent;
    const annotated = declaration !== undefined &&
      (ts.isVariableDeclaration(declaration) || ts.isParameter(declaration)) && declaration.name === nameNode &&
      declaration.type !== undefined;
    if (
      symbol &&
      annotated &&
      this.runtimeOptionalAssignedSymbols.has(symbol) &&
      type.kind === "union" &&
      this.armTag(type.unionId, UNDEFINED_T) >= 0 &&
      this.unions.get(type.unionId)?.arms.length === 2 &&
      !isUnitType(this.stripUndefinedArm(type))
    ) {
      const root = this.runtimeOptionalRootOf(local);
      this.runtimeOptionalStorageLocals.add(root);
      this.runtimeOptionalLocals.add(root);
    }
    return local;
  }

  /** A function-scope local bound to NO ts.Symbol — the hidden ABI slot of a
   * defaulted parameter (the parameter's symbol binds to the separately-
   * declared body local; nothing in the source can name this one). */
  declareHiddenLocal(name: string, type: IrType): IrLocal {
    return declareContextLocal(this.ctx, name, type, false, undefined, undefined);
  }

  /** Declares a callee's parameter locals from its ParamShapes and builds
   * the DEFAULT-PARAM PROLOGUE. Required/optional/rest params bind their
   * symbol directly (one local of the ABI type). A defaulted param `x: T = e`
   * gets TWO locals: the hidden ABI slot (the incoming `T | undefined`
   * union) and the body local `x` of plain T, initialized by
   *
   *   const x = <in> is undefined-arm ? e : narrow(<in>)
   *
   * — a lazily-branched ternary, so the default expression evaluates exactly
   * when the argument was omitted or undefined (JS's call-time rule), in the
   * callee scope, left-to-right across params (prologue order), and may
   * reference earlier params (their body locals are already bound) and
   * `this` in methods (param 0, declared before any of these). tsc rejects
   * self- and forward-references inside initializers. Must be called before
   * lowering the body; the returned prologue statements go first. */
  declareParams(
    rawDecls: readonly ts.ParameterDeclaration[],
    shapes: readonly ParamShape[],
  ): { params: IrParam[]; prologue: IrStmt[] } {
    // `this` parameters are type-world (paramShapes skipped them; callers
    // never pass them) — skip here too so decls stay shape-aligned.
    const decls = rawDecls.filter((p) => !isThisParameter(p));
    const params: IrParam[] = [];
    const prologue: IrStmt[] = [];
    const defaultValue = (node: ts.Expression, expected: IrType): IrExpr => {
      const undefinedValue = lowerStaticallyUndefinedArgument(this, node);
      if (undefinedValue === null) return this.lowerExprExpecting(node, expected);
      const absent: IrExpr = { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(node) };
      return defaultAfterUndefined(undefinedValue, this.coerceInto(node, absent, expected));
    };
    const bind = (decl: ts.ParameterDeclaration, shape: ParamShape, params: IrParam[], prologue: IrStmt[]): void => {
      if (ts.isArrayBindingPattern(decl.name) || ts.isObjectBindingPattern(decl.name)) {
        // Pattern parameter: one hidden ABI slot carries the source value;
        // the prologue binds each name exactly like a destructuring
        // declaration reading from it (the same lowerBindingPattern —
        // pattern fences included). Bound names are mutable, like any
        // parameter in JS.
        const loc = locOf(decl);
        const slot = this.declareHiddenLocal("%param", shape.type);
        params.push({ localId: slot.id, name: "%param", type: shape.type });
        let srcType = shape.type;
        let srcRef = (): IrExpr => ({ kind: "varRef", localId: slot.id, type: shape.type, loc });
        if (shape.mode === "omittable" && shape.bodyType && decl.initializer) {
          // A WHOLE-PATTERN default (`({ x } = { x: 1 })`): pick the
          // default exactly when the argument was omitted or undefined
          // (the ABI union's undefined arm — JS's call-time rule, the
          // identifier-param prologue's ternary), then destructure the
          // picked value.
          const abi = shape.type;
          if (abi.kind === "dyn" || abi.kind === "jsval") {
            // A DYNAMIC-TIER pattern source (`function f({} = a)` with
            // `a: any` — jsval for island values, dyn for the checked-
            // dynamic dyn): the slot holds its tier's undefined directly,
            // so the default test is the runtime undefined test — then
            // the pattern destructures the picked value.
            const dflt = defaultValue(decl.initializer, abi);
            const src = this.declareHiddenLocal("%psrc", abi);
            const inRef = (): IrExpr => ({ kind: "varRef", localId: slot.id, type: abi, loc });
            const isUndef: IrExpr =
              abi.kind === "jsval"
                ? { kind: "jsOp", op: "eq", args: [inRef(), { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }], type: BOOL, loc }
                : { kind: "dynTest", test: "undefined", value: inRef(), type: BOOL, loc };
            prologue.push({
              kind: "varDecl",
              localId: src.id,
              init: { kind: "ternary", cond: isUndef, then: dflt, else_: inRef(), type: abi, loc },
              loc,
            });
            const pickedT = abi;
            srcType = pickedT;
            srcRef = () => ({ kind: "varRef", localId: src.id, type: pickedT, loc });
            // An empty object pattern still rejects null after applying
            // the default. With no property reads, nothing else performs
            // RequireObjectCoercible; use V8's default-expression spelling.
            if (abi.kind === "dyn" && ts.isObjectBindingPattern(decl.name) && decl.name.elements.length === 0) {
              prologue.push({
                kind: "exprStmt",
                expr: { kind: "dynDestrCheck", value: srcRef(), spelling: "(intermediate value)(intermediate value)(intermediate value)", type: DYN, loc },
                loc,
              });
            }
            this.lowerBindingPattern(decl.name, srcRef, srcType, true, prologue);
            return;
          }
          if (abi.kind !== "union") this.unsupported("SC1090", decl, "this parameter form"); // defensive
          const undefTag = this.armTag(abi.unionId, UNDEFINED_T);
          if (undefTag < 0) this.unsupported("SC1090", decl, "this parameter form"); // defensive
          const isUndef: IrExpr = {
            kind: "unionIsTag", unionId: abi.unionId, tag: undefTag, negated: false,
            value: { kind: "varRef", localId: slot.id, type: abi, loc }, type: BOOL, loc,
          };
          let present: IrExpr | null = null;
          if (typeEquals(shape.bodyType, abi)) {
            present = { kind: "varRef", localId: slot.id, type: abi, loc };
          } else if (shape.bodyType.kind === "union") {
            const retag = this.unionRetagHelper(abi.unionId, shape.bodyType.unionId, loc);
            if (retag) present = { kind: "call", callee: retag, args: [{ kind: "varRef", localId: slot.id, type: abi, loc }], type: shape.bodyType, loc };
          } else {
            const tag = this.armTag(abi.unionId, shape.bodyType);
            if (tag >= 0) {
              present = { kind: "unionNarrow", unionId: abi.unionId, tag, value: { kind: "varRef", localId: slot.id, type: abi, loc }, type: shape.bodyType, loc };
            }
          }
          if (!present) this.unsupported("SC1090", decl, "this parameter form"); // defensive: abi = bodyType + undefined by construction
          const dflt = defaultValue(decl.initializer, shape.bodyType);
          const src = this.declareHiddenLocal("%psrc", shape.bodyType);
          prologue.push({
            kind: "varDecl",
            localId: src.id,
            init: { kind: "ternary", cond: isUndef, then: dflt, else_: present, type: shape.bodyType, loc },
            loc,
          });
          const pickedT = shape.bodyType;
          srcType = pickedT;
          srcRef = () => ({ kind: "varRef", localId: src.id, type: pickedT, loc });
        }
        this.lowerBindingPattern(decl.name, srcRef, srcType, true, prologue);
        return;
      }
      const name = (decl.name as ts.Identifier).text;
      if (shape.mode === "omittable" && shape.bodyType && decl.initializer) {
        const abi = shape.type;
        if (abi.kind === "dyn" || abi.kind === "jsval") {
          // A DYNAMIC-TIER defaulted param (`function f(x = a)` with
          // `a: any` — jsval for island values, dyn for the checked-
          // dynamic dyn): the slot holds its tier's undefined directly —
          // the body local picks the default on the runtime test.
          const loc = locOf(decl);
          const slot = this.declareHiddenLocal(name, abi);
          params.push({ localId: slot.id, name, type: abi });
          const inRef = (): IrExpr => ({ kind: "varRef", localId: slot.id, type: abi, loc });
          const isUndef: IrExpr =
            abi.kind === "jsval"
              ? { kind: "jsOp", op: "eq", args: [inRef(), { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }], type: BOOL, loc }
              : { kind: "dynTest", test: "undefined", value: inRef(), type: BOOL, loc };
          const dflt = defaultValue(decl.initializer, abi);
          const body = this.declareLocal(decl.name, name, abi, true);
          prologue.push({
            kind: "varDecl",
            localId: body.id,
            init: { kind: "ternary", cond: isUndef, then: dflt, else_: inRef(), type: abi, loc },
            loc,
          });
          return;
        }
        if (abi.kind !== "union") this.unsupported("SC1090", decl, "this parameter form"); // defensive
        const undefTag = this.armTag(abi.unionId, UNDEFINED_T);
        if (undefTag < 0) this.unsupported("SC1090", decl, "this parameter form"); // defensive
        const loc = locOf(decl);
        const slot = this.declareHiddenLocal(name, abi);
        params.push({ localId: slot.id, name, type: abi });
        const inRef = (): IrExpr => ({ kind: "varRef", localId: slot.id, type: abi, loc });
        if (typeEquals(shape.bodyType, abi)) {
          // The default may ITSELF be undefined (`x = process.env.FOO`):
          // the body keeps the full `T | undefined` union (tsc's type),
          // so a present argument passes through unchanged and an omitted
          // one takes the default AS IS — no narrow on either branch.
          const dflt = defaultValue(decl.initializer, abi);
          const body = this.declareLocal(decl.name, name, abi, true);
          prologue.push({
            kind: "varDecl",
            localId: body.id,
            init: {
              kind: "ternary",
              cond: { kind: "unionIsTag", unionId: abi.unionId, tag: undefTag, negated: false, value: inRef(), type: BOOL, loc },
              then: dflt,
              else_: inRef(),
              type: abi,
              loc,
            },
            loc,
          });
          return;
        }
        if (shape.bodyType.kind === "union") {
          // UNION body type: a present argument re-tags from the ABI union
          // (body arms + undefined) back into the body union through the
          // interned retag helper — the stranded undefined arm's trap case
          // is unreachable from this else-branch (the ternary just tested
          // it), and every other arm maps by identity.
          const retag = this.unionRetagHelper(abi.unionId, shape.bodyType.unionId, loc);
          if (!retag) this.unsupported("SC1090", decl, "this parameter form"); // defensive
          const dflt = defaultValue(decl.initializer, shape.bodyType);
          const body = this.declareLocal(decl.name, name, shape.bodyType, true);
          prologue.push({
            kind: "varDecl",
            localId: body.id,
            init: {
              kind: "ternary",
              cond: { kind: "unionIsTag", unionId: abi.unionId, tag: undefTag, negated: false, value: inRef(), type: BOOL, loc },
              then: dflt,
              else_: { kind: "call", callee: retag, args: [inRef()], type: shape.bodyType, loc },
              type: shape.bodyType,
              loc,
            },
            loc,
          });
          return;
        }
        const valueTag = this.armTag(abi.unionId, shape.bodyType);
        if (valueTag < 0) this.unsupported("SC1090", decl, "this parameter form"); // defensive
        // The default lowers BEFORE the body local binds, so a same-named
        // outer binding referenced in it can never resolve to the fresh
        // local (tsc separately rejects `x = x`).
        const dflt = defaultValue(decl.initializer, shape.bodyType);
        const body = this.declareLocal(decl.name, name, shape.bodyType, true);
        prologue.push({
          kind: "varDecl",
          localId: body.id,
          init: {
            kind: "ternary",
            cond: { kind: "unionIsTag", unionId: abi.unionId, tag: undefTag, negated: false, value: inRef(), type: BOOL, loc },
            then: dflt,
            else_: { kind: "unionNarrow", unionId: abi.unionId, tag: valueTag, value: inRef(), type: shape.bodyType, loc },
            type: shape.bodyType,
            loc,
          },
          loc,
        });
        return;
      }
      const local = this.declareLocal(decl.name, name, shape.type, true);
      params.push({ localId: local.id, name, type: local.type });
      if (
        shape.mode === "required" &&
        shape.type.kind === "union" &&
        this.armTag(shape.type.unionId, UNDEFINED_T) >= 0 &&
        typeEquals(this.stripUndefinedArm(shape.type), this.mapTypeOf(this.typeOf(decl.name)) ?? VOID)
      ) {
        const root = this.runtimeOptionalRootOf(local);
        this.runtimeOptionalLocals.add(root);
        this.runtimeOptionalStorageLocals.add(root);
      }
    };
    const spread = shapes.findIndex((shape) => shape.spread);
    decls.forEach((decl, i) => {
      if (spread >= 0 && i >= spread) return i === spread ? bindSpreadParams(this, decls.slice(i), shapes[i]!, params, prologue, bind) : undefined;
      const shape = shapes[i]!;
      if (shape.own) bindOverriddenParam(this, decl, shape, shape.own, params, prologue, bind);
      else bind(decl, shape, params, prologue);
    });
    return { params, prologue };
  }

  /** The binding for `symbol` inside context `ctx` — a scoped local or an
   * already-threaded capture entry. */
  bindingIn(ctx: FnCtx, symbol: ts.Symbol | undefined): IrLocal | null {
    return bindingInContext(ctx, symbol);
  }

  /** Resolves an identifier to a local of the CURRENT function, creating
   * capture entries (and boxing the origin binding) when the name lives in
   * an enclosing function. Self-references of a named lambda are NOT
   * resolved here — callers check `isSelfReference` first. */
  resolveLocal(ident: ts.Identifier): IrLocal | null {
    let symbol = this.checker.getSymbolAtLocation(ident);
    // Shorthand names read their VALUE binding (see resolveValueSymbol).
    if (ident.parent && ts.isShorthandPropertyAssignment(ident.parent) && ident.parent.name === ident) {
      symbol = this.checker.getShorthandAssignmentValueSymbol(ident.parent) ?? symbol;
    }
    if (!symbol) return null;
    const direct = this.resolveKey(symbol, ident);
    if (direct) return direct;
    // A PARAMETER PROPERTY declares two symbols: references resolve to the
    // PARAMETER symbol, while the declaration's name binds the PROPERTY
    // symbol — which is what declareParams registered the local under.
    // On a miss, normalize to the declaration's key and retry (ordinary
    // bindings never reach this — their two sides intern to one symbol).
    const vd = this.checker.valueDeclarationOf(symbol);
    if (
      vd && ts.isParameter(vd) && ts.isIdentifier(vd.name) &&
      vd.modifiers?.some(
        (m) =>
          m.kind === ts.SyntaxKind.PublicKeyword ||
          m.kind === ts.SyntaxKind.PrivateKeyword ||
          m.kind === ts.SyntaxKind.ProtectedKeyword ||
          m.kind === ts.SyntaxKind.ReadonlyKeyword ||
          m.kind === ts.SyntaxKind.OverrideKeyword,
      )
    ) {
      const propSym = this.checker.getSymbolAtLocation(vd.name);
      if (propSym && propSym !== symbol) return this.resolveKey(propSym, ident);
    }
    return null;
  }

  /** Lexical `this` — the enclosing method's this-param, possibly captured
   * through arrows (function expressions/declarations reset `this` in JS;
   * their bodies never see an enclosing method's binding). */
  resolveThis(): IrLocal | null {
    // Browser target: a non-arrow function with no receiver binding of its
    // own has the call-time receiver (dyn.this); it never sees an outer
    // `this` (specialised instances lower while callers' frames are open).
    if (browserTarget() && this.fnStack.length > 0 && !this.ctx.inheritsArguments && !this.bindingIn(this.ctx, undefined)) return null;
    return this.resolveKey(undefined);
  }

  /** READ-ONLY `this` probe (typeOf's receiver questions): the current
   * function's own binding, else the nearest enclosing one — no capture
   * threading, so a probe never fences; real reads still use resolveThis. */
  peekThis(): IrLocal | null {
    for (let depth = this.fnStack.length - 1; depth >= 0; depth--) {
      const hit = this.bindingIn(this.fnStack[depth]!, undefined);
      if (hit) return hit;
    }
    return null;
  }

  /** READ-ONLY twin of resolveLocal for PROBES (isIslandExpr): answers
   * the nearest binding entry without boxing, threading, or predeclaring.
   * resolveKey mutates capture state as a side effect, and a speculative
   * island-ness query through a context that takes no captures (a plain
   * declared function between the origin and the reference) was an ICE —
   * the REAL lowering path still resolves (and diagnoses) the reference
   * itself. */
  peekLocal(ident: ts.Identifier): IrLocal | null {
    let symbol = this.checker.getSymbolAtLocation(ident);
    if (ident.parent && ts.isShorthandPropertyAssignment(ident.parent) && ident.parent.name === ident) {
      symbol = this.checker.getShorthandAssignmentValueSymbol(ident.parent) ?? symbol;
    }
    if (!symbol) return null;
    for (let depth = this.fnStack.length - 1; depth >= 0; depth--) {
      const hit = this.bindingIn(this.fnStack[depth]!, symbol);
      if (hit) return hit;
    }
    return null;
  }

  resolveKey(symbol: ts.Symbol | undefined, blame?: ts.Node): IrLocal | null {
    const resolved = captureContextBinding(this.fnStack, symbol, (parentEntry, entry) => {
      const root = this.runtimeOptionalRootOf(parentEntry);
      if (this.runtimeOptionalStorageLocals.has(root)) this.runtimeOptionalRoots.set(entry, root);
    });
    if (resolved.error !== null) {
      const location = blame ?? (symbol === undefined ? undefined : this.checker.declarationsOf(symbol)[0]) ?? this.entry;
      const message = `the binding '${resolved.origin!.name}' captured through a plain nested function (the declaration has no static storage a capture can thread — bind the value through a typed const, or read it in the declaring scope)`;
      this.unsupported("SC1090", location, message);
    }
    if (resolved.local !== null) return resolved.local;
    // This cannot be forward-declared: its parameter must already exist.
    if (symbol === undefined) return null;
    // Nothing declared yet anywhere on the stack: the hoisted-handler shape
    // — a function declared BEFORE a const it captures (`const cleanup =
    // () => onSigInt; ...; const onSigInt = ...`). Pre-declare the const as
    // a TDZ box at its scope's entry and resolve again (the recursion finds
    // it in the origin frame and threads captures normally).
    if (blame && predeclareForwardCapture(this, symbol)) {
      return this.resolveKey(symbol, blame);
    }
    // The FUNCTION-DECLARATION twin: JS hoists a nested `function f() {}`
    // to scope entry, so a reference lexically ABOVE the declaration in the
    // same function (`http.createServer(handler).listen(0, cb)` with
    // `function handler(req, res)` below — the suite's standard layout) is
    // a live binding, never a TDZ read. Lower the declaration eagerly at
    // the reference and resolve again; the statement loop skips the source
    // statement when it arrives.
    if (blame && predeclareForwardFnDecl(this, symbol)) {
      return this.resolveKey(symbol, blame);
    }
    // The `var` twin: a reference above the `var` statement (a direct read
    // tsc allowed because the type carries undefined, or a nested function
    // capturing the binding early). JS reads undefined there — never a TDZ
    // error — so only undefined-armed types predeclare; the rest land on
    // rejectUnresolvedSymbol's named fence.
    if (blame && predeclareForwardVar(this, symbol)) {
      return this.resolveKey(symbol, blame);
    }
    return null;
  }

  isSelfReference(ident: ts.Identifier): boolean {
    const ctx = this.ctx;
    if (!ctx.selfSymbol) return false;
    // The self binding can be shadowed by a scoped local of the same symbol?
    // No — a shadow is a different symbol; symbol identity is exact.
    return this.checker.getSymbolAtLocation(ident) === ctx.selfSymbol;
  }

  /* ── statements ───────────────────────────────────────────────────── */

  lowerStmts(stmts: readonly ts.Statement[]): IrStmt[] {
    // A header body (Lowerer.headerContext) lowers for its signature only: its statements would be stubbed anyway.
    // SCRIPTC_OBJECT_HEADER_BODIES=1 lowers them (A/B).
    if (this.headerContext && !this.headerKeepsBody && process.env["SCRIPTC_OBJECT_HEADER_BODIES"] !== "1") return [];
    return lowerStmts(this, stmts);
  }

  noteBlockedBindings(stmt: ts.Statement): void {
    return noteBlockedBindings(this, stmt);
  }

  isBlockedBinding(symbol: ts.Symbol | null): boolean {
    return isBlockedBinding(this, symbol);
  }

  /** The cascade rejection: an honest "inherits its declaration's blocker"
   * diagnostic (SC2004) when the symbol is a known-blocked binding, the
   * caller's own fallback otherwise. */
  rejectUnresolved(ident: ts.Identifier, fallback: string): never {
    this.rejectUnresolvedSymbol(this.resolveValueSymbol(ident), ident.text, ident, fallback);
  }

  rejectUnresolvedSymbol(
    symbol: ts.Symbol | null,
    name: string,
    node: ts.Node,
    fallback: string,
  ): never {
    if (this.isBlockedBinding(symbol)) {
      this.pushDiag(blockedBindingUseDiag(name, locOf(node)));
      throw new PoisonError();
    }
    // A binding whose TYPE keeps a generic call signature and whose
    // declaration carries no initializer (`declare const o4: undefined |
    // (<T>(f: (a: T) => T) => T)` — the optional-chained ambient shape):
    // there is no function body to monomorphize, so no use can ever pin a
    // concrete signature — name the shape instead of the generic
    // binding-form text.
    if (symbol) {
      const d = this.checker.valueDeclarationOf(symbol);
      if (d && ts.isVariableDeclaration(d) && d.initializer === undefined) {
        const t = this.checker.getTypeOfSymbol(symbol);
        const parts = t.isUnionType() ? ts.constituentTypes(t) : [t];
        if (parts.some((p) => this.checker.getCallSignatures(p).some((s) => s.getTypeParameters().length > 0))) {
          this.unsupported(
            "SC1030",
            node,
            `the generic-signature binding '${name}' (its type keeps type parameters and the declaration has no initializer — no function body exists to monomorphize, so nothing can pin a concrete signature)`,
          );
        }
      }
    }
    // An unresolved reference to a LATER `var` whose predeclare was
    // refused: the reads Node would serve before the declaration's
    // assignment are `undefined`, and this binding's type has no slot for
    // that value — name the shape instead of the generic no-lowering text.
    if (symbol) {
      const d = this.checker.valueDeclarationOf(symbol);
      if (d && ts.isVariableDeclaration(d) && (ts.getCombinedNodeFlags(d) & ts.NodeFlags.BlockScoped) === 0) {
        this.unsupported(
          "SC1030",
          node,
          `the reference to '${name}' above its 'var' declaration (a read there would be 'undefined', which the binding's type cannot hold — annotate it '| undefined' or move the declaration up)`,
        );
      }
    }
    this.unsupported("SC1090", node, fallback);
  }

  lowerScopedBlock(stmt: ts.Statement): IrStmt[] {
    return lowerScopedBlock(this, stmt);
  }

  /** Lowers inside a jump-target marker. `labels` carries the construct's
   * source label names so labeled jumps resolve against them. */
  inCtl<T>(kind: "loop" | "switch" | "block", fn: () => T, labels?: string[]): T {
    this.ctx.ctl.push(labels !== undefined && labels.length > 0 ? { kind, labels } : { kind });
    try {
      return fn();
    } finally {
      this.ctx.ctl.pop();
    }
  }

  /** The label names a `lbl:` chain put on the statement currently being
   * lowered — set by lowerLabeled around lowering the labeled construct,
   * consumed exactly once by the construct's own lowering (takeLabels).
   * A lowering that never consumes them signals lowerLabeled to fence:
   * silently dropping a label would compile `break lbl` wrong. */
  pendingLabels: string[] | null = null;

  takeLabels(): string[] | undefined {
    const labels = this.pendingLabels;
    this.pendingLabels = null;
    return labels ?? undefined;
  }

  lowerStmt(stmt: ts.Statement): IrStmt | IrStmt[] | null {
    return lowerStmt(this, stmt);
  }

  lowerVarStatement(stmt: ts.VariableStatement): IrStmt[] {
    return lowerVarStatement(this, stmt);
  }

  lowerDestructuringDecl(decl: ts.VariableDeclaration, isLet: boolean): IrStmt[] {
    return lowerDestructuringDecl(this, decl, isLet);
  }

  lowerDestructuringAssignParts(target: ts.ObjectLiteralExpression | ts.ArrayLiteralExpression, rhs: ts.Expression, loc: SrcLoc): { stmts: IrStmt[]; value: IrExpr } {
    return lowerDestructuringAssignParts(this, target, rhs, loc);
  }

  lowerBindingPattern(pattern: ts.ArrayBindingPattern | ts.ObjectBindingPattern,
    srcRef: () => IrExpr,
    srcType: IrType,
    isLet: boolean,
    out: IrStmt[],
    dynSpell?: string,
    allowDynObject = false,): void {
    if (ts.isObjectBindingPattern(pattern)) {
      fenceFetchObjectBinding(this, pattern);
      // parseArgs's declaration family deliberately maps to dyn. Infer the
      // scoped bridge at the binding site as well as at initializer-backed
      // declarations, covering parameter and for-of element patterns.
      allowDynObject ||= srcType.kind === "dyn" &&
        isParseArgsDynCheckerType(this, this.typeOf(pattern));
    }
    // An ISLAND source (`const { readFileSync } = await import("fs")` —
    // a namespace handle, or any 'any'-typed object): each bound name is
    // an engine property read, mirroring the island property-read rule —
    // a member the .d.ts declares as a primitive exits eagerly to the
    // static type; everything else (including members whose declared
    // types have no static mapping, like @types/node's function types)
    // stays a HANDLE, and its use sites dispatch to engine ops. Patterns
    // the element-wise walk cannot spell — ARRAY patterns (the iterator
    // protocol), empty patterns (the coercion checks), holes, rest,
    // defaults — run the REAL pattern in a synthesized engine function
    // instead (lowerJsvalBindingPattern).
    const elementWise =
      srcType.kind === "jsval" &&
      ts.isObjectBindingPattern(pattern) &&
      pattern.elements.length > 0 &&
      pattern.elements.every(
        (el) =>
          !el.dotDotDotToken &&
          !el.initializer &&
          el.name !== undefined &&
          ts.isIdentifier(el.propertyName ?? el.name),
      );
    // Native host (hostHandles, or a native page without an engine): nothing can run a pattern over a compiled value (an island handle may be one crossed as a
    // handle), so the pattern destructures the checked-dynamic form of the source in Wasm (iterN, key reads).
    if (srcType.kind === "jsval" && !elementWise && (hostHandlesEnabled() || nativePageWithoutEngine()) && nativeDyn()) {
      const handleRef = srcRef;
      srcRef = () => this.coerceToExpected(handleRef(), DYN);
      srcType = DYN;
    }
    if (srcType.kind === "jsval" && !elementWise) {
      if (lowerJsvalBindingPattern(this, pattern, srcRef, isLet, out)) return;
      // No engine form (computed keys, untransportable defaults): fall
      // through to the static fences below.
    }
    if (srcType.kind === "jsval" && ts.isObjectBindingPattern(pattern)) {
      pushDeclDestrCheck(pattern, srcRef, JSVAL, out);
      for (const el of pattern.elements) {
        this.checkBindingElement(el);
        // 7's BindingElement declares name optional (array elisions are
        // nameless there); object-pattern elements always carry one.
        if (el.name === undefined) continue;
        const prop = el.propertyName ?? el.name;
        if (!ts.isIdentifier(prop)) {
          this.unsupported("SC1031", el, "destructuring with computed or non-identifier keys");
        }
        const loc = locOf(el);
        const read: IrExpr = {
          kind: "jsOp", op: "getProp", name: prop.text, args: [srcRef()], type: JSVAL, loc,
        };
        if (!ts.isIdentifier(el.name)) {
          // A nested pattern reads through its own handle temp.
          const tmp = this.declareHiddenLocal("%destr", JSVAL);
          out.push({ kind: "varDecl", localId: tmp.id, init: read, loc });
          this.lowerBindingPattern(
            el.name,
            () => ({ kind: "varRef", localId: tmp.id, type: JSVAL, loc }),
            JSVAL, isLet, out,
          );
          continue;
        }
        const declared = this.mapTypeOf(this.typeOf(el.name));
        const primitive =
          declared &&
          (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string");
        const value: IrExpr = primitive
          ? { kind: "jsExit", value: read, type: declared, loc }
          : read;
        const symbol = this.checker.getSymbolAtLocation(el.name);
        const g = symbol ? this.globalsBySymbol.get(symbol) : undefined;
        if (g) {
          out.push({ kind: "assign", localId: g.id, value: this.coerceInto(el.name, value, g.type), loc });
          continue;
        }
        const local = this.declareLocal(el.name, el.name.text, value.type, isLet);
        out.push({ kind: "varDecl", localId: local.id, init: value, loc });
      }
      return;
    }
    return lowerBindingPattern(this, pattern, srcRef, srcType, isLet, out, dynSpell, allowDynObject);
  }

  checkBindingElement(el: ts.BindingElement, allowDefault = false): void {
    return checkBindingElement(this, el, allowDefault);
  }

  bindPatternTarget(name: ts.BindingName,
    value: IrExpr,
    isLet: boolean,
    out: IrStmt[],
    allowDynObject = false,): void {
    return bindPatternTarget(this, name, value, isLet, out, allowDynObject);
  }

  lowerVarDeclList(list: ts.VariableDeclarationList): IrStmt | null {
    return lowerVarDeclList(this, list);
  }

  lowerVarDecl(decl: ts.VariableDeclaration, isLet: boolean): IrStmt | null {
    // ISLAND-HANDLE rescue (--dynamic): `const factory = (await
    // import("./x.mjs")).default` / `const buf = islandReadFileSync(p)` —
    // a binding whose DECLARED type either has no static mapping or has
    // one no island value can EXIT to (bytes, functions, promises), but
    // whose initializer is an island value. The declared type is a .d.ts
    // surface over an engine value; the binding stays a HANDLE (jsval
    // local) and typed use sites go through engine ops and validated
    // exits like any island value. Exit-CAPABLE declared types (numbers,
    // strings, JSON-safe composites, their undefined-armed unions) keep
    // the standard path and its validated-exit machinery; so does
    // everything non-island — including badType here when the
    // initializer turns out not to be island-typed, which is exactly
    // what the standard path would have reported.
    // Only reference-shaped initializers are candidates (awaits, calls,
    // member reads, identifiers, casts/parens over those): they are the
    // island producers, and re-lowering one on the fall-through emits
    // nothing twice — a lambda or literal initializer would (each
    // lowering mints a fresh %fn), and is never an island value anyway.
    const islandCandidate = (e: ts.Expression): boolean => {
      // A stdlib-global snapshot (`const M = Math`) is alias plumbing, never an island handle.
      if (stdlibGlobalAliasNameOf(this, e) !== null) return false;
      let cur = e;
      while (
        ts.isParenthesizedExpression(cur) ||
        ts.isAsExpression(cur) ||
        ts.isTypeAssertion(cur) ||
        ts.isNonNullExpression(cur)
      ) {
        cur = cur.expression;
      }
      if (
        !ts.isAwaitExpression(cur) &&
        !ts.isCallExpression(cur) &&
        !ts.isPropertyAccessExpression(cur) &&
        !ts.isElementAccessExpression(cur) &&
        !ts.isIdentifier(cur)
      ) {
        return false;
      }
      // A lambda ANYWHERE inside (a call argument) would emit its %fn
      // twice across the fall-through's re-lowering — skip those.
      let lambda = false;
      const scan = (n: ts.Node): void => {
        if (lambda) return;
        if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
          lambda = true;
          return;
        }
        ts.forEachChild(n, scan);
      };
      scan(cur);
      return !lambda;
    };
    if (
      this.dynamic &&
      ts.isIdentifier(decl.name) &&
      decl.initializer !== undefined &&
      // `var` stays out: the rescue's block-positioned jsval local can't
      // model the function-scoped hoisted binding (a redeclaration or an
      // out-of-block read would split the variable in two) — vars take the
      // standard path and its own fences.
      (ts.getCombinedNodeFlags(decl) & ts.NodeFlags.BlockScoped) !== 0 &&
      islandCandidate(decl.initializer) &&
      // createRequire's plumbing decls are COMPILE-TIME erasures (the
      // require binding and its builtin-namespace bindings) — never
      // island values; the standard path's skips own them.
      !createRequireBindingDecl(this, decl.name, decl.initializer) &&
      !createRequireNamespaceDecl(this, decl.name, decl.initializer) &&
      // So is `const run = promisify(execFile)`: a static callable projection with no runtime value
      // (registerPromisifiedBuiltinDecl), which the standard path registers.
      isPromisifyCall(this, decl.initializer) === null
    ) {
      const mapped = this.mapTypeOf(this.typeOf(decl.name));
      const handleOnly =
        mapped === null ||
        (mapped.kind !== "jsval" &&
          mapped.kind !== "void" &&
          !canExitIslandToType(
            mapped,
            (id) => this.shapes.get(id),
            (id) => this.unions.get(id),
          ));
      const symbol = this.checker.getSymbolAtLocation(decl.name);
      // A page ArrayBuffer is copied in at its binding (a project decision, 2026-10-19), never kept as a page handle: the
      // standard path binds it as dyn (the adopted compiled buffer every view aliases).
      const bindingType = this.typeOf(decl.name).getSymbol();
      const pageBuffer = browserTarget() && nativeDyn() && bindingType?.name === "ArrayBuffer" && this.isStdlibSymbol(bindingType);
      if (handleOnly && !pageBuffer && (!symbol || !this.globalsBySymbol.has(symbol))) {
        const init = this.lowerExpr(decl.initializer);
        if (init.type.kind === "jsval") {
          const local = this.declareLocal(decl.name, decl.name.text, JSVAL, isLet);
          return { kind: "varDecl", localId: local.id, init, loc: locOf(decl) };
        }
        // The CHECKED-DYNAMIC twin of the handle rescue (the runtime-world
        // local rule): an unmappable declared type over a dyn initializer
        // (`const first = plugins[0]` — the checker spells 'string |
        // object' while the read is a dyn keyed read) keeps the binding
        // dyn; typed use sites ride validated extractions and the routed
        // engine ops, exactly the JSON.parse-binding story.
        if (mapped === null && init.type.kind === "dyn") {
          const local = this.declareLocal(decl.name, decl.name.text, DYN, isLet);
          return { kind: "varDecl", localId: local.id, init, loc: locOf(decl) };
        }
        if (mapped === null && !tsUntyped()) this.badType(decl.name, this.typeOf(decl.name));
        // A mappable declared type with a non-island initializer: the
        // standard path owns it (the initializer lowered clean; re-running
        // it re-produces the same IR with no duplicate diagnostics).
      }
    }
    return lowerVarDecl(this, decl, isLet);
  }

  lowerSwitch(stmt: ts.SwitchStatement): IrStmt {
    return lowerSwitch(this, stmt);
  }

  lowerTry(stmt: ts.TryStatement): IrStmt {
    return lowerTry(this, stmt);
  }

  lowerExprStatement(expr: ts.Expression): IrStmt {
    const stmt = lowerExprStatement(this, expr);
    // A host value's result that the statement discards is not checked against its declared type: JavaScript never
    // looks at it (Electron's app.setAsDefaultProtocolClient answers a boolean, a host that answers undefined is
    // still called the same way).
    if (stmt.kind === "exprStmt" && stmt.expr.kind === "jsExit" && stmt.expr.value.type.kind === "jsval") return { ...stmt, expr: stmt.expr.value };
    return stmt;
  }

  lowerForOf(stmt: ts.ForOfStatement): IrStmt {
    const optional = this.runtimeOptionalIdentifierValue(stmt.expression);
    if (optional?.present.kind !== "string") return lowerForOf(this, stmt);
    const helper = this.narrowedArmHelper(optional.unionId, optional.present, locOf(stmt.expression));
    if (!helper) return lowerForOf(this, stmt);
    return this.withExpressionOverride(
      stmt.expression,
      { kind: "call", callee: helper, args: [optional.value], type: optional.present, loc: locOf(stmt.expression) },
      () => lowerForOf(this, stmt),
    );
  }

  lowerForStatement(stmt: ts.ForStatement): IrStmt {
    return lowerForStatement(this, stmt);
  }

  lowerCondition(expr: ts.Expression): IrExpr {
    return lowerCondition(this, expr);
  }

  ensureBool(e: IrExpr, node: ts.Expression): IrExpr {
    return ensureBool(this, e, node);
  }

  requireTruthyUnion(unionId: string, node: ts.Expression): void {
    return requireTruthyUnion(this, unionId, node);
  }

  eqComparableUnion(unionId: string): boolean {
    return eqComparableUnion(this, unionId);
  }

  /* ── expressions ──────────────────────────────────────────────────── */

  lowerExpr(expr: ts.Expression): IrExpr {
    return lowerExpr(this, expr);
  }

  lowerIntrinsicProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    // The builtin-spoke property extensions (Stats.mtimeMs,
    // SpawnSyncReturns.signal) claim their reads before the intrinsic
    // fallback's member fences fire for them.
    return lowerBuiltinExtraProperty(this, expr) ?? lowerIntrinsicProperty(this, expr);
  }

  /** True for the STANDARD LIBRARY's source files: the shipped ambient
   * .d.ts files (core + overrides + fallback), a lib.*.d.ts bundled with the typescript
   * package (asked via program.isSourceFileDefaultLibrary, never by path
   * matching), or the ADOPTED @types/node surface standing in for the
   * fallback (see loadProgram — the lowering tables recognize the same
   * members by name + this provenance, and everything else those files
   * declare hits the SC2020-family fence). The file half of every
   * supported-surface provenance check. */
  readonly isStdlibFile = (sf: ts.SourceFile): boolean =>
    // Browser target: DOM declarations are island types, not static stdlib.
    !(browserTarget() && (isDomLibFile(sf.fileName) || isNodeWebGlobalMirror(sf.fileName) || isNodeHostTypesFile(sf.fileName))) && (
    sf.fileName === this.ambient ||
    sf.fileName === this.overridesAmbient ||
    sf.fileName === this.fallbackAmbient ||
    this.program.isSourceFileDefaultLibrary(sf) ||
    (sf.isDeclarationFile && isNodeTypesPath(sf.fileName)));

  nodeTypesOnlySymbol(sym: ts.Symbol | null | undefined): boolean {
    return nodeTypesOnlySymbol(this, sym);
  }

  /** True for an npm package's shipped declaration files — under
   * node_modules but NOT the standard library (typescript's own lib files
   * live under node_modules too), or inside a registered workspace-linked
   * package (a node_modules symlink whose realpath'd files carry no
   * node_modules segment — workspace-registry.ts). The provenance half of the npm
   * typing rule (package types are island handles) and of the per-package
   * requires-dynamic attribution. */
  readonly isNpmFile = (sf: ts.SourceFile): boolean =>
    sf.isDeclarationFile &&
    (sf.fileName.includes("/node_modules/") || workspacePackageOfPath(sf.fileName) !== null) &&
    !this.isStdlibFile(sf);

  npmPackageOf(type: ts.Type): string | null {
    return npmPackageOf(this, type);
  }

  npmMemberFence(access: ts.PropertyAccessExpression): void {
    return npmMemberFence(this, access);
  }

  npmPackageOfSymbol(sym: ts.Symbol | undefined): string | null {
    return npmPackageOfSymbol(this, sym);
  }

  isStdlibMember(access: ts.PropertyAccessExpression): boolean {
    return isStdlibMember(this, access);
  }

  isStdlibSymbol(symbol: ts.Symbol | undefined): boolean {
    if (!symbol) return false;
    const cached = this.stdlibSymbols.get(symbol);
    if (cached !== undefined) return cached;
    // A compilation's checker declarations and library provenance are fixed.
    // Global alias and narrowing state remain outside this symbol-only cache.
    const result = isStdlibSymbol(this, symbol);
    this.stdlibSymbols.set(symbol, result);
    return result;
  }

  /** Whether `expr` is statically a lib.dom interface value (its type is declared in a
   * lib.dom*.d.ts; @types/node merging its own EventTarget/AbortSignal into the same
   * interface does not change that): on a native host such a value is the page's. */
  /** The name of the lib.dom interface `expr` is statically typed as, or undefined. */
  domInterfaceName(expr: ts.Expression): string | undefined {
    if (!this.isDomTyped(expr)) return undefined;
    return this.checker.getNonNullableType(this.typeOf(expr)).getSymbol()?.name;
  }

  isDomTyped(expr: ts.Expression): boolean {
    let t = this.typeOf(expr);
    t = this.checker.getNonNullableType(t);
    const symbol = t.getSymbol();
    // (A DOM interface the native host's compiled code implements itself: URLSearchParams values are compiled objects there.)
    if (symbol?.name?.startsWith("URLSearchParams") && hostHandlesEnabled()) return false;
    const decls = symbol ? this.checker.declarationsOf(symbol) : [];
    return decls.some((d) => /[\\/]lib\.dom[a-z.]*\.d\.ts$/.test(d.getSourceFile().fileName));
  }

  /** Whether `expr` is statically a page value: a lib.dom interface, or a union whose every arm is one
   * (`HTMLInputElement | HTMLTextAreaElement`). */
  isPageTyped(expr: ts.Expression): boolean {
    if (this.isDomTyped(expr)) return true;
    const t = this.checker.getNonNullableType(this.typeOf(expr));
    if (!t.isUnionType()) return false;
    return ts.constituentTypes(t).every((arm) => {
      const symbol = arm.getSymbol();
      if (!symbol || (symbol.name.startsWith("URLSearchParams") && hostHandlesEnabled())) return false;
      return this.checker.declarationsOf(symbol).some((d) => /[\\/]lib\.dom[a-z.]*\.d\.ts$/.test(d.getSourceFile().fileName));
    });
  }

  isStdlibGlobal(expr: ts.Expression, name: string): boolean {
    return isStdlibGlobal(this, expr, name);
  }

  stdlibGlobalMember(access: ts.PropertyAccessExpression, name: string): string | null {
    return stdlibGlobalMember(this, access, name);
  }

  lowerArrayLiteral(expr: ts.ArrayLiteralExpression, expected?: (IrType & { kind: "array" }) | (IrType & { kind: "record" })): IrExpr {
    return lowerArrayLiteral(this, expr, expected);
  }

  lowerObjectLiteral(expr: ts.ObjectLiteralExpression, expected?: IrType & { kind: "record" }): IrExpr {
    const reads = this.earlyKeyReads(expr.properties.map((p) => p.name));
    const lowered = lowerObjectLiteral(this, expr, expected);
    return reads.length === 0 ? lowered : { kind: "seqExpr", stmts: reads, result: lowered, type: lowered.type, loc: lowered.loc };
  }

  lowerShorthandValue(prop: ts.ShorthandPropertyAssignment): IrExpr {
    return lowerShorthandValue(this, prop);
  }

  rejectThisInObjectMethod(node: ts.Node): void {
    return rejectThisInObjectMethod(this, node);
  }

  lowerElementAccess(expr: ts.ElementAccessExpression): IrExpr {
    if (
      ts.isPropertyAccessExpression(expr.expression) &&
      ts.isIdentifier(expr.expression.expression) &&
      expr.expression.expression.text === "require" &&
      expr.expression.name.text === "cache"
    ) {
      return lowerElementAccess(this, expr);
    }
    // `x?.[k]`: the receiver may be undefined; the optional chain's guard
    // must see it unnarrowed (a checked extraction here would throw on the
    // undefined the `?.` exists to short-circuit). The chain re-enters this
    // read with its guarded receiver bound.
    const receiver = expr.questionDotToken && !this.chainHandled.has(expr) ? null : this.runtimeOptionalIdentifierValue(expr.expression);
    const receiverValue: IrExpr | null = receiver && (receiver.present.kind === "array" || receiver.present.kind === "record")
      ? ((): IrExpr | null => {
          const helper = this.narrowedArmHelper(receiver.unionId, receiver.present, locOf(expr.expression));
          return helper ? { kind: "call" as const, callee: helper, args: [receiver.value], type: receiver.present, loc: locOf(expr.expression) } : null;
        })()
      : null;
    if (receiverValue && receiver?.present.kind === "record" && ts.isNumericLiteral(expr.argumentExpression)) {
      const shape = this.shapes.get(receiver.present.shapeId);
      const index = expr.argumentExpression.text;
      const field = shape?.tuple ? shape.fields.find((candidate) => candidate.name === String(Number(index))) : undefined;
      if (field) {
        const read: IrExpr = {
          kind: "recordGet",
          obj: receiverValue,
          shapeId: receiver.present.shapeId,
          field: field.name,
          type: field.type,
          loc: locOf(expr),
        };
        if (
          expr.parent && ts.isTypeOfExpression(expr.parent) &&
          (field.type.kind === "f64" || field.type.kind === "bool" || field.type.kind === "string")
        ) {
          return { kind: "dynFrom", value: read, type: DYN, loc: locOf(expr) };
        }
        return read;
      }
    }
    const key = this.runtimeOptionalIdentifierValue(expr.argumentExpression);
    const keyValue = key?.present.kind === "string" ? this.ensureString(key.value, expr.argumentExpression) : null;
    const lower = (): IrExpr => lowerElementAccess(this, expr);
    const withKey = (): IrExpr => keyValue ? this.withExpressionOverride(expr.argumentExpression, keyValue, lower) : lower();
    return receiverValue ? this.withExpressionOverride(expr.expression, receiverValue, withKey) : withKey();
  }

  lowerRecordKeyRead(
    expr: ts.ElementAccessExpression,
    shapeId: string,
    shape: IrRecordShape,
    includeUndefined = false,
  ): IrExpr {
    return lowerRecordKeyRead(this, expr, shapeId, shape, includeUndefined);
  }

  lowerElementWrite(expr: ts.BinaryExpression): IrStmt {
    return lowerElementWrite(this, expr);
  }

  ensureString(e: IrExpr, node: ts.Node): IrExpr {
    return ensureString(this, e, node);
  }

  lowerTemplate(expr: ts.TemplateExpression): IrExpr {
    return lowerTemplate(this, expr);
  }

  lowerAsExpression(expr: ts.AsExpression | ts.TypeAssertion): IrExpr {
    // ISLAND value cast to a PROMISE type (`factory(opts) as Promise<Mod>`
    // — the Node-typed async-API shape): promises never have a validated
    // exit, so instead of refusing the build the cast DEFERS the failure
    // to runtime — island.castFail evaluates the value (its side effects
    // are real) and throws a catchable TypeError naming the target, so
    // typed-but-never-executed code (a wasm decode path behind a
    // rejecting import) still compiles and a reached cast fails loudly at
    // the exact site. Claimed only when the source is island-typed by the
    // checker (jsval, or a promise whose inner is a handle); a source
    // that lowers to a real static promise keeps erasure — the standard
    // path's rule for non-island inners. Static builds keep their
    // per-site diagnostics.
    if (this.dynamic) {
      const srcMapped = this.mapTypeOf(this.typeOf(expr.expression));
      const island =
        srcMapped?.kind === "jsval" ||
        (srcMapped?.kind === "promise" && srcMapped.inner.kind === "jsval");
      if (island) {
        const targetTs = this.checker.getTypeFromTypeNode(expr.type);
        const target = this.mapTypeOf(targetTs);
        if (target?.kind === "promise") {
          const inner = this.lowerExpr(expr.expression);
          if (inner.type.kind !== "jsval") return inner; // static promise: erasure
          const loc = locOf(expr);
          const name: IrExpr = {
            kind: "strLit", value: this.fmt(target), type: STRING, loc,
          };
          return { kind: "libCall", fn: "island.castFail", args: [inner, name], type: target, loc };
        }
      }
    }
    return lowerAsExpression(this, expr);
  }

  lowerPrefixUnary(expr: ts.PrefixUnaryExpression): IrExpr {
    return lowerPrefixUnary(this, expr);
  }

  lowerBinary(expr: ts.BinaryExpression): IrExpr {
    return lowerBinary(this, expr);
  }

  lowerCaughtTypeofTest(expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    return lowerCaughtTypeofTest(this, expr, loc);
  }

  caughtRead(node: ts.Identifier, local: IrLocal, loc: SrcLoc): IrExpr {
    return caughtRead(this, node, local, loc);
  }

  caughtLocalOf(node: ts.Expression): IrLocal | null {
    return caughtLocalOf(this, node);
  }

  caughtToString(node: ts.Expression): IrExpr | null {
    return caughtToString(this, node);
  }

  lowerInstanceOf(expr: ts.BinaryExpression, loc: SrcLoc): IrExpr {
    const lower = (): IrExpr => this.readEarlyClassOperand(expr.right, this.withRuntimeOptionalClassValue(expr.right, () => lowerInstanceOf(this, expr, loc)));
    if (!ts.isIdentifier(expr.right) || this.mapTypeOf(this.typeOf(expr.right))?.kind !== "classval") {
      return lower();
    }
    const optionalLeft = this.runtimeOptionalIdentifierValue(expr.left);
    const left = optionalLeft?.value ?? (ts.isElementAccessExpression(expr.left) ? this.lowerExpr(expr.left) : null);
    if (!left) return lower();
    if (left.type.kind !== "union" || this.armTag(left.type.unionId, UNDEFINED_T) < 0) return lower();
    const present = this.stripUndefinedArm(left.type);
    if (present.kind !== "object") return lower();
    const undefinedTag = this.armTag(left.type.unionId, UNDEFINED_T);
    const valueTag = this.armTag(left.type.unionId, present);
    if (undefinedTag < 0 || valueTag < 0) return lower();
    const stable = this.declareHiddenLocal("%instanceofLeft", left.type);
    const value = varRef(stable.id, left.type, locOf(expr.left));
    const optionalRight = this.runtimeOptionalIdentifierValue(expr.right);
    let right: IrExpr;
    if (optionalRight?.present.kind === "classval") {
      const helper = this.narrowedArmHelper(optionalRight.unionId, optionalRight.present, locOf(expr.right));
      if (!helper) return lower();
      right = { kind: "call", callee: helper, args: [optionalRight.value], type: optionalRight.present, loc: locOf(expr.right) };
    } else {
      right = this.lowerExpr(expr.right);
    }
    if (right.type.kind !== "classval") return lower();
    const stableRight = this.declareHiddenLocal("%instanceofRight", right.type);
    const rightValue = varRef(stableRight.id, right.type, locOf(expr.right));
    const body = this.withExpressionOverride(expr.left, {
      kind: "unionNarrow", unionId: left.type.unionId, tag: valueTag, value, type: present, loc: locOf(expr.left),
    }, () => this.withExpressionOverride(expr.right, rightValue, () => lowerInstanceOf(this, expr, loc)));
    return {
      kind: "seqExpr",
      stmts: [
        { kind: "varDecl", localId: stable.id, init: left, loc: locOf(expr.left) },
        { kind: "varDecl", localId: stableRight.id, init: right, loc: locOf(expr.right) },
      ],
      result: {
        kind: "ternary",
        cond: { kind: "unionIsTag", unionId: left.type.unionId, tag: undefinedTag, negated: false, value, type: BOOL, loc },
        then: { kind: "boolLit", value: false, type: BOOL, loc },
        else_: body,
        type: BOOL,
        loc,
      },
      type: BOOL,
      loc,
    };
  }

  private withRuntimeOptionalClassValue<T>(node: ts.Expression, lower: () => T): T {
    if (this.mapTypeOf(this.typeOf(node))?.kind !== "classval") return lower();
    const optional = this.runtimeOptionalIdentifierValue(node);
    if (optional?.present.kind !== "classval") return lower();
    const helper = this.narrowedArmHelper(optional.unionId, optional.present, locOf(node));
    if (!helper) return lower();
    return this.withExpressionOverride(
      node,
      { kind: "call", callee: helper, args: [optional.value], type: optional.present, loc: locOf(node) },
      lower,
    );
  }

  /** The last successful probe of a method call's receiver (lowerDynReceiverMethodCall lowers it to ask whether a
   * checker-typed receiver's VALUE is checked-dynamic) with what it ran under, so the form that then claims the call
   * (lowerArrayMethodCall) takes that value instead of lowering the receiver again. Lowering it once per form made a
   * chain of array methods cost three lowerings per link, 3^n for n links (after upstream 7ffedc5d0e/acb7dd2856,
   * #3244, which keeps the dispatched receiver for every form). Reused only for the same node, in the same function
   * context, under the same type bindings and with the same expression overrides in force. */
  probedReceiver: { node: ts.Expression; value: IrExpr; ctx: unknown; bindings: unknown; overrides: number } | null = null;
  noteProbedReceiver(node: ts.Expression, value: IrExpr): void {
    this.probedReceiver = { node, value, ctx: this.ctx, bindings: this.typeParamBindings, overrides: this.chainRecvByNode.size };
  }
  takeProbedReceiver(node: ts.Expression): IrExpr | null {
    const probed = this.probedReceiver;
    this.probedReceiver = null;
    if (process.env["SCRIPTC_RECEIVER_ONCE"] === "0") return null;
    return probed !== null && probed.node === node && probed.ctx === this.ctx && probed.bindings === this.typeParamBindings &&
      probed.overrides === this.chainRecvByNode.size && !this.chainRecvByNode.has(node) ? probed.value : null;
  }

  withExpressionOverride<T>(node: ts.Expression, value: IrExpr, lower: () => T): T {
    const previous = this.chainRecvByNode.get(node);
    this.chainRecvByNode.set(node, value);
    try {
      return lower();
    } finally {
      if (previous) this.chainRecvByNode.set(node, previous);
      else this.chainRecvByNode.delete(node);
    }
  }

  lowerCall(expr: ts.CallExpression): IrExpr {
    // A receiver probe serves only the call whose dispatch made it (probedReceiver).
    this.probedReceiver = null;
    // Ambient fetch (native in static builds, island-backed under
    // --dynamic) and dynamic import() claim their calls before the general
    // dispatch. The general identifier-call paths have no lowering for a
    // promise-returning ambient global, and `import` is a keyword callee no
    // identifier path matches.
    return (
      lowerFfiCall(this, expr) ??
      lowerFetchCall(this, expr) ??
      lowerStaticFetchCompanionCall(this, expr) ??
      lowerStaticAbortControllerCall(this, expr) ??
      lowerStaticAbortSignalListenerCall(this, expr) ??
      lowerStaticReadableStreamCancelCall(this, expr) ??
      lowerStaticReadableStreamControllerCall(this, expr) ??
      lowerStaticReadableStreamReaderCall(this, expr) ??
      lowerStaticResponseCall(this, expr) ??
      lowerFetchElementMethodCall(this, expr) ??
      lowerDynamicImportCall(this, expr) ??
      lowerCall(this, expr)
    );
  }

  isTopLevelFnSymbol(ident: ts.Identifier): boolean {
    return isTopLevelFnSymbol(this, ident);
  }

  lowerNestedFunctionDecl(stmt: ts.FunctionDeclaration): IrStmt {
    return lowerNestedFunctionDecl(this, stmt);
  }

  lambdaSignature(node: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration,): { shapes: ParamShape[]; funcType: IrType & { kind: "func" } } {
    return lambdaSignature(this, node);
  }

  lowerLambda(node: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration,): IrExpr {
    return lowerLambda(this, node);
  }

  lowerArrayMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerArrayMethodCall(this, call, access);
  }

  lowerMapMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerMapMethodCall(this, call, access);
  }

  lowerMapForEachCall(call: ts.CallExpression,
    receiver: IrExpr,
    mapT: IrType & { kind: "map" },): IrExpr {
    return lowerMapForEachCall(this, call, receiver, mapT);
  }

  buildMapForEachFn(name: string,
    mapT: IrType & { kind: "map" },
    arity: number,
    fnRet: IrType,
    loc: SrcLoc,): IrFunction {
    return buildMapForEachFn(this, name, mapT, arity, fnRet, loc);
  }

  lowerSetMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerSetMethodCall(this, call, access);
  }

  lowerSetForEachCall(call: ts.CallExpression,
    receiver: IrExpr,
    setT: IrType & { kind: "set" },): IrExpr {
    return lowerSetForEachCall(this, call, receiver, setT);
  }

  buildSetForEachFn(name: string,
    setT: IrType & { kind: "set" },
    arity: number,
    fnRet: IrType,
    loc: SrcLoc,): IrFunction {
    return buildSetForEachFn(this, name, setT, arity, fnRet, loc);
  }

  lowerRegexLiteral(expr: ts.RegularExpressionLiteral): IrExpr {
    return lowerRegexLiteral(this, expr);
  }

  lowerRegexMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerRegexMethodCall(this, call, access);
  }

  lowerStringMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerStringMethodCall(this, call, access);
  }

  lowerBytesNew(expr: ts.NewExpression, symbol: ts.Symbol | null | undefined): IrExpr | null {
    return lowerBytesNew(this, expr, symbol);
  }

  lowerBytesMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerBytesMethodCall(this, call, access);
  }

  lowerBufferStaticCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerBufferStaticCall(this, call, access);
  }

  fieldTarget(access: ts.PropertyAccessExpression): FieldTarget | null {
    return fieldTarget(this, access);
  }

  uniqueSymbolKeyOf(key: ts.Expression): { sym: ts.Symbol; fieldName: string } | null {
    return uniqueSymbolKeyOf(this, key);
  }

  foldedStringKeyOf(expr: ts.Expression): string | null {
    return foldedStringKeyOf(this, expr);
  }

  accessorCall(className: string,
    member: string,
    obj: IrExpr,
    extraArgs: IrExpr[],
    ret: IrType,
    loc: SrcLoc,): IrExpr {
    return accessorCall(this, className, member, obj, extraArgs, ret, loc);
  }

  classIteratorOf(t: IrType): ClassIteratorInfo | null {
    return classIteratorOf(this, t);
  }

  classIteratorOpenCall(cit: ClassIteratorInfo, recv: IrExpr, loc: SrcLoc): IrExpr {
    return classIteratorOpenCall(this, cit, recv, loc);
  }

  classIteratorNextCall(cit: ClassIteratorInfo, itRef: IrExpr, loc: SrcLoc): IrExpr {
    return classIteratorNextCall(this, cit, itRef, loc);
  }

  classIteratorDrainCall(src: IrExpr, loc: SrcLoc, elemT?: IrType): IrExpr | null {
    return classIteratorDrainCall(this, src, loc, elemT);
  }

  classIteratorRestDrainCall(cit: ClassIteratorInfo, itVal: IrExpr, loc: SrcLoc): IrExpr {
    return classIteratorRestDrainCall(this, cit, itVal, loc);
  }

  fieldGetExpr(target: FieldTarget, loc: SrcLoc, blame: ts.Node): IrExpr {
    return fieldGetExpr(this, target, loc, blame);
  }

  fieldWriteType(target: FieldTarget): IrType {
    return fieldWriteType(this, target);
  }
  fieldSetStmt(target: FieldTarget, value: IrExpr, loc: SrcLoc, blame: ts.Node): IrStmt {
    return fieldSetStmt(this, target, value, loc, blame);
  }

  lowerFieldCompound(access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    op: CompoundOp,
    rhsNode: ts.Expression | null,
    loc: SrcLoc,): IrStmt {
    return lowerFieldCompound(this, access, op, rhsNode, loc);
  }

  errorConstructorArgs(args: readonly ts.Expression[], loc: SrcLoc, blame: ts.Node): IrExpr[] {
    return errorConstructorArgs(this, args, loc, blame);
  }

  inheritsBuiltinErrorCtor(info: ClassInfo): boolean {
    return inheritsBuiltinErrorCtor(this, info);
  }

  inheritsBuiltinEmitterCtor(info: ClassInfo): boolean {
    return inheritsBuiltinEmitterCtor(this, info);
  }

  lowerNew(expr: ts.NewExpression): IrExpr {
    // `new Uint8Array(handle)` (and the other typed-array ctors) over an
    // ISLAND argument: the construction is an ENGINE operation — the
    // engine's own constructor over the engine's own value (an Emscripten
    // factory's `wasmBinary: new Uint8Array(buf)` where buf came off an
    // island readFileSync) — and the instance stays a handle. The static
    // bytes ctor cannot claim it (bytes never cross the boundary), so
    // this preempts only when the single argument is island-typed;
    // every static form keeps the standard path.
    if (
      this.dynamic &&
      ts.isIdentifier(expr.expression) &&
      expr.arguments?.length === 1 &&
      !ts.isSpreadElement(expr.arguments[0]!) &&
      /^(Uint8|Uint8Clamped|Int8|Uint16|Int16|Uint32|Int32|Float32|Float64|BigInt64|BigUint64)Array$/.test(
        expr.expression.text,
      ) &&
      this.isStdlibSymbol(this.resolveValueSymbol(expr.expression) ?? undefined) &&
      this.isIslandExpr(expr.arguments[0]!) &&
      // Native object model, browser: a page ArrayBuffer is copied in at the crossing (a project decision, 2026-10-19), so the
      // static constructor views the adopted buffer instead of the page building an unaliased view.
      !(browserTarget() && nativeDyn() && isPageArrayBufferType(this, expr.arguments[0]!)) &&
      // experimentalPageBuffersStayPage: JavaScript's view over a possible page buffer is decided at run time (lowerBytesNew).
      !(pageBuffersStayPageEnabled() && isJsSourceFile(expr.getSourceFile()))
    ) {
      // The native host island, an untyped argument: a compiled ArrayBuffer the host handed back (a
      // WebAssembly.Memory's) is viewed, not copied by the page's construction (untypedArgViewOf).
      if (browserTarget() && nativeDyn() && llvmLaneTarget() && (this.typeOf(expr.arguments[0]!).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) {
        const view = untypedArgViewOf(this, expr, expr.expression.text);
        if (view) return view;
      }
      const loc = locOf(expr);
      const ctor: IrExpr = {
        kind: "jsOp", op: "globalGet", name: expr.expression.text, args: [], type: JSVAL, loc,
      };
      const arg = this.lowerExpr(expr.arguments[0]!);
      const made: IrExpr = { kind: "jsOp", op: "construct", args: [ctor, arg], type: JSVAL, loc };
      // Over a page ArrayBuffer the engine instance is a VIEW of that storage:
      // it may stay a handle, but copied into compiled bytes it would stop
      // aliasing (see refusePageViewExit). A fresh buffer has no other referent.
      if (isPageArrayBufferType(this, expr.arguments[0]!) && !isFreshPageArrayBuffer(this, expr.arguments[0]!)) this.pageViews.set(made, expr);
      return made;
    }
    const builtin = lowerAbortControllerNew(this, expr) ?? lowerFetchWebNew(this, expr) ?? lowerResponseNew(this, expr) ?? lowerStaticReadableStreamNew(this, expr);
    return builtin ?? this.withRuntimeOptionalClassValue(expr.expression, () => lowerNew(this, expr));
  }

  lowerFieldRead(expr: ts.PropertyAccessExpression): IrExpr | null {
    // `C.x` static reads first (the receiver is a CLASS, not an instance
    // — the instance field path below could never claim it), then static
    // access through class VALUES (classval-typed bindings).
    return lowerStaticFieldRead(this, expr) ?? lowerClassValueProperty(this, expr) ?? lowerFieldRead(this, expr);
  }

  lowerUnionProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerUnionProperty(this, expr);
  }

  lowerRecordFieldCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerRecordFieldCall(this, call, access);
  }

  lowerObjectMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerObjectMethodCall(this, call, access);
  }

  lowerSuperMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr {
    return lowerSuperMethodCall(this, call, access);
  }

  superThisRef(access: ts.PropertyAccessExpression): { thisRef: IrExpr; base: ClassInfo } {
    return superThisRef(this, access);
  }

  lowerSuperAccessorRead(access: ts.PropertyAccessExpression): IrExpr {
    return lowerSuperAccessorRead(this, access);
  }

  lowerSuperAccessorWrite(access: ts.PropertyAccessExpression,
    rhs: ts.Expression,
    loc: SrcLoc,): IrStmt {
    return lowerSuperAccessorWrite(this, access, rhs, loc);
  }

  /* ── comptime (compile-time evaluation) ───────────────────────────── */

  lowerComptime(expr: ts.CallExpression): IrExpr {
    return lowerComptime(this, expr);
  }

  comptimeBakeable(t: IrType): boolean {
    return comptimeBakeable(this, t);
  }

  rejectComptimeCaptures(cb: ts.ArrowFunction | ts.FunctionExpression): void {
    return rejectComptimeCaptures(this, cb);
  }

  comptimeValueToIr(value: unknown,
    expected: IrType,
    path: string,
    blame: ts.Node,): IrExpr {
    return comptimeValueToIr(this, value, expected, path, blame);
  }

  isConsoleLog(call: ts.CallExpression): boolean {
    return isConsoleLog(this, call);
  }

  consoleCallMember(call: ts.CallExpression): "log" | "info" | "debug" | "error" | "warn" | null {
    return consoleCallMember(this, call);
  }

  /* ── standard library (process + node:fs) ─────────────────────────── */

  builtinImportOf(ident: ts.Identifier): { module: string; member: string } | null {
    return builtinImportOf(this, ident);
  }

  /** The namespace-import twin of builtinImportOf's provenance rule:
   * resolves an expression to the supported builtin MODULE whose members
   * it exposes — an identifier declared by `import * as ns from "node:fs"`
   * (through the symbol, so shadowing locals never match), or a nested
   * member access that IS a module in its own right (`fs.promises` — the
   * same object as node:fs/promises, Node's rule). Null otherwise. */
  builtinNamespaceModuleOf(expr: ts.Expression): string | null {
    // Default and CommonJS process bindings alias the global object, whose
    // methods and properties keep their existing process lowerings.
    if (stdlibGlobalNameOf(this, expr) === "process") return null;
    const imported = ts.isIdentifier(expr) ? this.builtinImportOf(expr) : null;
    if (imported?.module === "util" && imported.member === "types") return "util/types";
    const stored = ts.isIdentifier(expr)
      ? (this.peekLocal(expr)?.type ?? this.globalOf(expr)?.type)
      : undefined;
    const mapped = stored ?? this.mapTypeOf(this.typeOf(expr));
    if (mapped?.kind === "moduleNs" && mapped.moduleId.startsWith("builtin:")) {
      return mapped.moduleId.slice("builtin:".length);
    }
    if (ts.isIdentifier(expr)) {
      const symbol = this.checker.getSymbolAtLocation(expr);
      const decl = symbol ? this.checker.declarationsOf(symbol)[0] : undefined;
      if (!decl) return null;
      // The CommonJS twin: `const fs = require("fs")` binds the same
      // namespace surface as `import * as fs from "node:fs"` — and the
      // createRequire spelling (`const fs = require("node:fs")` through a
      // createRequire binding, the fallback-typed cast idiom stripped)
      // binds it too.
      if (ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) && decl.initializer) {
        const spec = requireSpecOf(decl.initializer);
        if (spec !== null) return canonicalBuiltinModule(spec);
        const init = stripTypeCasts(decl.initializer);
        if (ts.isCallExpression(init)) {
          const cr = createRequireSpecOf(this, init);
          if (cr !== null && cr.spec !== null) return canonicalBuiltinModule(cr.spec);
        }
        return null;
      }
      // A DESTRUCTURED sub-namespace binding — `const { promises } =
      // fs` / `= require('fs')`: the member is itself a supported module
      // ("fs/promises"), so the binding carries that module's namespace
      // surface. canonicalBuiltinModule gates the composition (an
      // ordinary destructured FUNCTION binding composes to an unknown
      // name and answers null — builtinImportOf owns those).
      if (ts.isBindingElement(decl) && ts.isObjectBindingPattern(decl.parent) &&
          ts.isVariableDeclaration(decl.parent.parent) && decl.parent.parent.initializer !== undefined &&
          decl.propertyName === undefined && decl.initializer === undefined) {
        const name = decl.name;
        if (name === undefined || !ts.isIdentifier(name)) return null;
        const init = decl.parent.parent.initializer;
        const spec = requireSpecOf(init);
        const outer = spec !== null
          ? canonicalBuiltinModule(spec)
          : ts.isIdentifier(init) ? this.builtinNamespaceModuleOf(init) : null;
        if (outer !== null) return canonicalBuiltinModule(`${outer}/${name.text}`);
        return null;
      }
    }
    // The INLINE CommonJS spelling: `require("cluster").isPrimary` — the
    // call expression IS the module namespace (Node evaluates the member
    // off the module object; a supported module's members key the same
    // tables as any namespace binding).
    {
      const spec = requireSpecOf(expr);
      if (spec !== null) return canonicalBuiltinModule(spec);
    }
    // The createRequire spelling of the same inline form:
    // `require("node:path").join(...)` through a createRequire binding
    // (the fallback-typed cast idiom strips: `(require("x") as T).m`).
    {
      const inner = stripTypeCasts(expr);
      if (ts.isCallExpression(inner)) {
        const cr = createRequireSpecOf(this, inner);
        if (cr !== null && cr.spec !== null) return canonicalBuiltinModule(cr.spec);
      }
    }
    if (ts.isIdentifier(expr)) {
      const symbol = this.checker.getSymbolAtLocation(expr);
      const decl = symbol ? this.checker.declarationsOf(symbol)[0] : undefined;
      if (!decl) return null;
      // The DEFAULT-import twin: Node's default export of a CJS builtin
      // IS the module object, so `import path from "node:path"` exposes
      // exactly the namespace form's member surface for EVERY supported
      // builtin (preflight admits the spelling in JS sources, plus the
      // callable module objects — assert, events, test — everywhere).
      if (ts.isImportClause(decl) && decl.name) {
        const importDecl = decl.parent;
        if (ts.isImportDeclaration(importDecl) && ts.isStringLiteral(importDecl.moduleSpecifier)) {
          return canonicalBuiltinModule(importDecl.moduleSpecifier.text);
        }
      }
      if (!ts.isNamespaceImport(decl)) return null;
      const importDecl = decl.parent?.parent;
      if (!ts.isImportDeclaration(importDecl) || !ts.isStringLiteral(importDecl.moduleSpecifier)) return null;
      return canonicalBuiltinModule(importDecl.moduleSpecifier.text);
    }
    if (ts.isPropertyAccessExpression(expr) && !expr.questionDotToken && ts.isIdentifier(expr.expression)) {
      const outer = this.builtinNamespaceModuleOf(expr.expression);
      if (outer === null) return null;
      return canonicalBuiltinModule(`${outer}/${expr.name.text}`);
    }
    return null;
  }

  /** A member access on a supported builtin namespace import —
   * `fs.readFileSync`, `path.sep`, `fs.promises.readFile` — as the same
   * { module, member } shape builtinImportOf gives named imports, so both
   * import forms key the same lowering tables. Null for everything else. */
  builtinMemberOf(access: ts.PropertyAccessExpression): { module: string; member: string } | null {
    if (access.questionDotToken) return null;
    // Function-owned builtin members still require import provenance. A
    // user object named realpathSync must retain its ordinary method call.
    if (access.name.text === "native") {
      const owner = access.expression;
      const imported = ts.isIdentifier(owner) ? this.builtinImportOf(owner)
        : ts.isPropertyAccessExpression(owner) ? this.builtinMemberOf(owner) : null;
      if (imported?.module === "fs" && imported.member === "realpathSync") {
        return { module: "fs", member: "realpathSync.native" };
      }
    }
    const module = this.builtinNamespaceModuleOf(access.expression);
    if (module !== null) return { module, member: access.name.text };
    // The RE-EXPORT FACADE's namespace spelling: `import * as assert from
    // "./facade.js"` over `export { ok } from "node:assert"` (the formatter idiom's
    // universal/assert). The member's symbol is the facade's
    // ExportSpecifier, and builtinImportOf's alias chase answers the
    // builtin's own module/member — the same tables as a direct import;
    // ordinary property symbols are not aliases and never match.
    return ts.isIdentifier(access.name) ? builtinImportOf(this, access.name) : null;
  }

  /** `ns.member(...)` on a builtin namespace import: exactly the named-
   * import dispatch — the module tables for lowered members, the module-
   * qualified per-member fence for the rest. Null for non-namespace
   * callees (the call chain keeps trying). */
  lowerNamespaceBuiltinCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    const bi = this.builtinMemberOf(access);
    if (!bi) return null;
    // child_process.execFile's callback forms are special-cased rather
    // than table-backed, but namespace imports share the named-import
    // implementation and runtime callback adapter.
    if (bi.module === "child_process" && bi.member === "execFile") {
      return this.lowerExecFileCall(call, locOf(access));
    }
    // The timers spoke: `timers.setTimeout(...)` through a namespace or
    // require binding IS the global (Node's timers module re-exports
    // them) — the shared member lowering serves both spellings.
    if (bi.module === "timers") {
      const timersServed = lowerTimersMemberCall(this, call, bi.member, locOf(access));
      if (timersServed) return timersServed;
    }
    // The assert spoke owns node:assert wholesale (every call shape is
    // special-cased — optional messages, per-type comparisons, synthesized
    // deep-equality helpers).
    const assertServed = this.lowerAssertModuleCall(call, bi, locOf(access));
    if (assertServed) return assertServed;
    // The node:test spoke owns its module the same way (`test.skip(...)`
    // through the default import is a namespace-member call here).
    const testServed = this.lowerNodeTestModuleCall(call, bi, locOf(access));
    if (testServed) return testServed;
    // The util spoke owns inspect/format the same way (per-type
    // synthesized traversal helpers, compile-time format strings).
    const utilServed = this.lowerUtilModuleCall(call, bi, locOf(access));
    if (utilServed) return utilServed;
    // The dgram/dns spoke owns those modules for namespace imports too
    // (`import * as dns from "node:dns"` — portless's form): every call
    // shape is special-cased there, so it never rides the param tables.
    const dgramServed = this.lowerDgramDnsModuleCall(call, bi, locOf(access));
    if (dgramServed) return dgramServed;
    // The server-surface spoke owns net and http wholesale — the same
    // dispatch the named-import path takes (`net.createServer(...)` via
    // `import * as net` is portless's own spelling).
    const served = this.lowerNetModuleCall(call, bi, locOf(access));
    if (served) return served;
    // The stream spoke owns finished/pipeline the same way.
    const streamServed = lowerStreamModuleCall(this, call, bi, locOf(access));
    if (streamServed) return streamServed;
    // fs._toUnixTimestamp — off the param tables (an underscore-stable
    // internal), served by its own spoke before the table fence.
    const fsTs = this.lowerFsToUnixTimestampCall(call, bi, locOf(access));
    if (fsTs) return fsTs;
    // The fs validation-ladder spoke (checked-dynamic lane): misuse of
    // implemented-namespace members throws Node's typed errors instead
    // of meeting the table fence.
    const fsLadder = this.lowerFsLadderCall(call, bi, locOf(access));
    if (fsLadder) return fsLadder;
    // The crypto introspection statics (getFips and the name lists) bake
    // at the call site — no runtime entry exists to table.
    const cryptoServed = this.lowerCryptoModuleCall(call, bi, locOf(access));
    if (cryptoServed) return cryptoServed;
    const nodeModuleServed = lowerNodeModuleCall(this, call, bi, locOf(access));
    if (nodeModuleServed) return nodeModuleServed;
    const builtinFn = builtinModuleFnOf(this, bi.module, bi.member);
    if (!builtinFn) {
      this.noLowering(
        `${bi.module}.${bi.member}`,
        call,
        builtinFenceHintOf(bi.module, bi.member),
        this.checker.getSymbolAtLocation(access.name),
      );
    }
    return this.lowerBuiltinModuleCall(call, bi, builtinFn, locOf(access));
  }

  /** `ns.member` on a builtin namespace import as a VALUE: constants
   * (path.sep, os.EOL) read as interned string literals; fs.constants
   * access-mode bits bake as numbers exactly like the named-import form;
   * functions have no closure representation (call sites only); members
   * with no lowering fence with the module-qualified name. Null for
   * non-namespace receivers (the property chain keeps trying). */
  lowerNamespaceBuiltinProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    const loc = locOf(expr);
    // fs.constants.X_OK through the namespace: the same four POSIX
    // access-mode bits the named-import form bakes (lowerFsConstantsProperty).
    if (!expr.questionDotToken && ts.isPropertyAccessExpression(expr.expression)) {
      const inner = this.builtinMemberOf(expr.expression);
      if (inner && inner.module === "fs" && inner.member === "constants") {
        const MODES: Record<string, number | undefined> = { F_OK: 0, X_OK: 1, W_OK: 2, R_OK: 4, COPYFILE_EXCL: 1, COPYFILE_FICLONE: 2, COPYFILE_FICLONE_FORCE: 4 };
        const value = own(MODES, expr.name.text);
        if (value === undefined) {
          this.noLowering(
            `fs.constants.${expr.name.text}`,
            expr,
            "F_OK, R_OK, W_OK, X_OK, and COPYFILE_* are the lowered constants",
          );
        }
        return { kind: "numLit", value, type: F64, loc };
      }
    }
    const bi = this.builtinMemberOf(expr);
    if (!bi) return null;
    if ((bi.module === "path" || bi.module === "path/posix" || bi.module === "path/win32") &&
        (bi.member === "posix" || bi.member === "win32")) {
      // Native untyped code: the family's exports object, the one `require("node:path")` answers on that platform.
      const family = llvmLaneTarget() && nativeDyn() && isJsSourceFile(expr.getSourceFile()) ? builtinNamespaceValue(this, `path/${bi.member}`, "exports", loc) : null;
      return family ?? pathModuleValue(this, `path/${bi.member}`, loc);
    }
    // events.defaultMaxListeners READS the process-wide default (its
    // write twin routes through emitter.setDefaultMaxChk).
    if (bi.module === "events" && bi.member === "defaultMaxListeners") {
      return { kind: "libCall", fn: "emitter.getDefaultMax", args: [], type: F64, loc };
    }
    if (bi.module === "worker_threads") {
      const worker = lowerWorkerMetadata(this, bi.member, loc);
      if (worker) return worker;
    }
    const c = builtinModuleConstOf(this, bi.module, bi.member);
    if (c !== undefined) return builtinConstLit(c, loc);
    // module.builtinModules through a namespace binding — the baked
    // Node v24 list, a fresh string[] per read.
    if (bi.module === "module" && bi.member === "builtinModules") {
      return builtinModulesArrayLit(loc);
    }
    if (bi.module === "http" && bi.member === "METHODS") {
      return { kind: "libCall", fn: "http.methods", args: [], type: arrayOf(STRING), loc };
    }
    if (bi.module === "http" && bi.member === "STATUS_CODES") {
      return { kind: "libCall", fn: "http.statusCodes", args: [], type: DYN, loc };
    }
    // tls.rootCertificates through the namespace: the same runtime-valued
    // constant the named-import read lowers to.
    {
      const roots = lowerTlsRootCertificates(this, bi, loc);
      if (roots) return roots;
    }
    // Builtin values admitted by an explicit surface-table contract use
    // the same interned native closures in TypeScript and JavaScript.
    {
      const callable = this.lowerBuiltinCallableValue(bi, loc);
      if (callable) return callable;
    }
    if (bi.member === "constants" && bi.module === "fs") {
      // A bare `fs.constants` read (not one of the baked bits above).
      this.noLowering(`fs.constants`, expr, "F_OK, R_OK, W_OK, X_OK, and COPYFILE_* are the lowered constants");
    }
    if (builtinModuleFnOf(this, bi.module, bi.member)) {
      this.unsupported(
        "SC1090",
        expr,
        `library functions as values (call '${expr.getText()}' directly)`,
      );
    }
    this.noLowering(
      `${bi.module}.${bi.member}`,
      expr,
      builtinFenceHintOf(bi.module, bi.member),
      this.checker.getSymbolAtLocation(expr.name),
    );
  }

  /** Materialize one explicitly value-callable table entry as an interned
   * synthetic module function. Direct calls never use this path: they keep
   * their existing validated libCall lowering. The value descriptor is
   * deliberately narrower than table membership because many table rows
   * are only dispatch sentinels for call-site-specific lowering. */
  lowerBuiltinCallableValue(
    bi: { module: string; member: string },
    loc: SrcLoc,
  ): IrExpr | null {
    if (bi.module === "util" && bi.member === "types") return utilTypesModuleValue(this, loc);
    if (bi.module === "util/types" && builtinModuleFnOf(this, bi.module, bi.member)) return lowerUtilTypeValue(this, bi.member, loc);
    if (bi.module === "util" && bi.member === "getSystemErrorMap") return lowerSystemErrorMapValue(this, loc);
    if (bi.module === "fs" && builtinModuleFnOf(this, bi.module, bi.member)?.fn === "fs.callbackCall") {
      return { kind: "libCall", fn: "fs.callbackValue", args: [{ kind: "strLit", value: bi.member, type: STRING, loc }], type: DYN, loc };
    }
    const fn = builtinModuleFnOf(this, bi.module, bi.member);
    const native = fn ? this.lowerNativeCallableValue(fn, `${bi.module}.${bi.member}`, loc) : null;
    if (native) return native;
    // A synchronous fs function with no value contract of its own (mkdirSync, statSync, readFileSync, ...), whose
    // callback form is a value: the runtime runs that form's work, returning its result and throwing its error.
    if (fn && bi.module === "fs" && bi.member.endsWith("Sync") && builtinModuleFnOf(this, "fs", bi.member.slice(0, -4))?.fn === "fs.callbackCall") {
      return { kind: "libCall", fn: "fs.callbackValue", args: [{ kind: "strLit", value: bi.member, type: STRING, loc }], type: DYN, loc };
    }
    return null;
  }

  lowerNativeCallableValue(fn: BuiltinModuleFn, display: string, loc: SrcLoc): IrExpr | null {
    // Browser target: a standard-library function taken as a value is the
    // page's own function (exact arity, rest and `this` behaviour).
    const engineMember = /^(Object|Reflect|Math|Number|String|Array|JSON|Promise|Symbol|Date)\.([A-Za-z]+)$/.exec(display);
    // (Math's numeric members have a compiled closure: the web host adopts the page's function onto it, so identity holds.)
    // (Object's statics are compiled closures on the native host, which has no page Object; without a JavaScript engine
    // there is no page Date either, nor, for untyped code, any of the others.)
    if (browserTarget() && engineMember && !(engineMember[1] === "Math" && fn.valueParams) && !((hostHandlesEnabled() || nativePageWithoutEngine()) && engineMember[1] === "Object" && fn.valueParams) &&
        !(nativePageWithoutEngine() && fn.valueParams && (engineMember[1] === "Date" || nativeAnyEnabled()))) {
      return { kind: "jsOp", op: "getProp", name: engineMember[2]!, args: [{ kind: "jsOp", op: "globalGet", name: engineMember[1]!, args: [], type: JSVAL, loc }], type: JSVAL, loc };
    }
    const valueParams = fn.valueParams;
    if (!valueParams) return null;
    const shapes: ParamShape[] = valueParams.map((param): ParamShape => {
      if (param.mode === "rest") return { mode: "rest", type: arrayOf(param.type) };
      if (param.mode === "optional") {
        if (param.type.kind === "dyn" && param.defaultValue === undefined) return { mode: "omittable", type: DYN };
        return { mode: "omittable", type: this.withUndefinedArm(param.type), bodyType: param.type };
      }
      return { mode: "required", type: param.type };
    });
    const funcType = funcTypeFromParamShapes(shapes, fn.result);
    const adapterShape = valueParams
      .map((param) => param.mode === "optional" ? `${param.mode}:${param.defaultValue}` : param.mode)
      .join(",");
    const key = `${fn.fn}:${typeKey(funcType)}:${adapterShape}`;
    let fnName = this.builtinCallableValueFns.get(key);
    if (!fnName) {
      fnName = keyedHelperName(this, `%builtin.value.${fn.fn}`, key);
      this.builtinCallableValueFns.set(key, fnName);
      const params = funcType.params.map((type, index) => ({
        localId: `arg.${index}`,
        name: `arg${index}`,
        type,
      }));
      const args: IrExpr[] = valueParams.map((valueParam, index): IrExpr => {
        const param = params[index];
        if (!param || !valueParam) {
          throw new InternalCompilerError(
            `builtin callable value '${display}' has a missing value parameter`,
          );
        }
        const ref: IrExpr = {
          kind: "varRef",
          localId: param.localId,
          type: param.type,
          loc,
        };
        if (valueParam.mode !== "optional") return ref;
        // Checked runtime APIs consume undefined directly for omitted options.
        if (valueParam.type.kind === "dyn" && valueParam.defaultValue === undefined) return ref;
        if (valueParam.defaultValue === undefined || (valueParam.type.kind !== "string" && valueParam.type.kind !== "f64") || param.type.kind !== "union") {
          throw new InternalCompilerError(
            `builtin callable value '${display}' has an unsupported optional default`,
          );
        }
        const undefTag = this.armTag(param.type.unionId, UNDEFINED_T);
        const valueTag = this.armTag(param.type.unionId, valueParam.type);
        if (undefTag < 0 || valueTag < 0) {
          throw new InternalCompilerError(
            `builtin callable value '${display}' has an invalid optional ABI`,
          );
        }
        return {
          kind: "ternary",
          cond: {
            kind: "unionIsTag",
            unionId: param.type.unionId,
            tag: undefTag,
            negated: false,
            value: ref,
            type: BOOL,
            loc,
          },
          then: typeof valueParam.defaultValue === "string"
            ? { kind: "strLit", value: valueParam.defaultValue, type: STRING, loc }
            : { kind: "numLit", value: valueParam.defaultValue, type: F64, loc },
          else_: {
            kind: "unionNarrow",
            unionId: param.type.unionId,
            tag: valueTag,
            value: ref,
            type: valueParam.type,
            loc,
          },
          type: valueParam.type,
          loc,
        };
      });
      const call: IrExpr = { kind: "libCall", fn: fn.fn, args, type: fn.result, loc };
      const body: IrStmt[] = fn.result.kind === "void"
        ? [
            { kind: "exprStmt", expr: call, loc },
            { kind: "return", value: null, loc },
          ]
        : [{ kind: "return", value: call, loc }];
      this.liftedFns.push({
        name: fnName,
        params,
        returnType: fn.result,
        locals: params.map((param) => ({
          id: param.localId,
          name: param.name,
          type: param.type,
          mutable: false,
        })),
        body,
        loc,
        // A native function reports its own name (`Math.max.name`, and the `function max() { [native code] }` text).
        jsName: display.slice(display.lastIndexOf(".") + 1),
      });
    }
    return { kind: "closure", fnName, captures: [], type: funcType, loc };
  }

  isBuiltinCallableValue(expr: IrExpr): boolean {
    return expr.kind === "closure" &&
      [...this.builtinCallableValueFns.values()].some((name) => name === expr.fnName);
  }

  lowerBuiltinModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    fn: BuiltinModuleFn,
    loc: SrcLoc,): IrExpr {
    return lowerBuiltinModuleCall(this, expr, bi, fn, loc);
  }

  lowerTimersPromisesSetInterval(
    expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,
  ): IrExpr | null {
    return lowerTimersPromisesSetInterval(this, expr, bi, loc);
  }

  lowerFsToUnixTimestampCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerFsToUnixTimestampCall(this, expr, bi, loc);
  }

  lowerFsLadderCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerFsLadderCall(this, expr, bi, loc);
  }

  lowerChildArgsArg(node: ts.Expression | undefined, loc: SrcLoc): IrExpr {
    return lowerChildArgsArg(this, node, loc);
  }

  lowerSpawnSyncCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr {
    return lowerSpawnSyncCall(this, expr, loc);
  }

  lowerSpawnCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr {
    return lowerSpawnCall(this, expr, loc);
  }

  lowerExecFileCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr {
    return lowerExecFileCall(this, expr, loc);
  }

  lowerExecSyncCall(expr: ts.CallExpression, shell: boolean, loc: SrcLoc): IrExpr {
    return lowerExecSyncCall(this, expr, shell, loc);
  }

  recordToEnvPairs(node: ts.Expression): IrExpr {
    return recordToEnvPairs(this, node);
  }

  envToPairsHelper(shapeId: string, loc: SrcLoc): string | null {
    return lowerEnvToPairsHelper(this, shapeId, loc);
  }

  lowerJsonMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerJsonMethodCall(this, call, access);
  }

  fencedBuiltinImportOf(ident: ts.Identifier): string | null {
    return fencedBuiltinImportOf(this, ident);
  }

  lowerCryptoComposedCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerCryptoComposedCall(this, call, access);
  }

  lowerUrlMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerUrlMethodCall(this, call, access);
  }

  lowerSearchParamsMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerSearchParamsMethodCall(this, call, access);
  }

  lowerStatsMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerStatsMethodCall(this, call, access);
  }

  lowerChildMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerChildMethodCall(this, call, access);
  }

  lowerAtomicsCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerAtomicsCall(this, call, access);
  }

  // The server-surface spoke (lower-server.ts): net module calls, the
  // netServer/netSocket method surface, and the composed address().port.
  lowerNetModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerNetModuleCall(this, expr, bi, loc);
  }

  lowerServerMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerServerMethodCall(this, call, access);
  }

  lowerServerProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerServerProperty(this, expr);
  }

  // The dgram/dns spoke (lower-dgram.ts): dgram/dns module calls and the
  // dgramSocket method surface.
  lowerAssertModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerAssertModuleCall(this, expr, bi, loc);
  }

  lowerAssertDirectCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr | null {
    return lowerAssertDirectCall(this, expr, loc);
  }

  // The util spoke (lower-inspect.ts): inspect/format/formatWithOptions.
  lowerUtilModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerUtilModuleCall(this, expr, bi, loc);
  }

  lowerDgramDnsModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerDgramDnsModuleCall(this, expr, bi, loc);
  }

  lowerDgramMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerDgramMethodCall(this, call, access);
  }

  // The node:test spoke (lower-test.ts): registrations, suites, hooks,
  // and the TestContext surface.
  lowerNodeTestModuleCall(expr: ts.CallExpression,
    bi: { module: string; member: string },
    loc: SrcLoc,): IrExpr | null {
    return lowerNodeTestModuleCall(this, expr, bi, loc);
  }

  lowerTestDirectCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr | null {
    return lowerTestDirectCall(this, expr, loc);
  }

  lowerTestMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerTestMethodCall(this, call, access);
  }

  lowerTestCtxProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerTestCtxProperty(this, expr);
  }

  lowerHttpHeadersElement(expr: ts.ElementAccessExpression): IrExpr | null {
    return lowerHttpHeadersElement(this, expr);
  }

  lowerJsonProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerJsonProperty(this, expr);
  }

  lowerErrorCodeProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerErrorCodeProperty(this, expr);
  }

  lowerStringDecoderMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerStringDecoderMethodCall(this, call, access);
  }

  lowerReadlineMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerReadlineMethodCall(this, call, access);
  }

  lowerDcChannelMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerDcChannelMethodCall(this, call, access);
  }

  lowerAlsMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerAlsMethodCall(this, call, access);
  }

  lowerDcChannelProperty(access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerDcChannelProperty(this, access);
  }

  lowerDcTracingChannelMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerDcTracingChannelMethodCall(this, call, access);
  }

  lowerDcTracingChannelProperty(access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerDcTracingChannelProperty(this, access);
  }

  strdecHelper(op: "write" | "end" | "endChunk" | "endString" | "writeString", shapeId: string, loc: SrcLoc): string {
    return strdecHelper(this, op, shapeId, loc);
  }

  lowerProcessProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerProcessProperty(this, expr);
  }

  lowerFsConstantsProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerFsConstantsProperty(this, expr);
  }

  lowerBuiltinConstantsProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerBuiltinConstantsProperty(this, expr);
  }

  builtinConstantBindingOf(ident: ts.Identifier): IrExpr | null {
    return builtinConstantBindingOf(this, ident);
  }

  builtinConstantsDestructureDecl(nameNode: ts.Node, init: ts.Expression | undefined): boolean {
    return builtinConstantsDestructureDecl(this, nameNode, init);
  }

  lowerCryptoModuleCall(expr: ts.CallExpression, bi: { module: string; member: string }, loc: SrcLoc): IrExpr | null {
    return lowerCryptoModuleCall(this, expr, bi, loc);
  }

  lowerProcessStreamProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerProcessStreamProperty(this, expr);
  }

  isProcessEnv(node: ts.Expression): boolean {
    return isProcessEnv(this, node);
  }

  envValueType(): IrType {
    return envValueType(this);
  }

  lowerProcessEnvGet(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerProcessEnvGet(this, expr);
  }

  lowerProcessMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerProcessMethodCall(this, call, access);
  }

  lowerProcessOptionalMethodCall(call: ts.CallExpression): IrExpr | null {
    return lowerProcessOptionalMethodCall(this, call);
  }

  lowerTimeoutMethodCall(call: ts.CallExpression, access: ts.PropertyAccessExpression): IrExpr | null {
    return lowerTimeoutMethodCall(this, call, access);
  }

  registerPromisifiedBuiltinDecl(nameNode: ts.Node, init: ts.Expression | undefined): boolean {
    return registerPromisifiedBuiltinDecl(this, nameNode, init);
  }

  lowerExecFileAsyncCall(expr: ts.CallExpression, loc: SrcLoc): IrExpr {
    return lowerExecFileAsyncCall(this, expr, loc);
  }

  execFileAsyncHelper(loc: SrcLoc): { name: string; shapeId: string } {
    return execFileAsyncHelper(this, loc);
  }

  envSnapshotHelper(shapeId: string, loc: SrcLoc): string | null {
    return envSnapshotHelper(this, shapeId, loc);
  }

  lowerNumberStaticCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerNumberStaticCall(this, call, access);
  }

  lowerDateCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerDateCall(this, call, access);
  }

  lowerTextCodecCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerTextCodecCall(this, call, access);
  }

  lowerStringStaticCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerStringStaticCall(this, call, access);
  }

  lowerStringLastIndexOfCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerStringLastIndexOfCall(this, call, access);
  }

  lowerFilterNarrowCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    // Native array filters use the state-aware HOF helper: its callback
    // receives present undefined values and skips holes before a narrowed
    // survivor is extracted. The older narrowing helper reads the payload
    // directly and therefore cannot represent that three-state contract.
    if (this.mapTypeOf(this.typeOf(access.expression))?.kind === "array" && this.isStdlibMember(access)) {
      return null;
    }
    return lowerFilterNarrowCall(this, call, access);
  }

  lowerPromiseMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerPromiseMethodCall(this, call, access);
  }

  lowerPromiseStaticCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerPromiseStaticCall(this, call, access);
  }

  lowerNumberStaticProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerNumberStaticProperty(this, expr);
  }

  /* ── the island-backed ambient surface (ISLAND_SURFACE) ───────────── */

  requireDynamicApi(feature: string, node: ts.Node): void {
    return requireDynamicApi(this, feature, node);
  }

  lowerReflectValue(loc: SrcLoc): IrExpr {
    return lowerReflectValue(this, loc);
  }
  lowerMathProperty(expr: ts.PropertyAccessExpression): IrExpr | null {
    return lowerMathProperty(this, expr);
  }

  islandGlobalFnOf(ident: ts.Identifier): IslandFnEntry | null {
    return islandGlobalFnOf(this, ident);
  }

  lowerIslandMethodCall(call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    return lowerIslandMethodCall(this, call, access);
  }
}
