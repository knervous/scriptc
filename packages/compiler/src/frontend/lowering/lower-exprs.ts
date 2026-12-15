// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { jsContextualDescription, jsDocTagged, jsScalarArray, jsSpeculativeTypes, jsTypeIsDescription } from "./js-speculative-types.js";
import { hasNumberArm, numberTaintFor } from "./js-number-taint.js";
import { readsUntypedResult } from "./js-untyped-results.js";
import { threadsImportOf } from "../threads-import.js";
import { lowerWorkerMetadata } from "./builtins/workers.js";
import { widensReducedRecords } from "./reduced-returns.js";
import { keyedHelperName } from "./stable-names.js";
import { lowerHostModuleValue } from "./lower-host-modules.js";
import { browserTarget, undefinedSlots, jsTypedObjectsEnabled, defines, hostHandlesEnabled, isEsLibFile, pageOwnedAmong, nativeAnyEnabled, nativeDyn, strictFrontend, wasmGcLaneTarget, llvmLaneTarget, nativePageWithoutEngine, processModules, checkedJsdocEnabled, sourceTextPath, sourceTextRoot, sourceSitePath, pageSourcePath, stripSourceSites, tsUntyped } from "../browser-target.js";
import { bundledAsCjs, moduleLacksProcess, nodeWorldAbsentGlobal, pageWithoutProcess } from "./lower-modules.js";
import { InternalCompilerError } from "../../errors.js";
import { SYMBOL_T } from "../../ir/ir.js";
import { literalValues } from "../literal-values.js";
import { literalUnionArm } from "../union-discriminants.js";
/* Expression lowering: the expression dispatch (lowerExpr), literals
 * (array/object/regex/template), operators (binary incl. compound targets,
 * unary, instanceof, caught-typeof tests), union narrowing and unit
 * comparisons, nullish coalescing and optional chains, conditions and
 * ToBoolean/ToString coercion helpers, and field/element reads and writes
 * (FieldTarget). */
import * as ts from "../ts7/adapter.js";
import { arrayLikeNumbers } from "./array-like-values.js";
import { literalKeyNames, literalKeyRead, literalKeyRecord, literalKeyWrite } from "./literal-key-dispatch.js";
import { dirname } from "node:path";
import * as posix from "node:path/posix";
import type { Lowerer } from "./lowerer.js";
import { captureContextArguments } from "./function-context.js";
import { OBJECT_CALLABLE_VALUES } from "./surfaces.js";
import { wasiGuestPath } from "../../wasi-paths.js";
import { BIGINT_T, FORK_BYTES_ELEMENT_NAME, FORK_BYTES_ELEMENT_SIZE, BOOL, CAUGHT, DYN, DYN_CLASS_PROPERTIES, DYN_HANDLE_KINDS, F64, type IrBytesElem, type IrExpr, type IrFunction, type IrJsOp, type IrLocal, type IrRecordShape, type IrStmt, type IrType, JSVAL, NULL_T, REF_TRUTHY_KINDS, REGEX, RUNTIME_ERROR_CLASSES, SEARCH_PARAMS_T, STRING, type SrcLoc, UNDEFINED_T, VOID, arrayOf, canAdaptDynFuncTo, canDynCheckTo, canBoxFuncIntoDyn, funcOf, isDynTypedRefType, isSupportedArrayElem, isUnitType, jsOpResultKind, shapeHasAccessorSlots, typeEquals, typeKey, sortArms, unionContainerArmsOk } from "../../ir/ir.js";
import { canonicalBuiltinModule, cjsClassExprWholeExportOf, cjsExportAssignmentOf, cjsExportDiscardReason, isCjsExportTableLiteral, isCjsJsFile, defersRefusals, isJsSourceFile, isModuleExportsAccess, isNodeEsmFile, locOf, untypedPageJs } from "../program.js";
import { lowerSymbolMetadataRead } from "./symbol-metadata.js";
import { ARRAY_METHODS, builtinConstLit, builtinFenceHintOf, builtinModuleConstOf, builtinModulesArrayLit, builtinModuleFnOf, COMPOUND_ASSIGN_OPS, type CompoundOp, ISLAND_SURFACE, isChildSurfaceMember, MAP_METHODS, NARROW_FIRST, SET_METHODS, STRING_INDEX_METHODS, STR_METHODS, UNSUPPORTED_EXPR, sideEffectFreeOptionValue, stdlibGlobalAliasSourceOf, stdlibGlobalNameOf } from "./surfaces.js";
import { UNSUPPORTED, blockedBindingUseDiag, nativePageNeedsEngineDiag, requiresDynamicPackageDiag, strictFrontendAnyDiag, unsupportedDiag } from "../../diagnostics/diagnostic.js";
import type { ClassInfo } from "./lower-classes.js";
import { lowerProgramGlobalRead } from "./program-globals.js";
import { checkedDowncast, checkedMethodValue } from "./shared-type-params.js";
import { unionRecordKeyRead } from "./union-keyed-reads.js";
import { untypedFieldPresent } from "./object-assign.js";
import { PoisonError, dynFallbackType, dynUndefinedExpr, jsBufferViewUntyped, jsFuncNameOf, neverTaintedJsType, nodeThrowExpr, own, uncheckedValue } from "./lowerer.js";
import { lowerCollectionSpread, nullishCollectionOrEmpty, lowerNpmStaticSafeIndexRead, lowerSafeBytesRead, lowerSafeIndexRead, lowerAssertedIndexRead, strCharsCall, tryLowerNumberComparedRead, tryLowerNumericIndexRead } from "./lower-containers.js";
import { arrayValueRead, arrayValueStore, arrayValueType } from "./array-values.js";
import { exactStringIndex, lowerOptionalStringIndex, lowerUnitRelation, tellsMissingUnit } from "./string-index.js";
import { tryLowerIndexedComparison } from "./indexed-comparison.js";
import { npmStaticFallbackReason, npmStaticPackageOfPath } from "../npm-static.js";
import { unsupportedModuleFeatureOf } from "../builtin-modules.js";
import { lowerEnumAccess, lowerEnumObjectValue } from "./lower-enums.js";
import { cjsModuleValue } from "./cjs-exports-object.js";
import { ambientNsRootOf, ambientUndefReadType, ambientUndefVarRootOf, ambientUndefinedFnSymbolOf, contextualUndefReadType, fenceEarlyAliasUse, pageAmbientType, fenceEarlyNsMemberRef, afterNsReceiver, nsReceiverEffect, lowerNsIdentifierValue, nsMemberIdentOf, nsUndefRead, nsWritableTarget } from "./lower-namespaces.js";
import { expandoMemberRead, expandoWritableTarget } from "./lower-expando.js";
import { lowerSocketInstanceOf, lowerTlsRootCertificates } from "./lower-server.js";
import { classExtraFieldsOf, findGenericMethodOn, findMethodOn, lowerStaticFieldRead, staticFieldWriteTarget, storedClassValueType } from "./lower-classes.js";
import { hasRuntimeStatics } from "./class-runtime-statics.js";
import { lowerPagePrivateCall, lowerPagePrivateIn, lowerPagePrivateIncDec, lowerPagePrivateRead, lowerPagePrivateWrite } from "./page-class-base.js";
import { bindingNeverReassigned, funcTypeFromParamShapes, implicitMonoFile, isNestedGenericBinding, lowerNestedGenericValue, lowerTaggedTemplate, nullishGenericBindingUnitOf, objLitGenericFnInfoOf, objLitGenericFnNodeOf, requireObjLitGenericReceiver } from "./lower-calls.js";
import { mixinFnOfCallee } from "./lower-mixins.js";
import { isConstAssertionTypeNode, isGenericCallableMemberType, isParseArgsDynTypeName, underConstAssertion, unitOnlyUnion, withUnitArm } from "../type-mapper.js";
import { lowerGeneratorDrain, lowerYield, type GenType } from "./lower-generators.js";
import { errorPropertyRead, errorPropertyWrite, errorToStringCall } from "./error-methods.js";
import { lowerStreamProperty, lowerStreamStateProperty, streamSidesOf } from "./lower-stream.js";
import { countedFor, numLit, strLit, varRef } from "../../ir/build.js";
import { redeclaredRead } from "./override-abi.js";
import { unionWideningTags } from "../../ir/analysis.js";
import { isReadOnlyEvaluation, isSafeToDiscard, isSafeToMoveConditionEarlier, isSafeToRepeat } from "./expressions/evaluation-safety.js";
import { checkedArmExtraction } from "./checked-arm-extraction.js";
import { widePosition } from "./narrowing-stability.js";
import { globalSymbolKey } from "./expressions/global-symbols.js";
import { lowerShortCircuitAssignment } from "./expressions/nullish-assignment.js";
import { hasOptionalChainGuard, isOptionalChainTail, isRequireMainFilename } from "./expressions/optional-chains.js";
import { conditionalSpreadOf, foldedStringKeyOf, lowerDynObjectLiteral } from "./expressions/object-literals.js";
import { tryLowerExpression } from "./expressions/try-lower-expression.js";
import { lowerUnionFieldWrite } from "./expressions/union-field-write.js";
import { fenceNodeModuleMutation, isNodeModuleValue, lowerNodeModuleIdentifier, lowerNodeModuleProperty, lowerRequireCacheElement, lowerRequireCacheHas, lowerRequireMainProperty } from "./lower-node-module.js";
import { lowerAbstractEquality } from "./abstract-equality.js";
import { coerceStringSearchValue, defaultAfterUndefined, lowerStaticallyUndefinedArgument } from "./optional-arguments.js";
import { recordTextCodecClass } from "../../ir/ir.js";
import { classSymbolKeyOf } from "./symbol-fields.js";
import { isDoubtedLater } from "./asserted-variables.js";
import { goesToHeldSlot, assertedUnit, heldRead } from "./null-slots.js";
import { isUntypedDeclaration, isUntypedVariable } from "./untyped-slots.js";
import { lowerOrUntyped, retrying, untypedValue } from "./expressions/untyped-retry.js";
import { classMethodValue, lowerClassMethodValue } from "./class-method-values.js";
import { classInstanceOf } from "./class-dynamic-dispatch.js";
import { lowerGlobalValue } from "./lower-global-value.js";
import { browserImportMeta, importMetaField, isImportMeta } from "./import-meta.js";
import { lowerClassPrototypeData, lowerClassPrototypeComputedAssignment } from "./class-prototypes.js";
import { isClassCallback } from "./class-callbacks.js";
import { builtinNamespaceValue, builtinPrototypeMethod, COMPILED_CTOR_VALUES, lowerCompiledCtorValue, lowerArrayConstructorRead, lowerArrayIsArrayValue, lowerArrayOfValue, lowerCheckedPredicateValue, lowerJsonValue, lowerNumberParserValue, lowerObjectAssignValue, lowerPromiseConstructorRead, lowerStringCodesValue } from "./lower-builtin-values.js";
import { lowerArrayFromValue } from "./lower-containers.js";
import { createRequireCalleeFileOf, lowerPerfHooksTypeof, lowerUrlAssignment, promiseAllResultDestructured, promiseAllResultDiscarded, uniformPromiseAllResult, voidPromiseAllValues } from "./lower-builtins.js";
import { isStrictDelete, jsBindingHasOpenWrites, lowerDeleteStatement } from "./lower-stmts.js";
import { checkedClassInstanceOf } from "./class-construction.js";
import { lowerModuleNamespaceElement } from "./module-namespace-elements.js";
import { checkHostCall } from "./host-call-checks.js";

/** Stdlib globals a JavaScript source on the browser target takes as the
 * page's own value when it reads one as a VALUE (not an identity token, not
 * a compiled stand-in): the constructors and namespaces whose identity the
 * page reports back (`({}).constructor === Object`, a compiled Map's
 * `constructor`, `globalThis.Map === Map`, lodash's `getNative(root, "Map")`
 * and `Function.prototype.toString` probes). Calls and member reads written
 * directly on the global (`new Map()`, `Math.max(a, b)`, `String(x)`) keep
 * their static lowerings; only the value is the page's. */
const PAGE_IDENTITY_GLOBALS = new Set([
  "Object", "Array", "Function", "String", "Number", "Boolean", "BigInt", "Symbol",
  "Map", "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry", "Promise", "Proxy", "Reflect", "JSON", "Math", "Atomics", "Intl",
  "Date", "RegExp", "DataView", "SharedArrayBuffer", "BigInt64Array", "BigUint64Array",
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
  "isFinite", "isNaN", "parseInt", "parseFloat",
]);
/** A declaration that makes no runtime binding: one in a declaration file, or under `declare` (`declare const X: T`,
 * `declare global { ... }`) in any file. */
function ambientDeclaration(d: ts.Node): boolean {
  if (d.getSourceFile().isDeclarationFile || (d.flags & ts.NodeFlags.Ambient) !== 0) return true;
  for (let p: ts.Node | undefined = d; p !== undefined && !ts.isSourceFile(p); p = p.parent)
    if (ts.canHaveModifiers(p) && ts.getModifiers(p)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) return true;
  return false;
}
/** A `define`d dotted name (CompileBaseOptions.define) as its literal: the
 * chain must be plain identifiers and property names, and its root a free
 * name (no program binding: unresolved, or declared only by the standard
 * library or ambiently), as bundlers replace only free references; an object
 * or array value is JSON.parse of its text. Null otherwise. */
function definedValue(lowerer: Lowerer, expr: ts.PropertyAccessExpression | ts.Identifier, loc: SrcLoc): IrExpr | null {
  const parts: string[] = [];
  let node: ts.Expression = expr;
  while (ts.isPropertyAccessExpression(node) && !node.questionDotToken && ts.isIdentifier(node.name)) { parts.unshift(node.name.text); node = node.expression; }
  if (!ts.isIdentifier(node)) return null;
  parts.unshift(node.text);
  const key = parts.join(".");
  if (!defines().has(key)) return null;
  const symbol = lowerer.resolveValueSymbol(node);
  if (symbol && !lowerer.isStdlibSymbol(symbol) && !lowerer.checker.declarationsOf(symbol).every(ambientDeclaration)) return null;
  const value = defines().get(key)!;
  if (value === null) return { kind: "unitLit", unit: "null", type: NULL_T, loc };
  if (typeof value === "object") {
    // An object or array: JSON.parse of its text, checked into the type the name is declared with (a dyn value if that
    // type is not one a dynamic value checks into).
    const parsed: IrExpr = { kind: "libCall", fn: "json.parse", args: [{ kind: "strLit", value: value.json, type: STRING, loc }], type: DYN, loc };
    const type = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (type !== null && type.kind !== "dyn" && canDynCheckTo(type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))
      return { kind: "dynCheck", value: parsed, type, loc };
    return parsed;
  }
  if (typeof value === "string") return { kind: "strLit", value, type: STRING, loc };
  if (typeof value === "number") return { kind: "numLit", value, type: F64, loc };
  return { kind: "boolLit", value, type: BOOL, loc };
}

/** The error constructors read as values: compiled closures (dyn.collectionCtor names them; `new` makes compiled errors). */
const ERROR_CTOR_VALUES = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError"]);
/** The page's own value of a stdlib global read as a value in a browser JavaScript source (PAGE_IDENTITY_GLOBALS), else null. */
/** What `typeof` answers for each binding Node's CommonJS module wrapper defines. */
const CJS_WRAPPER_TYPEOF: Readonly<Record<string, string>> = { require: "function", module: "object", exports: "object", __filename: "string", __dirname: "string" };
/** Every string `typeof` can return (ECMA-262 §13.5.3). */
const TYPEOF_RESULTS = new Set(["undefined", "object", "boolean", "number", "bigint", "string", "symbol", "function"]);

/** `pageOperand`: a TypeScript call site whose first argument is statically a page (lib.dom) value —
 * `Object.defineProperty(inputElement, ...)` — reaches the page's global as a JavaScript source would. */
export function pageIdentityGlobal(lowerer: Lowerer, expr: ts.Expression, canonical: string | null, loc: SrcLoc, pageOperand = false): IrExpr | null {
  if (canonical === null || !browserTarget() || (!isJsSourceFile(expr.getSourceFile()) && canonical !== "Date" && !pageOperand) || !PAGE_IDENTITY_GLOBALS.has(canonical)) return null;
  // The collection and error constructors are compiled values (interned; adopted by the page's constructor on the web
  // host). A native page program (the LLVM lane) has the runtime's own: dyn.collectionCtor is WasmGC's.
  if (canonical === "Promise" && llvmLaneTarget() && nativeAnyEnabled()) return lowerPromiseConstructorRead(lowerer, loc);
  if (canonical === "Map" || canonical === "Set" || canonical === "WeakMap" || canonical === "WeakSet" || canonical === "Promise" || ERROR_CTOR_VALUES.has(canonical))
    return { kind: "libCall", fn: llvmLaneTarget() ? "dyn.globalConstructor" : "dyn.collectionCtor", args: [{ kind: "strLit", value: canonical, type: STRING, loc }], type: DYN, loc };
  // WeakRef and FinalizationRegistry: the runtime's own constructors on the LLVM lane (its global table holds them, as
  // `new WeakRef(x)` already constructs natively); a native page has no page constructor to read.
  if (llvmLaneTarget() && (canonical === "WeakRef" || canonical === "FinalizationRegistry"))
    return { kind: "libCall", fn: "dyn.globalConstructor", args: [{ kind: "strLit", value: canonical, type: STRING, loc }], type: DYN, loc };
  // A native page program without a JavaScript engine has no page constructors: the compiled values, built where read.
  if (nativePageWithoutEngine() && nativeAnyEnabled() && COMPILED_CTOR_VALUES.has(canonical)) return lowerCompiledCtorValue(lowerer, canonical, loc);
  // The native host has no page Array: the compiled constructor value (dyn.arrayConstructor).
  // (registered for every native-host build by the lowerer's final assembly)
  if (canonical === "Array" && hostHandlesEnabled()) return { kind: "call", callee: "%builtin.Array.ctorValue", args: [], type: DYN, loc };
  if (canonical === "Object" && hostHandlesEnabled()) return { kind: "call", callee: "%builtin.Object.ctorValue", args: [], type: DYN, loc };
  if (canonical === "Symbol" && hostHandlesEnabled()) return { kind: "call", callee: "%builtin.Symbol.ctorValue", args: [], type: DYN, loc };
  if ((canonical === "String" || canonical === "Number" || canonical === "Boolean" || canonical === "Function") && hostHandlesEnabled())
    return { kind: "call", callee: `%builtin.${canonical}.ctorValue`, args: [], type: DYN, loc };
  return { kind: "jsOp", op: "globalGet", name: canonical, args: [], type: JSVAL, loc };
}

/** An assignable `obj.field` target — a class field, a record field, or a
 * class ACCESSOR property (reads become getter calls, writes setter calls;
 * fieldType is the property's one type). */
export type FieldTarget =
  | { container: "dynamic"; obj: IrExpr; field: string; fieldType: IrType }
  | { container: "errorStackLimit"; obj: IrExpr; field: "stackTraceLimit"; fieldType: IrType }
  | { container: "errorCause"; obj: IrExpr; field: "cause"; fieldType: IrType }
  | { container: "class"; obj: IrExpr; className: string; field: string; fieldType: IrType }
  | { container: "record"; obj: IrExpr; shapeId: string; field: string; fieldType: IrType }
  // An UNDECLARED key of an index-signature shape in dot spelling
  // (`r.openai` on `Record<string, T>`): the same overflow read/write path
  // as the bracket form — fieldType is the index signature's VALUE type
  // (the write-slot type; reads arm it with undefined under
  // noUncheckedIndexedAccess in fieldGetExpr).
  | { container: "recordOvf"; obj: IrExpr; shapeId: string; field: string; fieldType: IrType }
  | { container: "accessor"; obj: IrExpr; className: string; field: string; fieldType: IrType }
  // A UNION receiver whose arms (records and classes) each hold the member
  // at one type: `armTarget` gives the arm's own target over its narrowed
  // payload, and reads/writes switch on the tag.
  | { container: "union"; obj: IrExpr; unionId: string; field: string; fieldType: IrType;
      armTarget: (tag: number, payload: IrExpr) => FieldTarget }
  // A RECORD accessor property (an object-literal `get x()`/`set x(v)` —
  // the shape carries %get:/%set: closure slots): reads call the getter
  // closure, writes the setter; fieldType is the property's one value type
  // (getter return = setter param — divergent pairs never map). The slot
  // types ride along so the dispatch needs no shape re-lookup.
  | {
      container: "recordAccessor";
      obj: IrExpr;
      shapeId: string;
      field: string;
      fieldType: IrType;
      getType?: IrType & { kind: "func" };
      setType?: IrType & { kind: "func" };
    };

/** A template piece's RAW text (String.raw's contract: escapes stay
 * characters). 7's client AST ships no rawText at runtime (the typing
 * declares it; the serialized node data omits it), so the raw span comes
 * off the SOURCE: between the piece's delimiters — backticks for the
 * no-substitution form, `\`...${` / `}...${` / `}...\`` for head/middle/
 * tail. 5.9.3's rawText, when a build ever supplies it, wins unchanged. */
export function templateRawTextOf(
  node: ts.NoSubstitutionTemplateLiteral | ts.TemplateHead | ts.TemplateMiddle | ts.TemplateTail,
): string {
  const own = (node as { rawText?: string }).rawText;
  if (own !== undefined) return own;
  const sf = node.getSourceFile();
  const start = node.getStart(sf);
  const end = node.getEnd();
  const tailTrim = node.kind === ts.SyntaxKind.TemplateHead || node.kind === ts.SyntaxKind.TemplateMiddle ? 2 : 1;
  return sf.text.slice(start + 1, end - tailTrim);
}

/** Expression lowering recurses once per operand nesting level (plus the
 * recursive locOf/API walks riding each level), so a pathologically deep
 * expression — a ~3000-term left-nested binary chain (the
 * binderBinaryExpressionStress corpus pair) — overflows the JS stack as an
 * ICE. Real programs sit orders of magnitude below this floor; past it, the
 * honest answer is a named fence, not a crash. The threshold leaves ample
 * stack headroom for the fence itself: rendering the diagnostic walks the
 * node's PARENT chain (the remote layer's recursive getSourceFile), which
 * costs roughly one frame per nesting level on top of the lowering's own. */
const LOWER_EXPR_MAX_DEPTH = 200;
let lowerExprDepth = 0;

/** True when a property access names an ABSTRACT property declaration
 * (`abstract p: number` — a PropertyDeclaration, not an accessor): the
 * named-fence test for reads/writes through abstract-typed receivers. */
export function abstractPropertyDeclOf(lowerer: Lowerer, expr: ts.PropertyAccessExpression): boolean {
  const sym = lowerer.checker.getSymbolAtLocation(expr.name);
  if (!sym) return false;
  return lowerer.checker
    .declarationsOf(sym)
    .some(
      (d) =>
        ts.isPropertyDeclaration(d) &&
        ts.getModifiers(d)?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword) === true,
    );
}

/** A field declared by node:util's parseArgs checked-dynamic type family.
 * Narrowing a ParseArgsToken exposes one anonymous union arm, so its alias
 * identity no longer reaches mapType; declaration ancestry is the stable
 * provenance check. */
function isParseArgsDynProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression): boolean {
  const sym = lowerer.checker.getSymbolAtLocation(expr.name);
  if (!sym) return false;
  return lowerer.checker.declarationsOf(sym).some((d) => {
    if (!lowerer.isStdlibFile(d.getSourceFile())) return false;
    let inParseArgsType = false;
    for (let node: ts.Node | undefined = d.parent; node; node = node.parent) {
      if (
        (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) &&
        isParseArgsDynTypeName(node.name.text)
      ) {
        inParseArgsType = true;
      }
      if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
        return inParseArgsType && (node.name.text === "util" || node.name.text === "node:util");
      }
    }
    return false;
  });
}

function isStatFsDynProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression): boolean {
  if (!["type", "bsize", "blocks", "bfree", "bavail", "files", "ffree", "bigint"].includes(expr.name.text)) return false;
  const symbol = lowerer.checker.getSymbolAtLocation(expr.name);
  return !!symbol && lowerer.checker.declarationsOf(symbol).some((declaration) => {
    if (!lowerer.isStdlibFile(declaration.getSourceFile())) return false;
    const parent = declaration.parent;
    if (!ts.isInterfaceDeclaration(parent)) return false;
    if (expr.name.text === "bigint" ? parent.name.text !== "StatFsOptions" : !["StatsFsBase", "StatsFs", "BigIntStatsFs"].includes(parent.name.text)) return false;
    for (let node: ts.Node | undefined = parent.parent; node; node = node.parent) {
      if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) return node.name.text === "fs" || node.name.text === "node:fs";
    }
    return false;
  });
}

/** Whether compiled class `name` or an ancestor extends a JS function constructor (a callable base). */
export function hasCallableBase(lowerer: Lowerer, name: string): boolean {
  for (let k = lowerer.classes.get(name); k; k = k.base ?? undefined) if (k.callableBase) return true;
  return false;
}
/** `(c as any)` over a compiled instance of such a class: the inner instance as a dyn value (the cast itself lowers to an opaque page handle). */
export function callableBaseInstanceAsDyn(lowerer: Lowerer, written: ts.Expression, lowered: IrExpr): IrExpr {
  let inner = written;
  while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isTypeAssertion(inner) || ts.isNonNullExpression(inner)) inner = inner.expression;
  if (inner === written && lowered.type.kind !== "object") return lowered;
  const probe = inner === written ? lowered : tryLowerExpression(lowerer, inner);
  return probe?.type.kind === "object" && hasCallableBase(lowerer, probe.type.className) ? lowerer.coerceToExpected(probe, DYN) : lowered;
}
const NUMBER_OPERATORS = new Set<ts.SyntaxKind>([ts.SyntaxKind.AmpersandToken, ts.SyntaxKind.BarToken, ts.SyntaxKind.CaretToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken, ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.LessThanLessThanToken, ts.SyntaxKind.GreaterThanGreaterThanToken, ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken]);

export function lowerExpr(lowerer: Lowerer, expr: ts.Expression): IrExpr {
    // A node a per-arm dispatch already evaluated (its held value, fresh per use).
    const substitute = lowerer.exprSubstitutions.get(expr);
    if (substitute) return substitute();
    if (lowerExprDepth >= LOWER_EXPR_MAX_DEPTH) {
      lowerer.unsupported("SC1090", expr, `expressions nested deeper than ${LOWER_EXPR_MAX_DEPTH} levels`);
    }
    // A host method served only for some arguments (CompileBaseOptions.hostCallChecks): refused here, at build time,
    // before any dispatch (a page value's call lowers as an island expression, not through lowerCall).
    if (ts.isCallExpression(expr)) checkHostCall(lowerer, expr);
    lowerExprDepth++;
    try {
      const lowered = lowerOrUntyped(lowerer, expr, () => lowerExprInner(lowerer, expr));
      if (strictFrontend().trap && (lowered.type.kind === "dyn" || lowered.type.kind === "jsval")) trapUnpinnedAny(lowerer, expr, lowered.type.kind);
      return lowered.type.kind === "object" ? jsTypedObjectUse(lowerer, expr, lowered) : lowered;
    } finally {
      lowerExprDepth--;
    }
  }

/** Typed JS class instances (jsTypedObjectsEnabled: browser target with native dyn, on by default): a JavaScript class instance a
 * JavaScript binding holds typed keeps its type only where it is used as a class method uses `this`: a declared field or
 * accessor read or written (not deleted, and a field not called), a declared method called, or the value passed on (an
 * argument, an initializer, a return). Any other use (`in`, equality, a spread, a computed key, an object literal's
 * value) converts it to a dynamic value there, the same object, and takes the dynamic path it took before. Other
 * targets always type JavaScript class instances and keep their own rules (descriptor and copy refusals among them). */
function jsTypedObjectUse(lowerer: Lowerer, expr: ts.Expression, lowered: IrExpr): IrExpr {
  if (!jsTypedObjectsEnabled() || lowered.type.kind !== "object" || !ts.isIdentifier(expr)) return lowered;
  if (!isJsSourceFile(expr.getSourceFile())) return lowered;
  const info = lowerer.classes.get(lowered.type.className);
  if (!info?.decl || !isJsSourceFile(info.decl.getSourceFile())) return lowered;
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node && ts.isIdentifier(parent.name)) {
    const name = parent.name.text, outer = parent.parent;
    if (ts.isDeleteExpression(outer)) return lowerer.coerceToExpected(lowered, DYN);
    const called = ts.isCallExpression(outer) && outer.expression === parent;
    if (info.fields.has(name)) return called ? lowerer.coerceToExpected(lowered, DYN) : lowered;
    if (findMethodOn(lowerer, info, `get:${name}`) || findMethodOn(lowerer, info, `set:${name}`)) return called ? lowerer.coerceToExpected(lowered, DYN) : lowered;
    // A method with untyped parameters is a generic method of the package build (one instance per call-site types).
    if (called && (findMethodOn(lowerer, info, name) || findGenericMethodOn(lowerer, info, name))) return lowered;
    return lowerer.coerceToExpected(lowered, DYN);
  }
  // An argument stays typed only for a callee the package's JavaScript declares (whose per-call-site instance takes it);
  // a builtin (String, JSON.stringify, console.log) or a page function gets the dynamic value.
  if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.arguments?.includes(node as ts.Expression)) {
    const callee = lowerer.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(parent.expression) ? parent.expression.name : parent.expression);
    const target = callee && callee.flags & ts.SymbolFlags.Alias ? lowerer.checker.getAliasedSymbol(callee) : callee;
    const declared = target ? lowerer.checker.declarationsOf(target) : [];
    const jsCallee = declared.length > 0 && declared.every((d) => isJsSourceFile(d.getSourceFile()) && (ts.isFunctionLike(d) || ts.isClassDeclaration(d) || ts.isClassExpression(d) ||
      (ts.isVariableDeclaration(d) && d.initializer !== undefined && (ts.isFunctionLike(d.initializer) || ts.isClassExpression(d.initializer)))));
    return jsCallee ? lowered : lowerer.coerceToExpected(lowered, DYN);
  }
  if (ts.isVariableDeclaration(parent) && parent.initializer === node) return lowered;
  if (ts.isReturnStatement(parent)) return lowered;
  return lowerer.coerceToExpected(lowered, DYN);
}

/** The strict frontend's trap (CompileBaseOptions.strictFrontend.trap): a TypeScript expression of type `any` whose
 * lowering is a dynamic value or island handle, at the site where the `any` ENTERS (a binding, member, call result or
 * `this` the checker typed `any`; an expression over an `any` operand is the operand's site, not a new one). Explicit
 * `any` the program wrote (an annotation or `as any`) is the author's pin and passes. Each site reports once. */
const trappedAnySites = new WeakSet<ts.Node>();
function trapUnpinnedAny(lowerer: Lowerer, expr: ts.Expression, kind: "dyn" | "jsval"): void {
  if (trappedAnySites.has(expr)) return;
  const sf = expr.getSourceFile();
  if (sf.isDeclarationFile || isJsSourceFile(sf) || lowerer.isStdlibFile(sf)) return;
  if ((lowerer.typeOf(expr).flags & ts.TypeFlags.Any) === 0) return;
  const origin = unpinnedAnyOrigin(lowerer, expr);
  if (origin === null) return;
  trappedAnySites.add(expr);
  lowerer.pushDiag(strictFrontendAnyDiag(origin, expr.getText(sf).slice(0, 60), kind, locOf(expr)));
}
const isAnyTypeNode = (n: ts.TypeNode | undefined): boolean => n !== undefined && n.kind === ts.SyntaxKind.AnyKeyword;
/** The origins whose `any` comes from outside the program's own declarations (a declaration file's member or return, a
 * call of an untyped function value, an awaited library promise, an index read): read straight into a slot the program
 * typed `unknown`, the value is what that slot says, so they pass there. The program's own (an implicit parameter or
 * binding, an annotation or assertion that resolves to `any`) stay sites wherever they flow: their fix is where they
 * are declared. */
const FOREIGN_ANY_ORIGINS: ReadonlySet<string> = new Set(["declared-member", "declared-return", "declared-binding", "call", "await", "member", "index"]);
/** Why an `any`-typed expression's `any` is unpinned here, or null when it is pinned, flows from another site, goes
 * nowhere (the program discards the value), or, from outside the program, lands in a slot typed `unknown`. */
function unpinnedAnyOrigin(lowerer: Lowerer, expr: ts.Expression): string | null {
  const origin = anyEntryOrigin(lowerer, expr);
  if (origin === null || discardedValue(expr)) return null;
  return FOREIGN_ANY_ORIGINS.has(origin) && landsInUnknown(lowerer, expr) ? null : origin;
}
/** Whether the program throws `expr`'s value away: an expression statement, `void`, a comma's left operand (or its right
 * when the comma's own value is thrown away), a for loop's initializer or update. */
function discardedValue(expr: ts.Expression): boolean {
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return true;
  if (ts.isForStatement(parent)) return parent.initializer === node || parent.incrementor === node;
  if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.CommaToken) return parent.left === node || discardedValue(parent);
  return false;
}
/** Whether `expr`'s value goes straight into a slot the program typed `unknown`: a binding or assignment target, a
 * parameter, a return, or an arm of a conditional or `??` that does. */
function landsInUnknown(lowerer: Lowerer, expr: ts.Expression): boolean {
  const slot = lowerer.checker.getContextualType(expr);
  return slot !== undefined && (slot.flags & ts.TypeFlags.Unknown) !== 0;
}
type AnyBinding = ts.ParameterDeclaration | ts.VariableDeclaration | ts.PropertyDeclaration | ts.PropertySignatureDeclaration | ts.BindingElement;
/** Where an `any`-typed expression's `any` enters, or null when it is pinned or flows from another site. */
function anyEntryOrigin(lowerer: Lowerer, expr: ts.Expression): string | null {
  const checker = lowerer.checker;
  const anyTyped = (e: ts.Node): boolean => (lowerer.typeOf(e).flags & ts.TypeFlags.Any) !== 0;
  const programFile = (n: ts.Node): boolean => !n.getSourceFile().isDeclarationFile && !lowerer.isStdlibFile(n.getSourceFile());
  const constituents = (t: ts.Type): readonly ts.Type[] => (t.isUnionType() ? ts.constituentTypes(t) : [t]);
  const declarationOf = (sym: ts.Symbol | undefined): ts.Node | undefined => {
    const target = sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
    return target ? checker.declarationsOf(target)[0] : undefined;
  };
  /** Whether a type the program wrote names `any` as an element, index or type argument (`any[]`, `Record<string,
   * any>`, `{ [k: string]: any }`), following the program's own aliases and interfaces but not a declaration file's. */
  const writesAnyElement = (node: ts.TypeNode, depth = 0): boolean => {
    if (depth > 6) return false;
    if (isAnyTypeNode(node)) return true;
    if (ts.isArrayTypeNode(node)) return writesAnyElement(node.elementType, depth + 1);
    if (ts.isTypeOperatorNode(node) || ts.isParenthesizedTypeNode(node)) return writesAnyElement(node.type, depth + 1);
    if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) return node.types.some((t) => writesAnyElement(t, depth + 1));
    if (ts.isTupleTypeNode(node)) return node.elements.some((t) => writesAnyElement(ts.isNamedTupleMember(t) ? t.type : t, depth + 1));
    const indexWritesAny = (members: readonly ts.Node[]): boolean => members.some((m) => ts.isIndexSignatureDeclaration(m) && writesAnyElement(m.type, depth + 1));
    if (ts.isTypeLiteralNode(node)) return indexWritesAny(node.members);
    if (!ts.isTypeReferenceNode(node)) return false;
    if (node.typeArguments?.some((t) => writesAnyElement(t, depth + 1))) return true;
    const decl = declarationOf(checker.getSymbolAtLocation(node.typeName));
    if (decl === undefined || !programFile(decl)) return false;
    if (ts.isTypeAliasDeclaration(decl)) return writesAnyElement(decl.type, depth + 1);
    return ts.isInterfaceDeclaration(decl) && indexWritesAny(decl.members);
  };
  /** Whether an element or index read of `receiver` is `any` the program wrote: the receiver's declared type writes it
   * (writesAnyElement), or the receiver is a binding or member declared `any` that a guard narrowed (`Array.isArray`
   * makes it `any[]`), whose own site it is. */
  const anyElementPinned = (receiver: ts.Expression, depth = 0): boolean => {
    let e = receiver;
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (depth > 4) return false;
    if (ts.isElementAccessExpression(e)) return anyTyped(e.expression) || anyElementPinned(e.expression, depth + 1);
    if (ts.isCallExpression(e)) {
      const signature = checker.getResolvedSignature(e);
      const decl = signature ? checker.signatureDeclaration(signature) : undefined;
      return decl !== undefined && ts.isFunctionLike(decl) && programFile(decl) && decl.type !== undefined && writesAnyElement(decl.type);
    }
    const name = ts.isPropertyAccessExpression(e) ? e.name : ts.isIdentifier(e) ? e : undefined;
    const sym = name ? checker.getSymbolAtLocation(name) : undefined;
    if (sym === undefined) return false;
    if ((checker.getTypeOfSymbol(sym).flags & ts.TypeFlags.Any) !== 0) return true;
    const d = declarationOf(sym);
    if (d === undefined || !programFile(d)) return false;
    if (!(ts.isParameter(d) || ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertySignature(d))) return false;
    if (d.type !== undefined) return writesAnyElement(d.type);
    return ts.isVariableDeclaration(d) && d.initializer !== undefined && anyElementPinned(d.initializer, depth + 1);
  };
  /** `(d) => …` or `{ m(d) { … } }` whose contextual signature, written in the program, types the parameter `any`. A
   * library callback's parameter (`.catch((e) => …)`) is the library's `any`, not the program's pin. */
  const contextuallyPinned = (p: ts.ParameterDeclaration): boolean => {
    const fn = p.parent;
    if (!ts.isFunctionLike(fn)) return false;
    const index = fn.parameters.indexOf(p);
    const slots: ts.Type[] = [];
    if (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) {
      const slot = checker.getContextualType(fn);
      if (slot !== undefined) slots.push(slot);
    } else if (ts.isMethodDeclaration(fn) && ts.isObjectLiteralExpression(fn.parent) && (ts.isIdentifier(fn.name) || ts.isStringLiteral(fn.name))) {
      const literal = checker.getContextualType(fn.parent);
      for (const t of literal ? constituents(literal) : []) {
        const member = checker.getPropertyOfType(t, fn.name.text);
        if (member !== undefined) slots.push(checker.getTypeOfSymbol(member));
      }
    }
    let pinned = false;
    for (const t of slots.flatMap(constituents)) {
      for (const signature of checker.getCallSignatures(t)) {
        const decl = checker.signatureDeclaration(signature);
        if (decl === undefined || !ts.isFunctionLike(decl) || !programFile(decl)) return false;
        const params = decl.parameters, last = params[params.length - 1];
        const target = last?.dotDotDotToken !== undefined && index >= params.length - 1 ? last : params[index];
        if (target === undefined) return false;
        const written = target.dotDotDotToken !== undefined
          ? target.type !== undefined && ts.isArrayTypeNode(target.type) && isAnyTypeNode(target.type.elementType)
          : isAnyTypeNode(target.type);
        if (!written) return false;
        pinned = true;
      }
    }
    return pinned;
  };
  /** `const { k: x } = source`: the member read is x's origin (one declared `any` pins it), an index read of the source
   * is pinned where the source's type writes `any`, and over an `any` source the source's own origin is x's. */
  const destructuredOrigin = (d: ts.BindingElement, depth: number): string | null => {
    if (d.initializer !== undefined && anyTyped(d.initializer)) return null;
    const pattern = d.parent, owner = pattern?.parent;
    if (depth > 8 || pattern === undefined || !(ts.isVariableDeclaration(owner) || ts.isParameter(owner) || ts.isBindingElement(owner))) return "implicit-binding";
    const source = checker.getTypeAtLocation(pattern);
    if ((source.flags & ts.TypeFlags.Any) !== 0) return bindingOrigin(owner, depth + 1);
    if (ts.isObjectBindingPattern(pattern)) {
      const key = d.propertyName ?? d.name;
      const name = ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key) ? key.text : undefined;
      const member = name === undefined ? undefined : checker.getPropertyOfType(source, name);
      const decl = member ? checker.declarationsOf(member)[0] : undefined;
      // (A type the pattern implies, an unannotated destructured parameter's, has the pattern's own elements as members.)
      if (member !== undefined && decl !== undefined && !ts.isBindingElement(decl)) return declOrigin(member, true);
    }
    if (ts.isBindingElement(owner)) return "implicit-binding";
    if (owner.type !== undefined) return writesAnyElement(owner.type) ? null : "implicit-binding";
    if (owner.initializer !== undefined) return anyElementPinned(owner.initializer) ? null : "implicit-binding";
    const loop = ts.isVariableDeclaration(owner) ? owner.parent?.parent : undefined;
    return loop !== undefined && ts.isForOfStatement(loop) && anyElementPinned(loop.expression) ? null : "implicit-binding";
  };
  /** The origin of a declaration's own `any`: its annotation, its initializer, what it is destructured or iterated from,
   * or its function's contextual signature. */
  const bindingOrigin = (d: AnyBinding, depth = 0): string | null => {
    if (ts.isBindingElement(d)) return destructuredOrigin(d, depth);
    if (isAnyTypeNode(d.type)) return null;
    if (d.type !== undefined) return "annotation";
    if (ts.isVariableDeclaration(d) && ts.isCatchClause(d.parent)) return "catch-binding";
    // `const x = anyValue`: the initializer is the site.
    if (d.initializer !== undefined && anyTyped(d.initializer)) return null;
    // `for (const x of xs)`: xs is the initializer, and an element its declared type writes `any` is pinned.
    const loop = ts.isVariableDeclaration(d) ? d.parent?.parent : undefined;
    if (loop !== undefined && ts.isForOfStatement(loop) && (anyTyped(loop.expression) || anyElementPinned(loop.expression))) return null;
    if (ts.isParameter(d)) return contextuallyPinned(d) ? null : "implicit-parameter";
    return ts.isPropertyDeclaration(d) || ts.isPropertySignature(d) ? "implicit-field" : "implicit-binding";
  };
  const declOrigin = (sym: ts.Symbol | undefined, member: boolean): string | null => {
    const decls = sym ? checker.declarationsOf(sym) : [];
    const d = decls[0];
    if (!d) return member ? "member" : null;
    if (!programFile(d)) return member ? "declared-member" : "declared-binding";
    if (ts.isParameter(d) || ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertySignature(d) || ts.isBindingElement(d)) return bindingOrigin(d);
    // A literal's property (`{ k: v }`, `{ v }`): its value is the site.
    if (ts.isPropertyAssignment(d) && anyTyped(d.initializer)) return null;
    if (ts.isShorthandPropertyAssignment(d) && anyTyped(d.name)) return null;
    return member ? "member" : "binding";
  };
  if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr) || ts.isSatisfiesExpression(expr)) return null;
  if (ts.isAsExpression(expr) || ts.isTypeAssertion(expr)) return isAnyTypeNode(expr.type as ts.TypeNode) ? null : "assertion";
  if (ts.isIdentifier(expr)) {
    // A shorthand property's name (`{ v }`) reads the variable, not the property the literal declares.
    const parent = expr.parent;
    const shorthand = ts.isShorthandPropertyAssignment(parent) && parent.name === expr;
    return declOrigin(shorthand ? checker.getShorthandAssignmentValueSymbol(parent) : checker.getSymbolAtLocation(expr), false);
  }
  if (expr.kind === ts.SyntaxKind.ThisKeyword) return "implicit-this";
  if (ts.isPropertyAccessExpression(expr)) {
    if (anyTyped(expr.expression)) return null;
    return declOrigin(checker.getSymbolAtLocation(expr.name), true);
  }
  if (ts.isElementAccessExpression(expr)) return anyTyped(expr.expression) || anyElementPinned(expr.expression) ? null : "index";
  if (ts.isCallExpression(expr) || ts.isNewExpression(expr) || ts.isTaggedTemplateExpression(expr)) {
    const callee = ts.isTaggedTemplateExpression(expr) ? expr.tag : expr.expression;
    if (anyTyped(callee)) return null;
    const signature = checker.getResolvedSignature(expr);
    const decl = signature ? checker.signatureDeclaration(signature) : undefined;
    if (decl === undefined || !ts.isFunctionLike(decl)) return "call";
    if (!programFile(decl)) return "declared-return";
    if (isAnyTypeNode(decl.type)) return null;
    // An inferred `any` return is its body's value: the body's sites report it.
    return decl.type === undefined ? null : "return";
  }
  if (ts.isAwaitExpression(expr)) return anyTyped(expr.expression) ? null : "await";
  return null;
}

/** `Error.prepareStackTrace` in a JavaScript source on the browser target:
 * V8's stack-formatting hook lives on the PAGE's Error constructor (React
 * clears and restores it around component-stack probes), so reads and writes
 * both address that object. Returns the page-side receiver read, or null. */
export function pageErrorHookOf(lowerer: Lowerer, access: ts.PropertyAccessExpression): IrExpr | null {
  if (!browserTarget() || access.questionDotToken || access.name.text !== "prepareStackTrace") return null;
  if (!isJsSourceFile(access.getSourceFile()) || stdlibGlobalNameOf(lowerer, access.expression) !== "Error") return null;
  const loc = locOf(access);
  // (error.prepareStackTraceGet: the page's property on the web host, undefined on the native host)
  return { kind: "libCall", fn: "error.prepareStackTraceGet", args: [], type: DYN, loc };
}

const MATCH_RESULT_MUTATORS = new Set(["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill", "copyWithin"]);
/** Browser target: a write to a RegExpExecArray / RegExpMatchArray (an element store, a length store, a mutating
 * method). The result's typed form and the real array it becomes in untyped code are two copies once it has
 * crossed, so a write that one side cannot see would silently diverge; it is refused instead. */
export function refuseMatchResultWrite(lowerer: Lowerer, expr: ts.Expression): void {
  if (!browserTarget()) return;
  let receiver: ts.Expression | undefined;
  const target = (e: ts.Expression): ts.Expression | undefined =>
    ts.isElementAccessExpression(e) || (ts.isPropertyAccessExpression(e) && e.name.text === "length") ? e.expression : undefined;
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && expr.operatorToken.kind <= ts.SyntaxKind.LastAssignment) receiver = target(expr.left);
  else if ((ts.isPrefixUnaryExpression(expr) || ts.isPostfixUnaryExpression(expr)) && (expr.operator === ts.SyntaxKind.PlusPlusToken || expr.operator === ts.SyntaxKind.MinusMinusToken)) receiver = target(expr.operand);
  else if (ts.isDeleteExpression(expr)) receiver = target(expr.expression);
  else if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && MATCH_RESULT_MUTATORS.has(expr.expression.name.text)) receiver = expr.expression.expression;
  if (receiver === undefined) return;
  const sym = lowerer.checker.getNonNullableType(lowerer.typeOf(receiver)).getSymbol();
  if (sym === undefined || (sym.name !== "RegExpExecArray" && sym.name !== "RegExpMatchArray") || !lowerer.isStdlibSymbol(sym)) return;
  lowerer.unsupported("SC1090", expr, `writing to a ${sym.name} (a regex match result is read-only here: once it crosses into untyped code it is a separate real array, so a write could not reach both; copy it first with .slice())`);
}

function lowerExprInner(lowerer: Lowerer, expr: ts.Expression): IrExpr {
    refuseMatchResultWrite(lowerer, expr);
    const loc = locOf(expr);

    // An optional chain's guarded receiver: already evaluated by the
    // enclosing optChain — read the bind temp instead of re-lowering.
    const chainRecv = lowerer.chainRecvByNode.get(expr);
    if (chainRecv) return { ...chainRecv, loc };

    // --external-types supplies CHECKER truth only. A value rooted in one
    // of those declarations has no runtime implementation in scriptc, so
    // every use fences at its expression instead of accidentally lowering
    // as an ambient ReferenceError or a structural value. This keeps the
    // rest of coverage measurable without overstating the host boundary.
    const externalTypeSpecifier = lowerer.externalTypeSpecifierOf(expr);
    if (externalTypeSpecifier !== null) {
      lowerer.externalHostFence(externalTypeSpecifier, expr);
    }

    // define (bundler-style constants): a free dotted name compiles as its literal.
    if (defines().size && (ts.isPropertyAccessExpression(expr) || ts.isIdentifier(expr))) {
      const defined = definedValue(lowerer, expr, loc);
      if (defined) return defined;
    }

    if (ts.isNumericLiteral(expr)) {
      const value = Number(expr.text.replace(/_/g, ""));
      // Ask 4's representability input: a DECIMAL INTEGER source spelling
      // that does not survive the trip through f64 (parse, format back,
      // compare) rides the literal so the library integer-boundary check
      // can refuse on the author's source text. `expr.text` is the
      // scanner's COOKED value (already the nearest double), so the
      // source spelling comes from the file text; numeric separators are
      // spelling sugar and strip first. Round-tripping literals (every
      // integer within ±(2^53−1)) and non-integer spellings carry
      // nothing, so the IR is unchanged for programs that held their
      // numbers.
      const spelled = expr.getText().replace(/_/g, "");
      if (/^\d+$/.test(spelled) && String(Number(spelled)) !== spelled) {
        return { kind: "numLit", value: Number(spelled), spelling: spelled, type: F64, loc };
      }
      return { kind: "numLit", value, type: F64, loc };
    }
    if (ts.isBigIntLiteral(expr)) {
      const spelling = expr.getText().replace(/_/g, "").replace(/n$/i, "");
      return {
        kind: "libCall",
        fn: "bigint.parse",
        args: [{ kind: "strLit", value: spelling, type: STRING, loc }],
        type: BIGINT_T,
        loc,
      };
    }
    if (expr.kind === ts.SyntaxKind.TrueKeyword) {
      return { kind: "boolLit", value: true, type: BOOL, loc };
    }
    if (expr.kind === ts.SyntaxKind.FalseKeyword) {
      return { kind: "boolLit", value: false, type: BOOL, loc };
    }
    if (expr.kind === ts.SyntaxKind.NullKeyword) {
      // A unit literal: representable only where a union slot's coercion
      // immediately wraps it (coerceToExpected), or against a union in
      // ===/!== (lowerUnitComparison). Anything else fails on its type.
      return { kind: "unitLit", unit: "null", type: NULL_T, loc };
    }
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      return { kind: "strLit", value: expr.text, type: STRING, loc };
    }
    if (ts.isRegularExpressionLiteral(expr)) return lowerer.lowerRegexLiteral(expr);
    if (ts.isTemplateExpression(expr)) return lowerer.lowerTemplate(expr);
    if (ts.isTaggedTemplateExpression(expr)) {
      // `String.raw` — the ONE lowered tag: the template's RAW text,
      // escapes staying characters (String.raw`C:\System` keeps the
      // backslash; the wslpath idiom). Substitutions splice exactly like
      // an untagged template, just over the raw spans. Every other tag
      // is the general lowering — an interned per-site strings object
      // plus an ordinary call (lowerTaggedTemplate).
      if (
        ts.isPropertyAccessExpression(expr.tag) &&
        lowerer.stdlibGlobalMember(expr.tag, "String") === "raw"
      ) {
        if (ts.isNoSubstitutionTemplateLiteral(expr.template)) {
          return { kind: "strLit", value: templateRawTextOf(expr.template), type: STRING, loc };
        }
        const t = expr.template;
        const pieces: IrExpr[] = [];
        const headRaw = templateRawTextOf(t.head);
        if (headRaw !== "") pieces.push({ kind: "strLit", value: headRaw, type: STRING, loc });
        for (const span of t.templateSpans) {
          pieces.push(
            lowerer.caughtToString(span.expression) ??
              lowerer.ensureString(lowerer.lowerExpr(span.expression), span.expression),
          );
          const raw = templateRawTextOf(span.literal);
          if (raw !== "") {
            pieces.push({ kind: "strLit", value: raw, type: STRING, loc: locOf(span.literal) });
          }
        }
        if (pieces.length === 0) return { kind: "strLit", value: "", type: STRING, loc };
        return pieces.reduce((acc, p) => ({ kind: "strConcat", left: acc, right: p, type: STRING, loc }));
      }
      return lowerTaggedTemplate(lowerer, expr);
    }
    if (ts.isParenthesizedExpression(expr)) return lowerer.lowerExpr(expr.expression);
    // Type-level wrappers: `satisfies` and `!` erase completely; the runtime
    // value is the inner expression's. `as` erases too UNLESS the inner
    // value is dyn ('unknown') — then the cast is THE dynamic boundary and
    // compiles to a runtime validation (see lowerAsExpression). The one
    // static exception is a record assertion that changes monomorphic
    // shape: it uses the established copy/reshape path so subsequent
    // record reads name the representation the assertion selected.
    // `x!` erases the TYPE but must NARROW the VALUE: tsc types the
    // assertion as the non-nullish type, so a union-typed inner bridges to
    // the asserted arm (`groups.get(k)!.push(v)` — the Map get-or-init
    // idiom). Unlike checker-PROVEN narrowing, `!` is an unchecked
    // assertion, so the extraction is CHECKED: a lying `!` (the value
    // still held undefined/null, or another arm) throws the catchable
    // TypeError — divergence 38's stance, matching the widening-site
    // traps. Sub-union assertions and non-union inners keep their
    // historic erasure (the widening sites re-tag with traps already).
    if (ts.isNonNullExpression(expr)) {
      const inner = lowerer.lowerExpr(expr.expression);
      if (inner.type.kind === "union") {
        const use = runtimeOptionalUseOf(expr);
        if (runtimeOptionalAssertionErases(lowerer, expr, inner, use)) return inner;
        // A destination that holds null or undefined keeps the value, as `!` does in JavaScript (`return
        // cache.get(key)!` from a function returning `T | null`); the destination's own coercion re-tags it
        // (upstream scriptc b80666adb4).
        if (assertionDestinationHoldsNullish(lowerer, expr, inner.type)) return inner;
        const target = lowerer.mapTypeOf(lowerer.typeOf(expr));
        // `item.rules! & Rule.Keep`: an operator takes the missing number as NaN.
        if (tsUntyped() && target?.kind === "f64" && isNumberOperand(expr)) return missingAsNaN(lowerer, inner, loc);
        if (target && target.kind !== "union" && !typeEquals(target, inner.type)) {
          const helper = lowerer.narrowedArmHelper(inner.type.unionId, target, loc);
          if (helper) {
            return { kind: "call", callee: helper, args: [inner], type: target, loc };
          }
        }
        return inner;
      }
      if (tsUntyped() && inner.type.kind === "dyn") {
        const held = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        if (held?.kind === "union" && assertionDestinationHoldsNullish(lowerer, expr, held)) return lowerer.coerceToExpected(inner, held);
      }
      return lowerer.maybeNarrow(inner, expr);
    }
    if (ts.isSatisfiesExpression(expr)) {
      return lowerer.lowerExpr(expr.expression);
    }
    if (ts.isAsExpression(expr) || ts.isTypeAssertion(expr)) return lowerer.lowerAsExpression(expr);
    if (ts.isVoidExpression(expr)) {
      // `void e` in VALUE position is the undefined value after evaluating
      // e. A side-effect-free operand drops entirely (`void 0` — the
      // classic undefined spelling; the surrounding slot's coercion wraps
      // the unit like any bare `undefined`). An effectful operand runs as
      // the statement it would be in statement position (lowerExprStatement:
      // its value discarded), sequenced before the undefined result.
      const undef: IrExpr = { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(expr) };
      if (sideEffectFreeOptionValue(expr.expression)) return undef;
      return { kind: "seqExpr", stmts: [lowerer.lowerExprStatement(expr.expression)], result: undef, type: UNDEFINED_T, loc: locOf(expr) };
    }
    // Literals in an `any`-typed slot (the CONTEXTUAL type is what the
    // record/array lowerings would consult) build natively in the island:
    // each value lowers statically and marshals in. An UNMAPPABLE
    // contextual type falls back to the literal's own type, exactly like
    // lowerObjectLiteral's fallback — a package call's options parameter
    // is often an unmappable intersection while the literal's own type
    // absorbs to jsval (a bare-jsval field, an npm-typed member).
    if (
      (ts.isObjectLiteralExpression(expr) || ts.isArrayLiteralExpression(expr)) &&
      (() => {
        // A pattern's own literal (`const [first, ...rest] = [list, other]`) is compiled on both sides; without a page
        // engine the island would only copy what it holds.
        if (nativePageWithoutEngine() && nativeAnyEnabled() && isJsSourceFile(expr.getSourceFile()) &&
            patternSourceLiteral(expr)) return false;
        const ctxTs = lowerer.checker.getContextualType(expr);
        const mapped = (ctxTs ? lowerer.mapTypeOf(ctxTs) : null) ?? lowerer.mapTypeOf(lowerer.typeOf(expr));
        if (mapped?.kind !== "jsval") return false;
        // The tsgo readonly-[] panic repair (see lowerArrayLiteral): an
        // EMPTY array literal under a const assertion is the empty tuple —
        // its `any` answer is a panicked query, not an island slot.
        if (ts.isArrayLiteralExpression(expr) && expr.elements.length === 0 && underConstAssertion(expr)) {
          return false;
        }
        // A JS variable INITIALIZER whose BINDING registered as a
        // checked-dynamic module global (the typedef-annotated
        // doc-builder consts whose JSDoc types degraded — DYN slots):
        // the island build could never land (no engine→dyn crossing
        // exists), so the literal takes its own world's path instead —
        // the dyn literal, or a static record the slot converts.
        if (
          isJsSourceFile(expr.getSourceFile()) &&
          ts.isVariableDeclaration(expr.parent) &&
          expr.parent.initializer === expr &&
          ts.isIdentifier(expr.parent.name)
        ) {
          const bindSym = lowerer.checker.getSymbolAtLocation(expr.parent.name);
          const g = bindSym ? lowerer.globalsBySymbol.get(bindSym) : undefined;
          if (g?.type.kind === "dyn") return false;
        }
        // A PROJECT-DECLARED contextual type that only ABSORBED to the
        // island (a doc-builder typedef whose field's JSDoc type
        // reference degraded to checker-`any` — the tsgo multi-file
        // value-as-type residue) is not an npm slot: when the literal's
        // OWN type maps statically, it builds that way — the binding's
        // checked-dynamic slot takes the dyn conversion. Genuinely
        // island slots (npm .d.ts provenance, plain `any`) keep the
        // native build.
        if (ctxTs !== undefined && (ctxTs.flags & ts.TypeFlags.Any) === 0) {
          // Intersection/tuple typedefs (`Line & {readonly soft: true}`)
          // carry provenance on the ALIAS symbol.
          const sym = ctxTs.getSymbol() ?? ctxTs.getAliasSymbol();
          const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
          const projectDeclared =
            decls.length > 0 &&
            decls.every((d) => {
              const sf = d.getSourceFile();
              return !sf.isDeclarationFile && !sf.fileName.includes("/node_modules/");
            });
          if (projectDeclared) {
            // A spread already stored in the island must copy there too.
            // Later overrides can make the literal's own inferred shape
            // appear static without making that source a native record.
            if (ts.isObjectLiteralExpression(expr) && expr.properties.some((p) =>
              ts.isSpreadAssignment(p) && lowerer.mapTypeOf(lowerer.typeOf(p.expression))?.kind === "jsval")) {
              return true;
            }
            const own = lowerer.mapTypeOf(lowerer.typeOf(expr));
            if (own?.kind === "record" || own?.kind === "array") return false;
          }
        }
        return true;
      })()
    ) {
      if (ts.isObjectLiteralExpression(expr)) {
        // Two engine literals when a CONDITIONAL spread participates
        // (`{ a, ...(c ? { k: v } : {}) }` — the optional-key idiom): the
        // whole literal becomes `c ? objLit(with) : objLit(without)`. The
        // shared properties' nodes ride BOTH arms (exactly one arm
        // evaluates, so each property still evaluates once); the reorder
        // of `c` before earlier properties is unobservable because the
        // condition must be a side-effect-free read. The spread arm's keys
        // are truly ABSENT when the empty arm is taken — engine-exact
        // (`"k" in o` is false), which the static record path can't say.
        const argsWithout: IrExpr[] = [];
        const argsWith: IrExpr[] = [];
        const getters: { name: string; fn: IrExpr; loc: SrcLoc }[] = [];
        let spread: { cond: IrExpr; whenTrue: boolean } | null = null;
        // A MEMBER a JS file cannot lower or marshal: defer like a
        // statement fence, shaped by what the member IS. A FUNCTION-shaped
        // member (a generic function as a value, a signature with
        // checked-dynamic parameters — the doc-builder public aggregate's
        // degraded pieces) becomes a host closure that THROWS the captured
        // diagnostic when invoked — building the aggregate compiles and
        // only a CALL through the island stops the run. A DATA-shaped
        // member must NOT become a callable (the retired fence box's
        // silent wrong answers: typeof said "function", downstream errors
        // blamed the wrong thing — the withPlugins `plugins:` slot), so it
        // defines through the engine's getter machinery instead: READING
        // the member throws the diagnostic — the honest granularity, since
        // using the value is exactly what cannot be answered. `getterName`
        // null keeps the closure shape (function-shaped members, and the
        // conditional-spread arms where getters cannot combine).
        const islandMemberFence = (diagsBefore: number, err: PoisonError, valueNode: ts.Node, getterName: string | null = null): IrExpr | null => {
          if (!defersRefusals(expr.getSourceFile())) throw err;
          const fence = lowerer.deferToRuntimeFence(diagsBefore, valueNode, {
            kind: "closure",
            name: () => lowerer.closureName(locOf(valueNode), "_islfence"),
            returnType: VOID,
            type: { kind: "func", params: [], ret: VOID },
          });
          if (!fence) throw err;
          if (getterName !== null) {
            getters.push({ name: getterName, fn: lowerer.jsvalIn(fence, valueNode), loc: locOf(valueNode) });
            return null;
          }
          return lowerer.jsvalIn(fence, valueNode);
        };
        // The member's SHAPE decides the fence's granularity: syntactic
        // functions and checker-callable values keep the call-time
        // closure; everything else (call results, awaits, data reads —
        // the withPlugins `plugins:` shape) fences at the READ.
        const funcShapedMember = (p: ts.ObjectLiteralElementLike): boolean => {
          if (ts.isMethodDeclaration(p)) return true;
          const src: ts.Node | null = ts.isPropertyAssignment(p)
            ? p.initializer
            : ts.isShorthandPropertyAssignment(p)
              ? p.name
              : null;
          if (!src || !ts.isExpression(src)) return true; // unknown form: keep the closure shape
          let inner: ts.Expression = src;
          while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
          if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) return true;
          return lowerer.checker.getCallSignatures(lowerer.typeOf(src)).length > 0;
        };
        const pushProp = (
          name: ts.PropertyName,
          value: IrExpr,
          valueNode: ts.Node,
          into: IrExpr[][],
        ): void => {
          const diagsBefore = lowerer.diags.length;
          let marshaled: IrExpr;
          try {
            marshaled = lowerer.jsvalIn(value, valueNode);
          } catch (err) {
            // A value that LOWERED but cannot cross (a promise, a class
            // instance): func-typed values keep the call-time closure;
            // data-shaped values fence at the read (the getter), unless a
            // conditional spread owns the literal (getters cannot combine).
            if (!(err instanceof PoisonError)) throw err;
            const asGetter = value.type.kind !== "func" && spread === null;
            const fence = islandMemberFence(diagsBefore, err, valueNode, asGetter ? literalKeyOf(name)! : null);
            if (fence === null) return; // registered as a fence getter — no data property
            marshaled = fence;
          }
          for (const args of into) {
            args.push({
              kind: "jsMarshal",
              value: { kind: "strLit", value: literalKeyOf(name)!, type: STRING, loc: locOf(name) },
              type: JSVAL, loc: locOf(name),
            });
            args.push(marshaled);
          }
        };
        // Spreads the two shapes below cannot take (a conditional whose arm is
        // not an object literal — `...(hook ? hook() : {})` —, a spread after
        // explicit properties, or a conditional spread beside another spread —
        // `{ ...(key ? { "x-key": key } : {}), ...init?.headers }`): compose in
        // source order onto a fresh object.
        // Runs of plain properties become one literal; each spread source copies
        // in (objSpread, the same copy the plain-spread path uses), so later
        // keys win and every value evaluates in source order.
        const spreadCount = expr.properties.filter((p) => ts.isSpreadAssignment(p)).length;
        const composeInOrder = expr.properties.some((p, i) => ts.isSpreadAssignment(p) &&
          (conditionalSpreadOf(p.expression) === "unsupported" || (spreadCount > 1 && conditionalSpreadOf(p.expression) !== null) ||
            expr.properties.slice(0, i).some((q) => !ts.isSpreadAssignment(q))));
        if (composeInOrder) {
          let acc: IrExpr = { kind: "jsOp", op: "objLit", args: [], type: JSVAL, loc };
          let segment: IrExpr[] = [];
          const flush = () => {
            if (segment.length === 0) return;
            acc = { kind: "jsOp", op: "objSpread", args: [acc, { kind: "jsOp", op: "objLit", args: segment, type: JSVAL, loc }], type: JSVAL, loc };
            segment = [];
          };
          for (const prop of expr.properties) {
            if (ts.isSpreadAssignment(prop)) {
              flush();
              // A conditional source crosses arm by arm: unifying the arms into
              // one record type would check `{}` against the other arm's fields.
              let source: ts.Expression = prop.expression;
              while (ts.isParenthesizedExpression(source)) source = source.expression;
              const crossed: IrExpr = ts.isConditionalExpression(source)
                ? { kind: "ternary", cond: lowerer.lowerCondition(source.condition),
                  then: lowerer.jsvalIn(lowerer.lowerExpr(source.whenTrue), source.whenTrue),
                  else_: lowerer.jsvalIn(lowerer.lowerExpr(source.whenFalse), source.whenFalse), type: JSVAL, loc }
                : lowerer.jsvalIn(lowerer.lowerExpr(prop.expression), prop.expression);
              acc = { kind: "jsOp", op: "objSpread", args: [acc, crossed], type: JSVAL, loc };
              continue;
            }
            const name = prop.name;
            const value = ts.isPropertyAssignment(prop) ? lowerer.lowerExpr(prop.initializer)
              : ts.isShorthandPropertyAssignment(prop) ? lowerer.lowerShorthandValue(prop) : null;
            if (!value || !name || literalKeyOf(name) === null) {
              lowerer.unsupported("SC1090", prop, "this property form beside spreads in an 'any'-typed object literal (only `name: value` and shorthand names compose with spreads)");
            }
            pushProp(name, value, prop, [segment]);
          }
          flush();
          return acc;
        }
        const spreadSrcs: IrExpr[] = [];
        let sawPlainProp = false;
        for (const prop of expr.properties) {
          if (ts.isSpreadAssignment(prop)) {
            const cs = conditionalSpreadOf(prop.expression);
            if (cs && cs !== "unsupported" && !spread) {
              if (spreadSrcs.length > 0) {
                lowerer.unsupported(
                  "SC1090",
                  prop,
                  "a conditional spread mixed with plain spreads in an 'any'-typed object literal",
                );
              }
              const cond = lowerer.lowerCondition(cs.cond);
              if (!isSafeToMoveConditionEarlier(cond)) {
                lowerer.unsupported(
                  "SC1090",
                  prop,
                  "conditional spreads with effectful conditions in an 'any'-typed object literal (bind the condition to a const first)",
                );
              }
              spread = { cond, whenTrue: cs.whenTrue };
              for (const p of cs.props) {
                const v = ts.isPropertyAssignment(p) ? lowerer.lowerExpr(p.initializer) : lowerer.lowerShorthandValue(p);
                pushProp(p.name, v, p, [argsWith]);
              }
              continue;
            }
            // A PLAIN spread (`{ ...options, plugins }` — the withPlugins
            // argument-rebuild shape): the source copies into the fresh
            // engine object through the spec's CopyDataProperties (the
            // objSpread op). Spreads must precede explicit properties
            // (the composition applies explicit keys AFTER the copies —
            // JS's later-wins — which a spread after them would invert);
            // mixing with a conditional spread keeps the fence.
            if (cs === undefined || cs === null) {
              if (sawPlainProp || spread) {
                lowerer.unsupported(
                  "SC1090",
                  prop,
                  "object spread after explicit properties (or mixed with a conditional spread) in an 'any'-typed object literal — spreads must come first",
                );
              }
              spreadSrcs.push(lowerer.jsvalIn(lowerer.lowerExpr(prop.expression), prop.expression));
              continue;
            }
            lowerer.unsupported(
              "SC1090",
              prop,
              "this spread form in an 'any'-typed object literal (one `...(c ? { k: v } : {})` conditional spread is supported — bind other shapes to a const and set keys explicitly)",
            );
          }
          sawPlainProp = true;
          // `name: value`, the shorthand `{ name }` (the value is the
          // identifier itself, resolved through the shorthand VALUE symbol
          // like the static record path), and METHODS — `{ load() {...} }`
          // is a function expression under a shorthand name, marshaled
          // like any closure value (this-uses keep the static path's
          // rejection); everything else keeps the fence. Identifier and
          // string-literal keys — engine property names have no
          // identifier restriction ("content-type").
          const name = prop.name;
          // A GET accessor (`get root() { return ROOT_INDENT; }` — the
          // doc-printer's self-referential root-indent shape): the body
          // lowers as a zero-param closure marshaled into the engine, and
          // the property defines through the engine's own getter
          // machinery AFTER the literal builds (the defineGetter op) —
          // reads through the handle invoke it natively. `this` in the
          // body keeps the object-method rejection; setters stay fenced.
          if (ts.isGetAccessorDeclaration(prop) && prop.body && name && literalKeyOf(name) !== null) {
            lowerer.rejectThisInObjectMethod(prop.body);
            getters.push({ name: literalKeyOf(name)!, fn: lowerer.jsvalIn(lowerer.lowerLambda(prop), prop), loc: locOf(prop) });
            continue;
          }
          // A member VALUE that cannot lower at all (a generic function
          // referenced as a value — the aggregate's `align`): the same
          // call-time fence deferral pushProp applies to marshal failures.
          let value: IrExpr | null = null;
          const valueDiagsBefore = lowerer.diags.length;
          try {
            value = ts.isPropertyAssignment(prop)
              ? lowerer.lowerExpr(prop.initializer)
              : ts.isShorthandPropertyAssignment(prop)
                ? lowerer.lowerShorthandValue(prop)
                : ts.isMethodDeclaration(prop) && prop.body
                  ? (lowerer.rejectThisInObjectMethod(prop.body), lowerer.lowerLambda(prop))
                  : null;
          } catch (err) {
            if (!(err instanceof PoisonError)) throw err;
            const nameText =
              name ? literalKeyOf(name) : null;
            const asGetter = nameText !== null && spread === null && !funcShapedMember(prop);
            value = islandMemberFence(valueDiagsBefore, err, prop, asGetter ? nameText : null);
            if (value === null) continue; // registered as a fence getter — no data property
          }
          if (value && name && literalKeyOf(name) !== null) {
            pushProp(name, value, prop, [argsWithout, argsWith]);
          } else {
            lowerer.unsupported(
              "SC1090",
              prop,
              "this property form in an 'any'-typed object literal (only `name: value`, shorthand names, methods, and get accessors are supported)",
            );
          }
        }
        const withGetters = (obj: IrExpr): IrExpr =>
          getters.reduce<IrExpr>(
            (acc, g) => ({
              kind: "jsOp",
              op: "defineGetter",
              args: [
                acc,
                { kind: "jsMarshal", value: { kind: "strLit", value: g.name, type: STRING, loc: g.loc }, type: JSVAL, loc: g.loc },
                g.fn,
              ],
              type: JSVAL,
              loc: g.loc,
            }),
            obj,
          );
        if (!spread) {
          if (spreadSrcs.length === 0) {
            return withGetters({ kind: "jsOp", op: "objLit", args: argsWithout, type: JSVAL, loc });
          }
          // Plain spreads compose left to right onto a fresh object, the
          // explicit properties merging LAST (JS's later-wins): spread
          // sources evaluate before later property values by nesting
          // order, exactly the source order.
          let acc: IrExpr = { kind: "jsOp", op: "objLit", args: [], type: JSVAL, loc };
          for (const src of spreadSrcs) {
            acc = { kind: "jsOp", op: "objSpread", args: [acc, src], type: JSVAL, loc };
          }
          if (argsWithout.length > 0) {
            acc = {
              kind: "jsOp",
              op: "objSpread",
              args: [acc, { kind: "jsOp", op: "objLit", args: argsWithout, type: JSVAL, loc }],
              type: JSVAL,
              loc,
            };
          }
          return withGetters(acc);
        }
        if (getters.length > 0) {
          lowerer.unsupported("SC1090", expr, "get accessors combined with conditional spreads in an 'any'-typed object literal");
        }
        const withLit: IrExpr = { kind: "jsOp", op: "objLit", args: argsWith, type: JSVAL, loc };
        const withoutLit: IrExpr = { kind: "jsOp", op: "objLit", args: argsWithout, type: JSVAL, loc };
        return {
          kind: "ternary",
          cond: spread.cond,
          then: spread.whenTrue ? withLit : withoutLit,
          else_: spread.whenTrue ? withoutLit : withLit,
          type: JSVAL,
          loc,
        };
      }
      // Spread elements: `[a, ...xs, b]` is `[].concat([a], Array.from(xs), [b])`
      // — Array.from runs the iterator protocol, concat then flattens each
      // (always-array) segment exactly one level. Evaluation stays in order.
      if (expr.elements.some(ts.isSpreadElement)) {
        // Native host (hostHandles): the page has no Array global to run Array.from on (and may hold none of the operands as
        // its own values), so the spread runs the iteration protocol in Wasm into a compiled array (IteratorToList per
        // ArrayAccumulation, holes read as undefined) and the island receives that array. So does the LLVM lane's spread of
        // a checked-dynamic source (a Map or Set of page values), which the page would receive as an opaque value.
        if (nativeDyn() && (hostHandlesEnabled() || (llvmLaneTarget() &&
            expr.elements.some((el) => ts.isSpreadElement(el) && lowerer.mapTypeOf(lowerer.typeOf(el.expression))?.kind === "dyn")))) {
          const vector = lowerArrayLiteral(lowerer, expr, arrayOf(DYN) as IrType & { kind: "array" });
          return lowerer.jsvalIn(lowerer.coerceInto(expr, vector, DYN), expr);
        }
        const segments: IrExpr[] = [];
        let run: IrExpr[] = [];
        const flush = () => { if (run.length > 0) segments.push({ kind: "jsOp", op: "arrLit", args: run, type: JSVAL, loc }); run = []; };
        for (const el of expr.elements) {
          if (ts.isOmittedExpression(el)) lowerer.unsupported("SC1090", el, "holes in island array literals with spread elements");
          if (!ts.isSpreadElement(el)) { run.push(lowerer.jsvalIn(lowerer.lowerExpr(el), el)); continue; }
          flush();
          // A compiled iterable drains to a compiled array first: marshalled
          // as-is, a Set or Map would cross as an opaque (non-iterable) handle.
          let src = lowerer.lowerExpr(el.expression);
          src = lowerCollectionSpread(lowerer, src, el.expression) ?? src;
          if (src.type.kind === "string") src = strCharsCall(lowerer, src, locOf(el));
          if (src.type.kind === "bytes") src = { kind: "bytesIntrinsic", method: "toArray", receiver: src, args: [], type: arrayOf(F64), loc: locOf(el) };
          if (src.type.kind !== "array" && src.type.kind !== "jsval" && src.type.kind !== "dyn")
            lowerer.unsupported("SC1090", el, `spreading '${lowerer.fmt(src.type)}' into an island array literal`);
          const arrayCtor: IrExpr = { kind: "jsOp", op: "globalGet", name: "Array", args: [], type: JSVAL, loc };
          segments.push({ kind: "jsOp", op: "callMethod", name: "from", args: [arrayCtor, lowerer.jsvalIn(src, el.expression)], type: JSVAL, loc });
        }
        flush();
        return { kind: "jsOp", op: "callMethod", name: "concat", args: [{ kind: "jsOp", op: "arrLit", args: [], type: JSVAL, loc }, ...segments], type: JSVAL, loc };
      }
      const args = expr.elements.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el));
      return { kind: "jsOp", op: "arrLit", args, type: JSVAL, loc };
    }
    if (ts.isTypeOfExpression(expr)) {
      // Browser target: the page has no `process` (Vite defines none; process.env reads are replaced statically), so
      // `typeof process` is "undefined" there, decided statically like its members (a project decision, 2026-10-17: page
      // semantics), not by asking whatever host runs the module.
      if (lowerer.isStdlibGlobal(expr.expression, "process") && moduleLacksProcess(lowerer, expr.getSourceFile())) return { kind: "strLit", value: "undefined", type: STRING, loc: locOf(expr) };
      // Browser target: declared is not present. A global whose only declarations are ambient (the DOM library's, @types/node's, a project `declare`)
      // is the host's to supply, so `typeof NAME` asks the host at runtime (an absent name is "undefined"); only ECMAScript's own library names are known.
      const hostGlobal = hostSuppliedGlobalName(lowerer, expr.expression);
      if (hostGlobal === "process" && pageWithoutProcess(lowerer, expr.getSourceFile())) return { kind: "strLit", value: "undefined", type: STRING, loc };
      // A CommonJS module's wrapper bindings (require, module, exports, __filename, __dirname) are the module's, as Node's
      // module wrapper defines them, not globals a host supplies: `typeof require` in a CommonJS preload or entry read
      // "undefined" (and `typeof exports`, UMD's test for a CommonJS module, too). __filename and __dirname also in a
      // module its bundler ships as CommonJS (bundledAsCjs).
      const wrapper = cjsWrapperName(lowerer, expr.expression);
      if (wrapper !== null && (isCjsJsFile(expr.getSourceFile(), lowerer.program) ||
          ((wrapper === "__filename" || wrapper === "__dirname") && bundledAsCjs(lowerer, expr.getSourceFile())))) {
        return { kind: "strLit", value: CJS_WRAPPER_TYPEOF[wrapper]!, type: STRING, loc };
      }
      // An Electron main process's own module: no `window` or `document` (as `process` is absent on a page).
      if (nodeWorldAbsentGlobal(lowerer, expr.expression) !== null) return { kind: "strLit", value: "undefined", type: STRING, loc };
      if (hostGlobal !== null) {
        return { kind: "jsOp", op: "typeof", args: [{ kind: "jsOp", op: "globalGet", name: hostGlobal, args: [], type: JSVAL, loc }], type: STRING, loc };
      }
      // `typeof NAME` of an ambient global nothing defines (a bundler define
      // such as `declare const __BL_VERSION__: string` left unreplaced) is
      // "undefined" — typeof never throws for an unresolvable reference.
      if (undefinedAmbientGlobal(lowerer, expr.expression)) return { kind: "strLit", value: "undefined", type: STRING, loc };
      if (lowerer.isStdlibGlobal(expr.expression, "process")) return { kind: "strLit", value: "object", type: STRING, loc };
      if (lowerer.isStdlibGlobal(expr.expression, "fetch")) return { kind: "strLit", value: "function", type: STRING, loc };
      const performance = lowerPerfHooksTypeof(lowerer, expr.expression);
      if (performance) return performance;
      if (isNodeModuleValue(lowerer, expr.expression)) {
        return { kind: "strLit", value: "object", type: STRING, loc };
      }
      if (ts.isPropertyAccessExpression(expr.expression)) {
        const member = expr.expression;
        const prototype = member.expression;
        if (STRING_INDEX_METHODS.has(member.name.text) && ts.isPropertyAccessExpression(prototype) &&
            prototype.name.text === "prototype" && ts.isIdentifier(prototype.expression) &&
            lowerer.isStdlibGlobal(prototype.expression, "String") && lowerer.isStdlibMember(member)) {
          return { kind: "strLit", value: "function", type: STRING, loc };
        }
        if (member.name.text === "at" && ts.isPropertyAccessExpression(prototype) &&
            prototype.name.text === "prototype" && ts.isIdentifier(prototype.expression) &&
            lowerer.isStdlibGlobal(prototype.expression, "Array") && lowerer.isStdlibMember(member)) {
          return { kind: "strLit", value: "function", type: STRING, loc };
        }
        const presence = lowerPromiseThenPresence(
          lowerer,
          expr.expression,
          { kind: "strLit", value: "function", type: STRING, loc },
        );
        if (presence !== null) return presence;
      }
      // `typeof queueMicrotask` / `typeof DOMException` on a STDLIB global
      // whose declared type is callable or constructable: folds to
      // "function" BEFORE the operand lowers — the identity-token story
      // (JS files) deliberately represents these values as strings, and
      // the TS-file fence would name a value the program never needs; an
      // identifier read has no side effects to preserve. Node's answer for
      // every function and constructor global is "function" (the harness's
      // `typeof queueMicrotask === 'function'` probes). Shadowing locals
      // have non-stdlib symbols and keep the ordinary path.
      let tested = expr.expression;
      while (ts.isParenthesizedExpression(tested)) tested = tested.expression;
      if (ts.isIdentifier(tested)) {
        const sym = lowerer.checker.getSymbolAtLocation(tested);
        if (!sym && !lowerer.dynamic) {
          return { kind: "strLit", value: "undefined", type: STRING, loc };
        }
        if (lowerer.isStdlibSymbol(sym)) {
          const t = lowerer.typeOf(expr.expression);
          if (
            lowerer.checker.getCallSignatures(t).length > 0 ||
            lowerer.checker.getConstructSignatures(t).length > 0
          ) {
            return { kind: "strLit", value: "function", type: STRING, loc };
          }
        }
      }
      // `typeof (u as Arm).member`: JavaScript erases the assertion and reads the member from whatever u holds (a
      // missing member is undefined). Narrowing u to the asserted arm first threw when it held another arm (a
      // plugin registry's isResolvedPlugin probe over `PluginSpec | Plugin`: every caller of the probe failed).
      const asserted = assertedUnionMemberRead(lowerer, expr.expression);
      if (asserted) return { kind: "libCall", fn: "dyn.typeof", args: [asserted], type: STRING, loc };
      // A known static result type fixes typeof's answer, but its producer
      // still evaluates: calls, getters, and checked reads can have effects
      // or throw. Only trivial operands may disappear.
      let operand = lowerer.lowerExpr(expr.expression);
      if (operand.type.kind === "jsval") {
        return { kind: "jsOp", op: "typeof", args: [operand], type: STRING, loc };
      }
      // A checker-narrowed dyn read arrives as a VALIDATED extraction
      // (maybeNarrow's dynCheck bridge). typeof needs no extraction — the
      // dyn kind table answers the question directly, and answers it even
      // where the flow type lied (the extraction would throw instead) —
      // so unwrap back to the dyn value and take the dyn.typeof path.
      if (operand.kind === "dynCheck" && operand.value.type.kind === "dyn") {
        operand = operand.value;
      }
      const FOLD: Partial<Record<string, string>> = {
        f64: "number", bigint: "bigint", string: "string", bool: "boolean", func: "function",
        array: "object", object: "object", record: "object",
        symbol: "symbol",
        map: "object", set: "object", promise: "object", bytes: "object",
        regex: "object", generator: "object", classval: "function",
        moduleNs: "object",
        undefinedT: "undefined", nullT: "object",
      };
      // A number slot may hold an undefined typed-array read.
      if (operand.type.kind === "f64" && (wasmGcLaneTarget() || llvmLaneTarget())) return { kind: "libCall", fn: "num.typeof", args: [operand], type: STRING, loc };
      // Undefined slots: a string slot may hold undefined (the null string).
      if (operand.type.kind === "string" && undefinedSlots() && wasmGcLaneTarget()) return { kind: "libCall", fn: "str.typeof", args: [operand], type: STRING, loc };
      const folded = FOLD[operand.type.kind];
      if (folded) {
        const result: IrExpr = { kind: "strLit", value: folded, type: STRING, loc };
        return isSafeToDiscard(operand) ? result : {
          kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: operand, loc }], result, type: STRING, loc,
        };
      }
      // A union operand: every arm's typeof answer is static, so the value
      // form is a ternary chain over runtime TAG tests (arms grouped by
      // answer; the last group needs no test). The operand rides several
      // tests, so only side-effect-free reads compose — and when every arm
      // agrees the whole expression folds to that one string (dropping only
      // the pure read, the trust-the-checker bet lowerUnitComparison makes).
      // An effectful producer (a getter) evaluates once into a hidden local.
      const typeofPrelude: IrStmt[] = [];
      if (operand.type.kind === "union" && !isSafeToRepeat(operand) &&
          (lowerer.unions.get(operand.type.unionId)?.arms.every((arm) => typeofAnswer(arm) !== null) ?? false)) {
        const local = lowerer.declareHiddenLocal("%typeofOperand", operand.type);
        typeofPrelude.push({ kind: "varDecl", localId: local.id, init: operand, loc });
        operand = varRef(local.id, operand.type, loc);
      }
      if (operand.type.kind === "union" && isSafeToRepeat(operand)) {
        const def = lowerer.unions.get(operand.type.unionId);
        const answers = def?.arms.map(typeofAnswer);
        if (def && answers && answers.every((s): s is string => s !== null)) {
          const groups = new Map<string, number[]>();
          answers.forEach((s, i) => groups.set(s, [...(groups.get(s) ?? []), i]));
          const ordered = [...groups.entries()];
          let result: IrExpr = { kind: "strLit", value: ordered[ordered.length - 1]![0], type: STRING, loc };
          for (const [answer, tags] of ordered.slice(0, -1).reverse()) {
            let test: IrExpr = { kind: "unionIsTag", unionId: operand.type.unionId, tag: tags[0]!, negated: false, value: operand, type: BOOL, loc };
            for (const t of tags.slice(1)) {
              test = { kind: "logical", op: "||", left: test, right: { kind: "unionIsTag", unionId: operand.type.unionId, tag: t, negated: false, value: operand, type: BOOL, loc }, type: BOOL, loc };
            }
            result = { kind: "ternary", cond: test, then: { kind: "strLit", value: answer, type: STRING, loc }, else_: result, type: STRING, loc };
          }
          return typeofPrelude.length > 0 ? { kind: "seqExpr", stmts: typeofPrelude, result, type: STRING, loc } : result;
        }
      }
      if (operand.type.kind === "dyn") {
        // Bare typeof on a dyn value: the runtime's kind→string table
        // (null answers "object", boxed closures "function" — JS-exact
        // for every dyn kind; "bigint"/"symbol" have no producers).
        return { kind: "libCall", fn: "dyn.typeof", args: [operand], type: STRING, loc };
      }
      // Browser target: a Date is an object.
      if (operand.type.kind === "date" && browserTarget()) return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: operand, loc }], result: { kind: "strLit", value: "object", type: STRING, loc }, type: STRING, loc };
      lowerer.unsupported("SC1090", expr, "typeof expressions on statically-typed values");
    }
    if (ts.isIdentifier(expr)) {
      if (lowerer.isStdlibGlobal(expr, "console")) {
        return { kind: "libCall", fn: "console.native", args: [], type: DYN, loc };
      }
      // A page's module in an Electron program: no `process` (process.env stays, as bundlers replace it).
      if (expr.text === "process" && processModules() !== null && hostSuppliedGlobalName(lowerer, expr) !== null && pageWithoutProcess(lowerer, expr.getSourceFile()) &&
          !(ts.isPropertyAccessExpression(expr.parent) && expr.parent.expression === expr && expr.parent.name.text === "env")) {
        const type = lowerer.mapTypeOf(lowerer.typeOf(expr));
        return { kind: "libCall", fn: "global.undefRead", args: [{ kind: "strLit", value: "process", type: STRING, loc }], type: type?.kind === "dyn" ? DYN : JSVAL, loc };
      }

      // An Electron main process's own module: reading `window` or `document` throws their ReferenceError, as in Node.
      const absent = nodeWorldAbsentGlobal(lowerer, expr);
      if (absent !== null) {
        const type = lowerer.mapTypeOf(lowerer.typeOf(expr));
        return { kind: "libCall", fn: "global.undefRead", args: [{ kind: "strLit", value: absent, type: STRING, loc }], type: type?.kind === "dyn" ? DYN : JSVAL, loc };
      }

      const moduleValue = lowerNodeModuleIdentifier(lowerer, expr);
      if (moduleValue) return moduleValue;
      if (lowerer.isSelfReference(expr)) {
        return { kind: "selfRef", type: lowerer.ctx.selfType!, loc };
      }
      // `arguments` in a variadic JS function (the rest-marked form): the
      // synthetic trailing dyn-array param — lambdaSignature marked the
      // type and lowerLambda declared the local.
      if (expr.text === "arguments") {
        const binding = captureContextArguments(lowerer.fnStack);
        if (binding) return { kind: "varRef", localId: binding.id, type: DYN, loc };
      }
      // A compiler-projected adapter as a VALUE: the adapter has no
      // runtime function object (its calls rewrite directly) — call it
      // through its immutable binding instead.
      {
        const sym = lowerer.resolveValueSymbol(expr);
        const projection = sym ? lowerer.staticCallables.get(sym) : undefined;
        if (projection?.kind === "promisified-exec-file" || projection?.kind === "promisified-builtin") {
          lowerer.unsupported(
            "SC1090",
            expr,
            `a promisified builtin as a value (call '${expr.text}' directly)`,
          );
        }
        if (projection?.kind === "builtin-function") {
          if (!isJsSourceFile(expr.getSourceFile())) {
            const callable = lowerer.lowerBuiltinCallableValue({ module: projection.module, member: projection.member }, loc);
            if (callable) return callable;
          }
          lowerer.unsupported(
            "SC1090",
            expr,
            `a builtin function alias as an escaping value (call '${expr.text}' directly)`,
          );
        }
      }
      // Union-typed bindings read through tsc's control-flow narrowing:
      // when the checker types this USE as a single arm, maybeNarrow
      // bridges the tagged representation with a unionNarrow.
        const local = lowerer.resolveLocal(expr);
        if (local) {
          // A switch can dispatch past a lexical declaration. Keep this
          // previously refused codec form out until switch-scope TDZ boxes
          // model that skipped initialization, including value aliases.
          if (local.type.kind === "record" && recordTextCodecClass(lowerer.shapes.get(local.type.shapeId)!) !== null) {
            const symbol = lowerer.resolveValueSymbol(expr);
            const decl = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
            if (decl && ts.isVariableDeclaration(decl) && ts.isVariableDeclarationList(decl.parent)
              && (decl.parent.flags & ts.NodeFlags.BlockScoped) !== 0 && ts.isVariableStatement(decl.parent.parent)) {
              const clause = decl.parent.parent.parent;
              if ((ts.isCaseClause(clause) || ts.isDefaultClause(clause))
                && !(expr.getStart() >= clause.getStart() && expr.end <= clause.end)) {
                lowerer.unsupported("SC1090", expr, "codec bindings read from another switch clause before initialization is proven");
              }
            }
          }
          if (local.type.kind === "caught") return lowerer.caughtRead(expr, local, loc);
          const symbol = lowerer.resolveValueSymbol(expr);
          const runtimeOptionalRoot = lowerer.runtimeOptionalRootOf(local);
          const active = lowerer.runtimeOptionalLocals.has(runtimeOptionalRoot);
          const arithmetic = lowerer.runtimeOptionalArithmeticLocals.has(runtimeOptionalRoot);
          const captured = !!symbol &&
            lowerer.runtimeOptionalStorageLocals.has(runtimeOptionalRoot) &&
            (local.boxed === true || lowerer.ctx.captureBySymbol.get(symbol) === local || runtimeOptionalRoot !== local);
          if (arithmetic && !runtimeOptionalUseOf(expr)) {
            return { kind: "varRef", localId: local.id, type: local.type, loc };
          }
          if (active || captured) {
            const use = runtimeOptionalUseOf(expr);
            if (use?.complex) {
              // The LEFT operand of `??` / `||` / `&&` (`(chain ?? fallback).m()`):
              // the operator tests the stored value itself (an unset capture is
              // undefined), so the read is the storage union; the receiver the
              // member sees is the operator's result.
              let outer: ts.Node = expr;
              while (ts.isParenthesizedExpression(outer.parent)) outer = outer.parent;
              const logical = outer.parent;
              const leftOperand = ts.isBinaryExpression(logical) && logical.left === outer &&
                (logical.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
                  logical.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
                  logical.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken);
              if (leftOperand) return { kind: "varRef", localId: local.id, type: local.type, loc };
              // An arm of the conditional, or a right operand, IS the receiver once it is chosen
              // (`(x < 5 ? 0 : x).toFixed(2)`): an unset one throws at the member, the next thing that runs.
              if (local.type.kind !== "union" || (use.kind === "property" && !use.optional && isReceiverArm(expr, use.access.expression))) {
                return runtimeOptionalReceiverRead(lowerer, expr, local, use.kind === "property" ? use.access.name.text : null, loc);
              }
              lowerer.unsupported("SC1090", expr, "a logical or conditional receiver containing a runtime-optional capture");
            }
            if (use?.optional) return { kind: "varRef", localId: local.id, type: local.type, loc };
            if (use?.kind === "property") return runtimeOptionalReceiverRead(lowerer, expr, local, use.access.name.text, loc);
            if (use?.kind === "element") {
              const key = runtimeOptionalElementKey(use.access.argumentExpression);
              if (key === null) {
                return varRef(local.id, local.type, loc);
              }
              return runtimeOptionalReceiverRead(lowerer, expr, local, key, loc);
            }
            if (use?.kind === "call") {
              if (use.comma && !use.optional) {
                lowerer.unsupported("SC1090", use.access, "a direct call through a comma-wrapped runtime-optional capture");
              }
              return runtimeOptionalReceiverRead(lowerer, expr, local, null, loc);
            }
            if (runtimeOptionalObjectWalkerArg(lowerer, expr)) {
              const narrowed = lowerer.mapTypeOf(lowerer.typeOf(expr));
              if (local.type.kind === "union" && narrowed) {
                const helper = narrowed.kind === "union"
                  ? lowerer.narrowedRetagHelper(expr, local.type.unionId, narrowed.unionId, loc)
                  : !isUnitType(narrowed)
                    ? lowerer.narrowedArmHelper(local.type.unionId, narrowed, loc)
                    : null;
                if (helper) {
                  return { kind: "call", callee: helper, args: [varRef(local.id, local.type, loc)], type: narrowed, loc };
                }
              }
            }
            return { kind: "varRef", localId: local.id, type: local.type, loc };
          }
          // A binding kept `T | null` where the checker types it T (`const d = rec[k] ?? null`): read as stored, since the
          // checker's T would fold its null tests and truthiness away. Its consumers handle the union (a member read of
          // the null arm throws JS's TypeError).
          if (lowerer.keptNullLocals.has(local) && local.type.kind === "union") {
            // As a member, element or call receiver it is extracted checked: the null arm throws a catchable TypeError.
            const use = runtimeOptionalUseOf(expr);
            const present = lowerer.mapTypeOf(lowerer.typeOf(expr));
            if (use && !use.optional && !use.complex && present && present.kind !== "union" && !isUnitType(present)) {
              const helper = lowerer.narrowedArmHelper(local.type.unionId, present, loc);
              if (helper) return { kind: "call", callee: helper, args: [varRef(local.id, local.type, loc)], type: present, loc };
            }
            return varRef(local.id, local.type, loc);
          }
          const narrowed = lowerer.maybeNarrow({ kind: "varRef", localId: local.id, type: local.type, loc }, expr);
          if (narrowed.type.kind === "union" && lowerer.runtimeOptionalStorageLocals.has(runtimeOptionalRoot) &&
              lowerer.mapTypeOf(lowerer.typeOf(expr))?.kind === "record") {
            // A presence guard can be followed by a predicate strengthening
            // the record's fields. Its refined shape is not a stored union
            // arm: extract the original layout before reading a member.
            const use = runtimeOptionalUseOf(expr);
            if (use && !use.complex && !use.optional) {
              if (use.kind === "property") return runtimeOptionalReceiverRead(lowerer, expr, local, use.access.name.text, loc);
              if (use.kind === "element") {
                const key = runtimeOptionalElementKey(use.access.argumentExpression);
                if (key !== null) return runtimeOptionalReceiverRead(lowerer, expr, local, key, loc);
              }
            }
          }
          return narrowed;
      }
      // `import x = N.y` aliases resolve transparently through globalOf/
      // fnSigOf below; their source-order guards live here (a no-op for
      // every non-import= binding — see lower-namespaces.ts).
      fenceEarlyAliasUse(lowerer, expr, expr);
      const g = lowerer.globalOf(expr);
      if (g) {
        // A global typed by a class that never REGISTERED (its collection
        // fenced): the initializing assignment never lowered, so the read
        // can only observe garbage — and the emitter would name a struct
        // that does not exist. The blocked-binding cascade names the use;
        // without this the validator's registration check ICEs on the live
        // reference (`@this {T}` inference — signature 07).
        if (lowerer.typeNamesUnregisteredClass(g.type)) {
          lowerer.pushDiag(blockedBindingUseDiag(expr.text, loc));
          throw new PoisonError();
        }
        const ref: IrExpr = { kind: "varRef", localId: g.id, type: g.type, loc };
        if (lowerer.isRuntimeOptionalArithmeticGlobal(g) && !runtimeOptionalUseOf(expr)) {
          return ref;
        }
        const storageHasUndefined = g.type.kind === "union" &&
          lowerer.armTag(g.type.unionId, UNDEFINED_T) >= 0;
        if (lowerer.isRuntimeOptionalGlobal(g) || storageHasUndefined) {
          // A checker-narrowed global receiver (`if (tags !== undefined)
          // tags[tags.length] = ...`, or `a ? Object.keys(a) : ...`) is
          // still stored as the runtime optional union. Extract the proven
          // value arm before routing the member/element operation so dynamic
          // keys and builtin record walkers do not see a union receiver.
          const narrowed = lowerer.mapTypeOf(lowerer.typeOf(expr));
          const arithmeticUnion = g.type.kind === "union" &&
            (lowerer.unions.get(g.type.unionId)?.arms.length === 2) &&
            lowerer.unions.get(g.type.unionId)!.arms.some((a) => a.kind === "f64") &&
            lowerer.unions.get(g.type.unionId)!.arms.some((a) => a.kind === "string");
          if (
            !arithmeticUnion && !isPresenceProbe(expr) && !lowerer.earlyReadRefs.has(expr) && g.type.kind === "union" && narrowed && narrowed.kind !== "union" &&
            !isUnitType(narrowed) &&
            !(narrowed.kind === "record" && recordTextCodecClass(lowerer.shapes.get(narrowed.shapeId)!) !== null) &&
            narrowed.kind !== "f64" && narrowed.kind !== "string" && narrowed.kind !== "bool" &&
            lowerer.armTag(g.type.unionId, narrowed) >= 0
          ) {
            const helper = lowerer.narrowedArmHelper(g.type.unionId, narrowed, loc);
            if (helper) return { kind: "call", callee: helper, args: [ref], type: narrowed, loc };
          }
          const use = runtimeOptionalUseOf(expr);
          // The enclosing logical/conditional expression consumes the union
          // before any member operation runs (`(value ?? fallback).length`).
          // Keep the tagged value intact and let that lazy expression decide
          // its branch; extracting here would evaluate or throw too early.
          if (use?.complex) return ref;
          if (use?.optional) return ref;
          if (use?.kind === "property") return runtimeOptionalReceiverRead(lowerer, expr, g, use.access.name.text, loc);
          if (use?.kind === "element") {
            const key = runtimeOptionalElementKey(use.access.argumentExpression);
            if (key === null) lowerer.unsupported("SC1090", use.access, "a computed read from a runtime-optional global (use a literal key)");
            return runtimeOptionalReceiverRead(lowerer, expr, g, key, loc);
          }
          if (use?.kind === "call") return runtimeOptionalReceiverRead(lowerer, expr, g, null, loc);
          return ref;
        }
        return lowerer.maybeNarrow(ref, expr);
      }
      // `undefined` — tsc's intrinsic global (a local shadowing the name
      // resolved above): a unit literal, exactly like the `null` keyword.
      if (expr.text === "undefined" && lowerer.typeOf(expr).flags & ts.TypeFlags.Undefined) {
        return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc };
      }
      // `__dirname` / `__filename` — the CommonJS module globals: per-
      // MODULE compile-time constants, the containing file's location
      // (Node's exact values when the same tree runs in place; WASI uses
      // the equivalent guest-visible path; locals shadowing the names
      // resolved above). In a file with ESM syntax Node never defines them
      // (ReferenceError) — fence rather than invent a value there.
      if (
        (expr.text === "__dirname" || expr.text === "__filename") &&
        lowerer.isStdlibGlobal(expr, expr.text)
      ) {
        const sf = expr.getSourceFile();
        // A native page program (an Electron app): the module's site path (CompileBaseOptions.sourcePathPrefixMap), as
        // import.meta.filename is on this lane, not the build machine's; the Electron host finds a file named beside the
        // main layer's source in that layer's output. An app module its bundler ships as CommonJS (an Electron layer's
        // .cjs bundle, CompileBaseOptions.bundledCjsModules) has them though it is written as an ES module.
        const site = browserTarget() && llvmLaneTarget();
        if (isNodeEsmFile(sf, lowerer.program) && !(site && bundledAsCjs(lowerer, sf))) {
          lowerer.unsupported(
            "SC1090",
            expr,
            `'${expr.text}' in an ES module (Node defines the CJS module globals only in CommonJS modules)`,
          );
        }
        // The WASI runner mounts the host cwd at guest `/` and the host temp
        // directory at `/tmp`. Bake the matching GUEST spelling so resource
        // lookups relative to these CommonJS globals stay inside the exposed
        // capability instead of naming an unreachable host-absolute path.
        // A WasmGC page module with a text root (a release build, CompileBaseOptions.sourceTextRoot): the module's path
        // from that root, as its other runtime text shows it; a page has no file system to find the absolute one in.
        const shippedPage = browserTarget() && !llvmLaneTarget() && sourceTextRoot() !== null;
        const fileName = site ? sourceSitePath(sf.fileName) : pageSourcePath(sf.fileName, () => moduleFileName(lowerer, sf));
        const value = expr.text === "__dirname"
          ? (lowerer.targetPlatform === "wasi" || site || shippedPage ? posix.dirname(fileName) : dirname(fileName))
          : fileName;
        return { kind: "strLit", value, type: STRING, loc };
      }
      const sig = lowerer.fnSigOf(expr);
      if (sig && lowerer.isTopLevelFnSymbol(expr)) {
        // A declared function used as a value: a zero-capture closure. The
        // backend interns one per function so `f === f` holds (JS identity).
        // The value's type is the completed ABI signature; optional/default
        // slots and typed rest arrays pass the value fence first.
        lowerer.noteEdge(sig.name);
        // dynRest slots stay out of the VALUE type's param list (fn.length
        // semantics); the rest marker carries the trailing dyn-array ABI.
        const funcType: IrType = funcTypeFromParamShapes(sig.params, sig.returnType);
        lowerer.requireExactArityValue(expr, expr, sig.params, funcType);
        return { kind: "closure", fnName: sig.name, captures: [], type: funcType, loc };
      }
      {
        // A generic function as a VALUE: monomorphized by flow — the
        // reference's pinned concrete signature (contextual type or an
        // instantiation expression) names the instance; unpinned
        // references fence inside (lowerGenericFnValue).
        const gfn = lowerer.genericFnOf(expr);
        if (gfn) return lowerer.lowerGenericFnValue(expr, gfn);
      }
      // A CJS export-table ACCESSOR read (`tmpdir.path`, or a destructured
      // binding aliasing one): the getter is a real function of module
      // scope — its body reads module globals, so it lifts like a lambda
      // (interned per declaration) and every read is a call. Node runs the
      // getter per read; so does this.
      {
        const acc = cjsExportAccessorRead(lowerer, expr);
        if (acc) return acc;
      }
      // A binding destructured from a baked constants object
      // (http2.constants / crypto.constants): the literal — the
      // declaration emitted nothing (builtinConstantsDestructureDecl).
      {
        const h2c = lowerer.builtinConstantBindingOf(expr);
        if (h2c) return h2c;
      }
      // Builtin-module import bindings: constants (path.sep, os.EOL) read
      // as interned string literals; functions have no closure
      // representation (they lower to libCall at call sites only); members
      // with no lowering at all fence with the module-qualified name.
      {
        const threads = threadsImportOf(lowerer.program, expr);
        // scriptc delivers published graphs by reference.
        if (threads === "sharesPublishedGraphs") return { kind: "boolLit", value: true, type: BOOL, loc };
        if (threads === "publish") lowerer.noLowering("publish (@scriptc/threads) as a value", expr, "call publish(value) directly");
        const bi = lowerer.builtinImportOf(expr);
        if (bi) {
          if (bi.module === "worker_threads") {
            const worker = lowerWorkerMetadata(lowerer, bi.member, loc);
            if (worker) return worker;
          }
          const c = builtinModuleConstOf(lowerer, bi.module, bi.member);
          if (c !== undefined) return builtinConstLit(c, loc);
          // module.builtinModules — the baked Node v24 list, a fresh
          // string[] per read.
          if (bi.module === "module" && bi.member === "builtinModules") {
            return builtinModulesArrayLit(loc);
          }
          if (bi.module === "http" && bi.member === "METHODS") {
            return { kind: "libCall", fn: "http.methods", args: [], type: arrayOf(STRING), loc };
          }
          if (bi.module === "http" && bi.member === "STATUS_CODES") {
            return { kind: "libCall", fn: "http.statusCodes", args: [], type: DYN, loc };
          }
          // tls.rootCertificates: a runtime-valued module constant (the
          // cached bundled-CA array) — the one member read that lowers
          // to a libCall instead of a baked literal.
          {
            const roots = lowerTlsRootCertificates(lowerer, bi, loc);
            if (roots) return roots;
          }
          {
            const callable = lowerer.lowerBuiltinCallableValue(bi, loc);
            if (callable) return callable;
          }
          // JavaScript sources: an otherwise unsupported builtin VALUE is
          // the same identity-token story as stdlib globals above (the
          // harness adds worker_threads.Worker to its identity Set).
          if (isJsSourceFile(expr.getSourceFile())) {
            return { kind: "strLit", value: `[builtin ${bi.module}.${bi.member}]`, type: STRING, loc };
          }
          if (builtinModuleFnOf(lowerer, bi.module, bi.member)) {
            lowerer.unsupported(
              "SC1090",
              expr,
              `library functions as values (call '${expr.text}' directly)`,
            );
          }
          lowerer.noLowering(
            `${bi.module}.${bi.member}`,
            expr,
            builtinFenceHintOf(bi.module, bi.member),
            lowerer.resolveValueSymbol(expr),
          );
        }
      }
      // A builtin namespace import used as a bare VALUE (`const f = fs`):
      // the namespace object has no representation — members lower at
      // their access sites only. The CommonJS namespace binding
      // (`const lib = require("./lib.js")`) gets the same fence.
      // (Native untyped code: the module's own object, its exports or its namespace, as below.)
      const builtinBound = builtinModuleBinding(lowerer, expr);
      const builtinObject = builtinBound && builtinNamespaceValue(lowerer, builtinBound.module, builtinBound.form, loc);
      if (builtinObject) return builtinObject;
      const builtinNamespace = lowerer.builtinNamespaceModuleOf(expr);
      if (builtinNamespace !== null) {
        const type: IrType = { kind: "moduleNs", moduleId: `builtin:${builtinNamespace}` };
        return { kind: "moduleNsRef", moduleId: type.moduleId, type, loc };
      }
      if (lowerer.cjsLocalModuleBindingOf(expr)) {
        const object = cjsModuleValue(lowerer, expr);
        if (object) return object;
        lowerer.unsupported(
          "SC1090",
          expr,
          `module namespace objects as values (access '${expr.text}' members directly)`,
        );
      }
      if (lowerer.islandGlobalFnOf(expr)) {
        // A browser JavaScript source reads a stdlib global function as a value (lodash's `overSome([Boolean,
        // isFinite])`): the page's own function, as the stdlib path below answers for the other globals.
        if (isJsSourceFile(expr.getSourceFile()) && lowerer.isStdlibSymbol(lowerer.checker.getSymbolAtLocation(expr))) {
          const page = pageIdentityGlobal(lowerer, expr, stdlibGlobalNameOf(lowerer, expr) ?? expr.text, loc);
          if (page) return page;
        }
        // Island-backed functions have no closure representation (they
        // lower to engine ops at call sites only).
        lowerer.unsupported(
          "SC1090",
          expr,
          `library functions as values (call '${expr.text}' directly)`,
        );
      }
      // npm import bindings in a STATIC build: the binding's value lives
      // in the embedded engine — the per-package requires-dynamic
      // diagnostic, not the generic fallthrough. (Under --dynamic these
      // resolve as jsval globals above.)
      if (!lowerer.dynamic) {
        const pkg = lowerer.npmPackageOfSymbol(lowerer.resolveValueSymbol(expr) ?? undefined);
        if (pkg) {
          lowerer.pushDiag(requiresDynamicPackageDiag(pkg, loc));
          throw new PoisonError();
        }
      } else if (lowerer.engineRefusedPackages.size > 0) {
        // A binding of a package a native page program refused at its import (no engine to run it): refused here too.
        const pkg = lowerer.npmPackageOfSymbol(lowerer.resolveValueSymbol(expr) ?? undefined);
        if (pkg !== null && lowerer.engineRefusedPackages.has(pkg)) {
          lowerer.pushDiag(nativePageNeedsEngineDiag(`'${pkg}'`, npmStaticFallbackReason(pkg), loc));
          throw new PoisonError();
        }
      }
      // Bindings imported from an UNSUPPORTED builtin module: coverage
      // analyzes past import fences, so uses of `spawn` from
      // child_process reach lowering — the use site reports the same
      // "the '<module>' module" diagnostic as the import line, and the
      // report groups them into one blocker. (Builds never get here: the
      // import already failed preflight.)
      {
        const spec = lowerer.fencedBuiltinImportOf(expr);
        if (spec !== null) {
          lowerer.pushDiag(unsupportedDiag("SC1010", loc, unsupportedModuleFeatureOf(spec)));
          throw new PoisonError();
        }
      }
      // The globals `Infinity` and `NaN` (lib-declared, provenance-checked
      // like every stdlib name): non-finite numLits — `-Infinity` arrives
      // through the unary-minus literal fold. Arithmetic, comparisons, and
      // formatting are IEEE-exact in C (String(Infinity) is "Infinity" and
      // String(NaN) is "NaN" in the number formatter; `NaN !== NaN` holds
      // because f64 compares are IEEE compares).
      if (expr.text === "Infinity" || expr.text === "NaN") {
        const sym = lowerer.checker.getSymbolAtLocation(expr);
        if (lowerer.isStdlibSymbol(sym)) {
          return { kind: "numLit", value: expr.text === "NaN" ? NaN : Infinity, type: F64, loc };
        }
      }
      // The primitive constructors as VALUES (`const f = String`, an
      // option table's `type: Boolean` field, `opt.type === Number`): the
      // interned coercion closure — one synthesized module function per
      // constructor per program, so every reference is the SAME zero-
      // capture closure and `===` is JS identity (the type mapping in
      // type-mapper.ts pins the one concrete signature `(value: string) =>
      // primitive`; direct calls `String(x)` never reach here — the call
      // lowering intercepts them with the wider static coercions).
      const jsPrimitiveCtorSelector = isJsSourceFile(expr.getSourceFile());
      const primitiveName = stdlibGlobalNameOf(lowerer, expr);
      if (primitiveName === "String" || primitiveName === "Number" || primitiveName === "Boolean" || primitiveName === "BigInt") {
        // Browser JavaScript: the page's own constructor (identity with what the page and compiled values' `constructor` answer).
        const page = pageIdentityGlobal(lowerer, expr, primitiveName, loc);
        if (page) return page;
        return primitiveCtorClosure(lowerer, primitiveName, loc, jsPrimitiveCtorSelector);
      }
      if (lowerer.isStdlibGlobal(expr, "ArrayBuffer")) return { kind: "libCall", fn: "arrayBuffer.constructor", args: [], type: DYN, loc };
      if (isJsSourceFile(expr.getSourceFile()) && lowerer.isStdlibGlobal(expr, "Array")) return hostHandlesEnabled() ? lowerArrayConstructorRead(lowerer, loc) : { kind: "libCall", fn: "dyn.arrayConstructor", args: [], type: DYN, loc };
      if (Object.values(FORK_BYTES_ELEMENT_NAME).includes(expr.text) && lowerer.isStdlibSymbol(lowerer.checker.getSymbolAtLocation(expr))) {
        return { kind: "libCall", fn: "bytes.constructor", args: [{ kind: "strLit", value: expr.text, type: STRING, loc }], type: DYN, loc };
      }
      if ((expr.text === "encodeURIComponent" || expr.text === "encodeURI" || expr.text === "decodeURIComponent" || expr.text === "decodeURI") && lowerer.isStdlibGlobal(expr, expr.text)) {
        const name = `%builtin.${expr.text}`;
        const type = funcOf([DYN], STRING);
        if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
          const value: IrExpr = { kind: "libCall", fn: "dyn.toStringCoerce", args: [varRef("value", DYN, loc)], type: STRING, loc };
          const fn = expr.text === "encodeURIComponent" ? "str.encodeUriComponent" : expr.text === "encodeURI" ? "str.encodeUri" : expr.text === "decodeURI" ? "str.decodeUri" : "str.decodeUriComponent";
          lowerer.liftedFns.push({ name, params: [{ localId: "value", name: "value", type: DYN }],
            locals: [{ id: "value", name: "value", type: DYN, mutable: false }], returnType: STRING,
            body: [{ kind: "return", value: { kind: "libCall", fn, args: [value], type: STRING, loc }, loc }], loc });
        }
        return { kind: "closure", fnName: name, captures: [], type, loc };
      }
      if (!lowerer.dynamic && lowerer.isStdlibGlobal(expr, "crypto")) return { kind: "libCall", fn: "crypto.native", args: [], type: DYN, loc };
      const nativeAlias = stdlibGlobalNameOf(lowerer, expr);
      // Node's Buffer read as a value in a JavaScript module that has Node's globals (a Node program's, an Electron
      // main process's) on the native lane: the runtime's Buffer constructor with its statics, so `Buffer.concat(chunks)`
      // over untyped chunks is Node's (todometer's local API read its posted body as "[builtin Buffer]{...}").
      const bufferGlobal = nativeAlias === "Buffer" || (expr.text === "Buffer" && (lowerer.isStdlibGlobal(expr, "Buffer") ||
        // (Node's global also where no @types/node declares it: a JavaScript program compiled without one.)
        ((symbol) => !symbol || lowerer.checker.declarationsOf(symbol).length === 0)(lowerer.checker.getSymbolAtLocation(expr))));
      if (bufferGlobal && llvmLaneTarget() && nativeDyn() && isJsSourceFile(expr.getSourceFile()) && !moduleLacksProcess(lowerer, expr.getSourceFile())) {
        return { kind: "libCall", fn: "buffer.constructor", args: [], type: DYN, loc };
      }
      if (nativeAlias === "Buffer" && expr.text !== "Buffer") {
        return { kind: "strLit", value: "[builtin Buffer]", type: STRING, loc };
      }
      if (!lowerer.dynamic && lowerer.isStdlibGlobal(expr, "fetch")) {
        return { kind: "libCall", fn: "fetch.function", args: [], type: DYN, loc };
      }
      // The lib fence's IDENTIFIER chokepoint: the real standard library
      // resolves names the old minimal ambient world never declared
      // (Symbol, Reflect, Infinity, Date, ...) — and the adopted
      // @types/node resolves its whole global surface (Buffer, fetch,
      // setInterval, URL, ...). Reaching one that no lowering above
      // claimed is SC2020, never an ICE — EXCEPT in JavaScript sources,
      // where a stdlib global taken as a VALUE (never called through this
      // path — call sites lower earlier) becomes an opaque IDENTITY TOKEN:
      // an interned string naming the global. Identity flows (the
      // harness's knownGlobals Set, === comparisons) are exact — one
      // global, one token; what a token cannot do (be called, answer
      // typeof "function") meets per-site fences/divergences, and
      // SEMANTICS.md documents the stance.
      if (browserTarget() && lowerer.isStdlibGlobal(expr, "globalThis")) {
        return { kind: "jsOp", op: "globalGet", name: "globalThis", args: [], type: JSVAL, loc };
      }
      if (!lowerer.dynamic && stdlibGlobalNameOf(lowerer, expr) === "globalThis") {
        return lowerGlobalValue(lowerer, expr);
      }
      // Browser target: a global the DOM library declares (localStorage,
      // crypto, navigator, performance, ...) is the page's own, read from
      // the engine as an island value, whatever else also declares it.
      if (browserTarget()) {
        const sym = lowerer.checker.getSymbolAtLocation(expr);
        const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
        if (pageOwnedAmong(decls))
          return { kind: "jsOp", op: "globalGet", name: expr.text, args: [], type: JSVAL, loc };
        // A const snapshot of a global (`const localPerformance = performance` in React's scheduler, where @types/node also
        // declares performance): stdlibGlobalAliasDecl gave the binding no storage, so reading it reads the global.
        const aliasSource = sym ? stdlibGlobalAliasSourceOf(lowerer, sym) : null;
        if (aliasSource !== null) return lowerer.lowerExpr(aliasSource);
      }
      // experimentalTsUntyped: a library constructor read as a value (`{ constraint: Array }`) is the one JavaScript reads.
      if (tsUntyped() && !isJsSourceFile(expr.getSourceFile())) {
        const canonical = stdlibGlobalNameOf(lowerer, expr);
        if (canonical === "Reflect" || canonical === "JSON") return canonical === "JSON" ? lowerJsonValue(lowerer, loc) : lowerer.lowerReflectValue(loc);
        const constructor = pageIdentityGlobal(lowerer, expr, canonical, loc, true);
        if (constructor) return constructor;
      }
      {
        const sym = lowerer.checker.getSymbolAtLocation(expr);
        if (lowerer.isStdlibSymbol(sym) || expr.text === "globalThis") {
          if (isJsSourceFile(expr.getSourceFile())) {
            const canonical = stdlibGlobalNameOf(lowerer, expr) ?? expr.text;
            // Browser target: Object and Array are the page's own (the values
            // `({}).constructor`, `[].constructor` and the page's prototypes
            // answer), so identity agrees with what the page hands back.
            if (canonical === "Reflect" && browserTarget() && nativeDyn()) return lowerer.lowerReflectValue(loc);
            if (canonical === "JSON" && browserTarget() && nativeDyn()) return lowerJsonValue(lowerer, loc);
            const page = pageIdentityGlobal(lowerer, expr, canonical, loc);
            if (page) return page;
            return { kind: "strLit", value: `[builtin ${canonical}]`, type: STRING, loc };
          }
          // In a dynamic TypeScript build, the real global object is the
          // escape hatch for host capabilities without static lowering.
          // Direct globalThis.member uses still take their static surface
          // paths; an explicit `as any` or `: any` can reach engine ops.
          if (lowerer.dynamic && expr.text === "globalThis") {
            return { kind: "jsOp", op: "globalGet", name: "globalThis", args: [], type: JSVAL, loc };
          }
          // The families with a WHY: each hint states what makes the
          // surface genuinely non-static (or what to use instead).
          const globalHints: Record<string, string | undefined> = {
            Proxy: "Proxy constructor values have no native lowering; use a direct new Proxy with checked-native plain objects",
            Reflect: "reflective property access has no static lowering — read and call members directly",
            Intl: "native Intl supports default Unicode grapheme segmentation and the composed new Intl.NumberFormat(\"en-US\").format(x); locale negotiation and other ICU-backed operations remain unsupported",
            SharedArrayBuffer: "no shared-memory threads exist in a compiled program — Uint8Array is the byte storage",
            ArrayBuffer: "ArrayBuffer constructor values have no native lowering; use new ArrayBuffer(length) for fixed-length shared storage",
            WeakRef: "deref()-after-collect exposes GC timing — genuinely dynamic; hold a strong reference instead",
            FinalizationRegistry: "finalization callbacks expose GC timing — genuinely dynamic; release resources explicitly instead",
            eval: "runtime code evaluation cannot be compiled ahead of time",
          };
          lowerer.noLowering(expr.text, expr, globalHints[expr.text], sym ?? undefined);
        }
      }
      // An ambient global nothing defines compiles to exactly what Node does
      // at the access: the catchable ReferenceError "<name> is not defined".
      // Stdlib/@types/node ambients never reach here (their chokepoint
      // is above); only user-file declares do.
      {
        const sym = lowerer.resolveValueSymbol(expr);
        const decl = sym ? lowerer.checker.declarationsOf(sym)[0] : undefined;
        if (
          decl !== undefined &&
          ts.isVariableDeclaration(decl) &&
          decl.initializer === undefined &&
          ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Ambient
        ) {
          const declared = lowerer.mapTypeOf(lowerer.typeOf(expr));
          // Browser target: an ambient global of island type (document,
          // window, navigator, ...) or declared `any` is the page's global,
          // read from the engine: a name the page lacks throws here. Native
          // any on the native page lane reads a typed one there too (a
          // module's `declare const document: { location?: … }`): an object
          // type describes the page's value, which stays that value.
          const held = pageAmbientType(declared);
          if (held) {
            const read: IrExpr = { kind: "jsOp", op: "globalGet", name: expr.text, args: [], type: JSVAL, loc };
            if (decl.getSourceFile().isDeclarationFile) return lowerer.coerceToExpected(read, held);
            const local = lowerer.declareHiddenLocal("%pageGlobal", JSVAL);
            const ref = varRef(local.id, JSVAL, loc);
            const missing: IrExpr = { kind: "libCall", fn: "global.undefRead", args: [{ kind: "strLit", value: expr.text, type: STRING, loc }], type: F64, loc };
            return lowerer.coerceToExpected({ kind: "seqExpr", stmts: [
              { kind: "varDecl", localId: local.id, init: read, loc },
              { kind: "if", cond: { kind: "strEq", negated: false, left: { kind: "jsOp", op: "typeof", args: [ref], type: STRING, loc },
                right: { kind: "strLit", value: "undefined", type: STRING, loc }, type: BOOL, loc }, then: [{ kind: "exprStmt", expr: missing, loc }], else_: null, loc },
            ], result: ref, type: JSVAL, loc }, held);
          }
          if (declared && declared.kind !== "void" && browserTarget() && !lowerer.typeNamesUnregisteredClass(declared)) {
            // Of any other type it is the page's all the same, checked against the declared type where it is used as
            // a value. A member access or a call stays on the page's own object, which the method's `this` needs.
            const use = runtimeOptionalUseOf(expr), page = ambientPageGlobal(lowerer, expr, loc);
            return use && !use.complex && (declared.kind === "record" || declared.kind === "func") ? page : lowerer.coerceToExpected(page, declared);
          }
          if (declared && declared.kind !== "void") {
            return {
              kind: "libCall",
              fn: "global.undefRead",
              args: [{ kind: "strLit", value: expr.text, type: STRING, loc }],
              type: declared,
              loc,
            };
          }
        }
      }
      // An ambient `declare function` nothing defines, taken as a VALUE
      // (call sites lower earlier, in lowerCall): the same story as the
      // ambient `declare const` above — Node erases the declaration and
      // the read throws the catchable ReferenceError at the access.
      {
        if (ambientUndefinedFnSymbolOf(lowerer, expr)) {
          if (browserTarget()) return ambientPageGlobal(lowerer, expr, loc);
          const t = ambientUndefReadType(lowerer, expr);
          if (t) return nsUndefRead(lowerer, expr.text, expr, t);
        }
      }
      // A read of a TRAP binding — a declaration whose own initializer
      // provably threw (module init unwound there), so this reference can
      // never execute: any lowering is sound, and the trap keeps the
      // shape honest. Typed by the use site when it maps, the F64 dummy
      // otherwise (never observed — never even reached).
      {
        const sym = lowerer.resolveValueSymbol(expr);
        if (sym !== null && lowerer.trapBindings.has(sym)) {
          const t = ambientUndefReadType(lowerer, expr) ?? contextualUndefReadType(lowerer, expr) ?? F64;
          return nsUndefRead(lowerer, expr.text, expr, t);
        }
      }
      // A program CLASS NAME as a value: the classRef over the class's
      // immortal class object (member accesses and construction never
      // reach here — their hooks claim the property/new forms first).
      {
        const sym = lowerer.resolveValueSymbol(expr);
        const classInfo = sym ? lowerer.classBySymbol.get(sym) : undefined;
        // A GENERIC class name whose CONTEXTUAL type pins one instantiation
        // (`const B: new (v: string) => Counter<string> = Counter`): the
        // value is that instantiation's class object — the generic-fn
        // pinning rule on the static side. Unpinned references fall
        // through to classValueRef's family fence.
        if (classInfo?.generic) {
          const ctxT = lowerer.checker.getContextualType(expr);
          const mapped = ctxT ? lowerer.mapTypeOf(ctxT) : null;
          const instInfo = mapped?.kind === "classval" ? lowerer.classes.get(mapped.className) : undefined;
          if (instInfo && instInfo.genericInstance?.family === classInfo) {
            return lowerer.classValueRef(instInfo, expr);
          }
        }
        if (classInfo) {
          // A decorated name a replacing decorator can REBIND: the value
          // is the decoration result — the mutable classval global %init
          // assigned at the class statement (TC39's name binding), never
          // the declaration's own class object.
          const decoratedGlobal = classInfo.classDecorators?.valueGlobalId;
          if (decoratedGlobal !== undefined) {
            return {
              kind: "varRef",
              localId: decoratedGlobal,
              type: { kind: "classval", className: classInfo.def.name },
              loc,
            };
          }
          return lowerer.classValueRef(classInfo, expr);
        }
        // The enum OBJECT as a value (member reads never reach here — the
        // access hooks fold them): iteration, storage, reverse lookups
        // through variables all land on this pointed fence.
        const enumObject = sym ? lowerEnumObjectValue(lowerer, expr, sym) : null;
        if (enumObject) return enumObject;
        // A MIXIN function as a first-class value: no runtime function
        // exists — calls instantiate a class per call site
        // (lower-mixins.ts). Generic mixins took the generic-fn value
        // fence above; this names the non-generic spelling.
        if (mixinFnOfCallee(lowerer, expr)) {
          lowerer.unsupported(
            "SC1090",
            expr,
            `the mixin function '${expr.text}' as a value (mixin calls compile per call site — call it directly)`,
          );
        }
      }
      // A NAMESPACE object as a first-class value: members lower at their
      // qualified access sites; the object itself has no runtime
      // representation (ambient namespaces compile to Node's
      // ReferenceError instead — the object never exists at runtime).
      {
        // A builtin module bound in untyped native code, as a value: its exports object (a default import, a require) or
        // its namespace (a namespace import).
        const bound = builtinModuleBinding(lowerer, expr);
        if (bound !== null) {
          const object = builtinNamespaceValue(lowerer, bound.module, bound.form, loc);
          if (object) return object;
        }
        const moduleNs = lowerer.mapTypeOf(lowerer.typeOf(expr));
        if (moduleNs?.kind === "moduleNs") {
          return { kind: "moduleNsRef", moduleId: moduleNs.moduleId, type: moduleNs, loc };
        }
        const builtinNs = lowerer.builtinNamespaceModuleOf(expr);
        if (builtinNs !== null) {
          const type: IrType = { kind: "moduleNs", moduleId: `builtin:${builtinNs}` };
          return { kind: "moduleNsRef", moduleId: type.moduleId, type, loc };
        }
        const ns = lowerNsIdentifierValue(lowerer, expr);
        if (ns) return ns;
      }
      // A function of a typed host module used as a value: a closure over the generated host call.
      { const hosted = lowerHostModuleValue(lowerer, expr); if (hosted) return hosted; }
      // Browser target: an ambient global (declared only in .d.ts files) is
      // the page's own binding, read from globalThis (undefined when absent).
      if (browserTarget()) {
        const sym = lowerer.checker.getSymbolAtLocation(expr);
        const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
        // (A JS file's undeclared name is a global lookup too: `typeof setImmediate`.)
        if (decls.length > 0 ? decls.every((d) => d.getSourceFile().isDeclarationFile) : isJsSourceFile(expr.getSourceFile())) {
          return { kind: "jsOp", op: "globalGet", name: expr.text, args: [], type: JSVAL, loc };
        }
      }
      // Preflight guarantees no unresolved identifiers; anything else here
      // is a blocked declaration's binding (the SC2004 cascade) or a
      // binding form we don't model yet.
      const fnSymbol = lowerer.resolveValueSymbol(expr);
      const fnDecl = fnSymbol ? lowerer.checker.valueDeclarationOf(fnSymbol) : undefined;
      if (fnDecl && ((ts.isFunctionDeclaration(fnDecl) && fnDecl.typeParameters && !lowerer.isTopLevelFnSymbol(expr)) || isNestedGenericBinding(fnDecl))) {
        // lowerNestedGenericFunctionDecl: a generic nested function's instances serve its calls, and its uses as a value
        // where the slot's signature names its type arguments.
        const instance = lowerNestedGenericValue(lowerer, expr);
        if (instance) return instance;
        lowerer.unsupported("SC1090", expr, `the generic nested function '${expr.text}' used as a value (only its calls monomorphize)`);
      }
      // A refused class declaration of untyped code on the native page lane (`class Beacon extends HTMLElement`) is, as a value, what a
      // refused class expression is: a function that refuses when called or constructed. It has no instances, so a class
      // test against it is false, and a module that only registers or exports it still starts.
      if (fnSymbol && fnDecl && ts.isClassDeclaration(fnDecl) && nativePageWithoutEngine() && nativeAnyEnabled() && (isJsSourceFile(expr.getSourceFile()) || tsUntyped()) &&
          lowerer.isBlockedBinding(fnSymbol)) {
        const name = lowerer.qualify(fnDecl.getSourceFile(), `%classfence${fnDecl.getStart()}`);
        if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
          const source = fnDecl.getSourceFile(), line = ts.getLineAndCharacterOfPosition(source, fnDecl.getStart()).line + 1;
          lowerer.liftedFns.push({ name, params: [], returnType: DYN, locals: [], captures: [], ownsPrototype: true, jsName: expr.text, jsLength: 0, loc,
            body: [{ kind: "runtimeFence", code: "SC2004", message: `the class '${expr.text}' was not compiled [SC2004${stripSourceSites() ? "" : ` at ${sourceTextPath(source.fileName)}:${line}`}]`, loc }] });
        }
        return lowerer.coerceToExpected({ kind: "closure", fnName: name, captures: [], type: { kind: "func", params: [], ret: DYN }, loc }, DYN);
      }
      // A createRequire loader used as a value (esbuild's `__require` shim: `typeof require`, `require.apply(this, arguments)`):
      // a function over the specifiers the file requires by name.
      if (llvmLaneTarget() && nativeDyn() && isJsSourceFile(expr.getSourceFile()) && createRequireCalleeFileOf(lowerer, expr) !== null) {
        const loader = createRequireLoaderValue(lowerer, expr, loc);
        if (loader) return loader;
      }
      lowerer.rejectUnresolved(expr, `the reference to '${expr.text}' (a binding form with no lowering)`);
    }
    if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
      return lowerer.lowerLambda(expr);
    }
    // `class {…}` in expression position: a class definition plus a
    // classRef over it (top-level evaluation positions only — each
    // evaluation mints a distinct class in JS, and the immortal class
    // object is exact exactly when the expression evaluates once).
    if (ts.isClassExpression(expr)) {
      // Native dyn JavaScript: a class expression this lowering cannot
      // define (`class extends Map`) evaluates to a function that refuses
      // when called or constructed, so code that never uses it still runs.
      if (nativeDyn() && defersRefusals(expr.getSourceFile()) && lowerer.diagSink === null) {
        const before = lowerer.diags.length;
        try {
          return lowerer.lowerClassExpression(expr);
        } catch (e) {
          if (!(e instanceof PoisonError)) throw e;
          const fenced = lowerer.deferToRuntimeFence(before, expr, { kind: "closure", name: () => lowerer.closureName(locOf(expr), "_classfence"),
            params: [], returnType: DYN, type: { kind: "func", params: [], ret: DYN } });
          if (fenced?.kind !== "closure") throw e;
          // A constructor to `new` (which then reaches the fence), like the class it stands for.
          const lifted = lowerer.liftedFns.find((fn) => fn.name === fenced.fnName);
          if (lifted) lifted.ownsPrototype = true;
          return lowerer.coerceToExpected(fenced, DYN);
        }
      }
      return lowerer.lowerClassExpression(expr);
    }
    // `identity<number>` / `Box<number>` — an INSTANTIATION EXPRESSION (a
    // generic function or class reference with explicit type arguments, in
    // value position): the expression's own checker type is the
    // substituted signature, so it pins the instance like a
    // contextually-typed reference. For a generic CLASS the value is the
    // instantiation's class object (classRef — construction, statics,
    // identity and instanceof through it ride the classval machinery).
    if (ts.isExpressionWithTypeArguments(expr) && ts.isIdentifier(expr.expression)) {
      const gfn = lowerer.genericFnOf(expr.expression);
      if (gfn) return lowerer.lowerGenericFnValue(expr, gfn);
      const clsSym = lowerer.resolveValueSymbol(expr.expression);
      const cls = clsSym ? lowerer.classBySymbol.get(clsSym) : undefined;
      if (cls?.generic) {
        const t = lowerer.typeOf(expr);
        const mapped = lowerer.mapTypeOf(t);
        const instInfo = mapped?.kind === "classval" ? lowerer.classes.get(mapped.className) : undefined;
        if (!instInfo) lowerer.badType(expr, t);
        return lowerer.classValueRef(instInfo, expr);
      }
    }
    if (expr.kind === ts.SyntaxKind.ThisKeyword) {
      // A plain JS function (not an arrow) with no receiver binding of its
      // own reads its call-time receiver; it never sees an outer `this`
      // (specialised instances lower while their caller's frames are open).
      if (isJsSourceFile(expr.getSourceFile()) && lowerer.fnStack.length > 0 && !lowerer.ctx.inheritsArguments &&
          !lowerer.bindingIn(lowerer.ctx, undefined)) {
        return { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc };
      }
      // Only arrows can see an enclosing method's `this` (JS lexical-this);
      // `this` in plain nested functions is already a tsc error under
      // noImplicitThis, so the generic scope walk here is preflight-safe.
      const local = lowerer.resolveThis();
      if (local) {
        const value: IrExpr = { kind: "varRef", localId: local.id, type: local.type, loc };
        const initialized = lowerer.ctx.superInitialized;
        if (initialized) return { kind: "seqExpr", stmts: [{ kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "varRef", localId: initialized.id, type: BOOL, loc }, type: BOOL, loc }, then: [{ kind: "exprStmt", expr: nodeThrowExpr(5, "", "Must call super constructor in derived class before accessing 'this' or returning from derived constructor", DYN, loc), loc }], else_: null, loc }], result: value, type: value.type, loc };
        return value;
      }
      // `this` in a plain JS FUNCTION (not a method): the AMBIENT
      // RECEIVER (libCall dyn.this — scr_dyn_this_get). Firing sites bind
      // the emitting handle around each listener call (Node calls
      // listeners with `this` === the server/socket/req/res:
      // `server.listen(0, function() { this.address().port })`), dyn OBJ
      // method dispatch binds the object, and apply/call bind their
      // thisArg — so the wrapper idiom `fn.apply(this, arguments)`
      // (test/common's mustCall) forwards the receiver. With no binding
      // the read answers the strict-mode plain-call undefined, the old
      // constant. TypeScript keeps the fence (noImplicitThis makes it a
      // compile-time story there), except under experimentalTsUntyped.
      if (isJsSourceFile(expr.getSourceFile()) || tsUntyped()) {
        return { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc };
      }
      lowerer.unsupported("SC1080", expr);
    }
    if (expr.kind === ts.SyntaxKind.SuperKeyword) {
      // super(...) and super.method(...) are handled at their call sites;
      // any other super position (field reads, bare references) stays out.
      lowerer.unsupported("SC1090", expr, "'super' outside super() and super.method() calls");
    }
    if (ts.isNewExpression(expr)) return lowerer.lowerNew(expr);
    if (ts.isAwaitExpression(expr)) {
      if (!lowerer.ctx.isAsync) {
        // A tsc-clean occurrence here is outside both an async function
        // and an async module initializer. CommonJS/script files are
        // normally rejected by tsc before lowering; keep the defensive
        // boundary for malformed/upstream ASTs.
        lowerer.unsupported("SC1090", expr, "top-level await (await outside async functions)");
      }
      const value = lowerer.lowerExpr(expr.expression);
      // A promise-or-absent union (`Promise<T> | undefined`): both arms (awaitPromiseOrUnit).
      const awaitedUnion = awaitPromiseOrUnit(lowerer, value, expr, loc);
      if (awaitedUnion) return awaitedUnion;
      if (value.type.kind !== "promise") {
        // A CHECKED-DYNAMIC operand (`await v` where v rode an untyped
        // binding — a destructured helper's return, a dyn call result):
        // the runtime decides — a dyn promise adopts (rejections
        // re-throw), anything else takes JS's one-hop non-thenable await
        // and answers itself. Thenable adoption stays unmodeled
        // (SEMANTICS.md).
        if (value.type.kind === "dyn" || lowerer.adoptsThenable(value.type, expr.expression)) {
          return { kind: "libCall", fn: "async.awaitDyn", args: [lowerer.coerceToExpected(value, DYN)], type: DYN, loc };
        }
        // A jsval whose CHECKER type is a promise is a package-returned
        // promise: the value lives in the engine. Bridge it — a static
        // promise the engine promise settles (fulfillment = the retained
        // handle or void, rejection = the bridged reason) — and await
        // THAT: the fiber parks like any await, resumes with the settled
        // jsval, or re-throws the crossed rejection.
        if (value.type.kind === "jsval") {
          // ANY island value bridges — the runtime's Promise.resolve(v)
          // .then(...) wiring awaits thenables and non-thenables exactly
          // like JS (`await reg.load()` where the checker only knows
          // 'any' must still park on the returned engine promise).
          const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
          const inner: IrType = mapped?.kind === "promise" && mapped.inner.kind === "void" ? VOID : JSVAL;
          const bridged: IrExpr = {
            kind: "jsBridgePromise",
            value,
            type: { kind: "promise", inner },
            loc,
          };
          return { kind: "awaitExpr", value: bridged, type: inner, loc };
        }
        // A TYPED non-promise operand (`await 42`, an awaited record):
        // JS awaits non-thenables through exactly one microtask turn and
        // yields the value itself — evaluate the operand, hop, answer it.
        // Void operands (an awaited void call) hop and stay void.
        if (value.type.kind === "void") {
          return {
            kind: "seqExpr",
            stmts: [{ kind: "exprStmt", expr: value, loc }],
            result: { kind: "libCall", fn: "async.hop", args: [], type: VOID, loc },
            type: VOID,
            loc,
          };
        }
        // A bare-UNIT operand (`await null`, `await undefined` — the
        // async-hooks tests' turn-forcing idiom): same one-hop non-thenable
        // await, but a bare unit has no standalone representation (locals
        // and results may not carry bare unit types) — the value rides the
        // unit-only union, its literal wrapping into the matching arm (the
        // `const x = null` slot rule).
        if (isUnitType(value.type)) {
          const uT = unitOnlyUnion(lowerer.unions);
          const wrapped = lowerer.coerceToExpected(value, uT);
          const vLocal = lowerer.declareHiddenLocal("%awaited", uT);
          return {
            kind: "seqExpr",
            stmts: [
              { kind: "varDecl", localId: vLocal.id, init: wrapped, loc },
              {
                kind: "exprStmt",
                expr: { kind: "libCall", fn: "async.hop", args: [], type: VOID, loc },
                loc,
              },
            ],
            result: { kind: "varRef", localId: vLocal.id, type: uT, loc },
            type: uT,
            loc,
          };
        }
        {
          const vLocal = lowerer.declareHiddenLocal("%awaited", value.type);
          return {
            kind: "seqExpr",
            stmts: [
              { kind: "varDecl", localId: vLocal.id, init: value, loc },
              {
                kind: "exprStmt",
                expr: { kind: "libCall", fn: "async.hop", args: [], type: VOID, loc },
                loc,
              },
            ],
            result: { kind: "varRef", localId: vLocal.id, type: value.type, loc },
            type: value.type,
            loc,
          };
        }
      }
      return { kind: "awaitExpr", value, type: value.type.inner, loc };
    }
    if (ts.isYieldExpression(expr)) return lowerYield(lowerer, expr);
    if (ts.isPrefixUnaryExpression(expr)) return lowerer.lowerPrefixUnary(expr);
    // `x++` / `x--` in expression position: yields the OLD value.
    if (ts.isPostfixUnaryExpression(expr)) return lowerIncDec(lowerer, expr, false);
    if (ts.isBinaryExpression(expr)) return lowerer.lowerBinary(expr);
    if (ts.isCallExpression(expr)) {
      // The tail of an optional chain whose `?.` sits deeper
      // (`x?.trim().toLowerCase()`): the whole tail short-circuits with
      // the guard, so it lowers as one chain (dyn/island receivers keep
      // their own undefined-propagating reads — see isOptionalChainTail).
      if (isOptionalChainTail(lowerer, expr)) return lowerer.lowerOptionalChain(expr);
      return lowerer.lowerCall(expr);
    }
    if (ts.isArrayLiteralExpression(expr)) return lowerer.lowerArrayLiteral(expr);
    if (ts.isObjectLiteralExpression(expr)) return lowerer.lowerObjectLiteral(expr);
    if (ts.isElementAccessExpression(expr)) return lowerer.lowerElementAccess(expr);
    if (ts.isConditionalExpression(expr)) return lowerTernaryFenced(lowerer, expr);

    if (ts.isPropertyAccessExpression(expr)) {
      const brandedRead = lowerBrandedPrivateRead(lowerer, expr);
      if (brandedRead) return brandedRead;
      // Browser target, page semantics: no `process` global, so reading a member evaluates the name and throws its
      // ReferenceError (`typeof process.emit` included: typeof protects only a bare name). process.env keeps its
      // static lowering, as the bundler replaces it.
      if (expr.name.text !== "env" && lowerer.isStdlibGlobal(expr.expression, "process") && moduleLacksProcess(lowerer, expr.getSourceFile())) {
        return { kind: "libCall", fn: "global.undefRead", args: [{ kind: "strLit", value: "process", type: STRING, loc: locOf(expr) }], type: DYN, loc: locOf(expr) };
      }
      const argumentsRead = tsArgumentsRead(lowerer, expr);
      if (argumentsRead) return argumentsRead;
      const errorHook = pageErrorHookOf(lowerer, expr);
      if (errorHook) return lowerer.coerceToExpected(errorHook, DYN);
      // Expando statics may still be absent even when JS inference sees
      // the eventual assignment's scalar type. Preserve the checked value.
      const staticField = lowerStaticFieldRead(lowerer, expr);
      if (staticField) return staticField;
      const prototypeData = lowerClassPrototypeData(lowerer, expr);
      if (prototypeData) return prototypeData;
      if (ts.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === "prototype") {
        const prototype = lowerClassPrototypeData(lowerer, expr.expression);
        if (prototype) return { kind: "dynKeyGet", value: prototype,
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc };
      }
      // `super.x`: the base chain's GETTER, called directly (super
      // dispatch is static in JS — never through the dynamic class).
      // super.method() calls are routed at the call site; a bare super
      // property read lands here.
      if (expr.expression.kind === ts.SyntaxKind.SuperKeyword) {
        return lowerer.lowerSuperAccessorRead(expr);
      }
      // Enum member reads (`E.A`) fold to their compile-time constants —
      // claimed FIRST so no receiver-shaped path (records, islands, the
      // identifier fence on the enum object) sees them. lower-enums.ts.
      {
        const en = lowerEnumAccess(lowerer, expr);
        if (en) return en;
      }
      // `import.meta.<field>` — the file-backed ESM metadata that survives
      // compilation as a constant. Only direct, identifier-named reads are
      // claimed here; the bare meta object, computed access, writes, and
      // unsupported members continue through the generic module-loader fence
      // below. The source file is the module identity, so imported modules
      // receive their own filename/dirname and only the entry receives main.
      const importMeta = importMetaProperty(lowerer, expr);
      if (importMeta) return importMeta;
      // `require.main.filename` / `require.main?.filename` — CommonJS
      // entry-module identity: in a compiled binary require.main IS the
      // entry module (never undefined in a CJS graph, so the chain's guard
      // folds away), and its filename is the ENTRY file's real path —
      // Node's exact value when the same tree runs in place, exactly the
      // __filename stance. Checked BEFORE the optional-chain gate: the
      // checker types the chain `string | undefined`, but the value is a
      // compile-time string.
      if (isRequireMainFilename(lowerer, expr)) {
        return { kind: "strLit", value: pageSourcePath(lowerer.entry.fileName), type: STRING, loc };
      }
      const requireMain = lowerRequireMainProperty(lowerer, expr);
      if (requireMain) return requireMain;
      const moduleProperty = lowerNodeModuleProperty(lowerer, expr);
      if (moduleProperty) return moduleProperty;
      const symbolMetadata = lowerSymbolMetadataRead(lowerer, expr);
      if (symbolMetadata) return symbolMetadata;
      if (stdlibGlobalNameOf(lowerer, expr.expression) === "Symbol" &&
          ["iterator", "asyncIterator", "toStringTag", "toPrimitive", "hasInstance", "isConcatSpreadable", "match", "matchAll", "replace", "search", "split", "species", "unscopables", "dispose", "asyncDispose"].includes(expr.name.text)) {
        return { kind: "libCall", fn: "sym.wellKnown", args: [{ kind: "strLit", value: expr.name.text, type: STRING, loc }], type: { kind: "symbol" }, loc };
      }
      if (!lowerer.dynamic && lowerer.stdlibGlobalMember(expr, "Object") === "freeze") {
        const name = "%builtin.Object.freeze";
        if (!lowerer.liftedFns.some((fn) => fn.name === name)) lowerer.liftedFns.push({ name,
          params: [{ localId: "value", name: "value", type: DYN }], locals: [{ id: "value", name: "value", type: DYN, mutable: false }], returnType: DYN,
          body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.freeze", args: [varRef("value", DYN, loc)], type: DYN, loc }, loc }], loc });
        return { kind: "closure", fnName: name, captures: [], type: funcOf([DYN], DYN), loc };
      }
      const programGlobal = lowerProgramGlobalRead(lowerer, expr, isPresenceProbe(expr));
      if (programGlobal) return programGlobal;
      if (lowerer.stdlibGlobalMember(expr, "globalThis") === "console") {
        return { kind: "libCall", fn: "console.native", args: [], type: DYN, loc };
      }
      if (lowerer.stdlibGlobalMember(expr, "console") !== null) {
        return { kind: "dynKeyGet", value: { kind: "libCall", fn: "console.native", args: [], type: DYN, loc },
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc };
      }
      // Missing host globals (Bun/Deno capability probes) have no binding
      // in a native program. Declared globals retain their own lowering;
      // arbitrary global-object mutation remains fenced. Preserve a dyn
      // undefined value so stored probes compose with optional calls.
      if (!lowerer.dynamic && stdlibGlobalNameOf(lowerer, expr.expression) === "globalThis" &&
          !lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression), expr.name.text)) {
        return { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc };
      }
      if (expr.questionDotToken && expr.name.text === "electron") {
        const processProperty = lowerer.lowerProcessProperty(expr);
        if (processProperty) return processProperty;
      }
      // Optional chaining `a?.b`: the guard lowers here (a tag test around
      // the plain property lowering below); the handled marker keeps this
      // re-entrant dispatch from looping.
      if (expr.questionDotToken && !lowerer.chainHandled.has(expr)) {
        return lowerer.lowerOptionalChain(expr);
      }
      // `a?.b.c` — the tail of a chain whose token sits deeper: the whole
      // tail short-circuits with the guard.
      if (!expr.questionDotToken && isOptionalChainTail(lowerer, expr)) {
        return lowerer.lowerOptionalChain(expr);
      }
      // Known Web handles retain their declared surface even when their
      // storage uses checked values. Apply this before generic reads.
      lowerer.fenceStaticAbortControllerMemberRead(expr);
      lowerer.fenceStaticResponseMember(expr, "read");
      lowerer.fenceStaticHeadersMember(expr, "read");
      lowerer.fenceStaticReadableStreamMember(expr, "read");
      // Island receiver: o.x is an engine property read (getProp may throw
      // — reading off null/undefined — bridged catchably like everything
      // at the boundary). `o?.x` arrives here too, through the chain
      // lowering's re-dispatch (a questionDotToken past the gate above is
      // always chain-handled; the receiver reads back as the chain's
      // bound handle).
      if (lowerer.isIslandExpr(expr.expression)) {
        let receiver = lowerer.lowerExpr(expr.expression);
        // A compiled instance of a class extending a JS function constructor, spelled through `any` (`(c as any).isReactComponent`): its members
        // live in its own slots, bag and the base's prototype — the checked-dynamic tree's keyed read, never an opaque page handle.
        receiver = callableBaseInstanceAsDyn(lowerer, expr.expression, receiver);
        // The checker said 'any' but the VALUE lives in the checked-dynamic tree (`this`
        // in a plain JS function — dyn.this — or a checked-dynamic local
        // behind an any-typed spelling): the property read is the checked-dynamic tree's
        // own keyed read, dyn results and dyn chains exactly like every
        // checked-dynamic member access (a nullish receiver throws V8's
        // catchable TypeError, exactly Node). Never a jsOp over a dyn —
        // the two dynamic worlds don't share a value representation.
        if (receiver.type.kind === "dyn") {
          return {
            kind: "dynKeyGet",
            key: { kind: "strLit", value: expr.name.text, type: STRING, loc },
            value: receiver,
            type: DYN,
            loc,
          };
        }
        const read: IrExpr = { kind: "jsOp", op: "getProp", name: expr.name.text, args: [receiver], type: JSVAL, loc };
        // A member the .d.ts DECLARES as a primitive exits eagerly to that
        // static type (`f.mediaType` on a package handle IS a string):
        // primitives copy by value across the boundary — no aliasing, no
        // cost — and every static consumer (intrinsics, templates,
        // comparisons) works on the result. Trust-but-verify: a lying
        // declaration throws the catchable TypeError instead of smuggling
        // a mistyped handle into string ops. A Uint8Array member exits the
        // same way (`result.audio.uint8Array` — the generated-media
        // payload) as a validated u8 COPY, the boundary's aliasing stance
        // (divergences 44/45; engine Buffers pass — they ARE Uint8Arrays).
        // Other composites stay handles (eager JSON copies would change
        // aliasing), and chain-handled reads stay jsval (the chain's unit
        // path is the engine's undefined — see lowerOptionalChain).
        if (!expr.questionDotToken) {
          const declared = pageExitDeclared(lowerer, expr);
          if (
            declared &&
            (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string" ||
              (declared.kind === "bytes" && declared.elem === "u8"))
          ) {
            return { kind: "jsExit", value: read, type: declared, loc };
          }
          return pageClassExit(lowerer, expr, read);
        }
        return read;
      }
      // `m.index` on a for-of-over-matchAll binding reads the companion-
      // index array at this iteration's cursor — always a number: every
      // drained row matched, so the lib's `.index` is never undefined
      // here (lowerForOfMatchAll).
      if (expr.name.text === "index" && !expr.questionDotToken && ts.isIdentifier(expr.expression)) {
        const sym = lowerer.checker.getSymbolAtLocation(expr.expression);
        const companion = sym !== undefined ? lowerer.matchAllIndexBindings.get(sym) : undefined;
        if (companion !== undefined) {
          return {
            kind: "arrayGet",
            arr: { kind: "varRef", localId: companion.idxsLocalId, type: arrayOf(F64), loc },
            index: { kind: "varRef", localId: companion.curLocalId, type: F64, loc },
            type: F64,
            loc,
          };
        }
      }
      // A typed exec/match/matchAll result carries index, input and groups (the browser target's match arrays).
      // (`re.exec(s)?.index`: the chain's re-dispatch reads the bound non-null match, as its dotted spelling.)
      if ((expr.name.text === "index" || expr.name.text === "input" || expr.name.text === "groups") && (!expr.questionDotToken || lowerer.chainHandled.has(expr)) && browserTarget() &&
          lowerer.isStdlibMember(expr)) {
        const recvT = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        if (recvT && typeEquals(recvT, arrayOf(STRING))) {
          const represented = tryLowerExpression(lowerer, expr.expression);
          if (represented && typeEquals(represented.type, arrayOf(STRING))) return lowerMatchPropRead(lowerer, expr, represented);
        }
      }
      if ((expr.name.text === "index" || expr.name.text === "input") && !expr.questionDotToken) {
        const represented = tryLowerExpression(lowerer, expr.expression);
        if (represented && isMatchSliceType(lowerer, represented.type) &&
            (lowerer.isStdlibMember(expr) || isJsSourceFile(expr.getSourceFile()))) {
          // A stored exec/match/matchAll row keeps its match source (scr_regex.c's pending metadata): index and input
          // answer from it without a dynamic copy (scr_regex_result_prop); a global String.match result has no source
          // and answers undefined. Upstream's lowering (property-access.ts there).
          const recv = represented;
          const key: IrExpr = { kind: "strLit", value: expr.name.text, type: STRING, loc };
          const read: IrExpr = typeEquals(recv.type, arrayOf(STRING))
            ? { kind: "libCall", fn: "regex.resultProp", args: [recv, key], type: DYN, loc }
            : { kind: "dynKeyGet", value: lowerer.coerceToExpected(recv, DYN), key, type: DYN, loc };
          return lowerer.maybeNarrow(read, expr);
        }
      }
      // `m.groups` on a match result whose regex is statically known:
      // the compile-time record projection over the honest slice (or
      // Node's undefined when the pattern has no named groups) — see
      // lowerMatchGroupsRead.
      {
        const g = lowerMatchGroupsRead(lowerer, expr);
        if (g !== null) return g;
      }
      // `arguments.length` in a TYPED function whose signature is
      // FIXED-ARITY (no optional/default/rest parameters): tsc enforces
      // exact arity at every call site and call/apply/bind indirection is
      // fenced, so the actual count IS the declared count — a compile-time
      // constant. Arrows don't bind `arguments` (the walk skips them,
      // exactly JS's scoping); variable-arity signatures keep the fence
      // (the count would need a hidden argc). The JS-source variadic
      // `arguments` object (dynRest) was claimed at identifier lowering.
      if (
        expr.name.text === "length" &&
        !expr.questionDotToken &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === "arguments" &&
        !lowerer.ctx.argumentsLocal &&
        lowerer.typeOf(expr.expression).getSymbol()?.name === "IArguments" &&
        lowerer.isStdlibSymbol(lowerer.typeOf(expr.expression).getSymbol())
      ) {
        let fn: ts.Node | undefined = expr.parent;
        while (
          fn !== undefined &&
          !ts.isFunctionDeclaration(fn) && !ts.isFunctionExpression(fn) &&
          !ts.isMethodDeclaration(fn) && !ts.isConstructorDeclaration(fn) &&
          !ts.isGetAccessorDeclaration(fn) && !ts.isSetAccessorDeclaration(fn)
        ) {
          fn = ts.isSourceFile(fn) ? undefined : fn.parent;
        }
        if (fn !== undefined) {
          const fixedArity = (fn as ts.FunctionLikeDeclaration).parameters.every(
            (p) => p.questionToken === undefined && p.initializer === undefined &&
              p.dotDotDotToken === undefined,
          );
          // Under native TS any a method or constructor is reachable through
          // a dynamic call with more arguments than it declares.
          if (fixedArity && nativeAnyEnabled() && !ts.isFunctionDeclaration(fn)) {
            lowerer.unsupported("SC1090", expr, "'arguments.length' in a method, constructor or accessor under native TS any (a dynamic call can pass more arguments than declared)");
          }
          if (fixedArity) {
            return {
              kind: "numLit",
              value: (fn as ts.FunctionLikeDeclaration).parameters.length,
              type: F64,
              loc,
            };
          }
          lowerer.unsupported(
            "SC1090",
            expr,
            "'arguments.length' in functions with optional, default, or rest parameters (the count varies per call — a fixed-arity signature folds to a constant)",
          );
        }
      }
      // CommonJS namespace binding (`const lib = require("./lib.js")`):
      // `lib.member` IS the member — the export table is alias plumbing,
      // so the NAME resolves exactly like a bare identifier reference
      // (resolveValueSymbol lands on the exporter's declaration and every
      // existing path — globals, function values, classes — applies).
      if (!expr.questionDotToken && lowerer.cjsLocalModuleBindingOf(expr.expression)) {
        // A binding whose dep is a class-expression WHOLE export
        // (`module.exports = class {…}`): the member surface is the
        // CLASS's — `C.name` folds to NamedEvaluation's answer and own
        // statics read their globals (lowerStaticFieldRead resolves the
        // binding through the expression's own symbol). The plain
        // member-name delegation below would resolve `name` against the
        // stdlib var instead — a wrong VALUE, not a fence. Unknown
        // members fall through to the delegation (expando statics ride
        // their pre-registered export globals).
        const viaClass = lowerStaticFieldRead(lowerer, expr);
        if (viaClass) return viaClass;
        return lowerExpr(lowerer, expr.name);
      }
      // `module.exports` READ in a CommonJS file whose whole export IS a
      // class expression (`module.exports = class …{}`): the read answers
      // the class VALUE — `new module.exports()` inside the module is the
      // requirer's `new C()` spelled locally. Top-level reads ABOVE the
      // assignment fall through to their existing fences (Node still
      // answers the original export object there); function bodies
      // resolve unconditionally — they run after the module evaluated,
      // the same approximation identifier exports already make. Every
      // other module.exports read keeps its existing story.
      if (!expr.questionDotToken && isModuleExportsAccess(expr) && isCjsJsFile(expr.getSourceFile(), lowerer.program)) {
        const whole = cjsClassExprWholeExportOf(expr.getSourceFile());
        if (whole) {
          let inBody = false;
          for (let p: ts.Node | undefined = expr.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
            if (ts.isFunctionLike(p) || ts.isClassDeclaration(p) || ts.isClassExpression(p)) {
              inBody = true;
              break;
            }
          }
          if (inBody || expr.getStart() > whole.stmt.getEnd()) {
            return lowerer.classValueRef(lowerer.lowerClassExpressionInfo(whole.classExpr), expr);
          }
        }
      }
      // `module.exports.Sub` / `exports.Sub` READ in the same module: an
      // EXPRESSION-valued member rides its pre-registered export global —
      // exactly what requirers see through `require('./x').Sub`, and the
      // global IS the storage every `exports.Sub =` statement assigns, so
      // the read is Node's live member. Identifier-valued members have no
      // global (pure alias plumbing) and fall through unchanged; write
      // positions belong to the export-assignment machinery.
      {
        const sf = expr.getSourceFile();
        const cjsMemberRecv =
          isModuleExportsAccess(expr.expression) ||
          (ts.isIdentifier(expr.expression) &&
            expr.expression.text === "exports" &&
            !lowerer.resolveLocal(expr.expression) &&
            !lowerer.globalOf(expr.expression));
        const writePos =
          ts.isBinaryExpression(expr.parent) &&
          expr.parent.left === expr &&
          expr.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
        if (!expr.questionDotToken && cjsMemberRecv && !writePos && isCjsJsFile(sf, lowerer.program)) {
          const sym =
            lowerer.checker.getSymbolAtLocation(expr.name) ??
            lowerer.cjsModuleExportSymbol(sf, expr.name.text);
          const resolved =
            sym !== undefined && sym.flags & ts.SymbolFlags.Alias
              ? lowerer.checker.getAliasedSymbol(sym)
              : sym;
          const g =
            (sym ? lowerer.globalsBySymbol.get(sym) : undefined) ??
            (resolved ? lowerer.globalsBySymbol.get(resolved) : undefined);
          if (g) return { kind: "varRef", localId: g.id, type: g.type, loc };
        }
      }
      // Namespace-qualified reads (`N.x`, `A.B.C.f`, import= alias
      // chains): the member is a compile-time-known declaration of a
      // lowered namespace block — it resolves exactly like a bare
      // identifier reference (globals, function values, classes), guarded
      // by the namespace source-order fences (lower-namespaces.ts).
      if (!expr.questionDotToken) {
        const nsMember = nsMemberIdentOf(lowerer, expr);
        if (nsMember) {
          const memberSym = lowerer.checker.getSymbolAtLocation(nsMember);
          if (memberSym) fenceEarlyNsMemberRef(lowerer, expr, memberSym);
          const receiver = nsReceiverEffect(lowerer, expr);
          return afterNsReceiver(receiver, lowerExpr(lowerer, nsMember), loc);
        }
        // Expando function members (`foo.bar` after `foo.bar = 12`): the
        // member's module global (lower-expando.ts), before the ambient-
        // namespace fence — a declare-namespace merge over a real function
        // (`declare namespace Foo { var baz: number }` + `function Foo`)
        // reads its assigned members, not the ambient ReferenceError.
        {
          const ex = expandoMemberRead(lowerer, expr);
          if (ex) return lowerer.maybeNarrow(ex, expr);
        }
        // An AMBIENT namespace receiver (`M.x` where only `declare
        // namespace M` exists): the namespace object never exists at
        // runtime — Node's exact catchable ReferenceError at the access,
        // the ambient `declare const` stance.
        const ambientRoot = ambientNsRootOf(lowerer, expr.expression);
        if (ambientRoot !== null) {
          const t = ambientUndefReadType(lowerer, expr);
          if (t) return nsUndefRead(lowerer, ambientRoot.text, expr, t);
        }
      }
      // `exports.<name>` READS in a module whose export object was
      // REPLACED (`module.exports = ...`): `exports` still references the
      // ORIGINAL object — Node's aliasing rule — so when nothing ever
      // attached this name to it (`exports.<name> =` nowhere in the
      // file), the honest answer is undefined. tsc types the read off the
      // REPLACEMENT (its CJS model is identity-blind), which is exactly
      // the silent divergence this lowering closes. Reads in modules with
      // real `exports.<name> =` attachments keep their fences.
      {
        const ex = lowerReplacedExportsRead(lowerer, expr);
        if (ex) return ex;
      }
      // `this.<name>` inside a CJS export-table getter: Node binds the
      // receiver to module.exports — the read is the sibling getter's
      // lifted call.
      {
        const tm = lowerCjsExportTableThisMember(lowerer, expr);
        if (tm) return tm;
      }
      const handled =
        lowerer.lowerProcessEnvGet(expr) ??
        lowerer.lowerServerProperty(expr) ??
        // diagnostics_channel Channel receivers — name/hasSubscribers
        // over the f64 channel handle.
        lowerer.lowerDcChannelProperty(expr) ??
        // TracingChannel receivers — the five event channels and
        // hasSubscribers over the f64 tracing handle.
        lowerer.lowerDcTracingChannelProperty(expr) ??
        lowerer.lowerTestCtxProperty(expr) ??
        lowerer.lowerProcessProperty(expr) ??
        lowerer.lowerProcessStreamProperty(expr) ??
        lowerer.lowerFsConstantsProperty(expr) ??
        // http2.constants.NGHTTP2_CANCEL (any constants-object spelling):
        // the baked-literal table.
        lowerer.lowerBuiltinConstantsProperty(expr) ??
        // Builtin namespace imports (`path.sep`, `os.EOL`,
        // `fs.constants.R_OK` where the root is `import * as ...`): the
        // same constants and per-member fences as named builtin imports.
        lowerer.lowerNamespaceBuiltinProperty(expr) ??
        lowerer.lowerJsonProperty(expr) ??
        lowerer.lowerErrorCodeProperty(expr) ??
        lowerer.lowerNumberStaticProperty(expr) ??
        lowerer.lowerMathProperty(expr) ??
        lowerer.lowerIntrinsicProperty(expr) ??
        // The _readableState/_writableState scalar READS (the suite's
        // asserts) — checked before the generic stream property surface:
        // the inner access maps no type of its own.
        lowerStreamStateProperty(lowerer, expr) ??
        lowerStreamObjectProperty(lowerer, expr) ??
        lowerer.lowerUnionProperty(expr) ??
        lowerer.lowerFieldRead(expr);
      // A union-typed field read narrows like an identifier when the
      // checker has narrowed this use to one arm.
      if (handled) {
        if (
          handled.type.kind === "union" &&
          lowerer.armTag(handled.type.unionId, UNDEFINED_T) >= 0 &&
          handled.kind === "recordGet" &&
          lowerer.isRuntimeOptionalField(handled.shapeId, handled.field)
        ) return handled;
        // A class field assigned a missing read: the checker narrows this
        // read to the assigned value's bare type, but the stored undefined
        // arm is real (`obj.n = bytes[i]; obj.n` is undefined in Node).
        if (runtimeOptionalClassField(lowerer, handled, expr)) return handled;
        return lowerer.maybeNarrow(handled, expr);
      }
      // `globalThis.<name>` that no lowering above claimed
      // (globalThis.crypto, globalThis.SubtleCrypto, globalThis.localStorage
      // — the harness's capability-conditional knownGlobals adds): the
      // PROPERTY spelling of the identifier chokepoint's JS rule — a stdlib
      // global taken as a VALUE in a JavaScript source is the same opaque
      // IDENTITY TOKEN the bare spelling answers (`globalThis.crypto` IS
      // `crypto` — one global, one token, or identity flows through Sets
      // and === would disagree between the two spellings). TypeScript
      // sources keep the SC2020 member fence below, like the bare form.
      if (
        !expr.questionDotToken &&
        stdlibGlobalNameOf(lowerer, expr.expression) === "globalThis" &&
        isJsSourceFile(expr.getSourceFile())
      ) {
        const canonical = stdlibGlobalNameOf(lowerer, expr);
        if (canonical !== null) {
          if (!lowerer.dynamic && canonical === "globalThis") return lowerGlobalValue(lowerer, expr);
          if (!lowerer.dynamic && canonical === "ArrayBuffer") return { kind: "libCall", fn: "arrayBuffer.constructor", args: [], type: DYN, loc };
          if (!lowerer.dynamic && canonical === "fetch") return { kind: "libCall", fn: "fetch.function", args: [], type: DYN, loc };
          if (!lowerer.dynamic && Object.values(FORK_BYTES_ELEMENT_NAME).includes(canonical)) return { kind: "libCall", fn: "bytes.constructor", args: [{ kind: "strLit", value: canonical, type: STRING, loc }], type: DYN, loc };
          const page = pageIdentityGlobal(lowerer, expr, canonical, loc);
          if (page) return page;
          // A global the DOM library declares is the page's own, as the bare spelling reads it (`globalThis.performance`,
          // `const g = globalThis; g.setTimeout`): a property read, so one the host lacks is undefined.
          if (browserTarget()) {
            const sym = lowerer.checker.getSymbolAtLocation(expr.name);
            if (pageOwnedAmong(sym ? lowerer.checker.declarationsOf(sym) : [])) {
              const root: IrExpr = { kind: "jsOp", op: "globalGet", name: "globalThis", args: [], type: JSVAL, loc };
              return { kind: "jsOp", op: "getProp", name: expr.name.text, args: [root], type: JSVAL, loc };
            }
          }
          return { kind: "strLit", value: `[builtin ${canonical}]`, type: STRING, loc };
        }
      }
      // A JS receiver whose CHECKER type has no mapping (`mustCallChecks
      // .length` where the binding is an evolving any[] living as a
      // checked-dynamic global): the stdlib member fence below would blame
      // the unmappable checker type (`any[].length`), but the VALUE is a
      // dyn node — lower the receiver first and read through the dyn keyed
      // read (ARR answers length; everything else JS's own-property
      // answer). Mapped receivers keep the fence-first order: their
      // members' gaps are real surface gaps ([1,2].entries), not
      // representation artifacts. `.length` on a receiver whose checker
      // ARRAY type lowers to the checked-dynamic representation —
      // `unknown[]`, the collapsed `(string | object)[]`, and the `any[]`
      // an Array.isArray guard narrows a collapsed union to — is the checked-dynamic tree
      // array's OWN length (a keyed read the ARR kind answers exactly),
      // never an `Array.prototype` surface gap; both source languages.
      // Prototype-method VALUE reads (`ps.map` unparenthesized) keep the
      // fence-first order: a stored-member undefined would mis-answer
      // them, and calls dispatch through the dyn method machinery
      // instead.
      if (
        (isJsSourceFile(expr.getSourceFile()) &&
          (lowerer.mapTypeOf(lowerer.typeOf(expr.expression)) === null ||
            (lowerer.typeOf(expr.expression).flags & ts.TypeFlags.Never) !== 0 ||
            // A never-tainted receiver type maps (never rides as f64) but
            // its VALUE lowered checked-dynamic — same dyn read.
            neverTaintedJsType(lowerer, expr.expression, lowerer.typeOf(expr.expression)))) ||
        (expr.name.text === "length" &&
          (lowerer.checkerAnyArray(expr.expression) ||
            (lowerer.checker.isArrayType(lowerer.typeOf(expr.expression)) &&
              lowerer.mapTypeOf(lowerer.typeOf(expr.expression))?.kind === "dyn")))
      ) {
        const recv = lowerer.lowerExpr(expr.expression);
        if (recv.type.kind === "dyn") {
          const key: IrExpr = { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) };
          const opt = hasOptionalChainGuard(expr.expression);
          return lowerer.maybeNarrow(
            { kind: "dynKeyGet", key, ...(opt ? { optional: true as const } : {}), value: recv, type: DYN, loc },
            expr,
          );
        }
        if (expr.name.text === "length" && (recv.type.kind === "array" || recv.type.kind === "string")) {
          return recv.type.kind === "array"
            ? { kind: "arrIntrinsic", method: "length", receiver: recv, args: [], type: F64, loc }
            : { kind: "strIntrinsic", method: "length", receiver: recv, args: [], type: F64, loc };
        }
      }
      if (isJsSourceFile(expr.getSourceFile()) && expr.name.text === "constructor") {
        const receiver = tryLowerExpression(lowerer, expr.expression);
        if (receiver?.type.kind === "dyn" || receiver?.type.kind === "object" && !lowerer.classes.get(receiver.type.className)?.fields.has("constructor")) {
          return { kind: "dynKeyGet", value: lowerer.coerceToExpected(receiver, DYN),
            key: { kind: "strLit", value: "constructor", type: STRING, loc }, type: DYN, loc };
        }
      }
      // `f.name` / `f.length` / own properties on a FUNCTION-typed JS
      // value (the mustCall wrapper's function-instance members): read
      // through the dyn box — the closure's own-property table answers
      // first (defineProperties writes land there), then the box's
      // best-effort static name and the declared arity; anything else is
      // the own-property answer, undefined. Function.prototype METHOD
      // names stay fenced (a stored-member undefined would mis-answer
      // `f.call` as a value). Static callable values keep the existing TS fence; checked callable
      // storage can expose its own name and length in both source languages.
      if (
        !["apply", "bind", "call", "toString", "caller", "arguments"].includes(expr.name.text) &&
        (isJsSourceFile(expr.getSourceFile()) || expr.name.text === "name" || expr.name.text === "length" || expr.name.text === "constructor")
      ) {
        const probed = tryLowerExpression(lowerer, expr.expression);
        // Inferred callable returns can use checked storage even when the
        // checker still describes a function. Read its actual dyn value;
        // the ambient Function member must not hide its own properties.
        const receiverType = lowerer.typeOf(expr.expression);
        const receiverSymbol = receiverType.getSymbol();
        const checkedFunction = lowerer.checker.getCallSignatures(receiverType).length > 0 ||
          (receiverSymbol?.name === "Function" && lowerer.isStdlibSymbol(receiverSymbol));
        if (probed?.type.kind === "dyn" && checkedFunction) {
          const key: IrExpr = { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) };
          const opt = hasOptionalChainGuard(expr.expression);
          return lowerer.maybeNarrow({ kind: "dynKeyGet", key, value: probed, ...(opt ? { optional: true as const } : {}), type: DYN, loc }, expr);
        }
        if (
          (isJsSourceFile(expr.getSourceFile()) || expr.name.text === "constructor") && probed?.type.kind === "func" &&
          canBoxFuncIntoDyn(probed.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
        ) {
          const fnName = jsFuncNameOf(expr.expression);
          const boxed: IrExpr = {
            kind: "dynFrom",
            value: probed,
            type: DYN,
            ...(fnName !== null ? { fnName } : {}),
            loc,
          };
          const key: IrExpr = { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) };
          return lowerer.maybeNarrow({ kind: "dynKeyGet", key, value: boxed, type: DYN, loc }, expr);
        }
      }
      // A NARROWED IteratorResult receiver (`if (!r.done) r.value` — the
      // checker narrows to IteratorYieldResult/IteratorReturnResult, whose
      // own type cannot map: the shared record shape needs BOTH channels):
      // the receiver's LOWERED record still carries the field, so the read
      // is an ordinary recordGet — maybeNarrow then bridges the union slot
      // to the checker's narrowed arm, exactly like a union field read.
      if (expr.name.text === "done" || expr.name.text === "value") {
        const receiverType = lowerer.typeOf(expr.expression);
        const recvSym = receiverType.getAliasSymbol()?.name === "IteratorResult" ? receiverType.getAliasSymbol() : receiverType.getSymbol();
        if (
          (recvSym?.name === "IteratorResult" || recvSym?.name === "IteratorYieldResult" || recvSym?.name === "IteratorReturnResult") &&
          lowerer.checker.declarationsOf(recvSym).some(
            (d) => (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d)) && lowerer.isStdlibFile(d.getSourceFile()),
          )
        ) {
          const recv = lowerer.lowerExpr(expr.expression);
          if (recv.type.kind === "dyn") return lowerer.maybeNarrow({ kind: "dynKeyGet", value: recv,
            key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc }, expr);
          if (recv.type.kind === "record") {
            const shape = lowerer.shapes.get(recv.type.shapeId);
            const field = shape?.fields.find((f) => f.name === expr.name.text);
            if (field) {
              return lowerer.maybeNarrow(
                { kind: "recordGet", obj: recv, shapeId: recv.type.shapeId, field: field.name, type: field.type, loc },
                expr,
              );
            }
          }
        }
      }
      // A chain rooted at an initializer-less ambient `declare const/var`
      // whose declared type has NO mapping (mappable roots compose through
      // the bare-read undefRead and never reach here): Node throws the
      // catchable ReferenceError at the ROOT read before any member
      // matters, so the whole access lowers to that throw — typed by the
      // use site, or by the context it flows into (the throw never
      // returns, so the dummy is never observed).
      {
        const ambientRoot = ambientUndefVarRootOf(lowerer, expr);
        if (ambientRoot !== null) {
          const t = ambientUndefReadType(lowerer, expr) ?? contextualUndefReadType(lowerer, expr);
          if (t) return nsUndefRead(lowerer, ambientRoot.text, expr, t);
        }
      }
      // Checked-dynamic stdlib results retain ambient property symbols,
      // including parseArgs tokens narrowed to anonymous union arms. Only
      // members owned by these implemented families bypass the stdlib fence.
      const segmentDataSymbol = lowerer.typeOf(expr.expression).getSymbol();
      const segmentDataProperty = segmentDataSymbol?.name === "SegmentData" && lowerer.isStdlibSymbol(segmentDataSymbol) &&
        ["segment", "index", "input", "isWordLike"].includes(expr.name.text);
      if (isParseArgsDynProperty(lowerer, expr) || isStatFsDynProperty(lowerer, expr) || segmentDataProperty) {
        const recv = lowerer.lowerExpr(expr.expression);
        if (recv.type.kind === "dyn") {
          const key: IrExpr = {
            kind: "strLit",
            value: expr.name.text,
            type: STRING,
            loc: locOf(expr.name),
          };
          const opt = hasOptionalChainGuard(expr.expression);
          return lowerer.maybeNarrow(
            {
              kind: "dynKeyGet",
              key,
              ...(opt ? { optional: true as const } : {}),
              value: recv,
              type: DYN,
              loc,
            },
            expr,
          );
        }
      }
      // A member read through a NULLISH generic binding (`const i: I<A &
      // B> = null as any; const _i: I<A> = i.something` — the receiver
      // provably holds null/undefined forever): the read throws Node's
      // exact TypeError at the access.
      if (ts.isIdentifier(expr.expression) && expr.questionDotToken === undefined) {
        const unit = nullishGenericBindingUnitOf(lowerer, lowerer.resolveValueSymbol(expr.expression));
        if (unit !== null) {
          const t = ambientUndefReadType(lowerer, expr) ?? contextualUndefReadType(lowerer, expr) ?? F64;
          return nodeThrowExpr(
            1,
            "",
            `Cannot read properties of ${unit} (reading '${expr.name.text}')`,
            t,
            loc,
          );
        }
      }
      // The lib fence's PROPERTY chokepoint: a stdlib-declared member that
      // no lowering above claimed ([1,2].entries, Math.SQRT2, Promise.all,
      // re.exec as a value, ...) reports SC2020 here.
      lowerer.stdlibMemberFence(expr);
      // The npm chokepoint: a member on a package-typed receiver in a
      // static build — attributed to the package, like every other site.
      lowerer.npmMemberFence(expr);
      // A property read rooted at a BLOCKED binding: the declaration
      // carries the real diagnostic — the SC2004 cascade, not a generic
      // "property access" rejection.
      {
        let root: ts.Expression = expr.expression;
        while (ts.isPropertyAccessExpression(root)) root = root.expression;
        if (ts.isIdentifier(root) && lowerer.isBlockedBinding(lowerer.resolveValueSymbol(root))) {
          lowerer.pushDiag(blockedBindingUseDiag(root.text, loc));
          throw new PoisonError();
        }
      }
      // Nothing claimed the member. Lower the RECEIVER before rejecting:
      // when the receiver itself is the blocker (`(await import(x)).y` —
      // the dynamic import is the unsupported part), ITS diagnostic is the
      // honest one, not a generic recitation about the outer dot. A
      // receiver that lowers cleanly means the MEMBER is the gap — name
      // the property and the receiver's type instead of "property access".
      const recvLowered = callableBaseInstanceAsDyn(lowerer, expr.expression, lowerer.lowerExpr(expr.expression));
      // A dyn receiver — JSON.parse's `any`, or `unknown` the checker
      // narrowed to `object` — reads through the dyn keyed read: member
      // or undefined (JS's own-property answer), throwing JS's TypeError
      // on undefined/null receivers unless an earlier `?.` guards the
      // chain. Scalar-narrowed occurrences bridge via maybeNarrow's
      // validated dynCheck as usual.
      // (experimentalPageBuffersStayPage: a typed array or DataView in JavaScript reads untyped, so a member of one made
      // in place, `new Uint8Array(n).buffer` or `Uint8Array.from(text, f).buffer`, reads the compiled view's own member.)
      if (recvLowered.type.kind === "dyn" || isJsSourceFile(expr.getSourceFile()) &&
          (["f64", "bool", "bigint", "string", "symbol"].includes(recvLowered.type.kind) ||
          recvLowered.type.kind === "union" && lowerer.dynConvertible(recvLowered.type) ||
          jsBufferViewUntyped(lowerer, expr.expression) && lowerer.dynConvertible(recvLowered.type))) {
        const key: IrExpr = { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) };
        const opt = hasOptionalChainGuard(expr.expression);
        return lowerer.maybeNarrow(
          { kind: "dynKeyGet", key, ...(opt ? { optional: true as const } : {}), value: lowerer.coerceToExpected(recvLowered, DYN), type: DYN, loc },
          expr,
        );
      }
      // The lowered receiver is a RECORD the checker spelled wider —
      // `s.match(re).groups.key` in a JS file: the checker says
      // `{ [key: string]: string } | undefined`, but the groups
      // projection already answered the record arm (its null trap
      // included). Declared fields read directly; an index-signature
      // shape serves undeclared keys through the overflow read, exactly
      // the dot-access rule on checker-spelled hybrids.
      if (recvLowered.type.kind === "record") {
        const recvShape = lowerer.shapes.get(recvLowered.type.shapeId);
        const field = recvShape?.fields.find((f) => f.name === expr.name.text);
        if (field) {
          return lowerer.maybeNarrow(
            { kind: "recordGet", obj: recvLowered, shapeId: recvLowered.type.shapeId, field: field.name, type: field.type, loc },
            expr,
          );
        }
        if (recvShape?.indexValue !== undefined && !recvShape.tuple) {
          return lowerer.maybeNarrow(
            {
              kind: "recordKeyGet",
              obj: recvLowered,
              shapeId: recvLowered.type.shapeId,
              key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) },
              overflowOnly: true,
              type: recvShape.indexValue,
              loc,
            },
            expr,
          );
        }
        // An inferred package-JS call specializes a parameter to the
        // caller's own record shape. Optional option names omitted by that
        // caller read undefined; the missing field is not a failed type
        // assertion. Known prototype members were handled/fenced above.
        if (recvShape && !recvShape.tuple && lowerer.implicitParamTypes !== null &&
            isJsSourceFile(expr.getSourceFile()) && npmStaticPackageOfPath(expr.getSourceFile().fileName) !== null) {
          return {
            kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recvLowered, loc }],
            result: dynUndefinedExpr(loc), type: DYN, loc,
          };
        }
      }
      // An ABSTRACT property through an abstract-typed receiver: the
      // declaration is erased at runtime — Node defines no field for it,
      // each concrete subclass declares its OWN (at its own layout
      // position), so no shared base slot exists to read. The class model
      // gives the declaration abstract accessor slots that each concrete
      // declaration implements (collectClassShape), so the read dispatches
      // below; this fence remains for a receiver class without that slot.
      if (recvLowered.type.kind === "object" && abstractPropertyDeclOf(lowerer, expr) &&
          !lowerer.findMethodOn(lowerer.classes.get(recvLowered.type.className) ?? null, `get:${expr.name.text}`)) {
        lowerer.unsupported(
          "SC1090",
          expr,
          `reading the abstract property '${expr.name.text}' through a '${lowerer.checker.typeToString(lowerer.typeOf(expr.expression))}'-typed receiver (abstract property declarations are erased at runtime, so no shared slot exists — type the receiver as the concrete class, or declare an abstract getter instead)`,
        );
      }
      // Array reads may add an undefined arm even when the checker still
      // reports a class. Its property bag must remain reachable, while
      // an absent element takes the normal checked-value TypeError.
      const nativeReceiver = lowerer.stripUndefinedArm(recvLowered.type);
      if (ts.isPrivateIdentifier(expr.name) && recvLowered.type.kind === "object") {
        const field = lowerer.classes.get(recvLowered.type.className)?.fields.get(expr.name.text);
        if (field) return { kind: "fieldGet", obj: recvLowered, className: recvLowered.type.className,
          field: expr.name.text, type: field, loc };
      }
      if (nativeReceiver.kind === "object" && nativeReceiver.className === "%Error") {
        return lowerer.maybeNarrow({ kind: "dynKeyGet", value: lowerer.coerceToExpected(recvLowered, DYN),
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc }, expr);
      }
      if (isDynTypedRefType(nativeReceiver)) {
        const info = lowerer.classes.get(nativeReceiver.className);
        if (info && !info.def.runtime && !info.builtinError && !info.builtinEmitter && !info.builtinStream) {
          return lowerer.maybeNarrow({
            kind: "dynKeyGet", value: lowerer.coerceToExpected(recvLowered, DYN),
            key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc,
          }, expr);
        }
      }
      // A page handle whose checker type maps to no handle kind of its own
      // (`memory.buffer`: a page ArrayBuffer, which the type mapper spells
      // dyn, so isIslandExpr does not claim it) reading a member the lib
      // DECLARES as a primitive: the island read's exit rule — the engine
      // property read, a validated exit to the declared type (a lying
      // declaration throws the catchable TypeError). Chain-handled reads
      // stay with the chain.
      if (recvLowered.type.kind === "jsval" && browserTarget() && !expr.questionDotToken) {
        const declared = pageExitDeclared(lowerer, expr);
        if (declared && (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string")) {
          const read: IrExpr = { kind: "jsOp", op: "getProp", name: expr.name.text, args: [recvLowered], type: JSVAL, loc };
          return { kind: "jsExit", value: read, type: declared, loc };
        }
      }
      // A page value in browser JavaScript whose checker type has no member
      // lowering (`global.Object` where `global` is an undeclared name read
      // from the page): the dynamic keyed read, like every other untyped
      // value in JavaScript.
      if (recvLowered.type.kind === "jsval" && browserTarget() && isJsSourceFile(expr.getSourceFile())) {
        const value = lowerer.coerceToExpected(recvLowered, DYN);
        if (value.type.kind === "dyn") return lowerer.maybeNarrow({ kind: "dynKeyGet", value,
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc }, type: DYN, loc }, expr);
      }
      // A page value whose member is not a primitive (a record, an array, a
      // nested object the page holds): read it through the engine. The result
      // stays a page value; a typed slot it later flows into converts it at
      // the boundary, like any other page value.
      if (recvLowered.type.kind === "jsval" && browserTarget() && !expr.questionDotToken) {
        return { kind: "jsOp", op: "getProp", name: expr.name.text, args: [recvLowered], type: JSVAL, loc };
      }
      // A member of a program module's namespace VALUE (the receiver an
      // optional chain over `ns | null` hands on): the namespace is static,
      // so the member is the exporter's live binding, as `ns.f` resolves.
      if (recvLowered.type.kind === "moduleNs" && ts.isIdentifier(expr.name)) {
        const source = lowerer.sourceFileOfModuleNamespace(recvLowered.type);
        const moduleSymbol = source ? lowerer.checker.getSymbolAtLocation(source) : undefined;
        const exported: ts.Symbol | undefined = moduleSymbol
          ? lowerer.checker.getExportsOfModule(moduleSymbol).find((candidate) => candidate.name === expr.name.text) : undefined;
        const target = exported && exported.flags & ts.SymbolFlags.Alias ? lowerer.checker.getAliasedSymbol(exported) : exported;
        const declared = target ? lowerer.checker.valueDeclarationOf(target)?.name : undefined;
        if (declared && ts.isIdentifier(declared)) {
          const member = lowerer.lowerExpr(declared);
          return recvLowered.kind === "varRef" ? member : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recvLowered, loc }], result: member, type: member.type, loc };
        }
      }
      // A receiver the checker narrowed to ONE record arm of the union it is
      // stored as (`c?.type` after an earlier `c?.type === 'image'` return
      // left `sprite | undefined`, and the chain proved it present): the
      // arm's payload, then the field read.
      if (recvLowered.type.kind === "union") {
        const unionId = recvLowered.type.unionId;
        const mapped = lowerer.mapTypeOf(lowerer.checker.getNonNullableType(lowerer.typeOf(expr.expression)));
        const only = mapped?.kind === "record" ? (lowerer.unions.get(unionId)?.arms ?? []).find((a) => typeEquals(a, mapped)) : undefined;
        if (only?.kind === "record") {
          const field = lowerer.shapes.get(only.shapeId)?.fields.find((f) => f.name === expr.name.text);
          if (field) {
            const arm: IrExpr = { kind: "unionNarrow", unionId, tag: lowerer.armTag(unionId, only), value: recvLowered, type: only, loc };
            return lowerer.maybeNarrow({ kind: "recordGet", obj: arm, shapeId: only.shapeId, field: field.name, type: field.type, loc }, expr);
          }
        }
      }
      const probed = probeCastRead(lowerer, expr, recvLowered);
      if (probed) return probed;
      // A generic receiver's member the instantiation does not store (`describe<O extends Options>(o: O)` called with a
      // literal omitting the optional `key`): the constraint declares it, the value has no such own property, JS reads
      // undefined (upstream 3ee8c41cb). Reads only: a write has no slot to land in.
      if ((recvLowered.type.kind === "record" || recvLowered.type.kind === "union") && readOnlyMemberAccess(expr) &&
          typeParameterBased(lowerer.typeOf(expr.expression))) {
        const target = lowerer.mapTypeOf(lowerer.typeOf(expr));
        if (target && (target.kind === "dyn" || (target.kind === "union" && lowerer.armTag(target.unionId, UNDEFINED_T) >= 0))) {
          const absent = lowerer.coerceToExpected({ kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, target);
          return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recvLowered, loc }], result: absent, type: absent.type, loc };
        }
        // The checker narrowed the read past undefined (`"k" in o && typeof o.k === "string" ? o.k : ...`) while this
        // instantiation stores no `k`: the guard is false for it, so the branch is dead; reaching it traps.
        if (target) {
          const dead = nodeThrowExpr(1, "", `'${expr.getText()}' was narrowed to a value this instantiation of the generic does not hold`, target, loc);
          return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recvLowered, loc }], result: dead, type: target, loc };
        }
      }
      // The checker typed the receiver `any` where its value is statically typed: an `Array.isArray` guard over an
      // already-typed array narrows it to `readonly T[] & any[]`, and what is read from it becomes `any`
      // (a UI renderer's `values[0]?.interaction` after `Array.isArray(values)`, `animation.frames.length`). The read takes
      // the value's own type.
      // (A value held as an array answers `length` as one whatever the checker calls it: a union of tuples the type
      // mapping holds as their array, `names.length` over two string tuples in a UI renderer's animation.)
      if (recvLowered.type.kind === "array" && expr.name.text === "length") {
        return { kind: "arrIntrinsic", method: "length", receiver: recvLowered, args: [], type: F64, loc };
      }
      // A tuple's length is its arity, read after its receiver runs (`at?.length` of an optional tuple, `pair().length`).
      const tupleArity = recvLowered.type.kind === "record" && expr.name.text === "length" ? lowerer.shapes.get(recvLowered.type.shapeId) : undefined;
      if (tupleArity?.tuple) {
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recvLowered, loc }], result: { kind: "numLit", value: tupleArity.fields.length, type: F64, loc }, type: F64, loc };
      }
      if (anyTypedReceiver(lowerer, lowerer.typeOf(expr.expression))) {
        const name = expr.name.text;
        if (recvLowered.type.kind === "union") {
          const read = unionMemberRead(lowerer, recvLowered, name, loc);
          if (read) return read;
        }
        if (recvLowered.type.kind === "record") {
          const field = lowerer.shapes.get(recvLowered.type.shapeId)?.fields.find((f) => f.name === name);
          if (field) return { kind: "recordGet", obj: recvLowered, shapeId: recvLowered.type.shapeId, field: name, type: field.type, loc };
        }
        // JavaScript whose specialization holds a typed value the checker calls `any` (Babylon Lite's
        // retainMeshGeometry reading `uvs?.length` of a Float32Array forwarded through createMeshFromData): the value's
        // own member, read as untyped code reads it.
        if (isJsSourceFile(expr.getSourceFile()) && readOnlyMemberAccess(expr) && lowerer.dynConvertible(recvLowered.type)) {
          return lowerer.maybeNarrow({ kind: "dynKeyGet", value: lowerer.coerceToExpected(recvLowered, DYN),
            key: { kind: "strLit", value: name, type: STRING, loc }, type: DYN, loc }, expr);
        }
      }
      lowerer.unsupported(
        "SC1090",
        expr,
        `reading '${expr.name.text}' from a value of type '${lowerer.checker.typeToString(lowerer.typeOf(expr.expression))}'`,
      );
    }

    // Meta-properties, named: `new.target` reflects HOW a function was
    // invoked (compiled functions are never constructors of themselves —
    // no runtime invocation record exists), and `import.meta`/
    // `import.defer` are module-loader surface a native binary does not
    // carry.
    if (ts.isMetaProperty(expr)) {
      if (browserTarget() && expr.keywordToken === ts.SyntaxKind.ImportKeyword && expr.name.text === "meta") return browserImportMeta(locOf(expr));
      const name =
        expr.keywordToken === ts.SyntaxKind.NewKeyword ? "new.target" : `import.${expr.name.text}`;
      if (name === "new.target") {
        const target = constructorNewTarget(lowerer, expr);
        if (target) return target;
      }
      lowerer.unsupported(
        "SC1090",
        expr,
        name === "new.target"
          ? "'new.target' (no runtime invocation record exists in compiled code)"
          : `'${name}' (module-loader metadata has no equivalent in a compiled binary)`,
      );
    }

    // A value-position `delete` in strict JavaScript (every module, and the
    // bundles built from them): the property delete statement, then its value,
    // which strict mode makes constant true (a non-configurable property
    // throws instead of answering false). lodash's hashDelete:
    // `this.has(key) && delete this.__data__[key]`.
    if (ts.isDeleteExpression(expr) && (isJsSourceFile(expr.getSourceFile()) || tsUntyped()) && isStrictDelete(expr)) {
      return { kind: "seqExpr", stmts: [lowerDeleteStatement(lowerer, expr)], result: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc };
    }
    const entry = UNSUPPORTED_EXPR[expr.kind];
    if (entry) lowerer.unsupported(entry.code as `SC${number}` & keyof typeof UNSUPPORTED, expr, entry.feature);
    lowerer.unsupported("SC1090", expr, `syntax '${ts.syntaxKindName(expr.kind)}'`);
  }

  function moduleFileName(lowerer: Lowerer, sf: ts.SourceFile): string {
    return lowerer.targetPlatform === "wasi"
      ? wasiGuestPath(sf.fileName) ?? sf.fileName.replace(/\\/g, "/")
      : sf.fileName;
  }

  function importMetaProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    return isImportMeta(expr.expression) ? importMetaField(lowerer, expr, expr.name.text) : null;
  }

/** `c ? a : b`. An explicit destination constructs each branch at that
 * layout before joining it. Without one, retain the expression's inferred
 * type and the contextual/sibling rules below. */
  export function lowerTernary(lowerer: Lowerer, expr: ts.ConditionalExpression,
    expected?: IrType,): IrExpr {
    const loc = locOf(expr);
      // `Array.isArray(x) ? x : [x]` over a `T | readonly T[]` union: tsc
      // narrows the TRUE branch to `any[]` (maybeNarrow's isArray bridge
      // rides that) but leaves the FALSE branch wide — a readonly array
      // is not assignable to `any[]`, so the arm never subtracts. The
      // RUNTIME tag test proves the remaining arm exactly, so the false
      // arm's reads of x narrow to the union's one non-array checker
      // constituent (the certs configuredTlds shape). Nested functions
      // stay out (they run later, when the proof is stale — tsc's own
      // invalidation rule).
      const falseArmNarrows: ts.Identifier[] = [];
      let falseArmNarrowType: ts.Type | null = null;
      {
        let c: ts.Expression = expr.condition;
        while (ts.isParenthesizedExpression(c)) c = c.expression;
        if (
          ts.isCallExpression(c) &&
          ts.isPropertyAccessExpression(c.expression) &&
          c.arguments.length === 1 &&
          ts.isIdentifier(c.arguments[0]!) &&
          lowerer.stdlibGlobalMember(c.expression, "Array") === "isArray"
        ) {
          const argIdent = c.arguments[0] as ts.Identifier;
          const sym = lowerer.resolveValueSymbol(argIdent);
          const t = lowerer.checker.getTypeAtLocation(argIdent);
          const constituents = t.isUnionType() ? ts.constituentTypes(t) : [];
          const nonArray = constituents.filter((a) => !lowerer.checker.isArrayType(a) && !lowerer.checker.isTupleType(a));
          const mapped = lowerer.mapTypeOf(t);
          const armCount = mapped?.kind === "union" ? lowerer.arrayValueTags(mapped.unionId).length : 0;
          if (sym && nonArray.length === 1 && armCount === 1) {
            falseArmNarrowType = nonArray[0]!;
            const collect = (n: ts.Node): void => {
              if (ts.isFunctionLike(n)) return;
              if (ts.isIdentifier(n) && lowerer.resolveValueSymbol(n) === sym && !lowerer.chainNarrowedType.has(n)) {
                falseArmNarrows.push(n);
              }
              n.forEachChild(collect);
            };
            collect(expr.whenFalse);
          }
        }
      }
      for (const n of falseArmNarrows) lowerer.chainNarrowedType.set(n, falseArmNarrowType!);
      try {
      const cond = lowerer.lowerCondition(expr.condition);
      // A condition the LOWERING proved constant (typeof-dyn against a
      // kind no dyn box can hold — the bigint/symbol/function fold): only
      // the taken arm exists at runtime, so only it lowers — which is
      // exactly what lets a dual-mode arm with no static lowering (bigint
      // literals) sit untaken in compiled JS. A boolLit carries no
      // effects, so dropping the condition read loses nothing.
      if (cond.kind === "boolLit") {
        return lowerer.lowerExprExpecting(cond.value ? expr.whenTrue : expr.whenFalse, expected);
      }
      if (expected) {
        // Construct fresh literals in their actual destination. Joining
        // inferred layouts first can erase the literal discriminator or
        // choose an empty array's uninhabited element representation.
        // Runtime-optional proofs apply only within the selected true arm.
        const then = withRuntimeOptionalNarrowed(
          lowerer,
          runtimeOptionalTrueIds(lowerer, expr.condition),
          () => lowerer.lowerExprExpecting(expr.whenTrue, expected),
        );
        const else_ = lowerer.lowerExprExpecting(expr.whenFalse, expected);
        return { kind: "ternary", cond, then, else_, type: expected, loc };
      }
      const ctxTs = lowerer.checker.getContextualType(expr);
      const ctxMapped = ctxTs ? lowerer.mapTypeOf(ctxTs) : null;
      // Array-literal arms build directly as the slot's array type when
      // the ternary sits under an ARRAY context (tsc accepts each arm
      // covariantly — `[stdin]` types string[] against an
      // (Uint8Array | string)[] slot — but a tagged element representation
      // must be BUILT as the slot's element type, the same rule element
      // expressions follow inside every array literal). And an EMPTY
      // array-literal arm with no usable type of its own (tsc infers
      // `never[]`; no mappable contextual type reaches into the arm — the
      // conditional-spread idiom `[...(c ? [x] : [])]`) adopts the SIBLING
      // arm's array type: the ternary twin of the union-slot rule in
      // lowerArrayLiteral, and just as unambiguous — tsc already typed the
      // whole ternary by the filled arm alone. Both arms empty stays
      // fenced (no element type exists anywhere).
      const ctxArray = ctxMapped?.kind === "array" ? ctxMapped : null;
      const armLiteral = (e: ts.Expression): ts.ArrayLiteralExpression | null => {
        let x = e;
        while (ts.isParenthesizedExpression(x)) x = x.expression;
        return ts.isArrayLiteralExpression(x) ? x : null;
      };
      const emptyUntypedArrayArm = (e: ts.Expression): boolean => {
        const lit = armLiteral(e);
        if (!lit || lit.elements.length !== 0) return false;
        const t = lowerer.checker.getContextualType(lit) ?? lowerer.typeOf(lit);
        if (!lowerer.mapTypeOf(t)) return true;
        // never[] MAPS (the f64 representation for the uninhabited) but
        // carries no element information — an empty literal typed that way
        // still adopts the sibling arm's array type, tsc's own reading.
        if (lowerer.checker.isArrayType(t)) {
          const elem = lowerer.checker.getTypeArguments(t as ts.TypeReference)[0];
          if (elem !== undefined && elem.flags & ts.TypeFlags.Never) return true;
        }
        return false;
      };
      // Inferred signature tables often join a populated argument array
      // with nested empty-array branches. Carry the whole record layout
      // through those branches before constructing their fresh fields.
      const ownJoin = lowerer.mapTypeOf(lowerer.typeOf(expr));
      const recordJoin = ctxMapped?.kind === "record" ? ctxMapped :
        ownJoin?.kind === "record" ? ownJoin : undefined;
      const lowerArm = (e: ts.Expression, siblingType?: IrType): IrExpr => {
        let fresh = e;
        while (ts.isParenthesizedExpression(fresh)) fresh = fresh.expression;
        if (recordJoin && ts.isConditionalExpression(fresh)) return lowerTernary(lowerer, fresh, recordJoin);
        if (recordJoin && ts.isObjectLiteralExpression(fresh)) {
          return lowerer.lowerObjectLiteral(fresh, recordJoin);
        }
        const lit = armLiteral(e);
        if (lit && ctxArray) return lowerer.lowerArrayLiteral(lit, ctxArray);
        if (lit && siblingType?.kind === "array") {
          if (emptyUntypedArrayArm(e)) {
            return { kind: "arrayLit", elems: [], type: siblingType, loc: locOf(lit) };
          }
          // A FILLED literal arm whose own element type is a UNION
          // carrying the sibling's element as an arm (`Array.isArray(x) ?
          // x : [x]` — the false arm's x checker-types as the whole union
          // even though the runtime tag proved the non-array arm): build
          // as the sibling's array type — each element coerces into the
          // sibling element or fences on its own.
          const ownT = lowerer.mapTypeOf(lowerer.typeOf(lit));
          if (
            ownT?.kind === "array" &&
            ownT.elem.kind === "union" &&
            siblingType.elem.kind !== "union" &&
            lowerer.armTag(ownT.elem.unionId, siblingType.elem) >= 0
          ) {
            return lowerer.lowerArrayLiteral(lit, siblingType);
          }
          // A FILLED literal arm whose own array type has NO lift into the
          // sibling's (`isWindows ? ['cmd.exe', ['/d']] : ['pwd', []]` —
          // the empty nested literal types never[], whose f64-element
          // representation re-tags into nothing): the generic path could
          // only fence the whole ternary, so build AS the sibling type —
          // each element coerces into the sibling's element slot or fences
          // on its own, and a nested empty literal adopts the slot's array
          // arm (the union-slot rule). tsc already accepted the arm
          // covariantly against the join, so a fitting literal is exactly
          // the value the checker typed.
          if (ownT?.kind === "array" && !typeEquals(ownT, siblingType) && lowerer.widthLiftPlan(ownT, siblingType) === null) {
            return lowerer.lowerArrayLiteral(lit, siblingType);
          }
        }
        return lowerer.lowerExpr(e);
      };
      // Lower the filled arm first so an empty arm can adopt its type.
      // When the checker's OWN join for the ternary maps to an ARRAY,
      // literal arms build against it directly (tsc collapses the arms'
      // covariant array types into one — `c ? ['sh', []] : ['cmd', ['/d']]`
      // joins as (string | string[])[] whichever arm nests the empty
      // literal), so neither arm's uninhabited never[] reading decides.
      const ownArrayJoin = (() => {
        const m = lowerer.mapTypeOf(lowerer.typeOf(expr));
        return m?.kind === "array" ? m : null;
      })();
      let thenRaw: IrExpr;
      let elseRaw: IrExpr;
      const runtimeTrueIds = runtimeOptionalTrueIds(lowerer, expr.condition);
      const lowerTrueArm = (): IrExpr => withRuntimeOptionalNarrowed(
        lowerer,
        runtimeTrueIds,
        () => lowerArm(expr.whenTrue, ownArrayJoin ?? undefined),
      );
      if (!ctxArray && emptyUntypedArrayArm(expr.whenTrue) && !emptyUntypedArrayArm(expr.whenFalse)) {
        elseRaw = lowerer.lowerExpr(expr.whenFalse);
        thenRaw = withRuntimeOptionalNarrowed(lowerer, runtimeTrueIds,
          () => lowerArm(expr.whenTrue, elseRaw.type.kind === "dyn" && ownArrayJoin ? ownArrayJoin : elseRaw.type));
      } else {
        thenRaw = lowerTrueArm();
        // A checked-dynamic producer (Object.entries(...).filter(...))
        // can still have a precise checker array type. Empty literal arms
        // must adopt that element layout before the checked array boundary.
        elseRaw = lowerArm(expr.whenFalse, thenRaw.type.kind === "dyn" && ownArrayJoin ? ownArrayJoin : thenRaw.type);
      }
      // The ternary's IR type is normally the checker's own: it collapses
      // same-kind literal unions ("a" | "b" → string) and forms tagged
      // unions for mixed arms that map (`c ? okRec : errRec`); anything
      // left unmappable gets the type fence (badType) here. A record/union CONTEXTUAL type
      // takes over exactly when the own type can't carry the value —
      // unmappable, or a DIFFERENT union (branch literals omitting
      // DIFFERENT optional subsets make the own type a union of the
      // narrower fresh shapes, and a union-typed slot can sub-union the
      // same way; neither has a runtime re-tag, while tsc guarantees each
      // branch is assignable to the context). A base-CLASS context absorbs
      // the same case: branches producing different subclasses make the
      // own type a class union (`c ? new Dog() : new Bird()` against an
      // Animal slot), while each branch upcasts into the context fine. A
      // collapsed own type must WIN over a wider contextual union
      // (`console.log(c ? "yes" : "no")` stays string against the ambient
      // string | number | boolean parameter), and an 'unknown'/'any'
      // context never absorbs the ternary (`JSON.stringify(c ? 1 : 2)`
      // stays f64-typed). Arms that AGREE on an array type decide it
      // themselves (a context- or sibling-built literal arm can carry a
      // tagged element type the checker's own type doesn't spell).
      const own = lowerer.mapTypeOf(lowerer.typeOf(expr));
      // The empty object type joining an object with a value of another kind (a UI renderer's layer guards: `protect ===
      // "extent" ? extentKey : protect`, where `extentKey = {}` reduces the join to `{}` beside a rect array): `{}`
      // admits any non-nullish value, and the empty record cannot hold the array, so the ternary is dynamic. Each arm
      // enters by reference, keeping the identity a WeakMap key needs (native dyn: engine dyn copies, so it keeps the
      // fence).
      const ownShape = own?.kind === "record" ? lowerer.shapes.get(own.shapeId) : undefined;
      if (nativeDyn() && ownShape && !ownShape.tuple && !ownShape.indexValue && ownShape.fields.length === 0 &&
          !(ctxMapped && ctxMapped.kind !== "dyn") &&
          [thenRaw, elseRaw].some((arm) => arm.type.kind !== "record" && arm.type.kind !== "dyn" && !isUnitType(arm.type)) &&
          [thenRaw, elseRaw].every((arm) => lowerer.dynConvertible(arm.type))) {
        return { kind: "ternary", cond, then: lowerer.coerceToExpected(thenRaw, DYN), else_: lowerer.coerceToExpected(elseRaw, DYN), type: DYN, loc };
      }
      const useCtx =
        (ctxMapped?.kind === "record" || ctxMapped?.kind === "union" || ctxMapped?.kind === "object") &&
        (own === null ||
          (own.kind === "union" && !typeEquals(own, ctxMapped) && !lowerer.inLogicalLeftPosition(expr)));
      // Mixed dyn/unit arms under an unmappable own type (`typeof pkg.name
      // === "string" ? pkg.name : null` — the lowering world types the
      // unknown-receiver read `any`, which a static build cannot hold):
      // dyn represents null and undefined directly, so the ternary stays
      // dyn — a unit arm converts to the dyn unit value (the dynFrom form
      // the index-signature lowerings already use). A FRESH literal arm
      // (`... ? pkg.scripts : {}` — the default-object idiom) converts the
      // same way when it is JSON-safe: nothing else aliases a literal, so
      // the dyn copy is unobservable.
      const dynish = (e: IrExpr): boolean =>
        e.type.kind === "dyn" ||
        e.kind === "unitLit" ||
        ((e.kind === "recordLit" || e.kind === "arrayLit") && lowerer.dynConvertible(e.type));
      const dynJoin =
        own === null &&
        !(useCtx && ctxMapped) &&
        dynish(thenRaw) &&
        dynish(elseRaw) &&
        (thenRaw.type.kind === "dyn" || elseRaw.type.kind === "dyn");
      // A checker-`any` ternary whose lowered arms are STATIC (`rawName ?
      // rawName.replace(...) : null` — the dyn-receiver string machinery
      // answers a static string): the checker's `any` carries no shape,
      // but the arms do — equal arms take their shared type, a unit arm
      // joins the other arm as its null/undefined-armed union. Gated on
      // genuine `any` so every other unmappable keeps its own diagnostic.
      let anyJoin: IrType | null = null;
      if (
        own === null && !dynJoin && !(useCtx && ctxMapped) &&
        (lowerer.typeOf(expr).flags & ts.TypeFlags.Any) !== 0
      ) {
        const a = thenRaw.type;
        const b = elseRaw.type;
        const staticArm = (t: IrType): boolean =>
          t.kind !== "dyn" && t.kind !== "caught" && t.kind !== "jsval" && t.kind !== "void";
        if (staticArm(a) && staticArm(b)) {
          if (typeEquals(a, b)) {
            anyJoin = a;
          } else if (isUnitType(a) !== isUnitType(b)) {
            const unit = isUnitType(a) ? a : b;
            const val = isUnitType(a) ? b : a;
            const arms =
              val.kind === "union" ? (lowerer.unions.get(val.unionId)?.arms ?? null) : [val];
            if (arms && !arms.some((x) => typeEquals(x, unit))) {
              anyJoin = { kind: "union", unionId: lowerer.unions.intern([...arms, unit]) };
            } else if (arms) {
              anyJoin = val; // the unit is already an arm
            }
          }
        }
      }
      // JavaScript function selection preserves the chosen closure's full
      // call ABI. A checker join can erase a rest/arguments pack even though
      // a later call supplies additional observable arguments.
      const callableJoin = isJsSourceFile(expr.getSourceFile()) &&
        thenRaw.type.kind === "func" && elseRaw.type.kind === "func" &&
        !typeEquals(thenRaw.type, elseRaw.type) &&
        lowerer.dynConvertible(thenRaw.type) && lowerer.dynConvertible(elseRaw.type);
      // JavaScript inference can discard an initially-undefined field from
      // a conditional's type even after that field acquired other values.
      // A checked arm must retain its actual representation at the join.
      const checkedJsJoin = isJsSourceFile(expr.getSourceFile()) &&
        (thenRaw.type.kind === "dyn" || elseRaw.type.kind === "dyn") &&
        lowerer.dynConvertible(thenRaw.type) && lowerer.dynConvertible(elseRaw.type);
      const type = callableJoin || checkedJsJoin ? DYN :
        thenRaw.type.kind === "array" && typeEquals(thenRaw.type, elseRaw.type)
          ? thenRaw.type
          : dynJoin
            ? DYN
            : (anyJoin ??
              (useCtx && ctxMapped
                ? ctxMapped
                : lowerer.irTypeOf(expr)));
      // Each arm flows into the ternary's type through the slot-coercion
      // path: union arms wrap, dyn slots reject the non-dyn arm with
      // SC1101, mismatched record shapes get SC2002; coerceInto is
      // inert when the types already agree.
      const intoDyn = (e: IrExpr): IrExpr =>
        e.type.kind === "dyn" ? e : lowerer.dynFromValue(e, e.loc);
      const then = dynJoin ? intoDyn(thenRaw) : lowerer.coerceInto(expr.whenTrue, thenRaw, type);
      const else_ = dynJoin ? intoDyn(elseRaw) : lowerer.coerceInto(expr.whenFalse, elseRaw, type);
      if (then.type.kind !== type.kind || else_.type.kind !== type.kind) {
        lowerer.badType(expr, lowerer.typeOf(expr));
      }
      return { kind: "ternary", cond, then, else_, type, loc };
      } finally {
        for (const n of falseArmNarrows) lowerer.chainNarrowedType.delete(n);
      }
  }

/** Checker-driven union narrowing. tsc's control-flow analysis narrows a
   * union-typed reference at use sites (`if (r.kind === "ok") { ...r... }`
   * types `r` as the ok-arm inside the branch); the IR value is still the
   * tagged union, so the read is bridged with a `unionNarrow` extracting
   * the arm's payload. The extraction is tag-UNCHECKED at runtime —
   * soundness rests entirely on tsc having proven the tag (the project's
   * trust-the-checker thesis; see docs/ir.md). A checker type that maps to
   * the same union (unnarrowed use), to a SUB-union (partial narrowing —
   * unrepresentable without a re-tag), or to nothing (`never` in an
   * exhaustive default) leaves the expression union-typed. */
  /** Whether the checker type is the lib's `groups` object of a regex match result (a group that did not
   * participate is undefined whatever its string slot says). */
  function isMatchGroupsTsType(lowerer: Lowerer, t: ts.Type): boolean {
    const sym = lowerer.checker.getNonNullableType(t).getSymbol();
    return sym !== undefined && lowerer.checker.declarationsOf(sym).some((d) =>
      ts.isTypeLiteralNode(d) && ts.isPropertySignature(d.parent) && ts.isIdentifier(d.parent.name) && d.parent.name.text === "groups" &&
      lowerer.isStdlibFile(d.getSourceFile()));
  }

  /** A JavaScript `++`/`--` whose dyn result the checker calls a number: it is a BigInt for a BigInt operand. */
  export function jsIncDecOfDyn(node: ts.Node): boolean {
    return isJsSourceFile(node.getSourceFile()) && (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken);
  }

  /** Whether the checker narrowed this identifier's type below its declared type (a guard proved a kind). */
  function jsFlowNarrowed(lowerer: Lowerer, node: ts.Node): boolean {
    if (!ts.isIdentifier(node)) return false;
    const symbol = lowerer.resolveValueSymbol(node);
    if (!symbol) return false;
    const declared = lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(symbol));
    const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
    if (declared === null || narrowed === null) return true;
    if (typeEquals(declared, narrowed)) return false;
    // checkedJsdoc: a description that already names the narrowed kind (`number | undefined` after `x !== undefined`)
    // was narrowed by removing other arms, which proves nothing about the value; a typeof test over an untyped binding
    // still counts.
    if (checkedJsdocEnabled() && declared.kind === "union" && (lowerer.unions.get(declared.unionId)?.arms ?? []).some((arm) => typeEquals(arm, narrowed))) return false;
    return true;
  }

  /** Whether flow analysis proved the subclass at this read. It did not where the storage is wider than the declared
   * class (shared-type-params.ts, a parameter of an override that takes the base's), for a result, or where the
   * program's own type predicate says so. */
  function narrowingProved(lowerer: Lowerer, node: ts.Node, stored: IrType & { kind: "object" }): boolean {
    while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) node = node.expression;
    if (node.kind === ts.SyntaxKind.ThisKeyword) return true;
    const symbol = ts.isPropertyAccessExpression(node) ? lowerer.checker.getSymbolAtLocation(node.name) : ts.isIdentifier(node) ? lowerer.resolveValueSymbol(node) : undefined;
    if (!symbol || lowerer.narrowing.claimed(node)) return false;
    const declared = lowerer.mapTypeOf(lowerer.checker.getNonNullableType(lowerer.checker.getTypeOfSymbol(symbol)));
    return declared?.kind !== "object" || declared.className === stored.className || !lowerer.isSubclassOf(declared.className, stored.className);
  }

  export function maybeNarrow(lowerer: Lowerer, expr: IrExpr, node: ts.Node): IrExpr {
    // An exposed field read observed in place (absence/type test, console output): the stored union stays.
    if (lowerer.rawExposedReads.has(expr)) return expr;
    const held = tsUntyped() && expr.type.kind === "union" ? heldRead(lowerer, node) : null;
    if (held === "raw") return expr;
    // `isObject(value) ? … : String(value)`, with `obj is Object`: the checker says never, and a string arrives. The value stays.
    if (tsUntyped() && (expr.type.kind === "dyn" || expr.type.kind === "union" && lowerer.dynConvertible(expr.type)) && (lowerer.typeOf(node).flags & ts.TypeFlags.Never) !== 0) return lowerer.coerceToExpected(expr, DYN);
    const redeclared = tsUntyped() && ts.isPropertyAccessExpression(node) ? redeclaredRead(lowerer, node, expr) : null;
    if (redeclared) return redeclared;
    if (held === "checked") {
      const inner = lowerer.mapTypeOf(lowerer.typeOf(node)), from = (expr.type as IrType & { kind: "union" }).unionId;
      const extract = (value: IrExpr): IrExpr | null => checkedArmExtraction(lowerer, value, lowerer.armTag(from, inner!), inner!, (found) => staleReadMessage(node, found));
      if (inner && inner.kind !== "union" && lowerer.armTag(from, inner) >= 0) {
        if (isSafeToRepeat(expr)) return extract(expr) ?? expr;
        const local = lowerer.declareHiddenLocal("%heldRead", expr.type), result = extract(varRef(local.id, expr.type, expr.loc));
        if (result) return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: expr, loc: expr.loc }], result, type: result.type, loc: expr.loc };
      }
    }
    // A read of a match result's `groups` keeps its `string | undefined` slot: tsc's `string` is not a proof.
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && (expr.type.kind === "union" || expr.type.kind === "dyn") &&
        isMatchGroupsTsType(lowerer, lowerer.typeOf(node.expression))) return expr;
    if ((expr.type.kind === "union" || expr.type.kind === "dyn") &&
        isJsSourceFile(node.getSourceFile()) && ts.isPropertyAccessExpression(node)) {
      const symbol = lowerer.checker.getSymbolAtLocation(node.name);
      if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
          ts.isPropertyDeclaration(decl) && !decl.initializer && !decl.type &&
          isJsSourceFile(decl.getSourceFile()))) {
        // Inference describes later writes, not the initial undefined.
        // A use that requires the inferred type must validate the value.
        return expr.type.kind === "dyn" ? expr : lowerer.dynFromValue(expr, expr.loc);
      }
    }
    // A dyn read tsc narrowed to a SCALAR (a typeof test proved the kind):
    // bridge with a VALIDATED extraction — dynCheck, the checked-cast
    // machinery — rather than a trusted one. After the guard the check
    // never fires; a read smuggled past it throws a catchable TypeError
    // instead of misreading the payload (the dyn boundary's usual stance).
    // Object/array narrowings stay dyn-typed and keep their fences.
    if (expr.type.kind === "dyn") {
      // A setter-only accessor, or an Error name/message read that may reach
      // one, answers undefined (JS) whatever the declared string type says.
      // The consuming operation validates; the read must not.
      if (expr.kind === "call" && /^%error\.(name|message)\.read$/.test(expr.callee)) return expr;
      if (expr.kind === "seqExpr" && expr.result.kind === "dynFrom" && expr.result.setterOnlyRead) return expr;
      // An inferred JS member's storage may be deliberately wider than its
      // declaration (prototype-selected buffers, null-initialized scratch
      // objects). Extract at the consuming operation, not at the read.
      if (isJsSourceFile(node.getSourceFile()) && ts.isPropertyAccessExpression(node)) {
        const receiver = lowerer.mapTypeOf(lowerer.typeOf(node.expression));
        if (receiver?.kind === "object") {
          const info = lowerer.classes.get(receiver.className);
          if (info?.fields.get(node.name.text)?.kind === "dyn" || lowerer.findMethodOn(info ?? null, `get:${node.name.text}`)?.sig.ret.kind === "dyn") return expr;
        }
        if (receiver?.kind === "classval") {
          const info = lowerer.classes.get(receiver.className);
          if (info && hasRuntimeStatics(info)) return expr;
        }
      }
      if (isJsSourceFile(node.getSourceFile()) &&
          (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
        let receiver = node.expression;
        while (ts.isPropertyAccessExpression(receiver) || ts.isElementAccessExpression(receiver) || ts.isParenthesizedExpression(receiver)) {
          if (ts.isPropertyAccessExpression(receiver)) {
            const owner = lowerer.mapTypeOf(lowerer.typeOf(receiver.expression));
            if (owner?.kind === "object" && lowerer.classes.get(owner.className)?.fields.get(receiver.name.text)?.kind === "dyn") return expr;
          }
          receiver = receiver.expression;
        }
        if (receiver.kind === ts.SyntaxKind.ThisKeyword && lowerer.resolveThis()?.type.kind === "dyn") return expr;
        if (ts.isIdentifier(receiver)) {
          const stored = lowerer.peekLocal(receiver)?.type ?? lowerer.globalOf(receiver)?.type;
          if (stored?.kind === "dyn") return expr;
          const symbol = lowerer.resolveValueSymbol(receiver);
          const bound = symbol && lowerer.implicitParamTypes?.get(symbol);
          if (bound && lowerer.mapTypeOf(bound)?.kind === "dyn") return expr;
        }
      }
      if (isJsSourceFile(node.getSourceFile()) && ts.isIdentifier(node)) {
        const symbol = lowerer.resolveValueSymbol(node);
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) => ts.isParameter(decl) &&
            ts.isMethodDeclaration(decl.parent) && lowerer.checkedVirtualJsMethods.has(decl.parent))) return expr;
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
            ts.isParameter(decl) && ts.isConstructorDeclaration(decl.parent))) return expr;
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
            ts.isVariableDeclaration(decl) && jsBindingHasOpenWrites(lowerer, decl))) return expr;
        // Browser target: a JS variable whose writes disagree with its
        // declared type was widened to dyn storage (jsWritesAgree), and tsc's
        // narrowing by assignment filters through that declared type, so it
        // still calls the read a number after `x = window.event`. The stored
        // value is authoritative: the read stays dyn.
        if (browserTarget() && symbol && lowerer.checker.declarationsOf(symbol).some((decl) => {
          if (!ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return false;
          const declared = lowerer.mapTypeOf(lowerer.typeOf(decl.name));
          return declared !== null && declared.kind !== "dyn" && !lowerer.jsWritesAgree(decl.name, declared);
        })) return expr;
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
          ts.isParameter(decl) && decl.initializer && !decl.type &&
          !jsDocTagged(/@(?:param|type)\b/, decl.getSourceFile().text.slice(decl.parent?.pos ?? decl.pos, decl.getStart())))) return expr;
        // A JSDoc number parameter a call passes a maybe-BigInt was widened to dyn (paramShape): the read stays dyn.
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) =>
          ts.isParameter(decl) && !decl.dotDotDotToken && numberTaintFor(lowerer.checker).paramMaybe(decl))) return expr;
        if (symbol && lowerer.checker.declarationsOf(symbol).some((decl) => {
          if (!ts.isParameter(decl) || decl.type) return false;
          const fn = decl.parent;
          if (!ts.isFunctionExpression(fn) && !ts.isArrowFunction(fn)) return false;
          const assignment = fn.parent;
          return ts.isBinaryExpression(assignment) && assignment.right === fn &&
            ts.isPropertyAccessExpression(assignment.left) && assignment.left.name.text === "write" &&
            lowerer.isStdlibMember(assignment.left);
        })) return expr;
      }
      // Node's TTY declarations promise booleans/numbers even when a pipe
      // has no such property. Preserve the checked read for JS capability
      // probes instead of treating a declaration as a runtime type guard.
      if (isJsSourceFile(node.getSourceFile()) && ts.isPropertyAccessExpression(node) &&
          ["isTTY", "columns", "rows"].includes(node.name.text) && lowerer.isStdlibMember(node)) return expr;
      // A null-initialized JS field can later receive an object even when
      // checker flow calls its non-null branch never. The live checked
      // value remains authoritative; never is not a numeric guard.
      if (isJsSourceFile(node.getSourceFile()) && (lowerer.typeOf(node).flags & ts.TypeFlags.Never) !== 0) return expr;
      // A JS call the checker resolved only to Object.prototype's member
      // (`o.toString()`, `o.valueOf()`): the object may hold its own (an
      // expando or class method the checker cannot see), whose result is
      // whatever it returns. The declaration is no guard.
      if (isJsSourceFile(node.getSourceFile()) && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const symbol = lowerer.checker.getSymbolAtLocation(node.expression.name);
        const decls = symbol ? lowerer.checker.declarationsOf(symbol) : [];
        if (decls.length > 0 && lowerer.isStdlibSymbol(symbol!) && decls.every((decl) =>
            ts.isInterfaceDeclaration(decl.parent) && decl.parent.name.text === "Object")) return expr;
      }
      // SCRIPTC_JS_SPECULATIVE_TYPES=1: in JavaScript the checker's type of a dyn read is a description unless flow
      // analysis narrowed the binding's own type (a typeof or equality test); the consuming operation converts.
      const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
      // A call or a choice that can answer a missing element: the checker's type leaves undefined out.
      if (narrowed && lowerer.untypedMayMiss(node)) return expr;
      // A call, or a variable, that can answer something its inferred type leaves out (js-untyped-results.ts).
      if (narrowed && readsUntypedResult(lowerer.checker, node)) return expr;
      if (
        narrowed && !(jsTypeIsDescription(node) && !jsFlowNarrowed(lowerer, node)) && !jsIncDecOfDyn(node) &&
        (narrowed.kind === "f64" || narrowed.kind === "bool" || narrowed.kind === "string" || narrowed.kind === "bigint")
      ) {
        return { kind: "dynCheck", value: expr, type: narrowed, loc: expr.loc };
      }
      // An instanceof narrow retains the native view after validating its
      // exact element kind. Buffer also matches Uint8Array.
      if (narrowed?.kind === "bytes" || narrowed?.kind === "url") {
        return { kind: "dynCheck", value: expr, type: narrowed, loc: expr.loc };
      }
      // An `instanceof Error` narrow: the checked-dynamic tree's error encoding rebuilds a
      // fresh %Error (name/message/code from the marker object — a COPY,
      // the unknown boundary's stance; SEMANTICS.md 67), validated like
      // every dyn extraction.
      if (narrowed?.kind === "object" && narrowed.className === "%Error") {
        return { kind: "dynCheck", value: expr, type: narrowed, loc: expr.loc };
      }
      return expr;
    }
    // instanceof narrowing for classes: tsc types this USE as a subclass of
    // the IR value's class (only a dynamic instanceof test narrows a class
    // type), so the read bridges with an unchecked static downcast — the
    // same trust-the-checker contract as the union bridge below.
    if (expr.type.kind === "object") {
      const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
      if (
        narrowed?.kind === "object" &&
        narrowed.className !== expr.type.className &&
        lowerer.isSubclassOf(narrowed.className, expr.type.className)
      ) {
        if (!narrowingProved(lowerer, node, expr.type)) return checkedDowncast(lowerer, expr, narrowed);
        return { kind: "downcast", value: expr, type: narrowed, loc: expr.loc };
      }
      return expr;
    }
    if (expr.type.kind !== "union") return expr;
    // Represented fields and index values can include undefined even when
    // checker inference or lib.d.ts declares strings (RegExp captures).
    // Only a declaration that represents the optional arm can provide a
    // trustworthy flow narrowing; otherwise consumers must check it.
    if ((expr.kind === "recordGet" || expr.kind === "recordKeyGet") &&
        (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
      const receiver = lowerer.mapTypeOf(lowerer.typeOf(node.expression));
      const shape = receiver?.kind === "record" ? lowerer.shapes.get(receiver.shapeId) : undefined;
      const declared = expr.kind === "recordGet" ? shape?.fields.find((field) => field.name === expr.field)?.type : shape?.indexValue;
      if (lowerer.armTag(expr.type.unionId, UNDEFINED_T) >= 0 &&
          declared && !(declared.kind === "union" && lowerer.armTag(declared.unionId, UNDEFINED_T) >= 0)) return expr;
    }
    if (ts.isIdentifier(node)) {
      const symbol = lowerer.resolveValueSymbol(node);
      if (symbol && lowerer.unstableSwitchBindings.has(symbol)) return expr;
    }
    const narrowedTs = lowerer.typeOf(node);
    const narrowed = lowerer.mapTypeOf(narrowedTs);
    // `Array.isArray(u)` on a union with one readonly array/tuple arm: the
    // lib predicate narrows to `any[]`, either directly or intersected
    // with the original union. That checker type can map to the island's
    // array-of-handles, nothing, or a synthetic intersection record — but
    // the tag test proved the union's one array-valued arm, so bridge to it
    // with the same trusted unionNarrow the mapped case below builds.
    if (lowerer.checkerAnyArrayType(narrowedTs)) {
      const def = lowerer.unions.get(expr.type.unionId);
      const arrayTags = lowerer.arrayValueTags(expr.type.unionId);
      if (arrayTags.length === 1) {
        const arm = def!.arms[arrayTags[0]!]!;
        const checked = checkedStaleArm(lowerer, node, expr, arrayTags[0]!, arm);
        if (checked) return checked;
        return { kind: "unionNarrow", unionId: expr.type.unionId, tag: arrayTags[0]!, value: expr, type: arm, loc: expr.loc };
      }
    }
    // A checker type narrowed to a UNIT arm (the `=== undefined` branch)
    // also stays union-typed: a unit arm has no payload to extract, and
    // nothing useful reads such a value anyway. (Standalone undefined maps
    // to void and standalone null to nothing, so the isUnitType guard is
    // defensive.)
    if (narrowed?.kind === "union" && !isJsSourceFile(node.getSourceFile())) return checkedDowncast(lowerer, expr, narrowed);
    if (!narrowed || narrowed.kind === "union" || narrowed.kind === "void" || isUnitType(narrowed)) {
      return expr;
    }
    const tag = lowerer.armTag(expr.type.unionId, narrowed);
    if (tag < 0) {
      // The checker may refine fields inside a discriminated record too.
      // That creates a different mapped shape, but does not change the
      // stored payload layout. A required literal discriminator proves
      // which original arm to read; retain all of that arm's field types.
      const def = lowerer.unions.get(expr.type.unionId);
      if (narrowed.kind === "record" && def?.discriminant) {
        const property = lowerer.checker.getPropertyOfType(narrowedTs, def.discriminant.field);
        if (property && !(property.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor))) {
          const values = literalValues(lowerer.checker.getTypeOfSymbol(property));
          const arm = values && literalUnionArm(def, values, (id) => lowerer.shapes.get(id));
          if (arm) {
            const checked = checkedStaleArm(lowerer, node, expr, lowerer.armTag(expr.type.unionId, arm), arm);
            if (checked) return checked;
            return { kind: "unionNarrow", unionId: expr.type.unionId,
              tag: lowerer.armTag(expr.type.unionId, arm), value: expr, type: arm, loc: expr.loc };
          }
        }
      }
      // A base-class arm can narrow to a subclass after instanceof. The
      // payload retains its base-class tag even when the union also has
      // records or other classes. Require one unambiguous containing arm.
      const arms = lowerer.unions.get(expr.type.unionId)?.arms ?? [];
      const valueTag = narrowed.kind === "object"
        ? arms.findIndex((arm) => arm.kind === "object" && lowerer.isSubclassOf(narrowed.className, arm.className))
        : -1;
      const valueType = arms[valueTag];
      if (
        narrowed.kind === "object" && valueType?.kind === "object" &&
        arms.every((arm, i) => i === valueTag || arm.kind !== "object" || !lowerer.isSubclassOf(narrowed.className, arm.className)) &&
        lowerer.isSubclassOf(narrowed.className, valueType.className)
      ) {
        const arm: IrExpr = checkedStaleArm(lowerer, node, expr, valueTag, valueType, narrowed) ??
          { kind: "unionNarrow", unionId: expr.type.unionId, tag: valueTag, value: expr, type: valueType, loc: expr.loc };
        if (!narrowingProved(lowerer, node, valueType)) return checkedDowncast(lowerer, arm, narrowed);
        return { kind: "downcast", value: arm, type: narrowed, loc: expr.loc };
      }
      return expr;
    }
    const checked = checkedStaleArm(lowerer, node, expr, tag, narrowed);
    if (checked) return checked;
    return {
      kind: "unionNarrow",
      unionId: expr.type.unionId,
      tag,
      value: expr,
      type: narrowed,
      loc: expr.loc,
    };
  }

  /** The checked form of maybeNarrow's arm extraction for a narrowing the checker may hold past code that replaced the value (a call
   * clearing the property; see NarrowingStability). Every other arm throws the TypeError Node raises for the operation consuming the read
   * (`Cannot read properties of undefined (reading 'x')`, `o.f is not a function`), or the stranded-value TypeError where Node would carry
   * the value on. Null when the narrowing is provably current. `narrowed` is the checker's type when it refines the arm (a subclass view). */
  function checkedStaleArm(lowerer: Lowerer, node: ts.Node, value: IrExpr, tag: number, arm: IrType, narrowed: IrType = arm): IrExpr | null {
    if (value.type.kind !== "union" || tag < 0) return null;
    if (!lowerer.narrowing.untrusted(node, narrowed)) return null;
    const inPlace = checkedArmExtraction(lowerer, value, tag, arm, (found) => staleReadMessage(node, found));
    if (inPlace) return inPlace;
    const helper = lowerer.narrowedArmHelper(value.type.unionId, arm, value.loc);
    return helper ? { kind: "call", callee: helper, args: [value], type: arm, loc: value.loc } : null;
  }

  /** Node's TypeError for the operation consuming `node` when it holds a value of type `found`, or null where Node would not throw. */
  function staleReadMessage(node: ts.Node, found: IrType): string | null {
    let child: ts.Node = node;
    let parent = node.parent;
    while (ts.isParenthesizedExpression(parent)) {
      child = parent;
      parent = parent.parent;
    }
    if (ts.isCallExpression(parent) && parent.expression === child && !parent.questionDotToken) {
      return found.kind === "func" ? null : `${node.getText()} is not a function`;
    }
    const unit = found.kind === "undefinedT" ? "undefined" : found.kind === "nullT" ? "null" : null;
    if (unit === null) return null;
    if (!(ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) || parent.expression !== child || parent.questionDotToken) return null;
    let key: string | null = null;
    if (ts.isPropertyAccessExpression(parent)) key = parent.name.text;
    else if (ts.isStringLiteral(parent.argumentExpression)) key = parent.argumentExpression.text;
    else if (ts.isNumericLiteral(parent.argumentExpression)) key = String(Number(parent.argumentExpression.text));
    if (key === null) return null;
    const store = parent.parent;
    return ts.isBinaryExpression(store) && store.left === parent && store.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ? `Cannot set properties of ${unit} (setting '${key}')`
      : `Cannot read properties of ${unit} (reading '${key}')`;
  }

  /** The destination of `node` admits undefined: an `as`/`satisfies` target, a typed declaration or an assignment to a slot whose type includes it. */
  function admitsUndefinedHere(lowerer: Lowerer, node: ts.Expression): boolean {
    let child: ts.Node = node;
    let parent = node.parent;
    while (ts.isParenthesizedExpression(parent)) { child = parent; parent = parent.parent; }
    let target: ts.Type | undefined;
    if (ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent)) target = lowerer.typeOf(parent);
    else if (ts.isVariableDeclaration(parent) && parent.initializer === child && parent.type) target = lowerer.typeOf(parent.type);
    else if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && parent.right === child) target = lowerer.typeOf(parent.left);
    return target !== undefined && ts.constituentTypes(target).some((t) => (t.flags & ts.TypeFlags.Undefined) !== 0);
  }

  /** Whether `node` is an argument of a console method (which formats any value, undefined included). */
  function isConsoleArgument(lowerer: Lowerer, node: ts.Expression): boolean {
    let child: ts.Node = node;
    let parent = node.parent;
    while (ts.isParenthesizedExpression(parent)) { child = parent; parent = parent.parent; }
    if (!ts.isCallExpression(parent) || !parent.arguments.some((arg) => arg === child)) return false;
    const callee = parent.expression;
    return ts.isPropertyAccessExpression(callee) &&
      (lowerer.isStdlibGlobal(callee.expression, "console") || hostSuppliedGlobalName(lowerer, callee.expression) === "console");
  }

  /** A runtime-optional slot can be assigned while a truthy guard is in
   * force. TypeScript then types a direct member receiver as the plain arm,
   * even though an OOB-safe assignment may have restored undefined. Check
   * that hidden arm and throw the member-read TypeError Node would produce. */
  function runtimeOptionalReceiverRead(
    lowerer: Lowerer,
    expr: ts.Identifier,
    local: IrLocal,
    property: string | null,
    loc: SrcLoc,
  ): IrExpr {
    if (local.type.kind !== "union") {
      lowerer.runtimeOptionalLocals.delete(local);
      lowerer.runtimeOptionalStorageLocals.delete(local);
      return varRef(local.id, local.type, loc);
    }
    // A non-null/type assertion around the receiver carries the useful
    // checker narrowing on the wrapper rather than on the identifier token
    // itself (`gg!.day`). Follow only erased wrappers; the member/call node
    // still receives the checked extraction built below.
    let narrowedNode: ts.Expression = expr;
    while (
      (ts.isParenthesizedExpression(narrowedNode.parent) ||
        ts.isAssertionExpression(narrowedNode.parent) ||
        ts.isSatisfiesExpression(narrowedNode.parent) ||
        ts.isNonNullExpression(narrowedNode.parent)) &&
      narrowedNode.parent.expression === narrowedNode
    ) {
      narrowedNode = narrowedNode.parent;
    }
    let narrowed = lowerer.mapTypeOf(lowerer.typeOf(narrowedNode));
    // A view cast (`(cap as unknown as { f: T }).f`) asserts a type that is
    // no arm of the stored value: the capture's own narrowing is the type at
    // the reference, and the view read happens downstream (probeCastRead).
    if (narrowedNode !== expr && narrowed && !isUnitType(narrowed) && narrowed.kind !== "union") {
      const stored = lowerer.unions.get(local.type.unionId)?.arms ?? [];
      if (!stored.some((arm) => typeEquals(arm, narrowed!)) && lowerer.narrowedArmHelper(local.type.unionId, narrowed, loc) === null) {
        narrowed = lowerer.mapTypeOf(lowerer.typeOf(expr));
      }
    }
    if (!narrowed || isUnitType(narrowed)) {
      lowerer.unsupported("SC1090", expr, "a runtime-optional capture whose narrowed value type is not representable");
    }
    if (narrowed.kind === "union") {
      // The checker may keep the receiver at the storage union unchanged
      // (`string | undefined` on a JS `.match()` call). There is no
      // sub-union to re-tag: preserve the value for the downstream
      // nullable-receiver lowering, which performs the member-specific
      // checked extraction. Refusing here deferred the whole statement to
      // a runtime fence before that lowering could run.
      if (typeEquals(local.type, narrowed)) {
        return varRef(local.id, local.type, loc);
      }
      // A captured array element can itself be a union of records (for
      // example Circle | Square). The optional storage union has one extra
      // undefined arm; re-tag it to the checker-narrowed value union with a
      // checked trap for that arm, then let union property lowering inspect
      // the surviving record arms.
      // (The narrowed node: `emissive!` inside a callback, where the bare name's checker type still holds undefined.)
      const helper = lowerer.narrowedRetagHelper(narrowedNode, local.type.unionId, narrowed.unionId, loc);
      if (!helper) {
        lowerer.unsupported("SC1090", expr, "a runtime-optional capture whose narrowed union is not representable");
      }
      return { kind: "call", callee: helper, args: [varRef(local.id, local.type, loc)], type: narrowed, loc };
    }
    const undefTag = lowerer.armTag(local.type.unionId, UNDEFINED_T);
    const def = lowerer.unions.get(local.type.unionId);
    if (!def || undefTag < 0) throw new InternalCompilerError("runtime-optional local is missing its undefined arm");
    if (def.arms.length !== 2) {
      // The checker may narrow a runtime-optional capture to one arm of a
      // value union (`Circle | Square | undefined` -> `Circle`). The
      // two-arm fast path below cannot extract that arm safely: a later
      // array mutation can leave any of the stored tags in the slot. Use
      // the checked helper so every other arm, including undefined, remains
      // a catchable TypeError rather than an unchecked payload read.
      const helper = lowerer.narrowedArmHelper(local.type.unionId, narrowed, loc);
      // A subclass of an arm (`command instanceof Typed` over `Replace | Move | undefined`): the arm, then the downcast.
      const { kind, className } = narrowed as IrType & { kind: "object" };
      const base = helper || kind !== "object" ? undefined : def.arms.find((arm) => arm.kind === "object" && lowerer.isSubclassOf(className, arm.className));
      const baseHelper = base && lowerer.narrowedArmHelper(local.type.unionId, base, loc);
      if (base && baseHelper) return lowerer.maybeNarrow({ kind: "call", callee: baseHelper, args: [varRef(local.id, local.type, loc)], type: base, loc }, narrowedNode);
      if (!helper) {
        // An interface with a layout of its own over the classes a loop's list holds: the value as it is.
        if (tsUntyped() && lowerer.dynConvertible(local.type)) return lowerer.coerceToExpected(varRef(local.id, local.type, loc), DYN);
        lowerer.unsupported("SC1090", expr, "a direct read from a runtime-optional capture with multiple value arms");
      }
      return { kind: "call", callee: helper, args: [varRef(local.id, local.type, loc)], type: narrowed, loc };
    }
    // A predicate can strengthen a record's fields or narrow a base class
    // to a subclass without changing the slot's stored value arm. Extract
    // that actual arm first: record reads need its original field layout,
    // and class reads apply the ordinary downcast bridge afterward.
    const valueTag = undefTag === 0 ? 1 : 0;
    const valueType = def.arms[valueTag];
    if (!valueType || isUnitType(valueType)) {
      lowerer.unsupported("SC1090", expr, "a runtime-optional receiver without a representable value arm");
    }
    const message = property === null
      ? `${expr.text} is not a function`
      : `Cannot read properties of undefined (reading '${property}')`;
    return lowerer.maybeNarrow({
      kind: "ternary",
      cond: {
        kind: "unionIsTag",
        unionId: local.type.unionId,
        tag: undefTag,
        negated: false,
        value: varRef(local.id, local.type, loc),
        type: BOOL,
        loc,
      },
      then: nodeThrowExpr(
        1,
        "",
        message,
        valueType,
        loc,
      ),
      else_: {
        kind: "unionNarrow",
        unionId: local.type.unionId,
        tag: valueTag,
        value: varRef(local.id, local.type, loc),
        type: valueType,
        loc,
      },
      type: valueType,
      loc,
    }, narrowedNode);
  }

  type RuntimeOptionalUse =
    | { kind: "property"; access: ts.PropertyAccessExpression; optional: boolean; complex: boolean; comma: boolean }
    | { kind: "element"; access: ts.ElementAccessExpression; optional: boolean; complex: boolean; comma: boolean }
    | { kind: "call"; access: ts.CallExpression; optional: boolean; complex: boolean; comma: boolean };

  /** `g === undefined`, `g != null`, `typeof g`: the operand's PRESENCE is what
   * is asked, so a runtime-optional read must keep its tagged value rather than
   * extract the checker-narrowed arm (which would trap on the very absence being
   * probed). */
  function isPresenceProbe(expr: ts.Expression): boolean {
    let node: ts.Expression = expr;
    while (ts.isParenthesizedExpression(node.parent) || ts.isNonNullExpression(node.parent)) node = node.parent;
    const parent = node.parent;
    if (ts.isTypeOfExpression(parent)) return true;
    // A truthiness test reads presence too (`if (!create) create = await load()`): the checker's type says the
    // binding is set, the runtime-optional storage may still hold undefined, and the test must see it.
    if (ts.isPrefixUnaryExpression(parent) && parent.operator === ts.SyntaxKind.ExclamationToken) return true;
    if ((ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent) || ts.isConditionalExpression(parent)) &&
        (ts.isConditionalExpression(parent) ? parent.condition : parent.expression) === node) return true;
    if (!ts.isBinaryExpression(parent)) return false;
    const op = parent.operatorToken.kind;
    if (op !== ts.SyntaxKind.EqualsEqualsEqualsToken && op !== ts.SyntaxKind.ExclamationEqualsEqualsToken &&
        op !== ts.SyntaxKind.EqualsEqualsToken && op !== ts.SyntaxKind.ExclamationEqualsToken) return false;
    let other = parent.left === node ? parent.right : parent.left;
    while (ts.isParenthesizedExpression(other)) other = other.expression;
    return other.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(other) && other.text === "undefined") || ts.isVoidExpression(other);
  }

  /** Whether `receiver`, a conditional or logical expression around `expr`, has the value of `expr` whenever it reads it. */
  function isReceiverArm(expr: ts.Expression, receiver: ts.Expression): boolean {
    for (let node: ts.Node = expr; node !== receiver; node = node.parent!) {
      const parent = node.parent!;
      if (ts.isConditionalExpression(parent) ? parent.condition === node : ts.isBinaryExpression(parent) && parent.left === node) return false;
    }
    return true;
  }

  function runtimeOptionalUseOf(expr: ts.Expression): RuntimeOptionalUse | null {
    let receiver = expr;
    let complex = false;
    let comma = false;
    for (;;) {
      const parent = receiver.parent;
      if (
        (ts.isParenthesizedExpression(parent) || ts.isAssertionExpression(parent) ||
          ts.isSatisfiesExpression(parent) ||
          ts.isNonNullExpression(parent)) &&
        parent.expression === receiver
      ) {
        receiver = parent;
        continue;
      }
      if (
        ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.CommaToken && parent.right === receiver
      ) {
        comma = true;
        receiver = parent;
        continue;
      }
      if (
        (ts.isBinaryExpression(parent) &&
          (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
            parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
            parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) &&
          (parent.left === receiver || parent.right === receiver)) ||
        (ts.isConditionalExpression(parent) &&
          (parent.condition === receiver || parent.whenTrue === receiver || parent.whenFalse === receiver))
      ) {
        complex = true;
        receiver = parent;
        continue;
      }
      break;
    }
    const access = receiver.parent;
    if (ts.isPropertyAccessExpression(access) && access.expression === receiver) {
      return { kind: "property", access, optional: access.questionDotToken !== undefined, complex, comma };
    }
    if (ts.isElementAccessExpression(access) && access.expression === receiver) {
      return { kind: "element", access, optional: access.questionDotToken !== undefined, complex, comma };
    }
    if (ts.isCallExpression(access) && access.expression === receiver) {
      return { kind: "call", access, optional: access.questionDotToken !== undefined, complex, comma };
    }
    return null;
  }

  /** Object.keys/Object.entries require an object receiver, but their first
   * argument is not syntactically a member receiver. Recognize that one
   * standard-library position so a runtime-optional loop element can be
   * checked against the checker-narrowed record arm before builtin lowering. */
  function runtimeOptionalObjectWalkerArg(lowerer: Lowerer, expr: ts.Expression): boolean {
    let arg = expr;
    while (
      (ts.isParenthesizedExpression(arg.parent) ||
        ts.isAssertionExpression(arg.parent) ||
        ts.isSatisfiesExpression(arg.parent) ||
        ts.isNonNullExpression(arg.parent)) &&
      arg.parent.expression === arg
    ) {
      arg = arg.parent;
    }
    const call = arg.parent;
    if (!ts.isCallExpression(call) || call.arguments[0] !== arg || !ts.isPropertyAccessExpression(call.expression)) return false;
    const access = call.expression;
    return (access.name.text === "keys" || access.name.text === "entries") && lowerer.isStdlibMember(access);
  }

  function runtimeOptionalElementKey(expr: ts.Expression): string | null {
    if (ts.isStringLiteral(expr) || ts.isNumericLiteral(expr)) return expr.text;
    if (ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
    return null;
  }

  /** Whether `node!` is a returned value, an arrow function's body or a call/new argument whose destination type
   * (the return or parameter type) is `any` or `unknown` (as for `String(x!)`) or holds the null or undefined that
   * the union `inner` holds and the assertion would remove. Bindings and assignments are left out: the checker
   * narrows them to the asserted type for later reads. Ported from upstream scriptc b80666adb4. */
  function assertionDestinationHoldsNullish(lowerer: Lowerer, node: ts.NonNullExpression, inner: IrType & { kind: "union" }): boolean {
    const holdsNull = lowerer.armTag(inner.unionId, NULL_T) >= 0;
    const holdsUndefined = lowerer.armTag(inner.unionId, UNDEFINED_T) >= 0;
    if (!holdsNull && !holdsUndefined) return false;
    let outer: ts.Expression = node;
    // A conditional's branch has the conditional's destination (`return ok ? own[type]! : null` from a function
    // returning `T | null`, dom-stream's handlerOf): the value reaches the same return, argument or body.
    while (ts.isParenthesizedExpression(outer.parent) ||
      (ts.isConditionalExpression(outer.parent) && outer.parent.condition !== outer)) outer = outer.parent;
    const parent = outer.parent;
    if (tsUntyped() && isDoubtedLater(lowerer, outer)) return true;
    const destination =
      (ts.isReturnStatement(parent) && parent.expression === outer) ||
      (ts.isArrowFunction(parent) && parent.body === outer) ||
      ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && (parent.arguments ?? []).includes(outer) &&
        // Only the program's own functions: a library call (`decoder.decode(buf!)`) has a builtin lowering that does
        // not re-tag a union argument, so it keeps the checked narrowing (fork-only restriction).
        (calleeDeclaredInProgram(lowerer, parent) || "library"));
    if (!destination) return false;
    const contextual = lowerer.checker.getContextualType(outer);
    if (!contextual) return false;
    // A library call keeps the value only into an `any`/`unknown` parameter (`String(x!)`, `Number(x!)`): its builtin
    // lowering takes any value there, where a typed parameter (`decoder.decode(buf!)`) would need a re-tag.
    if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && !calleeDeclaredInProgram(lowerer, parent))
      return (contextual.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
    const nullish = ts.TypeFlags.Any | ts.TypeFlags.Unknown | (holdsNull ? ts.TypeFlags.Null : 0) | (holdsUndefined ? ts.TypeFlags.Undefined : 0);
    if ((contextual.flags & ts.TypeFlags.Union) === 0) return (contextual.flags & nullish) !== 0;
    return ts.constituentTypes(contextual).some((type) => (type.flags & nullish) !== 0);
  }

  function calleeDeclaredInProgram(lowerer: Lowerer, call: ts.CallExpression | ts.NewExpression): boolean {
    const sig = lowerer.checker.getResolvedSignature(call);
    const decl = sig ? lowerer.checker.signatureDeclaration(sig) : undefined;
    return decl !== undefined && !decl.getSourceFile().isDeclarationFile;
  }

  function runtimeOptionalAssertionErases(
    lowerer: Lowerer,
    expr: ts.Expression,
    inner: IrExpr,
    use: RuntimeOptionalUse | null,
  ): boolean {
    if (inner.type.kind !== "union" || !use?.optional || use.complex || lowerer.armTag(inner.type.unionId, UNDEFINED_T) < 0) return false;
    const target = lowerer.mapTypeOf(lowerer.typeOf(expr));
    return !!target && target.kind !== "union" && typeEquals(lowerer.stripUndefinedArm(inner.type), target);
  }

/** `v === undefined` / `v !== null` — the narrowing tests for unit-armed
   * unions. A union operand compared with a unit literal lowers to a
   * runtime TAG test (unionIsTag); afterwards tsc's control-flow narrowing
   * types the branches and reads bridge through maybeNarrow as usual. When
   * the checker already narrowed the non-literal side PAST the union
   * (`w = 5; if (w !== null)`), the comparison is statically decided and
   * folds to a bool literal — that drops only a side-effect-free read
   * (flow narrowing applies to references, never to calls), and soundness
   * is the same trust-the-checker bet unionNarrow already makes. Null when
   * neither side is a unit literal (not a unit comparison). */
  export function lowerUnitComparison(lowerer: Lowerer, left: IrExpr,
    right: IrExpr,
    negated: boolean,
    loc: SrcLoc,): IrExpr | null {
    const unit = left.kind === "unitLit" ? left : right.kind === "unitLit" ? right : null;
    if (!unit) return null;
    const other = unit === left ? right : left;
    if (other.kind === "unitLit") {
      // Two unit literals (`undefined === undefined`): statically decided.
      return { kind: "boolLit", value: (other.unit === unit.unit) !== negated, type: BOOL, loc };
    }
    if (other.type.kind === "union") {
      const tag = lowerer.armTag(other.type.unionId, unit.type);
      if (tag < 0) {
        // A union WITHOUT that unit arm: legal TS (`miss === null` on a
        // `number | undefined` — null/undefined guard comparisons are
        // permitted against nullable-adjacent types), and === never
        // coerces, so the answer is the constant `negated`. The literal
        // must NOT flow into the union representation (the unionEq
        // fallback would coerce it through the stranded-arm trap and
        // throw where Node answers false). JS still evaluates the
        // operand, so a non-droppable one (`xs.find(f) === null` — the
        // callback's effects are observable) rides one throwaway tag
        // test; droppable reads fold to the bare literal.
        const answer: IrExpr = { kind: "boolLit", value: negated, type: BOOL, loc };
        if (isSafeToDiscard(other)) return answer;
        const evalOnce: IrExpr = {
          kind: "unionIsTag", unionId: other.type.unionId, tag: 0, negated: false, value: other, type: BOOL, loc,
        };
        return { kind: "logical", op: negated ? "||" : "&&", left: evalOnce, right: answer, type: BOOL, loc };
      }
      return {
        kind: "unionIsTag",
        unionId: other.type.unionId,
        tag,
        negated,
        value: other,
        type: BOOL,
        loc,
      };
    }
    // A process.env read tsc narrowed past its union (an earlier write to
    // the same key): the environment is VOLATILE — `delete process.env.K`
    // undoes the write the narrowing rode on — so folding would bake a
    // stale answer. Compare the fresh read's union tag instead.
    const envRead = volatileEnvRead(other);
    if (envRead && envRead.type.kind === "union") {
      const tag = lowerer.armTag(envRead.type.unionId, unit.type);
      if (tag >= 0) {
        return { kind: "unionIsTag", unionId: envRead.type.unionId, tag, negated, value: envRead, type: BOOL, loc };
      }
    }
    // A VOID-typed operand (`foo() === undefined` where foo's declared
    // return is undefined/void — the mapping folds both to void): JS
    // yields undefined from such a call, so the compare is TRUE-when-equal
    // — the opposite of the never-holds-units fold below — and the IR has
    // no value (nor a sequence form to keep the call's effects). Fall
    // through to the caller's comparison fence instead of folding a lie.
    if (other.type.kind === "void") return null;
    // A number can hold JS's undefined when it came from an out-of-range
    // typed-array read: test the slot instead of folding.
    if ((other.type.kind === "f64" || (other.type.kind === "string" && undefinedSlots() && wasmGcLaneTarget() && stringSlotMayBeUndefined(other))) && unit.unit === "undefined" && (wasmGcLaneTarget() || llvmLaneTarget())) {
      const test: IrExpr = { kind: "libCall", fn: other.type.kind === "string" ? "str.isUndefined" : "num.isUndefined", args: [other], type: BOOL, loc };
      return negated ? { kind: "ternary", cond: test, then: { kind: "boolLit", value: false, type: BOOL, loc }, else_: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc } : test;
    }
    // Non-union operand: it can never hold undefined/null at runtime (the
    // checker narrowed it to a concrete arm), so `=== unit` is false and
    // `!== unit` is true. JavaScript still evaluates the operand
    // (decidedAfter).
    return decidedAfter(other, negated, loc);
  }

/** A comparison whose answer is decided statically, over an operand
   * JavaScript still evaluates (after upstream b46561eb48): `count() ===
   * undefined` calls `count`, `(x = f()) == null` assigns. The bare literal
   * when evaluating `other` is unobservable (a read of a binding, a field, a
   * literal), else `other` for its effects and then the literal. */
  /** Set while a comparison whose operands are both plain reads lowers (plainReadOperand): a read of a binding or of a
   * plain property, narrowed by the checker past the unit, has nothing to evaluate whatever IR its narrowing builds
   * (`v.x !== undefined && v.x !== null` over an optional field reads `v.x` through a narrowing helper the second time).
   * The answer rests on that narrowing, so the read is dropped with it, as upstream's decidedAfter does. */
  let decidedComparisonReadsOnly = false;
  function withDecidedOperands<T>(lowerer: Lowerer, expr: ts.BinaryExpression, lower: () => T): T {
    const outer = decidedComparisonReadsOnly;
    decidedComparisonReadsOnly = plainReadOperand(lowerer, expr.left) && plainReadOperand(lowerer, expr.right);
    try { return lower(); } finally { decidedComparisonReadsOnly = outer; }
  }
  /** A read whose evaluation is unobservable: a binding, `this`, a literal, or a plain (non-accessor) property of
   * such a read, through parentheses, `!` and type assertions. */
  function plainReadOperand(lowerer: Lowerer, node: ts.Expression): boolean {
    let e = node;
    while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e) || ts.isTypeAssertion(e)) e = e.expression;
    if (ts.isIdentifier(e) || e.kind === ts.SyntaxKind.ThisKeyword || e.kind === ts.SyntaxKind.NullKeyword ||
        e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || ts.isNumericLiteral(e) || ts.isStringLiteral(e)) return true;
    if (ts.isPropertyAccessExpression(e)) {
      const symbol = lowerer.checker.getSymbolAtLocation(e.name);
      if (!symbol || (symbol.flags & ts.SymbolFlags.Property) === 0 || (symbol.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) !== 0) return false;
      return plainReadOperand(lowerer, e.expression);
    }
    return false;
  }
  function decidedAfter(other: IrExpr, value: boolean, loc: SrcLoc): IrExpr {
    const answer: IrExpr = { kind: "boolLit", value, type: BOOL, loc };
    if (isSafeToDiscard(other) || decidedComparisonReadsOnly) return answer;
    return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: other, loc }], result: answer, type: BOOL, loc };
  }

/** The union-typed process.envGet read inside a checker-narrowed operand,
   * or null — the volatility escape above (and lowerLooseNullCompare's). */
  function volatileEnvRead(e: IrExpr): IrExpr | null {
    if (e.kind === "libCall" && e.fn === "process.envGet") return e;
    if (e.kind === "unionNarrow" && e.value.kind === "libCall" && e.value.fn === "process.envGet") {
      return e.value;
    }
    return null;
  }

/** `x == null` / `x != null` — JS's idiomatic null-OR-undefined test, the
   * ONE loose comparison with static semantics: `== null` matches exactly
   * null and undefined (0, "", and false do not). Requires a syntactic
   * null LITERAL on either side; the other operand's unit arms become a
   * runtime tag test — one `unionIsTag` when the union has a single unit
   * arm, a short-circuit pair over both tags otherwise (that shape re-emits
   * the operand, so only side-effect-free reads compose; anything else
   * keeps the fence). A unit-literal operand folds (null and undefined are
   * mutually loose-equal), and a non-nullable operand folds statically —
   * the same trust-the-checker bet as lowerUnitComparison. Null (fence)
   * when this isn't a null-literal comparison or the operand has no
   * lowering here (dyn/jsval/void). */
  function lowerLooseNullCompare(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc,): IrExpr | null {
    const negated = expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken;
    const unwrap = (e: ts.Expression): ts.Expression =>
      ts.isParenthesizedExpression(e) ? unwrap(e.expression) : e;
    const left = unwrap(expr.left);
    const right = unwrap(expr.right);
    // `== undefined` is `== null` (loose equality makes the units equal); the global `undefined` only.
    const isNull = (e: ts.Expression): boolean => e.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(e) && e.text === "undefined" && (lowerer.typeOf(e).flags & ts.TypeFlags.Undefined) !== 0);
    const leftIsNull = isNull(left);
    if (!leftIsNull && !isNull(right)) return null;
    const otherNode = leftIsNull ? right : left;
    // A keyed read compared with null (`prim.attributes?.JOINTS_0 != null`): a missing key reads undefined, even where
    // the checker types the read as present (an index signature), rather than the typed slot's trap.
    const other = lowerAbsenceProbe(lowerer, otherNode) ?? lowerer.lowerExpr(otherNode);
    if (isUnitType(other.type)) {
      // `null == null`, `undefined == null`: units are mutually loose-equal.
      return decidedAfter(other, !negated, loc);
    }
    if ((other.type.kind === "f64" || (other.type.kind === "string" && undefinedSlots() && wasmGcLaneTarget() && stringSlotMayBeUndefined(other))) && (wasmGcLaneTarget() || llvmLaneTarget())) {
      const test: IrExpr = { kind: "libCall", fn: other.type.kind === "string" ? "str.isUndefined" : "num.isUndefined", args: [other], type: BOOL, loc };
      return negated ? { kind: "ternary", cond: test, then: { kind: "boolLit", value: false, type: BOOL, loc }, else_: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc } : test;
    }
    if (other.type.kind === "dyn") {
      // `v != null` on unknown: one dyn kind test covers both units.
      return {
        kind: "dynTest",
        test: "nullish",
        ...(negated ? { negated: true as const } : {}),
        value: other,
        type: BOOL,
        loc,
      };
    }
    if (other.type.kind === "union") {
      const ut = other.type;
      const def = lowerer.unions.get(ut.unionId);
      if (!def) lowerer.badType(otherNode, lowerer.typeOf(otherNode));
      const tags = def.arms.flatMap((a, i) => (isUnitType(a) ? [i] : []));
      if (tags.length === 0) {
        // No unit arms: never null-ish (defensive — the fold below).
        return decidedAfter(other, negated, loc);
      }
      const isTag = (tag: number): IrExpr => ({
        kind: "unionIsTag", unionId: ut.unionId, tag, negated, value: other, type: BOOL, loc,
      });
      if (tags.length === 1) return isTag(tags[0]!);
      // Both null AND undefined arms: tag-in-set as a short-circuit pair
      // (De Morgan for `!=`). The operand IrExpr rides both tests, so the
      // backend emits it per test — restricted to re-emittable pure reads;
      // anything effectful gets its own actionable fence (the generic
      // SC1040 hint would wrongly suggest `== null` as the fix).
      // A computed operand is held once (evaluated exactly once, like JS) so both tag tests read the same value.
      if (!isSafeToRepeat(other)) {
        const held = lowerer.declareHiddenLocal("%nullishOperand", ut);
        const heldRef = (): IrExpr => varRef(held.id, ut, loc);
        const isHeldTag = (tag: number): IrExpr => ({ kind: "unionIsTag", unionId: ut.unionId, tag, negated, value: heldRef(), type: BOOL, loc });
        return {
          kind: "seqExpr",
          stmts: [{ kind: "varDecl", localId: held.id, init: other, loc }],
          result: { kind: "logical", op: negated ? "&&" : "||", left: isHeldTag(tags[0]!), right: isHeldTag(tags[1]!), type: BOOL, loc },
          type: BOOL,
          loc,
        };
      }
      return {
        kind: "logical",
        op: negated ? "&&" : "||",
        left: isTag(tags[0]!),
        right: isTag(tags[1]!),
        type: BOOL,
        loc,
      };
    }
    // A page value (a DOM node, a host handle): `v == null` is `v === null || v === undefined`; the page value enters the dyn
    // representation (nullish stays nullish) and the one nullish kind test covers both.
    if (other.type.kind === "jsval" && browserTarget() && nativeDyn()) {
      return {
        kind: "dynTest",
        test: "nullish",
        ...(negated ? { negated: true as const } : {}),
        value: { kind: "dynFromJsval", value: other, type: DYN, loc },
        type: BOOL,
        loc,
      };
    }
    if (other.type.kind === "jsval" || other.type.kind === "void") {
      return null; // no static tag to test — keep the fence
    }
    // The env-volatility escape (see lowerUnitComparison): a narrowed
    // process.env read compares its FRESH union tag instead of folding.
    const envRead = volatileEnvRead(other);
    if (envRead && envRead.type.kind === "union") {
      const def = lowerer.unions.get(envRead.type.unionId);
      const tag = def ? def.arms.findIndex((a) => isUnitType(a)) : -1;
      if (tag >= 0) {
        return { kind: "unionIsTag", unionId: envRead.type.unionId, tag, negated, value: envRead, type: BOOL, loc };
      }
    }
    // A non-nullable operand (tsc allows the comparison as a guard):
    // `== null` is statically false, `!= null` statically true; the operand
    // is still evaluated (decidedAfter).
    return decidedAfter(other, negated, loc);
  }


/** `a ?? b` — JS-exact nullish coalescing: ONLY null/undefined take the
   * default (0, "", and false do not), and the right side evaluates lazily.
   * On a unit-armed union left this is the `nullish` node (a runtime tag
   * test against the unit arms, docs/ir.md); the two lowered shapes follow
   * the checker's result type — pass-through (`(s: string | undefined) ??
   * t` with t also `string | undefined`) and narrowed (`s ?? "d"` → plain
   * string, the single non-unit arm). A left the checker types non-nullish
   * never takes the right side, so the whole expression folds to the left
   * value — dropping only the never-evaluated default, the same
   * trust-the-checker bet as lowerUnitComparison's static fold. Sub-union
   * results (several non-unit arms) and defaults that change the result
   * type are fenced with narrow-first hints. */
  export function lowerNullishCoalesce(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr {
    // `a ?? b ?? c` is a left-nested AST. Lower its spine bottom-up so
    // long dispatch chains do not retain a full expression/binary lowering
    // frame per operand in a native compiler. The pair lowering still
    // decides each result layout and preserves the lazy right operand.
    const parents: ts.BinaryExpression[] = [];
    let first = expr;
    while (
      ts.isBinaryExpression(first.left) &&
      first.left.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
      !lowerer.chainRecvByNode.has(first.left)
    ) {
      parents.push(first);
      first = first.left;
    }
    let result = lowerNullishPair(lowerer, first, first === expr ? loc : locOf(first),
      lowerAbsenceProbe(lowerer, first.left) ?? lowerer.lowerExpr(first.left));
    for (let i = parents.length - 1; i >= 0; i--) {
      const parent = parents[i]!;
      result = lowerNullishPair(lowerer, parent, parent === expr ? loc : locOf(parent), result);
    }
    return result;
  }

/** Undefined slots: whether a `string`-typed value may hold JavaScript's undefined (the null string). A slot may (a
 * local, a field, an element, a call's result); a library call's string result never does, except `str.undefined`
 * itself (`err.stack !== undefined` keeps its fold, and needs no read of the stack on the engine lane). */
function stringSlotMayBeUndefined(e: IrExpr): boolean {
  return e.kind !== "libCall" || e.fn === "str.undefined";
}

/** Whether `expr`'s value is itself the left operand of an enclosing `??` (through parentheses). */
function isNullishTestedOperand(expr: ts.Expression): boolean {
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  return ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && parent.left === node;
}

const isPrimitiveArm = (t: IrType): boolean => t.kind === "f64" || t.kind === "string" || t.kind === "bool";

function lowerNullishPair(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc, left: IrExpr): IrExpr {
    // Browser target: a number slot may hold JS's undefined (an undefined
    // typed-array read), which `??` replaces.
    if ((wasmGcLaneTarget() || llvmLaneTarget()) && left.type.kind === "f64") {
      const tmp = lowerer.declareHiddenLocal("%nullishNum", F64);
      const ref = (): IrExpr => ({ kind: "varRef", localId: tmp.id, type: F64, loc });
      const right = lowerSkippableOperand(lowerer, expr.right, left.type);
      const both = right.type.kind === "f64" ? F64 : DYN;
      const pick: IrExpr = { kind: "ternary", cond: { kind: "libCall", fn: "num.isUndefined", args: [ref()], type: BOOL, loc },
        then: lowerer.coerceToExpected(right, both), else_: lowerer.coerceToExpected(ref(), both), type: both, loc };
      return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: tmp.id, init: left, loc }], result: pick, type: both, loc };
    }
    // Undefined slots: a string slot may hold undefined too (the null string).
    if (undefinedSlots() && wasmGcLaneTarget() && left.type.kind === "string") {
      const tmp = lowerer.declareHiddenLocal("%nullishStr", STRING);
      const ref = (): IrExpr => ({ kind: "varRef", localId: tmp.id, type: STRING, loc });
      const right = lowerSkippableOperand(lowerer, expr.right, left.type);
      const both = right.type.kind === "string" ? STRING : DYN;
      const pick: IrExpr = { kind: "ternary", cond: { kind: "libCall", fn: "str.isUndefined", args: [ref()], type: BOOL, loc },
        then: lowerer.coerceToExpected(right, both), else_: lowerer.coerceToExpected(ref(), both), type: both, loc };
      return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: tmp.id, init: left, loc }], result: pick, type: both, loc };
    }
    if (left.type.kind === "dyn") {
      // `a ?? b` on a CHECKED-DYNAMIC left: the deciding test is the
      // runtime kind (scr_dyn_is_nullish — UNDEF/NULL take the default;
      // a wrapped island value routes to the engine's test, defensively:
      // the wrap constructor scalar-normalizes engine null/undefined
      // away). Both sides live in the checked-dynamic tree — the right converts through
      // the usual boundary and evaluates lazily in its branch; a default
      // with no dyn representation keeps the fence.
      const right = lowerer.coerceToExpected(lowerSkippableOperand(lowerer, expr.right, left.type), DYN);
      if (right.type.kind !== "dyn") {
        lowerer.unsupported("SC1100", expr, "nullish coalescing on 'unknown' values against defaults with no dynamic representation");
      }
      return { kind: "nullish", left, right, type: DYN, loc };
    }
    if (left.type.kind === "jsval") {
      // `a ?? b` on an ISLAND value: the engine's own nullish test — the
      // left evaluates once, the right runs lazily in its branch and
      // marshals in (the emitter's jsval nullish arm).
      const right = lowerer.jsvalIn(lowerSkippableOperand(lowerer, expr.right, left.type), expr.right);
      return { kind: "nullish", left, right, type: JSVAL, loc };
    }
    // A left that is always nullish (`void 0 ?? ns`: esbuild's spelling of `ns.default ?? ns` for a namespace with no
    // default export): the right operand is the value, after the left runs for its effects.
    if (isUnitType(left.type)) {
      const right = lowerer.lowerExpr(expr.right);
      return left.kind === "unitLit" ? right : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: left, loc }], result: right, type: right.type, loc };
    }
    if (left.type.kind !== "union") return left;
    const def = lowerer.unions.get(left.type.unionId);
    if (!def) lowerer.badType(expr.left, lowerer.typeOf(expr.left));
    if (!def.arms.some(isUnitType)) return left;
    // `found ?? xs[0] ?? null` (an inner pair the outer `??` tests again): the checker types `xs[0]` as present, but
    // an out-of-range read is JS's undefined, which the outer default must still see. When the right operand's own
    // read (a keyed or element read, absence kept) has exactly the left's union, the pair keeps that union instead of
    // narrowing the read to the present type (which would throw on the missing element).
    if (isNullishTestedOperand(expr)) {
      const probe = lowerAbsenceProbe(lowerer, expr.right);
      if (probe !== null && probe.type.kind === "union" && typeEquals(probe.type, left.type)) {
        return { kind: "nullish", left, right: probe, type: left.type, loc };
      }
    }
    const rest = def.arms.filter((a) => !isUnitType(a));
    // `optionalMap ?? new Map()` carries its element contract on the left;
    // the empty fallback may use it without constructing a Map<any, any>
    // arm that has no first-class union representation.
    const fresh = rest.length === 1 ? lowerer.emptyCollectionFor(expr.right, rest[0]!) : null;
    if (fresh) return { kind: "nullish", left, right: fresh, type: fresh.type, loc };
    let type = lowerer.irTypeOf(expr);
    // A keyed read the checker types as present (`rec[k]?.[j]`, `rec[k]`
    // under a `?.`) lowered to an undefined-armed union: the default is the
    // checker's `null`/`undefined` literal, which the checker's present-only
    // result type cannot hold, so the result takes the arms of both sides.
    // The same holds for several present arms (`rec[k] ?? null` over a record of a discriminated union): the checker
    // types the whole `??` as the left's present union, without the default's unit.
    const presentArms = type.kind === "union" ? lowerer.unions.get(type.unionId)?.arms : undefined;
    const isPresentUnion = rest.length > 1 && !!presentArms && presentArms.length === rest.length &&
      presentArms.every((arm) => rest.some((r) => typeEquals(arm, r)));
    if ((rest.length === 1 && typeEquals(type, rest[0]!) && !isUnitType(type)) || isPresentUnion) {
      let right: ts.Expression = expr.right;
      while (ts.isParenthesizedExpression(right)) right = right.expression;
      if (right.kind === ts.SyntaxKind.NullKeyword) {
        type = { kind: "union", unionId: lowerer.unions.transform(def, [...rest, NULL_T]) };
      } else if (isPresentUnion && ((ts.isIdentifier(right) && right.text === "undefined") || ts.isVoidExpression(right))) {
        type = { kind: "union", unionId: lowerer.unions.transform(def, [...rest, UNDEFINED_T]) };
      }
    }
    if (type.kind === "dyn" && lowerer.dynConvertible(left.type)) {
      return { kind: "nullish", left: lowerer.coerceToExpected(left, DYN),
        right: lowerSkippableOperand(lowerer, expr.right, DYN, () => lowerer.lowerExprExpecting(expr.right, DYN)), type: DYN, loc };
    }
    // `nums[i] ?? "none"`: the checker types the read as present, so the whole expression as the element type, but a
    // missing element takes a default of another primitive type. The result holds either side.
    if (rest.length === 1 && typeEquals(type, rest[0]!) && isPrimitiveArm(type)) {
      const rightT = lowerer.irTypeOf(expr.right);
      if (isPrimitiveArm(rightT) && !typeEquals(rightT, type)) {
        const joined: IrType = { kind: "union", unionId: lowerer.unions.intern(sortArms([type, rightT])) };
        const right = lowerSkippableOperand(lowerer, expr.right, rightT, () => lowerer.lowerExprExpecting(expr.right, rightT));
        const leftUnion = left.type;
        if (typeEquals(right.type, rightT)) {
          return nullishBranches(lowerer, left, leftUnion, def.arms, joined, loc,
            () => lowerer.coerceToExpected(right, joined),
            (stable) => lowerer.coerceToExpected({ kind: "unionNarrow", unionId: leftUnion.unionId, tag: lowerer.armTag(leftUnion.unionId, type), value: stable, type, loc }, joined));
        }
      }
    }
    if (typeEquals(type, left.type) || (rest.length === 1 && typeEquals(type, rest[0]!))) {
      const right = lowerSkippableOperand(lowerer, expr.right, type, () => lowerer.lowerExprExpecting(expr.right, type));
      return { kind: "nullish", left, right, type, loc };
    }
    if (type.kind !== "union" && rest.length > 1 && rest.some((arm) => typeEquals(arm, type))) {
      const helper = lowerer.narrowedArmHelper(left.type.unionId, type, loc);
      if (helper !== null) {
        return nullishBranches(lowerer, left, left.type, def.arms, type, loc,
          () => lowerSkippableOperand(lowerer, expr.right, type, () => lowerer.lowerExprExpecting(expr.right, type)),
          (stable) => ({ kind: "call", callee: helper, args: [stable], type, loc }));
      }
    }
    // A function default whose own signature the checker chose for the whole
    // expression (`makePacker() ?? packDefault`, packDefault declaring an extra
    // optional parameter): the result keeps the left's signature and the
    // default adapts to it (its surplus optional parameters receive undefined).
    if (rest.length === 1 && rest[0]!.kind === "func" && type.kind === "func") {
      const leftFn = rest[0]!;
      const right = lowerSkippableOperand(lowerer, expr.right, leftFn, () => lowerer.lowerExprExpecting(expr.right, leftFn));
      if (typeEquals(right.type, leftFn)) return { kind: "nullish", left, right, type: leftFn, loc };
    }
    // A default may change the union or widen its records. Test the
    // original tag before coercing: converting the whole left first can
    // lose nullish arms, and evaluating the default eagerly loses laziness.
    if (type.kind === "union") {
      const retag = lowerer.unionRetagHelper(left.type.unionId, type.unionId, loc) ??
        lowerer.narrowedRetagHelper(expr.left, left.type.unionId, type.unionId, loc);
      if (retag !== null) {
        // Narrowing may exclude a record/class arm while storage retains
        // it. The checked retag traps that impossible arm, but only AFTER
        // the original nullish test: null/undefined must reach the lazy
        // default even when neither is representable in the result.
        return nullishBranches(lowerer, left, left.type, def.arms, type, loc,
          () => lowerSkippableOperand(lowerer, expr.right, type, () => lowerer.lowerExprExpecting(expr.right, type)),
          (stable) => ({ kind: "call", callee: retag, args: [stable], type, loc }));
      }
    }
    // One present arm whose record the result type holds at another layout (a
    // record carrying slots for optional fields of a wider type, against the
    // narrower declared type the whole expression has): the present arm
    // converts to the result type after the nullish test, the default
    // evaluates lazily at the result type.
    // A tuple with a list for its default (`rgbToHex(tint ?? [1, 1, 1])`) does so where the result is only read: a
    // ReadonlyArray is expected there. Elsewhere the list would be a copy whose writes the tuple never sees.
    const readOnlyList = type.kind === "array" && rest[0]?.kind === "record" && lowerer.shapes.get(rest[0].shapeId)?.tuple === true &&
      lowerer.checker.getContextualType(expr)?.getSymbol()?.name === "ReadonlyArray";
    if (rest.length === 1 && (type.kind === "record" || readOnlyList) && rest[0]!.kind === "record") {
      const leftUnionId = left.type.unionId;
      const armTag = lowerer.armTag(leftUnionId, rest[0]!);
      const probe = lowerer.coerceToExpected({ kind: "unionNarrow", unionId: leftUnionId, tag: armTag, value: left, type: rest[0]!, loc }, type);
      if (typeEquals(probe.type, type)) {
        return nullishBranches(lowerer, left, left.type, def.arms, type, loc,
          () => lowerSkippableOperand(lowerer, expr.right, type, () => lowerer.lowerExprExpecting(expr.right, type)),
          (stable) => lowerer.coerceToExpected({ kind: "unionNarrow", unionId: leftUnionId, tag: armTag, value: stable, type: rest[0]!, loc }, type));
      }
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      rest.length !== 1
        ? `'??' on '${lowerer.fmt(left.type)}' (the non-nullish result is a sub-union; check a discriminant field first)`
        : `'??' where the default changes the result type (left is '${lowerer.fmt(left.type)}' but the whole expression is '${lowerer.fmt(type)}' — give both sides one type)`,
    );
  }

/** An object spread's `(rec[key] ?? { a, b })` where the checker types the keyed read as present, so the whole `??` as the
 * stored record, while the default lacks one of its required fields (the literal sets it after the spread). The value is
 * either record: a union of the two layouts, which the spread copies arm by arm. Null for every other shape. */
export function lowerNullishEitherRecord(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) return null;
  let right = expr.right;
  while (ts.isParenthesizedExpression(right)) right = right.expression;
  if (!ts.isObjectLiteralExpression(right)) return null;
  const whole = lowerer.mapTypeOf(lowerer.typeOf(expr)), other = lowerer.mapTypeOf(lowerer.typeOf(right));
  if (whole?.kind !== "record" || other?.kind !== "record" || lowerer.coercibleValue(other, whole)) return null;
  const left = lowerAbsenceProbe(lowerer, expr.left);
  if (left?.type.kind !== "union") return null;
  const leftType = left.type, arms = lowerer.unions.get(leftType.unionId)?.arms ?? [];
  const rest = arms.filter((arm) => !isUnitType(arm));
  if (rest.length !== 1 || rest.length === arms.length || !typeEquals(rest[0]!, whole)) return null;
  const loc = locOf(expr), joined: IrType = { kind: "union", unionId: lowerer.unions.intern(sortArms([whole, other])) };
  return nullishBranches(lowerer, left, leftType, arms, joined, loc,
    () => lowerer.coerceToExpected(lowerer.lowerExprExpecting(right, other), joined),
    (stable) => lowerer.coerceToExpected({ kind: "unionNarrow", unionId: leftType.unionId, tag: lowerer.armTag(leftType.unionId, whole), value: stable, type: whole, loc }, joined));
}

/** Test the original storage before projecting its present value. Both
 * branches are lazy, and an effectful receiver is evaluated exactly once.
 * Keeping the original tags matters when the checker has removed an arm
 * or the default changes the union's layout. */
function nullishBranches(
  lowerer: Lowerer,
  left: IrExpr,
  leftType: IrType & { kind: "union" },
  arms: readonly IrType[],
  type: IrType,
  loc: SrcLoc,
  absent: () => IrExpr,
  present: (stable: IrExpr) => IrExpr,
): IrExpr {
  const stmts: IrStmt[] = [];
  let stable = left;
  if (!isSafeToRepeat(left)) {
    const local = lowerer.declareHiddenLocal("%nullish", leftType);
    stmts.push({ kind: "varDecl", localId: local.id, init: left, loc });
    stable = varRef(local.id, leftType, loc);
  }
  const unitTags = arms.flatMap((arm, tag) => isUnitType(arm) ? [tag] : []);
  let test: IrExpr | null = null;
  for (const tag of unitTags) {
    const part: IrExpr = { kind: "unionIsTag", unionId: leftType.unionId, tag, negated: false, value: stable, type: BOOL, loc };
    test = test === null ? part : { kind: "logical", op: "||", left: test, right: part, type: BOOL, loc };
  }
  if (test === null) throw new InternalCompilerError("nullish branch requires an absent arm");
  const result: IrExpr = { kind: "ternary", cond: test, then: absent(), else_: present(stable), type, loc };
  return stmts.length === 0 ? result : { kind: "seqExpr", stmts, result, type, loc };
}


/** A CONDITION-position expression: the result is consumed as a bool
   * only, so `&&`/`||` descend recursively over ToBoolean'd operands —
   * JS-exact (`ToBoolean(a && b)` ≡ `ToBoolean(a) && ToBoolean(b)`), still
   * short-circuiting, and mixed operand kinds that have no VALUE
   * representation (`u && flag` — a union and a bool) test fine here. */
  export function lowerCondition(lowerer: Lowerer, expr: ts.Expression): IrExpr {
    let e: ts.Expression = expr;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isPropertyAccessExpression(e)) {
      const presence = lowerPromiseThenPresence(
        lowerer,
        e,
        { kind: "boolLit", value: true, type: BOOL, loc: locOf(e) },
      );
      if (presence !== null) return presence;
    }
    const held = ts.isPropertyAccessExpression(e) || ts.isIdentifier(e) ? rawUntypedRead(lowerer, e) : null;
    if (held) return lowerer.ensureBool(held, expr);
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) {
        const isAnd = op === ts.SyntaxKind.AmpersandAmpersandToken;
        const left = lowerer.lowerCondition(e.left);
        if (left.kind === "boolLit" && left.value !== isAnd) return left;
        // The right operand evaluates only when the left already answered
        // (true for &&, false for ||) — aliased-typeof narrows the left
        // PROVES under that polarity hold while it lowers (`type ===
        // 'string' && val.length > 0`, the ms entry shape).
        const runtimeOptionalLocal = isAnd ? runtimeOptionalLocalOf(lowerer, e.left) : null;
        // The right operand may never run: in JavaScript one with no static lowering fences at its own evaluation
        // (lowerSkippableOperand), as it does in value position.
        const right = lowerSkippableOperand(lowerer, e.right, BOOL, () => lowerer.narrowingAliases(aliasTypeofNarrows(lowerer, e.left, isAnd), () => {
          if (runtimeOptionalLocal === null) return lowerer.lowerCondition(e.right);
          lowerer.runtimeOptionalLocals.delete(lowerer.runtimeOptionalRootOf(runtimeOptionalLocal));
          try {
            return lowerer.lowerCondition(e.right);
          } finally {
            lowerer.runtimeOptionalLocals.add(lowerer.runtimeOptionalRootOf(runtimeOptionalLocal));
          }
        }));
        if (left.kind === "boolLit") return right;
        return {
          kind: "logical",
          op: isAnd ? "&&" : "||",
          left,
          right,
          type: BOOL,
          loc: locOf(expr),
        };
      }
    }
    const probe = lowerAbsenceProbe(lowerer, expr);
    // A safe element read tested for truthiness (`if (mask[i])`): the plain number read, which past the end is NaN or
    // the undefined NaN, falsy as undefined is; no union box per test.
    const read = probe ? tryLowerNumberComparedRead(lowerer, probe, locOf(expr)) : null;
    const value = read ?? probe ?? lowerer.lowerExpr(expr);
    return lowerer.ensureBool(value, expr);
  }

function lowerPromiseThenPresence(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression,
  result: IrExpr,
): IrExpr | null {
  if (access.name.text !== "then") return null;
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
  const promiseType = mapped?.kind === "promise"
    ? mapped
    : mapped?.kind === "union"
      ? (() => {
          const arms = lowerer.unions.get(mapped.unionId)?.arms ?? [];
          const promises = arms.filter((arm): boolean => arm.kind === "promise");
          const promise = promises[0];
          return promises.length === 1 && promise?.kind === "promise" && arms.every((arm) => arm.kind === "promise" || isUnitType(arm))
            ? promise
            : null;
        })()
      : null;
  if (promiseType === null) return null;
  let receiver = lowerer.lowerExpr(access.expression);
  if (receiver.type.kind === "union" && access.questionDotToken) {
    const arms = lowerer.unions.get(receiver.type.unionId)?.arms ?? [];
    if (arms.every((arm) => arm.kind === "promise" || isUnitType(arm))) {
      return nullishBranches(lowerer, receiver, receiver.type, arms, result.type, locOf(access),
        () => result.type.kind === "bool"
          ? { kind: "boolLit", value: false, type: BOOL, loc: result.loc }
          : { kind: "strLit", value: "undefined", type: STRING, loc: result.loc },
        () => result);
    }
  }
  if (receiver.type.kind === "union") {
    const optional = lowerer.runtimeOptionalPropertyReceiver(access.expression, receiver, promiseType, access.name.text);
    if (optional !== null) receiver = optional;
    else {
      const helper = lowerer.narrowedArmHelper(receiver.type.unionId, promiseType, receiver.loc);
      if (helper === null) return null;
      receiver = { kind: "call", callee: helper, args: [receiver], type: promiseType, loc: receiver.loc };
    }
  }
  if (receiver.type.kind === "dyn") {
    // A specialized JS parameter can retain checked storage while JSDoc
    // describes a promise. Probe its actual value, preserving nullish
    // guards and own-property reads on ordinary thenable objects.
    const loc = locOf(access);
    const local = lowerer.declareHiddenLocal("%thenReceiver", DYN);
    const stable = varRef(local.id, DYN, loc);
    const member: IrExpr = {
      kind: "dynKeyGet", value: stable,
      key: { kind: "strLit", value: "then", type: STRING, loc },
      ...(access.questionDotToken ? { optional: true as const } : {}), type: DYN, loc,
    };
    const other: IrExpr = result.type.kind === "bool"
      ? { kind: "dynTest", test: "truthy", value: member, type: BOOL, loc }
      : { kind: "libCall", fn: "dyn.typeof", args: [member], type: STRING, loc };
    return {
      kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: receiver, loc }],
      result: {
        kind: "ternary", cond: { kind: "dynTest", test: "promise", value: stable, type: BOOL, loc },
        then: result, else_: other, type: result.type, loc,
      }, type: result.type, loc,
    };
  }
  if (receiver.type.kind !== "promise") return null;
  if (isSafeToDiscard(receiver)) return result;
  return {
    kind: "seqExpr",
    stmts: [{ kind: "exprStmt", expr: receiver, loc: receiver.loc }],
    result,
    type: result.type,
    loc: result.loc,
  };
}

  function runtimeOptionalLocalOf(lowerer: Lowerer, node: ts.Expression): IrLocal | null {
    let expr = node;
    while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
    if (!ts.isIdentifier(expr)) return null;
    const local = lowerer.resolveLocal(expr);
    return local && lowerer.runtimeOptionalLocals.has(lowerer.runtimeOptionalRootOf(local)) ? local : null;
  }

  export function runtimeOptionalTrueIds(lowerer: Lowerer, node: ts.Expression): IrLocal[] {
    return runtimeOptionalGuardIds(lowerer, node, true);
  }

  /** Presence proved by one outcome of a boolean guard. Negation flips
   * the outcome; all operands of a true AND or false OR have that outcome.
   * Assignments invalidate a syntactic proof even when checker types hide
   * the undefined produced by an out-of-bounds read. */
  export function runtimeOptionalGuardIds(lowerer: Lowerer, node: ts.Expression, truthy: boolean | null): IrLocal[] {
    const candidates: IrLocal[] = [];
    const collect = (expr: ts.Expression, outcome: boolean | null): void => {
      if (ts.isParenthesizedExpression(expr)) return collect(expr.expression, outcome);
      if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
        return collect(expr.operand, outcome === null ? null : !outcome);
      }
      if (ts.isBinaryExpression(expr) &&
          (outcome === true && expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
           outcome === false && expr.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
        collect(expr.left, outcome);
        collect(expr.right, outcome);
      } else if (ts.isPropertyAccessExpression(expr) && !expr.questionDotToken) {
        // A completed ordinary member read checked its receiver even if
        // the property's value was falsy. Optional chains make no such
        // promise, and calls/captures retain their separate checked ABI.
        const local = runtimeOptionalLocalOf(lowerer, expr.expression);
        if (local !== null) candidates.push(local);
        else if (ts.isPropertyAccessExpression(expr.expression)) collect(expr.expression, outcome);
      } else if (ts.isBinaryExpression(expr) &&
          expr.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken &&
          expr.operatorToken.kind !== ts.SyntaxKind.BarBarToken &&
          expr.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) {
        // Both operands of a comparison/arithmetic operator are evaluated.
        // Only member reads prove presence; bare identifiers need truth.
        const member = (operand: ts.Expression): void => {
          while (ts.isParenthesizedExpression(operand)) operand = operand.expression;
          if (ts.isPropertyAccessExpression(operand)) collect(operand, outcome);
        };
        member(expr.left);
        member(expr.right);
        const op = expr.operatorToken.kind;
        const equal = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken;
        const unequal = op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken;
        if ((equal && outcome === false) || (unequal && outcome === true)) {
          const present = (value: ts.Expression, unit: ts.Expression): void => {
            while (ts.isParenthesizedExpression(unit)) unit = unit.expression;
            const excludesUndefined = ts.isIdentifier(unit) && unit.text === "undefined" &&
              (lowerer.typeOf(unit).flags & ts.TypeFlags.Undefined) !== 0 ||
              unit.kind === ts.SyntaxKind.NullKeyword &&
              (op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken);
            if (excludesUndefined) {
              const local = runtimeOptionalLocalOf(lowerer, value);
              if (local !== null) candidates.push(local);
            }
          };
          present(expr.left, expr.right);
          present(expr.right, expr.left);
        }
      } else if (outcome) {
        const local = runtimeOptionalLocalOf(lowerer, expr);
        if (local !== null) candidates.push(local);
      }
    };
    collect(node, truthy);
    if (candidates.length === 0) return candidates;
    const assigned = new Set<IrLocal>();
    const visit = (part: ts.Node): void => {
      if (ts.isFunctionLike(part)) return;
      let target: ts.Node | null = null;
      if (ts.isBinaryExpression(part) && part.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          part.operatorToken.kind <= ts.SyntaxKind.LastAssignment) target = part.left;
      if ((ts.isPrefixUnaryExpression(part) || ts.isPostfixUnaryExpression(part)) &&
          (part.operator === ts.SyntaxKind.PlusPlusToken || part.operator === ts.SyntaxKind.MinusMinusToken)) target = part.operand;
      if (target !== null) {
        // Destructuring assignments can contain several identifiers.
        const mark = (name: ts.Node): void => {
          if (ts.isIdentifier(name)) {
            const local = lowerer.resolveLocal(name);
            if (local) assigned.add(lowerer.runtimeOptionalRootOf(local));
          }
          ts.forEachChild(name, mark);
        };
        mark(target);
      }
      ts.forEachChild(part, visit);
    };
    visit(node);
    return candidates.filter((local) => !assigned.has(lowerer.runtimeOptionalRootOf(local)));
  }

  export function withRuntimeOptionalNarrowed<T>(lowerer: Lowerer, locals: readonly IrLocal[], fn: () => T): T {
    if (locals.length === 0) return fn();
    for (const local of locals) lowerer.runtimeOptionalLocals.delete(lowerer.runtimeOptionalRootOf(local));
    try {
      return fn();
    } finally {
      for (const local of locals) lowerer.runtimeOptionalLocals.add(lowerer.runtimeOptionalRootOf(local));
    }
  }

/** JS ToBoolean: bool passes through; f64/string get a `toBool` wrapper
   * (falsy: 0, -0, NaN, ""); unions get the same wrapper answered by a
   * per-union interned helper (unit arms falsy; scalar/string arms by
   * value; ref arms always truthy). Anything else (void) cannot be
   * tested. */
  export function ensureBool(lowerer: Lowerer, e: IrExpr, node: ts.Expression): IrExpr {
    if (e.type.kind === "bool") return e;
    // JavaScript: a call returning nothing, tested (Vue's isDirty, `refreshComputed(dep.computed) || ...` in an `if`; a
    // minified namespace, `!function (t) {...}(P || (P = {}))`), runs for its effect and is undefined, so false.
    if (e.type.kind === "void" && isJsSourceFile(node.getSourceFile())) {
      return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: e, loc: e.loc }], result: { kind: "boolLit", value: false, type: BOOL, loc: e.loc }, type: BOOL, loc: e.loc };
    }
    if (e.type.kind === "f64" || e.type.kind === "string") {
      return { kind: "toBool", operand: e, type: BOOL, loc: e.loc };
    }
    if (e.type.kind === "bigint") {
      return { kind: "libCall", fn: "bigint.truthy", args: [e], type: BOOL, loc: e.loc };
    }
    if (e.type.kind === "dyn") {
      // ToBoolean over the checked-dynamic tree (`if (pkg)` on a JSON.parse result): every
      // dyn kind has a JS-exact answer — the truthy dynTest reads the kind
      // tag (plus the scalar payload for number/string).
      return { kind: "dynTest", test: "truthy", value: e, type: BOOL, loc: e.loc };
    }
    if (e.type.kind === "jsval") {
      // ToBoolean of an island value — the engine answers (never throws).
      return { kind: "jsOp", op: "truthy", args: [e], type: BOOL, loc: e.loc };
    }
    if (e.type.kind === "union") {
      // A binding whose every arm is null/undefined (a defaulted parameter this instantiation only ever receives nullish): ToBoolean is
      // constantly false, and the taken-when-truthy code is dead - fold it so a dead branch is never lowered.
      if ((e.kind === "varRef" || e.kind === "fieldGet") && lowerer.unions.get(e.type.unionId)?.arms.every((a) => isUnitType(a))) {
        return { kind: "boolLit", value: false, type: BOOL, loc: e.loc };
      }
      lowerer.requireTruthyUnion(e.type.unionId, node);
      return { kind: "toBool", operand: e, type: BOOL, loc: e.loc };
    }
    if (REF_TRUTHY_KINDS.has(e.type.kind)) {
      // JS objects are ALWAYS truthy ([] and {} included) — the operand
      // still evaluates (side effects), the test is constant.
      return { kind: "toBool", operand: e, type: BOOL, loc: e.loc };
    }
    // Bare unit values (undefined/null literals, the capability-probe
    // reads that answer them): ToBoolean is constantly false. Units have
    // no effectful producers, so folding the read away loses nothing.
    if (isUnitType(e.type)) {
      return { kind: "boolLit", value: false, type: BOOL, loc: e.loc };
    }
    lowerer.badType(node, lowerer.typeOf(node));
  }

/** Truthiness needs a ToBoolean per arm: dyn/caught arms have none (a
   * dynamic ToBoolean over the checked-dynamic tree / the snapshot box) — fence those
   * unions; every other arm kind is answerable (units false, scalars and
   * strings by value, refs true, jsval by the engine). */
  export function requireTruthyUnion(lowerer: Lowerer, unionId: string, node: ts.Expression): void {
    const def = lowerer.unions.get(unionId);
    if (def && def.arms.every((a) => a.kind !== "dyn" && a.kind !== "caught")) return;
    lowerer.unsupported(
      "SC1090",
      node,
      `union-typed conditions with 'unknown' arms (${NARROW_FIRST})`,
    );
  }

/** Strict equality needs a per-arm comparison: units, scalars, strings,
   * and ref kinds (pointer identity) all have one; dyn/caught arms have no
   * static equality and jsval arms would need the engine's `===` — those
   * unions keep the narrow-first fence. */
  export function eqComparableUnion(lowerer: Lowerer, unionId: string): boolean {
    const def = lowerer.unions.get(unionId);
    return (
      !!def &&
      def.arms.every((a) => a.kind !== "dyn" && a.kind !== "caught" && a.kind !== "jsval")
    );
  }

/** Property access on a string or array receiver: `.length` lowers to the
   * matching intrinsic; a bare method reference (`const f = s.slice` — a
   * function value) is rejected with a specific message. Returns null for
   * other receivers (the generic property-access rejection applies). Both
   * the receiver type AND the ambient-file provenance of the member are
   * verified — the name alone proves nothing. */
  export function lowerIntrinsicProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    for (const name of ["String", "Number", "Boolean", "BigInt"] as ("String" | "Number" | "Boolean" | "BigInt")[]) {
      if (!lowerer.chainBlocked(expr) && lowerer.isStdlibGlobal(expr, name)) {
        return pageIdentityGlobal(lowerer, expr, name, locOf(expr)) ?? primitiveCtorClosure(lowerer, name, locOf(expr), isJsSourceFile(expr.getSourceFile()));
      }
    }
    if (browserTarget() && !lowerer.chainBlocked(expr) && lowerer.stdlibGlobalMember(expr, "Error") === "prepareStackTrace")
      return { kind: "libCall", fn: "error.prepareStackTraceGet", args: [], type: DYN, loc: locOf(expr) };
    // `Reflect.construct` / `.apply` / ... read as a value in a browser JavaScript source: a member of the Reflect value.
    if (browserTarget() && nativeDyn() && isJsSourceFile(expr.getSourceFile()) && !lowerer.chainBlocked(expr) && lowerer.stdlibGlobalMember(expr, "Reflect") !== null &&
        ["construct", "apply", "has", "get", "set", "getPrototypeOf", "defineProperty"].includes(expr.name.text)) {
      return { kind: "dynKeyGet", value: lowerer.lowerReflectValue(locOf(expr)), key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr) }, type: DYN, loc: locOf(expr) };
    }
    if (lowerer.stdlibGlobalMember(expr, "Reflect") === "ownKeys") {
      const value = lowerer.lowerNativeCallableValue({
        fn: "dyn.ownKeys", params: [DYN], result: DYN, valueParams: [{ mode: "required", type: DYN }],
      }, "Reflect.ownKeys", locOf(expr))!;
      return { kind: "dynFrom", value, fnName: "ownKeys", type: DYN, loc: locOf(expr) };
    }
    if (lowerer.chainBlocked(expr)) return null;
    const builtinPrototype = builtinPrototypeMethod(lowerer, expr);
    if (builtinPrototype) return { kind: "libCall", fn: "dyn.builtinMethod", args: [
      { kind: "strLit", value: builtinPrototype, type: STRING, loc: locOf(expr) },
      { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) },
    ], type: DYN, loc: locOf(expr) };
    if (ts.isPropertyAccessExpression(expr.expression) &&
        lowerer.stdlibGlobalMember(expr.expression, "Array") === "prototype") {
      return { kind: "dynKeyGet", value: { kind: "libCall", fn: "dyn.arrayPrototype", args: [], type: DYN, loc: locOf(expr.expression) },
        key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) }, type: DYN, loc: locOf(expr) };
    }
    if (expr.name.text === "apply" && ts.isPropertyAccessExpression(expr.expression) &&
        lowerer.stdlibGlobalMember(expr.expression, "Function") === "prototype")
      return { kind: "libCall", fn: "dyn.functionApply", args: [], type: DYN, loc: locOf(expr) };
    // Browser JavaScript: Function.prototype is the page's own, like Object.prototype and Array.prototype:
    // feature detection reads its members (lodash's baseIsNative: Function.prototype.toString).
    if (lowerer.stdlibGlobalMember(expr, "Function") === "prototype" && pageIdentityGlobal(lowerer, expr, "Function", locOf(expr))) {
      const ctor = lowerer.coerceToExpected(pageIdentityGlobal(lowerer, expr, "Function", locOf(expr.expression))!, DYN);
      return { kind: "dynKeyGet", value: ctor, key: { kind: "strLit", value: "prototype", type: STRING, loc: locOf(expr.name) }, type: DYN, loc: locOf(expr) };
    }
    if (lowerer.stdlibGlobalMember(expr, "Array") === "prototype")
      return { kind: "libCall", fn: "dyn.arrayPrototype", args: [], type: DYN, loc: locOf(expr) };
    if (lowerer.stdlibGlobalMember(expr, "Object") === "prototype")
      return { kind: "libCall", fn: "dyn.objectPrototype", args: [], type: DYN, loc: locOf(expr) };
    if (lowerer.stdlibGlobalMember(expr, "Array") === "isArray") return lowerArrayIsArrayValue(lowerer, locOf(expr));
    if (lowerer.stdlibGlobalMember(expr, "Array") === "from") return lowerArrayFromValue(lowerer, locOf(expr));
    if (hostHandlesEnabled() && lowerer.stdlibGlobalMember(expr, "Array") === "of") return lowerArrayOfValue(lowerer, locOf(expr));
    const stringMember = lowerer.stdlibGlobalMember(expr, "String");
    if (stringMember === "fromCharCode" || stringMember === "fromCodePoint") return lowerStringCodesValue(lowerer, stringMember, locOf(expr));
    const numberMember = lowerer.stdlibGlobalMember(expr, "Number");
    if (numberMember === "parseInt" || numberMember === "parseFloat") return lowerNumberParserValue(lowerer, numberMember, locOf(expr));
    if (lowerer.stdlibGlobalMember(expr, "Buffer") === "isBuffer") return lowerCheckedPredicateValue(lowerer, "Buffer.isBuffer", "buffer", locOf(expr));
    if (lowerer.stdlibGlobalMember(expr, "Date") === "now") return lowerer.lowerNativeCallableValue({
      fn: "date.now", params: [], result: F64, valueParams: [],
    }, "Date.now", locOf(expr));
    if (stdlibGlobalNameOf(lowerer, expr.expression) === "Object") {
      if (expr.name.text === "assign") return lowerObjectAssignValue(lowerer, locOf(expr));
      // Native dyn: Object.is taken as a value (React's `objectIs`) is a
      // compiled closure over SameValue, not the page's function: each call
      // stays in Wasm instead of converting both operands for the host.
      if (expr.name.text === "is" && browserTarget() && nativeDyn()) return { kind: "libCall", fn: "dyn.builtinFunction", args: [
        { kind: "strLit", value: "Object", type: STRING, loc: locOf(expr.expression) },
        { kind: "strLit", value: "is", type: STRING, loc: locOf(expr.name) },
      ], type: DYN, loc: locOf(expr) };
      const fn = own(OBJECT_CALLABLE_VALUES, expr.name.text);
      if (fn) return lowerer.lowerNativeCallableValue(fn, `Object.${expr.name.text}`, locOf(expr));
    }
    // A never-tainted JS receiver type lowered checked-dynamic
    // (neverTaintedJsType — `cmd.length` on `const cmd = ['pwd', []]`):
    // stand down so the dyn keyed read below the chain answers, instead
    // of an array libCall over a dyn receiver hitting the boundary fence.
    let kind = neverTaintedJsType(lowerer, expr.expression, lowerer.typeOf(expr.expression))
      ? undefined
      : lowerer.mapTypeOf(lowerer.typeOf(expr.expression))?.kind;
    // A checker-`any[]` receiver (the readonly-array Array.isArray quirk)
    // whose VALUE lowers to a real static array (maybeNarrow's isArray
    // bridge): `.length` and friends ride the array path on the lowered
    // value (re-lowering is pure IR construction).
    if (kind === undefined && lowerer.checkerAnyArray(expr.expression)) {
      const probe = lowerer.lowerExpr(expr.expression);
      if (probe.type.kind === "array") kind = "array";
    }
    if (kind !== "string" && kind !== "array" && kind !== "map" && kind !== "set" && kind !== "f64" && kind !== "date" && kind !== "regex" && kind !== "url" && kind !== "searchParams" && kind !== "stats" && kind !== "spawnRes" && kind !== "child" && kind !== "bytes" && kind !== "symbol") {
      return null;
    }
    // child receivers also admit the user's own child-shaped interface
    // members (the NgrokChildProcess duck rule — see isChildSurfaceMember).
    // The EMPTY tuple `[]` rides the array REPRESENTATION (type-mapper.ts), but
    // its `length` member is the tuple's own synthesized property, not
    // Array.prototype's — provenance alone would refuse it. It reads the
    // runtime length (always 0) through the array intrinsic like any other
    // array; non-empty tuples never reach here (they map to records and
    // fold their arity constant on the record path).
    const tupleLengthOnArray =
      kind === "array" &&
      expr.name.text === "length" &&
      lowerer.checker.isTupleType(lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(expr.expression)));
    if (kind === "child" ? !isChildSurfaceMember(lowerer, expr) : !tupleLengthOnArray && !lowerer.isStdlibMember(expr)) return null;
    const name = expr.name.text;
    if (kind === "array" && name === "constructor" && isJsSourceFile(expr.getSourceFile())) {
      const receiver = lowerer.lowerExpr(expr.expression);
      if (receiver.type.kind === "dyn") return { kind: "dynKeyGet", value: receiver,
        key: { kind: "strLit", value: name, type: STRING, loc: locOf(expr) }, type: DYN, loc: locOf(expr) };
      const result: IrExpr = { kind: "libCall", fn: "dyn.arrayConstructor", args: [], type: DYN, loc: locOf(expr) };
      return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: receiver, loc: locOf(expr) }], result, type: DYN, loc: locOf(expr) };
    }
    const strictReceiver = (expected: IrType, pre?: IrExpr): IrExpr => {
      const value = pre ?? lowerer.lowerExpr(expr.expression);
      if (value.type.kind === "dyn") {
        if (isJsSourceFile(expr.getSourceFile()) && name === "length") return value;
        return lowerer.coerceInto(expr.expression, value, expected);
      }
      return lowerer.runtimeOptionalPropertyReceiver(expr.expression, value, expected, name) ?? value;
    };
    if (kind === "child") {
      const loc = locOf(expr);
      // The lifecycle reads, Node's exact shapes (SEMANTICS.md pins the
      // matrix): pid is `number | undefined` (undefined = spawn failure),
      // exitCode `number | null` (null while running and after a signal
      // death; -errno once a spawn failure settled), killed the
      // sent-a-signal flag. The unions build type-directedly in the
      // backend (the spawnRes.status pattern); a checker-narrowed read
      // extracts through maybeNarrow like any union member.
      if (name === "pid") {
        const receiver = lowerer.lowerExpr(expr.expression);
        const type: IrType = { kind: "union", unionId: lowerer.unions.intern([F64, UNDEFINED_T]) };
        return { kind: "libCall", fn: "child.pid", args: [receiver], type, loc };
      }
      if (name === "exitCode") {
        const receiver = lowerer.lowerExpr(expr.expression);
        const type: IrType = { kind: "union", unionId: lowerer.unions.intern([F64, NULL_T]) };
        return { kind: "libCall", fn: "child.exitCode", args: [receiver], type, loc };
      }
      if (name === "killed") {
        const receiver = lowerer.lowerExpr(expr.expression);
        return { kind: "libCall", fn: "child.killed", args: [receiver], type: BOOL, loc };
      }
      if (name === "on" || name === "once" || name === "kill" || name === "unref") {
        lowerer.unsupported("SC1090", expr, `child methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `ChildProcess.${name}`,
        expr,
        "on/once(\"exit\" | \"close\" | \"error\", cb), pid, exitCode, killed, kill(signal?), and unref() are the supported ChildProcess members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "spawnRes") {
      // The spawnSync-result reads. status is the interned `number | null`
      // union (null = signal death or spawn failure); stdout/stderr are
      // the captured utf8 strings — under @types/node WITHOUT the
      // {encoding: "utf8"} options argument the checker types them Buffer,
      // which is re-fenced here (the call site already said so).
      const loc = locOf(expr);
      if (name === "status") {
        // Always the interned `number | null` union; a checker-NARROWED
        // read (`missing.status === null ? ... : ${missing.status}`)
        // bridges through maybeNarrow like any union read.
        const receiver = lowerer.lowerExpr(expr.expression);
        const type: IrType = { kind: "union", unionId: lowerer.unions.intern([F64, NULL_T]) };
        const read: IrExpr = { kind: "libCall", fn: "spawnRes.status", args: [receiver], type, loc };
        return lowerer.maybeNarrow(read, expr);
      }
      if (name === "stdout" || name === "stderr") {
        if (lowerer.mapTypeOf(lowerer.typeOf(expr))?.kind !== "string") {
          lowerer.noLowering(
            `spawnSync's ${name} without the "utf8" encoding`,
            expr,
            'Buffer captures are not representable — call spawnSync(cmd, args, { encoding: "utf8" }) so the outputs are strings',
          );
        }
        const receiver = lowerer.lowerExpr(expr.expression);
        const fn = name === "stdout" ? "spawnRes.stdout" : "spawnRes.stderr";
        return { kind: "libCall", fn, args: [receiver], type: STRING, loc };
      }
      if (name === "error") {
        // Node's spawn-failure carrier: `Error | undefined` — a fresh
        // %Error ("spawnSync <file> ENOENT", `code` stamped) when the
        // spawn itself failed, the undefined arm otherwise. The libCall
        // always carries the interned union (the declared `error?: Error`),
        // and a checker-NARROWED read (`if (r.error) r.error.message`)
        // bridges through maybeNarrow like any union read.
        const receiver = lowerer.lowerExpr(expr.expression);
        const type = lowerer.withUndefinedArmOf({ kind: "object", className: "%Error" });
        if (!type) lowerer.badType(expr, lowerer.typeOf(expr));
        const read: IrExpr = { kind: "libCall", fn: "spawnRes.error", args: [receiver], type, loc };
        return lowerer.maybeNarrow(read, expr);
      }
      lowerer.noLowering(
        `SpawnSyncReturns.${name}`,
        expr,
        "status, stdout, stderr, and error are the supported spawnSync-result members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "stats") {
      if (name === "size") {
        const receiver = lowerer.lowerExpr(expr.expression);
        const loc = locOf(expr);
        // A checked-dynamic value TypeScript types as Stats: its own field.
        if (receiver.type.kind === "dyn") {
          const read: IrExpr = { kind: "dynKeyGet", key: { kind: "strLit", value: name, type: STRING, loc }, value: receiver, type: DYN, loc };
          return { kind: "dynCheck", value: read, type: F64, loc };
        }
        return { kind: "libCall", fn: "stats.size", args: [receiver], type: F64, loc };
      }
      if (name === "isFile" || name === "isDirectory") {
        lowerer.unsupported("SC1090", expr, `Stats methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `Stats.${name}`,
        expr,
        "isFile(), isDirectory(), isSymbolicLink(), dev, ino, size, blocks, nlink, atimeMs, mtimeMs, and ctimeMs are the supported Stats members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "date") {
      const methods = new Set([
        "getTime", "valueOf", "toISOString",
        "getFullYear", "getUTCFullYear", "getMonth", "getUTCMonth",
        "getDate", "getUTCDate", "getDay", "getUTCDay", "getHours",
        "getUTCHours", "getMinutes", "getUTCMinutes", "getSeconds",
        "getUTCSeconds", "getMilliseconds", "getUTCMilliseconds",
        "getTimezoneOffset",
      ]);
      if (methods.has(name)) {
        lowerer.unsupported("SC1090", expr, `Date methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `Date.prototype.${name}`,
        expr,
        "getTime(), valueOf(), toISOString(), the local/UTC calendar getters, and getTimezoneOffset() are supported; Date setters and locale/string formatters have no lowering",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "symbol") {
      const loc = locOf(expr);
      // `.description`: the checker's `string | undefined` — undefined
      // exactly for the description-less Symbol()/Symbol(undefined) forms
      // (Symbol("") answers the EMPTY STRING arm, like Node). The interned
      // union builds in the backend from the runtime's +1-or-NULL answer
      // (the child.stdout pattern); a checker-narrowed read extracts
      // through maybeNarrow like any union member.
      if (name === "description") {
        const receiver = lowerer.coerceToExpected(lowerer.lowerExpr(expr.expression), SYMBOL_T);
        const type: IrType = { kind: "union", unionId: lowerer.unions.intern([STRING, UNDEFINED_T]) };
        return { kind: "libCall", fn: "sym.desc", args: [receiver], type, loc };
      }
      if (name === "toString" || name === "valueOf") {
        lowerer.unsupported("SC1090", expr, `symbol methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `Symbol.prototype.${name}`,
        expr,
        "description and toString() are the supported symbol members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "url") {
      // The supported URL getters. Everything else the lib declares
      // (searchParams, setters-as-reads, ...) fences with the
      // member-qualified name and the supported list. `host` is the WHATWG
      // serialization: lowercased hostname, `:port` appended exactly when
      // a non-default port is present (scr_url_host — Node-exact,
      // opaque-path URLs answer ""); `hostname` is the stored port-less
      // host field verbatim, including IPv6 brackets.
      if (name === "protocol" || name === "origin" || name === "username" || name === "password" || name === "pathname" || name === "href" || name === "host" || name === "hostname" || name === "port" || name === "search" || name === "hash") {
        const receiver = lowerer.lowerExpr(expr.expression);
        const fn =
          name === "protocol"
            ? "url.protocol"
            : name === "origin"
              ? "url.origin"
              : name === "username"
                ? "url.username"
                : name === "password"
                  ? "url.password"
                  : name === "pathname"
                    ? "url.pathname"
              : name === "host"
                ? "url.host"
                : name === "hostname"
                  ? "url.hostname"
                  : name === "port"
                    ? "url.port"
                  : name === "search"
                    ? "url.search"
                    : name === "hash"
                      ? "url.hash"
                    : "url.href";
        return { kind: "libCall", fn, args: [receiver], type: STRING, loc: locOf(expr) };
      }
      // `u.searchParams`: the LIVE cached view (one identity per URL —
      // mutations through it re-serialize into the URL's query, so href
      // reflects immediately; Node's binding exactly).
      if (name === "searchParams") {
        const receiver = lowerer.lowerExpr(expr.expression);
        return { kind: "libCall", fn: "url.searchParams", args: [receiver], type: SEARCH_PARAMS_T, loc: locOf(expr) };
      }
      if (name === "toString" || name === "toJSON") {
        lowerer.unsupported("SC1090", expr, `URL methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `URL.${name}`,
        expr,
        "protocol, origin, username, password, pathname, href, host, hostname, port, search, hash, searchParams, and toString() are the supported URL members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "searchParams") {
      const SEARCH_PARAMS_METHODS = new Set(["get", "getAll", "set", "append", "delete", "has", "sort", "toString", "forEach", "keys", "values", "entries"]);
      // The one data property; every method lowers at its CALL
      // (lowerSearchParamsMethodCall) — bare method references fence.
      if (name === "size") {
        const receiver = lowerer.lowerExpr(expr.expression);
        return { kind: "libCall", fn: "sp.size", args: [receiver], type: F64, loc: locOf(expr) };
      }
      if (SEARCH_PARAMS_METHODS.has(name)) {
        lowerer.unsupported("SC1090", expr, `URLSearchParams methods as values (call '${name}' directly)`);
      }
      lowerer.noLowering(
        `URLSearchParams.${name}`,
        expr,
        "get, getAll, set, append, delete, has, sort, size, toString(), forEach, and for-of iteration are the supported URLSearchParams members",
        lowerer.checker.getSymbolAtLocation(expr.name),
      );
    }
    if (kind === "regex") {
      if (name === "lastIndex") {
        return { kind: "regexIntrinsic", method: "lastIndex", receiver: strictReceiver({ kind: "regex" }), args: [], type: F64, loc: locOf(expr) };
      }
      if (name === "source" || name === "flags") {
        const receiver = strictReceiver({ kind: "regex" });
        return { kind: "regexIntrinsic", method: name, receiver, args: [], type: STRING, loc: locOf(expr) };
      }
      if (name === "test") {
        lowerer.unsupported("SC1090", expr, "regex methods as values (call 'test' directly)");
      }
      return null;
    }
    if (kind === "f64") {
      // The only ambient members on numbers are island-backed methods; a
      // bare reference has no value form regardless of --dynamic.
      if (own(ISLAND_SURFACE.number, name) !== undefined) {
        lowerer.unsupported("SC1090", expr, `number methods as values (call '${name}' directly)`);
      }
      return null;
    }
    if (kind === "bytes") {
      const loc = locOf(expr);
      if (name === "constructor") {
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        const receiver = expected?.kind === "bytes" ? strictReceiver(expected) : lowerer.lowerExpr(expr.expression);
        return { kind: "dynKeyGet", value: lowerer.coerceInto(expr.expression, receiver, DYN),
          key: { kind: "strLit", value: name, type: STRING, loc }, type: DYN, loc };
      }
      if (name === "length" || name === "byteLength") {
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        let receiver = expected?.kind === "bytes"
          ? strictReceiver(expected)
          : lowerer.lowerExpr(expr.expression);
        if (receiver.type.kind === "dyn") return { kind: "dynCheck", value: { kind: "dynKeyGet", value: receiver,
          key: { kind: "strLit", value: name, type: STRING, loc: locOf(expr) }, type: DYN, loc: locOf(expr) }, type: F64, loc: locOf(expr) };
        if (receiver.type.kind === "union" && lowerer.armTag(receiver.type.unionId, UNDEFINED_T) >= 0) {
          const present = lowerer.stripUndefinedArm(receiver.type);
          const helper = present.kind === "bytes"
            ? lowerer.narrowedArmHelper(receiver.type.unionId, present, locOf(expr.expression))
            : null;
          receiver = helper
            ? { kind: "call", callee: helper, args: [receiver], type: present, loc: locOf(expr.expression) }
            : lowerer.maybeNarrow(receiver, expr.expression);
        }
        // An island handle behind a typed-array .d.ts surface: the engine
        // property read, exiting at the declared number type (the array
        // .length rule). Chain-handled reads stay jsval.
        if (receiver.type.kind === "jsval") {
          const read: IrExpr = { kind: "jsOp", op: "getProp", name, args: [receiver], type: JSVAL, loc };
          if (expr.questionDotToken) return read;
          return { kind: "jsExit", value: read, type: F64, loc };
        }
        return { kind: "bytesIntrinsic", method: name, receiver, args: [], type: F64, loc };
      }
      if (name === "BYTES_PER_ELEMENT") {
        // The element size, a per-kind constant; the receiver still evaluates.
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        if (expected?.kind === "bytes") {
          const receiver = lowerer.lowerExpr(expr.expression);
          const size: IrExpr = { kind: "numLit", value: FORK_BYTES_ELEMENT_SIZE[expected.elem], type: F64, loc };
          return receiver.kind === "varRef" ? size : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: receiver, loc }], result: size, type: F64, loc };
        }
      }
      if (name === "byteOffset") {
        // 0 for owners (scriptc typed arrays own their whole storage —
        // SEMANTICS.md notes the divergence from Node's Buffer pooling),
        // the view's real offset for a DataView. A runtime read, so the
        // receiver's evaluation is never discarded.
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        const receiver = expected?.kind === "bytes" ? strictReceiver(expected) : lowerer.lowerExpr(expr.expression);
        // A page view (a typed array the page made, held as a page value) or a dyn one: the engine's own property.
        if (receiver.type.kind === "jsval") return { kind: "jsExit", value: { kind: "jsOp", op: "getProp", name, args: [receiver], type: JSVAL, loc }, type: F64, loc };
        if (receiver.type.kind === "dyn") return { kind: "dynCheck", value: { kind: "dynKeyGet", value: receiver, key: { kind: "strLit", value: name, type: STRING, loc }, type: DYN, loc }, type: F64, loc };
        return { kind: "bytesIntrinsic", method: "byteOffset", receiver, args: [], type: F64, loc };
      }
      if (name === "buffer") {
        fenceEngineDynBuffer(lowerer, expr);
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        const receiver = expected?.kind === "bytes" ? strictReceiver(expected) : lowerer.lowerExpr(expr.expression);
        // A page view's buffer is the page's ArrayBuffer: read on the page, it enters dyn as any page value does
        // (a plain page ArrayBuffer is copied in at that crossing).
        if (receiver.type.kind === "jsval") return lowerer.coerceToExpected({ kind: "jsOp", op: "getProp", name, args: [receiver], type: JSVAL, loc }, DYN);
        if (receiver.type.kind === "dyn") return { kind: "dynKeyGet", value: receiver, key: { kind: "strLit", value: name, type: STRING, loc }, type: DYN, loc };
        return { kind: "bytesIntrinsic", method: "buffer", receiver, args: [], type: DYN, loc };
      }
      if (name === "slice" || name === "subarray" || name === "set" || name === "toString") {
        lowerer.unsupported("SC1090", expr, `typed-array methods as values (call '${name}' directly)`);
      }
      return null; // fill, reverse, ... → the SC2020 member fence
    }
    if (kind === "map") {
      if (name === "size") {
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        // A JS collection held as a checked-dynamic value (identity preserved, no typed copy) answers `size` as a member read.
        const held = lowerer.lowerExpr(expr.expression);
        if (held.type.kind === "dyn" && isJsSourceFile(expr.getSourceFile())) return { kind: "dynCheck", value: { kind: "dynKeyGet", value: held, key: { kind: "strLit", value: "size", type: STRING, loc: locOf(expr) }, type: DYN, loc: locOf(expr) }, type: F64, loc: locOf(expr) };
        const receiver = expected?.kind === "map" ? strictReceiver(expected, held) : held;
        return { kind: "mapIntrinsic", method: "size", receiver, args: [], type: F64, loc: locOf(expr) };
      }
      if (MAP_METHODS.has(name) || name === "forEach") {
        lowerer.unsupported("SC1090", expr, `Map methods as values (call '${name}' directly)`);
      }
      return null;
    }
    if (kind === "set") {
      if (name === "size") {
        const expected = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
        // A JS collection held as a checked-dynamic value (identity preserved, no typed copy) answers `size` as a member read.
        const held = lowerer.lowerExpr(expr.expression);
        if (held.type.kind === "dyn" && isJsSourceFile(expr.getSourceFile())) return { kind: "dynCheck", value: { kind: "dynKeyGet", value: held, key: { kind: "strLit", value: "size", type: STRING, loc: locOf(expr) }, type: DYN, loc: locOf(expr) }, type: F64, loc: locOf(expr) };
        const receiver = expected?.kind === "set" ? strictReceiver(expected, held) : held;
        return { kind: "setIntrinsic", method: "size", receiver, args: [], type: F64, loc: locOf(expr) };
      }
      if (SET_METHODS.has(name)) {
        lowerer.unsupported("SC1090", expr, `Set methods as values (call '${name}' directly)`);
      }
      return null;
    }
    if (name === "length") {
      const expected = kind === "string"
        ? STRING
        : lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
      let receiver = lowerer.lowerExpr(expr.expression);
      if (receiver.type.kind !== "dyn" && expected && (expected.kind === "string" || expected.kind === "array")) {
        receiver = lowerer.runtimeOptionalPropertyReceiver(expr.expression, receiver, expected, name) ?? receiver;
      }
      if (receiver.type.kind === "union" && lowerer.armTag(receiver.type.unionId, UNDEFINED_T) >= 0 && kind === "array") {
        const present = lowerer.stripUndefinedArm(receiver.type);
        const helper = present.kind === "array"
          ? lowerer.narrowedArmHelper(receiver.type.unionId, present, locOf(expr.expression))
          : null;
        receiver = helper
          ? { kind: "call", callee: helper, args: [receiver], type: present, loc: locOf(expr.expression) }
          : lowerer.maybeNarrow(receiver, expr.expression);
      }
      // An island handle behind an array-typed .d.ts surface
      // (`parts().length` on a declared `string[]` return — arrays never
      // exit eagerly, so the value stays jsval): an engine property read,
      // exiting at the declared number type. Chain-handled reads stay
      // jsval (the island chain's body must be a handle).
      if (receiver.type.kind === "jsval") {
        const read: IrExpr = { kind: "jsOp", op: "getProp", name: "length", args: [receiver], type: JSVAL, loc: locOf(expr) };
        if (expr.questionDotToken) return read;
        return { kind: "jsExit", value: read, type: F64, loc: locOf(expr) };
      }
      // A CHECKED-DYNAMIC value behind an array-typed checker spelling
      // (`Object.keys(u).length` — the dyn walk answers a dyn array while
      // tsc spells string[]): the runtime-world dispatch — a dyn keyed
      // read validated into the declared number (a lying length throws
      // the catchable TypeError, the dynCheck stance).
      if (receiver.type.kind === "dyn") {
        const read: IrExpr = {
          kind: "dynKeyGet",
          key: { kind: "strLit", value: "length", type: STRING, loc: locOf(expr) },
          ...(expr.questionDotToken ? { optional: true as const } : {}),
          value: receiver,
          type: DYN,
          loc: locOf(expr),
        };
        if (expr.questionDotToken) return read;
        // The JavaScript boundary rule (js-speculative-types.ts): a JavaScript receiver's `length` is whatever it holds.
        if (jsSpeculativeTypes() && isJsSourceFile(expr.getSourceFile())) return read;
        return { kind: "dynCheck", value: read, type: F64, loc: locOf(expr) };
      }
      return kind === "string"
        ? { kind: "strIntrinsic", method: "length", receiver, args: [], type: F64, loc: locOf(expr) }
        : { kind: "arrIntrinsic", method: "length", receiver, args: [], type: F64, loc: locOf(expr) };
    }
    if (
      kind === "string"
        ? own(STR_METHODS, name) !== undefined || STRING_INDEX_METHODS.has(name) || own(ISLAND_SURFACE.string, name) !== undefined
        : ARRAY_METHODS.has(name)
    ) {
      lowerer.unsupported("SC1090", expr, `${kind} methods as values (call '${name}' directly)`);
    }
    return null;
  }

/** `[a, b, c]`. The element type comes from the contextual type when tsc
   * has one (`const a: number[] = []`, arguments, nested literals) and from
   * the literal's own inferred type otherwise. A bare `[]` with no context
   * is `never[]` — unmappable, rejected with the component fence (SC2009). `expected` overrides
   * the contextual lookup where the caller knows the slot's array type and
   * tsc's API doesn't surface it (ternary arms under an array context —
   * tsc accepts the arm covariantly, but a tagged element representation
   * must be BUILT as the slot's element type). */
/** A literal taken apart where it is written: `const [first, ...rest] = [list, other]`, `[a, b] = [b, a]`. */
  function patternSourceLiteral(expr: ts.Expression): boolean {
    const parent = expr.parent;
    return ts.isVariableDeclaration(parent) && parent.initializer === expr && !ts.isIdentifier(parent.name) ||
      ts.isBinaryExpression(parent) && parent.right === expr && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        (ts.isArrayLiteralExpression(parent.left) || ts.isObjectLiteralExpression(parent.left));
  }

/** Whether that pattern has defaults or a rest element, which a typed tuple's fixed positions do not answer. */
  function patternTakesMore(expr: ts.Expression): boolean {
    const parent = expr.parent;
    if (ts.isVariableDeclaration(parent)) return ts.isArrayBindingPattern(parent.name) &&
      parent.name.elements.some((el) => ts.isBindingElement(el) && (el.initializer !== undefined || el.dotDotDotToken !== undefined));
    return ts.isBinaryExpression(parent) && ts.isArrayLiteralExpression(parent.left) &&
      parent.left.elements.some((el) => ts.isSpreadElement(el) || ts.isBinaryExpression(el));
  }

  /** `...(some.size ? some : all)` with a Set or Map in an arm: each arm's elements as the literal's own array. Null when
   * neither arm is one, or an arm's elements do not fit. */
  function conditionalCollectionSpread(lowerer: Lowerer, node: ts.ConditionalExpression, type: IrType & { kind: "array" }): IrExpr | null {
    const arms = [node.whenTrue, node.whenFalse];
    if (!arms.some((arm) => { const kind = lowerer.mapTypeOf(lowerer.typeOf(arm))?.kind; return kind === "set" || kind === "map"; })) return null;
    const cond = lowerer.lowerCondition(node.condition);
    const [then, else_] = arms.map((arm) => {
      const value = lowerer.lowerExprExpecting(arm, lowerer.mapTypeOf(lowerer.typeOf(arm))?.kind === "array" ? type : undefined);
      const elements = lowerCollectionSpread(lowerer, value, arm) ?? value;
      return typeEquals(elements.type, type) ? elements : lowerer.widthCoerce(elements, type);
    });
    return then && else_ && typeEquals(then.type, type) && typeEquals(else_.type, type)
      ? { kind: "ternary", cond, then, else_, type, loc: locOf(node) } : null;
  }

  export function lowerArrayLiteral(lowerer: Lowerer, expr: ts.ArrayLiteralExpression,
    expected?: (IrType & { kind: "array" }) | (IrType & { kind: "record" }),): IrExpr {
    const loc = locOf(expr);
    // A JavaScript literal with holes (`[, , , x]`, esbuild's decorator helpers) is a sparse array: built as a dyn array
    // with undefined in each hole, whose holes are then deleted, so `0 in a`, Object.keys and forEach see none. The
    // length is the literal's (`[1, ,]` is 2: a trailing comma ends the list).
    if (isJsSourceFile(expr.getSourceFile()) && expr.elements.some(ts.isOmittedExpression)) {
      const holes: number[] = [];
      const elems = expr.elements.map((el, index): IrExpr => {
        if (ts.isOmittedExpression(el)) { holes.push(index); return dynUndefinedExpr(loc); }
        if (ts.isSpreadElement(el)) lowerer.unsupported("SC1090", el, "spread elements in an array literal with holes");
        return lowerer.coerceToExpected(lowerer.lowerExpr(el), DYN);
      });
      const tmp = lowerer.declareHiddenLocal("%sparse", DYN);
      const ref = (): IrExpr => ({ kind: "varRef", localId: tmp.id, type: DYN, loc });
      const value: IrExpr = { kind: "seqExpr", type: DYN, loc, result: ref(), stmts: [
        { kind: "varDecl", localId: tmp.id, init: { kind: "dynArrLit", elems, type: DYN, loc }, loc },
        ...holes.map((index): IrStmt => ({ kind: "exprStmt", loc, expr: { kind: "libCall", fn: "dyn.keyDelete", type: VOID, loc,
          args: [ref(), { kind: "strLit", value: String(index), type: STRING, loc }, { kind: "boolLit", value: true, type: BOOL, loc }] } })),
      ] };
      return expected ? lowerer.coerceInto(expr, value, expected) : value;
    }
    const ctxType = lowerer.checker.getContextualType(expr);
    // `as const satisfies readonly T[]` checks against an array but keeps
    // the literal's inferred tuple type. Build that shape; an actual array
    // destination can use the ordinary tuple-to-array coercion afterward.
    const tsType = underConstAssertion(expr) ? lowerer.typeOf(expr) : ctxType ?? lowerer.typeOf(expr);
    let mapped = expected ?? lowerer.mapTypeOf(tsType);
    // Inferred JavaScript arrays can contain unrelated constructors with
    // structurally equal checker types. Their native class ABIs still differ.
    if (!expected && isJsSourceFile(expr.getSourceFile()) && mapped?.kind === "array" && mapped.elem.kind === "classval") mapped = DYN;
    // An inferred destructuring pattern supplies a contextual [any, ...]
    // tuple. Its positions do not erase the literal's inferred element
    // types; explicit destinations already arrive through expected.
    if (expected === undefined && ctxType && lowerer.checker.isTupleType(ctxType) &&
        lowerer.checker.getTypeArguments(ctxType as ts.TypeReference).some((type) => (type.flags & ts.TypeFlags.Any) !== 0)) {
      const inferred = lowerer.mapTypeOf(lowerer.typeOf(expr));
      if (inferred?.kind === "array" || inferred?.kind === "record" && lowerer.shapes.get(inferred.shapeId)?.tuple) mapped = inferred;
    }
    // A JS literal whose OWN inferred type is never-tainted
    // (neverTaintedJsType — the evolving `const gb = []`, the mixed
    // command tuple `['pwd', []]`) carries no element information: route
    // it to the checked-dynamic tree fallback below rather than letting never's f64
    // representation build a static number array (a later dyn push would
    // throw "expected number at $, got string"; the tuple's union arm
    // would re-tag as number[] and fence). A REAL slot still wins:
    // `expected`, a contextual array/tuple, or a contextual union's
    // single array arm all provide element information first.
    // (The contextual lookup can answer the binding's own tainted
    // inference back — `const cmd = ['pwd', []]` — so the slot test is a
    // taint test on whichever type mapped, not a presence test.)
    const neverTaintedOwnJs =
      expected === undefined && neverTaintedJsType(lowerer, expr, lowerer.typeOf(expr));
    if (expected === undefined && neverTaintedJsType(lowerer, expr, tsType)) mapped = null;
    // A union-typed slot (`const x: string[] | number = [..]`) contextually
    // types the literal as the union; build the literal as its OWN type and
    // let the slot's coercion wrap it into the union. An unknown-typed slot
    // (`JSON.stringify([1, 2])`) likewise: build the literal's own type. An
    // UNMAPPABLE context falls back the same way — a destructuring pattern
    // without annotations contextually types its initializer `[any]`, while
    // the literal's own inferred type is the real tuple.
    if (!mapped || mapped.kind === "union" || mapped.kind === "dyn") {
      const ctxUnion = mapped?.kind === "union" ? mapped : null;
      mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
      // The never-tainted own type carries no element information here
      // either (the JS story above) — only a contextual union's single
      // array arm below may still supply a static home.
      if (neverTaintedOwnJs) mapped = null;
      // An EMPTY literal in a union slot (`const t: string[] | undefined =
      // []`, the `[]` default argument against `string[] | undefined`) has
      // no useful own type — tsc infers `never[]`, whose f64-element
      // mapping is a representation for the uninhabited, not the slot's
      // arm. When the contextual union has exactly ONE array arm there is
      // no ambiguity: build the literal as that arm and let the slot's
      // coercion wrap it. Two array arms would need tsc's own best-fit
      // choice — none arises in practice; the fence stands.
      if (ctxUnion && expr.elements.length === 0) {
        const def = lowerer.unions.get(ctxUnion.unionId);
        const arrayArms = def?.arms.filter((a) => a.kind === "array") ?? [];
        if (arrayArms.length === 1) mapped = arrayArms[0]!;
      }
      // A NON-EMPTY literal whose own type has no static home (the JS dyn
      // fallback — a null/dyn mapping, or an inference that degraded to a
      // unit-only-element array over non-unit elements) under a union
      // with exactly ONE array-family arm — an array, or an
      // arity-matching tuple (the option-table `default: [{ value: [] }]`
      // shape): build AS that arm, exactly the empty-literal rule above;
      // the slot's coercion wraps it.
      if (ctxUnion && expr.elements.length > 0) {
        // A unit-only-element array (`(null | undefined)[]`) cannot hold
        // non-unit elements — neither as the literal's own mapping nor as
        // a competing union arm.
        const nonUnitElems = expr.elements.some(
          (el) =>
            !ts.isOmittedExpression(el) &&
            el.kind !== ts.SyntaxKind.NullKeyword &&
            !(ts.isIdentifier(el) && el.text === "undefined"),
        );
        const ownUnhelpful =
          mapped === null || mapped.kind === "dyn" ||
          // The checker echoing the context union back as the literal's
          // own type decides nothing either — nor does an island ('any')
          // residue under a STATIC union slot.
          mapped.kind === "union" || mapped.kind === "jsval" ||
          (mapped.kind === "array" && nonUnitElems && lowerer.unitOnlyElem(mapped.elem));
        if (ownUnhelpful) {
          const def = lowerer.unions.get(ctxUnion.unionId);
          const arms = (def?.arms ?? []).filter(
            (a) =>
              (a.kind === "array" && !(nonUnitElems && lowerer.unitOnlyElem(a.elem))) ||
              (a.kind === "record" &&
                !!lowerer.shapes.get(a.shapeId)?.tuple &&
                lowerer.shapes.get(a.shapeId)!.fields.length === expr.elements.length),
          );
          if (arms.length === 1) mapped = arms[0]!;
        }
      }
    }
    // An array literal inside an npm-static implicit-any instance can
    // inherit the checker's poisoned any[] context even after the
    // active binding gives every element one concrete lowering. Recover a
    // static array only when every spelled element lowers to the same
    // supported type. An explicit checked-dynamic destination still owns
    // the later slot coercion; heterogeneous literals, holes, and spreads
    // keep the checked-dynamic fallback below.
    if (
      lowerer.implicitParamTypes !== null &&
      npmStaticPackageOfPath(expr.getSourceFile().fileName) !== null &&
      (mapped === null || mapped.kind === "dyn" ||
        (mapped.kind === "array" && mapped.elem.kind === "dyn")) &&
      expr.elements.length > 0 &&
      expr.elements.every((element) => !ts.isSpreadElement(element) && !ts.isOmittedExpression(element))
    ) {
      const elements = expr.elements.map((element) => tryLowerExpression(lowerer, element));
      const first = elements[0];
      if (
        first !== undefined && first !== null &&
        isSupportedArrayElem(first.type) &&
        elements.every((element) => element !== null && typeEquals(element.type, first.type))
      ) {
        mapped = arrayOf(first.type);
      }
    }
    if (!expected && isJsSourceFile(expr.getSourceFile()) && mapped?.kind === "array") {
      const elem = mapped.elem;
      const arms = elem.kind === "union" ? lowerer.unions.get(elem.unionId)?.arms : [elem];
      if (arms?.length && arms.every((arm) => arm.kind === "classval")) mapped = DYN;
    }
    // `[Plain, Item, Box] as unknown as Target[]`: constructors that no typed list holds, a generic class among them.
    if (!expected && tsUntyped() && mapped === null && expr.elements.length > 0 && expr.elements.every((element) => lowerer.checker.getConstructSignatures(lowerer.typeOf(element)).length > 0)) mapped = DYN;
    // JavaScript infers a field or binding that starts null as null, and later writes do not widen it: an array literal
    // of such reads (Babylon Lite's `[rt._colorTexture, rt._depthTexture]`, both fields initialized null and filled
    // with textures) holds whatever they hold now. Unless every element is spelled null or undefined, its elements
    // are dyn.
    if (!expected && isJsSourceFile(expr.getSourceFile()) && mapped?.kind === "array" && lowerer.unitOnlyElem(mapped.elem)) {
      const spelledUnit = (element: ts.Expression): boolean => {
        let e = element;
        while (ts.isParenthesizedExpression(e)) e = e.expression;
        return e.kind === ts.SyntaxKind.NullKeyword || ts.isVoidExpression(e) || (ts.isIdentifier(e) && e.text === "undefined");
      };
      if (expr.elements.some((element) => !ts.isOmittedExpression(element) && !spelledUnit(element))) mapped = arrayOf(DYN);
    }
    if (!expected && isJsSourceFile(expr.getSourceFile()) && expr.elements.some((element) =>
        ts.isSpreadElement(element) && tryLowerExpression(lowerer, element.expression)?.type.kind === "dyn")) mapped = DYN;
    // An EMPTY literal under a CONST ASSERTION whose type queries panicked
    // (tsgo's readonly-[] TupleType conversion — the facade answers `any`,
    // which maps to nothing statically and to an island value under
    // --dynamic): the value is provably the empty tuple; ride the
    // unit-element array, mapType's own `[] as const` rule.
    if (
      (mapped === null || mapped.kind === "jsval") &&
      expr.elements.length === 0 &&
      (tsType.flags & ts.TypeFlags.Any) !== 0 &&
      underConstAssertion(expr)
    ) {
      mapped = arrayOf(unitOnlyUnion(lowerer.unions));
    }
    // Heterogeneous JavaScript object arrays must retain each literal's
    // real keys. A structural union can otherwise drop descriptor fields.
    if (!expected && isJsSourceFile(expr.getSourceFile()) && mapped?.kind === "array" && mapped.elem.kind === "union" &&
        expr.elements.some(ts.isObjectLiteralExpression)) mapped = DYN;
    // JavaScript on the native page lane keeps its variables untyped, so a typed list of lists or objects would be filled
    // with checked copies of them (`[list, other]`, `[["k", list]]`): the literal holds the values themselves.
    if (!expected && isJsSourceFile(expr.getSourceFile()) && nativePageWithoutEngine() && nativeAnyEnabled() &&
        (patternSourceLiteral(expr) && (mapped?.kind === "jsval" || patternTakesMore(expr)) || expr.elements.some(lowerer.untypedMayMiss) || (mapped?.kind === "array" ? lowerer.boxesByReference(mapped.elem)
          : mapped?.kind === "record" && (lowerer.shapes.get(mapped.shapeId)?.tuple ?? false) &&
            lowerer.shapes.get(mapped.shapeId)!.fields.some((field) => lowerer.boxesByReference(field.type))))) mapped = DYN;

    // A TUPLE-typed slot (`const t: [string, number] = ["a", 1]`): the
    // literal constructs the tuple's record shape — one positional field
    // per element, source order (which IS index order, so evaluation order
    // is JS-exact). tsc has already checked the arity; the recount below
    // backstops `as` smuggling. Fixed tuple spreads have known positions.
    if (mapped?.kind === "record") {
      const shape = lowerer.shapes.get(mapped.shapeId);
      if (shape?.tuple) {
        const spread = expr.elements.find(ts.isSpreadElement);
        if (spread) {
          return lowerTupleSpreadLiteral(lowerer, expr, mapped, shape);
        }
        if (expr.elements.length !== shape.fields.length) {
          // tsc padded an UNDER-LENGTH literal against an optional-element
          // tuple context (`options || []` with `options?: [string?,
          // number?]` — the instantiated type spells every position, the
          // literal spells fewer): no fixed shape holds it, but the
          // engine's real arrays do — under --dynamic the literal builds
          // island-native with its ACTUAL elements, length exact. Static
          // builds keep the type fence (badType's dynamic probe tells the
          // --dynamic story).
          if (
            lowerer.dynamic &&
            expr.elements.length < shape.fields.length &&
            expr.elements.every((el) => !ts.isOmittedExpression(el))
          ) {
            return {
              kind: "jsOp",
              op: "arrLit",
              args: expr.elements.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el)),
              type: JSVAL,
              loc,
            };
          }
          lowerer.badType(expr, tsType);
        }
        const byName = new Map(shape.fields.map((f) => [f.name, f.type]));
        const fields = expr.elements.map((el, i) => {
          const fieldType = byName.get(String(i));
          if (!fieldType) lowerer.badType(el, lowerer.typeOf(el));
          return { name: String(i), value: lowerer.lowerExprExpecting(el, fieldType) };
        });
        return { kind: "recordLit", fields, type: mapped, loc };
      }
    }
    // SCRIPTC_JS_SPECULATIVE_TYPES=1: whoever holds a JavaScript array may store any value in it, so an inferred
    // scalar element type is a description: the literal builds a generic array.
    if (!expected && (jsTypeIsDescription(expr) || jsContextualDescription(lowerer.checker, expr)) && mapped &&
        !expr.elements.some((el) => ts.isOmittedExpression(el)) &&
        jsScalarArray(mapped, (id) => lowerer.unions.get(id)?.arms)) mapped = DYN;
    // ... and so is a callable element type: its parameter types come from JSDoc (a typed signature would check every
    // function stored in the array against it).
    if (!expected && jsTypeIsDescription(expr) && mapped?.kind === "array" && !expr.elements.some((el) => ts.isOmittedExpression(el)) &&
        (mapped.elem.kind === "func" || mapped.elem.kind === "union" && (lowerer.unions.get(mapped.elem.unionId)?.arms ?? []).some((arm) => arm.kind === "func"))) mapped = DYN;
    // Every mode: an element untyped arithmetic produced may be a BigInt the checker calls a number (js-number-taint.ts).
    if (!expected && isJsSourceFile(expr.getSourceFile()) && mapped?.kind === "array" && hasNumberArm(mapped.elem, (id) => lowerer.unions.get(id)?.arms) &&
        !expr.elements.some((el) => ts.isOmittedExpression(el)) && numberTaintFor(lowerer.checker).elementsMaybe(expr)) mapped = DYN;
    if (!mapped || mapped.kind !== "array") {
      // The JS declaration fallback, literal-side: an element type with no
      // static home (a string | string[] mixed command tuple, an evolving
      // []) builds as a dyn ARRAY — one dyn value whose elements each
      // convert through the usual boundary (dynFrom's JSON-safe domain);
      // an element that cannot convert fences per element. length/index
      // reads and dynamic consumers ride the keyed-dyn paths. TS literals
      // take the same build when the slot ITSELF is checked-dynamic — an
      // `unknown[]` annotation or a collapsed `(string | object)[]` maps
      // to DYN wholesale now (mapType's dyn-element array rule), so the
      // literal IS the dyn array.
      if (isJsSourceFile(expr.getSourceFile()) || mapped?.kind === "dyn" || lowerer.checkerAnyArray(expr)) {
        if (expr.elements.some(ts.isSpreadElement)) {
          // Native collection drains return vectors of retained dyn
          // elements. Reuse the ordinary spread builder, then expose the
          // resulting array through the established unknown[] representation.
          const vector = lowerArrayLiteral(lowerer, expr, arrayOf(DYN) as IrType & { kind: "array" });
          return lowerer.coerceInto(expr, vector, DYN);
        }
        const elems = expr.elements.map((el): IrExpr => {
          if (ts.isSpreadElement(el)) {
            lowerer.unsupported("SC1090", el, "spread elements in a dynamic (unknown[]) array literal");
          }
          const v = lowerer.coerceToExpected(lowerer.lowerExpr(el), DYN);
          if (v.type.kind !== "dyn") {
            lowerer.unsupported(
              "SC1101",
              el,
              `holding '${lowerer.fmt(v.type)}' values in a dynamic (unknown[]) array literal`,
            );
          }
          return v;
        });
        return { kind: "dynArrLit", elems, type: DYN, loc };
      }
      // Browser target: an array of page-owned values (host interface
      // handles: GPUCommandBuffer[], an Iterable<GPUCommandBuffer> slot such
      // as GPUQueue.submit's WebIDL sequence) is the page's own engine
      // array. Each element is marshaled in source order; the array crosses
      // as the host handle the declared sequence position consumes.
      if (
        browserTarget() && mapped?.kind === "jsval" && !(tsType.flags & ts.TypeFlags.Any) &&
        expr.elements.every((el) => !ts.isSpreadElement(el) && !ts.isOmittedExpression(el))
      ) {
        return {
          kind: "jsOp",
          op: "arrLit",
          args: expr.elements.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el)),
          type: JSVAL,
          loc,
        };
      }
      lowerer.badType(expr, tsType);
    }
    const type = mapped as IrType & { kind: "array" };
    // Keep the array payload type fixed. Optional reads are stored through
    // arrayValueStore, which records UNDEFINED in the state byte while the
    // payload remains number/string/etc.; widening the array element here
    // would force boxed union storage and change aliases.
    const spreads: number[] = [];
    const holes = new Set<number>();
    const runtimeOptionalElements = new Set<number>();
    let needsStateBuild = false;
    for (let i = 0; i < expr.elements.length; i++) {
      const candidate = expr.elements[i]!;
      if (ts.isSpreadElement(candidate) || ts.isOmittedExpression(candidate)) continue;
      const probe = tryLowerExpression(lowerer, candidate);
      if (probe && lowerer.runtimeOptionalWidening(probe.type, type.elem) !== null) {
        runtimeOptionalElements.add(i);
        needsStateBuild = true;
      }
    }
    const elems: IrExpr[] = expr.elements.map((el, i): IrExpr => {
      if (ts.isSpreadElement(el)) {
        // `[...xs, b]`: xs must be an array of the literal's own element
        // type — its elements copy in at construction (a fresh array,
        // JS-exact). Iterables that aren't arrays (strings, Sets, Maps)
        // and mismatched element types stay fenced. A TERNARY source gets
        // the literal's own type as its expected type (the conditional-
        // spread idiom — tsc surfaces no contextual type through spreads,
        // and the arm literals must BUILD as this element type).
        let srcNode: ts.Expression = el.expression;
        while (ts.isParenthesizedExpression(srcNode)) srcNode = srcNode.expression;
        lowerer.fenceStaticHeadersIteration(el.expression);
        // `[...(live ?? [])]` over an optional Map/Set: the collection's
        // entries when present, an empty array otherwise.
        const orEmpty = nullishCollectionOrEmpty(lowerer, el.expression);
        if (orEmpty) {
          const entries = lowerCollectionSpread(lowerer, orEmpty.collection, el.expression)!;
          const loc = locOf(el);
          const empty: IrExpr = { kind: "arrayLit", elems: [], type: entries.type, loc };
          let picked: IrExpr = { kind: "seqExpr", stmts: [orEmpty.decl],
            result: { kind: "ternary", cond: orEmpty.present, then: entries, else_: empty, type: entries.type, loc }, type: entries.type, loc };
          if (!typeEquals(picked.type, type)) picked = lowerer.widthCoerce(picked, type) ?? picked;
          if (!typeEquals(picked.type, type)) {
            lowerer.unsupported("SC1090", el, `spreading '${lowerer.fmt(picked.type)}' into a '${lowerer.fmt(type)}' literal (only a same-element-type array spreads)`);
          }
          spreads.push(i);
          return picked;
        }
        // A conditional with an untyped arm (`...(d ? [d.a, d.c] : rows[0])`, `rows` held untyped) spreads as the untyped
        // value it is, through the checked iterator protocol below: its arm may be any iterable, a typed array held through
        // an untyped binding included, which a check against the literal's own array type would refuse.
        const untypedArm = ts.isConditionalExpression(srcNode) && nativeDyn() && browserTarget() &&
          [srcNode.whenTrue, srcNode.whenFalse].some((arm) => tryLowerExpression(lowerer, arm)?.type.kind === "dyn");
        let src = lowerer.lowerDynamicHeadersSpread(el.expression, type) ??
          (ts.isConditionalExpression(srcNode)
            ? (untypedArm ? null : conditionalCollectionSpread(lowerer, srcNode, type)) ?? lowerTernary(lowerer, srcNode, untypedArm ? DYN : type)
            : lowerer.lowerExpr(el.expression));
        src = lowerCollectionSpread(lowerer, src, el.expression) ?? src;
        // `[...new SymbolIterator]`: a CLASS ITERABLE drains through its
        // own protocol into a fresh element array (classIteratorDrainCall
        // — an infinite iterator loops forever, exactly Node), and the
        // spread machinery copies like any array source.
        if (src.type.kind === "object") {
          const drained = lowerer.classIteratorDrainCall(src, locOf(el), type.elem);
          if (drained) src = drained;
        }
        // A class iterable of any declared shape spreads through the checked iterator protocol.
        if ((src.type.kind === "object" && lowerer.isIterableObject(src.type)) || (src.type.kind === "generator" && nativeDyn() && browserTarget())) src = lowerer.coerceInto(el.expression, src, DYN);
        // `[...gen()]` over a synchronous generator: its yields drained into a fresh array of the literal's element type.
        if (src.type.kind === "generator") src = lowerGeneratorDrain(lowerer, el.expression, src as IrExpr & { type: GenType }, type.elem, locOf(el)) ?? src;
        // `[...s]` on a STRING spreads its code-point characters (the
        // string iterator's walk — astral chars whole) through the same
        // interned helper as Array.from(s); the result rides the array
        // machinery below like any string[] source.
        if (src.type.kind === "string") {
          src = strCharsCall(lowerer, src, locOf(el));
        }
        // `[...typedArray]`: represented typed arrays are dense numeric
        // iterables, so drain their elements into the fresh number[] that
        // the surrounding array literal will copy. In particular this is
        // the Uint8Array-to-Array bridge (`[...u8]`), with element values
        // read rather than backing bytes for the wider typed-array kinds.
        if (src.type.kind === "bytes") {
          src = {
            kind: "bytesIntrinsic",
            method: "toArray",
            receiver: src,
            args: [],
            type: arrayOf(F64),
            loc: locOf(el),
          };
        }
        // A PAGE iterable (`[...json.nodes]` over an `any` value) drains through the
        // page's own iterator protocol; scalar elements validate as they land.
        src = pageIterableSpread(lowerer, src, el.expression, type) ?? src;
        // A native checked iterable can supply scalar elements even when
        // the checker inferred a typed array from its producer. Drain once
        // and validate the elements before the ordinary spread copy.
        if (src.type.kind === "dyn" && (type.elem.kind === "dyn" || type.elem.kind === "f64" || type.elem.kind === "string" || type.elem.kind === "bool" || (nativeDyn() && browserTarget()))) {
          src = lowerer.coerceInto(el.expression, checkedIteratorPack(lowerer, src, locOf(el)), type);
        }
        // `...color.toArray()` of type `number[] | Float32Array`.
        if (type.elem.kind === "f64") src = arrayLikeNumbers(lowerer, src, locOf(el)) ?? src;
        // A same-family array whose ELEMENT lifts (string[] into a
        // (string | symbol)[] literal — per-element wrap/width copy):
        // the interned width helper reshapes before the spread copies.
        // A TUPLE (`...rgb(colour)` of a `[number, number, number]`) rebuilds as the literal's array first (%tup.arr).
        if ((src.type.kind === "array" || (src.type.kind === "record" && lowerer.shapes.get(src.type.shapeId)?.tuple === true)) && !typeEquals(src.type, type)) {
          const w = lowerer.widthCoerce(src, type);
          if (w) src = w;
        }
        // experimentalTsUntyped: elements of another type are checked one by one, as untyped values.
        if (tsUntyped() && !typeEquals(src.type, type) && src.type.kind === "array") {
          src = lowerer.coerceInto(el.expression, checkedIteratorPack(lowerer, lowerer.coerceInto(el.expression, src, DYN), locOf(el)), type);
        }
        if (!typeEquals(src.type, type)) {
          lowerer.unsupported(
            "SC1090",
            el,
            `spreading '${lowerer.fmt(src.type)}' into a '${lowerer.fmt(type)}' literal (only a same-element-type array spreads)`,
          );
        }
        spreads.push(i);
        return src;
      }
      // A HOLE (`[,]` — an elision) remains absent. Ordinary reads still
      // answer undefined, while presence-sensitive methods and concat keep
      // the hole. The state-building path below advances length without
      // writing a value into this slot.
      if (ts.isOmittedExpression(el)) {
        needsStateBuild = true;
        holes.add(i);
        return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(el) };
      }
      // `[null!]` among typed elements: the list has a state for a present undefined, and none for a null.
      if (tsUntyped() && type.elem.kind !== "union" && type.elem.kind !== "dyn" && type.elem.kind !== "jsval" && assertedUnit(el)) {
        const missing = lowerer.withUndefinedArmOf(type.elem), value = missing && lowerer.wrappedUndefined(missing, locOf(el));
        if (value) {
          needsStateBuild = true;
          return value;
        }
      }
      // An ARRAY-LITERAL element under a UNION element slot whose own type
      // has no lift into the slot builds against the union's single array
      // arm instead (`['pwd', []]` as (string | string[])[] — tsc pushes no
      // contextual type through the unannotated chain, so the empty nested
      // literal types never[], whose f64-element representation re-tags
      // into nothing). One array arm is unambiguous — the union-slot rule's
      // stance; several keep the fence.
      if (type.elem.kind === "union" || type.elem.kind === "array") {
        let x: ts.Expression = el;
        while (ts.isParenthesizedExpression(x)) x = x.expression;
        if (ts.isArrayLiteralExpression(x)) {
          const ownT = lowerer.mapTypeOf(lowerer.checker.getContextualType(x) ?? lowerer.typeOf(x));
          if (ownT === null || lowerer.widthLiftPlan(ownT, type.elem) === null) {
            // An ARRAY-typed slot takes the literal directly; a union slot
            // routes through its single array arm and wraps.
            if (type.elem.kind === "array") {
              return lowerer.lowerArrayLiteral(x, type.elem);
            }
            const def = lowerer.unions.get(type.elem.unionId);
            const arrayArms = def?.arms.filter((a) => a.kind === "array") ?? [];
            if (arrayArms.length === 1) {
              const built = lowerer.lowerArrayLiteral(x, arrayArms[0] as IrType & { kind: "array" });
              return lowerer.coerceInto(el, built, type.elem);
            }
          }
        }
      }
      // Elements flow into the element slot like an assignment: union
      // elements wrap plain arm values (`[1, "a"]` as (number | string)[]),
      // holes reject inside lowerExpr.
      let lowered: IrExpr;
      const directOptionalCandidate = runtimeOptionalElements.has(i) ||
        ts.isElementAccessExpression(el) ||
        (ts.isCallExpression(el) && ts.isPropertyAccessExpression(el.expression) &&
          (el.expression.name.text === "pop" || el.expression.name.text === "shift"));
      if (directOptionalCandidate) {
        const raw = lowerer.lowerExpr(el);
        if (!typeEquals(raw.type, type.elem)) {
          needsStateBuild = true;
          return raw;
        }
        lowered = raw;
      } else {
        lowered = lowerer.lowerExprExpecting(el, type.elem);
      }
      if (!typeEquals(lowered.type, type.elem)) lowerer.badType(el, lowerer.typeOf(el));
      return lowered;
    });
    if (!needsStateBuild) {
      return { kind: "arrayLit", elems, ...(spreads.length > 0 ? { spreads } : {}), type, loc };
    }
    const out = lowerer.declareHiddenLocal("%arrayLit", type);
    const outRef = varRef(out.id, type, loc);
    const body: IrStmt[] = [
      { kind: "varDecl", localId: out.id, init: { kind: "arrayLit", elems: [], type, loc }, loc },
    ];
    const spreadSet = new Set(spreads);
    const currentLength = (): IrExpr => ({
      kind: "arrIntrinsic",
      method: "length",
      receiver: outRef,
      args: [],
      type: F64,
      loc,
    });
    const nextLength = (): IrExpr => ({
      kind: "bin",
      op: "+",
      left: currentLength(),
      right: { kind: "numLit", value: 1, type: F64, loc },
      type: F64,
      loc,
    });
    for (let i = 0; i < elems.length; i++) {
      const el = elems[i]!;
      if (spreadSet.has(i)) {
        body.push({
          kind: "exprStmt",
          expr: { kind: "arrIntrinsic", method: "pushSpread", receiver: outRef, args: [el], type: F64, loc },
          loc,
        });
        continue;
      }
      if (holes.has(i)) {
        body.push({ kind: "arraySetLength", arr: outRef, length: nextLength(), loc });
        continue;
      }
      let value = el;
      if (!typeEquals(value.type, type.elem)) {
        const temp = lowerer.declareHiddenLocal("%arrayValue", value.type);
        body.push({ kind: "varDecl", localId: temp.id, init: value, loc });
        value = varRef(temp.id, temp.type, loc);
      }
      body.push(arrayValueStore(lowerer, outRef, currentLength(), value, type.elem, loc));
    }
    return {
      kind: "seqExpr",
      stmts: body,
      result: outRef,
      type,
      loc,
    };
  }

/** Build a fixed tuple from positional elements and fixed tuple spreads.
 * Capture each value in source order: deferring the reads until recordLit
 * would observe a later element's mutations of the spread source. */
function lowerTupleSpreadLiteral(
  lowerer: Lowerer,
  expr: ts.ArrayLiteralExpression,
  type: IrType & { kind: "record" },
  shape: IrRecordShape,
): IrExpr {
  const loc = locOf(expr);
  const byName = new Map(shape.fields.map((field) => [field.name, field.type]));
  const stmts: IrStmt[] = [];
  const fields: { name: string; value: IrExpr }[] = [];
  const append = (node: ts.Expression, value: IrExpr): void => {
    const name = String(fields.length);
    const expected = byName.get(name);
    if (!expected) lowerer.badType(expr, lowerer.typeOf(expr));
    const coerced = lowerer.coerceInto(node, value, expected);
    const temp = lowerer.declareHiddenLocal("%tupleElement", expected);
    const at = locOf(node);
    stmts.push({ kind: "varDecl", localId: temp.id, init: coerced, loc: at });
    fields.push({ name, value: varRef(temp.id, expected, at) });
  };
  for (const element of expr.elements) {
    if (!ts.isSpreadElement(element)) {
      const expected = byName.get(String(fields.length));
      if (!expected) lowerer.badType(element, lowerer.typeOf(element));
      append(element, lowerer.lowerExprExpecting(element, expected));
      continue;
    }
    const source = lowerer.lowerExpr(element.expression);
    const sourceShape = source.type.kind === "record" ? lowerer.shapes.get(source.type.shapeId) : undefined;
    if (!sourceShape?.tuple) {
      // Empty tuples use a zero-length array representation. Preserve a
      // producing call's effects even though there are no positions to copy.
      const sourceTs = lowerer.typeOf(element.expression);
      if (source.type.kind === "array" && lowerer.checker.isTupleType(sourceTs) &&
        lowerer.checker.getTypeArguments(sourceTs as ts.TypeReference).length === 0) {
        stmts.push({ kind: "exprStmt", expr: source, loc: locOf(element) });
        continue;
      }
      lowerer.unsupported("SC1090", element, "spreading a variable-length value into a fixed tuple literal");
    }
    const temp = lowerer.declareHiddenLocal("%tupleSpread", source.type);
    const at = locOf(element);
    stmts.push({ kind: "varDecl", localId: temp.id, init: source, loc: at });
    const receiver = varRef(temp.id, source.type, at);
    const positions = [...sourceShape.fields].sort((a, b) => Number(a.name) - Number(b.name));
    for (const field of positions) {
      append(element.expression, {
        kind: "recordGet", obj: receiver, shapeId: sourceShape.id,
        field: field.name, type: field.type, loc: at,
      });
    }
  }
  if (fields.length !== shape.fields.length) lowerer.badType(expr, lowerer.typeOf(expr));
  return { kind: "seqExpr", stmts, result: { kind: "recordLit", fields, type, loc }, type, loc };
}


/** The index of an element access on an array or typed array. A possibly-missing number key (an
 * array or for-of element) reads like the array path's. A PAGE value (`any`: a number off parsed
 * JSON, `offsets[bv.buffer ?? 0]`) exits as the number it is declared to be -- validated, so a
 * string or object key throws the catchable TypeError instead of indexing with garbage. */
export function lowerElementIndex(lowerer: Lowerer, node: ts.Expression): IrExpr {
  const index = lowerOptionalNumber(lowerer, lowerer.lowerExpr(node), locOf(node), node);
  return index.type.kind === "jsval" ? lowerer.coerceToExpected(index, F64) : index;
}

/** Convert an undefined-armed numeric value at an arithmetic use. Ordinary
 * reads preserve their tagged value; JavaScript's ToNumber(undefined) is NaN,
 * so compounds and binary arithmetic use this checked one-time extraction. */
export function lowerOptionalNumber(
  lowerer: Lowerer,
  operand: IrExpr,
  loc: SrcLoc,
  narrowedNode?: ts.Expression,
): IrExpr {
  if (operand.type.kind !== "union" || lowerer.armTag(operand.type.unionId, UNDEFINED_T) < 0) return operand;
  const directNumber = lowerer.stripUndefinedArm(operand.type).kind === "f64";
  if (directNumber) {
    const scalarRead = tryLowerNumericIndexRead(lowerer, operand, loc);
    if (scalarRead) return scalarRead;
  }
  const checkerNumber = narrowedNode !== undefined && lowerer.mapTypeOf(lowerer.typeOf(narrowedNode))?.kind === "f64";
  if (!directNumber && (!checkerNumber || lowerer.armTag(operand.type.unionId, F64) < 0)) return operand;
  const undefTag = lowerer.armTag(operand.type.unionId, UNDEFINED_T);
  const valueTag = lowerer.armTag(operand.type.unionId, F64);
  if (undefTag < 0 || valueTag < 0) return operand;
  const checked = directNumber ? null : lowerer.narrowedArmHelper(operand.type.unionId, F64, loc);
  if (!directNumber && !checked) return operand;
  let stable = operand;
  let prefix: IrStmt[] = [];
  if (!isSafeToRepeat(operand)) {
    const tmp = lowerer.declareHiddenLocal("%arith", operand.type);
    stable = varRef(tmp.id, operand.type, loc);
    prefix = [{ kind: "varDecl", localId: tmp.id, init: operand, loc }];
  }
  const value: IrExpr = {
    kind: "ternary",
    cond: { kind: "unionIsTag", unionId: operand.type.unionId, tag: undefTag, negated: false, value: stable, type: BOOL, loc },
    then: { kind: "bin", op: "/", left: numLit(0, loc), right: numLit(0, loc), type: F64, loc },
    else_: checked
      ? { kind: "call", callee: checked, args: [stable], type: F64, loc }
      : { kind: "unionNarrow", unionId: operand.type.unionId, tag: valueTag, value: stable, type: F64, loc },
    type: F64,
    loc,
  };
  return prefix.length === 0 ? value : { kind: "seqExpr", stmts: prefix, result: value, type: F64, loc };
}


/** `a[i]` reads. Only f64 indices into array receivers are modeled; JS
   * string-key element access (`a["length"]`) and string indexing (`s[0]`
   * typechecks against the lib's index signature; use .charAt) stay out. */
  /** Under native TS any, `arguments.x` / `arguments[k]` in a TypeScript
   * function read its hidden arguments array (every actual argument) as a
   * dyn value, not the checker's IArguments. */
  function tsArgumentsRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression | ts.ElementAccessExpression): IrExpr | null {
    if (!nativeAnyEnabled() || expr.questionDotToken || !ts.isIdentifier(expr.expression) || expr.expression.text !== "arguments" ||
        isJsSourceFile(expr.getSourceFile())) return null;
    const binding = captureContextArguments(lowerer.fnStack);
    if (!binding) return null;
    const loc = locOf(expr), value: IrExpr = { kind: "varRef", localId: binding.id, type: DYN, loc: locOf(expr.expression) };
    const key: IrExpr = ts.isPropertyAccessExpression(expr) ? { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) }
      : lowerer.coerceToExpected(lowerer.lowerExpr(expr.argumentExpression), DYN);
    return { kind: "dynKeyGet", value, key, type: DYN, loc };
  }

  export function lowerElementAccess(lowerer: Lowerer, expr: ts.ElementAccessExpression): IrExpr {
    if (isImportMeta(expr.expression)) {
      const name = lowerer.foldedStringKeyOf(expr.argumentExpression);
      if (name === null) lowerer.unsupported("SC1090", expr, "import.meta with a runtime-computed key (use a statically-known metadata field)");
      return importMetaField(lowerer, expr, name);
    }

    // `a?.[i]`: the guard lowers as an optional-chain step around the
    // plain element read below.
    if (expr.questionDotToken && !lowerer.chainHandled.has(expr)) {
      return lowerer.lowerOptionalChain(expr);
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
    // Enum accesses in element clothing — `E["A"]` forward reads and
    // `E[0]` reverse-mapping reads — fold to constants (lower-enums.ts),
    // claimed before any receiver-kind dispatch can see the enum object.
    {
      const en = lowerEnumAccess(lowerer, expr);
      if (en) return en;
    }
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
    // Computed global reads share the stored global object's custom
    // properties. Symbol keys retain their identity-indexed store.
    if (!expr.questionDotToken && stdlibGlobalNameOf(lowerer, expr.expression) === "globalThis") {
      const symbol = globalSymbolKey(lowerer, expr.expression, expr.argumentExpression);
      if (symbol) return { kind: "libCall", fn: "dyn.globalSymbolGet", args: [symbol], type: DYN, loc: locOf(expr) };
      const key = lowerer.lowerExpr(expr.argumentExpression);
      const name: IrExpr = key.type.kind === "string" ? key : {
        kind: "libCall", fn: "dyn.toStringCoerce", args: [lowerer.coerceInto(expr.argumentExpression, key, DYN)], type: STRING, loc: locOf(expr),
      };
      return { kind: "dynKeyGet", value: lowerGlobalValue(lowerer, expr.expression), key: name, type: DYN, loc: locOf(expr) };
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
      const key = lowerEnvironmentKey(lowerer, expr.argumentExpression);
      if (key.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          expr.argumentExpression,
          "indexing process.env with non-string keys",
        );
      }
      const get: IrExpr = {
        kind: "libCall",
        fn: "process.envGet",
        args: [key],
        type: lowerer.envValueType(),
        loc: locOf(expr),
      };
      return lowerer.maybeNarrow(get, expr);
    }
    // Expando function members in element clothing (`foo[strMem]`,
    // `foo[_private]` where foo is a module-level function/callable const
    // and the key folds or is a unique-symbol const): the member's module
    // global — the dotted read's twin (lower-expando.ts).
    {
      const ex = expandoMemberRead(lowerer, expr);
      if (ex) return lowerer.maybeNarrow(ex, expr);
    }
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
      let receiver = lowerer.lowerExpr(expr.expression);
      const classInfo = receiver.type.kind === "classval" ? lowerer.classes.get(receiver.type.className) : undefined;
      if (receiver.type.kind === "func" || receiver.type.kind === "generator" ||
          ((receiver.type.kind === "array" || receiver.type.kind === "string" || receiver.type.kind === "bytes") && lowerer.dynConvertible(receiver.type)) ||
          (receiver.type.kind === "object" && lowerer.dynConvertible(receiver.type)) || isDynTypedRefType(receiver.type) ||
          (classInfo && (classInfo.callableBase || hasRuntimeStatics(classInfo) || isJsSourceFile(expr.getSourceFile()))) || ((receiver.type.kind === "map" || receiver.type.kind === "set") && lowerer.dynConvertible(receiver.type))) {
        const fnName = jsFuncNameOf(expr.expression);
        receiver = { kind: "dynFrom", value: receiver, type: DYN, loc: locOf(expr),
          ...(fnName !== null ? { fnName } : {}) };
      }
      // A page value (the page's `window`): its own symbol-keyed property, read through the untyped value.
      if (receiver.type.kind === "jsval" && nativeDyn()) receiver = lowerer.coerceToExpected(receiver, DYN);
      if (receiver.type.kind === "dyn") {
        const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
        return lowerer.maybeNarrow({ kind: "dynKeyGet", value: receiver, key, type: DYN, loc: locOf(expr) }, expr);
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
    if (isJsSourceFile(expr.getSourceFile())) {
      const receiver = tryLowerExpression(lowerer, expr.expression);
      if (receiver?.type.kind === "dyn") {
        const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
        const optional = hasOptionalChainGuard(expr.expression);
        return lowerer.maybeNarrow({ kind: "dynKeyGet", value: receiver, key,
          ...(optional ? { optional: true as const } : {}), type: DYN, loc: locOf(expr) }, expr);
      }
      if (receiver?.type.kind === "func" && lowerer.dynConvertible(receiver.type)) {
        const loc = locOf(expr);
        const fnName = jsFuncNameOf(expr.expression);
        const boxed: IrExpr = { kind: "dynFrom", value: receiver, type: DYN, loc, ...(fnName !== null ? { fnName } : {}) };
        const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
        return lowerer.maybeNarrow({ kind: "dynKeyGet", key, value: boxed, type: DYN, loc }, expr);
      }
      if (receiver?.type.kind === "array" || receiver?.type.kind === "bytes") receiverIr = receiver.type;
      if (receiver?.type.kind === "union") {
        const present = lowerer.stripUndefinedArm(receiver.type);
        if (present.kind === "array" || present.kind === "bytes") receiverIr = present;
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
      const key = recordKeyLiteralText(expr.argumentExpression) ?? recordKeyTypeLiteralText(lowerer, expr.argumentExpression);
      if (key !== null) {
        const target = classFieldTarget(lowerer, expr.expression, receiverIr, key);
        if (target) return lowerer.maybeNarrow(lowerer.fieldGetExpr(target, locOf(expr), expr), expr);
      }
      if (receiverIr.className === "%Error" || isDynTypedRefType(receiverIr)) {
        const receiver = lowerer.coerceToExpected(lowerer.lowerExpr(expr.expression), DYN);
        const key = lowerer.lowerExprExpecting(expr.argumentExpression, DYN);
        return lowerer.maybeNarrow({ kind: "dynKeyGet", value: receiver, key, type: DYN, loc: locOf(expr) }, expr);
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
        const opt = hasOptionalChainGuard(expr.expression);
        return lowerer.maybeNarrow(
          { kind: "dynKeyGet", key, ...(opt ? { optional: true as const } : {}), value: recv, type: DYN, loc: locOf(expr) },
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
        const helper = present.kind === "bytes"
          ? lowerer.narrowedArmHelper(recv.type.unionId, present, locOf(expr.expression))
          : null;
        recv = helper
          ? { kind: "call", callee: helper, args: [recv], type: present, loc: locOf(expr.expression) }
          : lowerer.maybeNarrow(recv, expr.expression);
      }
      // A typed-array .d.ts surface whose VALUE is an island handle
      // (`data()[0]` on a declared Uint8Array return — call results only
      // exit primitives eagerly): the engine element read, exiting at the
      // declared number type.
      if (recv.type.kind === "jsval") return islandElementRead(lowerer, expr, recv);
      // A possibly-missing number key (an array or for-of element) reads like
      // the array path's: undefined misses exactly as NaN does.
      const index = lowerElementIndex(lowerer, expr.argumentExpression);
      if (isJsSourceFile(expr.getSourceFile()) && recv.type.kind === "bytes") {
        return { kind: "dynKeyGet", value: lowerer.coerceInto(expr.expression, recv, DYN),
          key: index.type.kind === "f64" ? { kind: "toString", operand: index, type: STRING, loc: locOf(expr) } : index,
          type: DYN, loc: locOf(expr) };
      }
      if (index.type.kind === "dyn" && recv.type.kind === "bytes") {
        return { kind: "dynKeyGet", value: lowerer.coerceInto(expr.expression, recv, DYN), key: index, type: DYN, loc: locOf(expr) };
      }
      if (index.type.kind !== "f64") {
        lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
      }
      return { kind: "bytesIntrinsic", method: "get", receiver: recv, args: [index], type: F64, loc: locOf(expr) };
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
          const key = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
          const optional = hasOptionalChainGuard(expr.expression);
          return lowerer.maybeNarrow({
            kind: "dynKeyGet", value: obj, key,
            ...(optional ? { optional: true as const } : {}),
            type: DYN, loc: locOf(expr),
          }, expr);
        }
        if (obj.type.kind === "union" && lowerer.armTag(obj.type.unionId, UNDEFINED_T) >= 0) {
          // The checker sees the outer `arrays[i]` as a tuple when
          // noUncheckedIndexedAccess is disabled, but the lowered read is
          // still tuple | undefined. A nested tuple field must validate the
          // outer tag before recordGet; an unchecked unionNarrow would let a
          // missing outer element reach the record backend as a bad pointer.
          const present = lowerer.stripUndefinedArm(obj.type);
          const helper = present.kind === "record"
            ? lowerer.narrowedArmHelper(obj.type.unionId, present, locOf(expr.expression))
            : null;
          obj = helper
            ? { kind: "call", callee: helper, args: [obj], type: present, loc: locOf(expr.expression) }
            : lowerer.maybeNarrow(obj, expr.expression);
        } else if (obj.type.kind === "union") {
          // A union the checker has narrowed to the tuple (`typeof x.scale === "number"` returned early; the chain's non-nullish
          // type): the read goes through the tuple arm, not the union value.
          obj = lowerer.maybeNarrow(obj, expr.expression);
        }
        // A union of tuples with one element type (`readonly [number, number, number] | readonly [number, number, number,
        // number]`) is stored as an array, which a length test narrows to one of them.
        if (obj.type.kind === "array") {
          const index = lowerer.coerceToExpected(lowerer.lowerExpr(expr.argumentExpression), F64);
          return lowerer.maybeNarrow({ kind: "arrayGet", arr: obj, index, type: obj.type.elem, loc: locOf(expr) }, expr);
        }
        const idx = tupleLiteralIndex(expr.argumentExpression);
        if (idx === null) {
          const read = homogeneousTupleIndexRead(lowerer, expr, obj);
          if (read) return lowerer.maybeNarrow(read, expr);
          lowerer.unsupported(
            "SC1090",
            expr.argumentExpression,
            "tuple indexing with a non-literal index (tuples are fixed-shape — use t[0], t[1], ...)",
          );
        }
        const shapeId = obj.type.kind === "record" ? obj.type.shapeId : receiverIr.shapeId;
        const actualShape = lowerer.shapes.get(shapeId) ?? shape;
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
        return lowerer.isRuntimeOptionalField(shapeId, String(idx)) ? get : lowerer.maybeNarrow(get, expr);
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
    if (receiverIr !== null && (isUnitType(receiverIr) || receiverIr.kind === "void") || (lowerer.typeOf(expr.expression).flags & ts.TypeFlags.Never) !== 0) {
      const lowered = lowerer.lowerExpr(expr.expression);
      if (lowered.type.kind === "jsval") return islandElementRead(lowerer, expr, lowered);
    }
    if (receiverIr?.kind === "dyn" || receiverIr?.kind === "union" || receiverIr === null) {
      const lowered = lowerer.lowerExpr(expr.expression);
      const obj = (receiverIr?.kind === "dyn" ? pageValueReceiver(lowerer, expr.expression, lowered) : null) ?? lowered;
      // The same for a receiver typed by a union of units, or by nothing mappable.
      if (receiverIr?.kind !== "dyn" && obj.type.kind === "jsval") return islandElementRead(lowerer, expr, obj);
      // A generic mapped type can stay unresolved at this body use even
      // though its instantiated parameter has a concrete record ABI.
      // Dispatch from that stored shape, as the array fallback below does.
      if (receiverIr === null && obj.type.kind === "record") {
        const shape = lowerer.shapes.get(obj.type.shapeId);
        const index = tupleLiteralIndex(expr.argumentExpression);
        const field = shape?.tuple && index !== null ? shape.fields.find((field) => field.name === String(index)) : null;
        if (field) return lowerer.maybeNarrow({ kind: "recordGet", obj, shapeId: obj.type.shapeId, field: field.name, type: field.type, loc: locOf(expr) }, expr);
        if (shape && !shape.tuple) {
          return lowerer.lowerRecordKeyRead(expr, obj.type.shapeId, shape);
        }
      }
      // A view cast to a dynamic-keyed type (`(item as Record<string, unknown> | null)?.[key]`)
      // is erased: the VALUE is still the record (or class instance, or a
      // union of them with unit arms), and the keyed read goes through the
      // dyn representation of that value, exactly as `Object` property
      // lookup does on the object.
      const viewOfStatic = receiverIr?.kind === "dyn" && !isJsSourceFile(expr.getSourceFile()) &&
        (obj.type.kind === "record" || obj.type.kind === "union" || obj.type.kind === "object") && lowerer.dynConvertible(obj.type);
      if (obj.type.kind === "dyn" || obj.type.kind === "object" && obj.type.className === "%Error" || isDynTypedRefType(obj.type) || viewOfStatic) {
        const rawKey = lowerer.lowerExpr(expr.argumentExpression);
        // Number, bool, and DYN keys stringify (ToPropertyKey) — the
        // dyn-keyed read `catchWarning[warning.name]` where the property
        // chain itself lowered dyn.
        const key = rawKey.type.kind === "dyn" || rawKey.type.kind === "symbol" ||
          rawKey.type.kind === "union" && lowerer.dynConvertible(rawKey.type)
          ? lowerer.coerceToExpected(rawKey, DYN)
          : lowerRecordPropertyKey(lowerer, rawKey, expr.argumentExpression);
        if (key.type.kind === "string" || key.type.kind === "dyn") {
          const opt = hasOptionalChainGuard(expr.expression);
          return lowerer.maybeNarrow(
            { kind: "dynKeyGet", key, ...(opt ? { optional: true as const } : {}), value: lowerer.coerceToExpected(obj, DYN), type: DYN, loc: locOf(expr) },
            expr,
          );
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
      const value = narrowedUnionReceiver(lowerer, expr.expression, lowerer.lowerExpr(expr.expression), receiverIr);
      if (value.type.kind === "union") {
        let key = lowerer.lowerExpr(expr.argumentExpression);
        // A loop's number over an array is stored with the hole's undefined arm; the checker calls it a number.
        if (arrayLikeArms(lowerer, value.type.unionId)) key = lowerOptionalNumber(lowerer, key, locOf(expr.argumentExpression));
        // `ArrayLike<number>` element read, per arm.
        if (key.type.kind === "f64" && arrayLikeArms(lowerer, value.type.unionId)) {
          return { kind: "call", callee: arrayLikeHelper(lowerer, value.type.unionId, "get", locOf(expr)), args: [value, key], type: F64, loc: locOf(expr) };
        }
        if (key.type.kind === "f64") {
          const def = lowerer.unions.get(value.type.unionId);
          const presentArms = def?.arms.filter((arm) => !isUnitType(arm)) ?? [];
          if (presentArms.length === 1 && presentArms[0]?.kind === "string") {
            const property = runtimeOptionalElementKey(expr.argumentExpression);
            const receiver = property === null ? null : lowerer.runtimeOptionalPropertyReceiver(
              expr.expression,
              value,
              STRING,
              property,
            );
            if (receiver !== null) {
              return { kind: "strIntrinsic", method: "charAt", receiver, args: [key], type: STRING, loc: locOf(expr) };
            }
          }
          // A list that may be null (`const m = re.exec(s); m[1]`) in JavaScript, native: a group that took no part, or an
          // index past the end, reads undefined, and a null list throws as a member read does. The union's own keyed read
          // takes the element as present.
          if (presentArms.length === 1 && presentArms[0]?.kind === "array" && llvmLaneTarget() && isJsSourceFile(expr.getSourceFile())) {
            const list = lowerer.presentReceiver(expr.expression, value, presentArms[0], runtimeOptionalElementKey(expr.argumentExpression) ?? expr.argumentExpression.getText());
            const read = list && lowerSafeIndexRead(lowerer, list, key, locOf(expr));
            if (read) return read;
          }
        }
        if (key.type.kind === "string" || key.type.kind === "f64") {
          const lit = ts.isStringLiteral(expr.argumentExpression)
            ? expr.argumentExpression.text
            : null;
          // `entry[0]` / `entry["0"]` over a union of record layouts (one
          // interface whose optional fields gave two runtime layouts) with
          // numeric-named properties: a literal key is the property key's
          // canonical text, exactly the dotted read of that field.
          const literalKey = lit ?? (ts.isNumericLiteral(expr.argumentExpression) ? String(Number(expr.argumentExpression.text)) : null);
          if (literalKey !== null && (ts.isNumericLiteral(expr.argumentExpression) || ts.isStringLiteral(expr.argumentExpression))) {
            const arms = lowerer.unions.get(value.type.unionId)?.arms ?? [];
            if (arms.length > 0 && arms.every((arm) => arm.kind === "record" && !lowerer.shapes.get(arm.shapeId)?.tuple &&
                lowerer.shapes.get(arm.shapeId)?.fields.some((f) => f.name === literalKey))) {
              const dotted = lowerUnionProperty(lowerer, expr, literalKey);
              if (dotted) return lowerer.maybeNarrow(dotted, expr);
            }
          }
          const keyed = lowerUnionKeyedRead(lowerer, expr, value.type.unionId, value, key, lit);
          // JavaScript: an element the checker types as present (a regular expression match's group, `string`) can
          // still read undefined (a group that did not participate); the read keeps its undefined arm, never an
          // unchecked narrowing to the present type.
          if (keyed && isJsSourceFile(expr.getSourceFile()) && keyed.type.kind === "union" &&
              lowerer.armTag(keyed.type.unionId, UNDEFINED_T) >= 0) return keyed;
          if (keyed) return lowerer.maybeNarrow(keyed, expr);
        }
      }
    }
    if (receiverIr?.kind !== "array") {
      // JavaScript under native dyn: a computed read on a standard global object (Vue's reactivity, `Symbol[key]` for
      // every name Object.getOwnPropertyNames(Symbol) lists) reads the page's own global, as untyped code reads it.
      if (isJsSourceFile(expr.getSourceFile()) && nativeDyn() && browserTarget() && ts.isIdentifier(expr.expression) &&
          ["Symbol", "Math", "Reflect", "Object", "Number", "JSON", "Intl"].some((name) => lowerer.isStdlibGlobal(expr.expression as ts.Identifier, name))) {
        const global: IrExpr = { kind: "jsOp", op: "globalGet", name: expr.expression.text, args: [], type: JSVAL, loc: locOf(expr.expression) };
        const key = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
        return lowerer.maybeNarrow({ kind: "dynKeyGet", value: lowerer.coerceToExpected(global, DYN), key, type: DYN, loc: locOf(expr) }, expr);
      }
      {
        const receiver = tryLowerExpression(lowerer, expr.expression);
        // An `any`-typed binding whose value lowered as a string (`const v = event.target.value.replace(…)` with an
        // untyped event): a number index reads its UTF-16 code unit, or undefined out of range, exactly as JS does.
        if (receiver?.type.kind === "string" && receiverIr?.kind === "dyn") {
          const index = lowerer.lowerExpr(expr.argumentExpression);
          if (index.type.kind === "f64") {
            const optional = lowerer.withUndefinedArm(STRING);
            return lowerer.coerceToExpected(lowerOptionalStringIndex(lowerer, receiver, index, optional, locOf(expr)), DYN);
          }
        }
        // (A number or boolean receiver in JavaScript too: the else branch of `typeof value === "number"` in a
        // specialization for numbers, Babylon Lite's setUniformValue, where the slot can only hold undefined. The
        // untyped read throws for undefined and answers undefined for a number, as JavaScript does.)
        if (receiver?.type.kind === "dyn" || receiver && isJsSourceFile(expr.getSourceFile()) &&
            (receiver.type.kind === "union" || receiver.type.kind === "bytes" || receiver.type.kind === "f64" || receiver.type.kind === "bool") &&
            lowerer.dynConvertible(receiver.type) ||
            receiver && liveStaticsClassValue(lowerer, receiver.type, expr)) {
          const key = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
          return lowerer.maybeNarrow({ kind: "dynKeyGet", value: lowerer.coerceInto(expr.expression, receiver, DYN), key, type: DYN, loc: locOf(expr) }, expr);
        }
        if (receiver?.type.kind === "func" &&
            canBoxFuncIntoDyn(receiver.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
          const key = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
          if (key.type.kind === "string") {
            const boxed: IrExpr = { kind: "dynFrom", value: receiver, type: DYN, loc: locOf(expr.expression) };
            return lowerer.maybeNarrow({ kind: "dynKeyGet", key, value: boxed, type: DYN, loc: locOf(expr) }, expr);
          }
        }
      }
      if (receiverIr?.kind === "string") {
        // `s[i]` with a number index reads a UTF-16 code unit (charAt, the
        // UTF-16-exact runtime) at an integer index in range, and undefined
        // anywhere else in JavaScript. Without noUncheckedIndexedAccess the
        // checker types the read `string`; with experimentalUndefinedSlots
        // the read keeps its undefined arm (string | undefined), as an array
        // element read does, and the runtime-optional uses (optional chains,
        // `??`, member reads that throw) see it.
        // A receiver the checker narrowed past its undefined arm (`if (!words[0]) return;
        // words[0][0]`) lowers as the stored union: narrow it to the string it is here.
        const recv = lowerer.maybeNarrow(lowerer.lowerExpr(expr.expression), expr.expression);
        const rawIndex = lowerer.lowerExpr(expr.argumentExpression);
        const resultType = lowerer.mapTypeOf(lowerer.typeOf(expr));
        // A `number` index that may hold JavaScript's undefined (a parameter the runtime-optional analysis widened,
        // because a call passes it an element read: `kind(s, xs[i])`, an array method's callback): ToNumber gives NaN,
        // which is no index, so the read is undefined, as `s[undefined]` is. charAt would read NaN as 0: the read
        // takes the exact form whatever the option.
        const optionalIndex = rawIndex.type.kind === "union" &&
          (lowerer.unions.get(rawIndex.type.unionId)?.arms ?? []).every((a) => a.kind === "f64" || a.kind === "undefinedT");
        const index = optionalIndex ? lowerOptionalNumber(lowerer, rawIndex, locOf(expr.argumentExpression)) : rawIndex;
        if (index.type.kind === "f64" && recv.type.kind === "string") {
          if (resultType?.kind === "string") {
            // Undefined slots (opt-in): the read keeps its undefined arm. Off, charAt's "" stands for it (in-range
            // integer reads are exact, and the code-unit rewrites of char-unit-locals keep lexer loops on numbers);
            // the union form's comparisons go through dyn.compare, so it stays opt-in until they have a fast path.
            if (!undefinedSlots() && !optionalIndex && !untypedPageJs(expr) && !(exactStringIndex() && tellsMissingUnit(expr))) return { kind: "strIntrinsic", method: "charAt", receiver: recv, args: [index], type: STRING, loc: locOf(expr) };
            const optional: IrType = { kind: "union", unionId: lowerer.unions.intern([STRING, UNDEFINED_T]) };
            return lowerOptionalStringIndex(lowerer, recv, index, optional, locOf(expr));
          }
          if (resultType?.kind === "union") {
            const arms = lowerer.unions.get(resultType.unionId)?.arms;
            if (arms?.length === 2 && lowerer.armTag(resultType.unionId, STRING) >= 0 && lowerer.armTag(resultType.unionId, UNDEFINED_T) >= 0) {
              return lowerOptionalStringIndex(lowerer, recv, index, resultType, locOf(expr));
            }
          }
        }
        // An untyped index (yaml's lexer: `n += yield* this.pushIndicators(); line[n]`, the delegate's result untyped):
        // JavaScript's element read, as `s[k]` reads with any key (a code unit, length, a String.prototype member, or
        // undefined).
        if (index.type.kind === "dyn" && recv.type.kind === "string" && nativeDyn()) {
          return { kind: "dynKeyGet", value: lowerer.coerceToExpected(recv, DYN), key: index, type: DYN, loc: locOf(expr) };
        }
        lowerer.unsupported(
          "SC1090",
          expr,
          "string indexing with this index/result shape (expected a number index and a string or string | undefined result)",
        );
      }
      const held = unionRecordKeyRead(lowerer, expr, { loc: locOf(expr), key: (key, node) => lowerRecordPropertyKey(lowerer, key, node),
        readable: (shapeId, type) => recordKeyResultOk(lowerer, lowerer.shapes.get(shapeId)!, type),
        keys: literalUnionKeyTexts(lowerer, expr.argumentExpression),
        chain: (record, shapeId, key, keys, type) => literalKeyChain(lowerer, expr, record, shapeId, key, keys, type) });
      if (held) return lowerer.maybeNarrow(held, expr);
      // A builtin module's binding read by a computed key (`viaRequire[name]`): its object's read.
      if (ts.isIdentifier(expr.expression)) {
        const bound = builtinModuleBinding(lowerer, expr.expression);
        const object = bound && builtinNamespaceValue(lowerer, bound.module, bound.form, locOf(expr.expression));
        if (object) return { kind: "dynKeyGet", value: object, key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN), type: DYN, loc: locOf(expr) };
      }
      // Package JavaScript reading a module namespace by a computed key (`core.regexes[format]`): the namespace object's read.
      if (nativeDyn() && isJsSourceFile(expr.getSourceFile()) && ((lowerer.typeOf(expr.expression).getSymbol()?.flags ?? 0) & ts.SymbolFlags.ValueModule) !== 0) {
        const namespace = lowerer.lowerExpr(expr.expression);
        const object = namespace.type.kind === "dyn" ? namespace : namespace.type.kind === "moduleNs" ? lowerer.coerceToExpected(namespace, DYN) : null;
        if (object?.type.kind === "dyn") return { kind: "dynKeyGet", value: object, key: lowerer.lowerExprExpecting(expr.argumentExpression, DYN), type: DYN, loc: locOf(expr) };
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
      if (stored.type.kind !== "union") throw new InternalCompilerError("runtime-optional array source lost its union storage");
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
      const helper = present.kind === "array"
        ? lowerer.narrowedArmHelper(arr.type.unionId, present, locOf(expr.expression))
        : null;
      arr = helper
        ? { kind: "call", callee: helper, args: [arr], type: present, loc: locOf(expr.expression) }
        : lowerer.maybeNarrow(arr, expr.expression);
    } else if (arr.type.kind === "union" && receiverIr.kind === "array") {
      // A union the checker has narrowed to the array (`typeof x === "function" ? x(i) : x?.[i]` over `string[] | ((i) => string) | undefined`; the
      // optional chain's present arms): the read goes through the array arm.
      arr = lowerer.maybeNarrow(arr, expr.expression);
    }
    // The checker sees an array but the VALUE is an island handle (an
    // array-typed .d.ts surface: `parts()[0]` on a declared `string[]`
    // return, `issue.path[0]` on a declared member — arrays never exit
    // eagerly, so the call/member read stays jsval): the read rides
    // engine ops with the declared-element exit, never a static arrayGet
    // over a jsval (the validator ICE).
    if (arr.type.kind === "jsval") return islandElementRead(lowerer, expr, arr);
    // The checker sees an array but the VALUE lowered checked-dynamic (a
    // jsdoc-typed default export from a .js module — signature 14): the
    // read rides the dynCheck boundary when the array shape is one the checked-dynamic tree
    // can validate, and fences by name when it is not — an arrayGet over a
    // dyn receiver is never emitted (the validator ICE).
    if (arr.type.kind === "dyn") {
      if (canDynCheckTo(receiverIr, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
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
    // is undefined, whose property lookup misses just like NaN; keep that
    // value instead of rejecting a checker-number index with optional IR.
    let index = lowerElementIndex(lowerer, expr.argumentExpression);
    // An array that cannot box to dyn (island elements) reads by a checked
    // numeric index: a dyn key that is not a number is a TypeError, not a
    // property lookup.
    if (arr.type.kind === "array" && index.type.kind === "dyn" && !lowerer.dynConvertible(arr.type)) {
      index = lowerer.coerceToExpected(index, { kind: "f64" });
    }
    if (arr.type.kind === "array" && (index.type.kind === "dyn" ||
        isJsSourceFile(expr.getSourceFile()) && index.type.kind !== "f64" && lowerer.dynConvertible(index.type))) {
      return { kind: "dynKeyGet", value: lowerer.coerceToExpected(arr, DYN),
        key: index, type: DYN, loc: locOf(expr) };
    }
    if (index.type.kind !== "f64") {
      lowerer.unsupported("SC1090", expr.argumentExpression, "indexing with non-number keys");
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
    if (arr.type.kind === "array") {
      // A non-null assertion is the explicit proven-present form. Preserve
      // the dense getter's established bounds trap here; turning `xs[i]!`
      // into an optional union would change library ABI checks and the
      // existing catchable RangeError contract for an out-of-bounds assert.
      const provenPresent = ts.isNonNullExpression(expr.parent) && expr.parent.expression === expr;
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
      npmStaticPackageOfPath(expr.getSourceFile().fileName) !== null
    ) {
      const safe = lowerNpmStaticSafeIndexRead(lowerer, arr, index, locOf(expr));
      if (safe) return safe;
    }
    // A union-element read narrows like an identifier when the checker has
    // narrowed THIS occurrence (`if (a[0] !== undefined) use(a[0])` — tsc
    // narrows literal-index element accesses).
    return lowerer.maybeNarrow(
      { kind: "arrayGet", arr, index, type: elemT, loc: locOf(expr) },
      expr,
    );
  }

/** `o[k]` where the RECEIVER is an island value — a jsval-mapped checker
   * type, or an array/tuple-typed .d.ts surface whose lowered value is a
   * handle. The key marshals in (any JS key kind — the engine does its
   * own ToPropertyKey) and the result stays island, EXCEPT when the
   * checker declares the element a primitive (`parts()[0]` on a declared
   * `string[]`): those exit eagerly to the static type, exactly the
   * island property-read rule (trust-but-verify — a lying declaration
   * throws the catchable TypeError; tsc puts the `| undefined` of a
   * short-circuiting chain on the OUTERMOST expression, so chain tails
   * never map primitive here). Chain-handled reads (`v?.[0]`) stay jsval
   * — the chain's unit path is the engine's undefined. */
  function islandElementRead(lowerer: Lowerer, expr: ts.ElementAccessExpression, obj: IrExpr): IrExpr {
    const loc = locOf(expr);
    const key = lowerer.jsvalIn(lowerer.lowerExpr(expr.argumentExpression), expr.argumentExpression);
    const read: IrExpr = { kind: "jsOp", op: "getIdx", args: [obj, key], type: JSVAL, loc };
    if (!expr.questionDotToken) {
      const declared = pageExitDeclared(lowerer, expr);
      if (
        declared &&
        (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string" ||
          (declared.kind === "bytes" && declared.elem === "u8"))
      ) {
        return { kind: "jsExit", value: read, type: declared, loc };
      }
      return pageClassExit(lowerer, expr, read);
    }
    return read;
  }

  /** Whether a read's value is used so that undefined would throw right there: a receiver, a callee, what is spread or looped
   * over. */
  function neededPresent(node: ts.Expression): boolean {
    let child: ts.Node = node, parent = node.parent;
    while (ts.isParenthesizedExpression(parent) || ts.isNonNullExpression(parent)) { child = parent; parent = parent.parent; }
    if (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent) || ts.isCallExpression(parent)) return parent.expression === child && !parent.questionDotToken;
    return ts.isSpreadElement(parent) || ts.isForOfStatement(parent) && parent.expression === child;
  }

/** `r[k]` over a (non-tuple) record shape. A LITERAL key naming a declared
   * field is the bracket spelling of field access (the ONLY spelling tsc
   * permits for signature-declared fields under
   * noPropertyAccessFromIndexSignature) — an ordinary recordGet. Everything
   * else is a runtime-keyed read (recordKeyGet): declared fields answer
   * first via an emitted string-switch, index-signature shapes fall through
   * to the overflow map. The result type is the CHECKER's for the access —
   * the index signature's value type (dyn for `unknown`), or its
   * undefined-armed union under noUncheckedIndexedAccess. Every declared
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
    // The receiver lowers FIRST (both branches below read it, and JS
    // evaluates the receiver before the key).
    let obj = lowerer.lowerExpr(expr.expression);
    // A record-typed value the page holds (a parameter of a callback the page calls, as page React's
    // state updaters): the page's own keyed read, as on any page value.
    if (obj.type.kind === "jsval") return islandElementRead(lowerer, expr, obj);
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
      if (dk.type.kind === "union" && lowerer.dynConvertible(dk.type)) dk = lowerer.coerceToExpected(dk, DYN);
      if (dk.type.kind !== "symbol" && dk.type.kind !== "dyn") dk = lowerRecordPropertyKey(lowerer, dk, keyNode);
      if (dk.type.kind !== "string" && dk.type.kind !== "symbol" && dk.type.kind !== "dyn") {
        lowerer.unsupported("SC1090", keyNode, "indexing records with non-string or non-number keys");
      }
      const read: IrExpr = { kind: "dynKeyGet", key: dk, value: obj, type: DYN, loc };
      // Absence probes must keep the checked-dynamic undefined produced by
      // a missing key. The ordinary read narrows to the checker's declared
      // index value (and therefore validates it); ===/!==, ||, and ?? need
      // to observe the missing value instead of throwing during that check.
      return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
    }
    if (litKey !== null) {
      const nominal = representedClassFieldTarget(lowerer, expr.expression, litKey, obj);
      if (nominal) {
        const read = lowerer.fieldGetExpr(nominal, loc, expr);
        return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
      }
    }
    if (hasClassPayload(lowerer, obj.type)) {
      lowerer.unsupported("SC1090", expr, "computed property reads through structural views of class instances (use a declared literal key)");
    }
    // Predicates can strengthen optional fields without changing the
    // receiver's stored layout. Use that layout for bracket reads just as
    // fieldTarget does for the corresponding dot reads.
    if (obj.type.kind === "record") {
      const actualShape = lowerer.shapes.get(obj.type.shapeId);
      if (!actualShape) throw new InternalCompilerError("record receiver is missing its stored shape");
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
    }
    // A key whose checker type is a UNION of literals, each a declared field
    // (`f[key]` with `key: "_fragmentSlots" | "_vertexSlots"`, or `entry[i]`
    // with `i: 0 | 1 | 2`): the read is one of those fields (literalKeyChain),
    // so the other fields never constrain it.
    const unionKeys = literalUnionKeyTexts(lowerer, keyNode);
    if (unionKeys && !shape.indexValue && unionKeys.every((k) => shape.fields.some((f) => f.name === k))) {
      const resultT = lowerer.mapTypeOf(lowerer.typeOf(expr));
      const keyIr = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(keyNode), keyNode);
      if (resultT && keyIr.type.kind === "string") {
        const objLocal = lowerer.declareHiddenLocal("%kobj", obj.type);
        const keyLocal = lowerer.declareHiddenLocal("%kkey", STRING);
        const objRef: IrExpr = { kind: "varRef", localId: objLocal.id, type: obj.type, loc };
        const keyRef: IrExpr = { kind: "varRef", localId: keyLocal.id, type: STRING, loc };
        const chain = literalKeyChain(lowerer, expr, objRef, shapeId, keyRef, unionKeys, resultT);
        return {
          kind: "seqExpr",
          stmts: [
            { kind: "varDecl", localId: objLocal.id, init: obj, loc },
            { kind: "varDecl", localId: keyLocal.id, init: keyIr, loc },
          ],
          result: chain,
          type: resultT,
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
    if (key.type.kind === "union" &&
        !lowerer.unions.get(key.type.unionId)?.arms.some((arm) => arm.kind === "symbol" || arm.kind === "dyn")) {
      key = lowerRecordPropertyKey(lowerer, key, keyNode);
    }
    if ((key.type.kind === "symbol" || key.type.kind === "dyn" || key.type.kind === "union") &&
        lowerer.dynConvertible(key.type) && lowerer.dynConvertible(obj.type)) {
      const read: IrExpr = { kind: "dynKeyGet", value: lowerer.coerceToExpected(obj, DYN),
        key: lowerer.coerceToExpected(key, DYN), type: DYN, loc };
      return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
    }
    // Runtime NUMBER keys ride the JS-exact formatter (o[n] is o[String(n)]
    // in JS — the number-keyed-signature access path).
    key = lowerRecordPropertyKey(lowerer, key, keyNode);
    // A dynamic key into a string-keyed record (React Compiler strips the
    // annotations that typed it): o[k] is o[String(k)] for every non-symbol
    // key. A symbol key reads a string-keyed record's "Symbol(...)" entry
    // instead of undefined; such keys never occur on these records.
    if (key.type.kind === "jsval") key = { kind: "dynFromJsval", value: key, type: DYN, loc: locOf(keyNode) } as IrExpr;
    if (key.type.kind === "dyn") key = { kind: "libCall", fn: "dyn.stringConstructor", args: [key], type: STRING, loc: locOf(keyNode) };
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
    // The DECLARED result type of the access — the index signature's value
    // type (armed with undefined under noUncheckedIndexedAccess), or the
    // declared fields' one common type on signature-free shapes (tsc's
    // keyof check proved membership; a smuggled miss traps). The checker
    // may have NARROWED this occurrence (assignment CFA on literal keys) —
    // maybeNarrow bridges to the narrowed arm exactly like a field read.
    let declared: IrType | null = null;
    if (shape.indexValue) {
      declared = shape.indexValue;
      // The checker's own type for this access already admits undefined (the
      // tail of an optional chain such as `m?.meshes?.[id]`, whose result is
      // `T | undefined`), or its destination does (`const x: T | undefined =
      // r[k]`, `return r[k]` in a `T | undefined` function), or the program guards the read with `?.` (`r[k]?.n`): a missing key then reads JS's undefined, observable
      // by the program, instead of the typed-slot TypeError.
      const guardedByChain = (() => {
        const parent = expr.parent;
        return parent !== undefined && (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent) || ts.isCallExpression(parent)) &&
          parent.expression === expr && parent.questionDotToken !== undefined;
      })();
      const absenceObserved = (() => {
        let node: ts.Node = expr, parent = node.parent;
        while (parent !== undefined && ts.isParenthesizedExpression(parent)) { node = parent; parent = parent.parent; }
        if (parent === undefined) return false;
        if (ts.isBinaryExpression(parent)) {
          const op = parent.operatorToken.kind;
          if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.AmpersandAmpersandToken) return parent.left === node;
          return op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
            op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken;
        }
        return ts.isPrefixUnaryExpression(parent) && parent.operator === ts.SyntaxKind.ExclamationToken ||
          (ts.isIfStatement(parent) || ts.isConditionalExpression(parent)) && (ts.isIfStatement(parent) ? parent.expression : parent.condition) === node;
      })() && expr.questionDotToken !== undefined;
      // A read the function returns, where the function's runtime result
      // admits undefined though the checker's does not: a generic instance
      // whose body returns an index-signature read (upstream 56e472a225).
      const returnedIntoOptional = (() => {
        let node: ts.Node = expr, parent = node.parent;
        while (parent !== undefined && (ts.isParenthesizedExpression(parent) ||
            ts.isConditionalExpression(parent) && parent.condition !== node)) { node = parent; parent = parent.parent; }
        if (parent === undefined || !(ts.isReturnStatement(parent) || ts.isArrowFunction(parent) && parent.body === node)) return false;
        const ret = lowerer.ctx?.returnType;
        const result = ret?.kind === "promise" ? ret.inner : ret;
        return result?.kind === "union" && lowerer.armTag(result.unionId, UNDEFINED_T) >= 0;
      })();
      const checkerAdmitsUndefined = !includeUndefined && declared.kind !== "dyn" && (guardedByChain || absenceObserved || returnedIntoOptional ||
        [lowerer.typeOf(expr), lowerer.checker.getContextualType(expr)].some((ty) =>
          ty !== undefined && ts.constituentTypes(ty).some((t) => (t.flags & ts.TypeFlags.Undefined) !== 0)));
      if (declared.kind !== "dyn" && (includeUndefined || checkerAdmitsUndefined || untypedPageJs(expr) || tsUntyped() && !neededPresent(expr) || lowerer.program.getCompilerOptions().noUncheckedIndexedAccess)) {
        declared = lowerer.withUndefinedArmOf(declared);
        if (!declared) lowerer.badType(expr, lowerer.typeOf(expr));
      }
    } else if (
      shape.fields.length > 0 &&
      shape.fields.every((f) => typeEquals(f.type, shape.fields[0]!.type))
    ) {
      declared = shape.fields[0]!.type;
    }
    if (!declared && isJsSourceFile(expr.getSourceFile()) && recordKeyResultOk(lowerer, shape, DYN)) declared = DYN;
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
      type: declared,
      loc,
    };
    return includeUndefined ? read : lowerer.maybeNarrow(read, expr);
  }

  /** ToPropertyKey for represented record keys. Missing array-derived string
   * values remain real undefined values, whose JavaScript property spelling
   * is the string "undefined". */
  export function lowerRecordPropertyKey(lowerer: Lowerer, key: IrExpr, node: ts.Expression): IrExpr {
    if (key.type.kind === "union" && lowerer.dynConvertible(key.type)) {
      return { kind: "libCall", fn: "dyn.toStringCoerce", args: [lowerer.coerceInto(node, key, DYN)], type: STRING, loc: key.loc };
    }
    if (
      key.type.kind === "f64" || key.type.kind === "bool" || key.type.kind === "dyn" ||
      lowerer.runtimeOptionalWidening(key.type, STRING) !== null
    ) {
      return lowerer.ensureString(key, node);
    }
    return key;
  }

  /** A keyed read used only to observe absence (`if (map[k])`, or the left
   * side of `||`/`??`). JavaScript answers undefined for missing record keys
   * and array indices even when noUncheckedIndexedAccess is disabled. Keep
   * that value in an explicit union until the surrounding guard/default has
   * consumed it; ordinary unchecked reads retain the typed trap. Assertions
   * around the read are erased here because this context handles the missing
   * arm instead of consuming it as the asserted type. */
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
  function inTypeGuard(expr: ts.Node): boolean {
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
  function isReceiver(expr: ts.Expression): boolean {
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

  export function lowerAbsenceProbe(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
    let expr = node;
    while (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isTypeAssertion(expr)) {
      expr = expr.expression;
    }
    // A conditional whose arm is an absent read (`(k === undefined ? undefined : table[k]) ?? fallback`): each arm
    // probes on its own, and the conditional answers the arms' common type with its undefined arm.
    if (ts.isConditionalExpression(expr)) {
      const whenTrue = lowerAbsenceProbe(lowerer, expr.whenTrue);
      const whenFalse = lowerAbsenceProbe(lowerer, expr.whenFalse);
      if (!whenTrue && !whenFalse) return null;
      const mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
      const type = mapped && (mapped.kind === "union" && lowerer.armTag(mapped.unionId, UNDEFINED_T) >= 0 ? mapped : lowerer.withUndefinedArmOf(mapped));
      if (!type) return null;
      const loc = locOf(expr);
      return { kind: "ternary", cond: lowerer.lowerCondition(expr.condition),
        then: lowerer.coerceToExpected(whenTrue ?? lowerer.lowerExpr(expr.whenTrue), type),
        else_: lowerer.coerceToExpected(whenFalse ?? lowerer.lowerExpr(expr.whenFalse), type), type, loc };
    }
    if (ts.isIdentifier(expr)) return rawUntypedRead(lowerer, expr);
    if (ts.isPropertyAccessExpression(expr)) {
      // The tail of an optional chain (`a?.b.c`) is absent when the chain
      // short-circuits: the chain's own lowering answers that undefined and
      // reads the field, with its absence, off a present receiver. A field
      // target here would read `.c` off the short-circuited `a?.b` and throw
      // (after upstream e1cccda60b).
      if (!expr.questionDotToken && hasOptionalChainGuard(expr.expression)) return null;
      // A namespace's member (`uri.scheme === Schemas.file`) is a binding of its own, not a field of an object.
      if (isNamespaceReference(lowerer, expr.expression)) return null;
      const held = rawUntypedRead(lowerer, expr);
      if (held) return held;
      // (experimentalTsUntyped: a member of a value whose interface is untyped, `environment.port === undefined`.)
      if (tsUntyped() && lowerer.mapTypeOf(lowerer.typeOf(expr.expression))?.kind === "dyn") {
        const read = lowerer.lowerExpr(expr);
        return read.kind === "dynCheck" && read.value.type.kind === "dyn" ? read.value : read;
      }
      const target = lowerer.fieldTarget(expr);
      if (target?.container === "class" && target.fieldType.kind === "union" &&
          lowerer.unions.get(target.fieldType.unionId)?.arms.some(isUnitType)) {
        return lowerer.fieldGetExpr(target, locOf(expr), expr);
      }
      if (target?.container !== "recordOvf") return null;
      // A JS file-scope object-literal global is record-shaped to the
      // checker but stored in the checked-dynamic tree to preserve object
      // identity. Reuse the normal dyn-aware field read; constructing a
      // recordKeyGet here would give the validator a dyn receiver.
      if (target.obj.type.kind === "dyn") {
        return lowerer.fieldGetExpr(target, locOf(expr), expr);
      }
      if (
        target.fieldType.kind === "union" &&
        lowerer.armTag(target.fieldType.unionId, UNDEFINED_T) >= 0
      ) {
        return null;
      }
      const type = lowerer.withUndefinedArmOf(target.fieldType);
      if (!type) return null;
      return {
        kind: "recordKeyGet",
        obj: target.obj,
        shapeId: target.shapeId,
        key: { kind: "strLit", value: target.field, type: STRING, loc: locOf(expr) },
        overflowOnly: true,
        type,
        loc: locOf(expr),
      };
    }
    if (!ts.isElementAccessExpression(expr)) return null;
    // An optional-chain step lowers through the chain (its receiver is the
    // chain's narrowed value and its result type already admits undefined).
    // A step whose receiver is itself a guarded keyed read (`a[k]?.[j]`) lowers
    // through the chain: its receiver is the chain's narrowed value.
    if (expr.questionDotToken) {
      let recv: ts.Expression = expr.expression;
      while (ts.isParenthesizedExpression(recv) || ts.isNonNullExpression(recv)) recv = recv.expression;
      if (ts.isElementAccessExpression(recv)) return null;
    }

    const cachedModule = lowerRequireCacheElement(lowerer, expr);
    if (cachedModule) return cachedModule;

    const header = lowerer.lowerHttpHeadersElement(expr);
    if (header) return header;

    const receiverT = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
    if (receiverT?.kind === "record") {
      const shape = lowerer.shapes.get(receiverT.shapeId);
      if (shape && !shape.tuple && shape.indexValue && shape.indexValue.kind !== "dyn") {
        return lowerer.lowerRecordKeyRead(expr, receiverT.shapeId, shape, true);
      }
      return null;
    }
    if (receiverT?.kind === "bytes") {
      const bytes = lowerer.lowerExpr(expr.expression);
      const at = lowerer.lowerExpr(expr.argumentExpression);
      if (bytes.type.kind !== "bytes" || at.type.kind !== "f64") return null;
      return lowerSafeBytesRead(lowerer, bytes, at, locOf(expr));
    }
    if (receiverT?.kind !== "array") return null;
    const arr = lowerer.lowerExpr(expr.expression);
    if (arr.type.kind !== "array") return null;
    const index = lowerer.lowerExpr(expr.argumentExpression);
    if (index.type.kind !== "f64") return null;
    return lowerSafeIndexRead(lowerer, arr, index, locOf(expr));
  }

  /** The compile-time string spelling of a record key literal: a string
   * literal's text, or a NON-NEGATIVE numeric literal's canonical JS
   * spelling (`1` → "1", `1e21` → "1e+21" — String(Number(text)), which is
   * exactly the key JS derives; negative/computed keys stay runtime
   * expressions and canonicalize through ensureString instead). Null for
   * everything else. */
  function recordKeyLiteralText(node: ts.Expression): string | null {
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isNumericLiteral(node)) return String(Number(node.text));
    return null;
  }

  /** The compile-time key an IDENTIFIER's TYPE proves: a key variable whose
   * (narrowed) type is one string/number literal — `const k: "a" = …; o[k]`,
   * and the generic-body form where k's type is a keyof-constrained
   * parameter bound to a literal (`pick(o, "a")`'s instance reads `o[k]`
   * with K = "a", resolved through typeParamTsBindings). Identifier reads
   * are pure, so the static field read may skip evaluating the key exactly
   * like a syntactic literal. Null anywhere the type keeps more than one
   * key. */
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

  /** Can every value a dynamic key can reach (declared fields + the
   * overflow) surface as the read's result type? dyn results need
   * dyn-convertible fields (JSON-safe, with the undefined arm allowed at
   * the top — an optional field's undefined becomes the undefined dyn
   * value, exactly what the missing-key path produces); typed results need
   * each field to be the type itself or one of its arms, and the overflow
   * value to be the type or wrappable into it. */
  function recordKeyResultOk(lowerer: Lowerer, shape: IrRecordShape, type: IrType): boolean {
    const surfaces = (t: IrType): boolean =>
      typeEquals(t, type) ||
      (type.kind === "union" && lowerer.armTag(type.unionId, t) >= 0) ||
      exactUnionWidening(lowerer, t, type) ||
      (type.kind === "dyn" && lowerer.dynConvertible(t));
    if (!shape.fields.every((f) => surfaces(f.type))) return false;
    if (shape.indexValue) {
      if (type.kind === "dyn") return shape.indexValue.kind === "dyn";
      if (!surfaces(shape.indexValue)) return false;
    }
    return true;
  }

  function exactUnionWidening(lowerer: Lowerer, from: IrType, to: IrType): boolean {
    if (from.kind !== "union" || to.kind !== "union") return false;
    const source = lowerer.unions.get(from.unionId);
    const target = lowerer.unions.get(to.unionId);
    return !!source && !!target && unionWideningTags(source.arms, target.arms) !== null;
  }

/** The literal index of a tuple access, or null when the expression isn't
   * a non-negative integer literal (parentheses tolerated — tsc's own
   * literal-index typing accepts them). */
  function tupleLiteralIndex(node: ts.Expression): number | null {
    let e: ts.Expression = node;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (!ts.isNumericLiteral(e)) return null;
    const n = Number(e.text);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

/** The receiver of a typed-array element store whose checker type is the typed array but whose value is held in a
 * wider slot (a JavaScript field first assigned in a method is undefined-armed): narrowed to the typed array,
 * checked, as a read narrows it; any other receiver as it is. */
function typedArrayStoreReceiver(lowerer: Lowerer, node: ts.Expression, value: IrExpr, mapped: IrType): IrExpr {
  if (value.type.kind !== "union") return value;
  if (mapped.kind !== "bytes" || !lowerer.unions.get(value.type.unionId)?.arms.some((a) => typeEquals(a, mapped))) return value;
  return lowerer.coerceInto(node, value, mapped);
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
function untypedCompound(lowerer: Lowerer, op: CompoundOp, old: IrExpr, rhs: IrExpr, slot: IrType, target: ts.Expression, rhsNode: ts.Expression, loc: SrcLoc): IrExpr | null {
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
function indexedRecordEntry(lowerer: Lowerer, target: ts.ElementAccessExpression, lowered: IrExpr, save: (value: IrExpr, name: string) => IrExpr, loc: SrcLoc): { read: IrExpr; slot: IrType; write: (value: IrExpr) => IrStmt } | null {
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

/** `a[i] op= rhs` over native arrays and byte views. A compound assignment
 * evaluates the receiver and index, reads the old element, evaluates rhs,
 * then writes. Capture each stage so a call in the index or rhs cannot
 * change the target or the value used by the operator. The expression yields
 * the computed value before a typed array or Buffer coerces it for storage. */
export function lowerElementCompound(lowerer: Lowerer, expr: ts.BinaryExpression, op: CompoundOp, targetOverride?: ts.ElementAccessExpression): IrExpr {
  const target = targetOverride ?? expr.left as ts.ElementAccessExpression;
  fenceNodeModuleMutation(lowerer, target, "assignment");
  const loc = locOf(expr);
  const lowered = lowerer.lowerExpr(target.expression);
  const checked = pageValueReceiver(lowerer, target.expression, lowered) ?? lowered;
  if (checked?.type.kind === "dyn" && (isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled())) {
    const stmts: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
      return varRef(local.id, value.type, loc);
    };
    const receiver = save(checked, "%compoundReceiver");
    const member = lowerDynMemberKey(lowerer, target);
    const saved = member.kind === "name" ? null : save(member.key, "%compoundKey");
    const key = (): IrExpr => saved === null ? { ...member.key } : member.kind === "number" ? { kind: "dynFrom", value: saved, type: DYN, loc } : saved;
    const old = save({ kind: "dynKeyGet", value: receiver, key: key(), type: DYN, loc }, "%compoundOld");
    const rhs = lowerer.lowerExprExpecting(expr.right, DYN);
    const numeric = ["-", "*", "/", "%", "**"].includes(op);
    const value = save({ kind: "libCall", fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
      args: op === "+" ? [old, rhs] : [old, rhs, strLit(op, loc)], type: DYN, loc }, "%compoundResult");
    stmts.push({ kind: "exprStmt", expr: { kind: "libCall", fn: saved === null ? "dyn.keySet" : "dyn.keySetComputed", args: [receiver, key(), value], type: VOID, loc }, loc });
    return { kind: "seqExpr", stmts, result: value, type: DYN, loc };
  }
  // A union of typed-array kinds (`Float32Array | Float64Array`): receiver,
  // index and right-hand side evaluate once; each arm runs the single-kind
  // compound on its narrowed receiver.
  if (checked.type.kind === "union") {
    const unionId = checked.type.unionId;
    const arms = lowerer.unions.get(unionId)?.arms ?? [];
    if (arms.length >= 2 && arms.every((arm) => arm.kind === "bytes")) {
      const stmts: IrStmt[] = [];
      const hold = (value: IrExpr, name: string): (() => IrExpr) => {
        const local = lowerer.declareHiddenLocal(name, value.type);
        stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
        return () => varRef(local.id, value.type, loc);
      };
      const receiver = hold(checked, "%compoundUnionReceiver");
      const index = hold(lowerer.lowerExpr(target.argumentExpression), "%compoundUnionIndex");
      const rhs = hold(lowerer.lowerExpr(expr.right), "%compoundUnionRhs");
      let result: IrExpr | null = null;
      for (let tag = arms.length - 1; tag >= 0; tag--) {
        const arm = arms[tag]!;
        lowerer.exprSubstitutions.set(target.expression, () => ({ kind: "unionNarrow", unionId, tag, value: receiver(), type: arm, loc }));
        lowerer.exprSubstitutions.set(target.argumentExpression, index);
        lowerer.exprSubstitutions.set(expr.right, rhs);
        let armResult: IrExpr;
        try {
          armResult = lowerElementCompound(lowerer, expr, op);
        } finally {
          lowerer.exprSubstitutions.delete(target.expression);
          lowerer.exprSubstitutions.delete(target.argumentExpression);
          lowerer.exprSubstitutions.delete(expr.right);
        }
        result = result === null ? armResult : {
          kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: receiver(), type: BOOL, loc },
          then: armResult, else_: result, type: armResult.type, loc,
        };
      }
      return { kind: "seqExpr", stmts, result: result!, type: result!.type, loc };
    }
  }
  // Number fields of a closed record named by a key of literal type (`player.resources[kind] += carry`).
  const keyed = literalKeyRecord(lowerer, checked, target.argumentExpression);
  const keyedNames = keyed && literalKeyNames(lowerer, target.argumentExpression, keyed.shapeId);
  if (keyed && keyedNames?.every((name) => lowerer.shapes.get(keyed.shapeId)!.fields.find((f) => f.name === name)!.type.kind === "f64")) {
    const stmts: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
      return varRef(local.id, value.type, loc);
    };
    const receiver = save(lowerer.coerceInto(target.expression, checked, keyed), "%compoundReceiver");
    const key = save(lowerer.lowerExprExpecting(target.argumentExpression, STRING), "%compoundKey");
    const old = save(literalKeyRead(lowerer, target, receiver, key, keyed.shapeId, keyedNames, F64, loc), "%compoundOld");
    const rhs = lowerOptionalNumber(lowerer, lowerer.lowerExpr(expr.right), loc);
    const value: IrExpr | null = rhs.type.kind === "f64" ? { kind: "bin", op, left: old, right: rhs, type: F64, loc } : untypedCompound(lowerer, op, old, rhs, F64, target, expr.right, loc);
    if (value === null) lowerer.unsupported("SC1043", expr);
    const result = save(value, "%compoundResult");
    stmts.push(literalKeyWrite(lowerer, target, receiver, key, keyed.shapeId, keyedNames, result, loc));
    return { kind: "seqExpr", stmts, result, type: F64, loc };
  }
  const tupleResult = lowerTupleCompound(lowerer, expr, op, target, checked);
  if (tupleResult) return tupleResult;
  {
    const stmts: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
      return varRef(local.id, value.type, loc);
    };
    const entry = indexedRecordEntry(lowerer, target, checked, save, loc);
    if (entry) {
      const old = save(entry.read, "%compoundOld"), rhs = save(lowerer.lowerExpr(expr.right), "%compoundRhs");
      const left = lowerOptionalNumber(lowerer, old, loc), right = lowerOptionalNumber(lowerer, rhs, loc);
      const value: IrExpr | null = op === "+" && entry.slot.kind === "string"
        ? { kind: "strConcat", left: lowerer.ensureString(old, target), right: lowerer.ensureString(rhs, expr.right), type: STRING, loc }
        : left.type.kind === "f64" && right.type.kind === "f64" ? { kind: "bin", op, left, right, type: F64, loc }
        : bigintCompound(op, old, rhs, loc) ?? untypedCompound(lowerer, op, left, right, entry.slot, target, expr.right, loc);
      if (value === null) lowerer.unsupported("SC1043", expr);
      const result = save(value, "%compoundResult");
      stmts.push(entry.write(result));
      return { kind: "seqExpr", stmts, result, type: result.type, loc };
    }
  }
  // An undefined-armed receiver (a JavaScript field first assigned in a method) stores through its present arm,
  // narrowed below.
  const present = checked.type.kind === "union" && lowerer.armTag(checked.type.unionId, UNDEFINED_T) >= 0 ? lowerer.stripUndefinedArm(checked.type) : null;
  const receiverType = checked.type.kind === "array" || checked.type.kind === "bytes" ? checked.type
    : present?.kind === "array" || present?.kind === "bytes" ? present : lowerer.mapTypeOf(lowerer.typeOf(target.expression));
  if (receiverType?.kind !== "array" && receiverType?.kind !== "bytes") {
    lowerer.unsupported("SC1090", target, "compound assignment to non-array elements");
  }
  let receiver = checked;
  if (receiver.type.kind === "union" && lowerer.armTag(receiver.type.unionId, UNDEFINED_T) >= 0) {
    const present = lowerer.stripUndefinedArm(receiver.type);
    const helper = present.kind === receiverType.kind
      ? lowerer.narrowedArmHelper(receiver.type.unionId, present, locOf(target.expression))
      : null;
    if (helper) receiver = { kind: "call", callee: helper, args: [receiver], type: present, loc: locOf(target.expression) };
  }
  if (receiver.type.kind !== receiverType.kind) {
    lowerer.unsupported("SC1090", target.expression, "compound assignment through a non-native array or byte view");
  }
  let index = lowerElementIndex(lowerer, target.argumentExpression);
  // A checked-dynamic key (`out[json.slot] += n`) exits as the number it is declared to be.
  if (index.type.kind === "dyn") index = lowerer.coerceToExpected(index, F64);
  if (index.type.kind !== "f64") lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
  const receiverLocal = lowerer.declareHiddenLocal("%compoundArray", receiver.type);
  const indexLocal = lowerer.declareHiddenLocal("%compoundIndex", F64);
  const receiverRef = (): IrExpr => varRef(receiverLocal.id, receiver.type, loc);
  const indexRef = (): IrExpr => varRef(indexLocal.id, F64, loc);
  const oldValue: IrExpr = receiver.type.kind === "array"
    ? arrayValueRead(lowerer, receiverRef(), indexRef(), receiver.type.elem, locOf(target))
    : { kind: "bytesIntrinsic", method: "get", receiver: receiverRef(), args: [indexRef()], type: F64, loc: locOf(target) };
  const oldLocal = lowerer.declareHiddenLocal("%compoundOld", oldValue.type);
  const oldRef = (): IrExpr => varRef(oldLocal.id, oldValue.type, loc);
  const rhs = lowerer.lowerExpr(expr.right);
  const elementType = receiver.type.kind === "array" ? receiver.type.elem : F64;
  const valueType = elementType.kind === "union" && lowerer.armTag(elementType.unionId, UNDEFINED_T) >= 0
    ? lowerer.stripUndefinedArm(elementType)
    : elementType;
  // An untyped right side of a number array's `+=` can be text: it adds as JavaScript does, and the array takes only a number.
  const untyped = rhs.type.kind === "dyn" && (isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled());
  const untypedSum = untyped && op === "+" && receiver.type.kind === "array" && valueType.kind === "f64";
  const numericRhs = untyped && !untypedSum && (receiver.type.kind === "bytes" || valueType.kind === "f64")
    ? { kind: "libCall" as const, fn: "dyn.toNumberCoerce" as const, args: [rhs], type: F64, loc }
    : lowerOptionalNumber(lowerer, rhs, loc);
  let computed: IrExpr;
  if (op === "+" && valueType.kind === "string") {
    computed = { kind: "strConcat", left: lowerer.ensureString(oldRef(), target), right: lowerer.ensureString(rhs, expr.right), type: STRING, loc };
  } else if (valueType.kind === "f64" && numericRhs.type.kind === "f64") {
    computed = { kind: "bin", op, left: lowerOptionalNumber(lowerer, oldRef(), loc), right: numericRhs, type: F64, loc };
  } else if (untypedSum) {
    const sum: IrExpr = { kind: "libCall", fn: "dyn.add", args: [lowerer.coerceToExpected(oldRef(), DYN), rhs], type: DYN, loc };
    computed = { kind: "dynCheck", value: sum, type: F64, loc };
  } else if (bigintCompound(op, oldRef(), rhs, loc)) {
    computed = bigintCompound(op, oldRef(), rhs, loc)!;
  } else if (valueType.kind === "dyn" && isJsSourceFile(expr.getSourceFile())) {
    const left = lowerer.coerceToExpected(oldRef(), DYN), right = lowerer.coerceToExpected(rhs, DYN);
    const numeric = ["-", "*", "/", "%", "**"].includes(op);
    computed = { kind: "libCall", fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
      args: op === "+" ? [left, right] : [left, right, strLit(op, loc)], type: DYN, loc };
  } else {
    const value = untypedCompound(lowerer, op, lowerOptionalNumber(lowerer, oldRef(), loc), rhs, valueType, target, expr.right, loc);
    if (value === null) lowerer.unsupported("SC1043", expr);
    computed = value;
  }
  const resultLocal = lowerer.declareHiddenLocal("%compoundResult", computed.type);
  const resultRef = (): IrExpr => varRef(resultLocal.id, computed.type, loc);
  const write: IrStmt = receiver.type.kind === "array"
    ? arrayValueStore(lowerer, receiverRef(), indexRef(), resultRef(), receiver.type.elem, loc)
    : { kind: "bytesSet", arr: receiverRef(), index: indexRef(), value: resultRef(), loc };
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
      { kind: "varDecl", localId: indexLocal.id, init: index, loc },
      { kind: "varDecl", localId: oldLocal.id, init: oldValue, loc },
      { kind: "varDecl", localId: resultLocal.id, init: computed, loc },
      write,
    ],
    result: resultRef(),
    type: computed.type,
    loc,
  };
}

/** Checked member assignment evaluates the reference before its RHS and
   * yields the original assigned value, including in a chained assignment. */
  function lowerDynMemberAssignment(lowerer: Lowerer, expr: ts.BinaryExpression, recv: IrExpr): IrExpr {
    const loc = locOf(expr);
    const target = expr.left as ts.ElementAccessExpression | ts.PropertyAccessExpression;
    const receiver = lowerer.declareHiddenLocal("%setReceiver", DYN);
    const member = lowerDynMemberKey(lowerer, target);
    const key = member.kind === "name" ? null : lowerer.declareHiddenLocal("%setKey", member.key.type);
    const raw = lowerer.lowerExpr(expr.right);
    const value: IrExpr = raw.type.kind === "void"
      ? {
          kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: raw, loc }],
          result: dynUndefinedExpr(loc), type: DYN, loc,
        }
      : isUnitType(raw.type) ? lowerer.coerceInto(expr.right, raw, DYN) : raw;
    const assigned = lowerer.declareHiddenLocal("%setValue", value.type);
    const result = varRef(assigned.id, value.type, loc);
    const stored = lowerer.coerceInto(expr.right, result, DYN);
    // Evaluate the reference before the RHS, but defer key coercion until
    // PutValue. Yield the RHS without rereading a setter-backed property.
    // A constant key is its own spelling: the write reaches the
    // constant-key paths (compile-time atom, inline cache) like a statement.
    const write: IrExpr = key === null
      ? { kind: "libCall", fn: "dyn.keySet", args: [varRef(receiver.id, DYN, loc), member.key, stored], type: VOID, loc }
      : { kind: "libCall", fn: "dyn.keySetComputed", args: [varRef(receiver.id, DYN, loc), dynMemberKeyRef(member, key.id, loc), stored], type: VOID, loc };
    return {
      kind: "seqExpr", stmts: [
        { kind: "varDecl", localId: receiver.id, init: recv, loc },
        ...(key === null ? [] : [{ kind: "varDecl" as const, localId: key.id, init: member.key, loc }]),
        { kind: "varDecl", localId: assigned.id, init: value, loc },
        { kind: "exprStmt", expr: write, loc },
      ], result, type: result.type, loc,
    };
  }

  /** The key of a member reference on a dyn receiver, evaluated with the
   * reference (before the RHS). A property name or a string-literal element
   * key is a compile-time string; a number-typed key stays a number so the
   * native index path can use it without ToString; anything else is dyn,
   * coerced at PutValue as before. */
  type DynMemberKey = { kind: "name" | "number" | "value"; key: IrExpr };
  function lowerDynMemberKey(lowerer: Lowerer, target: ts.ElementAccessExpression | ts.PropertyAccessExpression): DynMemberKey {
    if (ts.isPropertyAccessExpression(target)) {
      const key: IrExpr = { kind: "strLit", value: target.name.text, type: STRING, loc: locOf(target.name) };
      return ts.isIdentifier(target.name) ? { kind: "name", key } : { kind: "value", key: lowerer.coerceToExpected(key, DYN) };
    }
    const key = lowerer.lowerExprExpecting(target.argumentExpression, DYN);
    if (key.kind === "dynFrom" && key.value.kind === "strLit") return { kind: "name", key: key.value };
    if (key.kind === "dynFrom" && key.value.type.kind === "f64") return { kind: "number", key: key.value };
    return { kind: "value", key };
  }

  /** The dyn key argument for a saved non-constant member key. */
  function dynMemberKeyRef(member: DynMemberKey, localId: string, loc: SrcLoc): IrExpr {
    const ref = varRef(localId, member.key.type, loc);
    return member.kind === "number" ? { kind: "dynFrom", value: ref, type: DYN, loc } : ref;
  }

  /** JavaScript callable members live on the closure, so aliases and chained
   * writes share the same storage as Object.defineProperties. */
  export function lowerNativeFunctionAssignment(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr | null {
    const target = expr.left;
    if (!isJsSourceFile(expr.getSourceFile()) ||
        (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) ||
        target.questionDotToken) return null;
    // Checked constructors share the callable's live property descriptors.
    const classType = storedClassValueType(lowerer, target.expression);
    const staticClass = classType?.kind === "classval" ? lowerer.classes.get(classType.className) : undefined;
    if (staticClass && hasRuntimeStatics(staticClass)) {
      return lowerDynMemberAssignment(lowerer, expr, lowerer.lowerExprExpecting(target.expression, DYN));
    }
    // Other class statics and prototype tables have their own paths.
    // Probing them as ordinary functions could materialize unused methods.
    if (lowerer.exactClassOfReceiver(target.expression) ||
        ts.isPropertyAccessExpression(target.expression) && target.expression.name.text === "prototype" &&
        lowerer.exactClassOfReceiver(target.expression.expression)) return null;
    const receiver = tryLowerExpression(lowerer, target.expression);
    if (receiver?.type.kind !== "func" ||
        !canBoxFuncIntoDyn(receiver.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) return null;
    fenceNodeModuleMutation(lowerer, target, "assignment");
    const fnName = jsFuncNameOf(target.expression);
    const boxed: IrExpr = {
      kind: "dynFrom", value: receiver, type: DYN, loc: locOf(target.expression),
      ...(fnName !== null ? { fnName } : {}),
    };
    return lowerDynMemberAssignment(lowerer, expr, boxed);
  }

  /** A JS class value whose statics are live constructor properties (static accessors, a callable base): keyed reads
   * and writes by a runtime key are the class value's own, on the JS object itself. */
  function liveStaticsClassValue(lowerer: Lowerer, type: IrType, at: ts.Node): boolean {
    if (type.kind !== "classval" || !isJsSourceFile(at.getSourceFile())) return false;
    const info = lowerer.classes.get(type.className);
    return !!info && (hasRuntimeStatics(info) || info.callableBase !== undefined);
  }

  export function lowerElementWrite(lowerer: Lowerer, expr: ts.BinaryExpression): IrStmt {
    const prototype = lowerClassPrototypeComputedAssignment(lowerer, expr);
    if (prototype) return { kind: "exprStmt", expr: prototype, loc: locOf(expr) };
    const target = expr.left as ts.ElementAccessExpression;
    fenceNodeModuleMutation(lowerer, target, "assignment");
    const globalKey = globalSymbolKey(lowerer, target.expression, target.argumentExpression);
    if (globalKey) {
      const value = lowerer.lowerExprExpecting(expr.right, DYN);
      const loc = locOf(expr);
      return { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.globalSymbolSet", args: [globalKey, value], type: VOID, loc }, loc };
    }
    // `process.env[key] = v` — the computed twin of the dotted env write:
    // setenv(3), string keys and string values only.
    if (lowerer.isProcessEnv(target.expression) && !target.questionDotToken) {
      const loc = locOf(expr);
      const key = lowerEnvironmentKey(lowerer, target.argumentExpression);
      if (key.type.kind !== "string") {
        lowerer.unsupported("SC1090", target.argumentExpression, "indexing process.env with non-string keys");
      }
      const value = lowerer.lowerExpr(expr.right);
      if (value.type.kind !== "string") {
        lowerer.unsupported(
          "SC1090",
          expr.right,
          `assigning '${lowerer.fmt(value.type)}' values to process.env (env values are strings — convert first: \`\${v}\`)`,
        );
      }
      return {
        kind: "exprStmt",
        expr: { kind: "libCall", fn: "process.envSet", args: [key, value], type: VOID, loc },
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
      if (receiver.type.kind === "dyn") return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, receiver), loc: locOf(expr) };
      // A page value (Radix UI's `window[Symbol.for("radix-ui")] = true`): its own property, written through the untyped value.
      if (receiver.type.kind === "jsval" && nativeDyn()) {
        return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(receiver, DYN)), loc: locOf(expr) };
      }
      if (isJsSourceFile(expr.getSourceFile()) && receiver.type.kind === "object" && lowerer.dynConvertible(receiver.type)) {
        return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(receiver, DYN)), loc: locOf(expr) };
      }
      lowerer.unsupported(
        "SC1090",
        target,
        "symbol-keyed property writes outside class fields keyed by a stable module-level literal Symbol()/Symbol.for() (other static shapes have no symbol-keyed storage)",
      );
    }
    const checkedReceiver = tryLowerExpression(lowerer, target.expression);
    if (checkedReceiver?.type.kind === "dyn") {
      return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, checkedReceiver), loc: locOf(expr) };
    }
    // `C[name] = v` on a JS class whose statics are live constructor properties: the class value's own keyed write.
    if (checkedReceiver && liveStaticsClassValue(lowerer, checkedReceiver.type, expr)) {
      return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceToExpected(checkedReceiver, DYN)), loc: locOf(expr) };
    }
    if (checkedReceiver?.type.kind === "object" && isJsSourceFile(expr.getSourceFile())) {
      const info = lowerer.classes.get(checkedReceiver.type.className);
      const key = recordKeyLiteralText(target.argumentExpression) ?? recordKeyTypeLiteralText(lowerer, target.argumentExpression);
      if (info && key !== null && isClassCallback(lowerer, info, key)) {
        const receiver = lowerer.coerceInto(target.expression, checkedReceiver, DYN);
        return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, receiver), loc: locOf(expr) };
      }
    }
    let receiverIr = lowerer.mapTypeOf(lowerer.typeOf(target.expression));
    if (isJsSourceFile(expr.getSourceFile()) && checkedReceiver) {
      const represented = checkedReceiver.type.kind === "union"
        ? lowerer.stripUndefinedArm(checkedReceiver.type) : checkedReceiver.type;
      if (represented.kind === "array" || represented.kind === "bytes") receiverIr = represented;
    }
    // The checker's type may not map where the lowered receiver is exact: a
    // type parameter constrained to a union of indexables (`Out extends
    // Float32Array | Float64Array`) maps to that union, while each
    // instantiation lowers the receiver to its one concrete kind.
    if (receiverIr === null || receiverIr.kind === "dyn" || receiverIr.kind === "union") {
      const receiver = tryLowerExpression(lowerer, target.expression);
      if (receiver?.type.kind === "array" || (receiverIr?.kind === "union" && receiver?.type.kind === "bytes")) receiverIr = receiver.type;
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
          lowerer.unsupported("SC1090", target.argumentExpression, `'${lowerer.fmt(key.type)}'-typed keys in keyed writes through 'unknown' values`);
        }
        const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
        if (value.type.kind !== "dyn") {
          lowerer.unsupported("SC1100", expr.right, `assigning '${lowerer.fmt(value.type)}' values through 'unknown' receivers`);
        }
        return {
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc },
          loc,
        };
      }
      const key = lowerer.jsvalIn(lowerer.lowerExpr(target.argumentExpression), target.argumentExpression);
      const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
      const loc = locOf(expr);
      return { kind: "exprStmt", expr: { kind: "jsOp", op: "setIdx", args: [obj, key, value], type: VOID, loc }, loc };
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
        const key = lowerRecordPropertyKey(lowerer, lowerer.lowerExpr(target.argumentExpression), target.argumentExpression);
        if (key.type.kind !== "string") {
          lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-string or non-number keys");
        }
        const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
        if (value.type.kind !== "dyn") {
          lowerer.unsupported(
            "SC1101",
            expr.right,
            `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic array (the value cannot convert into the checked-dynamic tree)`,
          );
        }
        return { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc }, loc };
      }
    }
    if (receiverIr?.kind === "object" || receiverIr?.kind === "record") {
      const key = recordKeyLiteralText(target.argumentExpression) ?? recordKeyTypeLiteralText(lowerer, target.argumentExpression);
      if (key !== null) {
        const receiver = lowerer.lowerExpr(target.expression);
        const field = representedClassFieldTarget(lowerer, target.expression, key, receiver);
        if (field) {
          const value = lowerer.lowerExprExpecting(expr.right, lowerer.fieldWriteType(field));
          return lowerer.fieldSetStmt(field, value, locOf(expr), target);
        }
        if (hasClassPayload(lowerer, receiver.type)) {
          if (receiver.type.kind === "object" && receiver.type.className === "%Error") {
            return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceInto(target.expression, receiver, DYN)), loc: locOf(expr) };
          }
          lowerer.unsupported("SC1090", target, "writing undeclared properties through structural views of class instances");
        }
      }
    }
    // Typed-array element write `b[i] = v` — bytesSet: the value is an f64
    // the runtime coerces JS-exactly; invalid indices are ignored.
    if (receiverIr?.kind === "bytes") {
      const recv = typedArrayStoreReceiver(lowerer, target.expression, lowerer.lowerExpr(target.expression), receiverIr);
      // The write twin: a typed-array .d.ts surface whose VALUE is a
      // handle takes the engine keyed write.
      if (recv.type.kind === "jsval") {
        const key = lowerer.jsvalIn(lowerer.lowerExpr(target.argumentExpression), target.argumentExpression);
        const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
        const loc = locOf(expr);
        return { kind: "exprStmt", expr: { kind: "jsOp", op: "setIdx", args: [recv, key, value], type: VOID, loc }, loc };
      }
      // A possibly-missing number key stores like the array path's (undefined as NaN).
      const index = lowerElementIndex(lowerer, target.argumentExpression);
      if (index.type.kind === "dyn" && recv.type.kind === "bytes") {
        return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceInto(target.expression, recv, DYN)), loc: locOf(expr) };
      }
      if (index.type.kind !== "f64") {
        lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
      }
      const value = lowerer.lowerExprExpecting(expr.right, F64);
      return { kind: "bytesSet", arr: recv, index, value, loc: locOf(expr) };
    }
    // Element write into a union of number containers (`FloatArray =
    // number[] | Float32Array`): receiver, key and value evaluate once, in
    // order, then the store dispatches on the receiver's arm.
    if (receiverIr?.kind === "union") {
      const arms = lowerer.unions.get(receiverIr.unionId)?.arms ?? [];
      if (arms.length >= 2 && arms.every((a) => a.kind === "bytes" || a.kind === "array" && a.elem.kind === "f64")) {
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
          lowerer.unsupported("SC1090", target, "computed property writes through structural views of class instances (use a declared literal key)");
        }
        if (obj.type.kind === "jsval") {
          const key = lowerer.jsvalIn(lowerer.lowerExpr(target.argumentExpression), target.argumentExpression);
          const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
          const loc = locOf(expr);
          return { kind: "exprStmt", expr: { kind: "jsOp", op: "setIdx", args: [obj, key, value], type: VOID, loc }, loc };
        }
        // A closed record through a key naming its fields (`result[key] = ...` over a transform, `key` one of its field
        // names): the field the key names takes the value as its own type (literal-key-dispatch.ts). Evaluation order:
        // receiver, key, value.
        const keyedRecord = literalKeyRecord(lowerer, obj, target.argumentExpression);
        if (keyedRecord) {
          const names = literalKeyNames(lowerer, target.argumentExpression, keyedRecord.shapeId);
          if (names) {
            const loc = locOf(expr);
            const receiver = lowerer.declareHiddenLocal("%keyedReceiver", keyedRecord);
            const key = lowerer.declareHiddenLocal("%keyedKey", STRING);
            const valueNode = lowerer.lowerExpr(expr.right);
            const value = lowerer.declareHiddenLocal("%keyedValue", valueNode.type);
            return { kind: "block", loc, body: [
              { kind: "varDecl", localId: receiver.id, init: obj.type.kind === "record" ? obj : lowerer.coerceInto(target.expression, obj, keyedRecord), loc },
              { kind: "varDecl", localId: key.id, init: lowerer.coerceInto(target.argumentExpression, lowerer.lowerExpr(target.argumentExpression), STRING), loc },
              { kind: "varDecl", localId: value.id, init: valueNode, loc },
              literalKeyWrite(lowerer, expr.right, { kind: "varRef", localId: receiver.id, type: keyedRecord, loc }, { kind: "varRef", localId: key.id, type: STRING, loc },
                keyedRecord.shapeId, names, { kind: "varRef", localId: value.id, type: valueNode.type, loc }, loc),
            ] };
          }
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
            lowerer.unsupported("SC1090", target.argumentExpression, "indexing records with non-string or non-number keys");
          }
          const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
          if (value.type.kind !== "dyn") {
            lowerer.unsupported(
              "SC1101",
              expr.right,
              `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic object (the value cannot convert into the checked-dynamic tree)`,
            );
          }
          return { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet", args: [obj, key, value], type: VOID, loc }, loc };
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
        const held = lowerer.lowerExpr(target.expression), obj = lowerer.presentReceiver(target.expression, held, receiverIr, String(idx), true) ?? held;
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
        // Literal keys — string literals AND numeric literals in their
        // canonical string spelling (`b[1] = v` writes field/key "1", JS's
        // own key derivation) — name declared fields directly. A key
        // IDENTIFIER whose TYPE proves one literal (a literal-typed const,
        // a keyof-constrained type parameter bound to a literal inside a
        // generic instance — `set(o, "a", v)`'s body writing `o[k] = v`)
        // is the same static field write.
        const litKey = recordKeyLiteralText(target.argumentExpression) ??
          recordKeyTypeLiteralText(lowerer, target.argumentExpression);
        if (litKey !== null) {
          const field = shape.fields.find((f) => f.name === litKey);
          if (field) {
            const held = lowerer.lowerExpr(target.expression), obj = lowerer.presentReceiver(target.expression, held, receiverIr, litKey, true) ?? held;
            const value = lowerer.lowerExprExpecting(expr.right, field.type);
            return { kind: "recordSet", obj, shapeId: receiverIr.shapeId, field: litKey, value, loc: locOf(expr) };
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
          if (!typeEquals(obj.type, receiverIr)) keyedWriteCastFence(lowerer, target.expression, obj.type, receiverIr);
          let key: IrExpr =
            litKey !== null
              ? { kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) }
              : lowerer.lowerExpr(target.argumentExpression);
          // Runtime number/boolean/dyn keys stringify — ToPropertyKey,
          // exactly the index-signature path's rule.
          key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
          if (key.type.kind !== "string") {
            lowerer.unsupported("SC1090", target.argumentExpression, "indexing records with non-string or non-number keys");
          }
          const value = lowerer.coerceInto(expr.right, lowerer.lowerExpr(expr.right), common);
          if (!typeEquals(value.type, common)) lowerer.badType(expr.right, lowerer.typeOf(expr.right));
          return { kind: "recordKeySet", obj, shapeId: receiverIr.shapeId, key, value, loc: locOf(expr) };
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
        if (!typeEquals(obj.type, receiverIr)) keyedWriteCastFence(lowerer, target.expression, obj.type, receiverIr);
        let key =
          litKey !== null
            ? ({ kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) } satisfies IrExpr)
            : lowerer.lowerExpr(target.argumentExpression);
        // Runtime NUMBER keys canonicalize through the JS-exact formatter
        // (o[n] = v writes o[String(n)] — the number-keyed-signature path).
        key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
        if (key.type.kind !== "string") {
          lowerer.unsupported("SC1090", target.argumentExpression, "indexing records with non-string or non-number keys");
        }
        const value = lowerer.intoIndexValueSlot(lowerer.lowerExpr(expr.right), shape.indexValue, expr.right);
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
    // receivers throw Node's TypeErrors at runtime. An UNMAPPED checker
    // type (static `any` — mapTypeOf answers null without --dynamic)
    // probes the receiver's own lowered world: a dyn value takes the same
    // write, anything else falls through to the fences.
    if (receiverIr?.kind === "dyn" || receiverIr?.kind === "object" || receiverIr === null) {
      let lowered = receiverIr !== null ? lowerer.lowerExpr(target.expression) : tryLowerExpression(lowerer, target.expression);
      // A binding stored as a union the checker narrowed to an untyped type (`const view = data ? new Uint32Array(...)
      // : null` under experimentalPageBuffersStayPage, written under `if (view)`): its dyn value, whose keyed write
      // throws on a nullish receiver as JavaScript's does.
      if (lowered !== null && receiverIr?.kind === "dyn" && lowered.type.kind === "union" && nativeDyn() && lowerer.dynConvertible(lowered.type)) {
        lowered = lowerer.coerceToExpected(lowered, DYN);
      }
      const obj = lowered !== null && receiverIr?.kind === "dyn" ? pageValueReceiver(lowerer, target.expression, lowered) ?? lowered : lowered;
      if (obj !== null && (obj.type.kind === "dyn" || obj.type.kind === "object" && obj.type.className === "%Error" || isDynTypedRefType(obj.type))) {
        const loc = locOf(expr);
        const litKey = recordKeyLiteralText(target.argumentExpression);
        let key: IrExpr =
          litKey !== null
            ? { kind: "strLit", value: litKey, type: STRING, loc: locOf(target.argumentExpression) }
            : lowerer.lowerExpr(target.argumentExpression);
        key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
        if (key.type.kind !== "string") {
          lowerer.unsupported("SC1090", target.argumentExpression, "indexing checked-dynamic values with non-string or non-number keys");
        }
        const value = lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN);
        if (value.type.kind !== "dyn") {
          lowerer.unsupported(
            "SC1101",
            expr.right,
            `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic object (the value cannot convert into the checked-dynamic tree)`,
          );
        }
        return { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet", args: [lowerer.coerceToExpected(obj, DYN), key, value], type: VOID, loc }, loc };
      }
    }
    // A keyed write whose key is statically one name, on a union of record
    // arms (`ui[key] = value`, key bound to a literal): the plain field write
    // on each arm.
    if (receiverIr?.kind === "union") {
      const key = recordKeyLiteralText(target.argumentExpression) ?? recordKeyTypeLiteralText(lowerer, target.argumentExpression);
      if (key !== null) {
        const unionWrite = lowerUnionFieldWrite(lowerer, target, expr.right, key);
        if (unionWrite) return unionWrite;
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
      const key = lowerer.jsvalIn(lowerer.lowerExpr(target.argumentExpression), target.argumentExpression);
      const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right);
      const loc = locOf(expr);
      return { kind: "exprStmt", expr: { kind: "jsOp", op: "setIdx", args: [arr, key, value], type: VOID, loc }, loc };
    }
    if (
      arr.type.kind === "union" &&
      lowerer.armTag(arr.type.unionId, UNDEFINED_T) >= 0 &&
      receiverIr.kind === "array"
    ) {
      const present = lowerer.stripUndefinedArm(arr.type);
      const helper = present.kind === "array"
        ? lowerer.narrowedArmHelper(arr.type.unionId, present, locOf(target.expression))
        : null;
      if (helper) {
        arr = { kind: "call", callee: helper, args: [arr], type: present, loc: locOf(target.expression) };
      }
    }
    if (arr.type.kind !== "array") {
      lowerer.unsupported("SC1090", target.expression, "assignment through a possibly missing nested array receiver");
    }
    const index = lowerElementIndex(lowerer, target.argumentExpression);
    if (index.type.kind === "dyn" && lowerer.dynConvertible(arr.type)) {
      return { kind: "exprStmt", expr: lowerDynMemberAssignment(lowerer, expr, lowerer.coerceInto(target.expression, arr, DYN)), loc: locOf(expr) };
    }
    if (index.type.kind !== "f64") {
      lowerer.unsupported("SC1090", target.argumentExpression, "indexing with non-number keys");
    }
    // Optional array reads carry the source array's payload type plus an
    // undefined arm. arrayValueStore turns that arm into the runtime's
    // UNDEFINED state while keeping number[]/string[] payload storage scalar.
    let literal = expr.right;
    while (ts.isParenthesizedExpression(literal) || ts.isSatisfiesExpression(literal)) literal = literal.expression;
    const value = ts.isObjectLiteralExpression(literal) || ts.isArrayLiteralExpression(literal)
      ? lowerer.lowerExprExpecting(literal, arr.type.elem) : lowerer.lowerExpr(expr.right);
    // Validate the payload before emitting a native store. A dormant JS
    // method can contradict its JSDoc element type; retain its call-time
    // refusal instead of leaving invalid IR in a newly reachable method.
    const expected = value.type.kind === "undefinedT" ||
      value.type.kind === "union" && lowerer.armTag(value.type.unionId, UNDEFINED_T) >= 0
      ? arrayValueType(lowerer, arr.type.elem) : arr.type.elem;
    return arrayValueStore(lowerer, arr, index, lowerer.coerceInto(expr.right, value, expected), arr.type.elem, locOf(expr));
  }

/** Environment property names use ToPrimitive with the string hint, so
 * checked objects must execute their own conversion hooks. */
export function lowerEnvironmentKey(lowerer: Lowerer, node: ts.Expression): IrExpr {
  const key = lowerer.lowerExpr(node);
  if (key.type.kind === "dyn") return { kind: "libCall", fn: "dyn.toStringCoerce", args: [key], type: STRING, loc: key.loc };
  return lowerRecordPropertyKey(lowerer, key, node);
}

/** Where the runtime converts an untyped class instance through the class's own toString and valueOf. */
const untypedConversions = (): boolean => browserTarget() && llvmLaneTarget() && nativeAnyEnabled();

export function ensureString(lowerer: Lowerer, e: IrExpr, node: ts.Node): IrExpr {
    // Undefined slots: a string slot may hold undefined, whose text is "undefined" (String(v), `${v}`).
    if (e.type.kind === "string" && undefinedSlots() && wasmGcLaneTarget() && e.kind !== "strLit" && e.kind !== "strConcat" && e.kind !== "toString" && !(e.kind === "libCall" && e.fn === "str.text"))
      return { kind: "libCall", fn: "str.text", args: [e], type: STRING, loc: e.loc };
    if (e.type.kind === "string") return e;
    if (e.type.kind === "url") return { kind: "libCall", fn: "url.href", args: [e], type: STRING, loc: e.loc };
    if (e.type.kind === "regex") {
      return { kind: "regexIntrinsic", method: "toString", receiver: e, args: [], type: STRING, loc: e.loc };
    }
    // Browser target: a Date's string form is the host's toString().
    if (e.type.kind === "date" && browserTarget()) {
      return { kind: "libCall", fn: "date.hostStr", args: [{ kind: "strLit", value: "toString", type: STRING, loc: e.loc }, e], type: STRING, loc: e.loc };
    }
    if (e.type.kind === "bigint") {
      return {
        kind: "libCall",
        fn: "bigint.toString",
        args: [e, { kind: "numLit", value: 10, type: F64, loc: e.loc }],
        type: STRING,
        loc: e.loc,
      };
    }
    if (e.type.kind === "dyn") {
      // String(u) / `${u}`: a runtime dispatch over the dyn kind — Node's
      // String() exactly (undefined/null texts, JS number formatting,
      // strings verbatim, arrays via join, objects as "[object Object]").
      return { kind: "toString", operand: e, type: STRING, loc: e.loc };
    }
    if (e.type.kind === "bytes") {
      // Preserve the runtime brand: typed arrays join numeric elements,
      // while a Buffer stored in a Uint8Array slot decodes its bytes.
      const boxed: IrExpr = { kind: "dynFrom", value: e, type: DYN, loc: e.loc };
      return { kind: "toString", operand: boxed, type: STRING, loc: e.loc };
    }
    if (e.type.kind === "jsval") {
      // String(v) in the engine — JS-exact (and Node-exact in templates).
      return { kind: "jsOp", op: "toStr", args: [e], type: STRING, loc: e.loc };
    }
    if (e.type.kind === "object") {
      // String(err) / `${err}` uses the same dispatch as err.toString().
      for (let c = lowerer.classes.get(e.type.className) ?? null; c; c = c.base) {
        if (c.builtinError) {
          return errorToStringCall(lowerer, e);
        }
      }
    }
    if (e.type.kind === "union") {
      // `${u}` — the arm's ToString via a per-union interned helper
      // (sc_us_*), Node-exact per arm kind: unit arms are the known texts
      // "undefined"/"null", string arms pass through, f64/bool arms use the
      // JS-exact formatters. Ref arms (records, arrays, ...) stay fenced:
      // JS would print "[object Object]" and friends — narrow first.
      const def = lowerer.unions.get(e.type.unionId);
      const stringable = def?.arms.every(
        (a) =>
          a.kind === "undefinedT" || a.kind === "nullT" ||
          a.kind === "string" || a.kind === "f64" || a.kind === "bigint" || a.kind === "bool",
      );
      if (stringable) {
        return { kind: "toString", operand: e, type: STRING, loc: e.loc };
      }
      // Runtime-optional locals can retain their stored union after the
      // checker has narrowed this use to a primitive arm. Validate that
      // arm before converting it; an unguarded class instance stays fenced.
      const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
      if (
        narrowed &&
        (narrowed.kind === "string" || narrowed.kind === "f64" ||
          narrowed.kind === "bool" || narrowed.kind === "bigint")
      ) {
        const helper = lowerer.narrowedArmHelper(e.type.unionId, narrowed, e.loc);
        if (helper) {
          return ensureString(
            lowerer,
            { kind: "call", callee: helper, args: [e], type: narrowed, loc: e.loc },
            node,
          );
        }
      }
      // A record or a list beside the primitives (`${request}` where a request is a name or an options object): the
      // untyped value's ToString, "[object Object]" or the joined elements.
      const plain = def?.arms.every((a) => isUnitType(a) || a.kind === "string" || a.kind === "f64" || a.kind === "bigint" || a.kind === "bool" ||
        a.kind === "array" || a.kind === "record" && lowerer.shapes.get(a.shapeId)?.fields.every((f) => f.name !== "toString" && f.name !== "valueOf") === true);
      if (plain && lowerer.dynConvertible(e.type)) {
        return { kind: "toString", operand: lowerer.coerceToExpected(e, DYN), type: STRING, loc: e.loc };
      }
      if (untypedConversions() && lowerer.dynConvertible(e.type)) return { kind: "toString", operand: lowerer.coerceToExpected(e, DYN), type: STRING, loc: e.loc };
      lowerer.unsupported(
        "SC1090",
        node,
        `string conversions of unions with object arms (${NARROW_FIRST})`,
      );
    }
    if (e.type.kind === "symbol") {
      // JS splits here: `${sym}` and concatenation THROW a TypeError,
      // String(sym) answers "Symbol(desc)". One shared lowering cannot
      // honor both — fence with the sanctioned spelling instead of
      // guessing the context.
      lowerer.unsupported(
        "SC1090",
        node,
        "string conversions of symbol values (template literals throw in JS — call .toString() explicitly)",
      );
    }
    if (isUnitType(e.type)) {
      if (e.kind === "unitLit") {
        return { kind: "strLit", value: e.unit, type: STRING, loc: e.loc };
      }
      // Keep sequencing and branch effects even though the final unit's
      // spelling is constant. Never turn an unknown producer into a literal.
      if (e.kind === "seqExpr") {
        return { ...e, result: lowerer.ensureString(e.result, node), type: STRING };
      }
      if (e.kind === "ternary") {
        return { ...e, then: lowerer.ensureString(e.then, node),
          else_: lowerer.ensureString(e.else_, node), type: STRING };
      }
      lowerer.unsupported(
        "SC1090",
        node,
        `string conversions of '${e.type.kind === "undefinedT" ? "undefined" : "null"}' values`,
      );
    }
    if (e.type.kind === "array") {
      // `${[1,2,3]}` / String(arr): Array.prototype.toString IS join(",")
      // — the SAME intrinsic the .join() lowering emits, fenced to the
      // same element kinds (f64/string/bool, unions of those with unit
      // arms printing empty). Nested arrays would need JS's recursive
      // dispatch — the join fence already tells that story.
      const elem = e.type.elem;
      const joinableUnion =
        elem.kind === "union" &&
        (lowerer.unions
          .get(elem.unionId)
          ?.arms.every(
            (a) => a.kind === "f64" || a.kind === "string" || a.kind === "bool" || isUnitType(a),
          ) ??
          false);
      if (elem.kind === "f64" || elem.kind === "string" || elem.kind === "bool" || joinableUnion) {
        const sep: IrExpr = { kind: "strLit", value: ",", type: STRING, loc: e.loc };
        return { kind: "arrIntrinsic", method: "join", receiver: e, args: [sep], type: STRING, loc: e.loc };
      }
    }
    if (e.type.kind === "record") {
      // `${obj}` / String(obj): a plain data record has no toString of its
      // own (a func-typed `toString` FIELD would shadow the prototype's —
      // JS would call it, so that shape keeps the fence), and a TUPLE
      // prints its elements like an array (not lowered — fenced) — every
      // other record is Object.prototype.toString's constant.
      const shape = lowerer.shapes.get(e.type.shapeId);
      if (shape && !shape.tuple && !shape.fields.some((f) => f.name === "toString")) {
        return { kind: "toString", operand: e, type: STRING, loc: e.loc };
      }
    }
    // Any other value converts as its untyped value does: a class instance through its own toString or valueOf, a list
    // through its elements'.
    if (e.type.kind !== "f64" && e.type.kind !== "bool" && untypedConversions() && lowerer.dynConvertible(e.type))
      return { kind: "toString", operand: lowerer.coerceToExpected(e, DYN), type: STRING, loc: e.loc };
    if (e.type.kind !== "f64" && e.type.kind !== "bool") lowerer.badType(node, lowerer.typeOf(node));
    return { kind: "toString", operand: e, type: STRING, loc: e.loc };
  }

/** `new String(x)` (stdlib provenance, ≤1 argument) in a ToString
   * position: the wrapper's only distinguishers are typeof and identity —
   * neither is observable where the value immediately stringifies — so the
   * span lowers as the argument's own ToString (`new String()` is "").
   * Every other position keeps the wrapper-object constructor fence. */
  export function stringWrapperToString(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
    let e = node;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (!ts.isNewExpression(e) || !ts.isIdentifier(e.expression)) return null;
    const symbol = lowerer.resolveValueSymbol(e.expression);
    if (symbol?.name !== "String" || !lowerer.isStdlibSymbol(symbol)) return null;
    const args = e.arguments ?? [];
    if (args.length > 1 || args.some(ts.isSpreadElement)) return null;
    if (args.length === 0) return { kind: "strLit", value: "", type: STRING, loc: locOf(e) };
    const undefinedArg = lowerStaticallyUndefinedArgument(lowerer, args[0]!);
    if (undefinedArg) return defaultAfterUndefined(undefinedArg, { kind: "strLit", value: "undefined", type: STRING, loc: locOf(e) });
    return lowerer.caughtToString(args[0]!) ??
      coerceStringSearchValue(lowerer, lowerer.lowerExpr(args[0]!), args[0]!, locOf(e));
  }

/** A template span's ToString: an untyped or page value takes dyn.toStringCoerce
 * (a Symbol is JS's TypeError, where String(v) would answer "Symbol(x)"). */
function templateString(lowerer: Lowerer, e: IrExpr, node: ts.Node): IrExpr {
  if ((e.type.kind === "dyn" || e.type.kind === "jsval" && (nativeDyn() || lowerer.dynamic)) && browserTarget())
    return { kind: "libCall", fn: "dyn.toStringCoerce", args: [lowerer.coerceToExpected(e, DYN)], type: STRING, loc: e.loc };
  return lowerer.ensureString(e, node);
}

/** A value's ToString as a template span takes it. String.prototype.concat converts its arguments the same way (a
 * down-levelled template literal is a concat chain). */
export function templateSpanString(lowerer: Lowerer, node: ts.Expression): IrExpr {
  return stringWrapperToString(lowerer, node) ?? lowerer.caughtToString(node) ?? templateString(lowerer, uncheckedValue(lowerer.lowerExpr(node)), node);
}

export function lowerTemplate(lowerer: Lowerer, expr: ts.TemplateExpression): IrExpr {
    const loc = locOf(expr);
    const pieces: IrExpr[] = [];
    if (expr.head.text !== "") {
      pieces.push({ kind: "strLit", value: expr.head.text, type: STRING, loc });
    }
    for (const span of expr.templateSpans) {
      pieces.push(tsUntyped() ? retrying(lowerer, span.expression, () => templateSpanString(lowerer, span.expression), () => {
        const value = untypedValue(lowerer, span.expression);
        return value && lowerer.ensureString(value, span.expression);
      }) : templateSpanString(lowerer, span.expression));
      if (span.literal.text !== "") {
        pieces.push({ kind: "strLit", value: span.literal.text, type: STRING, loc: locOf(span.literal) });
      }
    }
    if (pieces.length === 0) return { kind: "strLit", value: "", type: STRING, loc };
    return pieces.reduce((acc, p) => ({ kind: "strConcat", left: acc, right: p, type: STRING, loc }));
  }

/** `x as T`. Non-dyn inner values ordinarily erase; a record assertion
   * changing monomorphic shape rebuilds through the established width-copy
   * path so its represented value agrees with its asserted type.
   * A dyn ('unknown') inner value makes this THE dynamic boundary:
   * - `as unknown` (dyn → dyn) stays erasure;
   * - dyn → a JSON-representable target type T compiles to `dynCheck`, a
   *   runtime validation that builds the typed value or THROWS a catchable
   *   TypeError-flavored error (JS `as` never checks — the headline
   *   documented divergence: a lying cast throws instead of corrupting
   *   memory);
   * - dyn → anything else (closures, class instances, void) is rejected:
   *   those types cannot be found inside a JSON dyn. */
  /** `e as T` and the old-style assertion `<T>e` — one node shape (both
   * carry `.type` and `.expression`), one lowering. */
  /** Whether a spread source is a dictionary of untyped values (`Record<string, unknown>`). */
  function spreadsUnknownDictionary(lowerer: Lowerer, source: ts.Expression): boolean {
    return lowerer.checker.getIndexInfosOfType(lowerer.typeOf(source)).some((info) =>
      (info.keyType.flags & ts.TypeFlags.String) !== 0 && (info.valueType.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0);
  }

  /** `({ ... } as T)` with T a record type: the fresh literal is built at T's layout (its optional members get their
   * slots, so a later write of one lands) when that is exactly the value JS makes — every key of the literal is a
   * member of T and every required member of T is present. Otherwise null (the ordinary assertion path). */
  function lowerAssertedObjectLiteral(lowerer: Lowerer, expr: ts.AsExpression | ts.TypeAssertion, targetTs = lowerer.checker.getTypeFromTypeNode(expr.type)): IrExpr | null {
    let inner: ts.Expression = expr.expression;
    // `{ ... } as unknown as T` on a native page: the step through unknown only silences the checker.
    while (ts.isParenthesizedExpression(inner) || (nativePageWithoutEngine() && ts.isAsExpression(inner) && (inner.type.kind === ts.SyntaxKind.UnknownKeyword || inner.type.kind === ts.SyntaxKind.AnyKeyword))) inner = inner.expression;
    if (!ts.isObjectLiteralExpression(inner) || (ts.isAsExpression(expr) && isConstAssertionTypeNode(expr.type))) return null;
    const target = lowerer.mapTypeOf(targetTs);
    if (target?.kind !== "record" || lowerer.shapes.get(target.shapeId)?.tuple) return null;
    // `{ ...asset, ...facts() } as Report` with `facts(): Record<string, unknown>`: only run time knows which members the
    // dictionary sets, so the literal is built untyped and the assertion checks it, as for any other unknown value.
    if (nativeDyn() && !lowerer.shapes.get(target.shapeId)?.indexValue && inner.properties.some((property) => ts.isSpreadAssignment(property) && spreadsUnknownDictionary(lowerer, property.expression))) {
      return lowerer.coerceInto(expr, lowerDynObjectLiteral(lowerer, inner), target);
    }
    const members = new Map<string, boolean>();
    for (const symbol of lowerer.checker.getPropertiesOfType(targetTs)) members.set(symbol.name, (symbol.flags & ts.SymbolFlags.Optional) !== 0);
    const keys = new Set<string>();
    for (const property of inner.properties) {
      if (!(ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property))) return null;
      const name = property.name;
      if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) return null;
      if (!members.has(name.text)) return null;
      keys.add(name.text);
    }
    const missing = (name: string): boolean => !nativePageWithoutEngine() || lowerer.shapes.get(target.shapeId)?.fields.find((f) => f.name === name)?.type.kind !== "f64";
    for (const [name, optional] of members) if (!optional && !keys.has(name) && missing(name)) return null;
    return lowerer.lowerObjectLiteral(inner, target);
  }

/** `fromArray(matrix() as number[])` where the parameter is the wider `ArrayLike<number>` the value came as: the parameter
 * takes every arm, so the assertion decides nothing at run time and the value passes as it is (a Float32Array too). */
function assertedForWiderParameter(lowerer: Lowerer, expr: ts.AsExpression | ts.TypeAssertion, unionId: string): boolean {
  let at: ts.Node = expr;
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const call = at.parent;
  if (!(ts.isCallExpression(call) || ts.isNewExpression(call)) || !call.arguments?.some((argument) => argument === at)) return false;
  const parameter = lowerer.checker.getContextualType(expr);
  const slot = parameter ? lowerer.mapTypeOf(parameter) : null;
  return slot?.kind === "union" && (slot.unionId === unionId || lowerer.unionRetagMappable(unionId, slot.unionId));
}

  /** `n as any as Length` (or `as unknown as`; VS Code's bracket-pair lengths are numbers that a record type brands): casts
   * through the top type only re-label the value. Where the value already has the target's representation, it is the value
   * itself, not a box in the untyped value that the outer cast checks back (a number boxed and unboxed on every call of those
   * length helpers). Null for any other assertion, and where the representations differ (the checked trip stays). */
  function relabeledThroughTop(lowerer: Lowerer, expr: ts.AsExpression | ts.TypeAssertion): IrExpr | null {
    const unwrap = (node: ts.Expression): ts.Expression => { let at = node; while (ts.isParenthesizedExpression(at)) at = at.expression; return at; };
    const throughTop = (node: ts.Expression): node is ts.AsExpression | ts.TypeAssertion =>
      (ts.isAsExpression(node) || ts.isTypeAssertion(node)) && (lowerer.checker.getTypeFromTypeNode(node.type).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
    let operand = unwrap(expr.expression);
    if (!throughTop(operand)) return null;
    while (throughTop(operand)) operand = unwrap(operand.expression);
    const targetTs = lowerer.checker.getTypeFromTypeNode(expr.type);
    if ((targetTs.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) !== 0 || lowerer.caughtLocalOf(operand)) return null;
    const target = lowerer.mapTypeOf(targetTs), from = lowerer.mapTypeOf(lowerer.typeOf(operand));
    if (!target || !from || target.kind === "dyn" || target.kind === "jsval" || !typeEquals(target, from)) return null;
    const value = lowerer.lowerExpr(operand);
    return typeEquals(value.type, target) ? value : lowerer.coerceInto(expr, lowerer.coerceToExpected(value, DYN), target);
  }

  /** The builtin module a binding of untyped native code holds as a value, and in which form, or null: a default import
   * (`import os from "node:os"`) or a require (`const path = require("node:path")`, also through createRequire) holds
   * its exports object; a namespace import (`import * as fs from "node:fs"`) its namespace. */
  function builtinModuleBinding(lowerer: Lowerer, expr: ts.Identifier): { module: string; form: "exports" | "namespace" } | null {
    if (!llvmLaneTarget() || !nativeDyn() || !isJsSourceFile(expr.getSourceFile())) return null;
    // (The value's symbol: in a shorthand property, `{ os }`, the name's own symbol is the property's.)
    const symbol = lowerer.resolveValueSymbol(expr);
    if (!symbol) return null;
    // An import binding resolves to the module's own declaration (no local one shadows it): matched by its name.
    const declaredHere = lowerer.checker.declarationsOf(symbol).some((d) => d.getSourceFile() === expr.getSourceFile() && !ts.isImportClause(d) && !ts.isNamespaceImport(d));
    for (const statement of declaredHere ? [] : expr.getSourceFile().statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || !statement.importClause) continue;
      const module = canonicalBuiltinModule(statement.moduleSpecifier.text);
      if (module === null) continue;
      const clause = statement.importClause, bindings = clause.namedBindings;
      if (clause.name?.text === expr.text) return { module, form: "exports" };
      if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === expr.text) return { module, form: "namespace" };
    }
    // Otherwise a binding of the module's value (`const path = require("node:path")`): its exports.
    const module = lowerer.builtinNamespaceModuleOf(expr);
    return module === null ? null : { module, form: "exports" };
  }

  /** A createRequire loader (`const require = createRequire(import.meta.url)`) as a value: a function that answers each
   * builtin module the file names in a one-argument call (the loader's own, esbuild's `__require` shim over it, or any
   * other function the loader is handed to) as its exports object (builtinNamespaceValue); any other specifier resolves as
   * Node would at run time and throws Node's MODULE_NOT_FOUND error when nothing resolves (module.requireComputed), as a
   * compiled program loads no module at run time. One function per file. */
  function createRequireLoaderValue(lowerer: Lowerer, binding: ts.Identifier, loc: SrcLoc): IrExpr | null {
    const source = binding.getSourceFile();
    const name = `%require.loader.${sourceTextPath(source.fileName)}`;
    if (!lowerer.builtinCallableValueFns.has(name)) {
      lowerer.builtinCallableValueFns.set(name, name);
      const specifiers = new Set<string>();
      ts.walkPreorder(source, (node) => {
        if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0]!) && canonicalBuiltinModule(node.arguments[0]!.text) !== null) {
          specifiers.add(node.arguments[0]!.text);
        }
        return undefined;
      });
      const spec = varRef("spec", DYN, loc);
      const body: IrStmt[] = [];
      for (const specifier of [...specifiers].sort()) {
        const module = canonicalBuiltinModule(specifier);
        const value = module === null ? null : builtinNamespaceValue(lowerer, module, "exports", loc);
        if (!value) continue;
        body.push({ kind: "if", cond: { kind: "libCall", fn: "dyn.sameValue", args: [spec, lowerer.coerceToExpected({ kind: "strLit", value: specifier, type: STRING, loc }, DYN)], type: BOOL, loc },
          then: [{ kind: "return", value, loc }], else_: null, loc });
      }
      const line = ts.getLineAndCharacterOfPosition(source, binding.getStart()).line + 1;
      body.push({ kind: "return", value: { kind: "libCall", fn: "module.requireComputed", args: [spec,
        { kind: "strLit", value: stripSourceSites() ? "" : sourceTextPath(source.fileName), type: STRING, loc },
        { kind: "strLit", value: stripSourceSites() ? "" : `${sourceTextPath(source.fileName)}:${line}`, type: STRING, loc },
        builtinModulesArrayLit(loc)], type: DYN, loc }, loc });
      lowerer.liftedFns.push({ name, params: [{ localId: "spec", name: "id", type: DYN }], returnType: DYN,
        locals: [{ id: "spec", name: "id", type: DYN, mutable: false }], body, loc });
    }
    return { kind: "closure", fnName: name, captures: [], type: { kind: "func", params: [DYN], ret: DYN }, loc };
  }

  export function lowerAsExpression(lowerer: Lowerer, expr: ts.AsExpression | ts.TypeAssertion): IrExpr {
    // `x as never` only silences the checker (a UI renderer's instrument caps: `setShaderTexture(material, "capture",
    // texture as never)` into Babylon Lite): never has no values to convert to, so the value passes as it is and the
    // slot it flows into takes it by its own type.
    if ((lowerer.checker.getTypeFromTypeNode(expr.type).flags & ts.TypeFlags.Never) !== 0) {
      // `spawn({ id, size } as never)` on a native page: the literal is the parameter's record, whose missing numbers are undefined.
      const slot = nativePageWithoutEngine() ? lowerer.checker.getContextualType(expr) : undefined;
      const literal = slot && lowerAssertedObjectLiteral(lowerer, expr, slot);
      if (literal) return literal;
      const value = lowerer.lowerExpr(expr.expression);
      return (slot && lowerer.recordWithoutNumbers(value, lowerer.mapTypeOf(slot))) ?? value;
    }
    const asserted = lowerAssertedObjectLiteral(lowerer, expr);
    if (asserted) return asserted;
    const relabeled = relabeledThroughTop(lowerer, expr);
    if (relabeled) return relabeled;
    // `[] as const` — tsgo panics computing the expression's `readonly []`
    // type (the facade's fence answers `any`), but the syntax pins the
    // value exactly: the empty tuple, ridden as the unit-element array
    // (mapType's empty-tuple rule). Lower it directly; enclosing slots
    // coerce like any other empty-array source.
    if (
      ts.isAsExpression(expr) &&
      isConstAssertionTypeNode(expr.type) &&
      ts.isArrayLiteralExpression(expr.expression) &&
      expr.expression.elements.length === 0
    ) {
      return { kind: "arrayLit", elems: [], type: arrayOf(unitOnlyUnion(lowerer.unions)), loc: locOf(expr) };
    }
    // `e as C` on a CATCH BINDING (`(err as Error).message`): the checked
    // extraction — an instanceof match extracts the payload, anything else
    // throws the catchable TypeError (dynCheck's trust-but-verify stance,
    // extended to exception payloads). Intercepts BEFORE lowerExpr — the
    // raw read would hit caughtRead's narrowness fence.
    const caughtLocal = lowerer.caughtLocalOf(expr.expression);
    if (caughtLocal) {
      const loc = locOf(expr);
      const targetTs = lowerer.checker.getTypeFromTypeNode(expr.type);
      const target = lowerer.mapTypeOf(targetTs);
      if (target?.kind === "object") {
        const info = lowerer.classes.get(target.className);
        if (info && lowerer.inHierarchy(info)) {
          return {
            kind: "caughtCheck",
            value: { kind: "varRef", localId: caughtLocal.id, type: CAUGHT, loc },
            className: target.className,
            type: target,
            loc,
          };
        }
      }
      // `e as any` (and `as unknown`): the exception payload as a dyn value, exactly the
      // read of a binding declared `any` -- .name/.message/String() then follow the dyn rules.
      if (target?.kind === "dyn" || target?.kind === "jsval" && (nativeDyn() || engineErrorFieldRead(expr))) {
        const asDyn: IrExpr = { kind: "caughtToDyn", value: { kind: "varRef", localId: caughtLocal.id, type: CAUGHT, loc }, type: DYN, loc };
        return target.kind === "dyn" ? asDyn : lowerer.coerceToExpected(asDyn, target);
      }
      // Narrowed reads (`err instanceof Error` proven) still pass below;
      // other targets keep the narrowness fence with the checked-cast fix.
      // In a JS FILE the AsExpression is tsgo's spelling of a JSDoc cast
      // (`/** @type {T} */ (e)` — JS has no `as`); 5.9.3 parsed that as a
      // plain parenthesized read, which lowered caught→dyn and met the
      // target through the ordinary checked-cast coercion — so the dyn
      // bridge stays open here exactly for that shape.
      const narrowed = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
      const bridged =
        narrowed &&
        (narrowed.kind === "f64" || narrowed.kind === "bool" || narrowed.kind === "string" ||
          narrowed.kind === "object" ||
          (narrowed.kind === "dyn" && isJsSourceFile(expr.getSourceFile())));
      if (!bridged) lowerer.unsupported("SC1063", expr);
    }
    // `(thing as Updates).ids` over an untyped variable: the member is read from the value as it is.
    const held = isReceiver(expr) ? rawUntypedRead(lowerer, expr.expression) : null;
    if (held?.type.kind === "dyn") return held;
    const inner = lowerer.lowerExpr(expr.expression);
    // `(payload as { source: string }).source = source` over an untyped value: the member is read from, or written to, the
    // object itself. Checking the whole value as the record would also cost more than the one member.
    // The same for `(err as Error).message`, where a worker's error event or a plain object may stand for the error.
    if (tsUntyped() && inner.type.kind === "dyn" && isReceiver(expr) && (inTypeGuard(expr) || ((asserted) => asserted?.kind === "record" ||
        asserted?.kind === "object" && RUNTIME_ERROR_CLASSES.has(asserted.className))(lowerer.mapTypeOf(lowerer.checker.getTypeFromTypeNode(expr.type))))) return inner;
    const use = runtimeOptionalUseOf(expr);
    if (inner.type.kind === "union" && runtimeOptionalAssertionErases(lowerer, expr, inner, use)) return inner;
    if (inner.type.kind !== "dyn" && inner.type.kind !== "jsval") {
      // A STATIC value cast `as any` is the explicit island entrance.
      const targetTs0 = lowerer.checker.getTypeFromTypeNode(expr.type);
      if (targetTs0.flags & ts.TypeFlags.Any && lowerer.dynamic) {
        // A native page program with native any: the untyped value an `any` slot holds, which keeps the object. Entering
        // the page would copy it, so `(row as any).count = 2` would write to the copy.
        const untyped = nativePageWithoutEngine() && nativeAnyEnabled() ? lowerer.coerceToExpected(inner, DYN) : inner;
        if (untyped.type.kind === "dyn") return untyped;
        return lowerer.jsvalIn(inner, expr.expression);
      }
      const target = lowerer.mapTypeOf(targetTs0);
      // Unknown-only record views use the checked-dynamic representation.
      // A native record asserted to such a view still denotes the original
      // object. Box a live reference instead of erasing the assertion and
      // handing native storage to a checked-dynamic property operation.
      if (target?.kind === "dyn" && (targetTs0.flags & ts.TypeFlags.Object) !== 0) {
        const sourceShape = inner.type.kind === "record" ? lowerer.shapes.get(inner.type.shapeId) : undefined;
        if (hasClassPayload(lowerer, inner.type) || sourceShape && shapeHasAccessorSlots(sourceShape)) {
          lowerer.unsupported("SC1090", expr,
            "opaque structural views of classes or accessor records (name the property's concrete type to retain native accessor dispatch)");
        }
        const boxed = lowerer.coerceInto(expr, inner, DYN);
        // Only reference storage has an identity to keep (a union keeps it when an arm is a reference);
        // a value with none (`never`-narrowed, primitive arms) boxes as the ordinary snapshot.
        const holdsReference = (type: IrType, seen = new Set<string>()): boolean =>
          type.kind === "record" || type.kind === "array" || type.kind === "bytes" || isDynTypedRefType(type) ||
          (type.kind === "union" && !seen.has(type.unionId) && (seen.add(type.unionId), lowerer.unions.get(type.unionId)?.arms.some((arm) => holdsReference(arm, seen)) ?? false));
        return boxed.kind === "dynFrom" && holdsReference(boxed.value.type) ? { ...boxed, liveRef: true } : boxed;
      }
      // Collection assertions are interface views only: their backing
      // value must already have the same native key/element/value layout.
      // Erasing a mock or a different instantiation here would let member
      // lowering interpret a record (or another ABI) as a native handle.
      if (target?.kind === "map" || target?.kind === "set") {
        return lowerer.coerceInto(expr, inner, target);
      }
      // A class-derived interface still names the class's native layout.
      // An assertion must not let a structural mock acquire that layout;
      // unions retain their checked extraction below, and real instances
      // keep the ordinary class narrowing path.
      if (target?.kind === "object" && inner.type.kind !== "object" && inner.type.kind !== "union") {
        return lowerer.coerceInto(expr, inner, target);
      }
      if (target?.kind === "object" && inner.type.kind === "object" &&
          !typeEquals(target, inner.type) &&
          !lowerer.isSubclassOf(inner.type.className, target.className) &&
          !lowerer.isSubclassOf(target.className, inner.type.className)) {
        return lowerer.coerceInto(expr, inner, target);
      }
      // `base as Sub`: a CHECKED downcast (class test, then reinterpret); a
      // value of another class throws the catchable TypeError.
      if (target?.kind === "object" && inner.type.kind === "object" &&
          target.className !== inner.type.className &&
          lowerer.isSubclassOf(target.className, inner.type.className)) {
        const loc = locOf(expr);
        return { kind: "call", callee: lowerer.downcastHelper(inner.type, target, loc), args: [inner], type: target, loc };
      }
      // Static assertions normally erase, but record layouts are
      // monomorphic: a consumer selected from the asserted shape must see
      // that shape physically. Reuse the ordinary slot coercion so plain
      // widths and index-signature captures share their established copy
      // semantics (and unsupported pairs report SC2002 at this assertion).
      if (
        inner.type.kind === "record" &&
        target?.kind === "record" &&
        inner.type.shapeId !== target.shapeId
      ) {
        return lowerer.recordWithoutNumbers(inner, target) ?? lowerer.coerceInto(expr, inner, target);
      }
      // `state.expanded as string[]`, an old format behind `instanceof Array`: no record is a list, so code that gets here
      // reads the object by name.
      if (tsUntyped() && inner.type.kind === "record" && target?.kind === "array" && lowerer.dynConvertible(inner.type)) return lowerer.coerceToExpected(inner, DYN);
      // `u as Arm` on a UNION value is `u!`'s spelling with a named arm
      // (`req.headers[h] as string`): the CHECKED single-arm extraction —
      // the asserted arm's payload comes out, any other arm throws the
      // catchable TypeError (divergence 38's lying-assertion stance; an
      // erasure would just move the failure to the next typed slot as an
      // opaque union-mismatch fence). Sub-union targets and same-type
      // casts keep the historic erasure.
      if (inner.type.kind === "union") {
        if (assertedForWiderParameter(lowerer, expr, inner.type.unionId)) return inner;
        if (target && target.kind !== "union" && !typeEquals(target, inner.type)) {
          const helper = lowerer.narrowedArmHelper(inner.type.unionId, target, locOf(expr));
          if (helper) {
            return { kind: "call", callee: helper, args: [inner], type: target, loc: locOf(expr) };
          }
          // `u as Sub` where Sub is a subclass of one of u's class arms: the
          // checked arm extraction, then the checked class downcast.
          if (target.kind === "object") {
            const viaDowncast = lowerer.narrowedDowncast(inner, target);
            if (viaDowncast) return viaDowncast;
            // `(service as unknown as Controller).pick(...)` where the interface has no such class: the object itself,
            // whose members are read by name, as in JavaScript.
            if (tsUntyped() && lowerer.dynConvertible(inner.type)) return lowerer.coerceToExpected(inner, DYN);
          }
        }
        // `u as V` into a DIFFERENT union whose arms do not cover every
        // stored arm of u, where control flow already narrowed u (`if
        // ("entities" in e) return; ... e as Provider`): the stored value
        // still carries the wide union, but only the OPERAND's checker type
        // names the arms still possible (the assertion's own type is the
        // target). Re-tag against those — stranded arms trap, as for any
        // narrowed flow. A plain re-tag or an unnarrowed operand erases and
        // meets the slot's own coercion as before.
        if (target?.kind === "union" && target.unionId !== inner.type.unionId &&
            !lowerer.unionRetagMappable(inner.type.unionId, target.unionId)) {
          const helper = lowerer.narrowedRetagHelper(expr.expression, inner.type.unionId, target.unionId, locOf(expr)) ??
            lowerer.checkedRetagHelper(inner.type.unionId, target.unionId, locOf(expr));
          if (helper) {
            return { kind: "call", callee: helper, args: [inner], type: target, loc: locOf(expr) };
          }
        }
      }
      return inner; // erasure, unchanged
    }
    if (inner.type.kind === "jsval") {
      // The island exit. `as any` on an island value is erasure; a static
      // target compiles to a VALIDATED extraction (strict primitives; the
      // JSON round-trip + dynCheck walker for composites) that throws a
      // catchable TypeError on mismatch — same trust-but-verify rule as
      // the dyn boundary. Targets with no extraction are rejected.
      const targetTs = lowerer.checker.getTypeFromTypeNode(expr.type);
      if (targetTs.flags & ts.TypeFlags.Any) return inner;
      const target = lowerer.mapTypeOf(targetTs);
      if (!target) lowerer.badType(expr.type, targetTs);
      // An island value cast to another island type stays an island value.
      if (target.kind === "jsval") return inner;
      // A fully dynamic target (`x as unknown` where the target maps to dyn):
      // nothing to validate, the value changes representation only.
      if (target.kind === "dyn") return lowerer.coerceToExpected(inner, DYN);
      // A cast to void (`return await call() as T` in a generic instantiated with T = void) validates nothing: the value
      // is only ever discarded, as a void function's return value is.
      if (target.kind === "void") return inner;
      // Browser target: the checked exit reaches any type, exactly as the
      // implicit `any` -> typed-slot coercion does (arrays copy element by
      // element, unions test each arm, typed arrays are instance-checked and
      // copied, compiled references come back by type test). `x as any[]` of a
      // page array is the array exit; an explicit array cast also demands
      // Array.isArray, so a lying assertion throws the catchable TypeError.
      if (!lowerer.boundarySafe(target) && browserTarget()) {
        const exit = lowerer.coerceToExpected(inner, target);
        return exit.kind === "jsExit" && target.kind === "array" ? { ...exit, checkedArray: true } : exit;
      }
      if (!lowerer.boundarySafe(target)) {
        lowerer.unsupported(
          "SC1090",
          expr,
          `a checked cast of 'any' to '${lowerer.fmt(target)}' ` +
            `(an 'any' value can only be validated against JSON-representable types: ` +
            `number, string, boolean, records, arrays, and unions of those)`,
        );
      }
      return { kind: "jsExit", value: inner, type: target, loc: locOf(expr) };
    }
    const targetTs = lowerer.checker.getTypeFromTypeNode(expr.type);
    const target = lowerer.mapTypeOf(targetTs) ?? dynFallbackType(lowerer, expr.type, targetTs);
    if (!target) lowerer.badType(expr.type, targetTs);
    if (target.kind === "dyn") return inner; // `as unknown`: erasure
    // A JSDoc cast to void (`/** @type {T} */ (result)` in a generic instantiated with T = void) validates nothing: the
    // value is only ever discarded, as a void function's return value is.
    if (target.kind === "void" && tsUntyped() && isSafeToDiscard(inner)) return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(expr) };
    if (target.kind === "void" && (isJsSourceFile(expr.getSourceFile()) || tsUntyped())) return inner;
    // A page-value target (`u as any` where the target maps to a page value):
    // nothing to validate, the value changes representation only.
    if (target.kind === "jsval") return lowerer.coerceToExpected(inner, JSVAL);
    // An all-`unknown`-fields record target (`err as { code?: unknown }`
    // — the errno-probing idiom): there is nothing to validate (every
    // field is unknown, exactly what the dyn value already answers) and
    // nothing to build — the cast is pure typing, so it ERASES and the
    // reads ride the dyn keyed read.
    if (target.kind === "record") {
      const shape = lowerer.shapes.get(target.shapeId);
      if (
        shape &&
        !shape.tuple &&
        shape.fields.every((f) => f.type.kind === "dyn") &&
        (!shape.indexValue || shape.indexValue.kind === "dyn")
      ) {
        return inner;
      }
    }
    if (target.kind === "void" || !canDynCheckTo(target, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))) {
      // Bare undefined-armed targets pass when every OTHER arm is
      // JSON-safe: the checked-dynamic tree holds a first-class undefined value now
      // (index-signature overflow reads produce it for missing keys), and
      // the undefined arm matches exactly it — `p[key] as string |
      // undefined` is the missing-key idiom. Parsed JSON still never
      // contains undefined, so casts over parse results keep failing on
      // non-string values with the usual path-annotated TypeError.
      if (target.kind === "union" && lowerer.dynConvertible(target)) {
        return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
      }
      // Uint8Array targets: the checked-dynamic tree carries a bytes kind now (converted
      // stdin chunks) — the extraction validates the kind and copies out.
      if (target.kind === "bytes" && target.elem === "u8") {
        return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
      }
      // Class instances round-trip only through compiler-owned typed
      // references. Plain JSON objects fail the runtime class-brand check;
      // exact capsules unwrap the original object by identity.
      if (isDynTypedRefType(target)) {
        return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
      }
      // ADAPTABLE function targets (`u as (x: number) => number` — the
      // checked-dynamic function boundary): kind check, then exact unwrap
      // or the per-target adapter shim. Non-adaptable signatures keep the
      // fence below.
      if (
        target.kind === "func" &&
        canAdaptDynFuncTo(target, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ) {
        return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
      }
      // Runtime HANDLE targets (`u as IncomingMessage` — a boxed handle
      // coming back out of an untyped wrapper): a tag-checked reference
      // unwrap, identity preserved (DYN_HANDLE_KINDS).
      if (DYN_HANDLE_KINDS.has(target.kind)) {
        return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
      }
      // Native dyn: a record, or a union of them, with fields JSON cannot carry (functions, symbols, class instances,
      // recursion) entered unknown BY REFERENCE (dynHoldable), so the cast is an identity test of the typed value — the value itself
      // or the catchable check failure, never a copy rebuilt from data.
      // The same checked conversion an annotated binding takes (`const x: T = JSON.parse(s)`, coerceToExpected's
      // dynCheckable): the typed value itself when it is one, else the checked layout of the data. Only a target that
      // conversion cannot reach keeps the identity-only test.
      if (nativeDyn() && (target.kind === "record" || target.kind === "union")) {
        if (lowerer.dynCheckable(target)) return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
        return { kind: "dynCheck", value: inner, refOnly: true, type: target, loc: locOf(expr) };
      }
      lowerer.unsupported(
        "SC1090",
        expr,
        `a checked cast of 'unknown' to '${target.kind === "void" ? "void" : lowerer.fmt(target)}' ` +
          `(a dynamic value can only be validated against JSON-representable types: ` +
          `number, string, boolean, records, arrays, and unions of those)`,
      );
    }
    return { kind: "dynCheck", value: inner, type: target, loc: locOf(expr) };
  }

/** A Date's time value (ToPrimitive with the number hint: valueOf). */
function dateTimeValue(e: IrExpr): IrExpr {
  return { kind: "libCall", fn: "date.getTime", args: [e], type: F64, loc: e.loc };
}

/** `%dyn.negate(v)`: JavaScript's unary minus of an untyped value (ToNumeric, then the BigInt's or the number's
 * negation), one shared helper. */
function dynNegateHelper(lowerer: Lowerer, loc: SrcLoc): string {
  const name = "%dyn.negate";
  lowerer.shareHelper(name);
  if (!lowerer.liftedFns.some((f) => f.name === name)) {
    const n = varRef("n", DYN, loc);
    lowerer.liftedFns.push({ name, params: [{ localId: "p.0", name: "value", type: DYN }], returnType: DYN,
      locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }, { id: "n", name: "n", type: DYN, mutable: false }], loc,
      body: [
        { kind: "varDecl", localId: "n", init: { kind: "libCall", fn: "dyn.toNumeric", args: [varRef("p.0", DYN, loc)], type: DYN, loc }, loc },
        { kind: "return", value: { kind: "ternary", cond: { kind: "dynTest", test: "bigint", value: n, type: BOOL, loc },
          then: lowerer.coerceToExpected({ kind: "libCall", fn: "bigint.neg", args: [{ kind: "dynCheck", value: n, type: BIGINT_T, loc }], type: BIGINT_T, loc }, DYN),
          else_: lowerer.coerceToExpected({ kind: "unary", op: "-", operand: { kind: "dynCheck", value: n, type: F64, loc }, type: F64, loc }, DYN), type: DYN, loc }, loc },
      ] });
  }
  return name;
}

/** A JavaScript operand that is a union of scalars with a string or boolean arm (`flag` destructured from rows of a
 * number and a string): a numeric operator converts it as JavaScript does, through the untyped value. A number that
 * may be undefined keeps its numeric path. */
function jsMixedScalarAsDyn(lowerer: Lowerer, raw: IrExpr, node: ts.Node): IrExpr {
  if (raw.type.kind !== "union" || !isJsSourceFile(node.getSourceFile())) return raw;
  const arms = lowerer.unions.get(raw.type.unionId)?.arms ?? [];
  if (!arms.every((a) => a.kind === "f64" || a.kind === "string" || a.kind === "bool" || isUnitType(a))) return raw;
  if (!arms.some((a) => a.kind === "string" || a.kind === "bool")) return raw;
  return lowerer.coerceToExpected(raw, DYN);
}

export function lowerPrefixUnary(lowerer: Lowerer, expr: ts.PrefixUnaryExpression): IrExpr {
    const loc = locOf(expr);
    switch (expr.operator) {
      case ts.SyntaxKind.MinusToken: {
        const raw = jsMixedScalarAsDyn(lowerer, lowerer.lowerExpr(expr.operand), expr);
        if (raw.type.kind === "date" && browserTarget()) return { kind: "unary", op: "-", operand: dateTimeValue(raw), type: F64, loc };
        if (raw.type.kind === "jsval") {
          return { kind: "jsOp", op: "neg", args: [raw], type: JSVAL, loc };
        }
        if (raw.type.kind === "bigint") {
          return { kind: "libCall", fn: "bigint.neg", args: [raw], type: BIGINT_T, loc };
        }
        // A JavaScript operand the checker does not type as a number may be a BigInt: ToNumeric, then the BigInt's
        // negation or the number's (a dyn result). Where the checker has a number type, the number path below.
        if (raw.type.kind === "dyn" && isJsSourceFile(expr.getSourceFile()) && (lowerer.typeOf(expr.operand).flags & ts.TypeFlags.NumberLike) === 0)
          return { kind: "call", callee: dynNegateHelper(lowerer, loc), args: [raw], type: DYN, loc };
        // A dynamic operand takes ToNumeric first (objects run valueOf, null
        // is 0, strings parse), as JS binary arithmetic does.
        const operand = raw.type.kind === "dyn" && (isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled())
          ? { kind: "dynCheck" as const, value: { kind: "libCall" as const, fn: "dyn.toNumeric" as const, args: [raw], type: DYN, loc }, type: F64, loc }
          : boolishToNumber(lowerer, raw, loc) ?? lowerOptionalNumber(lowerer, raw, loc, expr.operand);
        if (operand.type.kind !== "f64") lowerer.unsupported("SC1043", expr);
        if (operand.kind === "numLit") return { ...operand, value: -operand.value, loc };
        return { kind: "unary", op: "-", operand, type: F64, loc };
      }
      case ts.SyntaxKind.PlusToken: {
        const raw = jsMixedScalarAsDyn(lowerer, lowerer.lowerExpr(expr.operand), expr);
        if (raw.type.kind === "dyn") {
          return { kind: "libCall", fn: "dyn.toNumberCoerce", args: [raw], type: F64, loc };
        }
        // Unary + is ToNumber; on an already-number operand it's identity,
        // and a STRING operand runs the runtime's ECMA-exact StringToNumber
        // (num.fromString — Number(aString)'s lowering, scr_string.c).
        if (raw.type.kind === "date" && browserTarget()) return dateTimeValue(raw);
        if (raw.type.kind === "jsval") {
          return { kind: "jsOp", op: "plus", args: [raw], type: JSVAL, loc };
        }
        if (raw.type.kind === "string") {
          return { kind: "libCall", fn: "num.fromString", args: [raw], type: F64, loc };
        }
        const operand = boolishToNumber(lowerer, raw, loc) ?? lowerOptionalNumber(lowerer, raw, loc, expr.operand);
        if (operand.type.kind !== "f64") lowerer.unsupported("SC1043", expr);
        // A number operand may be JS's undefined (an out-of-range typed-array
        // read's reserved NaN on the native lane, a missing key of a number
        // dictionary on the WasmGC lanes), which ToNumber makes NaN. An
        // arithmetic result is already a number.
        if (raw.type.kind === "f64" && (llvmLaneTarget() || wasmGcLaneTarget()) && raw.kind !== "numLit" &&
            raw.kind !== "bin" && raw.kind !== "unary")
          return { kind: "libCall", fn: "num.canon", args: [operand], type: F64, loc };
        return operand;
      }
      case ts.SyntaxKind.ExclamationToken: {
        // `!x` is ToBoolean-then-negate: f64/string operands go through toBool.
        // (experimentalTsUntyped: a condition like any other, so `!table[key]` tests a key that isn't there.)
        const operand = tsUntyped() ? lowerer.lowerCondition(expr.operand) : lowerer.ensureBool(lowerer.lowerExpr(expr.operand), expr.operand);
        return { kind: "unary", op: "!", operand, type: BOOL, loc };
      }
      case ts.SyntaxKind.TildeToken: {
        // `~x`: ToInt32, complement, back to f64 (JS-exact, incl. NaN → -1).
        const raw = jsMixedScalarAsDyn(lowerer, lowerer.lowerExpr(expr.operand), expr);
        if (raw.type.kind === "bigint") {
          return { kind: "libCall", fn: "bigint.not", args: [raw], type: BIGINT_T, loc };
        }
        if (raw.type.kind === "dyn") return {
          kind: "libCall", fn: "dyn.bitwise", args: [raw, dynUndefinedExpr(loc), { kind: "strLit", value: "~", type: STRING, loc }], type: DYN, loc,
        };
        // A checked-dynamic value retains enough JavaScript structure to
        // run exact ToNumber, including the object valueOf/toString
        // protocol. This is the static `any`/JS-lane answer for idioms
        // such as `while (~index)`, where inference may have widened an
        // otherwise numeric slot to the checked-dynamic tree.
        const operand = boolishToNumber(lowerer, raw, loc) ?? lowerOptionalNumber(lowerer, raw, loc, expr.operand);
        if (operand.type.kind !== "f64") lowerer.unsupported("SC1043", expr);
        return { kind: "unary", op: "~", operand, type: F64, loc };
      }
      case ts.SyntaxKind.PlusPlusToken:
      case ts.SyntaxKind.MinusMinusToken:
        // `++x` / `--x` in expression position: yields the NEW value.
        return lowerIncDec(lowerer, expr, true);
    }
    lowerer.unsupported("SC1090", expr, `syntax '${ts.syntaxKindName(expr.kind)}'`);
  }

/** Member updates evaluate the reference once, convert its old value with
 * ToNumeric, store the new value, then yield the old or new numeric value. */
  export function lowerIncDec(
    lowerer: Lowerer,
    expr: ts.PrefixUnaryExpression | ts.PostfixUnaryExpression,
    prefix: boolean,
  ): IrExpr {
    const brandedPrivate = lowerBrandedPrivateIncDec(lowerer, expr, prefix);
    if (brandedPrivate) return brandedPrivate;
    const loc = locOf(expr);
    const op = expr.operator === ts.SyntaxKind.PlusPlusToken ? "+" : "-";
    const operand = incDecOperand(expr.operand);
    if (!ts.isIdentifier(operand)) {
      const access = operand;
      if (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access) || access.questionDotToken) {
        lowerer.unsupported("SC1045", expr, "increment/decrement of this target");
      }
      fenceNodeModuleMutation(lowerer, access, "assignment");
      if (ts.isPropertyAccessExpression(access)) {
        const target = staticFieldWriteTarget(lowerer, access);
        if (target) return incDecSlot(lowerer, expr, access, target, op, prefix);
      }
      const stmts: IrStmt[] = [];
      const save = (value: IrExpr, name: string): IrExpr => {
        const local = lowerer.declareHiddenLocal(name, value.type);
        stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
        return varRef(local.id, value.type, loc);
      };
      const finish = (read: IrExpr, write: (value: IrExpr) => IrStmt): IrExpr => {
        const old = save(read.type.kind === "f64" ? read : {
          kind: "libCall", fn: "dyn.toNumeric", args: [lowerer.coerceInto(access, read, DYN)], type: DYN, loc,
        }, "%incrementOld");
        const next = save(old.type.kind === "f64" ? {
          kind: "bin", op, left: old, right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc,
        } : {
          kind: "libCall", fn: "dyn.increment", args: [old, { kind: "boolLit", value: op === "+", type: BOOL, loc }], type: DYN, loc,
        }, "%incrementNext");
        stmts.push(write(next));
        const result = prefix ? next : old;
        return { kind: "seqExpr", stmts, result, type: result.type, loc };
      };
      const raw = lowerer.lowerExpr(access.expression);
      // Keep native array/byte storage: boxing a native array can create a
      // checked view, which is not a substitute for updating its slot.
      if (ts.isElementAccessExpression(access) && (raw.type.kind === "array" || raw.type.kind === "bytes")) {
        const receiver = save(raw, "%incrementArray");
        const rawIndex = lowerer.lowerExpr(access.argumentExpression);
        const index = save(rawIndex.type.kind === "dyn" && isJsSourceFile(expr.getSourceFile())
          ? { kind: "libCall", fn: "dyn.toNumberCoerce", args: [rawIndex], type: F64, loc } : rawIndex, "%incrementIndex");
        if (index.type.kind !== "f64") lowerer.unsupported("SC1090", access, "incrementing non-number array keys");
        const type = raw.type;
        const read: IrExpr = type.kind === "array"
          ? arrayValueRead(lowerer, receiver, index, type.elem, loc)
          : { kind: "bytesIntrinsic", method: "get", receiver, args: [index], type: F64, loc };
        return finish(read, (value) => type.kind === "array"
          ? arrayValueStore(lowerer, receiver, index, lowerer.coerceInto(access, value, type.elem), type.elem, loc)
          : { kind: "bytesSet", arr: receiver, index, value: lowerer.coerceInto(access, value, F64), loc });
      }
      // `t[1]++` on a tuple's number element at a written-out index.
      const tupleId = ts.isElementAccessExpression(access) && raw.type.kind === "record" && lowerer.shapes.get(raw.type.shapeId)?.tuple ? raw.type.shapeId : null;
      const tupleField = tupleId !== null && ts.isElementAccessExpression(access) ? String(tupleLiteralIndex(access.argumentExpression)) : null;
      if (tupleId !== null && lowerer.shapes.get(tupleId)?.fields.find((f) => f.name === tupleField)?.type.kind === "f64") {
        const receiver = save(raw, "%incrementTuple"), field = tupleField!;
        return finish({ kind: "recordGet", obj: receiver, shapeId: tupleId, field, type: F64, loc },
          (value) => ({ kind: "recordSet", obj: receiver, shapeId: tupleId, field, value, loc }));
      }
      // The member's key: constant keys keep their spelling, number keys
      // stay numbers (dyn member keys, as for assignment).
      const dynMember = (receiver: IrExpr): IrExpr => {
        const member = lowerDynMemberKey(lowerer, access);
        const saved = member.kind === "name" ? null : save(member.key, "%incrementKey");
        const key = (): IrExpr => saved === null ? { ...member.key } : member.kind === "number" ? { kind: "dynFrom", value: saved, type: DYN, loc } : saved;
        return finish({ kind: "dynKeyGet", value: receiver, key: key(), type: DYN, loc }, (value) => ({
          kind: "exprStmt", expr: { kind: "libCall", fn: saved === null ? "dyn.keySet" : "dyn.keySetComputed", args: [receiver, key(), lowerer.coerceInto(access, value, DYN)], type: VOID, loc }, loc,
        }));
      };
      // A receiver stored as dyn (a record type the mapper cannot compile,
      // e.g. one holding page handles) is the object itself under the native
      // dyn model, so its keyed read and write update it in place.
      if ((isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled() || nativeDyn()) && raw.type.kind === "dyn") return dynMember(save(raw, "%incrementReceiver"));
      const target = ts.isPropertyAccessExpression(access) ? lowerer.fieldTarget(access) : symbolFieldTarget(lowerer, access);
      if (target && lowerer.dynConvertible(target.fieldType)) {
        target.obj = save(target.obj, "%incrementReceiver");
        return finish(lowerer.fieldGetExpr(target, loc, access), (value) =>
          lowerer.fieldSetStmt(target, lowerer.coerceInto(access, value, target.fieldType), loc, access));
      }
      if (isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(raw.type)) {
        return dynMember(save(lowerer.coerceInto(access.expression, raw, DYN), "%incrementReceiver"));
      }
      // A closed record through a key naming its fields (`this.resources[counter]++`, `counter` one of its counter names):
      // the field the key names, read and written as itself (literal-key-dispatch.ts).
      const keyedRecord = ts.isElementAccessExpression(access) ? literalKeyRecord(lowerer, raw, access.argumentExpression) : null;
      if (ts.isElementAccessExpression(access) && keyedRecord) {
        const names = literalKeyNames(lowerer, access.argumentExpression, keyedRecord.shapeId);
        if (names) {
          const shapeId = keyedRecord.shapeId;
          const receiver = save(raw.type.kind === "record" ? raw : lowerer.coerceInto(access.expression, raw, keyedRecord), "%incrementReceiver");
          const key = save(lowerer.coerceInto(access.argumentExpression, lowerer.lowerExpr(access.argumentExpression), STRING), "%incrementKey");
          return finish(literalKeyRead(lowerer, access, receiver, key, shapeId, names, F64, loc),
            (value) => literalKeyWrite(lowerer, access, receiver, key, shapeId, names, value, loc));
        }
      }
      const entry = ts.isElementAccessExpression(access) ? indexedRecordEntry(lowerer, access, raw, save, loc) : null;
      if (entry) return finish(lowerOptionalNumber(lowerer, entry.read, loc), (value) => entry.write(lowerer.coerceInto(access, value, entry.slot)));
      // A page-held receiver (`timer.inFlight++` on a value the page holds):
      // the engine's read, exited as a number (a non-number is a TypeError,
      // never a silent NaN), and the engine's write.
      if (raw.type.kind === "jsval" && browserTarget() && ts.isPropertyAccessExpression(access)) {
        const receiver = save(raw, "%incrementReceiver");
        const name = access.name.text;
        const read: IrExpr = { kind: "jsExit", value: { kind: "jsOp", op: "getProp", name, args: [receiver], type: JSVAL, loc }, type: F64, loc };
        return finish(read, (value) => ({ kind: "exprStmt", expr: { kind: "jsOp", op: "setProp", name, args: [receiver, lowerer.jsvalIn(value, access)], type: VOID, loc }, loc }));
      }
      lowerer.unsupported("SC1045", expr, "increment/decrement of this member target");
    }
    const target = lowerer.resolveWritable(operand);
    if (!target) {
      lowerer.rejectUnresolved(operand, `increment/decrement of '${operand.text}' (not a writable local or module global)`);
    }
    return incDecSlot(lowerer, expr, operand, target, op, prefix);
  }

/** `x++` on a variable, a module global or a static field (its storage and type). */
  function incDecSlot(lowerer: Lowerer, expr: ts.PrefixUnaryExpression | ts.PostfixUnaryExpression, operand: ts.Expression,
    target: { id: string; type: IrType }, op: "+" | "-", prefix: boolean): IrExpr {
    const loc = locOf(expr);
    // (An `any` a page build keeps as a page value updates as the same untyped value.)
    if (target.type.kind === "dyn" || (target.type.kind === "jsval" && nativeDyn())) {
      const old = lowerer.declareHiddenLocal("%numericOld", DYN);
      const next = lowerer.declareHiddenLocal("%numericNext", DYN);
      // (The read may be narrowed: `x = 1; x++` reads a number from the dynamic slot.)
      const read = lowerer.coerceInto(operand, lowerer.lowerExpr(operand), DYN);
      return { kind: "seqExpr", stmts: [
        { kind: "varDecl", localId: old.id, init: { kind: "libCall", fn: "dyn.toNumeric", args: [read], type: DYN, loc }, loc },
        { kind: "varDecl", localId: next.id, init: { kind: "libCall", fn: "dyn.increment", args: [varRef(old.id, DYN, loc), { kind: "boolLit", value: op === "+", type: BOOL, loc }], type: DYN, loc }, loc },
        { kind: "assign", localId: target.id, value: lowerer.coerceInto(operand, varRef(next.id, DYN, loc), target.type), loc },
      ], result: varRef(prefix ? next.id : old.id, DYN, loc), type: DYN, loc };
    }
    // A number slot that may hold undefined (a var read before its first store): ToNumeric(undefined) is NaN, which the update then keeps.
    if (optionalNumberSlot(lowerer, target.type)) {
      const old = lowerer.declareHiddenLocal("%numericOld", F64);
      const next = lowerer.declareHiddenLocal("%numericNext", F64);
      const read: IrExpr = { kind: "varRef", localId: target.id, type: target.type, loc };
      return { kind: "seqExpr", stmts: [
        { kind: "varDecl", localId: old.id, init: lowerOptionalNumber(lowerer, read, loc), loc },
        { kind: "varDecl", localId: next.id, init: { kind: "bin", op, left: varRef(old.id, F64, loc), right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc }, loc },
        { kind: "assign", localId: target.id, value: lowerer.coerceInto(expr, varRef(next.id, F64, loc), target.type), loc },
      ], result: varRef(prefix ? next.id : old.id, F64, loc), type: F64, loc };
    }
    const proven = provenScalarRead(lowerer, { kind: "varRef", localId: target.id, type: target.type, loc }, operand);
    if (target.type.kind === "union" && proven.type.kind === "f64") {
      const old = lowerer.declareHiddenLocal("%numericOld", F64);
      const next = lowerer.declareHiddenLocal("%numericNext", F64);
      return { kind: "seqExpr", stmts: [
        { kind: "varDecl", localId: old.id, init: proven, loc },
        { kind: "varDecl", localId: next.id, init: { kind: "bin", op, left: varRef(old.id, F64, loc), right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc }, loc },
        { kind: "assign", localId: target.id, value: lowerer.coerceInto(expr, varRef(next.id, F64, loc), target.type), loc },
      ], result: varRef(prefix ? next.id : old.id, F64, loc), type: F64, loc };
    }
    if (target.type.kind !== "f64") lowerer.unsupported("SC1043", expr);
    return { kind: "incDec", op, prefix, localId: target.id, type: F64, loc };
  }

/** An update's reference: `x!++` and `(x)++` update `x` (a non-null assertion and parentheses have no runtime meaning). */
  export function incDecOperand(operand: ts.Expression): ts.Expression {
    let at = operand;
    while (ts.isNonNullExpression(at) || ts.isParenthesizedExpression(at)) at = at.expression;
    return at;
  }

/** `number | undefined` (the undefined arm and one f64 arm): a slot an update or compound reads as NaN / "undefined" before its first store. */
  export function optionalNumberSlot(lowerer: Lowerer, type: IrType): boolean {
    if (type.kind !== "union") return false;
    const arms = lowerer.unions.get(type.unionId)?.arms ?? [];
    return arms.length === 2 && arms.some((a) => a.kind === "f64") && arms.some((a) => a.kind === "undefinedT");
  }

/** Whether a lowered statement can live inside a seqExpr. These statements
 * do not leave the expression through a jump; the native emitters can place
 * their writes and local state branches before evaluating the final result.
 * Blocks check their bodies recursively. */
function seqExprSafeStmt(s: IrStmt): boolean {
  switch (s.kind) {
    case "varDecl":
    case "assign":
    case "exprStmt":
    case "fieldSet":
    case "recordSet":
    case "recordKeySet":
    case "arraySet":
    case "arraySetLength":
    case "bytesSet":
    case "arraySetUndefined":
    case "arrayDelete":
      return true;
    case "if":
      return s.then.every(seqExprSafeStmt) && (s.else_?.every(seqExprSafeStmt) ?? true);
    case "block":
      return s.body.every(seqExprSafeStmt);
    default:
      return false;
  }
}

/** Run one supported `any` binary operation in the island. Checked-dynamic
 * operands marshal in only after lowerBinary's identity-preserving native
 * cases have had their chance (notably dyn strict equality). */
function lowerAnyBinaryInIsland(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  left: IrExpr,
  right: IrExpr,
  loc: SrcLoc,
): IrExpr {
  const op = expr.operatorToken.kind;
  const JS_BIN: Partial<Record<ts.SyntaxKind, IrJsOp>> = {
    [ts.SyntaxKind.PlusToken]: "add",
    [ts.SyntaxKind.MinusToken]: "sub",
    [ts.SyntaxKind.AsteriskToken]: "mul",
    [ts.SyntaxKind.SlashToken]: "div",
    [ts.SyntaxKind.PercentToken]: "mod",
    [ts.SyntaxKind.AsteriskAsteriskToken]: "pow",
    [ts.SyntaxKind.LessThanToken]: "lt",
    [ts.SyntaxKind.LessThanEqualsToken]: "le",
    [ts.SyntaxKind.GreaterThanToken]: "gt",
    [ts.SyntaxKind.GreaterThanEqualsToken]: "ge",
    [ts.SyntaxKind.EqualsEqualsEqualsToken]: "eq",
    [ts.SyntaxKind.ExclamationEqualsEqualsToken]: "neq",
  };
  const jop = JS_BIN[op];
  // Bitwise operators take numbers: the page's values enter the checked-dynamic operator (`keys.Ctrl | keys.S` on an
  // `any` namespace), which reads each as ToNumeric does.
  const bits: Partial<Record<ts.SyntaxKind, string>> = {
    [ts.SyntaxKind.AmpersandToken]: "&", [ts.SyntaxKind.BarToken]: "|", [ts.SyntaxKind.CaretToken]: "^",
    [ts.SyntaxKind.LessThanLessThanToken]: "<<", [ts.SyntaxKind.GreaterThanGreaterThanToken]: ">>",
    [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken]: ">>>",
  };
  if (bits[op] && browserTarget()) {
    const l = lowerer.coerceToExpected(left, DYN), r = lowerer.coerceToExpected(right, DYN);
    if (l.type.kind === "dyn" && r.type.kind === "dyn") {
      return lowerer.coerceToExpected({ kind: "libCall", fn: "dyn.bitwise", args: [l, r, { kind: "strLit", value: bits[op]!, type: STRING, loc }], type: DYN, loc }, JSVAL);
    }
  }
  if (jop === undefined) {
    lowerer.unsupported("SC1090", expr, `operator '${ts.tokenToString(op) ?? ts.syntaxKindName(op)}' on 'any' values`);
  }
  // Native untyped code comparing a builtin module's value (its object) with an untyped value: the runtime's strict equality
  // over the two, by identity for objects, as for any two untyped values (a page copy of a module object would not be it).
  const moduleValue = (side: IrExpr): boolean => side.type.kind === "moduleNs" && side.type.moduleId.startsWith("builtin:") ||
    side.kind === "libCall" && side.fn === "process.builtinObject";
  if ((jop === "eq" || jop === "neq") && llvmLaneTarget() && nativeDyn() && [left, right].some(moduleValue) &&
      [left, right].every((side) => side.type.kind === "dyn" || side.type.kind === "moduleNs")) {
    const l = lowerer.coerceToExpected(left, DYN), r = lowerer.coerceToExpected(right, DYN);
    if (l.type.kind === "dyn" && r.type.kind === "dyn") return { kind: "dynScalarEq", left: l, right: r, ...(jop === "neq" ? { negated: true as const } : {}), type: BOOL, loc };
  }
  const type = jsOpResultKind(jop) === "bool" ? BOOL : JSVAL;
  return {
    kind: "jsOp", op: jop,
    args: [lowerer.jsvalIn(left, expr.left), lowerer.jsvalIn(right, expr.right)],
    type, loc,
  };
}

const BIGINT_COMPOUND: Record<string, "bigint.add" | "bigint.sub" | "bigint.mul" | "bigint.div" | "bigint.mod" | "bigint.pow" | "bigint.and" | "bigint.or" | "bigint.xor" | "bigint.shl" | "bigint.shr"> = {
  "+": "bigint.add", "-": "bigint.sub", "*": "bigint.mul", "/": "bigint.div", "%": "bigint.mod", "**": "bigint.pow",
  "&": "bigint.and", "|": "bigint.or", "^": "bigint.xor", "<<": "bigint.shl", ">>": "bigint.shr",
};
/** `x op= y` over two bigints: the bigint library operation (the binary operator's twin). */
function bigintCompound(op: string, left: IrExpr, right: IrExpr, loc: SrcLoc): IrExpr | null {
  const fn = BIGINT_COMPOUND[op];
  return fn !== undefined && left.type.kind === "bigint" && right.type.kind === "bigint" ? { kind: "libCall", fn, args: [left, right], type: BIGINT_T, loc } : null;
}

/** The old value of `x += v` or `x++` where x may hold null or another type and a check before it proved a number or a
 * string (`if (selected === null) return; selected += 1`): that arm. Any other read stays as it is, and so does a number
 * or string that may only be missing: no check proves `let n = list[i]` a number, and its callers convert undefined. */
export function provenScalarRead(lowerer: Lowerer, read: IrExpr, node: ts.Expression): IrExpr {
  if (read.type.kind !== "union") return read;
  const present = lowerer.stripUndefinedArm(read.type).kind;
  if (present === "f64" || present === "string") return read;
  const narrowed = lowerer.maybeNarrow(read, node);
  return narrowed.type.kind === "f64" || narrowed.type.kind === "string" ? narrowed : read;
}

export function lowerCompoundValueToTarget(
  lowerer: Lowerer,
  expr: ts.BinaryExpression,
  compound: CompoundOp,
  target: { id: string; type: IrType },
): IrExpr {
  const loc = locOf(expr);
  const read = provenScalarRead(lowerer, { kind: "varRef", localId: target.id, type: target.type, loc: locOf(expr.left) }, expr.left);
  const rhs = lowerer.lowerExpr(expr.right);
  const numericRead = lowerOptionalNumber(lowerer, read, loc);
  const numericRhs = lowerOptionalNumber(lowerer, rhs, loc);
  if (target.type.kind === "jsval" || rhs.type.kind === "jsval") {
    const value = untypedCompound(lowerer, compound, read, rhs, target.type, expr.left, expr.right, loc);
    if (value === null) lowerer.unsupported("SC1043", expr);
    return value;
  }
  if (compound === "+" && read.type.kind === "string") {
    return lowerer.coerceInto(expr, { kind: "strConcat", left: read, right: lowerer.ensureString(rhs, expr.right), type: STRING, loc }, target.type);
  }
  // A string slot that may hold undefined (a var read before its first store): ToString(undefined) is "undefined".
  if (compound === "+" && target.type.kind === "union" && (lowerer.unions.get(target.type.unionId)?.arms.length === 2) &&
      lowerer.unions.get(target.type.unionId)!.arms.some((a) => a.kind === "string") && lowerer.unions.get(target.type.unionId)!.arms.some((a) => a.kind === "undefinedT")) {
    const concat: IrExpr = { kind: "strConcat", left: lowerer.ensureString(read, expr.left), right: lowerer.ensureString(rhs, expr.right), type: STRING, loc };
    return lowerer.coerceInto(expr, concat, target.type);
  }
  if (numericRead.type.kind === "f64" && numericRhs.type.kind === "f64") {
    return lowerer.coerceInto(expr, { kind: "bin", op: compound, left: numericRead, right: numericRhs, type: F64, loc }, target.type);
  }
  const bigint = bigintCompound(compound, read, rhs, loc);
  if (bigint) return bigint;
  // A JavaScript operand that is a union of scalars (`flag` destructured from rows of a number and a string) converts
  // as JavaScript does: the untyped operation, over both sides as dyn.
  const scalarUnion = (t: IrType): boolean => t.kind === "union" &&
    (lowerer.unions.get(t.unionId)?.arms.every((a) => a.kind === "f64" || a.kind === "string" || a.kind === "bool" || isUnitType(a)) ?? false);
  if (
    (target.type.kind === "dyn" || rhs.type.kind === "dyn" ||
      (isJsSourceFile(expr.getSourceFile()) && (scalarUnion(rhs.type) || scalarUnion(target.type)))) &&
    (isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled())
  ) {
    const left = lowerer.coerceInto(expr.left, read, DYN);
    const right = lowerer.coerceInto(expr.right, rhs, DYN);
    const numeric = ["-", "*", "/", "%", "**"].includes(compound);
    const computed: IrExpr = { kind: "libCall", fn: compound === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
      args: compound === "+" ? [left, right] : [left, right, { kind: "strLit", value: compound, type: STRING, loc }], type: DYN, loc };
    return lowerer.coerceInto(expr, computed, target.type);
  }
  lowerer.unsupported("SC1043", expr);
}

export function lowerBinary(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr {
    const loc = locOf(expr);
    const op = expr.operatorToken.kind;

    const cacheHas = lowerRequireCacheHas(lowerer, expr);
    if (cacheHas) return cacheHas;
    const unitRelation = lowerUnitRelation(lowerer, expr, loc);
    if (unitRelation) return unitRelation;

    if (op === ts.SyntaxKind.EqualsToken || (op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment)) {
      const privateWrite = lowerBrandedPrivateWrite(lowerer, expr);
      if (privateWrite) return { kind: "seqExpr", stmts: privateWrite.stmts, result: privateWrite.value, type: privateWrite.value.type, loc };
      const urlWrite = lowerUrlAssignment(lowerer, expr);
      if (urlWrite) return urlWrite;
      if (op === ts.SyntaxKind.EqualsToken) {
        const prototypeWrite = lowerClassPrototypeComputedAssignment(lowerer, expr);
        if (prototypeWrite) return prototypeWrite;
        const callableWrite = lowerNativeFunctionAssignment(lowerer, expr);
        if (callableWrite) return callableWrite;
      }
      if (op === ts.SyntaxKind.QuestionQuestionEqualsToken ||
          op === ts.SyntaxKind.AmpersandAmpersandEqualsToken || op === ts.SyntaxKind.BarBarEqualsToken) {
        return lowerShortCircuitAssignment(lowerer, expr);
      }
      if (ts.isPropertyAccessExpression(expr.left) || ts.isElementAccessExpression(expr.left)) {
        fenceNodeModuleMutation(lowerer, expr.left, "assignment");
      }
      // `x = e` in EXPRESSION position (`while ((idx = s.indexOf("\n")) !== -1)`,
      // `f(x = v)`): evaluate e once, write the binding, yield the assigned
      // value — JS evaluation order. Variable targets only (locals and module
      // globals, captured/boxed included); the RHS coerces into the binding's
      // type exactly like statement position, and the expression's value is
      // the coerced binding-typed value (representation change only — never
      // observably different from JS's raw-RHS yield). Indexed compounds
      // use a sequenced read/modify/write; other member targets and
      // destructuring targets stay fenced.
      if (op === ts.SyntaxKind.EqualsToken && ts.isIdentifier(expr.left)) {
        const target = lowerer.resolveWritable(expr.left);
        if (!target) {
          lowerer.rejectUnresolved(expr.left, `assignment to '${expr.left.text}' (not a writable local or module global)`);
        }
        const value = lowerer.lowerExprExpecting(expr.right, target.type);
        const runtimeOptionalRoot = lowerer.runtimeOptionalRootOf(target);
        if (lowerer.runtimeOptionalStorageLocals.has(runtimeOptionalRoot)) lowerer.runtimeOptionalLocals.add(runtimeOptionalRoot);
        return { kind: "assignExpr", localId: target.id, value, type: target.type, loc };
      }
      const indexedCompound = COMPOUND_ASSIGN_OPS[op];
      // (`a[i]! += v`, `(x) += v`: the assertion and the parentheses are type-only.)
      const left = indexedCompound === undefined ? expr.left : incDecOperand(expr.left);
      if (indexedCompound !== undefined && ts.isElementAccessExpression(left)) {
        if (symbolFieldInfo(lowerer, left)) return lowerFieldCompoundValue(lowerer, left, indexedCompound, expr.right, loc);
        return lowerElementCompound(lowerer, expr, indexedCompound, left);
      }
      if (indexedCompound !== undefined && ts.isIdentifier(left)) {
        const target = lowerer.resolveWritable(left);
        if (!target) {
          lowerer.rejectUnresolved(left, "assignment to an unresolved variable");
        }
        const value = lowerCompoundValueToTarget(lowerer, expr, indexedCompound, target);
        return { kind: "assignExpr", localId: target.id, value, type: target.type, loc };
      }
      if (
        indexedCompound !== undefined &&
        ts.isPropertyAccessExpression(left) && !left.questionDotToken
      ) {
        const target = expandoWritableTarget(lowerer, left) ?? nsWritableTarget(lowerer, left) ?? staticFieldWriteTarget(lowerer, left);
        if (target) {
          const value = lowerCompoundValueToTarget(lowerer, expr, indexedCompound, target);
          return { kind: "assignExpr", localId: target.id, value, type: target.type, loc };
        }
        return lowerFieldCompoundValue(lowerer, left, indexedCompound, expr.right, loc);
      }
      // `events.defaultMaxListeners = v` — the module-property write
      // Node validates (validateNumber(n, 'defaultMaxListeners', 0)):
      // the value crosses into the checked-dynamic tree and the runtime ladder throws
      // ERR_INVALID_ARG_TYPE / ERR_OUT_OF_RANGE with Node's exact slot
      // name; valid numbers apply. The expression's value is the RHS
      // (JS's assignment yield).
      if (
        op === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(expr.left) &&
        !expr.left.questionDotToken &&
        expr.left.name.text === "defaultMaxListeners"
      ) {
        const bi = lowerer.builtinMemberOf(expr.left);
        if (bi && bi.module === "events" && bi.member === "defaultMaxListeners") {
          const rhs = lowerer.lowerExpr(expr.right);
          if (rhs.type.kind === "dyn" || rhs.kind === "unitLit" || lowerer.dynConvertible(rhs.type)) {
            const valTmp = lowerer.declareHiddenLocal("%setVal", rhs.type);
            const valRef = (): IrExpr => ({ kind: "varRef", localId: valTmp.id, type: rhs.type, loc });
            const dynVal: IrExpr =
              rhs.type.kind === "dyn" ? valRef() : { kind: "dynFrom", value: valRef(), type: DYN, loc };
            return {
              kind: "seqExpr",
              stmts: [
                { kind: "varDecl", localId: valTmp.id, init: rhs, loc },
                {
                  kind: "exprStmt",
                  expr: {
                    kind: "libCall",
                    fn: "emitter.setDefaultMaxChk",
                    args: [dynVal, { kind: "strLit", value: "defaultMaxListeners", type: STRING, loc }],
                    type: VOID,
                    loc,
                  },
                  loc,
                },
              ],
              result: valRef(),
              type: rhs.type,
              loc,
            };
          }
        }
      }
      // Member targets whose storage IS a module global — namespace
      // members (`N.x`) and expando function members (`Foo.baz`): the
      // same assignExpr, since the "member" is a variable.
      if (
        op === ts.SyntaxKind.EqualsToken &&
        (ts.isPropertyAccessExpression(expr.left) || ts.isElementAccessExpression(expr.left)) &&
        !(ts.isPropertyAccessExpression(expr.left) && expr.left.questionDotToken)
      ) {
        const target =
          expandoWritableTarget(lowerer, expr.left) ??
          (ts.isPropertyAccessExpression(expr.left) ? nsWritableTarget(lowerer, expr.left) : null);
        if (target) {
          const value = lowerer.lowerExprExpecting(expr.right, target.type);
          return { kind: "assignExpr", localId: target.id, value, type: target.type, loc };
        }
        // Bundled numeric enums use e[e["name"] = value] = "name".
        // Capture the receiver and key before the RHS. PutValue coerces the
        // key afterward, then yields the RHS without rereading the property.
        if (ts.isElementAccessExpression(expr.left) && !expr.left.questionDotToken) {
          const recv = tryLowerExpression(lowerer, expr.left.expression);
          if (recv && (recv.type.kind === "dyn" ||
              recv.type.kind === "array" && isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(recv.type))) {
            return lowerDynMemberAssignment(lowerer, expr, lowerer.coerceInto(expr.left.expression, recv, DYN));
          }
          if (recv?.type.kind === "array" || recv?.type.kind === "bytes") {
            const receiver = lowerer.declareHiddenLocal("%setArray", recv.type);
            let index = lowerElementIndex(lowerer, expr.left.argumentExpression);
            // A checked-dynamic key (`used[a] = used[b] = 1` with untyped a, b) exits as the number it is used as, as a
            // compound assignment's does.
            if (index.type.kind === "dyn") index = lowerer.coerceToExpected(index, F64);
            if (index.type.kind !== "f64") lowerer.unsupported("SC1090", expr.left.argumentExpression, "indexing with non-number keys");
            const key = lowerer.declareHiddenLocal("%setIndex", F64);
            const raw = lowerer.lowerExpr(expr.right);
            const value = lowerer.declareHiddenLocal("%setValue", raw.type);
            const result = varRef(value.id, raw.type, loc);
            const arr = varRef(receiver.id, recv.type, loc);
            const idx = varRef(key.id, F64, loc);
            const write: IrStmt = recv.type.kind === "array"
              ? arrayValueStore(lowerer, arr, idx, result, recv.type.elem, loc)
              : { kind: "bytesSet", arr, index: idx, value: lowerer.coerceInto(expr.right, result, F64), loc };
            return { kind: "seqExpr", stmts: [
              { kind: "varDecl", localId: receiver.id, init: recv, loc },
              { kind: "varDecl", localId: key.id, init: index, loc },
              { kind: "varDecl", localId: value.id, init: raw, loc },
              write,
            ], result, type: result.type, loc };
          }
        }
        // `h.k = v` on an ISLAND receiver in VALUE position: the engine
        // property write (setProp throws the engine's TypeErrors on
        // nullish receivers, bridged catchably), the RHS value threaded
        // through as the expression's value.
        if (ts.isPropertyAccessExpression(expr.left) && !expr.left.questionDotToken && lowerer.isIslandExpr(expr.left.expression)) {
          const recv = lowerer.lowerExpr(expr.left.expression);
          // Native dyn: a receiver that lowered to a compiled dyn value (a JS
          // function's `this`, `a.b = c.d = v` chains) takes the dyn member
          // write, not the page op (which would build the object's page
          // facade only to unwrap it again).
          if (nativeDyn() && recv.type.kind === "dyn") return lowerDynMemberAssignment(lowerer, expr, recv);
          const recvTmp = lowerer.declareHiddenLocal("%setRecv", recv.type);
          let rhsVal = lowerer.lowerExpr(expr.right);
          // A bare unit (`node.x = null`) has no local type of its own: it is
          // headed for the engine anyway, so it crosses first.
          if (isUnitType(rhsVal.type)) rhsVal = lowerer.coerceToExpected(rhsVal, JSVAL);
          const valTmp = lowerer.declareHiddenLocal("%setVal", rhsVal.type);
          const valRef = (): IrExpr => ({ kind: "varRef", localId: valTmp.id, type: rhsVal.type, loc });
          return {
            kind: "seqExpr",
            stmts: [
              { kind: "varDecl", localId: recvTmp.id, init: recv, loc },
              { kind: "varDecl", localId: valTmp.id, init: rhsVal, loc },
              {
                kind: "exprStmt",
                expr: {
                  kind: "jsOp",
                  op: "setProp",
                  name: expr.left.name.text,
                  args: [{ kind: "varRef", localId: recvTmp.id, type: recv.type, loc }, lowerer.jsvalIn(valRef(), expr.right)],
                  type: VOID,
                  loc,
                },
                loc,
              },
            ],
            result: valRef(),
            type: rhsVal.type,
            loc,
          };
        }
        // `h.k = v` on a CHECKED-DYNAMIC receiver in VALUE position
        // (`var _ = module.exports = foo`): receiver first, then RHS
        // (JS's reference-before-value order), the keyed write, and the
        // RHS value is the expression's value — its OWN type, so the
        // consumer sees exactly what the checker typed.
        if (ts.isPropertyAccessExpression(expr.left) && !expr.left.questionDotToken) {
          const recv = tryLowerExpression(lowerer, expr.left.expression);
          if (recv && recv.type.kind === "dyn") return lowerDynMemberAssignment(lowerer, expr, recv);
          const field = lowerer.fieldTarget(expr.left);
          if (field) {
            const recvTmp = lowerer.declareHiddenLocal("%setReceiver", field.obj.type);
            const receiver = field.obj;
            field.obj = varRef(recvTmp.id, receiver.type, loc);
            const value = lowerer.lowerExprExpecting(expr.right, field.fieldType);
            const valTmp = lowerer.declareHiddenLocal("%setValue", value.type);
            const result = varRef(valTmp.id, value.type, loc);
            return {
              kind: "seqExpr", stmts: [
                { kind: "varDecl", localId: recvTmp.id, init: receiver, loc },
                { kind: "varDecl", localId: valTmp.id, init: value, loc },
                lowerer.fieldSetStmt(field, result, loc, expr.left),
              ], result, type: result.type, loc,
            };
          }
        }
      }
      // Destructuring assignment in VALUE position (`(() => [i] = [i+1])()`,
      // `({} = {x} = a)`, `var d = ([] = src)`): the statement machinery's
      // parts under a seqExpr — the expression's value is the RHS value
      // (JS's GetValue of the right reference), which is exactly the
      // parts' hidden temp.
      if (
        op === ts.SyntaxKind.EqualsToken &&
        (ts.isObjectLiteralExpression(expr.left) || ts.isArrayLiteralExpression(expr.left))
      ) {
        const parts = lowerer.lowerDestructuringAssignParts(expr.left, expr.right, loc);
        return { kind: "seqExpr", stmts: parts.stmts, result: parts.value, type: parts.value.type, loc };
      }
      // Any other member or element target in VALUE position (`a[0] = a[5]
      // = 1`, `x.length = y.length = 0`, a union receiver's field): the
      // receiver, the key and the RHS evaluate once, in JS order, into temps;
      // the statement lowering writes through them, and the expression's
      // value is the RHS value.
      if (
        op === ts.SyntaxKind.EqualsToken &&
        (ts.isElementAccessExpression(expr.left) || ts.isPropertyAccessExpression(expr.left)) &&
        !expr.left.questionDotToken
      ) {
        const target = expr.left;
        const stmts: IrStmt[] = [];
        const held: ts.Node[] = [];
        const hold = (node: ts.Node, value: IrExpr, name: string): IrExpr => {
          const local = lowerer.declareHiddenLocal(name, value.type);
          stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
          const ref = (): IrExpr => varRef(local.id, value.type, loc);
          lowerer.exprSubstitutions.set(node, ref);
          held.push(node);
          return ref();
        };
        try {
          hold(target.expression, lowerer.lowerExpr(target.expression), "%setReceiver");
          if (ts.isElementAccessExpression(target)) hold(target.argumentExpression, lowerer.lowerExpr(target.argumentExpression), "%setKey");
          const result = hold(expr.right, lowerer.lowerExpr(expr.right), "%setValue");
          stmts.push(lowerer.lowerExprStatement(expr));
          return { kind: "seqExpr", stmts, result, type: result.type, loc };
        } finally {
          for (const node of held) lowerer.exprSubstitutions.delete(node);
        }
      }
      lowerer.unsupported(
        "SC1090",
        expr,
        op === ts.SyntaxKind.EqualsToken
          ? "assignment to non-variables as an expression (only `x = e` over a variable yields a value; write property/destructuring assignments as statements)"
          : "compound assignment as an expression (write `x op= e` as a statement, or spell out `x = x op e`)",
      );
    }
    if (op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) {
      const nullTest = withDecidedOperands(lowerer, expr, () => lowerLooseNullCompare(lowerer, expr, loc));
      if (nullTest) return nullTest;
      const loose = lowerAbstractEquality(
        lowerer,
        lowerer.lowerExpr(expr.left),
        lowerer.lowerExpr(expr.right),
        op === ts.SyntaxKind.ExclamationEqualsToken,
        loc,
      );
      if (loose) return loose;
      lowerer.unsupported(
        "SC1040",
        expr,
        undefined,
        "object-to-primitive loose equality can call user-defined valueOf/toString methods — compare explicit primitive conversions instead",
      );
    }
    if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) {
      return lowerLogicalChain(lowerer, expr);
    }
    if (op === ts.SyntaxKind.QuestionQuestionToken) {
      return lowerer.lowerNullishCoalesce(expr, loc);
    }
    if (op === ts.SyntaxKind.CommaToken) {
      // Comma expression in VALUE position (`r = ({} = a, [] = a)` — the
      // conformance corpus's paired-destructuring idiom): the left operand
      // runs for EFFECT exactly as its statement lowering (JS discards its
      // value), the right operand is the expression's value — a seqExpr.
      // The validator restricts seqExpr statements to straight-line writes
      // (the lowering point is mid-expression), so a left operand whose
      // statement lowering needs real control flow keeps a pointed fence
      // instead of tripping the validator downstream.
      const effect = lowerer.lowerExprStatement(expr.left);
      if (!seqExprSafeStmt(effect)) {
        lowerer.unsupported(
          "SC1090",
          expr.left,
          "comma expressions whose left operand needs control flow (run it as its own statement first)",
        );
      }
      const result = lowerer.lowerExpr(expr.right);
      return { kind: "seqExpr", stmts: [effect], result, type: result.type, loc };
    }
    if (op === ts.SyntaxKind.InstanceOfKeyword) return lowerer.lowerInstanceOf(expr, loc);
    if (op === ts.SyntaxKind.InKeyword) {
      return lowerInExpression(lowerer, expr, loc);
    }
    // `typeof e === "string"` on a catch binding or an `unknown` value: a
    // runtime kind test — intercepted BEFORE the operands lower (a raw
    // read of the binding is the narrowness fence, and bare `typeof e`
    // has no lowering).
    if (
      op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      op === ts.SyntaxKind.ExclamationEqualsEqualsToken
    ) {
      const test =
        lowerErrorCodeTypeofTest(lowerer, expr, loc) ??
        lowerer.lowerCaughtTypeofTest(expr, loc) ??
        lowerDynTypeofTest(lowerer, expr, loc) ??
        lowerUnionTypeofTest(lowerer, expr, loc);
      if (test) return test;
    }

    const strictEquality = op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    const operand = (node: ts.Expression): IrExpr => {
      const value = (strictEquality ? lowerAbsenceProbe(lowerer, node) ?? lowerReassertedInstance(lowerer, node) : null) ?? lowerer.lowerExpr(node);
      // `(o as unknown as Store) === this`: which object an untyped value is needs no check of its class.
      return strictEquality && value.type.kind === "object" ? uncheckedValue(value) : value;
    };
    let left = operand(expr.left);
    let right = operand(expr.right);
    if (strictEquality && (left.type.kind === "caught" || right.type.kind === "caught")) {
      if (left.type.kind === "caught") left = { kind: "caughtToDyn", value: left, type: DYN, loc: left.loc };
      if (right.type.kind === "caught") right = { kind: "caughtToDyn", value: right, type: DYN, loc: right.loc };
    }
    if (left.type.kind === "dyn" || right.type.kind === "dyn") {
      // The narrowing unit comparisons ARE answerable on unknown: `v ===
      // undefined` / `v !== null` test the dyn node's kind directly, and
      // tsc's control flow narrows the branches (reads then bridge through
      // maybeNarrow's validated extraction).
      if (
        op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        op === ts.SyntaxKind.ExclamationEqualsEqualsToken
      ) {
        const negated = op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
        const unit = left.kind === "unitLit" ? left : right.kind === "unitLit" ? right : null;
        const other = left.kind === "unitLit" ? right : left;
        if (unit && other.type.kind === "dyn") {
          return {
            kind: "dynTest",
            test: unit.unit,
            ...(negated ? { negated: true as const } : {}),
            value: other,
            type: BOOL,
            loc,
          };
        }
        // dyn vs SCALAR strict equality (`value !== ""`, `u === 5` — the
        // normalizePricing filter): a guarded kind test + payload compare,
        // JS-exact (strict equality never coerces; a non-matching dyn kind
        // answers false). dyn vs dyn keeps the fence below.
        const dynSide = left.type.kind === "dyn" ? left : right;
        const scalarSide = dynSide === left ? right : left;
        const reference = scalarSide.type;
        if ((reference.kind === "object" || reference.kind === "record" || reference.kind === "array" ||
             reference.kind === "bytes" || reference.kind === "func" || reference.kind === "classval" || reference.kind === "regex" || reference.kind === "url" ||
             reference.kind === "bigint" || reference.kind === "symbol" || reference.kind === "map" || reference.kind === "set" || reference.kind === "union" ||
             reference.kind === "promise" || DYN_HANDLE_KINDS.has(reference.kind)) &&
            ((reference.kind !== "promise" && lowerer.dynConvertible(reference)) ||
              // A compiled promise is a dyn value as itself under native dyn
              // (engine dyn holds page values: no identity with it here).
              (reference.kind === "promise" && nativeDyn()) ||
              // Native dyn: a record, array or Map/Set enters dyn as the same
              // reference (no field conversion), so identity needs none even
              // when its fields have no dynamic form (GPU/DOM handles).
              (nativeDyn() && browserTarget() && (reference.kind === "record" || reference.kind === "array" || reference.kind === "map" || reference.kind === "set")) ||
              // ...and so does each arm of a union of such references and
              // units (`FogConfig | null`, a cached scene input).
              (nativeDyn() && browserTarget() && reference.kind === "union" &&
                (lowerer.unions.get(reference.unionId)?.arms ?? []).every((arm) => isUnitType(arm) ||
                  arm.kind === "record" || arm.kind === "array" || arm.kind === "map" || arm.kind === "set" || arm.kind === "object" || arm.kind === "promise")))) {
          const ctorBoxed = scalarSide.kind === "closure" ? lowerer.coerceToExpected(scalarSide, DYN) : null;
          const boxed: IrExpr = ctorBoxed && ctorBoxed.kind !== "dynFrom" ? ctorBoxed : {
            kind: "dynFrom", value: scalarSide, type: DYN, loc: scalarSide.loc,
            ...(reference.kind === "record" || reference.kind === "array" || reference.kind === "bytes" ||
              (reference.kind === "union" && lowerer.boxesByReference(reference)) ? { liveRef: true as const } : {}),
          };
          return {
            kind: "dynScalarEq",
            left: scalarSide === left ? boxed : left,
            right: scalarSide === right ? boxed : right,
            ...(negated ? { negated: true as const } : {}),
            type: BOOL,
            loc,
          };
        }
        // dyn vs a page value (`bed.buffer === buffer`: a DOM handle read
        // back out of a dyn-held record, compared with one held as the page's
        // own): the engine's strict equality over both as page values, which
        // keeps object identity (a native object on either side compares by
        // the runtime's own strict equality).
        if (dynSide.type.kind === "dyn" && scalarSide.type.kind === "jsval") {
          return {
            kind: "jsOp",
            op: negated ? "neq" : "eq",
            args: [lowerer.jsvalIn(left, expr.left), lowerer.jsvalIn(right, expr.right)],
            type: BOOL,
            loc,
          };
        }
        if (
          dynSide.type.kind === "dyn" &&
          (scalarSide.type.kind === "f64" || scalarSide.type.kind === "string" || scalarSide.type.kind === "bool" ||
            // dyn vs dyn (`context.actual !== context.exact` —
            // test/common's exit accounting): the runtime's whole-dyn
            // strict equality — scalars by value, units by kind,
            // reference kinds by identity (scr_dyn_strict_eq).
            scalarSide.type.kind === "dyn")
        ) {
          return {
            kind: "dynScalarEq",
            left,
            right,
            ...(negated ? { negated: true as const } : {}),
            type: BOOL,
            loc,
          };
        }
      }
      const bitwise: Partial<Record<ts.SyntaxKind, string>> = {
        [ts.SyntaxKind.AmpersandToken]: "&", [ts.SyntaxKind.BarToken]: "|", [ts.SyntaxKind.CaretToken]: "^",
        [ts.SyntaxKind.LessThanLessThanToken]: "<<", [ts.SyntaxKind.GreaterThanGreaterThanToken]: ">>",
        [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken]: ">>>",
      };
      if (bitwise[op]) {
        const l = lowerer.coerceToExpected(left, DYN);
        const r = lowerer.coerceToExpected(right, DYN);
        if (l.type.kind === "dyn" && r.type.kind === "dyn") {
          const value: IrExpr = { kind: "libCall", fn: "dyn.bitwise", args: [l, r, { kind: "strLit", value: bitwise[op]!, type: STRING, loc }], type: DYN, loc };
          return left.type.kind === "f64" || right.type.kind === "f64" ? { kind: "dynCheck", value, type: F64, loc } : value;
        }
      }
      // Numeric operators dispatch on ToNumeric's actual Number/BigInt
      // result, including values flowing through native callable properties.
      if (isJsSourceFile(expr.getSourceFile()) || op === ts.SyntaxKind.PlusToken ||
          [ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken,
            ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken].includes(op) ||
          [ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken,
            ts.SyntaxKind.PercentToken, ts.SyntaxKind.AsteriskAsteriskToken].includes(op)) {
        const other = left.type.kind === "dyn" ? right : left;
        const NUM_BIN: Partial<Record<ts.SyntaxKind, "-" | "*" | "/" | "%" | "**">> = {
          [ts.SyntaxKind.MinusToken]: "-",
          [ts.SyntaxKind.AsteriskToken]: "*",
          [ts.SyntaxKind.SlashToken]: "/",
          [ts.SyntaxKind.PercentToken]: "%",
          [ts.SyntaxKind.AsteriskAsteriskToken]: "**",
        };
        const NUM_CMP: Partial<Record<ts.SyntaxKind, "<" | "<=" | ">" | ">=">> = {
          [ts.SyntaxKind.LessThanToken]: "<",
          [ts.SyntaxKind.LessThanEqualsToken]: "<=",
          [ts.SyntaxKind.GreaterThanToken]: ">",
          [ts.SyntaxKind.GreaterThanEqualsToken]: ">=",
        };
        const arith = NUM_BIN[op];
        const cmp = NUM_CMP[op];
        if (arith) {
          const l = lowerer.coerceToExpected(left, DYN);
          const r = lowerer.coerceToExpected(right, DYN);
          if (l.type.kind === "dyn" && r.type.kind === "dyn") {
            const value: IrExpr = { kind: "libCall", fn: "dyn.arithmetic",
              args: [l, r, { kind: "strLit", value: arith, type: STRING, loc }], type: DYN, loc };
            const numeric = left.type.kind === "bigint" || right.type.kind === "bigint" ? BIGINT_T
              : left.type.kind === "f64" || right.type.kind === "f64" ? F64 : null;
            return numeric ? { kind: "dynCheck", value, type: numeric, loc } : value;
          }
        }
        if (cmp && lowerer.dynConvertible(left.type) && lowerer.dynConvertible(right.type)) {
          return { kind: "libCall", fn: "dyn.compare", args: [lowerer.coerceToExpected(left, DYN),
            lowerer.coerceToExpected(right, DYN), { kind: "strLit", value: cmp, type: STRING, loc }], type: BOOL, loc };
        }
        // Untyped addition chooses concatenation or numeric addition only
        // after both operands have undergone ToPrimitive at runtime.
        if (op === ts.SyntaxKind.PlusToken) {
          const l = lowerer.coerceToExpected(left, DYN);
          const r = lowerer.coerceToExpected(right, DYN);
          if (l.type.kind === "dyn" && r.type.kind === "dyn") {
            const value: IrExpr = { kind: "libCall", fn: "dyn.add", args: [l, r], type: DYN, loc };
            // A statically known string operand guarantees a string result.
            return other.type.kind === "string" ? { kind: "dynCheck", value, type: STRING, loc } : value;
          }
        }
      }
      // `any`-origin operands (tsc rejects these operator forms on real
      // `unknown`, so in a checker-clean TS program only `any` reaches
      // here): JS's full coercion semantics (ToPrimitive, NaN, string +)
      // live in the engine — the dynamic-family fence, so the island
      // retry lifts the site. Genuine unknown keeps the SC1100 story.
      if (
        (left.type.kind === "dyn" && lowerer.anyOrigin(expr.left)) ||
        (right.type.kind === "dyn" && lowerer.anyOrigin(expr.right)) ||
        // In JavaScript source an `unknown` operand (a JS function specialized with
        // unknown arguments) is an ordinary untyped value: JS-exact coercion applies.
        (lowerer.dynamic && isJsSourceFile(expr.getSourceFile()) && (left.type.kind === "dyn" || right.type.kind === "dyn"))
      ) {
        // `JSON.parse` and other checked-dynamic producers deliberately
        // remain dyn when assigned to an `any` local: eagerly converting
        // the binding would deep-copy its data and sever aliases. At an
        // operator the dynamic build can cross only the operands and let
        // the engine apply JS's exact coercion semantics. Static builds
        // retain the SC2011 promise that --dynamic lifts this site.
        if (lowerer.dynamic) return lowerAnyBinaryInIsland(lowerer, expr, left, right, loc);
        lowerer.anyOpFence(`the '${ts.tokenToString(op) ?? ts.syntaxKindName(op)}' operator`, expr);
      }
      // tsc allows ===/!== on unknown (arithmetic/comparisons it rejects
      // itself); a dynamic equality would need a dyn walk — validate first.
      lowerer.unsupported("SC1100", expr, "operators on 'unknown' values");
    }
    // Operators over 'any' execute in the island with JS-exact semantics
    // (ToPrimitive, NaN, string +): both operands marshal in, the engine
    // computes. Comparisons come back as static bools; arithmetic stays
    // an island value ('1 as any + "x"' is a string over there).
    if (left.type.kind === "jsval" || right.type.kind === "jsval") {
      return lowerAnyBinaryInIsland(lowerer, expr, left, right, loc);
    }
    /** A bigint operator over two bigint operands, or null for an operator bigints do not take here. */
    const bigintBinary = (l: IrExpr, r: IrExpr): IrExpr | null => {
      const binary: Partial<Record<ts.SyntaxKind, "bigint.add" | "bigint.sub" | "bigint.mul" | "bigint.div" | "bigint.mod" | "bigint.pow" | "bigint.and" | "bigint.or" | "bigint.xor" | "bigint.shl" | "bigint.shr">> = {
        [ts.SyntaxKind.PlusToken]: "bigint.add",
        [ts.SyntaxKind.MinusToken]: "bigint.sub",
        [ts.SyntaxKind.AsteriskToken]: "bigint.mul",
        [ts.SyntaxKind.SlashToken]: "bigint.div",
        [ts.SyntaxKind.PercentToken]: "bigint.mod",
        [ts.SyntaxKind.AsteriskAsteriskToken]: "bigint.pow",
        [ts.SyntaxKind.AmpersandToken]: "bigint.and",
        [ts.SyntaxKind.BarToken]: "bigint.or",
        [ts.SyntaxKind.CaretToken]: "bigint.xor",
        [ts.SyntaxKind.LessThanLessThanToken]: "bigint.shl",
        [ts.SyntaxKind.GreaterThanGreaterThanToken]: "bigint.shr",
      };
      const fn = binary[op];
      if (fn) return { kind: "libCall", fn, args: [l, r], type: BIGINT_T, loc };
      if (
        op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        op === ts.SyntaxKind.ExclamationEqualsEqualsToken
      ) {
        const equal: IrExpr = { kind: "libCall", fn: "bigint.eq", args: [l, r], type: BOOL, loc };
        return op === ts.SyntaxKind.ExclamationEqualsEqualsToken
          ? { kind: "unary", op: "!", operand: equal, type: BOOL, loc }
          : equal;
      }
      if (
        op === ts.SyntaxKind.LessThanToken || op === ts.SyntaxKind.LessThanEqualsToken ||
        op === ts.SyntaxKind.GreaterThanToken || op === ts.SyntaxKind.GreaterThanEqualsToken
      ) {
        const cmp: IrExpr = { kind: "libCall", fn: "bigint.cmp", args: [l, r], type: F64, loc };
        const zero: IrExpr = { kind: "numLit", value: 0, type: F64, loc };
        const cmpOp = op === ts.SyntaxKind.LessThanToken ? "<"
          : op === ts.SyntaxKind.LessThanEqualsToken ? "<="
          : op === ts.SyntaxKind.GreaterThanToken ? ">" : ">=";
        return { kind: "bin", op: cmpOp, left: cmp, right: zero, type: BOOL, loc };
      }
      return null;
    };
    if (left.type.kind === "bigint" && right.type.kind === "bigint") {
      const lowered = bigintBinary(left, right);
      if (lowered) return lowered;
    }
    // A bigint binding the runtime-optional analysis widened to `bigint | undefined` (an argument a `.map` callback
    // passes on, an unchecked array read) while the checker still types it `bigint`. Each operand is evaluated once;
    // the bigint arm takes the bigint operator. The undefined arm answers as JavaScript does: `===`/`==` false (true when
    // both are undefined), `!==`/`!=` the negation, relational comparisons false (ToNumeric gives NaN), and arithmetic
    // and bitwise operators throw V8's TypeError, as `undefined * 1n` does (`undefined * undefined` would be NaN, which
    // no bigint-typed expression holds).
    const optionalBigintTag = (type: IrType): number => {
      if (type.kind !== "union") return -1;
      const arms = lowerer.unions.get(type.unionId)?.arms;
      if (!arms || arms.length !== 2 || !arms.some((arm) => arm.kind === "undefinedT")) return -1;
      return arms.findIndex((arm) => arm.kind === "bigint");
    };
    const leftTag = optionalBigintTag(left.type), rightTag = optionalBigintTag(right.type);
    if ((leftTag >= 0 || left.type.kind === "bigint") && (rightTag >= 0 || right.type.kind === "bigint") && (leftTag >= 0 || rightTag >= 0)) {
      const stmts: IrStmt[] = [];
      const operand = (value: IrExpr, tag: number) => {
        const local = lowerer.declareHiddenLocal("%bigintOperand", value.type);
        stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
        const ref = (): IrExpr => ({ kind: "varRef", localId: local.id, type: value.type, loc });
        if (tag < 0) return { present: null, narrowed: ref };
        const unionId = (value.type as IrType & { kind: "union" }).unionId;
        return {
          present: (): IrExpr => ({ kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc }),
          narrowed: (): IrExpr => ({ kind: "unionNarrow", unionId, tag, value: ref(), type: BIGINT_T, loc }),
        };
      };
      const l = operand(left, leftTag), r = operand(right, rightTag);
      const lowered = bigintBinary(l.narrowed(), r.narrowed());
      // (`==` and `!=` lowered above: between bigints and undefined they are these.)
      const equality = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
      const negated = op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
      const both = (): IrExpr => l.present && r.present
        ? { kind: "logical", op: "&&", left: l.present(), right: r.present(), type: BOOL, loc }
        : (l.present ?? r.present)!();
      let result: IrExpr | null = null;
      if (equality) {
        const positive: IrExpr = { kind: "libCall", fn: "bigint.eq", args: [l.narrowed(), r.narrowed()], type: BOOL, loc };
        // Both undefined are equal; one undefined is not.
        const absentEqual: IrExpr = l.present && r.present
          ? { kind: "unary", op: "!", operand: { kind: "logical", op: "||", left: l.present(), right: r.present(), type: BOOL, loc }, type: BOOL, loc }
          : { kind: "boolLit", value: false, type: BOOL, loc };
        const eq: IrExpr = { kind: "ternary", cond: both(), then: positive, else_: absentEqual, type: BOOL, loc };
        result = negated ? { kind: "unary", op: "!", operand: eq, type: BOOL, loc } : eq;
      } else if (lowered && lowered.type.kind === "bool") {
        result = { kind: "ternary", cond: both(), then: lowered, else_: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc };
      } else if (lowered) {
        result = { kind: "ternary", cond: both(), then: lowered,
          else_: nodeThrowExpr(1, "", "Cannot mix BigInt and other types, use explicit conversions", BIGINT_T, loc), type: BIGINT_T, loc };
      }
      if (result) return { kind: "seqExpr", stmts, result, type: result.type, loc };
    }
    if (
      (left.type.kind === "bigint" && right.type.kind === "f64") ||
      (left.type.kind === "f64" && right.type.kind === "bigint")
    ) {
      if (
        op === ts.SyntaxKind.LessThanToken || op === ts.SyntaxKind.LessThanEqualsToken ||
        op === ts.SyntaxKind.GreaterThanToken || op === ts.SyntaxKind.GreaterThanEqualsToken
      ) {
        const big = left.type.kind === "bigint" ? left : right;
        const num = left.type.kind === "f64" ? left : right;
        const cmp: IrExpr = { kind: "libCall", fn: "bigint.cmpNumber", args: [big, num], type: F64, loc };
        const cmpLocal = lowerer.declareHiddenLocal("%bigcmp", F64);
        const cmpRef: IrExpr = { kind: "varRef", localId: cmpLocal.id, type: F64, loc };
        const unordered: IrExpr = {
          kind: "bin", op: "===", left: cmpRef,
          right: { kind: "numLit", value: 2, type: F64, loc }, type: BOOL, loc,
        };
        const zero: IrExpr = { kind: "numLit", value: 0, type: F64, loc };
        const leftBig = left.type.kind === "bigint";
        const cmpOp = leftBig
          ? op === ts.SyntaxKind.LessThanToken ? "<" : op === ts.SyntaxKind.LessThanEqualsToken ? "<=" : op === ts.SyntaxKind.GreaterThanToken ? ">" : ">="
          : op === ts.SyntaxKind.LessThanToken ? ">" : op === ts.SyntaxKind.LessThanEqualsToken ? ">=" : op === ts.SyntaxKind.GreaterThanToken ? "<" : "<=";
        const result: IrExpr = {
          kind: "logical", op: "&&",
          left: { kind: "unary", op: "!", operand: unordered, type: BOOL, loc },
          right: { kind: "bin", op: cmpOp, left: cmpRef, right: zero, type: BOOL, loc },
          type: BOOL, loc,
        };
        return {
          kind: "seqExpr",
          stmts: [{ kind: "varDecl", localId: cmpLocal.id, init: cmp, loc }],
          result,
          type: BOOL,
          loc,
        };
      }
    }
    // An unchecked array read keeps its undefined arm in the IR even when
    // the checker typed the binding as `string`. An optional string is not
    // itself a string operand for `+`: `undefined + 1` and
    // `undefined + undefined` are NaN, while a present string concatenates.
    // Keep this predicate exact so a nullable string does not silently take
    // the string path either.
    const optionalStringType = (type: IrType): boolean => {
      if (type.kind !== "union") return false;
      const arms = lowerer.unions.get(type.unionId)?.arms;
      return !!arms && arms.length === 2 &&
        arms.some((arm) => arm.kind === "string") &&
        arms.some((arm) => arm.kind === "undefinedT");
    };
    // A boolean operand of an arithmetic, bitwise or relational operator is its ToNumber (1 or 0), as in JavaScript
    // (`2 * !!flag`); strict equality (the only equality here) never converts. The `+` string path reads the operands
    // before this conversion, so `"x" + true` still concatenates "true".
    const arithmeticNumber = (operand: IrExpr, node: ts.Expression): IrExpr =>
      operand.type.kind === "bool"
        ? { kind: "ternary", cond: operand, then: numLit(1, loc), else_: numLit(0, loc), type: F64, loc }
        : lowerOptionalNumber(lowerer, operand, loc, node);
    const arithmeticLeft = strictEquality ? left : arithmeticNumber(left, expr.left);
    const arithmeticRight = strictEquality ? right : arithmeticNumber(right, expr.right);
    const plainBothNum = left.type.kind === "f64" && right.type.kind === "f64";
    const bothNum = arithmeticLeft.type.kind === "f64" && arithmeticRight.type.kind === "f64";
    const bothStr = left.type.kind === "string" && right.type.kind === "string";
    /** The SC1043 text for an arithmetic or bitwise operator whose operands are not both numbers (nothing is compared). */
    const arithmeticFeature = (what: string): string =>
      `${what} on '${lowerer.fmt(arithmeticLeft.type)}' and '${lowerer.fmt(arithmeticRight.type)}' operands`;

    const lowerOptionalStringPlus = (): IrExpr | null => {
      const leftOptional = optionalStringType(left.type);
      const rightOptional = optionalStringType(right.type);
      if (!leftOptional && !rightOptional) return null;
      const allowed = (type: IrType): boolean =>
        type.kind === "f64" || type.kind === "string" || optionalStringType(type);
      if (!allowed(left.type) || !allowed(right.type)) return null;

      // The tag tests and the chosen concatenation branch must see the same
      // operand values. This matters for `take()[0] + 1` and for two reads
      // with observable getters/calls.
      const prefix: IrStmt[] = [];
      const snapshot = (operand: IrExpr): IrExpr => {
        const tmp = lowerer.declareHiddenLocal("%plus", operand.type);
        prefix.push({ kind: "varDecl", localId: tmp.id, init: operand, loc });
        return varRef(tmp.id, operand.type, loc);
      };
      const stable = (operand: IrExpr): IrExpr => {
        if (isSafeToRepeat(operand) || isSafeToDiscard(operand)) return operand;
        return snapshot(operand);
      };
      // A left operand that is itself a read stays in place when the right
      // operand only reads. When the right operand may write what the left
      // one reads (`local + (local = "second")`), the left value is
      // snapshotted first so the concatenation sees Node's order.
      const stableLeft =
        isSafeToRepeat(left) && !isReadOnlyEvaluation(right) ? snapshot(left) : stable(left);
      const stableRight = stable(right);
      const leftString = lowerer.ensureString(stableLeft, expr.left);
      const rightString = lowerer.ensureString(stableRight, expr.right);
      const concat: IrExpr = { kind: "strConcat", left: leftString, right: rightString, type: STRING, loc };
      const nan: IrExpr = { kind: "bin", op: "/", left: numLit(0, loc), right: numLit(0, loc), type: F64, loc };
      const resultT: IrType = { kind: "union", unionId: lowerer.unions.intern([F64, STRING]) };
      lowerer.runtimeOptionalArithmeticTypes.set(expr, resultT);
      const numberTag = lowerer.armTag(resultT.unionId, F64);
      const stringTag = lowerer.armTag(resultT.unionId, STRING);
      if (numberTag < 0 || stringTag < 0) throw new InternalCompilerError("lowerer bug: optional string plus result union");
      const number = (): IrExpr => ({
        kind: "unionWrap", unionId: resultT.unionId, tag: numberTag, value: nan, type: resultT, loc,
      });
      const string = (): IrExpr => ({
        kind: "unionWrap", unionId: resultT.unionId, tag: stringTag, value: concat, type: resultT, loc,
      });
      const undefinedTest = (operand: IrExpr): IrExpr => ({
        kind: "unionIsTag",
        unionId: operand.type.kind === "union" ? operand.type.unionId : "",
        tag: operand.type.kind === "union" ? lowerer.armTag(operand.type.unionId, UNDEFINED_T) : -1,
        negated: false,
        value: operand,
        type: BOOL,
        loc,
      });
      let result: IrExpr;
      if (leftOptional && rightOptional) {
        const rightMissing = undefinedTest(stableRight);
        const bothMissing: IrExpr = {
          kind: "ternary",
          cond: rightMissing,
          then: number(),
          else_: string(),
          type: resultT,
          loc,
        };
        result = {
          kind: "ternary",
          cond: undefinedTest(stableLeft),
          then: bothMissing,
          else_: string(),
          type: resultT,
          loc,
        };
      } else if (leftOptional) {
        result = {
          kind: "ternary",
          cond: undefinedTest(stableLeft),
          then: number(),
          else_: string(),
          type: resultT,
          loc,
        };
      } else {
        result = {
          kind: "ternary",
          cond: undefinedTest(stableRight),
          then: number(),
          else_: string(),
          type: resultT,
          loc,
        };
      }
      return prefix.length === 0 ? result : { kind: "seqExpr", stmts: prefix, result, type: resultT, loc };
    };

    switch (op) {
      case ts.SyntaxKind.PlusToken:
        if (bothNum) return { kind: "bin", op: "+", left: arithmeticLeft, right: arithmeticRight, type: F64, loc };
        if (left.type.kind === "string" || right.type.kind === "string") {
          return {
            kind: "strConcat",
            left: lowerer.ensureString(left, expr.left),
            right: lowerer.ensureString(right, expr.right),
            type: STRING, loc,
          };
        }
        const optionalStringPlus = lowerOptionalStringPlus();
        if (optionalStringPlus) return optionalStringPlus;
        if (isJsSourceFile(expr.getSourceFile())) {
          const primitive = (type: IrType): boolean =>
            type.kind === "f64" || type.kind === "string" || type.kind === "bool" || isUnitType(type) ||
            (type.kind === "union" && (lowerer.unions.get(type.unionId)?.arms.every(primitive) ?? false));
          if ((left.type.kind === "union" || right.type.kind === "union") && primitive(left.type) && primitive(right.type)) {
            lowerer.runtimeOptionalArithmeticTypes.set(expr, DYN);
            return { kind: "libCall", fn: "dyn.add", args: [lowerer.coerceToExpected(left, DYN), lowerer.coerceToExpected(right, DYN)], type: DYN, loc };
          }
        }
        lowerer.unsupported("SC1043", expr);
        break;
      case ts.SyntaxKind.MinusToken:
      case ts.SyntaxKind.AsteriskToken:
      case ts.SyntaxKind.SlashToken:
      case ts.SyntaxKind.PercentToken:
      case ts.SyntaxKind.AsteriskAsteriskToken: {
        if (!bothNum) {
          // `count - 1` where a JavaScript `count` may be null, undefined, text or a boolean: JavaScript's own conversion.
          const scalar = (type: IrType): boolean => type.kind === "f64" || type.kind === "string" || type.kind === "bool" || isUnitType(type) ||
            (type.kind === "union" && (lowerer.unions.get(type.unionId)?.arms.every(scalar) ?? false));
          if (!isJsSourceFile(expr.getSourceFile()) || !scalar(left.type) || !scalar(right.type)) lowerer.unsupported("SC1043", expr, arithmeticFeature("arithmetic"));
          const computed: IrExpr = { kind: "libCall", fn: "dyn.arithmetic", args: [lowerer.coerceToExpected(left, DYN), lowerer.coerceToExpected(right, DYN),
            { kind: "strLit", value: expr.operatorToken.getText(), type: STRING, loc }], type: DYN, loc };
          return { kind: "dynCheck", value: computed, type: F64, loc };
        }
        const binOp = op === ts.SyntaxKind.MinusToken ? "-"
          : op === ts.SyntaxKind.AsteriskToken ? "*"
          : op === ts.SyntaxKind.SlashToken ? "/"
          : op === ts.SyntaxKind.PercentToken ? "%" : "**";
        return { kind: "bin", op: binOp, left: arithmeticLeft, right: arithmeticRight, type: F64, loc };
      }
      // The bitwise six, JS-exact: operands through ToInt32/ToUint32
      // (NaN/±Infinity → 0, truncate, wrap mod 2^32), the operation in
      // 32-bit space (shift counts masked to 5 bits), the result back to
      // f64 — `>>>` as Uint32, the rest as Int32 (runtime scr_bit_*).
      case ts.SyntaxKind.AmpersandToken:
      case ts.SyntaxKind.BarToken:
      case ts.SyntaxKind.CaretToken:
      case ts.SyntaxKind.LessThanLessThanToken:
      case ts.SyntaxKind.GreaterThanGreaterThanToken:
      case ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken: {
        if (!bothNum) lowerer.unsupported("SC1043", expr, arithmeticFeature("bitwise operators"));
        const bitOp = op === ts.SyntaxKind.AmpersandToken ? "&"
          : op === ts.SyntaxKind.BarToken ? "|"
          : op === ts.SyntaxKind.CaretToken ? "^"
          : op === ts.SyntaxKind.LessThanLessThanToken ? "<<"
          : op === ts.SyntaxKind.GreaterThanGreaterThanToken ? ">>" : ">>>";
        return { kind: "bin", op: bitOp, left: arithmeticLeft, right: arithmeticRight, type: F64, loc };
      }
      case ts.SyntaxKind.EqualsEqualsEqualsToken:
      case ts.SyntaxKind.ExclamationEqualsEqualsToken: {
        const negated = op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
        const indexed = tryLowerIndexedComparison(lowerer, left, right, negated, loc);
        if (indexed) return indexed;
        // A safe element read against a number (`bytes[i] === 10`): a plain number compare, no union box per read.
        if (right.type.kind === "f64" && left.type.kind === "union") {
          const read = tryLowerNumberComparedRead(lowerer, left, loc);
          if (read) return { kind: "bin", op: negated ? "!==" : "===", left: read, right, type: BOOL, loc };
        } else if (left.type.kind === "f64" && right.type.kind === "union") {
          const read = tryLowerNumberComparedRead(lowerer, right, loc);
          if (read) return { kind: "bin", op: negated ? "!==" : "===", left, right: read, type: BOOL, loc };
        }
        if (plainBothNum) return { kind: "bin", op: negated ? "!==" : "===", left, right, type: BOOL, loc };
        if (bothStr) {
          if (left.kind === "strLit" && right.kind === "strLit") return { kind: "boolLit", value: (left.value === right.value) !== negated, type: BOOL, loc };
          return { kind: "strEq", negated, left, right, type: BOOL, loc };
        }
        // bool === bool: a plain value compare (the config-drift checks'
        // `desired.lanMode !== actual.lanMode` shape).
        if (left.type.kind === "bool" && right.type.kind === "bool") {
          return { kind: "bin", op: negated ? "!==" : "===", left, right, type: BOOL, loc };
        }
        const unitTest = withDecidedOperands(lowerer, expr, () => lowerer.lowerUnitComparison(left, right, negated, loc));
        if (unitTest) return unitTest;
        if (left.type.kind === "union" || right.type.kind === "union") {
          // JS strict equality of the ARM values, per union tag (a
          // per-union helper): equal tags compare payloads (f64 ==, string
          // bytes, bool ==, ref-arm POINTER identity), different tags are
          // never equal. Two shapes lower: same union on both sides, and
          // union vs plain arm value (`u === "text"` where the checker
          // didn't narrow) — the plain side wraps into the union, which
          // preserves payload identity. Different unions (tsc admits
          // partially-overlapping ones) still need narrowing first.
          const identity = lowerUnionIdentity(lowerer, expr.left, expr.right, left, right, negated, () => false, loc);
          if (identity !== null) return identity;
          lowerer.unsupported(
            "SC1090",
            expr,
            `comparisons of union-typed values (${NARROW_FIRST})`,
          );
        }
        // Arrays, maps, functions, class instances and records compare by
        // reference identity (pointer compare) — JS-exact object equality.
        // Hierarchy-related classes compare after widening the derived side
        // (same pointer either way — prefix layout).
        let idLeft = left;
        let idRight = right;
        if (left.type.kind === "object" && right.type.kind === "object") {
          if (lowerer.isSubclassOf(left.type.className, right.type.className)) {
            idLeft = lowerer.upcastTo(left, right.type.className);
          } else if (lowerer.isSubclassOf(right.type.className, left.type.className)) {
            idRight = lowerer.upcastTo(right, left.type.className);
          } else if (left.type.className !== right.type.className && lowerer.classes.has(left.type.className) && lowerer.classes.has(right.type.className)) {
            // No object is an instance of two classes where neither extends the other.
            const effects = [left, right].filter((value) => !isSafeToDiscard(value)).map((value): IrStmt => ({ kind: "exprStmt", expr: value, loc }));
            const answer: IrExpr = { kind: "boolLit", value: negated, type: BOOL, loc };
            return effects.length === 0 ? answer : { kind: "seqExpr", stmts: effects, result: answer, type: BOOL, loc };
          }
        }
        // Two function values compare by identity whatever their STATIC
        // signatures (tsc admits the comparison when one side is
        // assignable to the other — a tuple-typed listeners() element
        // against a prefix-declared handler): the pointer answers it.
        if (idLeft.type.kind === "func" && idRight.type.kind === "func") {
          return { kind: "bin", op: negated ? "!==" : "===", left: idLeft, right: idRight, type: BOOL, loc };
        }
        // Two CLASS values compare by identity whatever their static
        // classes — one immortal object per class, one pointer compare
        // (the function-identity rule verbatim; `X === D` through a
        // base-typed slot answers exactly JS).
        if (idLeft.type.kind === "classval" && idRight.type.kind === "classval") {
          return { kind: "bin", op: negated ? "!==" : "===", left: idLeft, right: idRight, type: BOOL, loc };
        }
        if (idLeft.type.kind === "moduleNs" && idRight.type.kind === "moduleNs") {
          return { kind: "bin", op: negated ? "!==" : "===", left: idLeft, right: idRight, type: BOOL, loc };
        }
        if (
          (idLeft.type.kind === "array" ||
            idLeft.type.kind === "map" ||
            idLeft.type.kind === "set" ||
            idLeft.type.kind === "regex" ||
            (idLeft.type.kind === "date" && browserTarget()) ||
            idLeft.type.kind === "url" ||
            idLeft.type.kind === "object" ||
            idLeft.type.kind === "record" ||
            // Symbols ARE identity: `Symbol('a') === Symbol('a')` is false,
            // a symbol equals exactly itself, and Symbol.for's interned
            // values compare equal across call sites — all one pointer
            // compare, JS's spec without approximation.
            idLeft.type.kind === "symbol" ||
            // Typed arrays / Buffers ARE objects to ===: pointer identity
            // (buf === buf.swap16() — the in-place mutators return this).
            idLeft.type.kind === "bytes" ||
            idLeft.type.kind === "promise") &&
          typeEquals(idLeft.type, idRight.type)
        ) {
          return { kind: "bin", op: negated ? "!==" : "===", left: idLeft, right: idRight, type: BOOL, loc };
        }
        // Runtime HANDLES are objects to === too: one handle per socket/
        // request/response, so pointer identity IS JS's object equality
        // (`c.pause() === c` — Node's chaining assertions). */
        if (DYN_HANDLE_KINDS.has(idLeft.type.kind) && typeEquals(idLeft.type, idRight.type)) {
          return { kind: "bin", op: negated ? "!==" : "===", left: idLeft, right: idRight, type: BOOL, loc };
        }
        if (lowerer.dynConvertible(idLeft.type) && lowerer.dynConvertible(idRight.type)) {
          return { kind: "dynScalarEq", left: lowerer.coerceToExpected(idLeft, DYN),
            right: lowerer.coerceToExpected(idRight, DYN), ...(negated ? { negated: true as const } : {}), type: BOOL, loc };
        }
        lowerer.unsupported("SC1043", expr);
        break;
      }
      case ts.SyntaxKind.LessThanToken:
      case ts.SyntaxKind.LessThanEqualsToken:
      case ts.SyntaxKind.GreaterThanToken:
      case ts.SyntaxKind.GreaterThanEqualsToken: {
        const cmpOp = op === ts.SyntaxKind.LessThanToken ? "<"
          : op === ts.SyntaxKind.LessThanEqualsToken ? "<="
          : op === ts.SyntaxKind.GreaterThanToken ? ">" : ">=";
        if (bothNum) return { kind: "bin", op: cmpOp, left: arithmeticLeft, right: arithmeticRight, type: BOOL, loc };
        // Browser target: Dates compare by ToPrimitive (number hint): their time values.
        if (browserTarget() && left.type.kind === "date" && right.type.kind === "date") {
          return { kind: "bin", op: cmpOp, left: dateTimeValue(left), right: dateTimeValue(right), type: BOOL, loc };
        }
        if (bothStr) return { kind: "strCmp", op: cmpOp, left, right, type: BOOL, loc };
        if (lowerer.dynConvertible(left.type) && lowerer.dynConvertible(right.type)) {
          return { kind: "libCall", fn: "dyn.compare", args: [lowerer.coerceToExpected(left, DYN),
            lowerer.coerceToExpected(right, DYN), { kind: "strLit", value: cmpOp, type: STRING, loc }], type: BOOL, loc };
        }
        lowerer.unsupported("SC1043", expr);
        break;
      }
      default:
        break;
    }
    lowerer.unsupported("SC1090", expr, `operator '${ts.tokenToString(op) ?? ts.syntaxKindName(op)}'`);
  }

/** `(o as unknown as Store) === this`: identity is the value's own, so an instance asserted through `unknown` (or `any`) into
 * another class compares as the instance it is. A union holding that class compares arm by arm. Null for anything else. */
function lowerReassertedInstance(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  const bare = (e: ts.Expression): ts.Expression => ts.isParenthesizedExpression(e) ? bare(e.expression) : e;
  const outer = bare(node);
  if (!ts.isAsExpression(outer)) return null;
  const top = bare(outer.expression);
  if (!ts.isAsExpression(top) || (top.type.kind !== ts.SyntaxKind.UnknownKeyword && top.type.kind !== ts.SyntaxKind.AnyKeyword)) return null;
  const value = bare(top.expression);
  if (!ts.isIdentifier(value) && value.kind !== ts.SyntaxKind.ThisKeyword) return null;
  const target = lowerer.mapTypeOf(lowerer.checker.getTypeAtLocation(outer));
  if (target?.kind !== "object") return null;
  const lowered = lowerer.lowerExpr(value);
  if (lowered.type.kind === "object") return lowered;
  return lowered.type.kind === "union" && lowerer.armTag(lowered.type.unionId, target) >= 0 ? lowered : null;
}

/** A conditional expression. In JavaScript sources one whose typed
 * lowering fails retries arm by arm: the condition, then each arm as its own
 * skippable operand (lowerSkippableOperand) joined as dyn, so an arm with no
 * static lowering fences only when it is the one evaluated (`typeof g ===
 * "function" ? g.call(x) : fallback`). A failing condition keeps the
 * expression's original fence. */
export function lowerTernaryFenced(lowerer: Lowerer, expr: ts.ConditionalExpression, expected?: IrType): IrExpr {
  if (!isJsSourceFile(expr.getSourceFile()) && !tsUntyped() || lowerer.diagSink !== null) return lowerTernary(lowerer, expr, expected);
  const before = lowerer.diags.length;
  try {
    return lowerTernary(lowerer, expr, expected);
  } catch (err) {
    if (!(err instanceof PoisonError)) throw err;
    const failed = lowerer.diags.splice(before);
    const restore = (): never => { lowerer.diags.length = before; lowerer.diags.push(...failed); throw err; };
    if (failed.some((d) => d.code === "SC9001")) restore();
    try {
      const cond = lowerer.lowerCondition(expr.condition);
      const arm = (node: ts.Expression): IrExpr => lowerer.coerceToExpected(
        lowerSkippableOperand(lowerer, node, DYN, isJsSourceFile(expr.getSourceFile()) ? undefined : () => untypedValue(lowerer, node) ?? lowerer.lowerExpr(node)), DYN);
      const then = arm(expr.whenTrue), else_ = arm(expr.whenFalse);
      if (then.type.kind !== "dyn" || else_.type.kind !== "dyn") return restore();
      const joined: IrExpr = { kind: "ternary", cond, then, else_, type: DYN, loc: locOf(expr) };
      return expected ? lowerer.coerceInto(expr, joined, expected) : joined;
    } catch (retry) {
      if (!(retry instanceof PoisonError)) throw retry;
      return restore();
    }
  }
}

/** An operand the program may never evaluate: a short-circuit operator's
 * right side (`||`, `&&`, `??`). In JavaScript sources one with no static
 * lowering fences at its OWN evaluation instead of fencing the whole
 * statement: the feature-detection fallback `freeGlobal || freeSelf ||
 * Function("return this")()` throws only when both probes fail, as Node
 * evaluates it. The fence throws the operand's own diagnostic (an Error
 * carrying its SC code, like a statement fence) and takes the type `as`
 * (it never produces a value). TypeScript keeps compile fences, and an ICE
 * (SC9001) stays a compile error. */
function lowerSkippableOperand(lowerer: Lowerer, node: ts.Expression, as: IrType | null, lower: () => IrExpr = () => lowerer.lowerExpr(node)): IrExpr {
  if (!defersRefusals(node.getSourceFile()) || lowerer.diagSink !== null) return lower();
  const diagsBefore = lowerer.diags.length;
  try {
    return lower();
  } catch (err) {
    if (!(err instanceof PoisonError)) throw err;
    const fence = lowerer.deferToRuntimeFence(diagsBefore, node, {
      kind: "statement",
      fallback: { code: "SC1090", message: "this operand uses a construct with no static lowering" },
    });
    if (fence?.kind !== "runtimeFence") throw err;
    const type = as === null || as.kind === "void" || isUnitType(as) ? DYN : as;
    return nodeThrowExpr(0, fence.code, fence.message, type, locOf(node));
  }
}

function lowerLogicalChain(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr {
  // Logical chains have a left-nested AST. Keep the native stack bounded
  // while retaining each pair's checker type and lazy operand evaluation.
  const parents: ts.BinaryExpression[] = [];
  let current = expr;
  let result: IrExpr;
  while (true) {
    if (current.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      const fallback = lowerAbsenceAwareOrChain(lowerer, current);
      if (fallback !== null) {
        result = fallback;
        break;
      }
    }
    const left = current.left;
    if (ts.isBinaryExpression(left) &&
        (left.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
         left.operatorToken.kind === ts.SyntaxKind.BarBarToken) &&
        !lowerer.chainRecvByNode.has(left)) {
      parents.push(current);
      current = left;
      continue;
    }
    result = lowerLogicalPair(lowerer, current,
      lowerAbsenceProbe(lowerer, left) ?? lowerer.lowerExpr(left));
    break;
  }
  for (let i = parents.length - 1; i >= 0; i--) {
    result = lowerLogicalPair(lowerer, parents[i]!, result);
  }
  return result;
}

function lowerLogicalPair(lowerer: Lowerer, expr: ts.BinaryExpression, left: IrExpr): IrExpr {
  const op = expr.operatorToken.kind;
  const loc = locOf(expr);
  // Preserve short-circuiting during lowering too: an unreachable member
  // on a specialized value must not poison the surrounding JS statement.
  if (left.kind === "boolLit") {
    const takeRight = op === ts.SyntaxKind.AmpersandAmpersandToken ? left.value : !left.value;
    return takeRight ? lowerer.lowerExpr(expr.right) : left;
  }
  if (left.kind === "unitLit" && op === ts.SyntaxKind.AmpersandAmpersandToken) return left;
  if (op === ts.SyntaxKind.BarBarToken && REF_TRUTHY_KINDS.has(left.type.kind)) return left;
  const right = lowerSkippableOperand(lowerer, expr.right, left.type);
  // A LITERAL-unit left operand (a compile-time undefined/null — the
  // capability-probe members: `process.features.inspector ||
  // !flag.startsWith('--inspect')` reads undefined in a compiled
  // binary): statically falsy, so the operator folds JS-exactly —
  // `unit || X` IS X, `unit && X` IS the unit (X's side effects never
  // run in JS either; the lowered right is simply dropped). Literal
  // units only — computed unit-typed values keep the fences below.
  if (left.kind === "unitLit") {
    return op === ts.SyntaxKind.BarBarToken ? right : left;
  }
  // JS objects and symbols are always truthy. In `ref || fallback`
  // the fallback is therefore unreachable and the result is the
  // already-evaluated left value — the browser-fallback idiom used by
  // packages for `process.argv || []` and `process.env || {}`. The
  // operand itself remains in the IR, preserving reads/calls that
  // produce the reference; only the unreachable right lowering drops.
  if (op === ts.SyntaxKind.BarBarToken && REF_TRUTHY_KINDS.has(left.type.kind)) {
    return left;
  }
  if (left.type.kind === "dyn" || right.type.kind === "dyn") {
    // A checked-dynamic operand (`fn.name || '<anonymous>'` —
    // test/common's _mustCallInner): both sides live in the checked-dynamic tree and
    // the deciding test is ToBoolean over the dyn kind
    // (scr_dyn_truthy) — JS value semantics exactly, result dyn. The
    // non-dyn side converts through the usual boundary; a value with
    // no dyn representation keeps the fence.
    const l = lowerer.coerceToExpected(left, DYN);
    const r = lowerer.coerceToExpected(right, DYN);
    if (l.type.kind !== "dyn" || r.type.kind !== "dyn") {
      lowerer.unsupported("SC1100", expr, "logical operators on 'unknown' values");
    }
    return {
      kind: "logical",
      op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
      left: l,
      right: r,
      type: DYN, loc,
    };
  }
  if (left.type.kind === "jsval" || right.type.kind === "jsval") {
    return {
      kind: "logical",
      op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
      left: lowerer.jsvalIn(left, expr.left),
      right: lowerer.jsvalIn(right, expr.right),
      type: JSVAL, loc,
    };
  }
  if (isJsSourceFile(expr.getSourceFile()) && op === ts.SyntaxKind.AmpersandAmpersandToken &&
      left.type.kind === "union" && (lowerer.unions.get(left.type.unionId)?.arms.some((arm) => arm.kind === "bool")) &&
      !typeEquals(left.type, right.type) && lowerer.dynConvertible(left.type) && lowerer.dynConvertible(right.type)) {
    return { kind: "logical", op: "&&", left: lowerer.coerceToExpected(left, DYN), right: lowerer.coerceToExpected(right, DYN), type: DYN, loc };
  }
  if (left.type.kind === "union" || right.type.kind === "union") {
    // Test the deciding operand in its own representation. The result
    // contains only the values that can survive short-circuit evaluation.
    let target = lowerer.mapTypeOf(lowerer.typeOf(expr));
    // Index reads can be absent without noUncheckedIndexedAccess. Their
    // explicit nullish fallback still runs, even if the checker discarded it.
    if (target !== null) {
      const returned = [right.type, ...(op === ts.SyntaxKind.AmpersandAmpersandToken ? [left.type] : [])];
      for (const type of returned) {
        const arms = type.kind === "union" ? lowerer.unions.get(type.unionId)?.arms ?? [] : [type];
        for (const arm of arms) {
          if (arm.kind === "undefinedT" && !isUnitType(target)) target = lowerer.runtimeOptionalType(target);
          if (arm.kind === "nullT") target = withUnitArm(target, arm.kind, lowerer.unions) ?? target;
        }
      }
    }
    // A broad-JSDoc npm-static body can leave the CHECKER result `any`
    // even after declaration-backed specialization has recovered both
    // operands (`helpOption && args.find(...)` in commander). When the
    // left consists only of always-truthy references and falsy units,
    // the static result is exactly the right operand plus those units.
    if (
      op === ts.SyntaxKind.AmpersandAmpersandToken &&
      target === null &&
      lowerer.implicitParamTypes !== null &&
      npmStaticPackageOfPath(expr.getSourceFile().fileName) !== null &&
      (lowerer.typeOf(expr).flags & ts.TypeFlags.Any) !== 0 &&
      left.type.kind === "union"
    ) {
      const leftArms = lowerer.unions.get(left.type.unionId)?.arms;
      const rightArms = right.type.kind === "union"
        ? lowerer.unions.get(right.type.unionId)?.arms
        : [right.type];
      const rightIsStatic = rightArms?.every(
        (arm) => arm.kind !== "dyn" && arm.kind !== "caught" && arm.kind !== "jsval" && arm.kind !== "void",
      ) ?? false;
      if (
        leftArms && rightArms && rightIsStatic &&
        leftArms.some(isUnitType) &&
        leftArms.every((arm) => isUnitType(arm) || REF_TRUTHY_KINDS.has(arm.kind))
      ) {
        const byKey = new Map<string, IrType>();
        for (const arm of [...rightArms, ...leftArms.filter(isUnitType)]) {
          byKey.set(typeKey(arm), arm);
        }
        const arms = sortArms([...byKey.values()]);
        if (arms.length > 1) {
          const source = right.type.kind === "union" ? lowerer.unions.get(right.type.unionId) : undefined;
          target = { kind: "union", unionId: source
            ? lowerer.unions.transform(source, arms)
            : lowerer.unions.intern(arms) };
        }
      }
    }
    // `&&` over an always-truthy plain left operand (an array, object or function value) whose result union has no
    // arm for it: every JS object is truthy, so `list && list[0]` evaluates the left for its effects and answers the
    // right. Coercing the left into that union would trap at run time where Node answers the right operand
    // (upstream af0c7f6a8, opt/silent-bugs).
    if (
      op === ts.SyntaxKind.AmpersandAmpersandToken &&
      target?.kind === "union" &&
      REF_TRUTHY_KINDS.has(left.type.kind) &&
      lowerer.armTag(target.unionId, left.type) < 0
    ) {
      return {
        kind: "seqExpr",
        stmts: [{ kind: "exprStmt", expr: left, loc }],
        result: lowerer.coerceInto(expr.right, right, target),
        type: target,
        loc,
      };
    }
    if (target?.kind === "union") {
      // `&&` whose left does NOT fit the result union: the checker
      // built that result by DROPPING left arms which are always
      // truthy (`Option | undefined && string | undefined` answers
      // `string | undefined`, not `Option | string | undefined`).
      // Evaluate the left once, test it in its own union, and retag it
      // only on the falsy path. Any stranded reference arms are
      // unreachable there because every JS object is truthy.
      if (op === ts.SyntaxKind.AmpersandAmpersandToken && left.type.kind === "union" && !typeEquals(left.type, target)) {
        const def = lowerer.unions.get(left.type.unionId);
        const trappable = new Set<number>();
        // A string arm whose checker type is only non-empty literals (`"top-left" | "center"`) is always truthy too.
        const stringsTruthy = ts.constituentTypes(lowerer.typeOf(expr.left)).every((t) =>
          (t.flags & ts.TypeFlags.StringLike) === 0 || (t.isStringLiteralType() && String(t.value) !== ""));
        def?.arms.forEach((arm, tag) => {
          if (lowerer.armTag(target.unionId, arm) < 0 && (REF_TRUTHY_KINDS.has(arm.kind) || (arm.kind === "string" && stringsTruthy))) {
            trappable.add(tag);
          }
        });
        const retag = trappable.size === 0
          ? null
          : lowerer.unionRetagHelper(left.type.unionId, target.unionId, loc, trappable);
        if (retag) {
          lowerer.requireTruthyUnion(left.type.unionId, expr);
          const stmts: IrStmt[] = [];
          let stable: IrExpr = left;
          if (!isSafeToRepeat(left)) {
            const local = lowerer.declareHiddenLocal("%and", left.type);
            stmts.push({ kind: "varDecl", localId: local.id, init: left, loc });
            stable = varRef(local.id, left.type, loc);
          }
          const result: IrExpr = {
            kind: "ternary",
            cond: lowerer.ensureBool(stable, expr.left),
            then: lowerer.coerceInto(expr.right, right, target),
            else_: { kind: "call", callee: retag, args: [stable], type: target, loc },
            type: target,
            loc,
          };
          return stmts.length === 0 ? result : { kind: "seqExpr", stmts, result, type: target, loc };
        }
      }
      // `||` whose left does NOT fit the result union: the checker built
      // that result by DROPPING the left's falsy arms (`process.env.X ||
      // null` is `string | null`, `|| 3000` is `string | number` — the
      // `undefined` is gone from both), so coercing the left eagerly, as
      // the shared shape below does, retags an arm the test is about to
      // rule out and throws where Node yields the default. Single-eval
      // instead: test the left in its OWN union and retag only on the
      // truthy side, where the dropped arms are unreachable.
      if (op === ts.SyntaxKind.BarBarToken && left.type.kind === "union" && !typeEquals(left.type, target)) {
        // A boolean arm that only ever holds `false` (`typeof id === "string" && id`, or any `test && value`) is dropped
        // with the units, unless the checker's left type can be `true`.
        const onlyFalse = ts.constituentTypes(lowerer.typeOf(expr.left)).every((t) =>
          (t.flags & ts.TypeFlags.BooleanLike) === 0 || lowerer.checker.typeToString(t) === "false");
        const trappable = new Set<number>();
        if (onlyFalse) {
          lowerer.unions.get(left.type.unionId)?.arms.forEach((arm, tag) => {
            if (arm.kind === "bool" && lowerer.armTag(target.unionId, arm) < 0) trappable.add(tag);
          });
        }
        const retag = lowerer.unionRetagHelper(left.type.unionId, target.unionId, loc, trappable.size === 0 ? undefined : trappable);
        if (retag) {
          lowerer.requireTruthyUnion(left.type.unionId, expr);
          return {
            kind: "orDefault",
            left,
            right: lowerer.coerceInto(expr.right, right, target),
            retag,
            type: target,
            loc,
          };
        }
      }
      lowerer.requireTruthyUnion(target.unionId, expr);
      return {
        kind: "logical",
        op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
        left: lowerer.coerceInto(expr.left, left, target),
        right: lowerer.coerceInto(expr.right, right, target),
        type: target, loc,
      };
    }
    // `u || d` NARROWED by the default: the checker types the result
    // as u's single non-unit arm (`marker() || "default"`) — evaluate
    // u once, truthy extracts the arm, falsy takes d lazily (the
    // orDefault node, nullish's truthiness sibling). An UNMAPPABLE
    // checker result takes the same rule (`options.runner ||
    // defaultRunner` — tsc's union of two structurally-compatible
    // function types has no representation, while the left's one
    // non-unit arm is the only representable answer): the default
    // must coerce into the arm or fence on its own.
    if (
      op === ts.SyntaxKind.BarBarToken &&
      left.type.kind === "union"
    ) {
      const def = lowerer.unions.get(left.type.unionId);
      const rest = def ? def.arms.filter((a) => !isUnitType(a)) : [];
      const funcArmDefault =
        rest[0]?.kind === "func" && (target === null || target.kind === "func");
      if (rest.length === 1 && ((target !== null && typeEquals(target, rest[0]!)) || funcArmDefault)) {
        lowerer.requireTruthyUnion(left.type.unionId, expr);
        const dflt = lowerer.lowerExprExpecting(expr.right, rest[0]!);
        return { kind: "orDefault", left, right: dflt, type: rest[0]!, loc };
      }
    }
    // JavaScript defaults can join differently inferred object layouts.
    // When both operands have native checked representations, preserve
    // the deciding value and short-circuit evaluation in that domain.
    if ((isJsSourceFile(expr.getSourceFile()) || tsUntyped()) &&
        lowerer.dynConvertible(left.type) && lowerer.dynConvertible(right.type)) {
      return {
        kind: "logical", op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
        left: lowerer.coerceInto(expr.left, left, DYN),
        right: lowerer.coerceInto(expr.right, right, DYN), type: DYN, loc,
      };
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      `logical operators on union-typed values outside conditions (${NARROW_FIRST})`,
    );
  }
  const kind = left.type.kind;
  if (
    kind !== right.type.kind ||
    (kind !== "f64" && kind !== "string" && kind !== "bool")
  ) {
    // Mixed PLAIN operands (`value || null`, `flag || undefined`,
    // `s || 0`): JS value semantics still compile when the checker
    // types the RESULT as one union both operands coerce into — the
    // same lift the union-operand path above takes, arriving here
    // with two plain arm values instead.
    const target = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (target?.kind === "union") {
      lowerer.requireTruthyUnion(target.unionId, expr);
      return {
        kind: "logical",
        op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
        left: lowerer.coerceInto(expr.left, left, target),
        right: lowerer.coerceInto(expr.right, right, target),
        type: target, loc,
      };
    }
    // JavaScript: operands with no common type (`pretty && new LineCounter()`) decide as untyped values, as JavaScript
    // does. One that is a call returning nothing (Vue's isDirty, `refreshComputed(dep.computed) || ...`) runs for its
    // effect and stands for undefined, falsy.
    if (isJsSourceFile(expr.getSourceFile())) {
      const asValue = (operand: IrExpr): IrExpr => operand.type.kind === "void"
        ? { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: operand, loc: operand.loc }], result: dynUndefinedExpr(operand.loc), type: DYN, loc: operand.loc }
        : operand;
      const l = asValue(left), r = asValue(right);
      if (lowerer.dynConvertible(l.type) && lowerer.dynConvertible(r.type)) {
        return {
          kind: "logical", op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
          left: lowerer.coerceInto(expr.left, l, DYN), right: lowerer.coerceInto(expr.right, r, DYN), type: DYN, loc,
        };
      }
    }
    lowerer.unsupported("SC1042", expr);
  }
  return {
    kind: "logical",
    op: op === ts.SyntaxKind.AmpersandAmpersandToken ? "&&" : "||",
    left, right, type: left.type, loc,
  };
}

  function lowerAbsenceAwareOrChain(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr | null {
    const nodes: ts.Expression[] = [];
    const pending: ts.Expression[] = [expr];
    while (pending.length !== 0) {
      const node = pending.pop()!;
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
        pending.push(node.right, node.left);
      } else {
        nodes.push(node);
      }
    }
    if (nodes.length < 3) return null;
    const lowered: IrExpr[] = [];
    for (const [i, node] of nodes.entries()) lowered.push(lowerAbsenceProbe(lowerer, node) ?? (i === 0 ? lowerer.lowerExpr(node) : lowerSkippableOperand(lowerer, node, lowered[i - 1]!.type)));
    if (!lowered.some((value) => value.type.kind === "union" && lowerer.armTag(value.type.unionId, UNDEFINED_T) >= 0)) {
      return null;
    }
    let result = lowered[lowered.length - 1]!;
    for (let i = lowered.length - 2; i >= 0; i--) {
      const left = lowered[i]!;
      const loc = locOf(nodes[i]!);
      if (left.type.kind === "union") {
        const def = lowerer.unions.get(left.type.unionId);
        const nonUnit = def?.arms.filter((arm) => !isUnitType(arm)) ?? [];
        if (nonUnit.length !== 1 || !typeEquals(nonUnit[0]!, result.type)) return null;
        lowerer.requireTruthyUnion(left.type.unionId, expr);
        result = { kind: "orDefault", left, right: result, type: result.type, loc };
        continue;
      }
      if (!typeEquals(left.type, result.type)) return null;
      result = { kind: "logical", op: "||", left, right: result, type: result.type, loc };
    }
    return result;
  }

/** `typeof e === "lit"` / `typeof e !== "lit"` where e is a catch
   * binding: the runtime kind test over the snapshot's tag. Only the
   * primitive literals narrow ("string"/"number"/"boolean" — exactly what
   * the exception cell can distinguish); "object"/"function"/"undefined"
   * cannot be answered from the payload kinds (a thrown array and a thrown
   * record are both refs) and get the instanceof hint. Null when neither
   * side is a typeof over a catch binding (not this pattern). */
/** The %Error-rooted object type inside a checker type, or null: the
   * direct mapping when it IS one, else the first mappable %Error-rooted
   * constituent of an intersection (`Error & Record<"code", unknown>` —
   * what `err instanceof Error && "code" in err` narrows a catch binding
   * to; the refinement parts are type-level decoration, the VALUE is the
   * error object). */
  /** Whether `m` is a compiled class whose chain reaches a builtin error class. */
  function errorRootedClass(lowerer: Lowerer, m: IrType | null): m is IrType & { kind: "object" } {
    if (m?.kind !== "object") return false;
    for (let info = lowerer.classes.get(m.className) ?? null; info; info = info.base ?? null) if (RUNTIME_ERROR_CLASSES.has(info.def.name)) return true;
    return false;
  }

  function errorRootedObjectOf(lowerer: Lowerer, t: ts.Type): IrType | null {
    const rooted = (m: IrType | null): m is IrType & { kind: "object" } => errorRootedClass(lowerer, m);
    const direct = lowerer.mapTypeOf(t);
    if (rooted(direct)) return direct;
    if (t.isIntersectionType()) {
      for (const part of ts.constituentTypes(t)) {
        const m = lowerer.mapTypeOf(part);
        if (rooted(m)) return m;
      }
    }
    return null;
  }

/** `typeof e.code === "string"` / `"undefined"` (and the `!==` forms)
   * where e — through parens and as-casts — is a catch binding or a value
   * of %Error-rooted type: the runtime error's code slot is a string
   * exactly when present, so the typeof test IS the presence test (the
   * isErrnoException predicate's third conjunct,
   * `typeof (err as Record<string, unknown>).code === "string"`). The
   * as-cast changes the expression's TYPE, never the value — peeled like
   * lowerProcessStreamProperty's receiver match. Null for every other
   * shape, so the sibling typeof lowerings keep trying. */
  function lowerErrorCodeTypeofTest(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    const negated = expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    for (const [a, b] of operandPairs(expr)) {
      if (!ts.isTypeOfExpression(a)) continue;
      let prop: ts.Expression = a.expression;
      while (ts.isParenthesizedExpression(prop)) prop = prop.expression;
      if (!ts.isPropertyAccessExpression(prop) || prop.questionDotToken) continue;
      if (prop.name.text !== "code") continue;
      let recv: ts.Expression = prop.expression;
      while (ts.isParenthesizedExpression(recv) || ts.isAsExpression(recv) || ts.isTypeAssertion(recv)) recv = recv.expression;
      const errT = errorRootedObjectOf(lowerer, lowerer.typeOf(recv));
      if (!errT) continue;
      const caught = lowerer.caughtLocalOf(recv);
      let receiver: IrExpr;
      if (caught) {
        // The checker proved the Error narrowing (errT above), so the
        // trusted extraction is sound — caughtRead itself would fence on
        // the intersection spelling.
        receiver = {
          kind: "caughtNarrow",
          value: { kind: "varRef", localId: caught.id, type: CAUGHT, loc },
          type: errT,
          loc,
        };
      } else {
        receiver = lowerer.lowerExpr(recv);
        if (receiver.type.kind !== "object") continue;
      }
      if (!ts.isStringLiteral(b)) continue;
      if (b.text !== "string" && b.text !== "undefined") continue;
      const codeType = lowerer.envValueType();
      if (codeType.kind !== "union") throw new InternalCompilerError("lowerer bug: error code type is not a union");
      const undefTag = lowerer.armTag(codeType.unionId, UNDEFINED_T);
      const read: IrExpr = { kind: "libCall", fn: "error.code", args: [receiver], type: codeType, loc };
      // typeof === "string" ⇔ the code slot is present (NOT the undefined
      // arm); === "undefined" ⇔ absent. `!==` flips either.
      const isNotUndef = b.text === "string" ? !negated : negated;
      return {
        kind: "unionIsTag",
        unionId: codeType.unionId,
        tag: undefTag,
        ...(isNotUndef ? { negated: true as const } : {}),
        value: read,
        type: BOOL,
        loc,
      };
    }
    return null;
  }

  export function lowerCaughtTypeofTest(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    const negated = expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    for (const [a, b] of operandPairs(expr)) {
      if (!ts.isTypeOfExpression(a)) continue;
      const local = lowerer.caughtLocalOf(a.expression);
      if (!local) continue;
      if (!ts.isStringLiteral(b)) {
        lowerer.unsupported(
          "SC1090",
          expr,
          "'typeof' catch-binding tests against non-literal strings",
        );
      }
      if (b.text === "string" || b.text === "number" || b.text === "boolean" || b.text === "object") {
        return {
          kind: "caughtTest",
          value: { kind: "varRef", localId: local.id, type: CAUGHT, loc },
          test: b.text,
          ...(negated ? { negated: true } : {}),
          type: BOOL,
          loc,
        };
      }
      lowerer.unsupported(
        "SC1090",
        b,
        `'typeof' catch-binding tests against "${b.text}" (only "string"/"number"/"boolean"/"object" are supported)`,
      );
    }
    return null;
  }

/** The static `typeof` answer for a union ARM's IR type, or null when the
   * arm has no fixed answer. Unit arms are known (`typeof undefined` is
   * "undefined", `typeof null` is "object" — JS's oldest wart, preserved
   * exactly); every ref kind is a JS object ("object"), func arms would be
   * "function" (unions never carry them — defensive), and the jsval/dyn/
   * caught/void/union kinds cannot appear as arms. */
  function typeofAnswer(arm: IrType): string | null {
    switch (arm.kind) {
      case "f64": return "number";
      case "string": return "string";
      case "bool": return "boolean";
      case "undefinedT": return "undefined";
      case "func": case "classval": return "function";
      case "symbol": return "symbol";
      case "bigint": return "bigint";
      case "nullT":
      case "array": case "map": case "set": case "regex": case "bytes":
      case "url": case "searchParams": case "stats": case "fileHandle": case "spawnRes": case "child":
      case "netServer": case "netSocket": case "httpReq": case "httpRes":
      case "httpClientReq": case "secureCtx": case "fsWatcher":
      case "cryptoHash": case "cryptoHmac":
      case "childStream": case "childWriter": case "procStream":
      case "object": case "record": case "promise":
        return "object";
      default:
        return null;
    }
  }

/** ALIASED-TYPEOF narrowing (npm-static JS): the narrows a condition
   * PROVES about typeof-aliased operands when it evaluates to `polarity` —
   * ms's `var type = typeof val; if (type === 'string' && val.length > 0)`
   * shape, which tsc narrows only for CONST aliases. The walk follows the
   * checker's own condition structure: parens, `!`, `&&` under true, `||`
   * under false, and ===/!== leaves against string literals. A leaf
   * qualifies when the alias is a never-reassigned var/let/const local
   * initialized `typeof <param>`, the operand is a never-written
   * identifier PARAMETER of a function containing the test (so `typeof
   * val` is a post-entry constant and the alias can never be stale — the
   * condition itself still lowers as the plain string comparison), the
   * operand's type maps to a union whose arms all have static typeof
   * answers, and EXACTLY ONE arm answers the literal. The result feeds
   * lowerer.narrowingAliases: branch-scoped typeOf overrides, bridged by
   * maybeNarrow's ordinary unionNarrow. */
  export function aliasTypeofNarrows(lowerer: Lowerer, cond: ts.Expression, polarity: boolean): { sym: ts.Symbol; tsArm: ts.Type }[] {
    const out: { sym: ts.Symbol; tsArm: ts.Type }[] = [];
    const strip = (e: ts.Expression): ts.Expression => {
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      return e;
    };
    const walk = (e0: ts.Expression, pol: boolean): void => {
      const e = strip(e0);
      if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) {
        walk(e.operand, !pol);
        return;
      }
      if (!ts.isBinaryExpression(e)) return;
      const k = e.operatorToken.kind;
      if (k === ts.SyntaxKind.AmpersandAmpersandToken && pol) {
        walk(e.left, true);
        walk(e.right, true);
        return;
      }
      if (k === ts.SyntaxKind.BarBarToken && !pol) {
        walk(e.left, false);
        walk(e.right, false);
        return;
      }
      const positive =
        (k === ts.SyntaxKind.EqualsEqualsEqualsToken && pol) ||
        (k === ts.SyntaxKind.ExclamationEqualsEqualsToken && !pol);
      if (!positive) return;
      const leaf = aliasTypeofArmOf(lowerer, e, strip);
      if (leaf) out.push(leaf);
    };
    if (implicitMonoFile(cond.getSourceFile())) walk(cond, polarity);
    return out;
  }

/** Visit both operand orders while keeping the sequence an array of pairs. */
  function operandPairs(expr: ts.BinaryExpression): [ts.Expression, ts.Expression][] {
    return [[expr.left, expr.right], [expr.right, expr.left]];
  }

/** One ===/!== leaf of aliasTypeofNarrows — the qualification battery. */
  function aliasTypeofArmOf(lowerer: Lowerer, e: ts.BinaryExpression,
    strip: (x: ts.Expression) => ts.Expression,): { sym: ts.Symbol; tsArm: ts.Type } | null {
    for (const [a0, b] of operandPairs(e)) {
      if (!ts.isStringLiteral(b)) continue;
      const a = strip(a0);
      if (!ts.isIdentifier(a)) continue;
      const aliasSym = lowerer.resolveValueSymbol(a);
      const aliasDecl = aliasSym ? lowerer.checker.valueDeclarationOf(aliasSym) : undefined;
      if (!aliasSym || !aliasDecl || !ts.isVariableDeclaration(aliasDecl) || aliasDecl.initializer === undefined) continue;
      const init = strip(aliasDecl.initializer);
      if (!ts.isTypeOfExpression(init)) continue;
      const opnd = strip(init.expression);
      if (!ts.isIdentifier(opnd)) continue;
      if (!bindingNeverReassigned(lowerer, aliasSym, aliasDecl)) continue;
      const valSym = lowerer.resolveValueSymbol(opnd);
      const valDecl = valSym ? lowerer.checker.valueDeclarationOf(valSym) : undefined;
      if (!valSym || !valDecl) continue;
      // v1: identifier PARAMETERS only — initialized at function entry,
      // before any alias can capture their typeof.
      if (!ts.isParameter(valDecl) || !ts.isIdentifier(valDecl.name)) continue;
      if (!bindingNeverReassigned(lowerer, valSym, valDecl)) continue;
      const fn = valDecl.parent;
      if (fn === undefined || !(e.pos >= fn.pos && e.end <= fn.end)) continue;
      const valT = lowerer.typeOf(opnd); // override-aware: implicit bindings compose
      const mapped = lowerer.mapTypeOf(valT);
      if (mapped?.kind !== "union") continue;
      const def = lowerer.unions.get(mapped.unionId);
      const answers = def?.arms.map(typeofAnswer);
      if (!def || !answers || !answers.every((s): s is string => s !== null)) continue;
      const tags = answers.flatMap((s, i) => (s === b.text ? [i] : []));
      if (tags.length !== 1) continue;
      const arm = def.arms[tags[0]!]!;
      // The checker-side arm: the union part whose (widened) mapping IS
      // the proven IR arm — what typeOf answers inside the branch.
      const parts = valT.isUnionType() ? ts.constituentTypes(valT) : [valT];
      const tsArm = parts.find((p) => {
        const m = lowerer.mapTypeOf(lowerer.checker.getBaseTypeOfLiteralType(p));
        return m !== null && typeEquals(m, arm);
      });
      if (!tsArm) continue;
      return { sym: valSym, tsArm: lowerer.checker.getBaseTypeOfLiteralType(tsArm) };
    }
    return null;
  }

/** `typeof v === "lit"` / `typeof v !== "lit"` where v is UNION-typed: the
   * arms whose static typeof answer equals the literal form a tag set, and
   * the test is a runtime tag test — one `unionIsTag` for a single matching
   * arm (the operand embeds once, so even effectful operands compose), a
   * short-circuit chain for several (pure reads only — the operand rides
   * every test, exactly the `== null` composition rule). When every arm
   * answers the same way the comparison is statically decided and folds to
   * a bool literal — dropping only a side-effect-free read, the same
   * trust-the-checker bet as lowerUnitComparison. tsc's control-flow
   * narrowing then types the branches, and reads bridge through
   * maybeNarrow's unionNarrow as usual. Null when neither side is a typeof
   * over a union-typed operand or the literal side isn't a literal (the
   * bare-typeof value form then composes with strEq for pure operands). */
  function lowerUnionTypeofTest(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    const negated = expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    for (const [a, b] of operandPairs(expr)) {
      if (!ts.isTypeOfExpression(a)) continue;
      // A global the host supplies (or nothing defines) may be absent: reading it to switch on its tag would throw,
      // where typeof answers "undefined". The bare typeof asks the host instead.
      if (hostSuppliedGlobalName(lowerer, a.expression) !== null || undefinedAmbientGlobal(lowerer, a.expression)) continue;
      if (lowerer.mapTypeOf(lowerer.typeOf(a.expression))?.kind !== "union") continue;
      if (!ts.isStringLiteral(b)) continue; // bare-typeof + strEq handles pure operands
      let value = lowerer.lowerExpr(a.expression);
      if (value.type.kind !== "union") continue; // defensive: an already-narrowed use
      const unionId = value.type.unionId;
      const def = lowerer.unions.get(unionId);
      const answers = def?.arms.map(typeofAnswer);
      if (!def || !answers || !answers.every((s): s is string => s !== null)) continue;
      const tags = answers.flatMap((s, i) => (s === b.text ? [i] : []));
      if (tags.length === 0 || tags.length === def.arms.length) {
        const folded: IrExpr = { kind: "boolLit", value: (tags.length !== 0) !== negated, type: BOOL, loc };
        if (isSafeToRepeat(value)) return folded;
        // The answer needs no part of the operand, but JavaScript still
        // evaluates it: a getter runs, a call runs, a throwing read throws
        // before the comparison answers. Read it once for that effect, then
        // answer the constant: the same order Node runs.
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc }], result: folded, type: BOOL, loc };
      }
      const isTag = (tag: number): IrExpr => ({
        kind: "unionIsTag", unionId, tag, negated, value, type: BOOL, loc,
      });
      if (tags.length === 1) return isTag(tags[0]!);
      // An operand that does more than read (a getter, a member of several classes) is evaluated once.
      const held = isSafeToRepeat(value) ? null : lowerer.declareHiddenLocal("%typeof", value.type), operand = value;
      if (held) value = { kind: "varRef", localId: held.id, type: held.type, loc };
      // Tag-in-set as a short-circuit chain (De Morgan for `!==`).
      let acc = isTag(tags[0]!);
      for (const t of tags.slice(1)) {
        acc = { kind: "logical", op: negated ? "&&" : "||", left: acc, right: isTag(t), type: BOOL, loc };
      }
      return held ? { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: operand, loc }], result: acc, type: BOOL, loc } : acc;
    }
    return null;
  }

/** `typeof v === "lit"` / `typeof v !== "lit"` where v is `unknown`-typed
   * (dyn): the runtime kind test over the dyn node's tag. Only the kinds a
   * later read can bridge narrow ("string"/"number"/"boolean") plus
   * "undefined" (no payload to read); "object"/"function" tests keep the
   * fence — an object-narrowed `unknown` read has no lowering anyway (a
   * checked cast `v as T` is the supported extraction). Null when neither
   * side is a typeof over a dyn-typed operand (not this pattern). */
  function lowerDynTypeofTest(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    const negated = expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    for (const [a, b] of operandPairs(expr)) {
      if (!ts.isTypeOfExpression(a)) continue;
      if (lowerer.isStdlibGlobal(a.expression, "fetch")) continue;
      // A possibly absent host global: the bare typeof asks the host (see lowerUnionTypeofTest).
      if (hostSuppliedGlobalName(lowerer, a.expression) !== null || undefinedAmbientGlobal(lowerer, a.expression)) continue;
      // Non-literal comparisons use the ordinary typeof string value,
      // preserving both operands' evaluation order without a narrowing test.
      if (!ts.isStringLiteral(b)) continue;
      const declared = lowerer.mapTypeOf(lowerer.typeOf(a.expression));
      let value: IrExpr;
      if (declared?.kind === "dyn") {
        value = lowerer.lowerExpr(a.expression);
        if (value.type.kind !== "dyn") continue; // defensive: an already-narrowed use
      } else if (lowerer.caughtLocalOf(a.expression)) {
        continue; // the caught lowering's territory (it ran first and declined)
      } else {
        // `typeof (value as T).field === "string"` — the raw-object
        // validation idiom (routes.ts's isValidRoute): the `as` is erasure
        // in JS, so the READ is the dyn KEYED read of the un-cast value —
        // a missing key answers undefined and the guard goes false,
        // Node-exact — never the checked cast (validating T here would
        // throw on exactly the values the guard exists to reject).
        const unparen = (e: ts.Expression): ts.Expression => {
          while (ts.isParenthesizedExpression(e)) e = e.expression;
          return e;
        };
        let keyed: IrExpr | null = null;
        const pn = unparen(a.expression);
        if (ts.isPropertyAccessExpression(pn) && !pn.questionDotToken && ts.isIdentifier(pn.name)) {
          const recv = unparen(pn.expression);
          if (ts.isAsExpression(recv) || ts.isTypeAssertion(recv)) {
            const inner = unparen(recv.expression);
            const obj = tryLowerExpression(lowerer, inner);
            if (obj?.type.kind === "dyn") {
              keyed = {
                kind: "dynKeyGet",
                key: { kind: "strLit", value: pn.name.text, type: STRING, loc },
                value: obj,
                type: DYN,
                loc,
              };
            }
            // The same idiom over a union narrowed by the assertion (`typeof (plugin as Plugin).bind === "function"`
            // over `Spec | Plugin`): the member of whatever the union holds.
            else keyed = assertedUnionMemberRead(lowerer, a.expression);
          }
        }
        if (keyed) {
          value = keyed;
        } else {
          // A narrowing residue of `unknown`: a `!== undefined` (or truthy)
          // guard ahead of the typeof test spells the operand `{}`/`{} |
          // null` — no useful static mapping, but the READ is still the dyn
          // value (`if (obj.name !== undefined) { if (typeof obj.name !==
          // "string") ... }`, the validateConfig idiom). Probe the lowering
          // and claim exactly the dyn results; anything else keeps its
          // sibling lowerings and fences untouched.
          const probed = tryLowerExpression(lowerer, a.expression);
          if (probed?.type.kind !== "dyn") continue;
          value = probed;
        }
      }
      if (b.text === "string" || b.text === "number" || b.text === "boolean" || b.text === "undefined" || b.text === "bigint" || b.text === "symbol") {
        return {
          kind: "dynTest",
          test: b.text,
          ...(negated ? { negated: true as const } : {}),
          value,
          type: BOOL,
          loc,
        };
      }
      // `typeof v === "object"`: the dyn answers exactly (object, array,
      // bytes, and null kinds — JS's oldest wart preserved). tsc narrows
      // the branch to `object | null`; reads past the narrow take the
      // checked-cast path per site.
      if (b.text === "object") {
        return {
          kind: "dynTest",
          test: "object",
          ...(negated ? { negated: true as const } : {}),
          value,
          type: BOOL,
          loc,
        };
      }
      // `typeof v === "function"`: a REAL runtime test since the checked-dynamic tree's
      // function kind exists (boxed closures — the mustCall guard
      // `if (typeof fn !== 'function') throw` answers honestly).
      if (b.text === "function") {
        return {
          kind: "dynTest",
          test: "function",
          ...(negated ? { negated: true as const } : {}),
          value,
          type: BOOL,
          loc,
        };
      }
      // Native checked values do not yet carry symbols.
      if (b.text === "symbol") {
        return { kind: "boolLit", value: negated, type: BOOL, loc };
      }
      // A string typeof can never produce (ES2015+: the result is one of eight
      // names) makes the test constant, e.g. React's old-IE probe
      // `"unknown" !== typeof event.cancelBubble`; the operand still runs.
      if (!TYPEOF_RESULTS.has(b.text)) {
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc }], result: { kind: "boolLit", value: negated, type: BOOL, loc }, type: BOOL, loc } as IrExpr;
      }
      lowerer.unsupported(
        "SC1090",
        b,
        `'typeof' tests against "${b.text}" on 'unknown' values (only "string"/"number"/` +
          `"boolean"/"undefined"/"object" narrow; use a checked cast — 'v as T' — to extract)`,
      );
    }
    return null;
  }

/** `exports.<name>` in a JS module whose `module.exports =` REPLACED the
   * export object, with no `exports.<name> =` attachment anywhere in the
   * file: the read observes the ORIGINAL (empty-here) exports object, so
   * the honest value is undefined (Node's object identity exactly; tsc's
   * CJS model types the read off the replacement — identity-blind). Null
   * everywhere else: no replacement, a real attachment of this name, a
   * shadowing binding named `exports`, or write position. */
  function lowerReplacedExportsRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    if (expr.questionDotToken) return null;
    const recv = expr.expression;
    if (!ts.isIdentifier(recv) || recv.text !== "exports") return null;
    const sf = expr.getSourceFile();
    if (!isJsSourceFile(sf) || isNodeEsmFile(sf, lowerer.program)) return null;
    if (lowerer.peekLocal(recv) || lowerer.globalOf(recv)) return null; // a user binding shadows
    // Write position is the export-assignment machinery's territory.
    if (ts.isBinaryExpression(expr.parent) && expr.parent.left === expr &&
        expr.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return null;
    }
    let replaced = false;
    for (const stmt of sf.statements) {
      const cjs = cjsExportAssignmentOf(stmt);
      if (!cjs) continue;
      if (cjs.kind === "table" && cjsExportDiscardReason(stmt) === null) replaced = true;
      if (cjs.kind === "member" && ts.isIdentifier(cjs.name) && cjs.name.text === expr.name.text) {
        return null; // a real attachment of this name exists somewhere
      }
    }
    if (!replaced) return null;
    return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(expr) };
  }

/** A read that resolves to a CJS export-table ACCESSOR property
   * (`module.exports = { get path() {...}, set path(v) {...} }`): the
   * getter lifts as a module-level function (module globals need no
   * captures) — interned per declaration so every read site calls ONE
   * function — and the read IS the call, Node's per-read evaluation
   * exactly. Null when the identifier doesn't resolve to such a property
   * (or it has no getter: a setter-only read answers undefined in Node —
   * rare enough to keep fenced). */
  function cjsExportAccessorRead(lowerer: Lowerer, ident: ts.Identifier): IrExpr | null {
    const symbol = lowerer.resolveValueSymbol(ident);
    const getter = symbol ? lowerer.checker.declarationsOf(symbol).find(ts.isGetAccessorDeclaration) : undefined;
    if (!getter) return null;
    if (!ts.isObjectLiteralExpression(getter.parent) || !isCjsExportTableLiteral(getter.parent)) {
      return null;
    }
    return cjsAccessorCall(lowerer, getter, locOf(ident));
  }

/** The interned lifted-getter call both accessor-read paths share. */
  function cjsAccessorCall(lowerer: Lowerer, getter: ts.GetAccessorDeclaration, loc: SrcLoc): IrExpr | null {
    let fn = lowerer.cjsAccessorFns.get(getter);
    if (!fn) {
      const closure = lowerer.lowerLambda(getter);
      if (closure.kind !== "closure" || closure.type.kind !== "func") return null; // defensive
      fn = { fnName: closure.fnName, type: closure.type };
      lowerer.cjsAccessorFns.set(getter, fn);
    }
    // Lifted functions carry the closure ABI (an env parameter, even
    // capture-free) — the read calls through a zero-capture closure value,
    // the interned identity every lifted lambda uses.
    const closureVal: IrExpr = { kind: "closure", fnName: fn.fnName, captures: [], type: fn.type, loc };
    return { kind: "callValue", callee: closureVal, args: [], type: fn.type.ret, loc };
  }

/** `this.<name>` INSIDE a CJS export-table accessor (test/common's
   * `get localhostIPv4() { if (this.inFreeBSDJail) ... }`): Node binds the
   * getter's receiver to module.exports, so the read is the SIBLING table
   * property — a sibling GETTER's lifted call (per-read evaluation, like
   * any accessor read). Only arrows inherit the binding (a nested function
   * expression's `this` is its own). Null everywhere else — non-getter
   * siblings and absent names keep their per-site fences (none of the
   * probed suite shapes read them). */
  function lowerCjsExportTableThisMember(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    if (expr.expression.kind !== ts.SyntaxKind.ThisKeyword || expr.questionDotToken) return null;
    if (!isJsSourceFile(expr.getSourceFile())) return null;
    // The enclosing accessor, crossing only arrow boundaries (arrows
    // inherit `this`; any other function form rebinds it).
    let n: ts.Node | undefined = expr.parent;
    while (n !== undefined && !ts.isGetAccessorDeclaration(n) && !ts.isSetAccessorDeclaration(n)) {
      if (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) return null;
      if (ts.isSourceFile(n)) return null;
      n = n.parent;
    }
    if (n === undefined || !ts.isObjectLiteralExpression(n.parent) || !isCjsExportTableLiteral(n.parent)) {
      return null;
    }
    const sibling = n.parent.properties.find(
      (p): p is ts.GetAccessorDeclaration =>
        ts.isGetAccessorDeclaration(p) && ts.isIdentifier(p.name) && p.name.text === expr.name.text,
    );
    if (!sibling) return null;
    return cjsAccessorCall(lowerer, sibling, locOf(expr));
  }


/** The property key an object-literal member spells when it is a literal: an identifier, a string literal, a numeric literal
 * (canonical numeric string, as ToString of the number) or a computed key that is one of those; else null. */
export function literalKeyOf(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isNumericLiteral(name)) return String(Number(name.text));
  if (ts.isComputedPropertyName(name)) {
    let e: ts.Expression = name.expression;
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isNumericLiteral(e)) return String(Number(e.text));
  }
  return null;
}

/** Engine dyn: a caught value read only for the standard Error fields. The page twin of a caught compiled error carries
 * name/message/stack exactly; everything else (own fields, methods, identity) is a compiled-object fact the twin lacks,
 * so only a direct `.name` / `.message` / `.stack` read of the binding (through parens, `as`, `!`) converts. */
function engineErrorFieldRead(node: ts.Node): boolean {
  let n: ts.Node = node;
  while (n.parent && (ts.isParenthesizedExpression(n.parent) || ts.isAsExpression(n.parent) || ts.isNonNullExpression(n.parent))) n = n.parent;
  const p = n.parent;
  if (!p || !(ts.isPropertyAccessExpression(p) && p.expression === n && ["name", "message", "stack"].includes(p.name.text))) return false;
  const q = p.parent;
  return !(q && (ts.isCallExpression(q) && q.expression === p || ts.isBinaryExpression(q) && q.left === p && q.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && q.operatorToken.kind <= ts.SyntaxKind.LastAssignment || ts.isDeleteExpression(q)));
}

/** A read of a catch binding — the caught analog of maybeNarrow. Where
   * tsc's control-flow narrowing has proven a supported test (`instanceof`
   * over a hierarchy class, `typeof` over a primitive), the read bridges
   * with a kind-unchecked `caughtNarrow` extraction (trust-the-checker,
   * exactly like unionNarrow). Every OTHER read is the narrowness fence:
   * the binding's payload is a typed exception snapshot, not a dyn, so
   * un-narrowed uses have nothing sound to lower to. */
  export function caughtRead(lowerer: Lowerer, node: ts.Identifier, local: IrLocal, loc: SrcLoc): IrExpr {
    const ref: IrExpr = { kind: "varRef", localId: local.id, type: CAUGHT, loc };
    const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
    if (
      narrowed &&
      (narrowed.kind === "f64" || narrowed.kind === "bool" || narrowed.kind === "string")
    ) {
      return { kind: "caughtNarrow", value: ref, type: narrowed, loc };
    }
    if (narrowed?.kind === "object") {
      const info = lowerer.classes.get(narrowed.className);
      if (info && lowerer.inHierarchy(info)) {
        return { kind: "caughtNarrow", value: ref, type: narrowed, loc };
      }
    }
    // An UN-narrowed use — the occurrence still types `unknown` — converts
    // to a dyn value (`options.onError?.(error)` — the caught snapshot
    // flowing into an unknown slot): the typed→unknown deep-copy stance
    // extended to exception payloads. Error payloads keep their
    // observability (instanceof Error / .message / String() — the checked-dynamic tree's
    // error encoding); other object payloads are type-erased at runtime and
    // convert to the "[object Object]" approximation — SEMANTICS.md 67.
    if (narrowed?.kind === "dyn") {
      return { kind: "caughtToDyn", value: ref, type: DYN, loc };
    }
    // The dynamic browser target spells `unknown` as a page value: under the
    // native dyn model, the same dyn conversion, then the ordinary dyn ->
    // page-value coercion. (The engine model keeps the fence: its converted
    // Error payload fails a later instanceof.)
    if (narrowed?.kind === "jsval" && (nativeDyn() || engineErrorFieldRead(node))) {
      return lowerer.coerceToExpected({ kind: "caughtToDyn", value: ref, type: DYN, loc }, narrowed);
    }
    // JavaScript under native dyn: any other narrowing the checker made (`typeof error === "object" && "name" in
    // error` types the binding an object with that member) reads the payload as the dyn value it is, which answers
    // every such test and member read as JavaScript does.
    if (nativeDyn() && isJsSourceFile(node.getSourceFile())) {
      return { kind: "caughtToDyn", value: ref, type: DYN, loc };
    }
    lowerer.unsupported("SC1063", node);
  }

/** `String(e)` / `${e}` where e is a catch binding: JS's String() over
   * the exception snapshot (scr_caught_to_string) — the one un-narrowed
   * read with a sound rendering for every payload kind. Intercepts BEFORE
   * lowerExpr like the other caught lowerings (caughtRead would fence).
   * Null when the expression isn't a catch binding. */
  export function caughtToString(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
    const local = lowerer.caughtLocalOf(node);
    if (!local) return null;
    const loc = locOf(node);
    return {
      kind: "toString",
      operand: { kind: "varRef", localId: local.id, type: CAUGHT, loc },
      type: STRING,
      loc,
    };
  }

/** The catch-binding local an expression names, or null. The dedicated
   * lowerings (instanceof, typeof tests, rethrow) intercept on this BEFORE
   * lowering the operand — a raw lowerExpr of the identifier would hit
   * caughtRead's fence. */
  export function caughtLocalOf(lowerer: Lowerer, node: ts.Expression): IrLocal | null {
    if (!ts.isIdentifier(node)) return null;
    const local = lowerer.resolveLocal(node);
    return local?.type.kind === "caught" ? local : null;
  }

/** `new.target` directly in a class constructor: the class whose `new`
 * allocated the receiver, read from `this`'s runtime class (a subclass's
 * construction reaches this constructor through super()), as a class value.
 * Null (the fence stays) for local, generic and mixin classes. */
function constructorNewTarget(lowerer: Lowerer, expr: ts.MetaProperty): IrExpr | null {
  let fn: ts.Node | undefined = expr.parent;
  while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
  const info = lowerer.currentClass;
  if (!fn || !ts.isConstructorDeclaration(fn) || !info || info.decl !== fn.parent) return null;
  const self = lowerer.ctx.thisLocal;
  if (!self || self.type.kind !== "object") return null;
  const plain = (c: typeof info) => !c.localClass && !c.generic && !c.genericInstance && !c.mixinInstance && !c.def.runtime && c.decl !== null && c.decl !== undefined;
  const descendants: { info: typeof info; depth: number }[] = [];
  const walk = (c: typeof info, depth: number): void => { for (const sub of c.subclasses) { descendants.push({ info: sub, depth }); walk(sub, depth + 1); } };
  walk(info, 1);
  if (!plain(info) || descendants.some((d) => !plain(d.info))) return null;
  const loc = locOf(expr);
  let result = lowerer.coerceToExpected(lowerer.classValueRef(info, info.decl!), DYN);
  // Deepest first: a receiver of a sub-subclass also tests true against its parents.
  for (const { info: sub } of descendants.sort((a, b) => a.depth - b.depth)) {
    result = { kind: "ternary", cond: { kind: "instanceOf", value: { kind: "varRef", localId: self.id, type: self.type, loc }, className: sub.def.name, type: BOOL, loc },
      then: lowerer.coerceToExpected(lowerer.classValueRef(sub, sub.decl!), DYN), else_: result, type: DYN, loc };
  }
  return result;
}

/** Builtin constructors `dyn.instanceOfGlobal` tests (native dyn browser builds). */
const NATIVE_INSTANCEOF_GLOBALS = ["Object", "Array", "Function", "Map", "Set", "WeakMap", "WeakSet", "Promise", "Date", "RegExp"];

/** Built-in constructors no compiled value is an instance of: only a page-held object (a boxed primitive, a WeakRef, a 64-bit typed array) can be. */
const PAGE_BRAND_CONSTRUCTORS = ["BigInt64Array", "BigUint64Array", "Float16Array", "SharedArrayBuffer", "WeakRef", "AggregateError", "Boolean", "Number", "String", "Symbol", "BigInt"];

/** `x instanceof C` for a program-declared class C. When x's static
   * class and C are both in extends-hierarchies the test is dynamic — the
   * O(1) preorder-interval check against the vtable (`instanceOf` node).
   * Everything else is decided by the static class graph alone and folds
   * to the honest constant: `x instanceof C` is always true when x's
   * static class IS C or descends from it, and always false when the
   * classes are unrelated (a standalone class has no other relatives).
   * Folding is limited to side-effect-free operands — dropping a computed
   * operand would skip its effects, so those are rejected instead. */
  export function lowerInstanceOf(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr {
    // `x instanceof net.Socket` over a union with a netSocket arm — the
    // h2 compat 'connect' narrowing (lower-server.ts): a union tag test.
    const sockTest = lowerSocketInstanceOf(lowerer, expr, loc);
    if (sockTest !== null) return sockTest;
    // An ISLAND class as the RHS (`v instanceof Boom` on a package-
    // exported class — the safeParse-style error narrowing): the spec's
    // InstanceofOperator runs in the engine (Symbol.hasInstance included;
    // a non-object RHS throws the engine's own TypeError, catchably).
    // The LHS marshals in — island handles pass through, static
    // primitives answer false exactly like the spec's non-object rule,
    // and unmarshalable statics (class instances, catch bindings — the
    // payload is a name/message snapshot, never the engine object) keep
    // jsvalIn's honest fences.
    if (lowerer.isIslandExpr(expr.right) && !lowerer.caughtLocalOf(expr.left)) {
      const left = lowerer.jsvalIn(lowerer.lowerExpr(expr.left), expr.left);
      const right = lowerer.lowerExpr(expr.right);
      return { kind: "jsOp", op: "instanceOf", args: [left, right], type: BOOL, loc };
    }
    // Native dyn (browser): a builtin constructor global on the right of an
    // untyped value's test. Compiled values answer by their kind (a JS Map is
    // a native collection, an array literal a native array), page values in
    // the page (instanceof there, with Symbol.hasInstance).
    if (nativeDyn() && !lowerer.caughtLocalOf(expr.left)) {
      const builtin = NATIVE_INSTANCEOF_GLOBALS.find((name) => lowerer.isStdlibGlobal(expr.right, name));
      if (builtin !== undefined) {
        const value = lowerer.lowerExpr(expr.left);
        if (value.type.kind === "dyn" || isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(value.type)) {
          return { kind: "libCall", fn: "dyn.instanceOfGlobal", args: [lowerer.coerceInto(expr.left, value, DYN),
            { kind: "strLit", value: builtin, type: STRING, loc }], type: BOOL, loc };
        }
      }
    }
    if (!lowerer.dynamic && (lowerer.isStdlibGlobal(expr.right, "Set") || lowerer.isStdlibGlobal(expr.right, "Map"))) {
      const collection = lowerer.isStdlibGlobal(expr.right, "Map") ? "map" : "set";
      const value = lowerer.lowerExpr(expr.left);
      if (value.type.kind === "dyn") return { kind: "libCall", fn: collection === "map" ? "dyn.nativeMapIs" : "dyn.nativeSetIs", args: [value], type: BOOL, loc };
      if (value.type.kind === collection) return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc }],
        result: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc };
      return { kind: "libCall", fn: collection === "map" ? "dyn.nativeMapIs" : "dyn.nativeSetIs",
        args: [lowerer.coerceInto(expr.left, value, DYN)], type: BOOL, loc };
    }
    if (lowerer.isStdlibGlobal(expr.right, "WeakMap") || lowerer.isStdlibGlobal(expr.right, "WeakSet")) {
      if (lowerer.dynamic && !browserTarget()) {
        const value = lowerer.jsvalIn(lowerer.lowerExpr(expr.left), expr.left);
        const ctor: IrExpr = { kind: "jsOp", op: "globalGet", name: lowerer.isStdlibGlobal(expr.right, "WeakMap") ? "WeakMap" : "WeakSet", args: [], type: JSVAL, loc };
        return { kind: "jsOp", op: "instanceOf", args: [value, ctor], type: BOOL, loc };
      }
      const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
      return { kind: "libCall", fn: lowerer.isStdlibGlobal(expr.right, "WeakMap") ? "weakMap.is" : "weakSet.is", args: [value], type: BOOL, loc };
    }
    const rhsBuiltin = ts.isIdentifier(expr.right) ? lowerer.builtinImportOf(expr.right) :
      ts.isPropertyAccessExpression(expr.right) ? lowerer.builtinMemberOf(expr.right) : null;
    if (lowerer.isStdlibGlobal(expr.right, "URL") || rhsBuiltin?.module === "url" && rhsBuiltin.member === "URL") {
      const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
      return { kind: "libCall", fn: "dyn.nativeUrlIs", args: [value], type: BOOL, loc };
    }
    if (lowerer.isStdlibGlobal(expr.right, "DataView")) {
      const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
      return { kind: "libCall", fn: "dyn.dataViewIs", args: [value], type: BOOL, loc };
    }
    if (lowerer.isStdlibGlobal(expr.right, "ArrayBuffer")) {
      const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
      return { kind: "libCall", fn: "arrayBuffer.is", args: [value], type: BOOL, loc };
    }
    if (lowerer.isStdlibGlobal(expr.right, "SharedArrayBuffer") && !wasmGcLaneTarget()) {
      const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
      return { kind: "libCall", fn: "sharedArrayBuffer.is", args: [value], type: BOOL, loc };
    }
    const rhsSymbol = ts.isIdentifier(expr.right) ? lowerer.resolveValueSymbol(expr.right) : null;
    // `x instanceof events.EventEmitter` — the namespace-member spelling
    // resolves to the same ambient class as the named import.
    const rhsMemberSymbol = (() => {
      if (!ts.isPropertyAccessExpression(expr.right) || !ts.isIdentifier(expr.right.name)) return null;
      const sym = lowerer.checker.getSymbolAtLocation(expr.right.name);
      return sym && sym.flags & ts.SymbolFlags.Alias ? lowerer.checker.getAliasedSymbol(sym) : (sym ?? null);
    })();
    // `x instanceof N.C` — the USER-namespace-qualified spelling: the
    // member resolves to the registered program class, with the
    // source-order guard (an init-position test above the class's block
    // would read an uninitialized member in Node).
    const rhsNsClass = (() => {
      if (!ts.isPropertyAccessExpression(expr.right)) return undefined;
      const nsMember = nsMemberIdentOf(lowerer, expr.right);
      if (!nsMember) return undefined;
      const memberSym = lowerer.checker.getSymbolAtLocation(nsMember);
      if (memberSym) fenceEarlyNsMemberRef(lowerer, expr.right, memberSym);
      const classSym = lowerer.resolveValueSymbol(nsMember);
      const nsInfo = classSym ? lowerer.classBySymbol.get(classSym) : undefined;
      // Qualified spellings of a rebindable decorated class (import=
      // alias chains) must not fold against the declaration — the
      // decoration result decides at runtime.
      return nsInfo?.classDecorators?.valueGlobalId !== undefined ? undefined : nsInfo;
    })();
    // A rebindable decorated name as the RHS: the runtime target is the
    // decoration result — fall to the class-VALUE path below, whose
    // instanceOfValue reads the interval off the bound class object.
    const directRhs = rhsSymbol ? lowerer.classBySymbol.get(rhsSymbol) : undefined;
    const target =
      (directRhs?.localClass || directRhs?.classDecorators?.valueGlobalId !== undefined ? undefined : directRhs) ??
      rhsNsClass ??
      lowerer.builtinErrorInfoOf(rhsSymbol) ??
      lowerer.builtinErrorInfoOf(rhsMemberSymbol) ??
      lowerer.builtinEmitterInfoOf(rhsSymbol) ??
      lowerer.builtinEmitterInfoOf(rhsMemberSymbol) ??
      lowerer.builtinStreamInfoOf(rhsSymbol) ??
      lowerer.builtinStreamInfoOf(rhsMemberSymbol) ??
      undefined;
    if (!target) {
      const date = lowerer.isStdlibGlobal(expr.right, "Date");
      const url = lowerer.isStdlibGlobal(expr.right, "URL");
      if ((date || url) && !lowerer.caughtLocalOf(expr.left)) {
        const value = lowerer.lowerExpr(expr.left);
        if (value.type.kind === "dyn") return { kind: "libCall", fn: date ? "dyn.nativeDateIs" : "dyn.nativeUrlIs", args: [value], type: BOOL, loc };
        // A page value (an `any` in the island lane) can be a Date / URL: the page's own instanceof answers (never a folded false).
        if (value.type.kind === "jsval") return { kind: "jsOp", op: "instanceOf", args: [value,
          { kind: "jsOp", op: "globalGet", name: date ? "Date" : "URL", args: [], type: JSVAL, loc }], type: BOOL, loc };
        if (value.type.kind === "union") return { kind: "libCall", fn: date ? "dyn.nativeDateIs" : "dyn.nativeUrlIs",
          args: [lowerer.coerceInto(expr.left, value, DYN)], type: BOOL, loc };
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: value, loc }],
          result: { kind: "boolLit", value: value.type.kind === (date ? "date" : "url"), type: BOOL, loc }, type: BOOL, loc };
      }
      const webBrand = ["Request", "Response", "Headers"].find((name) => lowerer.isStdlibGlobal(expr.right, name));
      if (webBrand) return { kind: "libCall", fn: "fetch.webIs", args: [lowerer.lowerExprExpecting(expr.left, DYN),
        { kind: "strLit", value: webBrand, type: STRING, loc }], type: BOOL, loc };
      if (lowerer.isStdlibGlobal(expr.right, "ReadableStream")) {
        const value = lowerer.lowerExprExpecting(expr.left, DYN);
        return { kind: "libCall", fn: "fetch.streamIs", args: [value], type: BOOL, loc };
      }
      // Unknown storage retains each numeric typed array's exact native brand.
      if (!lowerer.caughtLocalOf(expr.left)) {
        const elem = (Object.keys(FORK_BYTES_ELEMENT_NAME) as IrBytesElem[]).find(
          (kind) => lowerer.isStdlibGlobal(expr.right, FORK_BYTES_ELEMENT_NAME[kind]),
        );
        if (elem !== undefined) {
          const left = lowerer.lowerExpr(expr.left);
          // A statically typed typed array carries its brand in its type
          // (TypeScript's typed arrays are not assignable to one another).
          if (left.type.kind === "bytes") {
            return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: left, loc }],
              result: { kind: "boolLit", value: left.type.elem === elem, type: BOOL, loc }, type: BOOL, loc };
          }
          // A union whose other arms can never be a typed array (no dyn, page
          // or class arm, which could hold one or extend one): the matching
          // typed-array arm's tag, or false when no arm has this brand.
          if (left.type.kind === "union") {
            const arms = lowerer.unions.get(left.type.unionId)?.arms ?? [];
            const plain = new Set(["bytes", "array", "string", "f64", "bool", "bigint", "nullT", "undefinedT", "record", "map", "set", "regex", "date"]);
            if (arms.length > 0 && arms.every((a) => plain.has(a.kind))) {
              const tags = arms.flatMap((a, tag) => (a.kind === "bytes" && a.elem === elem ? [tag] : []));
              if (tags.length === 1) {
                return { kind: "unionIsTag", unionId: left.type.unionId, tag: tags[0]!, negated: false, value: left, type: BOOL, loc };
              }
              if (tags.length === 0) {
                return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: left, loc }],
                  result: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc };
              }
            }
          }
          if (left.type.kind === "dyn") {
            return { kind: "dynTest", test: "bytes", bytesElem: elem, value: left, type: BOOL, loc };
          }
          return { kind: "dynTest", test: "bytes", bytesElem: elem,
            value: lowerer.coerceInto(expr.left, left, DYN), type: BOOL, loc };
        }
      }
      // Built-in constructors whose instances only the page holds (see PAGE_BRAND_CONSTRUCTORS): the page's own instanceof over the value's
      // page form; a compiled value (record, array, collection, class instance, number, string, typed array of another kind) is never one.
      if (browserTarget() && nativeDyn() && ts.isIdentifier(expr.right) && !lowerer.caughtLocalOf(expr.left)) {
        const pageBrand = PAGE_BRAND_CONSTRUCTORS.find((name) => lowerer.isStdlibGlobal(expr.right, name));
        if (pageBrand !== undefined) {
          const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
          return { kind: "libCall", fn: "dyn.instanceOfGlobal", args: [value, { kind: "strLit", value: pageBrand, type: STRING, loc }], type: BOOL, loc };
        }
      }
      // `x instanceof RegExp` over a union with a regex arm (the
      // skip-utility `string | RegExp` dispatch): a union tag test — the
      // socket-narrowing shape; the checker types the branches and
      // maybeNarrow bridges the reads. A plain regex-typed LHS folds
      // true; the fold keeps the operand-purity rule of the class folds
      // (identifier reads only).
      if (
        ts.isIdentifier(expr.right) &&
        lowerer.isStdlibGlobal(expr.right, "RegExp") &&
        !lowerer.caughtLocalOf(expr.left)
      ) {
        const left = lowerer.lowerExpr(expr.left);
        if (left.type.kind === "dyn") return { kind: "libCall", fn: "dyn.nativeRegexIs", args: [left], type: BOOL, loc };
        if (left.type.kind === "union") {
          const def = lowerer.unions.get(left.type.unionId);
          const tag = def ? def.arms.findIndex((a) => a.kind === "regex") : -1;
          if (tag >= 0) {
            return { kind: "unionIsTag", unionId: left.type.unionId, tag, negated: false, value: left, type: BOOL, loc };
          }
        }
        return { kind: "libCall", fn: "dyn.nativeRegexIs", args: [lowerer.coerceInto(expr.left, left, DYN)], type: BOOL, loc };
      }
      // `x instanceof X` where X is a class VALUE (a classval-typed
      // binding): the target is DYNAMIC — a hierarchy target reads its
      // interval from the class object at runtime (instanceOfValue); a
      // STANDALONE target class has exactly one possible runtime value
      // (itself — no descendants can flow into the slot), so the answer
      // folds statically exactly like the named-target folds below.
      const rhsClassval = storedClassValueType(lowerer, expr.right);
      if (rhsClassval?.kind === "classval" && !lowerer.caughtLocalOf(expr.left)) {
        const targetInfo = lowerer.classes.get(rhsClassval.className);
        if (!targetInfo) {
          // A refused class has no instances (see its value, above).
          if (tsUntyped() && ts.isIdentifier(expr.right) && lowerer.isBlockedBinding(lowerer.resolveValueSymbol(expr.right))) {
            return { kind: "seqExpr", stmts: [lowerer.lowerExprStatement(expr.left)], result: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc };
          }
          // The type world names a class the lowering never registered
          // (a fenced class expression, a deferred declaration): flush
          // its diagnostics and poison the test site, never an ICE.
          lowerer.flushDeferredClass(rhsClassval.className);
          lowerer.unsupported(
            "SC1090",
            expr,
            "'instanceof' against a class value whose class has no lowering (the class declaration itself was rejected — see its own diagnostic)",
          );
        }
        const left = lowerer.lowerExpr(expr.left);
        if (left.type.kind === "dyn") {
          const classValue = lowerer.lowerExpr(expr.right);
          return classInstanceOf(lowerer, left, targetInfo, loc, classValue);
        }
        if (left.type.kind !== "object") {
          lowerer.unsupported(
            "SC1090",
            expr,
            "'instanceof' on values other than class instances (narrow union-typed values first)",
          );
        }
        const lhsInfo = lowerer.classes.get(left.type.className);
        if (!lhsInfo) return lowerer.unsupported("SC1090", expr, "'instanceof' on a value whose class has no lowering (the class declaration itself was rejected — see its own diagnostic)");
        if ((lowerer.inHierarchy(targetInfo) && lowerer.inHierarchy(lhsInfo)) ||
            (targetInfo.localClass !== undefined && lhsInfo.localClass !== undefined)) {
          const classValue = lowerer.lowerExpr(expr.right);
          if (classValue.type.kind !== "classval") lowerer.badType(expr.right, lowerer.typeOf(expr.right));
          return { kind: "instanceOfValue", value: left, classValue, type: BOOL, loc };
        }
        // A standalone side: the answer is static (the target slot can
        // only hold the named class; a standalone operand's runtime class
        // IS its static class). Folding discards the operands' evaluation,
        // so only side-effect-free shapes fold — the named-target rule.
        const value =
          left.type.className === targetInfo.def.name ||
          lowerer.isSubclassOf(left.type.className, targetInfo.def.name);
        if (left.kind === "varRef" && (ts.isIdentifier(expr.right) || expr.right.kind === ts.SyntaxKind.ThisKeyword)) {
          return { kind: "boolLit", value, type: BOOL, loc };
        }
        lowerer.unsupported(
          "SC1090",
          expr,
          "statically-decided 'instanceof' on computed operands (bind the values to variables first)",
        );
      }
      const constructor = tryLowerExpression(lowerer, expr.right);
      // A JavaScript constructor function (`function Test262Error() {}` with `new` and `instanceof`, the ES5 class idiom) is
      // its untyped value: the test walks the left side's prototype chain for its `prototype`, as for an untyped constructor.
      // ...also from TypeScript, when the function is declared in JavaScript (a TypeScript module importing an ES5 class).
      const declaredInJs = (() => {
        let symbol = lowerer.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(expr.right) ? expr.right.name : expr.right);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = lowerer.checker.getAliasedSymbol(symbol);
        const declarations = symbol ? lowerer.checker.declarationsOf(symbol) : [];
        return declarations.length > 0 && declarations.every((d) => isJsSourceFile(d.getSourceFile()));
      })();
      const functionValue = constructor?.type.kind === "func" && nativeAnyEnabled() && (isJsSourceFile(expr.getSourceFile()) || declaredInJs);
      if (constructor && (constructor.type.kind === "dyn" || functionValue || nativeAnyEnabled() && (constructor.type.kind === "jsval" || constructor.type.kind === "classval")) && (isJsSourceFile(expr.getSourceFile()) || nativeAnyEnabled())) {
        const value = lowerer.coerceInto(expr.left, lowerer.lowerExpr(expr.left), DYN);
        return checkedClassInstanceOf(lowerer, value, lowerer.coerceInto(expr.right, constructor, DYN), loc);
      }
      lowerer.unsupported("SC1090", expr.right, "'instanceof' right-hand sides other than classes declared in the program");
    }
    // A catch binding on the left: the runtime test against the class's
    // preorder interval (false for non-hierarchy-object payloads). tsc's
    // narrowing then types the branches; reads bridge through caughtRead.
    const caughtLocal = lowerer.caughtLocalOf(expr.left);
    if (caughtLocal) {
      if (!lowerer.inHierarchy(target)) {
        lowerer.unsupported(
          "SC1090",
          expr,
          `'instanceof' on a catch binding against the standalone class '${target.def.name}' ` +
            `(only classes in extends hierarchies carry the vtable the payload test needs)`,
        );
      }
      return {
        kind: "caughtTest",
        value: { kind: "varRef", localId: caughtLocal.id, type: CAUGHT, loc },
        test: "instanceof",
        className: target.def.name,
        type: BOOL,
        loc,
      };
    }
    const left = lowerer.lowerExpr(expr.left);
    // `u instanceof Error` on an `unknown` value: the checked-dynamic tree's error encoding
    // (the shape caughtToDyn builds for Error payloads — the reserved
    // "%error" marker) answers the test, so a caught Error passed through
    // an unknown slot narrows like Node (`error instanceof Error ?
    // error.message : String(error)` — the LAN-monitor handler). ROOT
    // only: the marker cannot honestly answer subclass prototype chains
    // (name strings are user-writable), so `u instanceof TypeError` keeps
    // the fence. Reads past the narrow bridge through maybeNarrow's
    // validated %Error extraction. SEMANTICS.md 67.
    if (left.type.kind === "dyn" && !target.def.runtime && !target.builtinError && !target.builtinEmitter && !target.builtinStream && !target.localClass) {
      return classInstanceOf(lowerer, left, target, loc);
    }
    if (left.type.kind === "dyn" && target.def.name === "%Error") {
      return { kind: "dynTest", test: "errorInstance", value: left, type: BOOL, loc };
    }
    // `u instanceof TypeError` (and the other BUILTIN error classes) on a
    // dyn value: the from_error cache holds the checked-dynamic tree↔error identity edge,
    // so the runtime resolves the encoding back to its error and asks the
    // vtable's stamped interval — exact for every error that crossed the
    // boundary (a hand-built {%error} literal answers false: subclass
    // identity is unknowable there). User subclasses keep the fence.
    if (left.type.kind === "dyn" && RUNTIME_ERROR_CLASSES.has(target.def.name)) {
      const rec = RUNTIME_ERROR_CLASSES.get(target.def.name)!;
      return {
        kind: "libCall",
        fn: "dyn.errInstanceof",
        args: [left, { kind: "numLit", value: rec.kind, type: F64, loc }],
        type: BOOL,
        loc,
      };
    }
    if (left.type.kind === "dyn") {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'instanceof ${target.def.name.replace(/^%/, "")}' on 'unknown' values (only the Error classes answer — test 'instanceof Error' and read '.name')`,
      );
    }
    if (left.type.kind === "union") {
      const unionId = left.type.unionId;
      const arms = lowerer.unions.get(unionId)?.arms;
      // Ordinary records, arrays and scalar values do not carry a class
      // prototype (no program class extends Array). Dynamic/opaque runtime
      // objects keep their existing instanceof fences. (Upstream 7534a22d5.)
      if (arms?.every((arm) => arm.kind === "object" || arm.kind === "record" || arm.kind === "array" ||
        arm.kind === "f64" || arm.kind === "string" || arm.kind === "bool" ||
        arm.kind === "bigint" || arm.kind === "symbol" || isUnitType(arm))) {
        // An arm whose class declaration was rejected has no class to test against: refused here, before the
        // helper's name is registered (a later test of the same union would otherwise call a helper never built).
        if (arms.some((arm) => arm.kind === "object" && !lowerer.classes.has(arm.className))) {
          lowerer.unsupported(
            "SC1090",
            expr,
            "'instanceof' on a union with an arm whose class has no lowering (the class declaration itself was rejected — see its own diagnostic)",
          );
        }
        const key = `instanceof.union:${unionId}:${target.def.name}`;
        let helper = lowerer.widthHelpers.get(key);
        if (!helper) {
          helper = keyedHelperName(lowerer, "%instanceof.union", key);
          lowerer.widthHelpers.set(key, helper);
          const value: IrExpr = { kind: "varRef", localId: "value.0", type: left.type, loc };
          const body: IrStmt[] = [];
          arms.forEach((arm, tag) => {
            if (arm.kind !== "object") return;
            const lhsInfo = lowerer.classes.get(arm.className);
            if (!lhsInfo) return lowerer.refuseRejectedClass(expr, "testing", arm);
            const result: IrExpr = lowerer.inHierarchy(lhsInfo) && lowerer.inHierarchy(target)
              ? { kind: "instanceOf", value: { kind: "unionNarrow", unionId, tag, value, type: arm, loc }, className: target.def.name, type: BOOL, loc }
              : { kind: "boolLit", value: arm.className === target.def.name || lowerer.isSubclassOf(arm.className, target.def.name), type: BOOL, loc };
            body.push({
              kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value, type: BOOL, loc },
              then: [{ kind: "return", value: result, loc }], else_: null, loc,
            });
          });
          body.push({ kind: "return", value: { kind: "boolLit", value: false, type: BOOL, loc }, loc });
          lowerer.liftedFns.push({
            name: helper, params: [{ localId: "value.0", name: "value", type: left.type }], returnType: BOOL,
            locals: [{ id: "value.0", name: "value", type: left.type, mutable: false }], body, loc,
          });
        }
        return { kind: "call", callee: helper, args: [left], type: BOOL, loc };
      }
      // A class arm could hold an instance: the test cannot be decided statically.
      if (arms?.some((arm) => arm.kind === "object")) {
        lowerer.unsupported("SC1090", expr, "'instanceof' on a union of class instances and values without a class prototype test");
      }
    }
    // A page value (jsval) can be anything: never fold it. The builtin error
    // classes ask the page (compiled errors cross as instances of their page
    // class); program classes test the value's compiled identity.
    if (left.type.kind === "jsval") {
      const errorName = RUNTIME_ERROR_CLASSES.get(target.def.name)?.lib ?? null;
      if (errorName !== null) {
        const ctor: IrExpr = { kind: "jsOp", op: "globalGet", name: errorName, args: [], type: JSVAL, loc };
        return { kind: "jsOp", op: "instanceOf", args: [left, ctor], type: BOOL, loc };
      }
      if (!target.def.runtime && !target.builtinError && !target.builtinEmitter && !target.builtinStream && !target.localClass) {
        // A page value is a facade of a compiled instance (or something else): the compiled class decides. (A native page
        // program, the LLVM lane, tests the value as the LLVM lane's other targets do.)
        if (browserTarget() && !llvmLaneTarget()) return { kind: "libCall", fn: "class.pageIs", args: [left, { kind: "strLit", value: target.def.name, type: STRING, loc }], type: BOOL, loc };
        return classInstanceOf(lowerer, lowerer.coerceInto(expr.left, left, DYN), target, loc);
      }
      lowerer.unsupported("SC1090", expr, `'instanceof ${target.def.name.replace(/^%/, "")}' on page values`);
    }
    if (left.type.kind !== "object") {
      return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: left, loc }],
        result: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc };
    }
    const lhsInfo = lowerer.classes.get(left.type.className);
    if (!lhsInfo) return lowerer.unsupported("SC1090", expr, "'instanceof' on a value whose class has no lowering (the class declaration itself was rejected — see its own diagnostic)");
    if (lowerer.inHierarchy(lhsInfo) && lowerer.inHierarchy(target)) {
      return { kind: "instanceOf", value: left, className: target.def.name, type: BOOL, loc };
    }
    const value =
      left.type.className === target.def.name ||
      lowerer.isSubclassOf(left.type.className, target.def.name);
    if (left.kind === "varRef") {
      return { kind: "boolLit", value, type: BOOL, loc };
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      "statically-decided 'instanceof' on computed operands (bind the value to a variable first)",
    );
  }

/** `#name in obj` — the ergonomic brand check. In this closed world a
   * brand is held by exactly the instances of the declaring class
   * (subclasses included — construction always runs the declaring class's
   * own initializers), so the test IS `obj instanceof <declaring class>`:
   * statically decided when the receiver's class sits at/below the
   * declarer (true) or in a disjoint subtree (false) — both folds under
   * the instanceof purity rule — and a runtime interval test when the
   * declarer sits strictly BELOW the receiver's static class (the
   * narrowing use; tsc types the true branch at the class, and reads
   * bridge through maybeNarrow's downcast exactly like instanceof). tsc
   * confines the spelling to the declaring class's body and rejects
   * primitive/unknown receivers, so Node's in-operator TypeError is
   * unreachable in compilable programs. Timing residue: JS installs
   * brands DURING construction, so a check reachable from a base
   * constructor can observe false mid-construction where this answers
   * true (SEMANTICS.md). */
  /** The class that declares the private name `priv` (the nearest enclosing class whose body declares it, as JS scopes
   * private names), the declaring member, and whether it is static. Null outside such a class or without a lowering. */
  /** The receiver's mapped type says untyped and the member is a private name: the brand-checked forms below apply
   * (native object model only; see brandedPrivateReceiver). */
  export function untypedPrivateAccess(lowerer: Lowerer, access: ts.Expression): access is ts.PropertyAccessExpression & { name: ts.PrivateIdentifier } {
    if (!nativeDyn() || !ts.isPropertyAccessExpression(access) || !ts.isPrivateIdentifier(access.name) || access.questionDotToken) return false;
    const mapped = lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind;
    if (mapped !== "dyn" && mapped !== "jsval") return false;
    const decl = privateNameDeclarer(lowerer, access.name);
    return decl !== null && !decl.isStatic && !decl.info.generic && !decl.info.genericInstance;
  }

  /** `o.#x` read through an untyped receiver: the declaring class's field, or its private getter. */
  export function lowerBrandedPrivateRead(lowerer: Lowerer, expr: ts.Expression): IrExpr | null {
    // A private field of a class over a page constructor (page-class-base.ts): its WeakMap.
    if (ts.isPropertyAccessExpression(expr) && lowerer.pageClassPrivates.size) { const page = lowerPagePrivateRead(lowerer, expr); if (page) return page; }
    if (!untypedPrivateAccess(lowerer, expr)) return null;
    const loc = locOf(expr);
    const recv = brandedPrivateReceiver(lowerer, expr.name, () => lowerer.lowerExpr(expr.expression), "read", loc)!;
    const className = (recv.type as IrType & { kind: "object" }).className;
    const info = lowerer.classes.get(className)!;
    const field = info.fields.get(expr.name.text);
    if (field) return { kind: "fieldGet", obj: recv, className, field: expr.name.text, type: field, loc };
    const getter = lowerer.findMethodOn(info, `get:${expr.name.text}`);
    if (getter) return lowerer.accessorCall(className, `get:${expr.name.text}`, recv, [], getter.sig.ret, loc);
    // A private method read as a value: the brand check, then the class's one function value (the same value on every
    // read, as the method is one function shared by every instance).
    const method = classMethodValue(lowerer, expr, info, expr.name.text, loc);
    if (method) return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recv, loc }], result: method, type: method.type, loc };
    return lowerer.unsupported("SC1090", expr, `reading the private member '${expr.name.text}' through an untyped receiver (type the receiver as the class)`);
  }

  /** The read-modify-write of `o.#x` through an untyped receiver (`o.#x += v`, `o.#x++`): the receiver once, the brand
   * check with the read's message, the old value, then `compute` (which lowers the right operand, in JavaScript's
   * order after the read), and the write to the same instance. Returns the statements, the stored value and the old
   * value's local. */
  function brandedPrivateUpdate(lowerer: Lowerer, left: ts.PropertyAccessExpression & { name: ts.PrivateIdentifier }, blame: ts.Node,
    compute: (old: { id: string; type: IrType }) => IrExpr): { stmts: IrStmt[]; value: IrExpr; old: IrExpr } {
    const loc = locOf(blame);
    const recv = brandedPrivateReceiver(lowerer, left.name, () => lowerer.lowerExpr(left.expression), "read", loc)!;
    const o = lowerer.declareHiddenLocal("%privateUpdateRecv", recv.type);
    const stmts: IrStmt[] = [{ kind: "varDecl", localId: o.id, init: recv, loc }];
    const target = fieldTargetOnValue(lowerer, left.expression, varRef(o.id, recv.type, loc), left.name.text);
    if (!target) return lowerer.unsupported("SC1090", blame, `updating the private member '${left.name.text}' through an untyped receiver (a private method is not writable)`);
    const className = (recv.type as IrType & { kind: "object" }).className;
    const info = lowerer.classes.get(className)!;
    const field = info.fields.get(left.name.text);
    const getter = lowerer.findMethodOn(info, `get:${left.name.text}`);
    const read: IrExpr | null = field ? { kind: "fieldGet", obj: varRef(o.id, recv.type, loc), className, field: left.name.text, type: field, loc }
      : getter ? lowerer.accessorCall(className, `get:${left.name.text}`, varRef(o.id, recv.type, loc), [], getter.sig.ret, loc) : null;
    if (!read) return lowerer.unsupported("SC1090", blame, `updating the write-only private accessor '${left.name.text}' through an untyped receiver`);
    const old = lowerer.declareHiddenLocal("%privateUpdateOld", read.type);
    stmts.push({ kind: "varDecl", localId: old.id, init: read, loc });
    const computed = lowerer.coerceInto(blame, compute({ id: old.id, type: read.type }), target.fieldType);
    const v = lowerer.declareHiddenLocal("%privateUpdateValue", computed.type);
    stmts.push({ kind: "varDecl", localId: v.id, init: computed, loc });
    stmts.push(lowerer.fieldSetStmt(target, varRef(v.id, computed.type, loc), loc, left));
    return { stmts, value: varRef(v.id, computed.type, loc), old: varRef(old.id, read.type, loc) };
  }

  /** `o.#x++` / `--o.#x` through an untyped receiver (native object model): read, ToNumber, step, write. */
  export function lowerBrandedPrivateIncDec(lowerer: Lowerer, expr: ts.PrefixUnaryExpression | ts.PostfixUnaryExpression, prefix: boolean): IrExpr | null {
    if (lowerer.pageClassPrivates.size) { const page = lowerPagePrivateIncDec(lowerer, expr, prefix); if (page) return page; }
    const operand = incDecOperand(expr.operand);
    if (!untypedPrivateAccess(lowerer, operand)) return null;
    const loc = locOf(expr);
    const step = expr.operator === ts.SyntaxKind.PlusPlusToken ? "+" : "-";
    let oldNumber: IrExpr | null = null;
    const update = brandedPrivateUpdate(lowerer, operand, expr, (old) => {
      const held: IrExpr = { kind: "varRef", localId: old.id, type: old.type, loc };
      // A dyn field (a JavaScript field the number paths keep untyped): ToNumeric, as `+x` does.
      oldNumber = old.type.kind === "dyn"
        ? { kind: "dynCheck", value: { kind: "libCall", fn: "dyn.toNumeric", args: [held], type: DYN, loc }, type: F64, loc }
        : lowerOptionalNumber(lowerer, held, loc);
      if (oldNumber.type.kind !== "f64") lowerer.unsupported("SC1045", expr, "increment/decrement of a private member holding a non-number through an untyped receiver");
      return { kind: "bin", op: step, left: oldNumber, right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc };
    });
    // Postfix answers the old value as ToNumber made it.
    const result = prefix ? update.value : lowerOptionalNumber(lowerer, update.old, loc);
    return { kind: "seqExpr", stmts: update.stmts, result, type: result.type, loc };
  }

  /** `o.#x = v` through an untyped receiver: the receiver, then the value, then the brand check and the write, in
   * JavaScript's order. The statements, and the assigned value (the expression's result). A compound assignment through
   * an untyped receiver keeps a fence. */
  export function lowerBrandedPrivateWrite(lowerer: Lowerer, expr: ts.BinaryExpression): { stmts: IrStmt[]; value: IrExpr } | null {
    if (lowerer.pageClassPrivates.size) { const page = lowerPagePrivateWrite(lowerer, expr); if (page) return page; }
    if (!untypedPrivateAccess(lowerer, expr.left)) return null;
    const left = expr.left;
    if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) {
      const compound = COMPOUND_ASSIGN_OPS[expr.operatorToken.kind];
      // Logical assignment (??=, ||=, &&=) is lowerShortCircuitAssignment's, which takes brandedPrivateTarget.
      if (compound === undefined) return null;
      const update = brandedPrivateUpdate(lowerer, left, expr, (old) => lowerCompoundValueToTarget(lowerer, expr, compound, old));
      return { stmts: update.stmts, value: update.value };
    }
    const loc = locOf(expr);
    const r = lowerer.declareHiddenLocal("%privateWriteRecv", DYN);
    const stmts: IrStmt[] = [{ kind: "varDecl", localId: r.id, init: lowerer.coerceToExpected(lowerer.lowerExpr(left.expression), DYN), loc }];
    const rhs = lowerer.lowerExpr(expr.right);
    const v = lowerer.declareHiddenLocal("%privateWriteValue", rhs.type);
    stmts.push({ kind: "varDecl", localId: v.id, init: rhs, loc });
    const recv = brandedPrivateReceiver(lowerer, left.name, varRef(r.id, DYN, loc), "write", loc)!;
    const target = fieldTargetOnValue(lowerer, left.expression, recv, left.name.text);
    if (!target) return lowerer.unsupported("SC1090", expr, `writing the private member '${left.name.text}' through an untyped receiver (a private method is not writable)`);
    stmts.push(lowerer.fieldSetStmt(target, lowerer.coerceInto(expr.right, varRef(v.id, rhs.type, loc), target.fieldType), loc, left));
    return { stmts, value: varRef(v.id, rhs.type, loc) };
  }

  /** The read and the write of `o.#x` through an untyped receiver for a short-circuit assignment: the receiver once and
   * the brand check (the read's message) in `prefix`, then the field or the private getter as the read, and the field
   * or the private setter as the write (a getter-only accessor throws Node's TypeError, only when the write runs). */
  export function brandedPrivateTarget(lowerer: Lowerer, target: ts.PropertyAccessExpression & { name: ts.PrivateIdentifier }, prefix: IrStmt[]):
    { read: IrExpr; storage: IrType; write: (value: IrExpr) => IrStmt } {
    const loc = locOf(target);
    const recv = brandedPrivateReceiver(lowerer, target.name, () => lowerer.lowerExpr(target.expression), "read", loc)!;
    const o = lowerer.declareHiddenLocal("%privateShortCircuitRecv", recv.type);
    prefix.push({ kind: "varDecl", localId: o.id, init: recv, loc });
    const obj = (): IrExpr => varRef(o.id, recv.type, loc);
    const className = (recv.type as IrType & { kind: "object" }).className;
    const info = lowerer.classes.get(className)!;
    const name = target.name.text;
    const field = info.fields.get(name);
    if (field) {
      const t = fieldTargetOnValue(lowerer, target.expression, obj(), name)!;
      return { read: { kind: "fieldGet", obj: obj(), className, field: name, type: field, loc }, storage: field,
        write: (value) => lowerer.fieldSetStmt(t, value, loc, target) };
    }
    const getter = lowerer.findMethodOn(info, `get:${name}`);
    const setter = lowerer.findMethodOn(info, `set:${name}`);
    if (!getter) return lowerer.unsupported("SC1090", target, `short-circuit assignment to the private method '${name}' (a private method is not writable)`);
    const storage = getter.sig.ret;
    return {
      read: lowerer.accessorCall(className, `get:${name}`, obj(), [], storage, loc),
      storage,
      write: (value) => setter
        ? { kind: "exprStmt", expr: lowerer.accessorCall(className, `set:${name}`, obj(), [lowerer.coerceToExpected(value, setter.sig.params[0]?.type ?? storage)], setter.sig.ret, loc), loc }
        : { kind: "exprStmt", expr: nodeThrowExpr(1, "", `'${name}' was defined without a setter`, VOID, loc), loc },
    };
  }

  /** `o.#m(args)` through an untyped receiver: the brand check (before the arguments, as JavaScript reads the method
   * first), then the declaring class's method. */
  export function lowerBrandedPrivateCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
    if (lowerer.pageClassPrivates.size) { const page = lowerPagePrivateCall(lowerer, call); if (page) return page; }
    if (call.questionDotToken || !untypedPrivateAccess(lowerer, call.expression)) return null;
    const access = call.expression;
    const loc = locOf(call);
    const decl = privateNameDeclarer(lowerer, access.name)!;
    const found = lowerer.findMethodOn(decl.info, access.name.text);
    if (!found) return lowerer.unsupported("SC1090", call, `calling the private field '${access.name.text}' through an untyped receiver (type the receiver as the class)`);
    const recv = brandedPrivateReceiver(lowerer, access.name, () => lowerer.lowerExpr(access.expression), "read", loc)!;
    const r = lowerer.declareHiddenLocal("%privateCallRecv", recv.type);
    const args = lowerer.completeArgs(call.arguments, found.sig.params, loc, call);
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: r.id, init: recv, loc }],
      result: lowerer.accessorCall(decl.info.def.name, access.name.text, varRef(r.id, recv.type, loc), args, found.sig.ret, loc), type: found.sig.ret, loc };
  }

  export function privateNameDeclarer(lowerer: Lowerer, priv: ts.PrivateIdentifier): { info: ClassInfo; member: ts.ClassElement; isStatic: boolean } | null {
    for (let n: ts.Node | undefined = priv.parent; n; n = n.parent) {
      if (!ts.isClassDeclaration(n) && !ts.isClassExpression(n)) continue;
      const member = n.members.find((m) => {
        const name = (m as { name?: ts.PropertyName }).name;
        return name !== undefined && ts.isPrivateIdentifier(name) && name.text === priv.text;
      });
      if (!member) continue;
      const isStatic = ts.canHaveModifiers(member) && ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) === true;
      const info = lowerer.currentClass?.decl === n ? lowerer.currentClass : (() => {
        const sym = n.name ? lowerer.checker.getSymbolAtLocation(n.name) : undefined;
        return sym ? lowerer.classBySymbol.get(sym) : undefined;
      })();
      return info ? { info, member, isStatic } : null;
    }
    return null;
  }

  /** A private member reached through an untyped (dyn) receiver, in the native object model: JavaScript checks the
   * private BRAND, so the access lands on the declaring class's own slot when the value is an instance of that class
   * (or of a subclass; one subtype test, whatever the instance's prototype is), and throws Node's TypeError for any other
   * object. Without this the access was an ordinary string-keyed property named "#x": it missed a genuine instance's
   * private field and quietly added a property to a foreign object. `mode` picks Node's message: a field read or write
   * names the member, a method or accessor names the class. Returns the receiver as the declaring class's object (the
   * caller lowers the member access on it as on a typed instance), or null where this does not apply (engine dyn, a
   * typed receiver, a private static, a generic class). */
  export function brandedPrivateReceiver(lowerer: Lowerer, priv: ts.PrivateIdentifier, recvOrLower: IrExpr | (() => IrExpr), mode: "read" | "write", loc: SrcLoc): IrExpr | null {
    const untyped = (t: IrType): boolean => t.kind === "dyn" || t.kind === "jsval";
    if (!nativeDyn() || (typeof recvOrLower !== "function" && !untyped(recvOrLower.type))) return null;
    const decl = privateNameDeclarer(lowerer, priv);
    if (!decl || decl.isStatic || decl.info.generic || decl.info.genericInstance) return null;
    const lowered = typeof recvOrLower === "function" ? recvOrLower() : recvOrLower;
    if (!untyped(lowered.type)) throw new InternalCompilerError("lowerer bug: a branded private receiver that is not untyped");
    // A page value (the plain native lane's untyped binding) enters dyn as the compiled instance it may be.
    const recv = lowered.type.kind === "dyn" ? lowered : lowerer.coerceToExpected(lowered, DYN);
    const objT: IrType = { kind: "object", className: decl.info.def.name };
    const field = ts.isPropertyDeclaration(decl.member);
    const className = decl.info.decl?.name?.text ?? decl.info.def.name;
    const tmp = lowerer.declareHiddenLocal("%privateRecv", DYN);
    const value = (): IrExpr => varRef(tmp.id, DYN, loc);
    const fail = (message: string): IrExpr => nodeThrowExpr(1, "", message, objT, loc);
    const nullish = (unit: "null" | "undefined"): IrExpr => fail(!field ? `Cannot read properties of ${unit} (reading '${className}')`
      : mode === "write" ? `Cannot set properties of ${unit} (setting '${priv.text}')` : `Cannot read properties of ${unit} (reading '${priv.text}')`);
    const brand = !field ? `Receiver must be an instance of class ${className}`
      : mode === "write" ? `Cannot write private member ${priv.text} to an object whose class did not declare it`
      : `Cannot read private member ${priv.text} from an object whose class did not declare it`;
    const branded: IrExpr = {
      kind: "ternary",
      cond: { kind: "libCall", fn: "dyn.classInstanceOf", args: [value(), { kind: "strLit", value: typeKey(objT), type: STRING, loc }], type: BOOL, loc },
      then: { kind: "dynCheck", value: value(), type: objT, loc },
      else_: { kind: "ternary", cond: { kind: "dynTest", test: "null", value: value(), type: BOOL, loc }, then: nullish("null"),
        else_: { kind: "ternary", cond: { kind: "dynTest", test: "undefined", value: value(), type: BOOL, loc }, then: nullish("undefined"),
          else_: fail(brand), type: objT, loc }, type: objT, loc },
      type: objT,
      loc,
    };
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: tmp.id, init: recv, loc }], result: branded, type: objT, loc };
  }

  /** `"captureStackTrace" in Error`, a feature test on a standard constructor or namespace the program compiles in: the
   * members the language's own library declares are there, an engine's or Node's additions are not. Null for anything
   * else, the host's own globals included (those are asked at run time). */
  function builtinHasKey(lowerer: Lowerer, target: ts.Expression, keyNode: ts.Node): boolean | null {
    while (ts.isParenthesizedExpression(target)) target = target.expression;
    if (!ts.isIdentifier(target) || stdlibGlobalNameOf(lowerer, target) !== target.text || !ts.isStringLiteralLike(keyNode)) return null;
    const symbol = lowerer.checker.getSymbolAtLocation(target);
    const decls = symbol ? lowerer.checker.declarationsOf(symbol) : [];
    if (!decls.some((d) => isEsLibFile(d.getSourceFile().fileName) && ts.isVariableDeclaration(d)) || (browserTarget() && pageOwnedAmong(decls))) return null;
    const type = lowerer.typeOf(target);
    const callable = lowerer.checker.getConstructSignatures(type).length > 0 || lowerer.checker.getCallSignatures(type).length > 0;
    if (Object.hasOwn(Object.prototype, keyNode.text) || (callable && (keyNode.text === "prototype" || Reflect.has(Function.prototype, keyNode.text)))) return true;
    const member = lowerer.checker.getPropertyOfType(type, keyNode.text);
    return member !== undefined && lowerer.checker.declarationsOf(member).some((d) => isEsLibFile(d.getSourceFile().fileName));
  }

  /** `#x in o` on an untyped receiver (native object model): the brand test itself. A non-object right operand throws
   * Node's TypeError, as the `in` operator does for any key. */
  function brandedPrivateIn(lowerer: Lowerer, priv: ts.PrivateIdentifier, recv: IrExpr, declName: string, loc: SrcLoc): IrExpr {
    const tmp = lowerer.declareHiddenLocal("%privateIn", DYN);
    const value = (): IrExpr => varRef(tmp.id, DYN, loc);
    const prefix = `Cannot use 'in' operator to search for '${priv.text}' in `;
    const throwIn = (text: IrExpr): IrExpr => ({ kind: "libCall", fn: "error.nodeThrow", args: [
      { kind: "numLit", value: 1, type: F64, loc }, { kind: "strLit", value: "", type: STRING, loc },
      { kind: "strConcat", left: { kind: "strLit", value: prefix, type: STRING, loc }, right: text, type: STRING, loc }], type: BOOL, loc });
    const test: IrExpr = {
      kind: "ternary",
      // `typeof null` is "object", but null has no brand to test: it throws, as undefined does.
      cond: { kind: "logical", op: "&&", left: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "nullish", value: value(), type: BOOL, loc }, type: BOOL, loc },
        right: { kind: "logical", op: "||", left: { kind: "dynTest", test: "object", value: value(), type: BOOL, loc },
          right: { kind: "dynTest", test: "function", value: value(), type: BOOL, loc }, type: BOOL, loc }, type: BOOL, loc },
      then: { kind: "libCall", fn: "dyn.classInstanceOf", args: [value(), { kind: "strLit", value: typeKey({ kind: "object", className: declName }), type: STRING, loc }], type: BOOL, loc },
      else_: throwIn(lowerer.ensureString(value(), priv)),
      type: BOOL,
      loc,
    };
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: tmp.id, init: recv, loc }], result: test, type: BOOL, loc };
  }

  function lowerPrivateIn(lowerer: Lowerer, expr: ts.BinaryExpression, priv: ts.PrivateIdentifier, loc: SrcLoc): IrExpr {
    if (lowerer.pageClassPrivates.size) { const page = lowerPagePrivateIn(lowerer, expr); if (page) return page; }
    const pname = priv.text;
    // The declaring class: the nearest enclosing class declaring the name
    // (JS scoping — an inner class's spelling shadows an outer one's).
    let classDecl: ts.ClassLikeDeclaration | null = null;
    let staticBrand = false;
    for (let n: ts.Node | undefined = priv.parent; n; n = n.parent) {
      if (ts.isClassDeclaration(n) || ts.isClassExpression(n)) {
        const owner = n.members.find((m) => {
          const name = (m as { name?: ts.PropertyName }).name;
          return name !== undefined && ts.isPrivateIdentifier(name) && name.text === pname;
        });
        if (owner) {
          classDecl = n;
          staticBrand =
            ts.canHaveModifiers(owner) &&
            ts.getModifiers(owner)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) === true;
          break;
        }
      }
    }
    // tsc rejects the spelling outside a declaring class body; defensive.
    if (!classDecl) lowerer.unsupported("SC1090", expr, `'${pname} in …' outside a class declaring '${pname}'`);
    if (staticBrand) {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'${pname} in …' brand checks for private STATICS (JS brands the declaring class OBJECT, not instances — compare against the class value directly)`,
      );
    }
    const info =
      lowerer.currentClass?.decl === classDecl
        ? lowerer.currentClass
        : (() => {
            const sym = classDecl.name ? lowerer.checker.getSymbolAtLocation(classDecl.name) : undefined;
            return sym ? lowerer.classBySymbol.get(sym) : undefined;
          })();
    if (!info) {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'${pname} in …' where the declaring class has no lowering (see the class declaration's own diagnostic)`,
      );
    }
    // A GENERIC family: JS has ONE runtime class and ONE brand for every
    // instantiation, while these layouts mint one class per instantiation
    // — a cross-instantiation check would answer false where Node says
    // true, so the family fences rather than silently splitting the brand.
    if (info.generic || info.genericInstance) {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'${pname} in …' inside a generic class (JS shares one brand across every instantiation; these layouts mint one class per instantiation)`,
      );
    }
    const recv = lowerer.lowerExpr(expr.right);
    const declName = info.def.name;
    // A UNION of class instances (`o: Counter | Helper` — the
    // discriminating use): every object arm answers membership STATICALLY
    // (at/below the declarer → true, disjoint subtree → false), so the
    // whole test collapses to runtime TAG tests — the record-shape 'in'
    // discrimination, brand form. An arm ABOVE the declarer answers per
    // VALUE (its slot can hold branded and unbranded instances), and
    // non-object arms have no brand story — both fence.
    if (recv.type.kind === "union") {
      const unionId = recv.type.unionId;
      const arms = lowerer.unions.get(unionId)?.arms ?? [];
      const answers: { tag: number; has: boolean }[] = [];
      let staticAnswers = arms.length > 0;
      for (const arm of arms) {
        const tag = lowerer.armTag(unionId, arm);
        if (tag < 0 || arm.kind !== "object" || lowerer.isSubclassOf(declName, arm.className)) {
          staticAnswers = false;
          break;
        }
        answers.push({ tag, has: arm.className === declName || lowerer.isSubclassOf(arm.className, declName) });
      }
      if (staticAnswers) {
        const pureRecv = recv.kind === "varRef" || recv.kind === "recordGet" || recv.kind === "fieldGet";
        const isTag = (tag: number, negated: boolean): IrExpr => ({
          kind: "unionIsTag",
          unionId,
          tag,
          negated,
          value: recv,
          type: BOOL,
          loc,
        });
        const trues = answers.filter((a) => a.has);
        if (trues.length === answers.length || trues.length === 0) {
          const ans = trues.length !== 0;
          if (pureRecv) return { kind: "boolLit", value: ans, type: BOOL, loc };
          // Constant either way, receiver still evaluates once: one tag
          // test whose branches agree (the record-'in' rule verbatim).
          return {
            kind: "ternary",
            cond: isTag(answers[0]!.tag, false),
            then: { kind: "boolLit", value: ans, type: BOOL, loc },
            else_: { kind: "boolLit", value: ans, type: BOOL, loc },
            type: BOOL,
            loc,
          };
        }
        if (trues.length === 1) return isTag(trues[0]!.tag, false);
        const falses = answers.filter((a) => !a.has);
        if (falses.length === 1) return isTag(falses[0]!.tag, true);
        if (pureRecv) {
          let out: IrExpr = isTag(trues[0]!.tag, false);
          for (const t of trues.slice(1)) {
            out = { kind: "logical", op: "||", left: out, right: isTag(t.tag, false), type: BOOL, loc };
          }
          return out;
        }
        lowerer.unsupported(
          "SC1090",
          expr,
          `statically-decided '${pname} in …' on computed receivers (bind the value to a variable first)`,
        );
      }
    }
    if ((recv.type.kind === "dyn" || recv.type.kind === "jsval") && nativeDyn())
      return brandedPrivateIn(lowerer, priv, recv.type.kind === "dyn" ? recv : lowerer.coerceToExpected(recv, DYN), declName, loc);
    if (recv.type.kind !== "object") {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'${pname} in …' on '${lowerer.fmt(recv.type)}' receivers (only class-instance receivers — and unions of classes below or beside the declarer — have a static brand answer; narrow first)`,
      );
    }
    const lhsName = recv.type.className;
    const lhsInfo = lowerer.classes.get(lhsName);
    if (!lhsInfo) return lowerer.refuseRejectedClass(expr, "testing", recv.type);
    if (lowerer.isSubclassOf(declName, lhsName)) {
      // The narrowing direction: the declarer strictly below the
      // receiver's static class — a strict subclass relation puts both in
      // a hierarchy, so the vtable interval test always exists.
      return { kind: "instanceOf", value: recv, className: declName, type: BOOL, loc };
    }
    const value = lhsName === declName || lowerer.isSubclassOf(lhsName, declName);
    if (recv.kind === "varRef") return { kind: "boolLit", value, type: BOOL, loc };
    lowerer.unsupported(
      "SC1090",
      expr,
      `statically-decided '${pname} in …' on computed operands (bind the value to a variable first)`,
    );
  }

/** `"key" in v` — the key-presence test. Three lowered receivers:
   * process.env (getenv(3) presence — Node-exact, an empty value still
   * counts as present), and monomorphic record shapes, where the answer is
   * type-directed: a declared non-optional field is a compile-time `true`,
   * a missing field (no index signature) a compile-time `false` — both
   * folds limited to side-effect-free receivers, the lowerInstanceOf rule —
   * and an OPTIONAL field (undefined-armed union) is a runtime tag test on
   * the slot: present iff the arm is not undefined. That last case is the
   * representation's honest answer — a field explicitly assigned
   * `undefined` reads as absent (`"a" in {a: undefined}` is true in JS,
   * false here; SEMANTICS.md 55). Union receivers (the `in`-narrowing
   * idiom over multiple shapes), index-signature keys, class instances,
   * and dyn/unknown stay fenced. Keys are literal strings — a computed key
   * over a shape would need the runtime key table. */
  function lowerInExpression(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr {
    if (lowerer.isStdlibGlobal(expr.right, "process") && lowerer.foldedStringKeyOf(expr.left) === "hrtime") {
      return { kind: "boolLit", value: true, type: BOOL, loc };
    }
    const builtinKey = builtinHasKey(lowerer, expr.right, expr.left);
    if (builtinKey !== null) return { kind: "boolLit", value: builtinKey, type: BOOL, loc };
    const globalKey = globalSymbolKey(lowerer, expr.right, expr.left);
    if (globalKey) return { kind: "libCall", fn: "dyn.globalSymbolHas", args: [globalKey], type: BOOL, loc };
    // `#name in obj` — the ergonomic brand check (ES2022) — resolves
    // before any string-key machinery: the left operand is a private
    // NAME, not a value.
    if (ts.isPrivateIdentifier(expr.left)) {
      return lowerPrivateIn(lowerer, expr, expr.left, loc);
    }
    // Compile-time-known STRING keys fold — literals, and the same
    // const/enum-literal and template folding computed property keys get
    // (foldedStringKeyOf); runtime-valued keys keep the fence.
    // NUMERIC literal keys answer on ARRAY receivers through the shared
    // presence query. Arrays retain holes independently from length, and
    // noncanonical numeric keys live in their ordinary-property table, so
    // a length comparison is not an honest `in` answer.
    {
      let kNode = expr.left;
      while (ts.isParenthesizedExpression(kNode)) kNode = kNode.expression;
      // A negated literal (`-1 in arr`) is the same constant key.
      const negated = ts.isPrefixUnaryExpression(kNode) && kNode.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(kNode.operand);
      if ((ts.isNumericLiteral(kNode) || negated) && lowerer.mapTypeOf(lowerer.typeOf(expr.right))?.kind === "array") {
        const recvArr = lowerer.lowerExpr(expr.right);
        if (recvArr.type.kind === "array") {
          const n = negated ? -Number(((kNode as ts.PrefixUnaryExpression).operand as ts.NumericLiteral).text) : Number((kNode as ts.NumericLiteral).text);
          return {
            kind: "arrayHas",
            arr: recvArr,
            index: { kind: "numLit", value: n, type: F64, loc },
            type: BOOL,
            loc,
          };
        }
      }
      // A RUNTIME number key over an array receiver: the same presence query, the key evaluated (once) before the
      // receiver as JavaScript does, instead of boxing the whole array per probe. (The WasmGC lane keeps its own
      // lowering, whose output is pinned.)
      if (!wasmGcLaneTarget() && !ts.isNumericLiteral(kNode) && !negated && lowerer.mapTypeOf(lowerer.typeOf(expr.left))?.kind === "f64" &&
          lowerer.mapTypeOf(lowerer.typeOf(expr.right))?.kind === "array") {
        const keyValue = lowerer.lowerExprExpecting(expr.left, F64);
        if (keyValue.type.kind === "f64") {
          const held = lowerer.declareHiddenLocal("%inIndex", F64);
          const recvArr = lowerer.lowerExpr(expr.right);
          if (recvArr.type.kind === "array") {
            return {
              kind: "seqExpr",
              stmts: [{ kind: "varDecl", localId: held.id, init: keyValue, loc }],
              result: { kind: "arrayHas", arr: recvArr, index: varRef(held.id, F64, loc), type: BOOL, loc },
              type: BOOL,
              loc,
            };
          }
        }
      }
    }
    const key = foldedStringKeyOf(lowerer, expr.left);
    if (key === null) {
      // A RUNTIME string key over an INDEX-SIGNATURE record receiver (the
      // `names.filter((k) => k in config)` idiom): the interned key-
      // presence helper — declared fields answer statically per name
      // (optional slots per value: the undefined arm reads absent, stance
      // 55), then the overflow map's live keys. Other receivers keep the
      // fence: fixed shapes want the literal folds above, and there is no
      // runtime key table to ask.
      const rIn = lowerRuntimeKeyIn(lowerer, expr, loc);
      if (rIn) return rIn;
      // A runtime key over a CHECKED-DYNAMIC receiver (`name in
      // agent.sockets` — both sides computed; the checker may type the
      // receiver as a Dict while the VALUE lives in the checked-dynamic tree, so the
      // LOWERED type decides): the dyn presence answer, with the key
      // stringified like every property key (o[k] is o[String(k)] in JS;
      // `in` shares the coercion).
      {
        const probed = tryLowerExpression(lowerer, expr.right);
        // (Browser target: an engine-valued receiver or key converts too.)
        if (probed && (lowerer.dynConvertible(probed.type) || browserTarget() && probed.type.kind === "jsval")) {
          const k = lowerer.lowerExpr(expr.left); // JS order: the key evaluates first
          if (lowerer.dynConvertible(k.type) || browserTarget()) {
            const boxed = lowerer.coerceToExpected(k, DYN);
            const keyLocal = lowerer.declareHiddenLocal("%inKey", DYN);
            return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: keyLocal.id, init: boxed, loc }],
              result: { kind: "libCall", fn: "dyn.hasKeyComputed", args: [lowerer.coerceToExpected(lowerer.lowerExpr(expr.right), DYN), varRef(keyLocal.id, DYN, loc)], type: BOOL, loc }, type: BOOL, loc };
          }
        }
      }
      lowerer.unsupported(
        "SC1090",
        expr.left,
        "'in' with computed (non-literal) keys (a const whose type is one string literal folds; a string-typed key answers over index-signature record receivers)",
      );
    }
    // A receiver re-read (the static folds below) is safe for plain reads
    // AND for side-effect-free expressions (an object literal of literals
    // — the `"a" in { a: true }` shape).
    const pureRecvNode = sideEffectFreeOptionValue(expr.right);
    if (lowerer.isProcessEnv(expr.right)) {
      // `"NO_COLOR" in process.env`: presence via the one envGet intrinsic —
      // getenv(3) returning non-NULL is Node's `in` on process.env exactly.
      const envType = lowerer.envValueType();
      if (envType.kind !== "union") throw new InternalCompilerError("lowerer bug: env value type is not a union");
      const undefTag = lowerer.armTag(envType.unionId, UNDEFINED_T);
      const read: IrExpr = {
        kind: "libCall",
        fn: "process.envGet",
        args: [{ kind: "strLit", value: key, type: STRING, loc }],
        type: envType,
        loc,
      };
      return { kind: "unionIsTag", unionId: envType.unionId, tag: undefTag, negated: true, value: read, type: BOOL, loc };
    }
    let recv = lowerer.lowerExpr(expr.right);
    const classInfo = recv.type.kind === "classval" ? lowerer.classes.get(recv.type.className) : undefined;
    if ((classInfo && (classInfo.callableBase || hasRuntimeStatics(classInfo))) ||
        (isJsSourceFile(expr.getSourceFile()) && recv.type.kind === "func" && lowerer.dynConvertible(recv.type))) {
      recv = lowerer.coerceToExpected(recv, DYN);
    }
    // An instance of a class extending a JS function constructor: its keys include the base's instance fields (set by the base function at
    // construction) and its prototype chain — asked at runtime, never from the static class layout.
    if (recv.type.kind === "object" && hasCallableBase(lowerer, recv.type.className)) recv = lowerer.coerceToExpected(recv, DYN);
    const siteType = lowerer.mapTypeOf(lowerer.typeOf(expr.right));
    if (recv.type.kind === "union" && siteType?.kind === "union" && !typeEquals(recv.type, siteType)) {
      const helper = lowerer.narrowedRetagHelper(expr.right, recv.type.unionId, siteType.unionId, loc);
      if (helper) recv = { kind: "call", callee: helper, args: [recv], type: siteType, loc };
    }
    // The checker narrowed the receiver to ONE arm of its storage union (a
    // runtime-optional local after `x && !("k" in x)`): the checked arm
    // read, trapping on the nullish arms like JS's `in` on them.
    if (recv.type.kind === "union" && siteType && siteType.kind !== "union" && !isUnitType(siteType) &&
        lowerer.armTag(recv.type.unionId, siteType) >= 0) {
      const helper = lowerer.narrowedArmHelper(recv.type.unionId, siteType, loc);
      if (helper) recv = { kind: "call", callee: helper, args: [recv], type: siteType, loc };
    }
    // Error-rooted receivers (builtin or user subclass — the isErrnoException
    // predicate's `err instanceof Error && "code" in err` shape): `code`
    // answers from the runtime error's code slot (stamped by fs/system/
    // event/spawn errors, absent on plain constructions — exactly Node's
    // own-property answer), and the always-declared members fold true.
    // Everything else fences: the runtime object carries no other dynamic
    // properties to ask (`stack` would be a lie — Node has one, we don't).
    if (recv.type.kind === "object") {
      // %DOMException first: `'cause' in e` answers the options form's
      // own-property record (the runtime slot), and code/name/message are
      // always present.
      if (recv.type.className === "%DOMException") {
        if (key === "cause") {
          return { kind: "libCall", fn: "error.domHasCause", args: [recv], type: BOOL, loc };
        }
        if ((key === "code" || key === "message" || key === "name") &&
          (recv.kind === "varRef" || recv.kind === "caughtNarrow")) {
          return { kind: "boolLit", value: true, type: BOOL, loc };
        }
      }
      let info = lowerer.classes.get(recv.type.className) ?? null;
      while (info && info.base) info = info.base;
      if (info?.def.name === "%Error") {
        if (key === "cause") {
          return { kind: "libCall", fn: "error.hasCause", args: [recv], type: BOOL, loc };
        }
        if (key === "code") {
          const codeType = lowerer.envValueType();
          if (codeType.kind !== "union") throw new InternalCompilerError("lowerer bug: error code type is not a union");
          const undefTag = lowerer.armTag(codeType.unionId, UNDEFINED_T);
          const read: IrExpr = { kind: "libCall", fn: "error.code", args: [recv], type: codeType, loc };
          return { kind: "unionIsTag", unionId: codeType.unionId, tag: undefTag, negated: true, value: read, type: BOOL, loc };
        }
        if ((key === "message" || key === "name") && (recv.kind === "varRef" || recv.kind === "caughtNarrow")) {
          return { kind: "boolLit", value: true, type: BOOL, loc };
        }
        lowerer.unsupported(
          "SC1090",
          expr,
          `'in' with the key '${key}' on Error receivers (code answers from the error's code slot; message and name are always present)`,
        );
      }
    }
    // A dyn receiver (`"portless" in pkg` after the `typeof pkg ===
    // "object"` guard): own-member presence on the checked-dynamic tree — tsc admits `in`
    // only on object-typed operands, so unit receivers are unreachable.
    // A program class receiver: its declared members answer statically, a key
    // only some subclasses declare answers by class identity.
    if (recv.type.kind === "object" && lowerer.classes.get(recv.type.className)?.decl) {
      const className = recv.type.className;
      const answer = classArmHasKey(lowerer, className, key);
      if (answer !== null) {
        const constant: IrExpr = { kind: "boolLit", value: answer, type: BOOL, loc };
        return recv.kind === "varRef" ? constant : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: recv, loc }], result: constant, type: BOOL, loc };
      }
      const subclasses = classArmKeySubclasses(lowerer, className, key);
      if (subclasses) {
        const held = lowerer.declareHiddenLocal("%inReceiver", recv.type);
        let test: IrExpr | null = null;
        for (const sub of subclasses) {
          const one: IrExpr = { kind: "instanceOf", value: varRef(held.id, recv.type, loc), className: sub, type: BOOL, loc };
          test = test === null ? one : { kind: "logical", op: "||", left: test, right: one, type: BOOL, loc };
        }
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: recv, loc }], result: test!, type: BOOL, loc };
      }
      // A field untyped code may delete: the instance answers, as untyped code's `in` does.
      if (deletableClassField(lowerer, className, key) && lowerer.dynConvertible(recv.type)) {
        return { kind: "dynHasKey", key, value: lowerer.coerceToExpected(recv, DYN), type: BOOL, loc };
      }
    }
    if (recv.type.kind === "dyn") {
      return { kind: "dynHasKey", key, value: recv, type: BOOL, loc };
    }
    // An optional field held untyped or as a page value answers per value too (native pages; see mayBeLeftOut).
    // A union of several types, where only some have the key, still answers by type.
    const declared = nativePageWithoutEngine() ? lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.right), key) : undefined;
    const mayBeUnsetUntyped = (t: IrType): boolean => (t.kind === "dyn" || t.kind === "jsval") && declared !== undefined && (declared.flags & ts.SymbolFlags.Optional) !== 0;
    // `"k" in u` over a UNION whose arms are FIXED record shapes: every
    // arm answers membership STATICALLY (a declared non-optional field is
    // always present, an undeclared name never is), so the whole test
    // collapses to runtime TAG tests — tsc's own narrowing then types the
    // branches (the discriminating-`in` idiom). Optional (undefined-armed)
    // fields and tuple/index-signature arms answer per VALUE, not per arm
    // — those unions keep the fence below.
    if (recv.type.kind === "union") {
      const unionId = recv.type.unionId;
      const arms = lowerer.unions.get(unionId)?.arms ?? [];
      const answers: { tag: number; has: boolean }[] = [];
      // Class arms whose key only some subclasses declare: the arm answers by
      // class identity (instanceOf each declaring subclass), at runtime.
      const byClass: { tag: number; arm: IrType & { kind: "object" }; subclasses: string[] }[] = [];
      // Array and typed-array arms answer `in` like JS: 'length' and the
      // prototype members are present, an integer-index key is present iff
      // it is below the value's length (per value), every other name is not.
      const lengthTests: { tag: number; arm: IrType; index: number }[] = [];
      const bagTests: { tag: number; arm: IrType & { kind: "object" } }[] = [];
      let staticAnswers = arms.length > 0;
      for (const arm of arms) {
        const tag = lowerer.armTag(unionId, arm);
        if ((arm.kind === "array" || arm.kind === "bytes") && tag >= 0) {
          const has = arrayLikeHasKey(key);
          if (typeof has === "boolean") answers.push({ tag, has });
          else lengthTests.push({ tag, arm, index: has.index });
          continue;
        }
        // A TS class arm (interfaceClassArms) answers from its declared
        // members, own or inherited: every declared field is an own property
        // from construction, methods and accessors sit on the prototype. A
        // slot the class only carries for an interface's optional field
        // (classExtraFields) is per-value, as is anything in a JS class or a
        // class with a dynamic property bag.
        if (arm.kind === "object" && tag >= 0) {
          const answer = classArmHasKey(lowerer, arm.className, key);
          // A field untyped code may delete: the value answers (deletableClassField).
          if (answer === null && deletableClassField(lowerer, arm.className, key) && lowerer.dynConvertible(arm)) {
            bagTests.push({ tag, arm });
            continue;
          }
          if (answer === null) {
            const subclasses = classArmKeySubclasses(lowerer, arm.className, key);
            if (subclasses === null) {
              // A TS class that carries a dynamic property bag (undeclared members assigned onto its
              // instances): a declared member is present, any other name asks the bag.
              const bagged = classPropertyBagState(lowerer, arm.className, key);
              if (bagged !== null && (bagged === "declared" || lowerer.dynConvertible(arm))) {
                if (bagged === "declared") answers.push({ tag, has: true });
                else bagTests.push({ tag, arm });
                continue;
              }
              staticAnswers = false;
              break;
            }
            byClass.push({ tag, arm, subclasses });
            continue;
          }
          answers.push({ tag, has: answer });
          continue;
        }
        const shape = arm.kind === "record" ? lowerer.shapes.get(arm.shapeId) : undefined;
        if (tag < 0 || !shape || shape.tuple || shape.indexValue) {
          staticAnswers = false;
          break;
        }
        const f = shape.fields.find((x) => x.name === key);
        if (f && (f.type.kind === "union" && lowerer.armTag(f.type.unionId, UNDEFINED_T) >= 0 ||
            mayBeUnsetUntyped(f.type) && arms.every((x) => x.kind === "record" && !lowerer.shapes.get(x.shapeId)?.tuple && !lowerer.shapes.get(x.shapeId)?.indexValue))) {
          staticAnswers = false; // an optional slot: presence is per-value
          break;
        }
        // Accessor properties are own properties to `in` (Node answers
        // true without invoking the getter) — either slot present makes
        // the name a member.
        const acc = shape.fields.some((x) => x.name === `%get:${key}` || x.name === `%set:${key}`);
        answers.push({ tag, has: f !== undefined || acc });
      }
      if (staticAnswers && (byClass.length > 0 || lengthTests.length > 0 || bagTests.length > 0)) {
        // Some arms answer by class identity: hold the receiver once and
        // switch on its tag; static arms answer their constant.
        const held = lowerer.declareHiddenLocal("%inReceiver", recv.type);
        const ref = (): IrExpr => varRef(held.id, recv.type, loc);
        const armAnswer = (tag: number): IrExpr => {
          const lengthTest = lengthTests.find((b) => b.tag === tag);
          if (lengthTest) {
            const narrowed: IrExpr = { kind: "unionNarrow", unionId, tag, value: ref(), type: lengthTest.arm, loc };
            const length: IrExpr = lengthTest.arm.kind === "bytes"
              ? { kind: "bytesIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc }
              : { kind: "arrIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc };
            return { kind: "bin", op: "<", left: { kind: "numLit", value: lengthTest.index, type: F64, loc }, right: length, type: BOOL, loc };
          }
          const bagged = bagTests.find((b) => b.tag === tag);
          if (bagged) {
            const narrowedBag: IrExpr = { kind: "unionNarrow", unionId, tag, value: ref(), type: bagged.arm, loc };
            return { kind: "dynHasKey", key, value: lowerer.coerceToExpected(narrowedBag, DYN), type: BOOL, loc };
          }
          const dynamic = byClass.find((b) => b.tag === tag);
          if (!dynamic) return { kind: "boolLit", value: answers.find((a) => a.tag === tag)!.has, type: BOOL, loc };
          const narrowed: IrExpr = { kind: "unionNarrow", unionId, tag, value: ref(), type: dynamic.arm, loc };
          let test: IrExpr | null = null;
          for (const sub of dynamic.subclasses) {
            const one: IrExpr = { kind: "instanceOf", value: narrowed, className: sub, type: BOOL, loc };
            test = test === null ? one : { kind: "logical", op: "||", left: test, right: one, type: BOOL, loc };
          }
          return test ?? { kind: "boolLit", value: false, type: BOOL, loc };
        };
        const tags = [...answers.map((a) => a.tag), ...byClass.map((b) => b.tag), ...lengthTests.map((b) => b.tag), ...bagTests.map((b) => b.tag)];
        let chain: IrExpr = armAnswer(tags[tags.length - 1]!);
        for (let i = tags.length - 2; i >= 0; i--) {
          chain = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag: tags[i]!, negated: false, value: ref(), type: BOOL, loc },
            then: armAnswer(tags[i]!), else_: chain, type: BOOL, loc };
        }
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: recv, loc }], result: chain, type: BOOL, loc };
      }
      if (staticAnswers) {
        const pureRecv = recv.kind === "varRef" || recv.kind === "recordGet" || recv.kind === "fieldGet" || pureRecvNode;
        const isTag = (tag: number, negated: boolean): IrExpr => ({
          kind: "unionIsTag",
          unionId,
          tag,
          negated,
          value: recv,
          type: BOOL,
          loc,
        });
        const trues = answers.filter((a) => a.has);
        if (trues.length === answers.length || trues.length === 0) {
          // Constant either way — but JS still EVALUATES the operand (it
          // may throw: an ambient-const read is a ReferenceError). Pure
          // reads fold; anything else rides one tag test whose branches
          // agree, evaluating the receiver exactly once.
          const ans = trues.length !== 0;
          if (pureRecv) return { kind: "boolLit", value: ans, type: BOOL, loc };
          return {
            kind: "ternary",
            cond: isTag(answers[0]!.tag, false),
            then: { kind: "boolLit", value: ans, type: BOOL, loc },
            else_: { kind: "boolLit", value: ans, type: BOOL, loc },
            type: BOOL,
            loc,
          };
        }
        // One deciding arm (either polarity): a single tag test, receiver
        // evaluated once — no purity requirement.
        if (trues.length === 1) return isTag(trues[0]!.tag, false);
        const falses = answers.filter((a) => !a.has);
        if (falses.length === 1) return isTag(falses[0]!.tag, true);
        // Several arms on each side: the OR chain re-reads the receiver,
        // so only side-effect-free reads qualify.
        if (pureRecv) {
          let out: IrExpr = isTag(trues[0]!.tag, false);
          for (const t of trues.slice(1)) {
            out = { kind: "logical", op: "||", left: out, right: isTag(t.tag, false), type: BOOL, loc };
          }
          return out;
        }
        lowerer.unsupported("SC1090", expr, "statically-decided 'in' on computed receivers (bind the value to a variable first)");
      }
      // Record arms where some arm holds the key in an optional slot: that arm
      // answers per VALUE (the slot is not undefined), the others statically.
      // The receiver is held once and the tag picks the arm's own test.
      const recordArms = arms.map((arm) => arm.kind === "record" ? lowerer.shapes.get(arm.shapeId) : undefined);
      if (arms.length > 0 && recordArms.every((shape) => shape !== undefined && !shape.tuple && !shape.indexValue)) {
        const held = lowerer.declareHiddenLocal("%inReceiver", recv.type);
        const ref = (): IrExpr => varRef(held.id, recv.type, loc);
        const armAnswer = (tag: number): IrExpr => {
          const arm = arms[tag]! as IrType & { kind: "record" };
          const shape = recordArms[tag]!;
          const field = shape.fields.find((f) => f.name === key);
          if (field && field.type.kind === "union" && lowerer.armTag(field.type.unionId, UNDEFINED_T) >= 0) {
            const read: IrExpr = { kind: "recordGet", obj: { kind: "unionNarrow", unionId, tag, value: ref(), type: arm, loc }, shapeId: arm.shapeId, field: key, type: field.type, loc };
            return { kind: "unionIsTag", unionId: field.type.unionId, tag: lowerer.armTag(field.type.unionId, UNDEFINED_T), negated: true, value: read, type: BOOL, loc };
          }
          if (field && mayBeUnsetUntyped(field.type)) {
            return untypedFieldPresent({ kind: "recordGet", obj: { kind: "unionNarrow", unionId, tag, value: ref(), type: arm, loc }, shapeId: arm.shapeId, field: key, type: field.type, loc }, loc)!;
          }
          const member = field !== undefined || shape.fields.some((x) => x.name === `%get:${key}` || x.name === `%set:${key}`);
          return { kind: "boolLit", value: member, type: BOOL, loc };
        };
        let chain: IrExpr = armAnswer(arms.length - 1);
        for (let tag = arms.length - 2; tag >= 0; tag--) {
          chain = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc },
            then: armAnswer(tag), else_: chain, type: BOOL, loc };
        }
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: recv, loc }], result: chain, type: BOOL, loc };
      }
    }
    // Browser target: an engine object answers `in` itself (prototype chain included).
    if (browserTarget() && recv.type.kind === "jsval") {
      const key = lowerer.lowerExpr(expr.left as ts.Expression);
      return { kind: "libCall", fn: "dyn.hasKeyComputed", args: [lowerer.coerceToExpected(recv, DYN), lowerer.coerceToExpected(key, DYN)], type: BOOL, loc };
    }
    if (recv.type.kind !== "record") {
      lowerer.unsupported(
        "SC1090",
        expr,
        `'in' on '${lowerer.fmt(recv.type)}' receivers (only process.env, Error instances, record-typed values, and unions of fixed record shapes answer; ${NARROW_FIRST})`,
      );
    }
    const shape = lowerer.shapes.get(recv.type.shapeId);
    if (!shape) throw new InternalCompilerError(`lowerer bug: unknown shape ${recv.type.shapeId}`);
    const field = shape.fields.find((f) => f.name === key);
    if (field) {
      if (field.type.kind === "union" && lowerer.armTag(field.type.unionId, UNDEFINED_T) >= 0) {
        // Optional slot: the key is present iff the arm is not undefined.
        const read: IrExpr = { kind: "recordGet", obj: recv, shapeId: recv.type.shapeId, field: key, type: field.type, loc };
        return { kind: "unionIsTag", unionId: field.type.unionId, tag: lowerer.armTag(field.type.unionId, UNDEFINED_T), negated: true, value: read, type: BOOL, loc };
      }
      if (mayBeUnsetUntyped(field.type) || field.type.kind === "f64" && nativePageWithoutEngine()) return untypedFieldPresent({ kind: "recordGet", obj: recv, shapeId: recv.type.shapeId, field: key, type: field.type, loc }, loc)!;
      // A declared non-optional field always exists on every value of the
      // shape — statically true, but folding may only drop a
      // side-effect-free receiver read.
      if (recv.kind === "varRef" || recv.kind === "recordGet" || recv.kind === "fieldGet" || pureRecvNode) {
        return { kind: "boolLit", value: true, type: BOOL, loc };
      }
      lowerer.unsupported("SC1090", expr, "statically-decided 'in' on computed receivers (bind the value to a variable first)");
    }
    // Accessor properties answer `in` as own members (Node: true, getter
    // NOT invoked) — statically true under the same purity discipline as
    // declared non-optional fields.
    if (shape.fields.some((f) => f.name === `%get:${key}` || f.name === `%set:${key}`)) {
      if (recv.kind === "varRef" || recv.kind === "recordGet" || recv.kind === "fieldGet" || pureRecvNode) {
        return { kind: "boolLit", value: true, type: BOOL, loc };
      }
      lowerer.unsupported("SC1090", expr, "statically-decided 'in' on computed receivers (bind the value to a variable first)");
    }
    if (shape.indexValue) {
      const entry = lowerRuntimeKeyIn(lowerer, expr, loc);
      if (entry) return entry;
      lowerer.unsupported("SC1090", expr, "'in' over index-signature keys (read the key and test '!== undefined' instead)");
    }
    if (recv.kind === "varRef" || recv.kind === "recordGet" || recv.kind === "fieldGet" || pureRecvNode) {
      // A record built from untyped data keeps the source's undeclared keys (a pure receiver reads twice harmlessly).
      if (nativeDyn() && !shape.tuple) {
        return { kind: "logical", op: "&&", left: { kind: "libCall", fn: "record.hasSrc", args: [recv], type: BOOL, loc },
          right: { kind: "dynHasKey", key, value: { kind: "dynFrom", value: recv, type: DYN, loc }, type: BOOL, loc }, type: BOOL, loc };
      }
      return { kind: "boolLit", value: false, type: BOOL, loc };
    }
    lowerer.unsupported("SC1090", expr, "statically-decided 'in' on computed receivers (bind the value to a variable first)");
  }

/** The runtime-key `in` (see lowerInExpression): `k in r` where k is a
   * runtime string and r an index-signature record — an interned
   * `%rec.haskey.<n>(k, r)` walks the declared names (a string-equality
   * chain: non-optional fields and accessor slots answer true, optional
   * slots answer their per-value tag test) and then a lookup in the
   * overflow map. Null when the pair is outside that shape (the caller keeps
   * its fence). */
  function lowerRuntimeKeyIn(lowerer: Lowerer, expr: ts.BinaryExpression, loc: SrcLoc): IrExpr | null {
    // A key TypeScript types as a string, a number, or either (`k: string | number`): its property key is its string
    // form, as JavaScript's ToPropertyKey gives it (`2 in r` asks for "2"). A number key left the pair to the untyped
    // path, or to a refusal where there is none.
    const keyT = lowerer.mapTypeOf(lowerer.typeOf(expr.left));
    const scalar = (t: IrType): boolean => t.kind === "string" || t.kind === "f64";
    if (!keyT || !(scalar(keyT) || keyT.kind === "union" && (lowerer.unions.get(keyT.unionId)?.arms.every(scalar) ?? false))) return null;
    const recvT = lowerer.mapTypeOf(lowerer.typeOf(expr.right));
    if (recvT?.kind !== "record") return null;
    const shape = lowerer.shapes.get(recvT.shapeId);
    if (!shape?.indexValue || shape.tuple) return null;
    // (JavaScript evaluates the key, then the receiver, then converts the key; converting a number or a string has
    // no effect to order.) A key the lowering widened past its TypeScript type (a parameter an unchecked argument made
    // `string | undefined`) converts as JavaScript converts it too: undefined is "undefined".
    const raw = lowerer.lowerExpr(expr.left);
    const keyIr: IrExpr = raw.type.kind === "string" ? raw : { kind: "toString", operand: raw, type: STRING, loc };
    const recv = lowerer.lowerExprExpecting(expr.right, recvT);
    const hkey = `haskey:${recvT.shapeId}`;
    let helper = lowerer.widthHelpers.get(hkey);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%rec.haskey", hkey);
      lowerer.widthHelpers.set(hkey, helper);
      const recT: IrType = { kind: "record", shapeId: recvT.shapeId };

      const k = varRef("k.0", STRING, loc);
      const r = varRef("r.0", recT, loc);
      const body: IrStmt[] = [];
      const ret = (value: IrExpr): IrStmt => ({ kind: "return", value, loc });
      for (const f of shape.fields) {
        const accessor = f.name.startsWith("%get:") || f.name.startsWith("%set:");
        if (f.name.startsWith("%") && !accessor) continue;
        const name = accessor ? f.name.slice(5) : f.name;
        const eq: IrExpr = { kind: "strEq", negated: false, left: k, right: { kind: "strLit", value: name, type: STRING, loc }, type: BOOL, loc };
        const utag = !accessor && f.type.kind === "union" ? lowerer.armTag(f.type.unionId, UNDEFINED_T) : -1;
        const answer: IrExpr =
          utag >= 0 && f.type.kind === "union"
            ? {
                kind: "unionIsTag",
                unionId: f.type.unionId,
                tag: utag,
                negated: true,
                value: { kind: "recordGet", obj: r, shapeId: recvT.shapeId, field: f.name, type: f.type, loc },
                type: BOOL,
                loc,
              }
            : { kind: "boolLit", value: true, type: BOOL, loc };
        body.push({ kind: "if", cond: eq, then: [ret(answer)], else_: null, loc });
      }
      // Then the overflow map's own lookup: listing its keys (ordered, an allocation) to compare each in turn made every
      // `name in uniforms` linear in the record's size (a renderer's material uniform setters, per call).
      body.push(ret({ kind: "recordOvfHas", obj: r, shapeId: recvT.shapeId, key: k, type: BOOL, loc }));
      lowerer.liftedFns.push({
        name: helper,
        params: [
          { localId: "k.0", name: "k", type: STRING },
          { localId: "r.0", name: "r", type: recT },
        ],
        returnType: BOOL,
        locals: [
          { id: "k.0", name: "k", type: STRING, mutable: true },
          { id: "r.0", name: "r", type: recT, mutable: true },
        ],
        body,
        loc,
      });
    }
    return { kind: "call", callee: helper, args: [keyIr, recv], type: BOOL, loc };
  }

/** A regex literal `/ab+c/gi` → regexLit (fresh state per evaluation,
   * shared bytecode per (pattern, flags) pair). The TS parser has already syntax-checked the literal;
   * what remains here is the flag-alphabet fence (d and v are
   * declared-valid TS flags outside this slice). Named capture groups
   * `(?<name>...)` and `\k<name>` backreferences compile — libregexp
   * executes them natively, replace templates resolve `$<name>` at
   * runtime, and `.groups` reads desugar at their access sites
   * (matchResultNamedGroupsOf). The engine validates the pattern itself
   * lazily at first use (SEMANTICS.md documents the divergence from
   * Node's parse-time SyntaxError). */
  export function lowerRegexLiteral(lowerer: Lowerer, expr: ts.RegularExpressionLiteral): IrExpr {
    const text = expr.text;
    const lastSlash = text.lastIndexOf("/");
    const pattern = text.slice(1, lastSlash);
    const flags = text.slice(lastSlash + 1);
    for (const f of flags) {
      if (!"gimsuy".includes(f)) {
        lowerer.unsupported(
          "SC1120",
          expr,
          f === "d"
            ? "the regex 'd' flag (match indices)"
            : f === "v"
              ? "the regex 'v' flag (unicode sets)"
              : `the regex '${f}' flag`,
        );
      }
    }
    return { kind: "regexLit", pattern, flags, type: REGEX, loc: locOf(expr) };
  }

/** The pattern's named capture groups, in source order: each `(?<name>`
   * with its 1-based capture index (numbered and named groups share the
   * numbering — the index IS the match slice's element position). Null
   * when the scan can't answer confidently (an unterminated construct, a
   * `\u`-escaped group name) — callers fence rather than guess. Duplicate
   * names (ES2025 — valid across alternatives) appear once per
   * declaration; consumers pick the participating occurrence. The scan
   * only needs to track escapes, character classes, and `(` kinds; tsc
   * has already syntax-checked the literal, so a malformed pattern here
   * answers null and the engine's lazy compile reports it. */
  function namedCaptureGroupsOfPattern(pattern: string): { name: string; index: number }[] | null {
    const groups: { name: string; index: number }[] = [];
    let captureIndex = 0;
    let inClass = false;
    let i = 0;
    while (i < pattern.length) {
      const c = pattern[i]!;
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (inClass) {
        if (c === "]") inClass = false;
        i++;
        continue;
      }
      if (c === "[") {
        inClass = true;
        i++;
        continue;
      }
      if (c !== "(") {
        i++;
        continue;
      }
      if (pattern[i + 1] !== "?") {
        captureIndex++;
        i++;
        continue;
      }
      // (?<name> captures; (?<= and (?<! are lookbehinds; every other
      // (?… form — (?:, (?=, (?!, modifier groups (?i: — is non-capturing.
      if (pattern[i + 2] === "<" && pattern[i + 3] !== "=" && pattern[i + 3] !== "!") {
        const gt = pattern.indexOf(">", i + 3);
        if (gt < 0) return null;
        const name = pattern.slice(i + 3, gt);
        if (name.includes("\\")) return null; // \u-escaped names: bytecode spells them decoded
        captureIndex++;
        groups.push({ name, index: captureIndex });
        i = gt + 1;
        continue;
      }
      i += 2;
    }
    return groups;
  }

/** The statically-known regex PATTERN behind an expression: a regex
   * literal, a const local initialized with one (the crypto.js
   * `const regexp = /(?<m>\d+)/` shape), or `new RegExp("...")` over a
   * string literal (the cooked text IS the pattern). Null when the regex
   * only exists at runtime — .groups consumers fence there. */
  function staticRegexPatternOf(lowerer: Lowerer, e: ts.Expression): string | null {
    let expr = e;
    for (;;) {
      if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) {
        expr = expr.expression;
        continue;
      }
      break;
    }
    if (ts.isRegularExpressionLiteral(expr)) {
      const text = expr.text;
      return text.slice(1, text.lastIndexOf("/"));
    }
    if (
      ts.isNewExpression(expr) &&
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "RegExp" &&
      lowerer.isStdlibGlobal(expr.expression, "RegExp") &&
      expr.arguments !== undefined &&
      expr.arguments.length >= 1 &&
      (ts.isStringLiteral(expr.arguments[0]!) || ts.isNoSubstitutionTemplateLiteral(expr.arguments[0]!))
    ) {
      return (expr.arguments[0] as ts.StringLiteral | ts.NoSubstitutionTemplateLiteral).text;
    }
    if (ts.isIdentifier(expr)) {
      const init = constInitializerOf(lowerer, expr);
      if (init !== null) return staticRegexPatternOf(lowerer, init);
    }
    return null;
  }

/** The initializer behind a CONST identifier binding (a plain
   * VariableDeclaration under a const list) — the one-hop provenance step
   * the regex traces walk. Null for let/var (reassignable), params,
   * destructured bindings, and unresolvable names. */
  function constInitializerOf(lowerer: Lowerer, ident: ts.Identifier): ts.Expression | null {
    const sym = lowerer.resolveValueSymbol(ident);
    const decl = sym ? lowerer.checker.valueDeclarationOf(sym) : undefined;
    if (decl === undefined || !ts.isVariableDeclaration(decl) || decl.initializer === undefined) return null;
    if (!ts.isVariableDeclarationList(decl.parent) || (decl.parent.flags & ts.NodeFlags.Const) === 0) return null;
    return decl.initializer;
  }

/** The named-group table of the regex that PRODUCED a match-result
   * expression — the `.groups` desugar's provenance question. Traces
   * (through parens, `!`, and const bindings):
   *   - `re.exec(s)` / `s.match(re)`   → re's static pattern
   *   - a matchAll ROW: `rows[i]`, the for-of binding over a direct
   *     `s.matchAll(re)` or a stored const drain → re's static pattern
   * Answers null when the producing regex isn't statically known (the
   * caller keeps its fence), or the groups list (possibly empty — a
   * traced regex WITHOUT named groups is the Node-undefined case). */
  export function matchResultNamedGroupsOf(lowerer: Lowerer, e: ts.Expression): { name: string; index: number }[] | null {
    let producer = e;
    while (ts.isParenthesizedExpression(producer) || ts.isNonNullExpression(producer)) producer = producer.expression;
    if (ts.isIdentifier(producer)) {
      const init = constInitializerOf(lowerer, producer);
      if (init !== null) return matchResultNamedGroupsOf(lowerer, init);
    }
    const reExpr = matchProducerRegexOf(lowerer, e);
    if (reExpr === null) return null;
    if (ts.isCallExpression(producer) && ts.isPropertyAccessExpression(producer.expression) &&
        producer.expression.name.text === "match") {
      const flags = staticRegexFlagsOf(lowerer, reExpr);
      if (flags === null) return null;
      // Global String.match returns whole matches without a groups
      // property, even when the pattern contains named captures.
      if (flags.includes("g")) return [];
    }
    const pattern = staticRegexPatternOf(lowerer, reExpr);
    if (pattern === null) return null;
    return namedCaptureGroupsOfPattern(pattern);
  }

  /** Whether `e` is (a const bound to) a String.match result over a statically
   * global regex: an array of whole matches with no index, input or groups. */
  function isGlobalMatchResult(lowerer: Lowerer, e: ts.Expression): boolean {
    let producer = e;
    while (ts.isParenthesizedExpression(producer) || ts.isNonNullExpression(producer)) producer = producer.expression;
    if (ts.isIdentifier(producer)) {
      const init = constInitializerOf(lowerer, producer);
      return init !== null && isGlobalMatchResult(lowerer, init);
    }
    if (!ts.isCallExpression(producer) || !ts.isPropertyAccessExpression(producer.expression) || producer.expression.name.text !== "match") return false;
    const re = matchProducerRegexOf(lowerer, producer);
    const flags = re === null ? null : staticRegexFlagsOf(lowerer, re);
    return flags !== null && flags.includes("g");
  }

  function staticRegexFlagsOf(lowerer: Lowerer, node: ts.Expression): string | null {
    let expr = node;
    while (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) expr = expr.expression;
    if (ts.isRegularExpressionLiteral(expr)) return expr.text.slice(expr.text.lastIndexOf("/") + 1);
    if (ts.isIdentifier(expr)) {
      const init = constInitializerOf(lowerer, expr);
      return init !== null ? staticRegexFlagsOf(lowerer, init) : null;
    }
    if (ts.isNewExpression(expr) && ts.isIdentifier(expr.expression) &&
        lowerer.isStdlibGlobal(expr.expression, "RegExp")) {
      const flags = expr.arguments?.[1];
      if (!flags) return "";
      if (ts.isStringLiteral(flags) || ts.isNoSubstitutionTemplateLiteral(flags)) return flags.text;
    }
    return null;
  }

/** The regex EXPRESSION whose match produced `e` (see
   * matchResultNamedGroupsOf for the traced shapes). */
  function matchProducerRegexOf(lowerer: Lowerer, e: ts.Expression): ts.Expression | null {
    let expr = e;
    for (;;) {
      if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) {
        expr = expr.expression;
        continue;
      }
      break;
    }
    // The direct producers: re.exec(s) / s.match(re) — the receiver's
    // mapped type pins the STDLIB operation (a regex for exec, a string
    // or its nullable spelling for match — the claim lower-containers
    // makes), so a user method that happens to be named `match` with a
    // regex argument never traces.
    if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression)) {
      const name = expr.expression.name.text;
      const recvT = lowerer.mapTypeOf(lowerer.typeOf(expr.expression.expression));
      if (name === "exec" && expr.arguments.length === 1 && recvT?.kind === "regex") {
        return expr.expression.expression;
      }
      if (name === "match" && expr.arguments.length === 1 &&
          (recvT?.kind === "string" || (recvT !== null && recvT !== undefined && nullableStringType(lowerer, recvT))) &&
          lowerer.mapTypeOf(lowerer.typeOf(expr.arguments[0]!))?.kind === "regex") {
        return expr.arguments[0]!;
      }
    }
    // A matchAll ROW by element access: rows[i] with rows tracing to the
    // drain call — or the direct s.matchAll(re)[i] spelling.
    if (ts.isElementAccessExpression(expr)) {
      return matchAllRegexOf(lowerer, expr.expression);
    }
    if (ts.isIdentifier(expr)) {
      // The for-of binding over a matchAll drain: `for (const m of
      // s.matchAll(re))` (or over a stored const rows).
      const sym = lowerer.resolveValueSymbol(expr);
      const decl = sym ? lowerer.checker.valueDeclarationOf(sym) : undefined;
      if (
        decl !== undefined && ts.isVariableDeclaration(decl) &&
        ts.isVariableDeclarationList(decl.parent) && ts.isForOfStatement(decl.parent.parent)
      ) {
        return matchAllRegexOf(lowerer, decl.parent.parent.expression);
      }
      // A stored const match result: `const m = re.exec(s)`.
      const init = constInitializerOf(lowerer, expr);
      if (init !== null) return matchProducerRegexOf(lowerer, init);
    }
    return null;
  }

/** The regex argument of a (possibly const-stored) `s.matchAll(re)`. */
  function matchAllRegexOf(lowerer: Lowerer, e: ts.Expression): ts.Expression | null {
    let expr = e;
    for (;;) {
      if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) {
        expr = expr.expression;
        continue;
      }
      break;
    }
    if (
      ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) &&
      expr.expression.name.text === "matchAll" && expr.arguments.length === 1 &&
      lowerer.mapTypeOf(lowerer.typeOf(expr.expression.expression))?.kind === "string" &&
      lowerer.mapTypeOf(lowerer.typeOf(expr.arguments[0]!))?.kind === "regex"
    ) {
      return expr.arguments[0]!;
    }
    // The eager-spread spelling: `[...s.matchAll(re)]`.
    if (ts.isArrayLiteralExpression(expr) && expr.elements.length === 1) {
      const only = expr.elements[0]!;
      if (ts.isSpreadElement(only)) return matchAllRegexOf(lowerer, only.expression);
    }
    if (ts.isIdentifier(expr)) {
      const init = constInitializerOf(lowerer, expr);
      if (init !== null) return matchAllRegexOf(lowerer, init);
    }
    return null;
  }

/** `m.index` / `m.input` / `m.groups` on a typed exec/match result (a string[] that is the match-array subtype
   * at run time, or a plain list: a global String.match result): the property when the array carries it, else
   * undefined (the checker's optional spelling). The receiver is evaluated once. */
  function lowerMatchPropRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression, recv: IrExpr): IrExpr {
    return lowerMatchProp(lowerer, expr.name.text, lowerer.mapTypeOf(lowerer.typeOf(expr)), recv, locOf(expr));
  }
  /** The property `name` (index | input | groups) of a typed match array, as `target` (the checker's type of the read). */
  export function lowerMatchProp(lowerer: Lowerer, name: string, target: IrType | null | undefined, recv: IrExpr, loc: SrcLoc): IrExpr {
    const arrT = arrayOf(STRING);
    const held = lowerer.declareHiddenLocal("%matchRecv", arrT);
    const ref = (): IrExpr => ({ kind: "varRef", localId: held.id, type: arrT, loc });
    const call = (method: "matchHasIndex" | "matchIndex" | "matchInput" | "matchHasGroups" | "matchGroups", type: IrType): IrExpr =>
      ({ kind: "regexIntrinsic", method, receiver: ref(), args: [], type, loc });
    let result: IrExpr;
    if (llvmLaneTarget()) {
      // A native page program: the LLVM runtime keeps the match metadata beside the array (scr_regex.c), and its
      // reader answers the property as a checked-dynamic value, undefined when the array has none.
      const read: IrExpr = { kind: "libCall", fn: "regex.resultProp", args: [ref(), { kind: "strLit", value: name, type: STRING, loc }], type: DYN, loc };
      result = target === undefined || target === null || target.kind === "dyn" ? read : lowerer.coerceToExpected(read, target);
    } else if (name === "groups") {
      // The groups object itself: one null-prototype object shared by typed and untyped code (a dyn value).
      const value = call("matchGroups", DYN);
      result = target === undefined || target === null || target.kind === "dyn" ? value : lowerer.coerceToExpected(value, target);
    } else {
      const [has, value]: [IrExpr, IrExpr] = name === "index" ? [call("matchHasIndex", BOOL), call("matchIndex", F64)] : [call("matchHasIndex", BOOL), call("matchInput", STRING)];
      if (target === undefined || target === null) {
        result = value;
      } else if (target.kind === "union") {
        result = { kind: "ternary", cond: has, then: lowerer.coerceToExpected(value, target),
          else_: lowerer.coerceToExpected({ kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, target), type: target, loc };
      } else {
        result = lowerer.coerceToExpected(value, target);
      }
    }
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: recv, loc }], result, type: result.type, loc };
  }

/** `m.groups` on a match result whose producing regex is statically
   * known: the honest slice already HOLDS every named group's value at
   * its capture index, so the groups object is a compile-time record
   * projection — `{ year: m[1], month: m[2] }` — built by one interned
   * helper per (shape, index list, receiver type). Node's exact shape
   * decisions:
   *   - no named groups → `undefined` (the identifier-receiver shapes —
   *     a call receiver would lose its own null trap, so those keep the
   *     member fence);
   *   - a nullable receiver (the JS `s.match(re).groups` idiom) throws
   *     Node's exact TypeError on the unit arms;
   *   - every declared name is a key (nonparticipating groups hold undefined,
   *     exactly the slice elements they project);
   *   - ES2025 duplicate names (distinct alternatives) project the first
   *     participating occurrence, including a participating empty string;
   *   - key order is group declaration order (declaredOrder), Node's own.
   * The record has no prototype — Node's groups object is null-prototype,
   * observable only through util.inspect's "[Object: null prototype]"
   * prefix (the Object.groupBy stance, ledgered). Null when the receiver
   * isn't a match slice or the regex isn't traceable — the caller's
   * member fence (with the groups hint) names the gap. */
  function lowerMatchGroupsRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    if (expr.name.text !== "groups" || expr.questionDotToken !== undefined) return null;
    const loc = locOf(expr);
    const strArr = arrayOf(STRING);
    const recvT = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
    if (!recvT || !isMatchSliceType(lowerer, recvT) || !lowerer.isStdlibMember(expr)) return null;
    const groups = matchResultNamedGroupsOf(lowerer, expr.expression);
    if (groups === null) return null;
    if (groups.length === 0) {
      // Node: a match result of a group-less regex answers undefined —
      // the unit literal, exactly the `undefined` identifier's lowering.
      // Identifier receivers only (evaluation-free): a CALL receiver's
      // exec/match must still run and null-trap, which a folded unit
      // cannot carry — those keep the fence.
      let r: ts.Expression = expr.expression;
      while (ts.isParenthesizedExpression(r) || ts.isNonNullExpression(r)) r = r.expression;
      if (ts.isIdentifier(r) && typeEquals(recvT, strArr)) {
        return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc };
      }
      return null;
    }
    const recv = lowerer.lowerExpr(expr.expression);
    if (!isMatchSliceType(lowerer, recv.type)) return null;
    return lowerGroupsProjection(lowerer, recv, groups, loc);
  }

/** True when the IR type is a string-or-units union — the Dict<string>
   * member spelling (`process.versions.openssl`), match's nullable
   * receiver claim. */
  function nullableStringType(lowerer: Lowerer, t: IrType): boolean {
    if (t.kind !== "union") return false;
    const arms = lowerer.unions.get(t.unionId)?.arms ?? [];
    return arms.some((a) => a.kind === "string") && arms.every((a) => a.kind === "string" || isUnitType(a));
  }

/** True when the IR type is the honest match slice — `string[]`, or a
   * union of it with unit arms only (`string[] | null`). The groups
   * projection's receiver gate, shared with the destructure interception. */
  export function isMatchSliceType(lowerer: Lowerer, t: IrType): boolean {
    if (typeEquals(t, arrayOf(STRING))) return true;
    return t.kind === "union" && matchSliceUnionArms(lowerer, t.unionId) !== null;
  }

/** The union-arm layout of a nullable match slice (`string[] | null`,
   * matchAll's checker spellings with undefined arms included): the
   * string[] arm's tag plus each unit arm's tag and spelling. Null when
   * the union holds anything else. */
  function matchSliceUnionArms(
    lowerer: Lowerer,
    unionId: string,
  ): { arrTag: number; units: { tag: number; unit: "null" | "undefined" }[] } | null {
    const def = lowerer.unions.get(unionId);
    if (!def) return null;
    const strArr = arrayOf(STRING);
    const arrTag = def.arms.findIndex((a) => typeEquals(a, strArr));
    if (arrTag < 0) return null;
    const units: { tag: number; unit: "null" | "undefined" }[] = [];
    for (let i = 0; i < def.arms.length; i++) {
      if (i === arrTag) continue;
      const a = def.arms[i]!;
      if (!isUnitType(a)) return null;
      units.push({ tag: i, unit: a.kind === "nullT" ? "null" : "undefined" });
    }
    return { arrTag, units };
  }

/** The groups-record projection holds string | undefined values, including
   * an own overflow entry for every nonparticipating capture. One lifted helper per
   * (index list, receiver representation) builds it; see
   * lowerMatchGroupsRead for the semantics the body encodes. */
  export function lowerGroupsProjection(
    lowerer: Lowerer,
    recv: IrExpr,
    groups: { name: string; index: number }[],
    loc: SrcLoc,
  ): IrExpr {
    // Name → its capture indices, in declaration order (duplicates keep
    // every occurrence — the projection picks the participating one).
    const order: string[] = [];
    const indicesByName = new Map<string, number[]>();
    for (const g of groups) {
      const got = indicesByName.get(g.name);
      if (got) {
        got.push(g.index);
      } else {
        indicesByName.set(g.name, [g.index]);
        order.push(g.name);
      }
    }
    const valueType = arrayValueType(lowerer, STRING);
    const shapeId = lowerer.shapes.intern([], false, valueType);
    const recordT: IrType = { kind: "record", shapeId };
    const recvKey = recv.type.kind === "union" ? recv.type.unionId : "arr";
    const key = `regexgroups:${shapeId}:${groups.map((g) => `${g.name}=${g.index}`).join(",")}:${recvKey}`;
    let helper = lowerer.widthHelpers.get(key);
    if (!helper) {
      helper = keyedHelperName(lowerer, "%regex.groups", key);
      lowerer.widthHelpers.set(key, helper);
      const body: IrStmt[] = [];
      const locals: IrLocal[] = [{ id: "m.0", name: "m", type: recv.type, mutable: true }];
      let mRef: IrExpr = { kind: "varRef", localId: "m.0", type: recv.type, loc };
      if (recv.type.kind === "union") {
        // Node's exact TypeError per unit arm, then the checked narrow.
        const arms = matchSliceUnionArms(lowerer, recv.type.unionId)!;
        for (const u of arms.units) {
          body.push({
            kind: "if",
            cond: { kind: "unionIsTag", unionId: recv.type.unionId, tag: u.tag, negated: false, value: mRef, type: BOOL, loc },
            then: [
              {
                kind: "throw",
                value: {
                  kind: "libCall",
                  fn: "error.new",
                  args: [
                    { kind: "strLit", value: `Cannot read properties of ${u.unit} (reading 'groups')`, type: STRING, loc },
                  ],
                  type: { kind: "object", className: "%TypeError" },
                  loc,
                },
                loc,
              },
            ],
            else_: null,
            loc,
          });
        }
        const narrowed: IrExpr = { kind: "unionNarrow", unionId: recv.type.unionId, tag: arms.arrTag, value: mRef, type: arrayOf(STRING), loc };
        locals.push({ id: "arr.0", name: "arr", type: arrayOf(STRING), mutable: false });
        body.push({ kind: "varDecl", localId: "arr.0", init: narrowed, loc });
        mRef = { kind: "varRef", localId: "arr.0", type: arrayOf(STRING), loc };
      }

      const elem = (index: number): IrExpr => arrayValueRead(lowerer, mRef, numLit(index, loc), STRING, loc);
      const values = new Map<string, IrExpr>();
      order.forEach((name, i) => {
        const idxs = indicesByName.get(name)!;
        if (idxs.length === 1) {
          values.set(name, elem(idxs[0]!));
          return;
        }
        // Duplicates: the first participating occurrence. Empty strings
        // participate; undefined means this alternative did not match.
        const id = `g${i}.0`;
        locals.push({ id, name: `g${i}`, type: valueType, mutable: true });
        body.push({ kind: "varDecl", localId: id, init: elem(idxs[0]!), loc });
        const gRef: IrExpr = { kind: "varRef", localId: id, type: valueType, loc };
        for (const idx of idxs.slice(1)) {
          body.push({
            kind: "if",
            cond: { kind: "unionIsTag", unionId: valueType.kind === "union" ? valueType.unionId : "", tag: valueType.kind === "union" ? lowerer.armTag(valueType.unionId, UNDEFINED_T) : -1, negated: false, value: gRef, type: BOOL, loc },
            then: [{ kind: "assign", localId: id, value: elem(idx), loc }],
            else_: null,
            loc,
          });
        }
        values.set(name, gRef);
      });
      body.push({
        kind: "return",
        value: {
          kind: "recordLit",
          fields: order.map((name) => ({ name, value: values.get(name)!, overflow: true as const })),
          type: recordT,
          loc,
        },
        loc,
      });
      lowerer.liftedFns.push({
        name: helper,
        params: [{ localId: "m.0", name: "m", type: recv.type }],
        returnType: recordT,
        locals,
        body,
        loc,
      });
    }
    return { kind: "call", callee: helper, args: [recv], type: recordT, loc };
  }

/** Field reads use the shared FieldTarget union. Native method reads select
 * an interned unbound callable; invocation supplies its receiver separately. */
  export function lowerFieldRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
    // A checked receiver already owns its property table. An ambient
    // generic method signature must not divert its value into native
    // object-literal specialization (Array.prototype.map is one example).
    if (ts.isIdentifier(expr.expression)) {
      const stored = lowerer.peekLocal(expr.expression) ?? lowerer.globalOf(expr.expression);
      if (stored?.type.kind === "dyn") {
        const value = lowerer.lowerExpr(expr.expression);
        if (value.type.kind === "dyn") return {
          kind: "dynKeyGet", value,
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) },
          ...(expr.questionDotToken || hasOptionalChainGuard(expr.expression) ? { optional: true as const } : {}), type: DYN, loc: locOf(expr),
        };
      }
    }
    const target = lowerer.fieldTarget(expr);
    if (target) return lowerer.fieldGetExpr(target, locOf(expr), expr);
    if (expr.questionDotToken) return null;
    let receiverIr = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
    // The readonly-tuple Array.isArray narrow has no directly mappable
    // checker type (`Result & any[]`), but maybeNarrow extracted the tuple
    // record behind it. Route tuple properties such as `.length` from that
    // lowered value, the element-access bridge's twin.
    const checkerArray = lowerer.checkerArrayValue(expr.expression);
    if (checkerArray?.type.kind === "record") receiverIr = checkerArray.type;
    if (
      receiverIr?.kind === "object" &&
      (lowerer.findMethodOn(lowerer.classes.get(receiverIr.className) ?? null, expr.name.text) ||
        findGenericMethodOn(lowerer, lowerer.classes.get(receiverIr.className) ?? null, expr.name.text))
    ) {
      const info = lowerer.classes.get(receiverIr.className);
      if (info) {
        const value = lowerClassMethodValue(lowerer, expr, info);
        return value && checkedMethodValue(lowerer, value, lowerer.mapTypeOf(lowerer.typeOf(expr)));
      }
    }
    // An object-literal GENERIC method as a VALUE (`o.m` — the member is
    // excluded from the record shape): the pinned-value rule verbatim when
    // the receiver is the defining literal's own const binding (the value
    // is the pinned instance's closure — no `this` exists); anything else
    // fences by name inside the helpers.
    {
      const propSym = lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression), expr.name.text);
      if (
        receiverIr?.kind !== "object" && propSym &&
        isGenericCallableMemberType(lowerer.checker.getTypeOfSymbol(propSym), lowerer.checker) &&
        // CLASS members keep the class-path fences (a poisoned class's own
        // diagnostics, the bound-method fence above).
        !lowerer.checker.declarationsOf(propSym).some(
          (d) => d.parent !== undefined && (ts.isClassDeclaration(d.parent) || ts.isClassExpression(d.parent)),
        )
      ) {
        const found = objLitGenericFnNodeOf(lowerer, propSym);
        if (!found) {
          lowerer.unsupported(
            "SC1090",
            expr,
            `the generic method '${expr.name.text}' as a value with no defining object literal (only methods declared with a body in an object literal compile)`,
          );
        }
        requireObjLitGenericReceiver(lowerer, expr, expr.expression, found.literal, expr.name.text);
        return lowerer.lowerGenericFnValue(expr, objLitGenericFnInfoOf(lowerer, expr, expr.name.text, found));
      }
    }
    // Dot access to an UNDECLARED key of an index-signature shape
    // (`bag.count` on `Record<string, number>`): tsc allows it without
    // noPropertyAccessFromIndexSignature, but the bracket spelling is the
    // canonical index-signature form here — point at it.
    if (receiverIr?.kind === "record") {
      const shape = lowerer.shapes.get(receiverIr.shapeId);
      if (shape?.indexValue && !shape.fields.some((f) => f.name === expr.name.text)) {
        const actual = tryLowerExpression(lowerer, expr.expression);
        if (actual?.type.kind === "dyn") return { kind: "dynKeyGet", value: actual,
          key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) }, type: DYN, loc: locOf(expr) };
        if (actual?.type.kind === "record") {
          const field = lowerer.shapes.get(actual.type.shapeId)?.fields.find((field) => field.name === expr.name.text);
          if (field) return { kind: "recordGet", obj: actual, shapeId: actual.type.shapeId, field: field.name, type: field.type, loc: locOf(expr) };
          // A property the checker declares, kept as an entry: a literal with a key known at run time is a dictionary
          // (type-mapper.ts runtimeKeyedLiteral).
          const held = lowerer.shapes.get(actual.type.shapeId)?.indexValue;
          if (held && lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression), expr.name.text)) {
            return lowerer.maybeNarrow({ kind: "recordKeyGet", obj: actual, shapeId: actual.type.shapeId, overflowOnly: true, type: held, loc: locOf(expr),
              key: { kind: "strLit", value: expr.name.text, type: STRING, loc: locOf(expr.name) } }, expr);
          }
        }
        lowerer.unsupported(
          "SC1090",
          expr,
          `dot access to index-signature keys (spell it r["${expr.name.text}"] — brackets are the index-signature form)`,
        );
      }
    }
    // `t.length` on a tuple: the arity CONSTANT (tuples are fixed-shape —
    // the checker types it as the literal arity too). Folding discards the
    // receiver's evaluation, so only side-effect-free receivers fold;
    // anything else (a call result) is evaluated first, by the caller.
    if (receiverIr?.kind === "record" && expr.name.text === "length") {
      const shape = lowerer.shapes.get(receiverIr.shapeId);
      if (shape?.tuple) {
        let root: ts.Expression = expr.expression;
        while (ts.isPropertyAccessExpression(root)) root = root.expression;
        if (!ts.isIdentifier(root) && root.kind !== ts.SyntaxKind.ThisKeyword) return null;
        return { kind: "numLit", value: shape.fields.length, type: F64, loc: locOf(expr) };
      }
    }
    return null;
  }

/** Shared-field read `r.f` on a UNION receiver: supported exactly when
   * every arm is a record/class possessing the field with ONE shared IR
   * type — the discriminant pattern (`r.kind`, primitive) and the
   * shared-payload pattern (`spec.config` where every ServiceSpec arm
   * carries the same record). Lowers to `unionDisc` (the backend switches
   * on the runtime tag and reads the field from the concrete arm), which
   * composes with existing strEq/bin/switch nodes, so `r.kind === "ok"`
   * and `switch (r.kind)` work without dedicated test nodes. Anything else
   * on a union receiver is rejected specifically (narrow first). */
  /** Whether every arm of a union is a record or class that declares `field` as a plain field of one IR type (no
   * unit arm, no accessor): a read of it over the union is valid whatever arm the value holds. */
  function storedArmsShareField(lowerer: Lowerer, unionId: string, field: string): boolean {
    const arms = lowerer.unions.get(unionId)?.arms;
    if (!arms || arms.length === 0) return false;
    let shared: IrType | null = null;
    for (const arm of arms) {
      let type: IrType | undefined;
      if (arm.kind === "record") type = lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === field)?.type;
      else if (arm.kind === "object") {
        const info = lowerer.classes.get(arm.className);
        if (!info || lowerer.findMethodOn(info, `get:${field}`)) return false;
        type = info.fields.get(field);
      }
      if (type === undefined) return false;
      if (shared === null) shared = type;
      else if (!typeEquals(shared, type)) return false;
    }
    return true;
  }

  export function lowerUnionProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression | ts.ElementAccessExpression, fieldOverride?: string): IrExpr | null {
    const fieldName = fieldOverride ?? (expr as ts.PropertyAccessExpression).name.text;
    if (lowerer.chainBlocked(expr)) return null;
    const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
    if (receiverIr?.kind !== "union") return null;
    // Lower the receiver first: its runtime value can still carry the full
    // binding union even when the checker has removed several variants.
    let value = lowerer.lowerExpr(expr.expression);
    // A guard can remove several variants without selecting one record.
    // Materialize that sub-union before looking for common fields; arms
    // ruled out by the guard must not veto a field shared by the survivors.
    // A field every stored arm declares with one type reads over the stored union as it is: the checker's narrowing
    // can rest on a claim the value never passed (the else branch of an inexact type predicate, `if (isSpecial(v))
    // ... else v.kind`, still receives the arm the predicate named), and the retag would trap a value Node reads
    // (after upstream 8e63080b60).
    if (value.type.kind === "union" && !typeEquals(value.type, receiverIr) && !storedArmsShareField(lowerer, value.type.unionId, fieldName)) {
      const helper = lowerer.narrowedRetagHelper(expr.expression, value.type.unionId, receiverIr.unionId, locOf(expr));
      if (helper) value = { kind: "call", callee: helper, args: [value], type: receiverIr, loc: locOf(expr) };
    }
    // A checker-union receiver whose VALUE lowered to a plain RECORD (the
    // merged-signature fiction — `runner(cmd, args)` where runner joined
    // a structural runner type with spawnSync's, and the local adopted
    // the record arm): read the record field directly, the dyn-receiver
    // fallback's discipline.
    // A checker-union receiver whose VALUE lowered checked-dynamic (a
    // never-tainted JS chain — `cmd[1].length` on `const cmd = ['pwd',
    // []]`, where the element read stayed a dyn node): read through the
    // dyn keyed read like the unmappable-receiver path below the chain.
    if (value.type.kind === "dyn") {
      const key: IrExpr = { kind: "strLit", value: fieldName, type: STRING, loc: locOf(expr) };
      return { kind: "dynKeyGet", key, value, type: DYN, loc: locOf(expr) };
    }
    if (value.type.kind === "record") {
      const shape = lowerer.shapes.get(value.type.shapeId);
      const f = shape?.fields.find((x) => x.name === fieldName);
      if (f) {
        return {
          kind: "recordGet",
          obj: value,
          shapeId: value.type.shapeId,
          field: f.name,
          type: f.type,
          loc: locOf(expr),
        };
      }
      return null;
    }
    // An island part absorbs the union (`ViteHotContext | undefined`): the
    // receiver is an island value, so the member read is an island read.
    if (value.type.kind === "jsval") {
      return { kind: "jsOp", op: "getProp", name: fieldName, args: [value], type: JSVAL, loc: locOf(expr) };
    }
    // A checker union whose value is held as ONE class (an interface
    // collapsed to its implementing class, a binding whose storage already
    // narrowed): read the member from that class.
    if (value.type.kind === "object") {
      const className = value.type.className;
      const info = lowerer.classes.get(className);
      const field = fieldName;
      const getter = info ? lowerer.findMethodOn(info, `get:${field}`) : null;
      const fieldType = info?.fields.get(field);
      if (getter) return lowerer.accessorCall(className, `get:${field}`, value, [], getter.sig.ret, locOf(expr));
      if (fieldType !== undefined) return { kind: "fieldGet", obj: value, className, field, type: fieldType, loc: locOf(expr) };
      return null;
    }
    // A typed-array union (ArrayBufferView) whose value is held as one kind.
    if (value.type.kind === "bytes") {
      const field = fieldName;
      if (field === "length" || field === "byteLength" || field === "byteOffset") {
        return { kind: "bytesIntrinsic", method: field, receiver: value, args: [], type: F64, loc: locOf(expr) };
      }
      if (field === "buffer") return { kind: "bytesIntrinsic", method: "buffer", receiver: value, args: [], type: DYN, loc: locOf(expr) };
      return null;
    }
    if (value.type.kind !== "union") {
      throw new InternalCompilerError(`lowerer bug: union-typed receiver lowered to a non-union (${value.type.kind}: ${expr.getText().slice(0, 60)} in ${expr.getSourceFile().fileName.split("/").slice(-2).join("/")})`);
    }
    const def = lowerer.unions.get(value.type.unionId);
    if (!def) throw new InternalCompilerError(`lowerer bug: unknown union ${value.type.unionId}`);
    const field = fieldName;
    if (field === "length") {
      const presentArms = def.arms.filter((arm) => !isUnitType(arm));
      const present = presentArms.length === 1 ? presentArms[0]! : null;
      if (present?.kind === "string" || present?.kind === "array") {
        const receiver = lowerer.runtimeOptionalPropertyReceiver(
          expr.expression,
          value,
          present,
          field,
        );
        if (receiver !== null) {
          return present.kind === "string"
            ? { kind: "strIntrinsic", method: "length", receiver, args: [], type: F64, loc: locOf(expr) }
            : { kind: "arrIntrinsic", method: "length", receiver, args: [], type: F64, loc: locOf(expr) };
        }
      }
    }
    const nonUnitArms = def.arms.filter((arm) => !isUnitType(arm));
    if (nonUnitArms.length === 1 && nonUnitArms[0]?.kind === "object") {
      const objectType = nonUnitArms[0];
      const fieldType = lowerer.classes.get(objectType.className)?.fields.get(field);
      if (fieldType !== undefined) {
        let receiver = lowerer.runtimeOptionalPropertyReceiver(
          expr.expression,
          value,
          objectType,
          field,
        );
        if (receiver === null) {
          const helper = lowerer.narrowedArmHelper(value.type.unionId, objectType, locOf(expr.expression));
          if (helper !== null) receiver = { kind: "call", callee: helper, args: [value], type: objectType, loc: locOf(expr.expression) };
        }
        if (receiver !== null) {
          return { kind: "fieldGet", obj: receiver, className: objectType.className, field, type: fieldType, loc: locOf(expr) };
        }
      }
    }
    // BYTES_PER_ELEMENT over a union of typed arrays (`Float32Array |
    // Float64Array`): each arm's element size, chosen by tag.
    if (field === "BYTES_PER_ELEMENT") {
      const arms = lowerer.unions.get(value.type.unionId)?.arms ?? [];
      if (arms.length > 0 && arms.every((arm) => arm.kind === "bytes")) {
        const unionId = value.type.unionId;
        const held = lowerer.declareHiddenLocal("%bytesUnion", value.type);
        const ref = (): IrExpr => varRef(held.id, value.type, locOf(expr));
        const size = (arm: IrType): IrExpr => ({ kind: "numLit", value: FORK_BYTES_ELEMENT_SIZE[(arm as IrType & { kind: "bytes" }).elem], type: F64, loc: locOf(expr) });
        let chain: IrExpr = size(arms[arms.length - 1]!);
        for (let tag = arms.length - 2; tag >= 0; tag--) {
          chain = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc: locOf(expr) }, then: size(arms[tag]!), else_: chain, type: F64, loc: locOf(expr) };
        }
        return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: value, loc: locOf(expr) }], result: chain, type: F64, loc: locOf(expr) };
      }
    }
    // `ArrayLike<number>` / `ArrayBufferView` (unions of number[] and typed
    // arrays): length, and a typed array's byteLength/byteOffset/buffer, per arm.
    {
      const arms = arrayLikeArms(lowerer, value.type.unionId);
      const viewField = field === "byteLength" || field === "byteOffset" || field === "buffer";
      if (arms && (field === "length" || (viewField && arms.every((arm) => arm.kind === "bytes")))) {
        const op = field as "length" | "byteLength" | "byteOffset" | "buffer";
        if (op === "buffer") fenceEngineDynBuffer(lowerer, expr);
        return { kind: "call", callee: arrayLikeHelper(lowerer, value.type.unionId, op, locOf(expr)), args: [value], type: op === "buffer" ? DYN : F64, loc: locOf(expr) };
      }
    }
    let common: IrType | null = null;
    for (const arm of def.arms) {
      let ft: IrType | undefined;
      if (arm.kind === "record") {
        ft = lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === field)?.type;
      } else if (arm.kind === "object") {
        ft = lowerer.classes.get(arm.className)?.fields.get(field);
      }
      if (!ft || ft.kind === "void" || isUnitType(ft) || (common && !typeEquals(common, ft))) {
        common = null;
        break;
      }
      common = ft;
    }
    if (common) {
      return {
        kind: "unionDisc",
        unionId: value.type.unionId,
        field,
        value,
        type: common,
        loc: locOf(expr),
      };
    }
    // Some class arm answers through an accessor (`get x()` over `_x`, an
    // entity's computed `visualCenterY`): read each arm its own way.
    const perArm = unionMemberRead(lowerer, value, field, locOf(expr), lowerer.mapTypeOf(lowerer.typeOf(expr)));
    if (perArm) return perArm;
    // A flow-narrowed read (`if (m.ring) m.ring.decay`) whose arms answer at
    // the property's DECLARED type (an arm leaving the optional field out
    // reads undefined): join there, then narrow as the checker did.
    {
      const symbol = lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression), field);
      const declared = symbol ? lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(symbol)) : null;
      const wide = declared ? unionMemberRead(lowerer, value, field, locOf(expr), declared) : null;
      if (wide) return lowerer.maybeNarrow(wide, expr);
    }
    // The arms answer DIFFERENT types (or through index signatures / unit
    // arms): the JOIN path — `env.PORTLESS_PORT` on `ProcessEnv |
    // Record<string, string>`, the tail read of `loaded?.config.script`.
    const key: IrExpr = { kind: "strLit", value: field, type: STRING, loc: locOf(expr) };
    const keyed = lowerUnionKeyedRead(lowerer, expr, value.type.unionId, value, key, field);
    if (keyed) return keyed;
    // JavaScript overloads commonly inspect a class brand on a scalar-or-
    // instance argument (e.g. Matrix4.makeTranslation). Preserve primitive
    // missing-property semantics and dispatch class data through its native
    // capsule instead of demanding a field shared by every union arm.
    if (isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(value.type)) {
      return { kind: "dynKeyGet", value: lowerer.coerceToExpected(value, DYN), key,
        ...(hasOptionalChainGuard(expr.expression) ? { optional: true as const } : {}), type: DYN, loc: locOf(expr) };
    }
    lowerer.unsupported(
      "SC1090",
      expr,
      `reading '${field}' on a union-typed value (every arm must be an object/record ` +
        `with a same-typed field '${field}'; ` +
        `${NARROW_FIRST})`,
    );
  }

/** A probe cast, `(x as { f?: T }).f` or a view `(x as unknown as { f: T }).f`:
 * the cast is erased, so the receiver is x's own union value, and the field
 * the view names is read per arm at the view's declared type: an arm that
 * holds f reads it; for an optional view field an arm that leaves it out
 * reads undefined (JS's missing property), for a required one every arm
 * must hold it (null otherwise). */
function probeCastRead(lowerer: Lowerer, expr: ts.PropertyAccessExpression, receiver: IrExpr): IrExpr | null {
  let inner: ts.Expression = expr.expression;
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
  if (!ts.isAssertionExpression(inner)) return null;
  if (receiver.type.kind !== "union") return null;
  const symbol = lowerer.checker.getPropertyOfType(lowerer.typeOf(expr.expression), expr.name.text);
  if (!symbol) return null;
  const declared = lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(symbol));
  if (!declared) return null;
  // The operand under the casts, as the checker narrowed it (a guard may
  // have removed null): retag the stored union to those arms first.
  let operand: ts.Expression = inner;
  while (ts.isAssertionExpression(operand) || ts.isParenthesizedExpression(operand)) operand = operand.expression;
  const narrowed = lowerer.mapTypeOf(lowerer.typeOf(operand));
  let value = receiver;
  if (narrowed?.kind === "union" && !typeEquals(narrowed, receiver.type)) {
    const helper = lowerer.narrowedRetagHelper(operand, receiver.type.unionId, narrowed.unionId, locOf(expr));
    if (helper) value = { kind: "call", callee: helper, args: [receiver], type: narrowed, loc: locOf(expr) };
  }
  const read = unionMemberRead(lowerer, value, expr.name.text, locOf(expr), declared);
  return read ? lowerer.maybeNarrow(read, expr) : null;
}

/** `u.field` on a union whose every arm is a record with the field, or a
   * class that holds it as a field or answers it through a getter, all of
   * one IR type: the value is held once and each arm reads its own way
   * (record field, class field, getter call — virtual when a subclass
   * overrides it). Null when an arm cannot answer at that type. */
  /** A checker type that is `any`, `any[]`, or an intersection with an `any[]` part (an `Array.isArray` narrowing): the value's own
   * static type is the better account of it. */
  export function anyTypedReceiver(lowerer: Lowerer, type: ts.Type): boolean {
    if ((type.flags & ts.TypeFlags.Any) !== 0 || (type.flags & ts.TypeFlags.Intersection) !== 0) return true;
    // `any[]`: the guard's own narrowing of a typed array.
    return lowerer.checker.isArrayType(type) && ((lowerer.checker.getTypeArguments(type as ts.TypeReference)[0]?.flags ?? 0) & ts.TypeFlags.Any) !== 0;
  }

  export function unionMemberRead(lowerer: Lowerer, value: IrExpr, field: string, loc: SrcLoc, expected?: IrType | null): IrExpr | null {
    if (value.type.kind !== "union") return null;
    const unionId = value.type.unionId;
    const arms = lowerer.unions.get(unionId)?.arms ?? [];
    // (An untyped slot holds undefined too: the property's declared type can map to dyn.)
    const admitsUndefined = (t: IrType): boolean => t.kind === "undefinedT" || t.kind === "dyn" ||
      t.kind === "union" && (lowerer.unions.get(t.unionId)?.arms.some((arm) => arm.kind === "undefinedT") ?? false);
    let common: IrType | null = null;
    const reads: Array<(armValue: IrExpr) => IrExpr> = [];
    // A nullish arm of the held union (the checker narrowed it away: `if (!x) return; x.f ??= v`) is
    // unreachable for sound code; if it is ever held, the read throws like `null.f` does.
    const unitRead = { type: null as IrType | null };
    for (const arm of arms) {
      if (arm.kind === "nullT" || arm.kind === "undefinedT") {
        const what = arm.kind === "nullT" ? "null" : "undefined";
        reads.push(() => nodeThrowExpr(1, "", `Cannot read properties of ${what} (reading '${field}')`, unitRead.type!, loc));
        continue;
      }
      let type: IrType | undefined;
      let read: ((armValue: IrExpr) => IrExpr) | undefined;
      if (arm.kind === "record") {
        const f = lowerer.shapes.get(arm.shapeId)?.fields.find((x) => x.name === field);
        const getSlot = f ? undefined : lowerer.shapes.get(arm.shapeId)?.fields.find((x) => x.name === `%get:${field}`)?.type;
        if (f) {
          type = f.type;
          read = (obj) => ({ kind: "recordGet", obj, shapeId: arm.shapeId, field, type: f.type, loc });
        } else if (getSlot?.kind === "func") {
          // An accessor-bearing literal arm: the read calls its getter.
          type = getSlot.ret;
          read = (obj) => ({ kind: "callValue", callee: { kind: "recordGet", obj, shapeId: arm.shapeId, field: `%get:${field}`, type: getSlot, loc }, args: [], type: getSlot.ret, loc });
        } else if (expected && admitsUndefined(expected)) {
          // An arm whose own shape leaves out an optional field of the wider
          // type: JS reads undefined there.
          common = expected;
          reads.push(() => ({ kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }));
          continue;
        }
      } else if (arm.kind === "object") {
        const info = lowerer.classes.get(arm.className);
        const fieldType = info?.fields.get(field);
        const getter = info ? lowerer.findMethodOn(info, `get:${field}`) : null;
        if (fieldType !== undefined && !getter) {
          type = fieldType;
          read = (obj) => ({ kind: "fieldGet", obj, className: arm.className, field, type: fieldType, loc });
        } else if (getter) {
          type = getter.sig.ret;
          read = (obj) => lowerer.accessorCall(arm.className, `get:${field}`, obj, [], getter.sig.ret, loc);
        }
      }
      // An arm declaring the field as a unit only (`{ url: string; data?: undefined } | { data: ArrayBuffer }`, a UI renderer's
      // mesh source): its read is that unit, joined at a wider type admitting it.
      if (type && read && isUnitType(type) && expected &&
          (type.kind === "undefinedT" ? admitsUndefined(expected) : expected.kind === "union" && lowerer.armTag(expected.unionId, type) >= 0)) {
        common = expected;
        reads.push(read);
        continue;
      }
      if (!type || !read || type.kind === "void" || isUnitType(type)) return null;
      if (common && !typeEquals(common, type)) {
        // Arms answering different types (an interface's optional field
        // against a class getter's plain one) join at the expression's type.
        if (!expected) return null;
        common = expected;
      } else if (!common) {
        common = type;
      }
      reads.push(read);
    }
    if (!common || reads.length === 0) return null;
    const joinAt = common;
    unitRead.type = joinAt;
    const held = lowerer.declareHiddenLocal("%unionRead", value.type);
    const ref = (): IrExpr => ({ kind: "varRef", localId: held.id, type: value.type, loc });
    let result: IrExpr | null = null;
    for (let tag = arms.length - 1; tag >= 0; tag--) {
      let armRead = reads[tag]!({ kind: "unionNarrow", unionId, tag, value: ref(), type: arms[tag]!, loc });
      if (!typeEquals(armRead.type, joinAt)) armRead = lowerer.coerceToExpected(armRead, joinAt);
      if (!typeEquals(armRead.type, joinAt)) return null;
      result = result === null ? armRead : {
        kind: "ternary",
        cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc },
        then: armRead, else_: result, type: common, loc,
      };
    }
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: value, loc }], result: result!, type: common, loc };
  }

/** The unionDisc generalization: a keyed read on a union receiver whose
   * arms answer DIFFERENT (but joinable) types. Each arm contributes its
   * declared answer — an array element's type (number keys), a declared field's type (literal keys), an
   * index-signature arm's value type (plus its declared fields' types for
   * runtime keys, which reach them through the keyed-read helper), and
   * UNDEFINED for unit arms (reachable only through optional-chain tails,
   * where JS short-circuits to undefined; a unit arm the checker narrowed
   * away is simply unreachable). The result type is the JOIN of those
   * answers; every arm's answer must be the join itself, one of its
   * arms, or a sub-union whose payload representations are unchanged.
   * Array reads retain the ordinary invalid-index trap policy.
   * Returns null when any arm cannot answer — the caller owns the fence
   * message. The caller (the property/element dispatch) maybeNarrows. */
  function lowerUnionKeyedRead(lowerer: Lowerer, expr: ts.Expression,
    unionId: string,
    value: IrExpr,
    key: IrExpr,
    literalField: string | null,): IrExpr | null {
    const def = lowerer.unions.get(unionId);
    if (!def) return null;
    // Pass 1: per-arm declared answers, joined into the result type.
    const joinArms: IrType[] = [];
    const seen = new Set<string>();
    const push = (t: IrType): void => {
      const k = typeKey(t);
      if (!seen.has(k)) {
        seen.add(k);
        joinArms.push(t);
      }
    };
    const pushAnswer = (t: IrType): boolean => {
      if (t.kind === "void") return false;
      if (t.kind === "union") {
        const inner = lowerer.unions.get(t.unionId);
        if (!inner) return false;
        for (const a of inner.arms) push(a);
        return true;
      }
      push(t);
      return true;
    };
    for (const arm of def.arms) {
      if (isUnitType(arm)) {
        push(UNDEFINED_T);
        continue;
      }
      if (key.type.kind === "f64") {
        if (arm.kind !== "array" || !pushAnswer(arm.elem)) return null;
        continue;
      }
      if (arm.kind !== "record") return null;
      const shape = lowerer.shapes.get(arm.shapeId);
      if (!shape || shape.tuple) return null;
      const declared =
        literalField !== null ? shape.fields.find((f) => f.name === literalField)?.type : undefined;
      if (declared) {
        if (!pushAnswer(declared)) return null;
        continue;
      }
      // Runtime keys can reach the declared fields through the keyed-read
      // helper's string switch — every one joins.
      if (literalField === null) {
        for (const f of shape.fields) if (!pushAnswer(f.type)) return null;
      }
      if (!shape.indexValue) {
        if (literalField === null && shape.fields.length > 0) continue;
        return null;
      }
      if (!pushAnswer(shape.indexValue)) return null;
    }
    if (joinArms.length === 0) return null;
    // The join must be a BUILDABLE union: arm kinds the union invariants
    // admit (no dyn/jsval/generator arms; containers only beside unit
    // siblings). The caller owns the diagnostic for a refused join.
    if (
      joinArms.length > 1 &&
      (!unionContainerArmsOk(joinArms) ||
        joinArms.some((a) => a.kind === "dyn" || a.kind === "jsval" || a.kind === "generator" || a.kind === "caught"))
    ) {
      return null;
    }
    sortArms(joinArms);
    const type: IrType =
      joinArms.length === 1 ? joinArms[0]! : { kind: "union", unionId: lowerer.unions.intern(joinArms) };
    // Pass 2: every arm's answer must SURFACE as the join, and index arms
    // must pass the single-record keyed-read constraints (the helper is
    // shared with recordKeyGet, its missing-key policy included).
    const surfaces = (t: IrType): boolean =>
      typeEquals(t, type) || (type.kind === "union" && lowerer.armTag(type.unionId, t) >= 0) ||
      exactUnionWidening(lowerer, t, type);
    for (const arm of def.arms) {
      if (isUnitType(arm)) {
        if (!(type.kind === "union" && lowerer.armTag(type.unionId, UNDEFINED_T) >= 0)) return null;
        continue;
      }
      if (key.type.kind === "f64") {
        if (arm.kind !== "array" || !surfaces(arm.elem)) return null;
        continue;
      }
      if (arm.kind !== "record") return null;
      const shape = lowerer.shapes.get(arm.shapeId);
      if (!shape) return null;
      const declared =
        literalField !== null ? shape.fields.find((f) => f.name === literalField)?.type : undefined;
      if (declared) {
        if (!surfaces(declared)) return null;
        continue;
      }
      const ovfShape: IrRecordShape = literalField !== null && shape.indexValue ? { ...shape, fields: [] } : shape;
      if (!recordKeyResultOk(lowerer, ovfShape, type)) return null;
    }
    return { kind: "unionKeyGet", unionId, key, value, type, loc: locOf(expr) };
  }

/** A structural TypeScript view does not change a nominal object's layout
 * or accessor dispatch. Resolve the property from the represented class;
 * the optional checker view must not turn its getter into a record read. */
function classFieldTarget(
  lowerer: Lowerer,
  receiverNode: ts.Expression,
  receiverType: IrType & { kind: "object" },
  fieldName: string,
  saved?: IrExpr,
): FieldTarget | null {
  const represented = saved ?? lowerer.lowerExpr(receiverNode);
  // `(err as Error).message` over an untyped value (lowerAsExpression): the member is the value's own.
  const assertedError = (): boolean => {
    let node = receiverNode;
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    return tsUntyped() && (ts.isAsExpression(node) || ts.isTypeAssertion(node)) && RUNTIME_ERROR_CLASSES.has(receiverType.className);
  };
  if (represented.type.kind === "dyn" && (isJsSourceFile(receiverNode.getSourceFile()) || assertedError()) && !fieldName.startsWith("#")) {
    return { container: "dynamic", obj: represented, field: fieldName, fieldType: DYN };
  }
  const info = lowerer.classes.get(receiverType.className);
  if (!info) {
    // A receiver typed as a class whose collection deferred: the
    // deferred diagnostics are what explains the miss.
    lowerer.flushDeferredClass(receiverType.className);
    return null;
  }
  const fieldType = info.fields.get(fieldName);
  const lowerObjectReceiver = (): IrExpr => {
    let obj = represented;
    if (obj.type.kind === "union") {
      // A receiver that may hold a missing value (a field assigned an
      // unchecked read): Node's member-read TypeError for the unit arm.
      const present = lowerer.runtimeOptionalPropertyReceiver(receiverNode, obj, receiverType, fieldName);
      if (present) return present;
      const helper = lowerer.narrowedArmHelper(obj.type.unionId, receiverType, locOf(receiverNode));
      obj = helper
        ? { kind: "call", callee: helper, args: [obj], type: receiverType, loc: locOf(receiverNode) }
        : lowerer.maybeNarrow(obj, receiverNode);
    }
    return lowerer.coerceInto(receiverNode, obj, receiverType);
  };
  if (fieldName === "cause" && receiverType.className !== "%DOMException") {
    let root = info;
    while (root.base) root = root.base;
    if (root.def.name === "%Error") {
      return { container: "errorCause", obj: lowerObjectReceiver(), field: "cause", fieldType: DYN };
    }
  }
  if (fieldType) {
    const obj = lowerObjectReceiver();
    if (isJsSourceFile(receiverNode.getSourceFile()) && !fieldName.startsWith("#") &&
        [...lowerer.classes.values()].some((candidate) =>
          lowerer.isSubclassOf(candidate.def.name, receiverType.className) &&
          (candidate.methods.has(`get:${fieldName}`) || candidate.methods.has(`set:${fieldName}`)))) {
      return { container: "dynamic", obj: lowerer.coerceToExpected(obj, DYN), field: fieldName, fieldType: DYN };
    }
    return { container: "class", obj, className: receiverType.className, field: fieldName, fieldType };
  }
  // Accessor property: either half declared anywhere on the chain
  // makes the name an accessor target (fields and accessors share a
  // namespace — tsc rejects mixing them, so the halves agree on kind).
  const getF = lowerer.findMethodOn(info, `get:${fieldName}`);
  const setF = lowerer.findMethodOn(info, `set:${fieldName}`);
  if (getF || setF) {
    const obj = lowerObjectReceiver();
    return {
      container: "accessor",
      obj,
      className: receiverType.className,
      field: fieldName,
      fieldType: getF ? getF.sig.ret : setF!.sig.params[0]!.type,
    };
  }
  if (info.decl && isJsSourceFile(info.decl.getSourceFile())) {
    const property = lowerer.checker.getPropertyOfType(lowerer.checker.getTypeAtLocation(receiverNode), fieldName);
    if (property && lowerer.checker.declarationsOf(property).some((declaration) =>
        ts.isPropertyAccessExpression(declaration) || ts.isBinaryExpression(declaration) || ts.isElementAccessExpression(declaration))) {
      return { container: "dynamic", obj: lowerer.coerceToExpected(lowerObjectReceiver(), DYN), field: fieldName, fieldType: DYN };
    }
  }
  return null;
}

/** A structural assertion can leave the value in its original class
 * representation, including an unchecked array read's undefined arm. Only
 * a single nominal payload has an unambiguous property layout. Validate
 * that payload before dispatching a field or accessor; an absent receiver
 * must never reach the backend as an object pointer. */
function hasClassPayload(lowerer: Lowerer, type: IrType): boolean {
  return type.kind === "object" || type.kind === "union" &&
    (lowerer.unions.get(type.unionId)?.arms.some((arm) => arm.kind === "object") ?? false);
}

/** The per-arm target behind a union receiver (see FieldTarget "union"):
 * every arm must be a record holding the field, or a class whose own target
 * for it (field or accessor) resolves, all at one type. */
function unionFieldTarget(
  lowerer: Lowerer,
  receiverNode: ts.Expression,
  fieldName: string,
  value: IrExpr,
): FieldTarget | null {
  if (value.type.kind !== "union") return null;
  const unionId = value.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  const loc = locOf(receiverNode);
  const probe = (tag: number, payload: IrExpr): FieldTarget | null => {
    const arm = arms[tag]!;
    if (arm.kind === "record") {
      const fields = lowerer.shapes.get(arm.shapeId)?.fields ?? [];
      const f = fields.find((x) => x.name === fieldName);
      if (f) return { container: "record", obj: payload, shapeId: arm.shapeId, field: fieldName, fieldType: f.type };
      // An accessor-bearing literal arm (a getter/setter standing for the
      // interface's data field): its own closures answer.
      const getType = fields.find((x) => x.name === `%get:${fieldName}`)?.type;
      const setType = fields.find((x) => x.name === `%set:${fieldName}`)?.type;
      if (getType?.kind !== "func" && setType?.kind !== "func") return null;
      return {
        container: "recordAccessor", obj: payload, shapeId: arm.shapeId, field: fieldName,
        fieldType: getType?.kind === "func" ? getType.ret : (setType as IrType & { kind: "func" }).params[0]!,
        ...(getType?.kind === "func" ? { getType } : {}),
        ...(setType?.kind === "func" ? { setType } : {}),
      };
    }
    if (arm.kind === "object") return classFieldTarget(lowerer, receiverNode, arm, fieldName, payload);
    return null;
  };
  let fieldType: IrType | null = null;
  for (let tag = 0; tag < arms.length; tag++) {
    const t = probe(tag, { kind: "unionNarrow", unionId, tag, value, type: arms[tag]!, loc });
    if (!t || t.container === "dynamic" || (fieldType && !typeEquals(fieldType, t.fieldType))) return null;
    fieldType = t.fieldType;
  }
  if (!fieldType) return null;
  return { container: "union", obj: value, unionId, field: fieldName, fieldType, armTarget: (tag, payload) => probe(tag, payload)! };
}

/** The write target for `field` on an already-lowered receiver value: a
 * class (field or accessor), a union of records/classes (per arm), or a
 * record field. Null when there is none. */
export function fieldTargetOnValue(lowerer: Lowerer, receiverNode: ts.Expression, value: IrExpr, fieldName: string): FieldTarget | null {
  if (value.type.kind === "object") return classFieldTarget(lowerer, receiverNode, value.type, fieldName, value);
  if (value.type.kind === "union") {
    return representedClassFieldTarget(lowerer, receiverNode, fieldName, value) ??
      unionFieldTarget(lowerer, receiverNode, fieldName, value);
  }
  if (value.type.kind === "record") {
    const f = lowerer.shapes.get(value.type.shapeId)?.fields.find((x) => x.name === fieldName);
    return f ? { container: "record", obj: value, shapeId: value.type.shapeId, field: fieldName, fieldType: f.type } : null;
  }
  return null;
}

function representedClassFieldTarget(
  lowerer: Lowerer,
  receiverNode: ts.Expression,
  fieldName: string,
  value: IrExpr,
): FieldTarget | null {
  const arms = value.type.kind === "union"
    ? lowerer.unions.get(value.type.unionId)?.arms.filter((arm) => !isUnitType(arm))
    : [value.type];
  const objectType = arms?.length === 1 ? arms[0] : null;
  return objectType?.kind === "object"
    ? classFieldTarget(lowerer, receiverNode, objectType, fieldName, value)
    : null;
}

/** Recognizes `obj.field` as an assignable field target: receiver is a
   * known class instance OR a record, and the member is a field or (class
   * receivers) a declared accessor property. Returns the pieces of a
   * fieldSet/recordSet/accessor-call (minus value/kind) or null. */
  export function fieldTarget(lowerer: Lowerer, access: ts.PropertyAccessExpression): FieldTarget | null {
    if (lowerer.cjsLocalModuleBindingOf(access.expression)) return null;
    if (lowerer.chainBlocked(access)) return null;
    if (access.name.text === "stackTraceLimit" && lowerer.isStdlibGlobal(access.expression, "Error")) {
      return { container: "errorStackLimit", obj: { kind: "numLit", value: 0, type: F64, loc: locOf(access) }, field: "stackTraceLimit", fieldType: F64 };
    }
    const stored = ts.isIdentifier(access.expression)
      ? lowerer.peekLocal(access.expression)?.type ?? lowerer.globalOf(access.expression)?.type : undefined;
    let receiverIr = stored?.kind === "record" || stored?.kind === "object" ? stored : lowerer.mapTypeOf(lowerer.typeOf(access.expression));
    // `object instanceof Mesh && object.geometry`: the slot's class is the base, and the member is declared by the
    // subclass the checker narrowed this use to. The receiver's own lowering downcasts the same way (maybeNarrow).
    if (stored?.kind === "object") {
      const base = lowerer.classes.get(stored.className), name = access.name.text;
      if (base && !base.fields.has(name) && !lowerer.findMethodOn(base, `get:${name}`) && !lowerer.findMethodOn(base, `set:${name}`)) {
        const narrowed = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
        if (narrowed?.kind === "object" && lowerer.isSubclassOf(narrowed.className, stored.className)) receiverIr = narrowed;
      }
    }
    if (receiverIr?.kind === "object") {
      return classFieldTarget(lowerer, access.expression, receiverIr, access.name.text);
    }
    if (receiverIr?.kind === "union" && (hasClassPayload(lowerer, receiverIr) ||
        (lowerer.unions.get(receiverIr.unionId)?.arms.every((arm) => arm.kind === "record") ?? false))) {
      let value = lowerer.lowerExpr(access.expression);
      // A receiver the checker narrowed past null/undefined (`fiber!.flags`, `if (f.child !== null) f.child.flags`): the stored
      // value still carries the unit arms; extract the present arm(s) before targeting a field of them.
      if (value.type.kind === "union" && (lowerer.unions.get(value.type.unionId)?.arms.some((arm) => isUnitType(arm)) ?? false) &&
          lowerer.mapTypeOf(lowerer.checker.getNonNullableType(lowerer.typeOf(access.expression)))?.kind === receiverIr.kind) {
        value = lowerer.maybeNarrow(value, access.expression);
        // maybeNarrow follows variables; a narrowed property path (`f.child`) keeps the nullable union: re-tag it to the narrowed one.
        if (value.type.kind === "union" && (lowerer.unions.get(value.type.unionId)?.arms.some((arm) => isUnitType(arm)) ?? false)) {
          const narrowed = lowerer.mapTypeOf(lowerer.checker.getNonNullableType(lowerer.typeOf(access.expression)));
          if (narrowed?.kind === "union" && narrowed.unionId !== value.type.unionId) {
            const helper = lowerer.narrowedRetagHelper(access.expression, value.type.unionId, narrowed.unionId, locOf(access.expression)) ??
              lowerer.checkedRetagHelper(value.type.unionId, narrowed.unionId, locOf(access.expression));
            if (helper) value = { kind: "call", callee: helper, args: [value], type: narrowed, loc: locOf(access.expression) };
          }
        }
      }
      return representedClassFieldTarget(lowerer, access.expression, access.name.text, value) ??
        unionFieldTarget(lowerer, access.expression, access.name.text, value);
    }
    if (receiverIr?.kind === "record") {
      const shape = lowerer.shapes.get(receiverIr.shapeId);
      const fieldType = shape?.fields.find((f) => f.name === access.name.text)?.type;
      if (fieldType) {
        let obj = lowerer.lowerExpr(access.expression);
        const nominal = representedClassFieldTarget(lowerer, access.expression, access.name.text, obj);
        if (nominal) return nominal;
        // A receiver whose value union holds record types the checker's
        // subtype reduction folded into its type (a call of a function with
        // an inferred return type): read through the checker's type,
        // converting the wider arms (upstream 15cc7310ac).
        if (obj.type.kind === "union" && widensReducedRecords(lowerer, receiverIr, obj.type)) {
          const helper = lowerer.widthNarrowHelper(obj.type.unionId, receiverIr, locOf(access.expression));
          if (helper) obj = { kind: "call", callee: helper, args: [obj], type: receiverIr, loc: locOf(access.expression) };
        }
        // A checker-record receiver whose VALUE stayed dyn (the erased
        // all-unknown-fields cast — `(err as { code?: unknown }).code`):
        // decline, and the dyn keyed-read fallback answers.
        if (obj.type.kind === "union" && lowerer.armTag(obj.type.unionId, UNDEFINED_T) >= 0) {
          // A nested property read such as `rows[i].value` has the same
          // unchecked outer array-read issue as tuple indexing. Validate
          // the record arm before fieldGet/recordGet so a missing outer
          // value raises a catchable TypeError rather than reaching the
          // backend with a union receiver.
          const present = lowerer.stripUndefinedArm(obj.type);
          const helper = present.kind === "record"
            ? lowerer.narrowedArmHelper(obj.type.unionId, present, locOf(access.expression))
            : null;
          obj = helper
            ? { kind: "call", callee: helper, args: [obj], type: present, loc: locOf(access.expression) }
            : lowerer.maybeNarrow(obj, access.expression);
        }
        if (obj.type.kind !== "record") return null;
        const actualShape = lowerer.shapes.get(obj.type.shapeId);
        const actualField = actualShape?.fields.find((f) => f.name === access.name.text);
        // The value is the string-keyed record a member keyed by its declaration's type parameter maps to (the
        // checker's literal-keyed `Record<"speed" | "strength", V>` describes it field by field): the key's overflow read.
        if (!actualField && actualShape?.indexValue && !actualShape.tuple) {
          return { container: "recordOvf", obj, shapeId: obj.type.shapeId, field: access.name.text, fieldType: actualShape.indexValue };
        }
        // A key the value's shape does not have, which the checker added (`"k" in v` narrows `v` to
        // `V & Record<"k", unknown>`). Native dyn answers that `in` from the record's source keys (a record built from
        // untyped data keeps its undeclared keys), so the read takes the same dynamic view and does not read a slot that
        // does not exist.
        if (!actualField && actualShape && !actualShape.tuple && nativeDyn()) {
          return { container: "dynamic", obj: lowerer.coerceToExpected(obj, DYN), field: access.name.text, fieldType: DYN };
        }
        return {
          container: "record",
          obj,
          shapeId: obj.type.shapeId,
          field: access.name.text,
          fieldType: actualField?.type ?? fieldType,
        };
      }
      // A RECORD accessor property: either slot present makes the name an
      // accessor target (get/set share the property namespace — tsc
      // rejects mixing an accessor with a data property, so the halves
      // agree). Reads dispatch the %get: closure, writes the %set: one.
      {
        const getSlot = shape?.fields.find((f) => f.name === `%get:${access.name.text}`)?.type;
        const setSlot = shape?.fields.find((f) => f.name === `%set:${access.name.text}`)?.type;
        if (getSlot?.kind === "func" || setSlot?.kind === "func") {
          const obj = lowerer.lowerExpr(access.expression);
          if (obj.type.kind !== "record") return null; // dyn-valued receiver: the keyed fallback answers
          const getType = getSlot?.kind === "func" ? getSlot : undefined;
          const setType = setSlot?.kind === "func" ? setSlot : undefined;
          return {
            container: "recordAccessor",
            obj,
            shapeId: receiverIr.shapeId,
            field: access.name.text,
            fieldType: getType ? getType.ret : setType!.params[0]!,
            ...(getType ? { getType } : {}),
            ...(setType ? { setType } : {}),
          };
        }
      }
      // Dot access to an UNDECLARED key of an index-signature shape: tsc
      // types it through the signature — the access resolves to NO property
      // symbol (mapped types like Record<string, T>) or to the signature's
      // own `__index` symbol (interface-declared signatures). A real member
      // symbol means a lib member like `toString` — not an index access;
      // those keep their fences below. It IS the bracket access in dot
      // spelling — the same overflow path.
      const nameSym = lowerer.checker.getSymbolAtLocation(access.name);
      if (shape?.indexValue && !shape.tuple) {
        // A member the shape CANONICALIZATION dropped into the overflow
        // (the header family: @types declares `host?: string` on
        // IncomingHttpHeaders while the canonical shape is a pure index
        // record) is the bracket access in dot spelling too: a PROPERTY
        // declaration whose own type fits within the index value. METHOD
        // members (`toString` — the lib's inherited surface) keep their
        // fences: JS finds the prototype function, never an overflow miss.
        const canonicalized = (): boolean => {
          if (!nameSym) return false;
          const nameDecls = lowerer.checker.declarationsOf(nameSym);
          if (!nameDecls.length) return false;
          if (!nameDecls.every((d) => ts.isPropertySignature(d))) return false;
          const declared = lowerer.mapTypeOf(lowerer.typeOf(access));
          if (!declared) return false;
          const iv = shape.indexValue!;
          if (typeEquals(declared, iv)) return true;
          if (iv.kind !== "union") return false;
          const ivArms = lowerer.unions.get(iv.unionId)?.arms;
          if (!ivArms) return false;
          const declaredArms =
            declared.kind === "union" ? (lowerer.unions.get(declared.unionId)?.arms ?? [declared]) : [declared];
          return declaredArms.every((a) => ivArms.some((b) => typeEquals(a, b)));
        };
        if (!nameSym || nameSym.name === ts.InternalSymbolName.Index || canonicalized()) {
          let obj = lowerer.lowerExpr(access.expression);
          if (obj.type.kind === "union" && lowerer.armTag(obj.type.unionId, UNDEFINED_T) >= 0) {
            const present = lowerer.stripUndefinedArm(obj.type);
            obj = present.kind === "record" ? lowerer.runtimeOptionalPropertyReceiver(access.expression, obj, present, access.name.text) ?? obj : lowerer.maybeNarrow(obj, access.expression);
          }
          if (obj.type.kind !== "record") return null;
          const actualShape = lowerer.shapes.get(obj.type.shapeId);
          if (!actualShape?.indexValue) return null;
          return { container: "recordOvf", obj, shapeId: obj.type.shapeId, field: access.name.text, fieldType: actualShape.indexValue };
        }
      }
      return null;
    }
    return null;
  }

/** A STATICALLY-RESOLVABLE unique-symbol key: an identifier whose value
   * resolves (imports included) to a module-level `const k = Symbol(...)`
   * with no description or a literal one. tsc types such a const `unique
   * symbol` — a compile-time identity — so a `this[k]` member is an
   * ordinary hidden field of the static layout, named in Node's inspect
   * spelling (`Symbol(limit)`). Everything else is null and keeps the
   * symbol fences: `symbol`-typed parameters and locals (identity known
   * only at runtime), `Symbol.for(...)` consts (two distinct consts can
   * alias ONE runtime symbol through the global registry — tsc still
   * types them as distinct unique symbols, so static slots would split
   * what JS shares), and computed descriptions (the field name below
   * must BE Node's, for inspect). */
  export function uniqueSymbolKeyOf(lowerer: Lowerer, key: ts.Expression): { sym: ts.Symbol; fieldName: string } | null {
    if (!ts.isIdentifier(key)) return null;
    const t = lowerer.typeOf(key);
    // tsgo WIDENS a unique-symbol const's type to plain `symbol` through a
    // CJS require alias (5.9.3 kept `unique symbol` — the finding-5
    // family), so plain symbol passes this early filter too: every
    // correctness-bearing check is the DECLARATION-shape battery below
    // (module-level const initialized by a literal-description Symbol()),
    // which a runtime-identity symbol value can never satisfy.
    if (!(t.flags & (ts.TypeFlags.UniqueESSymbol | ts.TypeFlags.ESSymbol))) return null;
    const sym = lowerer.resolveValueSymbol(key);
    const decl = sym ? lowerer.checker.valueDeclarationOf(sym) : undefined;
    if (!sym || !decl || !ts.isVariableDeclaration(decl)) return null;
    if (!(ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const)) return null;
    // Module level only: a unique-symbol const inside a FUNCTION is a
    // fresh runtime identity per call — one static slot would conflate
    // what JS keeps distinct.
    if (!ts.isVariableStatement(decl.parent?.parent) || !ts.isSourceFile(decl.parent?.parent?.parent)) return null;
    const init = decl.initializer;
    if (!init || !ts.isCallExpression(init) || init.questionDotToken) return null;
    if (!ts.isIdentifier(init.expression) || init.expression.text !== "Symbol") return null;
    if (!lowerer.isStdlibSymbol(lowerer.checker.getSymbolAtLocation(init.expression))) return null;
    const arg = init.arguments.length === 0 ? null : init.arguments.length === 1 ? init.arguments[0]! : undefined;
    if (arg === undefined) return null;
    if (arg !== null && !ts.isStringLiteral(arg) && !ts.isNoSubstitutionTemplateLiteral(arg)) return null;
    // Symbol() and Symbol('') both print `Symbol()` — Node's toString.
    return { sym, fieldName: `Symbol(${arg?.text ?? ""})` };
  }

/** The declared symbol-keyed field (class name / layout field / type)
   * `expr` resolves to, WITHOUT lowering the receiver — the routing test
   * for the wiring sites (statement dispatch must not emit anything when
   * it declines). Null off class receivers, for non-static keys, and for
   * keys no class on the chain declares. */
  export function symbolFieldInfo(lowerer: Lowerer, expr: ts.ElementAccessExpression,): { className: string; field: string; fieldType: IrType } | null {
    if (lowerer.chainBlocked(expr)) return null;
    const receiverIr = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
    if (receiverIr?.kind !== "object") return null;
    const info = lowerer.classes.get(receiverIr.className);
    if (!info) {
      lowerer.flushDeferredClass(receiverIr.className);
      return null;
    }
    const key = classSymbolKeyOf(lowerer, expr.argumentExpression);
    if (!key) return null;
    const field = info.symbolFields?.get(key.identity);
    if (field === undefined) return null;
    const fieldType = info.fields.get(field);
    if (!fieldType) return null;
    return { className: receiverIr.className, field, fieldType };
  }

/** `obj[k]` as an assignable field target — the symbol-keyed twin of
   * fieldTarget's class branch (the receiver lowers here, exactly once). */
  function symbolFieldTarget(lowerer: Lowerer, expr: ts.ElementAccessExpression): FieldTarget | null {
    const info = symbolFieldInfo(lowerer, expr);
    if (!info) return null;
    const obj = lowerer.lowerExpr(expr.expression);
    return { container: "class", obj, className: info.className, field: info.field, fieldType: info.fieldType };
  }

/** The read expression for a field target (fieldGet / recordGet /
   * getter call). `blame` locates the rejection of a setter-only read —
   * tsc-clean (the property types as the setter's param), but Node yields
   * undefined, which these property types cannot represent. */
  export function fieldGetExpr(lowerer: Lowerer, target: FieldTarget, loc: SrcLoc, blame: ts.Node): IrExpr {
    if (target.container === "union") {
      const arms = lowerer.unions.get(target.unionId)?.arms ?? [];
      const held = lowerer.declareHiddenLocal("%unionRead", target.obj.type);
      const ref = (): IrExpr => varRef(held.id, target.obj.type, loc);
      let result: IrExpr | null = null;
      const reads: IrExpr[] = [];
      for (let tag = arms.length - 1; tag >= 0; tag--) {
        const payload: IrExpr = { kind: "unionNarrow", unionId: target.unionId, tag, value: ref(), type: arms[tag]!, loc };
        reads.push(fieldGetExpr(lowerer, target.armTarget(tag, payload), loc, blame));
      }
      // The arms' reads agree on one type (an exposed or deferred slot reads its checked declared type on every arm).
      const readType = reads.every((r) => typeEquals(r.type, reads[0]!.type)) ? reads[0]!.type : target.fieldType;
      reads.forEach((read, i) => {
        const tag = arms.length - 1 - i;
        result = result === null ? read : {
          kind: "ternary", cond: { kind: "unionIsTag", unionId: target.unionId, tag, negated: false, value: ref(), type: BOOL, loc },
          then: read, else_: result, type: readType, loc,
        };
      });
      return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: target.obj, loc }], result: result!, type: readType, loc };
    }
    if (target.container === "dynamic") return {
      kind: "dynKeyGet", value: target.obj,
      key: { kind: "strLit", value: target.field, type: STRING, loc }, type: DYN, loc,
    };
    if (target.container === "class" && (target.field === "message" || target.field === "name") && (target.className === "%Error" || lowerer.isSubclassOf(target.className, "%Error")))
      return errorPropertyRead(lowerer, target.obj, target.field);
    if (target.container === "errorStackLimit") {
      return { kind: "libCall", fn: "error.stackLimitGet", args: [], type: F64, loc };
    }
    if (target.container === "errorCause") {
      return { kind: "libCall", fn: "error.cause", args: [target.obj], type: DYN, loc };
    }
    // A record-shaped CHECKER target whose receiver VALUE lives in the checked-dynamic tree
    // (a JS file-scope object-literal global): the checked-dynamic keyed
    // read — dynKeyGet (a missing key answers the dyn undefined, exactly
    // JS); consumers validate (dynCheck) where a static type is required.
    if (
      (target.container === "record" || target.container === "recordOvf") &&
      target.obj.type.kind === "dyn"
    ) {
      return {
        kind: "dynKeyGet",
        key: { kind: "strLit", value: target.field, type: STRING, loc },
        value: target.obj,
        type: DYN,
        loc,
      };
    }
    if (target.container === "accessor") {
      const getF = lowerer.findMethodOn(lowerer.classes.get(target.className) ?? null, `get:${target.field}`);
      if (!getF) {
        // A setter-only accessor reads as undefined (JS): evaluate the
        // receiver for its effects and answer the dyn undefined. A consumer
        // that needs the declared type validates it (dynCheck).
        const absent = dynUndefinedExpr(loc);
        return { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: target.obj, loc }], result: absent.kind === "dynFrom" ? { ...absent, setterOnlyRead: true } : absent, type: DYN, loc };
      }
      if (!target.field.startsWith("#") && isJsSourceFile(blame.getSourceFile()) && lowerer.dynConvertible(getF.sig.ret)) {
        const value: IrExpr = { kind: "dynKeyGet", value: lowerer.coerceToExpected(target.obj, DYN),
          key: { kind: "strLit", value: target.field, type: STRING, loc }, type: DYN, loc };
        return lowerer.coerceToExpected(value, getF.sig.ret);
      }
      return lowerer.accessorCall(target.className, `get:${target.field}`, target.obj, [], getF.sig.ret, loc);
    }
    // Record accessor properties: the read IS a call of the %get: closure
    // — once per read, side effects and all (JS's evaluation). The
    // setter-only read keeps the class-path fence: the property types as
    // the setter's param where Node yields undefined.
    if (target.container === "recordAccessor") {
      if (!target.getType) {
        lowerer.unsupported(
          "SC1090",
          blame,
          `reading a property that has only a setter ('${target.field}' — Node would yield undefined)`,
        );
      }
      const closure: IrExpr = {
        kind: "recordGet",
        obj: target.obj,
        shapeId: target.shapeId,
        field: `%get:${target.field}`,
        type: target.getType,
        loc,
      };
      return { kind: "callValue", callee: closure, args: [], type: target.getType.ret, loc };
    }
    // Overflow dot reads: exactly the bracket read with a literal key —
    // recordKeyGet, overflowOnly (the name declares no field by
    // construction), typed as the index value armed with undefined under
    // noUncheckedIndexedAccess (mirroring lowerRecordKeyRead).
    if (target.container === "recordOvf") {
      let obj = target.obj;
      if (obj.type.kind === "union" && ts.isPropertyAccessExpression(blame)) {
        const present = lowerer.stripUndefinedArm(obj.type);
        if (present.kind === "record") {
          obj = lowerer.runtimeOptionalPropertyReceiver(
            blame.expression,
            obj,
            present,
            target.field,
          ) ?? obj;
        }
      }
      if (obj.type.kind !== "record") {
        lowerer.unsupported("SC1090", blame, `reading '${target.field}' on a non-record receiver (narrow first)`);
      }
      const shape = lowerer.shapes.get(obj.type.shapeId);
      if (!shape?.indexValue) lowerer.unsupported("SC1090", blame, `reading '${target.field}' on a record without an index signature`);
      let t: IrType = shape.indexValue;
      if (lowerer.program.getCompilerOptions().noUncheckedIndexedAccess) {
        const armed = lowerer.withUndefinedArmOf(t);
        if (!armed) lowerer.badType(blame, lowerer.typeOf(blame));
        t = armed;
      }
      return {
        kind: "recordKeyGet",
        obj,
        shapeId: obj.type.shapeId,
        key: { kind: "strLit", value: target.field, type: STRING, loc },
        overflowOnly: true,
        type: t,
        loc,
      };
    }
    if (target.container === "class") {
      const read: IrExpr = { kind: "fieldGet", obj: target.obj, className: target.className, field: target.field, type: target.fieldType, loc };
      // DEFERRED-INIT fields (`stream!: T` assigned past the constructor's
      // top level — ClassInfo.deferredInitFields): the SLOT is the
      // undefined-armed union; the read CHECKED-extracts the declared type
      // — a genuinely unassigned read throws the catchable TypeError
      // where Node reads an undefined the declared type cannot hold.
      if (
        lowerer.classes.get(target.className)?.deferredInitFields?.has(target.field) === true &&
        target.fieldType.kind === "union"
      ) {
        const inner = lowerer.stripUndefinedArm(target.fieldType);
        // An EXPOSED field (the constructor may let other code read it before the first assignment): Node reads undefined there. Absence
        // and type tests, `?.` receivers and console output observe the stored value itself; every other consumer extracts it checked,
        // throwing Node's TypeError for the consuming operation.
        // (experimentalTsUntyped: every such field, `private theme!: Theme` compared before the first assignment.)
        if ((tsUntyped() || lowerer.classes.get(target.className)?.exposedInitFields?.has(target.field) === true) && ts.isExpression(blame)) {
          const exposed = exposedSlotRead(lowerer, read, inner, blame);
          if (exposed) return exposed;
        }
        const helper = inner.kind === "union" ? lowerer.unionRetagHelper(target.fieldType.unionId, inner.unionId, loc) : lowerer.deferredReadHelper(target.fieldType.unionId, inner, loc);
        if (helper) return { kind: "call", callee: helper, args: [read], type: inner, loc };
      }
      return read;
    }
    return { kind: "recordGet", obj: target.obj, shapeId: target.shapeId, field: target.field, type: target.fieldType, loc };
  }

/** A read of a slot that may still hold undefined where its declared type `inner` cannot: the stored value itself where
   * the undefined is observed (absence and type tests, `?.` receivers, console output, a destination that admits it),
   * else the checked extraction, throwing Node's TypeError for the consuming operation. Null: no extraction in place. */
  function exposedSlotRead(lowerer: Lowerer, read: IrExpr, inner: IrType, node: ts.Expression): IrExpr | null {
    if (read.type.kind !== "union") return null;
    const position = widePosition(node);
    if (position === "test" || position === "chain" || (position === "context" && isConsoleArgument(lowerer, node)) || admitsUndefinedHere(lowerer, node) || tsUntyped() && (goesToHeldSlot(lowerer, node) || isDoubtedLater(lowerer, node))) {
      lowerer.rawExposedReads.add(read);
      return read;
    }
    return checkedArmExtraction(lowerer, read, lowerer.armTag(read.type.unionId, inner), inner, (found) => staleReadMessage(node, found));
  }

/** A static field's read. One declared without an initializer holds undefined until its first assignment, whatever its
   * declared type says (tsc does not check statics for assignment). */
  export function staticFieldValue(lowerer: Lowerer, field: ClassInfo["staticFields"][number], node: ts.PropertyAccessExpression): IrExpr {
    const loc = locOf(node);
    const read: IrExpr = { kind: "varRef", localId: field.globalId, type: field.type, loc };
    if (!field.unset || field.type.kind !== "union") return lowerer.maybeNarrow(read, node);
    const inner = lowerer.stripUndefinedArm(field.type);
    let value = exposedSlotRead(lowerer, read, inner, node);
    if (!value) {
      const helper = lowerer.deferredReadHelper(field.type.unionId, inner, loc);
      value = helper ? { kind: "call", callee: helper, args: [read], type: inner, loc } : read;
    }
    return lowerer.maybeNarrow(value, node);
  }

/** The write statement for a field target (fieldSet / recordSet / setter
   * call). A write to a getter-only property never gets here in a clean
   * program (tsc's TS2540 is the fence); the rejection is the backstop. */
  /** The type a write to the target accepts: a variant accessor's setter
   * parameter (TS 5.1 `get m(): M; set m(v: M | null)`), else the one
   * property type. */
  export function fieldWriteType(lowerer: Lowerer, target: FieldTarget): IrType {
    if (target.container === "accessor") {
      const setF = lowerer.findMethodOn(lowerer.classes.get(target.className) ?? null, `set:${target.field}`);
      if (setF && setF.sig.params.length === 1) return setF.sig.params[0]!.type;
    } else if (target.container === "recordAccessor" && target.setType?.params.length === 1) {
      return target.setType.params[0]!;
    }
    return target.fieldType;
  }

  export function fieldSetStmt(lowerer: Lowerer, target: FieldTarget, value: IrExpr, loc: SrcLoc, blame: ts.Node): IrStmt {
    if (target.container === "accessor" || target.container === "recordAccessor") {
      const writeT = fieldWriteType(lowerer, target);
      if (!typeEquals(value.type, writeT)) value = lowerer.coerceToExpected(value, writeT);
    }
    if (target.container === "union") {
      // Receiver, then value, each evaluated once; then the arm's own write.
      const arms = lowerer.unions.get(target.unionId)?.arms ?? [];
      const heldObj = lowerer.declareHiddenLocal("%unionWriteTo", target.obj.type);
      // A unit value (`x.f = undefined`) is a literal with no effects: each arm writes it directly (a local cannot be unit-typed, and a unit
      // variable would not be a literal wrap into the arm's undefined-armed slot).
      const heldValue = isUnitType(value.type) ? null : lowerer.declareHiddenLocal("%unionWriteValue", value.type);
      const valueRef = (): IrExpr => heldValue === null ? value : varRef(heldValue.id, value.type, loc);
      const objRef = (): IrExpr => varRef(heldObj.id, target.obj.type, loc);
      let chain: IrStmt[] | null = null;
      for (let tag = arms.length - 1; tag >= 0; tag--) {
        const payload: IrExpr = { kind: "unionNarrow", unionId: target.unionId, tag, value: objRef(), type: arms[tag]!, loc };
        const write = fieldSetStmt(lowerer, target.armTarget(tag, payload), valueRef(), loc, blame);
        chain = chain === null ? [write] : [{
          kind: "if", cond: { kind: "unionIsTag", unionId: target.unionId, tag, negated: false, value: objRef(), type: BOOL, loc },
          then: [write], else_: chain, loc,
        }];
      }
      return { kind: "block", body: [
        { kind: "varDecl", localId: heldObj.id, init: target.obj, loc },
        ...(heldValue === null ? [] : [{ kind: "varDecl" as const, localId: heldValue.id, init: value, loc }]),
        ...chain!,
      ], loc };
    }
    if (target.container === "dynamic") return {
      kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet",
        args: [target.obj, { kind: "strLit", value: target.field, type: STRING, loc }, lowerer.coerceToExpected(value, DYN)], type: VOID, loc }, loc,
    };
    if (target.container === "class" && (target.field === "message" || target.field === "name") && (target.className === "%Error" || lowerer.isSubclassOf(target.className, "%Error")))
      return errorPropertyWrite(lowerer, target.obj, value, target.field);
    if (target.container === "errorStackLimit") {
      return { kind: "exprStmt", expr: { kind: "libCall", fn: "error.stackLimitSet", args: [value], type: VOID, loc }, loc };
    }
    if (target.container === "errorCause") {
      return { kind: "exprStmt", expr: { kind: "libCall", fn: "error.setCause", args: [target.obj, value], type: VOID, loc }, loc };
    }
    // A record-shaped CHECKER target whose receiver VALUE lives in the checked-dynamic tree:
    // the checked-dynamic keyed write — dyn.keySet (later writes win,
    // insertion order; Node's TypeErrors on non-object receivers), the
    // value converting into the checked-dynamic tree.
    if (
      (target.container === "record" || target.container === "recordOvf") &&
      target.obj.type.kind === "dyn"
    ) {
      const v = lowerer.coerceToExpected(value, DYN);
      if (v.type.kind !== "dyn") {
        lowerer.unsupported(
          "SC1101",
          blame,
          `storing '${lowerer.fmt(value.type)}' values in a checked-dynamic object (the value cannot convert into the checked-dynamic tree)`,
        );
      }
      return {
        kind: "exprStmt",
        expr: {
          kind: "libCall",
          fn: "dyn.keySet",
          args: [target.obj, { kind: "strLit", value: target.field, type: STRING, loc }, v],
          type: VOID,
          loc,
        },
        loc,
      };
    }
    if (target.container === "accessor") {
      const setF = lowerer.findMethodOn(lowerer.classes.get(target.className) ?? null, `set:${target.field}`);
      if (!setF) lowerer.unsupported("SC1090", blame, `assignment to the getter-only property '${target.field}'`);
      return {
        kind: "exprStmt",
        expr: lowerer.accessorCall(target.className, `set:${target.field}`, target.obj, [value], VOID, loc),
        loc,
      };
    }
    // Record accessor properties: the write calls the %set: closure with
    // the coerced value. A getter-only write never gets here in a clean
    // program (tsc's TS2540); the rejection is the backstop.
    if (target.container === "recordAccessor") {
      if (!target.setType) {
        lowerer.unsupported("SC1090", blame, `assignment to the getter-only property '${target.field}'`);
      }
      const closure: IrExpr = {
        kind: "recordGet",
        obj: target.obj,
        shapeId: target.shapeId,
        field: `%set:${target.field}`,
        type: target.setType,
        loc,
      };
      return {
        kind: "exprStmt",
        expr: { kind: "callValue", callee: closure, args: [value], type: VOID, loc },
        loc,
      };
    }
    // Overflow dot writes: the bracket write with a literal key — a pure
    // overflow insert (recordKeySet, overflowOnly: the name declares no
    // field, so no declared collision exists to validate). The value was
    // coerced into the index-value slot type by the caller.
    if (target.container === "recordOvf") {
      return {
        kind: "recordKeySet",
        obj: target.obj,
        shapeId: target.shapeId,
        key: { kind: "strLit", value: target.field, type: STRING, loc },
        value,
        overflowOnly: true,
        loc,
      };
    }
    return target.container === "class"
      ? { kind: "fieldSet", obj: target.obj, className: target.className, field: target.field, value, loc }
      : { kind: "recordSet", obj: target.obj, shapeId: target.shapeId, field: target.field, value, loc };
  }

/** The promise an async function's `return Promise.reject(…)` stands for: the checker's context is `T | PromiseLike<T>`,
 * so the promise is the part that names one. */
function returnedPromise(lowerer: Lowerer, call: ts.Expression, context: ts.Type): IrType | null {
  let parent = call.parent;
  while (parent && ts.isParenthesizedExpression(parent)) parent = parent.parent;
  if (!parent || !(ts.isReturnStatement(parent) || ts.isArrowFunction(parent)) || !context.isUnionType()) return null;
  const like = ts.constituentTypes(context).find((part) => part.getSymbol()?.name === "PromiseLike");
  const arg = like && lowerer.checker.getTypeArguments(like as ts.TypeReference)[0], inner = arg && lowerer.mapTypeOf(arg);
  return inner && inner.kind !== "void" && inner.kind !== "dyn" ? { kind: "promise", inner } : null;
}

/** `Promise.reject(reason)` on THE Promise global: a pre-rejected
   * promise. The reason is pinned to the Error hierarchy (the executor
   * reject parameter's contract — rejection payloads share the
   * thrown-Error representation, so catch-side instanceof and the
   * uncaught printer keep working) and moves into the rejection slot
   * exactly as an executor's reject() would store it; the result enters
   * the unhandled ledger until something observes it, JS-exact. The
   * checker types the call Promise<never>, so the CONTEXT names the
   * result type (a declared return type, an annotated initializer, an
   * argument slot); without one no representable type exists and the
   * fence says so. Null for other members and non-Promise receivers. */
  export function lowerPromiseRejectCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken) return null;
    if (lowerer.stdlibGlobalMember(access, "Promise") !== "reject") return null;
    const loc = locOf(call);
    if (call.arguments.length !== 1) {
      lowerer.noLowering(
        "Promise.reject with this argument count",
        call,
        "one Error reason is the supported form: Promise.reject(new Error(...))",
      );
    }
    const ctxT = lowerer.checker.getContextualType(call);
    const type = (ctxT && returnedPromise(lowerer, call, ctxT)) ?? (ctxT ? lowerer.mapTypeOf(ctxT) : null);
    const reasonNode = call.arguments[0]!;
    // A CHECKED-DYNAMIC reason (`Promise.reject(value)` where value rode
    // an untyped binding — the tracingChannel suite's shape): the checked-dynamic tree
    // value IS the rejection payload (the thrown-dyn representation, so
    // identity survives to catch/unhandledRejection observers), and the
    // result is promise<dyn> when no context names a concrete one.
    const reason = lowerer.lowerExpr(reasonNode);
    if (reason.type.kind === "dyn" || lowerer.dynConvertible(reason.type) && reason.type.kind !== "object") {
      // The result only ever REJECTS, so the inner type is unobservable:
      // adopt the context's promise type when one names it, else the
      // checker's own Promise<never> reading (promise<void> — exactly the
      // Error-reason form below).
      const resultT: IrType =
        type?.kind === "promise" ? type : { kind: "promise", inner: VOID };
      return { kind: "intrinsic", name: "promise.reject", args: [lowerer.coerceInto(reasonNode, reason, DYN)], type: resultT, loc };
    }
    // An Error reason with NO context-named promise type (a bare
    // top-level `Promise.reject(new Error())` — the unhandled-rejection
    // suite's shape): the result only ever rejects, so the checker's own
    // Promise<never> reading (promise<void>) is the honest type.
    const resultType: IrType =
      type?.kind === "promise" ? type : { kind: "promise", inner: VOID };
    // An Error-rooted reason by its checker type, or by the class it lowered to (a JavaScript subclass of a builtin
    // error class, which the checker may type loosely).
    const errorRooted = errorRootedObjectOf(lowerer, lowerer.typeOf(reasonNode)) !== null || errorRootedClass(lowerer, reason.type);
    if (type?.kind !== "promise" && !errorRooted) {
      lowerer.noLowering(
        "Promise.reject outside a position that names a concrete promise type",
        call,
        "the checker types the call Promise<never> — a declared return type or an " +
          "annotation (const p: Promise<T> = Promise.reject(...)) names the result",
      );
    }
    if (!errorRooted) {
      lowerer.unsupported(
        "SC1090",
        reasonNode,
        `Promise.reject reasons of type '${lowerer.checker.typeToString(lowerer.typeOf(reasonNode))}' ` +
          "(rejection payloads share the thrown-Error representation: pass an Error instance)",
      );
    }
    if (reason.type.kind !== "object") lowerer.badType(reasonNode, lowerer.typeOf(reasonNode));
    return { kind: "intrinsic", name: "promise.reject", args: [reason], type: resultType, loc };
  }

/** `Promise.all([...])` where the literal's every entry is the SAME
   * promise type: the checker's tuple overload types the literal
   * [Promise<T>, Promise<T>] — a tuple RECORD, which the array path
   * rejects — but a homogeneous tuple of promises IS a Promise<T>[] in
   * every observable way, so the entries build the array directly and
   * the runtime's countdown combinator runs (the certs read-both-files
   * shape). Result Promise<T[]>; void inners collapse to Promise<void>
   * exactly like the array path. Null otherwise: heterogeneous literals
   * and non-literal arguments keep the array path and its fences. */
  export function lowerPromiseAllTupleCall(lowerer: Lowerer, call: ts.CallExpression,
    access: ts.PropertyAccessExpression,): IrExpr | null {
    if (call.questionDotToken) return null;
    if (lowerer.stdlibGlobalMember(access, "Promise") !== "all") return null;
    const argNode = call.arguments.length === 1 ? call.arguments[0]! : null;
    if (
      !argNode ||
      !ts.isArrayLiteralExpression(argNode) ||
      argNode.elements.some(ts.isSpreadElement) ||
      argNode.elements.length === 0
    ) {
      return null;
    }
    // The claim test runs on checker types only (no side effects): every
    // element the same representable promise type.
    const mapped = argNode.elements.map((el) => lowerer.mapTypeOf(lowerer.typeOf(el)));
    const first = mapped[0];
    if (first?.kind !== "promise") return null;
    if (!mapped.every((m) => m?.kind === "promise" && typeEquals(m.inner, first.inner))) {
      return null;
    }
    const loc = locOf(call);
    // JavaScript under native dyn: promises of a module namespace settle with its namespace object (Promise.resolve).
    // So do those of one module imported twice into a tuple kept whole, whose slots are untyped (heterogeneousPromiseAll does
    // the same for two modules); a tuple destructured on the spot reads the namespaces themselves.
    const untypedSlots = (): boolean => {
      if (promiseAllResultDiscarded(call) || promiseAllResultDestructured(call)) return false;
      const result = lowerer.mapTypeOf(lowerer.typeOf(call));
      const shape = result?.kind === "promise" && result.inner.kind === "record" ? lowerer.shapes.get(result.inner.shapeId) : undefined;
      return shape?.tuple === true && shape.fields.every((f) => f.type.kind === "dyn");
    };
    const inner = first.inner.kind === "moduleNs" && nativeDyn() && (isJsSourceFile(call.getSourceFile()) || untypedSlots()) ? DYN : first.inner;
    const entryT: IrType = { kind: "promise", inner };
    const elems = argNode.elements.map((el) => lowerer.lowerExprExpecting(el, entryT));
    const entries: IrExpr = { kind: "arrayLit", elems, type: arrayOf(entryT), loc };
    // Void entries whose array is read: one undefined per entry, as in Node (upstream scriptc 2a48b4a56a).
    if (inner.kind === "void" && !promiseAllResultDiscarded(call)) {
      const values = voidPromiseAllValues(lowerer, call, entries, loc);
      if (values) return values;
    }
    const type: IrType =
      inner.kind === "void"
        ? { kind: "promise", inner: VOID }
        : { kind: "promise", inner: arrayOf(inner) };
    return uniformPromiseAllResult(lowerer, call, { kind: "intrinsic", name: "promise.all", args: [entries], type, loc }, loc);
  }

/** `obj.f op= e` (and `obj.f++` with rhs null ≡ 1) — the element spelling
   * `obj[k] op= e` included when k is a declared symbol-keyed field.
   * Save the receiver and old value before the RHS, then write through
   * that same receiver even if the RHS replaces its original binding. */
  export function lowerFieldCompound(lowerer: Lowerer, access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    op: CompoundOp,
    rhsNode: ts.Expression | null,
    loc: SrcLoc,): IrStmt {
    return { kind: "exprStmt", expr: lowerFieldCompoundValue(lowerer, access, op, rhsNode, loc), loc };
  }

  function lowerFieldCompoundValue(lowerer: Lowerer, access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    op: CompoundOp,
    rhsNode: ts.Expression | null,
    loc: SrcLoc,): IrExpr {
    if (access.expression.kind === ts.SyntaxKind.SuperKeyword) {
      lowerer.unsupported("SC1090", access, "compound assignment through 'super' (read and write separately)");
    }
    const body: IrStmt[] = [];
    const save = (value: IrExpr, name: string): IrExpr => {
      const local = lowerer.declareHiddenLocal(name, value.type);
      body.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
      return varRef(local.id, value.type, value.loc);
    };
    // A CHECKED-DYNAMIC receiver (`context.actual++` — test/common's call
    // accounting; dot spelling only — symbol-keyed element targets are
    // static fields): read the member (dynKeyGet), VALIDATE it as a
    // number (dynCheck — a non-number member throws the catchable
    // TypeError where JS would ToNumber-coerce; loud, never a silent
    // NaN — SEMANTICS.md), combine, write back (dyn.keySet). The
    // receiver and member read are saved before evaluating the RHS.
    if (ts.isPropertyAccessExpression(access)) {
      let probed = tryLowerExpression(lowerer, access.expression);
      const staticClass = probed?.type.kind === "classval" ? lowerer.classes.get(probed.type.className) : undefined;
      if (probed && staticClass && hasRuntimeStatics(staticClass)) probed = lowerer.coerceToExpected(probed, DYN);
      // Browser target: an engine object's property (`el.textContent += s`) takes the same path.
      if (probed?.type.kind === "jsval" && browserTarget()) probed = lowerer.coerceToExpected(probed, DYN);
      // A receiver that is only ever null/undefined (a parameter specialised on null): the checked-dynamic read throws Node's exact TypeError.
      if (probed && nativeDyn() && (isUnitType(probed.type) || (probed.type.kind === "union" &&
          (lowerer.unions.get(probed.type.unionId)?.arms.every((arm) => isUnitType(arm)) ?? false)))) probed = lowerer.coerceToExpected(probed, DYN);
      if (probed?.type.kind === "dyn") {
        const receiver = save(probed, "%compoundReceiver");
        const key: IrExpr = { kind: "strLit", value: access.name.text, type: STRING, loc: locOf(access.name) };
        const read = save({ kind: "dynKeyGet", key, value: receiver, type: DYN, loc }, "%compoundOld");
        const cur: IrExpr = { kind: "dynCheck", value: read, type: F64, loc };
        const rhs = save(rhsNode
          ? lowerer.lowerExpr(rhsNode)
          : { kind: "numLit", value: 1, type: F64, loc }, "%compoundRhs");
        if ((isJsSourceFile(access.getSourceFile()) || browserTarget()) && lowerer.dynConvertible(rhs.type)) {
          const numeric = ["-", "*", "/", "%", "**"].includes(op);
          const right = lowerer.coerceToExpected(rhs, DYN);
          const value = save({ kind: "libCall", fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
            args: op === "+" ? [read, right] : [read, right, { kind: "strLit", value: op, type: STRING, loc }], type: DYN, loc }, "%compoundResult");
          body.push({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet", args: [receiver, key, value], type: VOID, loc }, loc });
          return { kind: "seqExpr", stmts: body, result: value, type: DYN, loc };
        }
        const numericRhs: IrExpr = rhs.type.kind === "dyn"
          ? { kind: "dynCheck", value: rhs, type: F64, loc: rhs.loc }
          : lowerOptionalNumber(lowerer, rhs, loc);
        if (numericRhs.type.kind !== "f64") lowerer.unsupported("SC1043", access);
        const value = save({ kind: "bin", op, left: cur, right: numericRhs, type: F64, loc }, "%compoundResult");
        const boxed: IrExpr = { kind: "dynFrom", value, type: DYN, loc };
        body.push({
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "dyn.keySet", args: [receiver, { ...key }, boxed], type: VOID, loc },
          loc,
        });
        return { kind: "seqExpr", stmts: body, result: value, type: value.type, loc };
      }
    }
    const targetOf = (): FieldTarget | null =>
      ts.isPropertyAccessExpression(access) ? lowerer.fieldTarget(access) : symbolFieldTarget(lowerer, access);
    const target = targetOf();
    if (!target) lowerer.unsupported("SC1090", access, "compound assignment to unsupported field targets");
    target.obj = save(target.obj, "%compoundReceiver");
    // Accessors observe getter, RHS side effects, then setter, all through
    // the saved receiver.
    let read = save(lowerer.fieldGetExpr(target, locOf(access), access), "%compoundOld");
    // An optional field the checker narrowed (`s.n = s.n ?? 0; s.n += 2`) is still stored with its undefined or null arm.
    if (read.type.kind === "union" && !isJsSourceFile(access.getSourceFile())) {
      const narrowed = lowerer.mapTypeOf(lowerer.typeOf(access));
      // (`s.n! += 2` reads it unnarrowed: undefined is NaN in arithmetic.)
      const number = narrowed?.kind === "f64" || optionalNumberSlot(lowerer, read.type) ? lowerOptionalNumber(lowerer, read, loc) : read;
      const helper = number.type.kind !== "f64" && (narrowed?.kind === "f64" || narrowed?.kind === "string") ? lowerer.narrowedArmHelper(read.type.unionId, narrowed, loc) : null;
      if (number.type.kind === "f64") read = save(number, "%compoundPresent");
      else if (narrowed && helper) read = save({ kind: "call", callee: helper, args: [read], type: narrowed, loc }, "%compoundPresent");
    }
    const rhs = save(rhsNode
      ? lowerer.lowerExpr(rhsNode)
      : { kind: "numLit", value: 1, type: F64, loc }, "%compoundRhs");
    const numericRhs: IrExpr = rhs.type.kind === "dyn" && isJsSourceFile(access.getSourceFile())
      ? { kind: "dynCheck", value: rhs, type: F64, loc: rhs.loc }
      : lowerOptionalNumber(lowerer, rhs, loc);
    let value: IrExpr;
    // (A deferred or exposed field is stored undefined-armed; the checked read above has the declared type.)
    if (op === "+" && read.type.kind === "string") {
      value = { kind: "strConcat", left: read, right: lowerer.ensureString(rhs, rhsNode ?? access), type: STRING, loc };
    } else if (read.type.kind === "f64" && numericRhs.type.kind === "f64") {
      value = { kind: "bin", op, left: read, right: numericRhs, type: F64, loc };
    } else if (bigintCompound(op, read, rhs, loc)) {
      value = bigintCompound(op, read, rhs, loc)!;
    } else if (
      target.fieldType.kind === "dyn" &&
      isJsSourceFile(access.getSourceFile())
    ) {
      const numeric = ["-", "*", "/", "%", "**"].includes(op);
      const left = lowerer.coerceToExpected(read, DYN);
      const right = lowerer.coerceToExpected(rhs, DYN);
      value = { kind: "libCall", fn: op === "+" ? "dyn.add" : numeric ? "dyn.arithmetic" : "dyn.bitwise",
        args: op === "+" ? [left, right] : [left, right, { kind: "strLit", value: op, type: STRING, loc }], type: DYN, loc };
    } else {
      const untyped = untypedCompound(lowerer, op, read, rhs, target.fieldType, access, rhsNode ?? access, loc);
      if (untyped === null) lowerer.unsupported("SC1043", access);
      value = untyped;
    }
    const result = save(value, "%compoundResult");
    body.push(lowerer.fieldSetStmt(target, lowerer.coerceInto(access, result, target.fieldType), loc, access));
    return { kind: "seqExpr", stmts: body, result, type: result.type, loc };
  }

/** Stream-rooted receivers' property surface (readableEnded, destroyed,
 * ...): the receiver's mapped class dispatches into lower-stream.ts.
 * Null off the stream hierarchy or for names the spoke does not own. */
function lowerStreamObjectProperty(lowerer: Lowerer, expr: ts.PropertyAccessExpression): IrExpr | null {
  if (expr.questionDotToken && !lowerer.chainHandled.has(expr)) return null;
  const recvT = lowerer.mapTypeOf(lowerer.typeOf(expr.expression));
  if (recvT?.kind !== "object") return null;
  const info = lowerer.classes.get(recvT.className);
  if (!info || streamSidesOf(lowerer, info) === null) return null;
  return lowerStreamProperty(lowerer, expr, info);
}

/** The primitive-constructor closure (`String`/`Number`/`Boolean` as a
 * VALUE): interns one synthesized module function per constructor/ABI and
 * returns the zero-capture closure over it. Typed sources use the mapped
 * `(value: string) => primitive` signature; a recognized JavaScript
 * concise-arrow selector (`() => String`, the picocolors fallback) takes
 * dyn so its ordinary coercion signature survives inference residue. The
 * dyn bodies run exact ToString/ToNumber/ToBoolean, including object hooks.
 * Interning makes every reference under one ABI the SAME immortal closure,
 * so `opt.type === String` compares like JS function identity. */
export function primitiveCtorClosure(
  lowerer: Lowerer,
  name: "String" | "Number" | "Boolean" | "BigInt",
  loc: SrcLoc,
  dynamicInput: boolean,
): IrExpr {
  const ret = name === "String" ? STRING : name === "Number" ? F64 : name === "BigInt" ? BIGINT_T : BOOL;
  const input = dynamicInput || name === "BigInt" ? DYN : STRING;
  const fnT = funcOf([input], ret);
  const key = `${name}:${dynamicInput ? "dyn" : "string"}`;
  let fnName = lowerer.primitiveCtorFns.get(key);
  if (!fnName) {
    fnName = `%builtin.${name}${dynamicInput ? ".dyn" : ""}`;
    lowerer.primitiveCtorFns.set(key, fnName);
    const v: IrExpr = { kind: "varRef", localId: "v.0", type: input, loc };
    const value: IrExpr = dynamicInput
      ? name === "BigInt"
        ? { kind: "libCall", fn: "dyn.bigintConstructor", args: [v], type: BIGINT_T, loc }
        : name === "String"
        ? { kind: "libCall", fn: "dyn.toStringCoerce", args: [v], type: STRING, loc }
        : name === "Number"
        ? { kind: "libCall", fn: "dyn.numberConstructor", args: [v], type: F64, loc }
          : { kind: "dynTest", test: "truthy", value: v, type: BOOL, loc }
      : name === "BigInt"
        ? { kind: "libCall", fn: "dyn.bigintConstructor", args: [v], type: BIGINT_T, loc }
        : name === "String"
        ? v
        : name === "Number"
          ? { kind: "libCall", fn: "num.fromString", args: [v], type: F64, loc }
          : { kind: "strEq", negated: true, left: v, right: { kind: "strLit", value: "", type: STRING, loc }, type: BOOL, loc };
    const fn: IrFunction = {
      name: fnName,
      params: [{ localId: "v.0", name: "value", type: input }],
      returnType: ret,
      locals: [{ id: "v.0", name: "value", type: input, mutable: false }],
      body: [{ kind: "return", value, loc }],
      loc,
      jsName: name, jsLength: 1,
    };
    lowerer.liftedFns.push(fn);
  }
  return { kind: "closure", fnName, captures: [], type: fnT, loc };
}

/** A spread of a PAGE value (`any`: JSON read off a page object) or a checked-dynamic one into a scalar-element
 * array: the page value holds as a checked dynamic, drains through its iterator
 * protocol (arrays, Sets, strings, generators -- whatever the spec's spread accepts) and
 * the elements validate against the target element type. Null for any other source or
 * element type, which keep their own paths. */
export function pageIterableSpread(lowerer: Lowerer, src: IrExpr, node: ts.Expression, target: IrType & { kind: "array" }): IrExpr | null {
  if (src.type.kind !== "jsval" && src.type.kind !== "dyn") return null;
  // Scalars and dyn validate as they land; so does any element the checked-dynamic
  // walker can check (records, arrays and unions of those, compiled references by type
  // test) -- the same per-element copy a page array takes at any typed boundary.
  if (target.elem.kind !== "dyn" && target.elem.kind !== "f64" && target.elem.kind !== "string" && target.elem.kind !== "bool" &&
      !(canDynCheckTo(target.elem, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))) return null;
  const held = src.type.kind === "dyn" ? src : lowerer.coerceToExpected(src, DYN);
  if (held.type.kind !== "dyn") return null;
  return lowerer.coerceInto(node, checkedIteratorPack(lowerer, held, locOf(node)), target);
}

/** Drain using checked dispatch so native class and generator iterators keep their methods. */
function checkedIteratorPack(lowerer: Lowerer, source: IrExpr, loc: SrcLoc): IrExpr {
  const name = "%iterator.pack.checked";
  if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
    const ref = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: DYN, loc });
    const property = (key: string): IrExpr => ({ kind: "dynKeyGet", value: ref("step"), key: { kind: "strLit", value: key, type: STRING, loc }, type: DYN, loc });
    lowerer.liftedFns.push({ name, params: [{ localId: "source", name: "source", type: DYN }], returnType: DYN,
      locals: ["source", "iterator", "step", "result"].map((id) => ({ id, name: id, type: DYN, mutable: id !== "source" })),
      body: [
        { kind: "varDecl", localId: "iterator", init: { kind: "libCall", fn: "dyn.iterator", args: [ref("source"), { kind: "strLit", value: "value", type: STRING, loc }], type: DYN, loc }, loc },
        { kind: "varDecl", localId: "result", init: { kind: "dynArrLit", elems: [], type: DYN, loc }, loc },
        { kind: "while", cond: { kind: "boolLit", value: true, type: BOOL, loc }, body: [
          { kind: "varDecl", localId: "step", init: { kind: "dynInvoke", recv: ref("iterator"), method: "next", calleeName: "iterator.next", args: [], type: DYN, loc }, loc },
          { kind: "if", cond: { kind: "dynTest", test: "truthy", value: property("done"), type: BOOL, loc }, then: [{ kind: "return", value: ref("result"), loc }], else_: null, loc },
          { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.packPush", args: [ref("result"), property("value")], type: VOID, loc }, loc },
        ], loc },
        { kind: "return", value: ref("result"), loc },
      ], loc });
  }
  return { kind: "call", callee: name, args: [source], type: DYN, loc };
}

/** The arms of a numeric array-like union (`ArrayLike<number>`: number[] and
 * typed arrays only), or null for any other union. */
/** A union-typed binding stored with nullish arms that the checker has
 * narrowed away at this use (`if (world) world[12]`, `if (!w) return; w[i] = v`):
 * the value retagged into the narrowed union, so element reads and writes
 * dispatch on the present arms. Anything else comes back unchanged. */
export function narrowedUnionReceiver(lowerer: Lowerer, node: ts.Expression, value: IrExpr, narrowedType: IrType & { kind: "union" }): IrExpr {
  if (value.type.kind !== "union" || value.type.unionId === narrowedType.unionId) return value;
  const stored = lowerer.unions.get(value.type.unionId)?.arms ?? [];
  const narrowed = lowerer.unions.get(narrowedType.unionId)?.arms ?? [];
  // A number-container sub-union (`ArrayLike<number>` after an `in` test
  // removed the record arm of `Vec3 | ArrayLike<number>`): the checker's
  // flow type is the sub-union, the stored value the wider union. Narrow it
  // through the sub-union bridge (the removed arms trap, the checker having
  // proved them away) so the per-arm read dispatches over the stored tag.
  if (narrowed.length >= 2 && narrowed.every((arm) => arm.kind === "bytes" || arm.kind === "array" && arm.elem.kind === "f64") &&
      !stored.every((arm) => narrowed.some((n) => typeEquals(n, arm))) &&
      narrowed.every((arm) => stored.some((s) => typeEquals(s, arm)))) {
    return lowerer.coerceInto(node, value, narrowedType);
  }
  if (!stored.some(isUnitType) || narrowed.some(isUnitType)) return value;
  if (!narrowed.every((arm) => stored.some((s) => typeEquals(s, arm)))) return value;
  return lowerer.coerceInto(node, value, narrowedType);
}

export function arrayLikeArms(lowerer: Lowerer, unionId: string): readonly IrType[] | null {
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || arms.length < 2) return null;
  return arms.every((arm) => (arm.kind === "array" && arm.elem.kind === "f64") || arm.kind === "bytes") ? arms : null;
}

/** `%arraylike.length.N(u)` / `%arraylike.get.N(u, i)`: the read on whichever
 * representation the value holds. A typed array reads as a typed array does
 * (an invalid index traps, divergence 4); a number[] reads like `a[i]`
 * (past the end: undefined, the undefined number). */
export function arrayLikeHelper(lowerer: Lowerer, unionId: string, op: "length" | "get" | "byteLength" | "byteOffset" | "buffer", loc: SrcLoc): string {
  const key = `arraylike:${op}:${unionId}`;
  const cached = lowerer.arrHofHelpers.get(key);
  if (cached) return cached;
  const name = keyedHelperName(lowerer, `%arraylike.${op}`, key);
  lowerer.arrHofHelpers.set(key, name);
  const unionT: IrType = { kind: "union", unionId };
  const u: IrExpr = { kind: "varRef", localId: "u.0", type: unionT, loc };
  const i: IrExpr = { kind: "varRef", localId: "i.0", type: F64, loc };
  const body: IrStmt[] = [];
  (arrayLikeArms(lowerer, unionId) ?? []).forEach((arm, tag) => {
    const narrowed: IrExpr = { kind: "unionNarrow", unionId, tag, value: u, type: arm, loc };
    let read: IrExpr;
    if (op === "byteLength" || op === "byteOffset" || op === "buffer") {
      read = { kind: "bytesIntrinsic", method: op as never, receiver: narrowed, args: [], type: op === "buffer" ? DYN : F64, loc };
    } else if (op === "length") {
      read = arm.kind === "bytes"
        ? { kind: "bytesIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc }
        : { kind: "arrIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc };
    } else if (arm.kind === "bytes") {
      read = { kind: "bytesIntrinsic", method: "get", receiver: narrowed, args: [i], type: F64, loc };
    } else {
      const safe = lowerSafeIndexRead(lowerer, narrowed, i, loc);
      if (!safe) throw new InternalCompilerError("lowerer bug: number[] arm has no indexed read");
      read = safe.type.kind === "union"
        ? { kind: "unionNarrow", unionId: safe.type.unionId, tag: lowerer.armTag(safe.type.unionId, F64), value: safe, type: F64, loc }
        : safe;
    }
    body.push({ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: u, type: BOOL, loc },
      then: [{ kind: "return", value: read, loc }], else_: null, loc });
  });
  body.push({ kind: "throw", loc, value: { kind: "libCall", fn: "error.new", args: [{ kind: "strLit", value: "internal: unknown array-like representation", type: STRING, loc }], type: { kind: "object", className: "%TypeError" }, loc } });
  const params = op === "get"
    ? [{ localId: "u.0", name: "u", type: unionT }, { localId: "i.0", name: "i", type: F64 }]
    : [{ localId: "u.0", name: "u", type: unionT }];
  lowerer.liftedFns.push({ name, params, returnType: op === "buffer" ? DYN : F64, locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), body, loc });
  return name;
}

/** Engine dyn (dyn is the page's own value): a compiled typed array's buffer
 * has no page form, so `x.buffer` lowers only as a typed-array view
 * constructor's buffer argument (`new Uint8Array(x.buffer, off, len)`). */
function fenceEngineDynBuffer(lowerer: Lowerer, expr: ts.Expression): void {
  if (!browserTarget() || nativeDyn()) return;
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isNewExpression(parent) && parent.arguments?.[0] === node) return;
  lowerer.unsupported("SC1090", expr, "a typed array's buffer as a value under engine dyn (it has no page form): view it directly — new Uint8Array(x.buffer, x.byteOffset, x.byteLength)");
}

const ARRAY_LIKE_MEMBERS = new Set([
  // Object.prototype
  "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "toString", "valueOf",
  "__proto__", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
  // Array.prototype and %TypedArray%.prototype (the names either one carries)
  "length", "at", "concat", "copyWithin", "entries", "every", "fill", "filter", "find", "findIndex", "findLast",
  "findLastIndex", "flat", "flatMap", "forEach", "includes", "indexOf", "join", "keys", "lastIndexOf", "map", "pop",
  "push", "reduce", "reduceRight", "reverse", "shift", "slice", "some", "sort", "splice", "toReversed", "toSorted",
  "toSpliced", "unshift", "values", "with", "buffer", "byteLength", "byteOffset", "set", "subarray", "BYTES_PER_ELEMENT",
]);

/** `key in arrayLike` for an array or typed array: true for 'length' and
 * the prototype members, false for other names, and for a canonical array
 * index the index itself (present iff below the value's length). */
function arrayLikeHasKey(key: string): boolean | { index: number } {
  if (/^(0|[1-9][0-9]*)$/.test(key)) {
    const index = Number(key);
    return index < 4294967295 ? { index } : false;
  }
  return ARRAY_LIKE_MEMBERS.has(key);
}

/** `t[i] = v` with a runtime index on a tuple whose elements share one type:
 * the tuple, the index and the value evaluate once, in that order, then the
 * store selects the slot. An index outside the fixed slots throws the
 * catchable RangeError (a tuple's storage cannot grow; JS would extend the
 * array). Null for mixed-element tuples. */
function homogeneousTupleIndexWrite(lowerer: Lowerer, expr: ts.BinaryExpression, target: ts.ElementAccessExpression, receiverIr: IrType & { kind: "record" }): IrStmt | null {
  const shapeId = receiverIr.shapeId;
  const shape = lowerer.shapes.get(shapeId);
  if (!shape?.tuple || shape.indexValue || shape.fields.length === 0) return null;
  if (!shape.fields.every((f) => Number(f.name) < shape.fields.length)) return null;
  const elemT = shape.fields[0]!.type;
  if (!shape.fields.every((f) => typeEquals(f.type, elemT))) return null;
  const obj = lowerer.lowerExpr(target.expression);
  if (obj.type.kind !== "record" || obj.type.shapeId !== shapeId) return null;
  const index = lowerer.coerceToExpected(lowerer.lowerExpr(target.argumentExpression), F64);
  if (index.type.kind !== "f64") return null;
  const loc = locOf(expr);
  const value = lowerer.lowerExprExpecting(expr.right, elemT);
  const tuple = lowerer.declareHiddenLocal("%tuple", obj.type);
  const at = lowerer.declareHiddenLocal("%index", F64);
  const val = lowerer.declareHiddenLocal("%value", elemT);
  const tupleRef: IrExpr = { kind: "varRef", localId: tuple.id, type: obj.type, loc };
  const atRef: IrExpr = { kind: "varRef", localId: at.id, type: F64, loc };
  const valRef: IrExpr = { kind: "varRef", localId: val.id, type: elemT, loc };
  let dispatch: IrStmt[] = [{
    kind: "throw",
    value: {
      kind: "libCall",
      fn: "error.new",
      args: [{ kind: "strLit", value: "tuple index out of range", type: STRING, loc }],
      type: { kind: "object", className: "%RangeError" },
      loc,
    },
    loc,
  }];
  for (let i = shape.fields.length - 1; i >= 0; i--) {
    dispatch = [{
      kind: "if",
      cond: { kind: "bin", op: "===", left: atRef, right: { kind: "numLit", value: i, type: F64, loc }, type: BOOL, loc },
      then: [{ kind: "recordSet", obj: tupleRef, shapeId, field: String(i), value: valRef, loc }],
      else_: dispatch,
      loc,
    }];
  }
  return { kind: "block", body: [
    { kind: "varDecl", localId: tuple.id, init: obj, loc },
    { kind: "varDecl", localId: at.id, init: index, loc },
    { kind: "varDecl", localId: val.id, init: value, loc },
    ...dispatch,
  ], loc };
}

/** `t[i]` with a runtime index on a tuple whose elements share one type
 * (`[number, number, number]`): a select over its fixed slots, the tuple
 * and the index each evaluated once. As an array read, an invalid index
 * answers undefined (the result is `T | undefined`), and the proven-present
 * `t[i]!` keeps the dense read's catchable RangeError. Null for tuples of
 * mixed element types, which have no single result type to select into. */
function homogeneousTupleIndexRead(lowerer: Lowerer, expr: ts.ElementAccessExpression, obj: IrExpr): IrExpr | null {
  if (obj.type.kind !== "record") return null;
  const shapeId = obj.type.shapeId;
  const shape = lowerer.shapes.get(shapeId);
  if (!shape?.tuple || shape.indexValue || shape.fields.length === 0) return null;
  if (!shape.fields.every((f) => Number(f.name) < shape.fields.length)) return null;
  const elemT = shape.fields[0]!.type;
  if (!shape.fields.every((f) => typeEquals(f.type, elemT))) return null;
  const index = lowerer.coerceToExpected(lowerer.lowerExpr(expr.argumentExpression), F64);
  if (index.type.kind !== "f64") return null;
  const loc = locOf(expr);
  const provenPresent = ts.isNonNullExpression(expr.parent) && expr.parent.expression === expr;
  const resultT = provenPresent ? elemT : lowerer.withUndefinedArmOf(elemT);
  if (!resultT) return null;
  const tuple = lowerer.declareHiddenLocal("%tuple", obj.type);
  const at = lowerer.declareHiddenLocal("%index", F64);
  const tupleRef: IrExpr = { kind: "varRef", localId: tuple.id, type: obj.type, loc };
  const atRef: IrExpr = { kind: "varRef", localId: at.id, type: F64, loc };
  let read: IrExpr = provenPresent
    ? { kind: "arrayGet", arr: { kind: "arrayLit", elems: [], type: arrayOf(elemT), loc }, index: atRef, type: elemT, loc }
    : lowerer.wrappedUndefined(resultT, loc)!;
  for (let i = shape.fields.length - 1; i >= 0; i--) {
    const slot: IrExpr = { kind: "recordGet", obj: tupleRef, shapeId, field: String(i), type: elemT, loc };
    read = {
      kind: "ternary",
      cond: { kind: "bin", op: "===", left: atRef, right: { kind: "numLit", value: i, type: F64, loc }, type: BOOL, loc },
      then: provenPresent ? slot : lowerer.coerceToExpected(slot, resultT),
      else_: read,
      type: resultT,
      loc,
    };
  }
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: tuple.id, init: obj, loc },
      { kind: "varDecl", localId: at.id, init: index, loc },
    ],
    result: read,
    type: resultT,
    loc,
  };
}

/** `key in x` for an instance of the program class `className`, decided
 * from its declaration: true for a declared field, method or accessor of the
 * class or an ancestor, false for a name no subclass declares either, null
 * when presence is per-value (a subclass-only member, an interface's
 * optional-field slot, a JS class, a dynamic property bag, a builtin-rooted
 * class). */
/** A field whose topmost declaration is a bare `declare` (`declare absent?:
 * number` on a class whose bases have no such field): TS emits nothing, so
 * the property exists only once something assigns it. The native layout has
 * the slot from construction, so layout membership is not presence. */
export function freshDeclareField(lowerer: Lowerer, className: string, key: string): boolean {
  let top: ts.PropertyDeclaration | undefined;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    const member = info.decl?.members.find((m): m is ts.PropertyDeclaration =>
      ts.isPropertyDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === key);
    if (member) top = member;
  }
  return !!top && !top.initializer && !!ts.getModifiers(top)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
}

/** A TS class (no JS, builtin or interface-extra slot named `key`) whose instances carry a dynamic property
 * bag: "declared" when the class chain declares `key`, "bag" when the name can only live in the bag. */
function classPropertyBagState(lowerer: Lowerer, className: string, key: string): "declared" | "bag" | null {
  let bag = false;
  let declared = false;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (!info.decl || isJsSourceFile(info.decl.getSourceFile()) || info.builtinError || info.builtinEmitter || info.builtinStream !== undefined) return null;
    if (info.fields.has(DYN_CLASS_PROPERTIES)) bag = true;
    if (classExtraFieldsOf(lowerer, info.def.name, info.decl ?? undefined).some((extra) => extra.name === key)) return null;
    if (info.fields.has(key) || info.methods.has(key) || info.methods.has(`get:${key}`) || info.methods.has(`set:${key}`)) declared = true;
  }
  return bag ? (declared ? "declared" : "bag") : null;
}

/** A declared field of a program class that untyped code may delete (`delete o.n` on a value that can be the instance;
 * Lowerer.mayBeDeletedProperty): under native dyn its class tracks its fields' presence (class-dynamic-dispatch.ts),
 * so `key in instance` asks the instance. */
function deletableClassField(lowerer: Lowerer, className: string, key: string): boolean {
  if (!nativeDyn()) return false;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (info.def.runtime || !info.decl) return false;
    if (info.fields.has(key)) return lowerer.mayBeDeletedProperty(key);
  }
  return false;
}

function classArmHasKey(lowerer: Lowerer, className: string, key: string): boolean | null {
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (!info.decl || isJsSourceFile(info.decl.getSourceFile()) || info.builtinError || info.builtinEmitter || info.builtinStream !== undefined) return null;
    if (info.fields.has(DYN_CLASS_PROPERTIES)) return null;
    if (classExtraFieldsOf(lowerer, info.def.name, info.decl ?? undefined).some((extra) => extra.name === key)) return null;
    if (info.methods.has(key) || info.methods.has(`get:${key}`) || info.methods.has(`set:${key}`)) return true;
  }
  const info = lowerer.classes.get(className);
  if (!info) return null;
  // A field untyped code may delete (deletableClassField) is present per value, as a fresh `declare` field is.
  if (info.fields.has(key)) return freshDeclareField(lowerer, className, key) || deletableClassField(lowerer, className, key) ? null : true;
  // The arm also stands for every subclass: a name one of them declares is
  // present on some values only.
  const declaredBelow = (at: typeof info): boolean => at.subclasses.some((sub) =>
    sub.fields.has(key) || sub.methods.has(key) || sub.methods.has(`get:${key}`) || sub.methods.has(`set:${key}`) ||
    sub.fields.has(DYN_CLASS_PROPERTIES) || (sub.decl !== null && isJsSourceFile(sub.decl.getSourceFile())) || declaredBelow(sub));
  return declaredBelow(info) ? null : false;
}

/** A keyed record write whose receiver lowered to another type: a cast
 * (`fn as unknown as Record<string, T>`) asserted a record the value is not,
 * so there is no record to write into. */
function keyedWriteCastFence(lowerer: Lowerer, node: ts.Node, actual: IrType, asserted: IrType): never {
  return lowerer.unsupported(
    "SC1090",
    node,
    `keyed writes through a cast to a record type the value is not ('${lowerer.fmt(actual)}' asserted as '${lowerer.fmt(asserted)}')`,
  );
}

/** Browser target: the name of an identifier whose declarations are all ambient and outside ECMAScript's own library (a global the host supplies or
 * does not), else null. A program-initialized or shadowing binding has a non-ambient declaration and is not one. */
export function hostSuppliedGlobalName(lowerer: Lowerer, node: ts.Expression): string | null {
  if (!browserTarget()) return null;
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr)) return null;
  const sym = lowerer.resolveValueSymbol(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  if (decls.length === 0) return null;
  for (const d of decls) {
    const file = d.getSourceFile();
    if (isEsLibFile(file.fileName)) return null;
    const ambient = file.isDeclarationFile || (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) !== 0;
    if (!ambient) return null;
    if (ts.isVariableDeclaration(d) && d.initializer !== undefined) return null;
    if (ts.isFunctionDeclaration(d) && d.body !== undefined) return null;
  }
  return expr.text;
}

/** The CommonJS wrapper binding an identifier names (CJS_WRAPPER_TYPEOF), when no binding of the program's shadows it:
 * none of its declarations is a binding of the program's (@types/node's ambient ones, or what the checker makes of a
 * CommonJS file's `exports.x = ...` and `module.exports = ...`). */
function cjsWrapperName(lowerer: Lowerer, node: ts.Expression): string | null {
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr) || !Object.hasOwn(CJS_WRAPPER_TYPEOF, expr.text)) return null;
  const sym = lowerer.resolveValueSymbol(expr) ?? lowerer.checker.getSymbolAtLocation(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  const own = decls.some((d) => (ts.isVariableDeclaration(d) || ts.isParameter(d) || ts.isBindingElement(d) || ts.isFunctionDeclaration(d) ||
    ts.isClassDeclaration(d) || ts.isImportClause(d) || ts.isImportSpecifier(d) || ts.isNamespaceImport(d) || ts.isImportEqualsDeclaration(d)) &&
    !d.getSourceFile().isDeclarationFile && (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) === 0);
  return own ? null : expr.text;
}

/** A page global a module declares for itself (`declare const X`, `declare function f(): void`): the page's value, or
 * JavaScript's ReferenceError when the page has none. */
function ambientPageGlobal(lowerer: Lowerer, name: ts.Identifier, loc: SrcLoc): IrExpr {
  const read = (): IrExpr => ({ kind: "jsOp", op: "globalGet", name: name.text, args: [], type: JSVAL, loc });
  const absent: IrExpr = { kind: "strEq", negated: false, left: { kind: "jsOp", op: "typeof", args: [read()], type: STRING, loc },
    right: { kind: "strLit", value: "undefined", type: STRING, loc }, type: BOOL, loc };
  return { kind: "ternary", cond: absent, then: nsUndefRead(lowerer, name.text, name, JSVAL), else_: read(), type: JSVAL, loc };
}

/** An identifier naming a user-file ambient variable (`declare const X`)
 * with no value anywhere: reading it throws "X is not defined". Page-global
 * ambients of island type on the browser target are read from the page and
 * do not count. */
function undefinedAmbientGlobal(lowerer: Lowerer, node: ts.Expression): boolean {
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr) || defines().has(expr.text)) return false;
  const sym = lowerer.resolveValueSymbol(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  const decl = decls[0];
  if (decl === undefined || decls.length !== 1 || !ts.isVariableDeclaration(decl) || decl.initializer !== undefined ||
    !(ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Ambient) || lowerer.isStdlibFile(decl.getSourceFile()) || lowerer.isNpmFile(decl.getSourceFile())) return false;
  const declared = lowerer.mapTypeOf(lowerer.typeOf(expr));
  return pageAmbientType(declared) === null;
}

/** ToNumber of a boolean (1 / 0), or of a `boolean | number` union (each arm
 * its own way, the value evaluated once). Null for any other operand. */
function boolishToNumber(lowerer: Lowerer, raw: IrExpr, loc: SrcLoc): IrExpr | null {
  const fromBool = (b: IrExpr): IrExpr => ({ kind: "ternary", cond: b, then: { kind: "numLit", value: 1, type: F64, loc },
    else_: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc });
  if (raw.type.kind === "bool") return fromBool(raw);
  if (raw.type.kind !== "union") return null;
  const unionId = raw.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  if (arms.length !== 2 || !arms.some((a) => a.kind === "bool") || !arms.some((a) => a.kind === "f64")) return null;
  const held = lowerer.declareHiddenLocal("%boolish", raw.type);
  const ref = varRef(held.id, raw.type, loc);
  const boolTag = lowerer.armTag(unionId, BOOL), numTag = lowerer.armTag(unionId, F64);
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: raw, loc }], result: {
    kind: "ternary", cond: { kind: "unionIsTag", unionId, tag: boolTag, negated: false, value: ref, type: BOOL, loc },
    then: fromBool({ kind: "unionNarrow", unionId, tag: boolTag, value: ref, type: BOOL, loc }),
    else_: { kind: "unionNarrow", unionId, tag: numTag, value: ref, type: F64, loc }, type: F64, loc }, type: F64, loc };
}

/** The subclasses of `className` that declare `key` (field, method or
 * accessor) while the class itself and its ancestors do not: a value of the
 * class arm has the key exactly when it is an instance of one of them. Null
 * when presence is per-value some other way (an interface's optional-field
 * slot, a JS class, a property bag). */
function classArmKeySubclasses(lowerer: Lowerer, className: string, key: string): string[] | null {
  const info = lowerer.classes.get(className);
  if (!info || info.fields.has(key)) return null;
  for (let at: typeof info | null = info; at; at = at.base ?? null) {
    if (!at.decl || isJsSourceFile(at.decl.getSourceFile()) || at.fields.has(DYN_CLASS_PROPERTIES)) return null;
    if (classExtraFieldsOf(lowerer, at.def.name, at.decl ?? undefined).some((extra) => extra.name === key)) return null;
  }
  const out: string[] = [];
  const declares = (sub: typeof info): boolean =>
    sub.methods.has(key) || sub.methods.has(`get:${key}`) || sub.methods.has(`set:${key}`) ||
    (sub.fields.has(key) && !classExtraFieldsOf(lowerer, sub.def.name, sub.decl ?? undefined).some((extra) => extra.name === key));
  const walk = (at: typeof info): boolean => {
    for (const sub of at.subclasses) {
      if (!sub.decl || isJsSourceFile(sub.decl.getSourceFile()) || sub.fields.has(DYN_CLASS_PROPERTIES)) return false;
      if (declares(sub)) {
        out.push(sub.def.name);
        continue;
      }
      if (!walk(sub)) return false;
    }
    return true;
  };
  return walk(info) && out.length > 0 ? out : null;
}

/** `await` of a promise-or-absent union (`Promise<T> | undefined` values, calls of `(...) => Promise<void> | void`
 * callbacks): the await handles both arms. The promise arm parks like any await; a unit arm takes exactly one microtask
 * hop (JS: await of a non-thenable) and yields itself. The result is void when the inner is void and the only unit is
 * undefined; otherwise the union of the inner type and the unit arms, which is how the checker types the await. Null
 * when `value` is no such union (or, with `refuse` false, one whose awaited shape is unsupported). A `.then` handler's
 * result settles the same way (the spec's thenable adoption). */
export function awaitPromiseOrUnit(lowerer: Lowerer, value: IrExpr, node: ts.Node, loc: SrcLoc, refuse = true): IrExpr | null {
  if (value.type.kind === "union") {
    const def = lowerer.unions.get(value.type.unionId);
    const promiseTag = def ? def.arms.findIndex((a) => a.kind === "promise") : -1;
    if (
      def &&
      promiseTag >= 0 &&
      def.arms.every((a, i) => i === promiseTag || isUnitType(a))
    ) {
      const promiseArm = def.arms[promiseTag]!;
      const inner = promiseArm.kind === "promise" ? promiseArm.inner : VOID;
      const units = def.arms.filter(isUnitType);
      // `Promise<unknown> | undefined`: the awaited value is `unknown`, whichever arm it came from.
      if (inner.kind === "dyn" && lowerer.dynConvertible(value.type)) {
        return { kind: "libCall", fn: "async.awaitDyn", args: [{ kind: "dynFrom", value, type: DYN, loc }], type: DYN, loc };
      }
      if (inner.kind === "union" || inner.kind === "dyn" || inner.kind === "jsval") {
        // A union inner would need an arm-wise re-tag into the result
        // union; jsval inners have their own boundary story.
        if (!refuse) return null;
        lowerer.unsupported(
          "SC1090",
          node,
          `awaiting '${lowerer.fmt(value.type)}' (the promise's inner type has no combined result union — await the promise arm after narrowing instead)`,
        );
      }
      let type: IrType;
      if (inner.kind === "void" && units.every((u) => u.kind === "undefinedT")) {
        type = VOID;
      } else if (inner.kind === "void") {
        // `Promise<void> | null`: the result would mix undefined and
        // null units with no non-unit arm — degenerate; keep it out.
        if (!refuse) return null;
        lowerer.unsupported(
          "SC1090",
          node,
          `awaiting '${lowerer.fmt(value.type)}' (narrow the null away first)`,
        );
      } else {
        const arms = [inner, ...units];
        sortArms(arms);
        type = { kind: "union", unionId: lowerer.unions.intern(arms) };
      }
      return { kind: "awaitUnionExpr", value, promiseTag, type, loc };
    }
  }
  return null;
}

/** Whether `access` is only READ: not the target of an assignment (plain, compound or destructuring), a delete, or an
 * increment/decrement. The left operand of `??`, `===` or `&&` and the operand of `!`, `-` or `typeof` are reads. */
function readOnlyMemberAccess(access: ts.PropertyAccessExpression): boolean {
  const parent = access.parent;
  if (parent === undefined) return true;
  if (ts.isBinaryExpression(parent) && parent.left === access &&
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return false;
  if (ts.isDeleteExpression(parent) || ts.isPostfixUnaryExpression(parent)) return false;
  if (ts.isPrefixUnaryExpression(parent) && (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken)) return false;
  return true;
}

/** A type parameter, or an intersection with one (`T & Record<"k", unknown>`, the checker's narrowing of `T` by `"k" in v`). */
function typeParameterBased(t: ts.Type): boolean {
  if ((t.flags & ts.TypeFlags.TypeParameter) !== 0) return true;
  return t.isIntersectionType() && ts.constituentTypes(t).some(typeParameterBased);
}

/** A `T | undefined` class field read that the checker narrowed to `T`
 * where the field was assigned a value that may be missing (an unchecked
 * indexed read; upstream 0027fa3226). TypeScript's assignment narrowing is
 * not a runtime fact there, so the read keeps the stored union instead of
 * extracting `T`. */
function runtimeOptionalClassField(lowerer: Lowerer, value: IrExpr, node: ts.PropertyAccessExpression): boolean {
  if (value.kind !== "fieldGet" || value.type.kind !== "union") return false;
  if (lowerer.armTag(value.type.unionId, UNDEFINED_T) < 0) return false;
  if ((lowerer.unions.get(value.type.unionId)?.arms.length ?? 0) !== 2) return false;
  const symbol = lowerer.checker.getSymbolAtLocation(node.name);
  if (!symbol || !lowerer.runtimeOptionalAssignedSymbols.has(symbol)) return false;
  const narrowed = lowerer.mapTypeOf(lowerer.typeOf(node));
  return narrowed !== null && typeEquals(narrowed, lowerer.stripUndefinedArm(value.type));
}

/** `left === right` (negated: `!==`) where either side is a union, the shapes the strict-equality lowering admits:
 * a unit-armed union against a plain function, class instances of one hierarchy, one comparable union, or two
 * unions widened into the union of their arms. `sameValueFor(unionId)` makes that union's number arms compare by
 * SameValue (Object.is: NaN equals NaN, -0 differs from +0). Null when none applies. */
export function lowerUnionIdentity(
  lowerer: Lowerer, leftNode: ts.Expression, rightNode: ts.Expression, left: IrExpr, right: IrExpr, negated: boolean,
  sameValueFor: (unionId: string) => boolean, loc: SrcLoc,
): IrExpr | null {
  const ut = left.type.kind === "union" ? left.type : (right.type as IrType & { kind: "union" });
  const bothUnion = left.type.kind === "union" && right.type.kind === "union";
  const sameUnion = bothUnion && typeEquals(left.type, right.type);
  const plainFunc = left.type.kind === "func" ? left : right.type.kind === "func" ? right : null;
  const unionArms = lowerer.unions.get(ut.unionId)?.arms ?? [];
  const funcArm = unionArms.find((arm) => arm.kind === "func");
  // `listeners()` reports original prefix callbacks, but the
  // checker views an indexed result as function | undefined. For
  // identity comparison, retain the original closure pointer rather
  // than adapting it to the tuple signature.
  if (
    !bothUnion &&
    plainFunc !== null &&
    funcArm?.kind === "func" &&
    unionArms.filter((arm) => arm.kind === "func").length === 1 &&
    unionArms.some(isUnitType)
  ) {
    return {
      kind: "unionFuncEq",
      unionId: ut.unionId,
      tag: lowerer.armTag(ut.unionId, funcArm),
      union: left.type.kind === "union" ? left : right,
      func: plainFunc,
      ...(left.type.kind === "union" ? {} : { funcFirst: true as const }),
      negated,
      type: BOOL,
      loc,
    };
  }
  // Class instances of one hierarchy on both sides (`t === c.stringType`, a `Base` against a `Sub | undefined`
  // field; `Sub | undefined` against `Base | undefined`): identity is the object's, whatever arm holds it. Both
  // sides widen into the union of the unit arms and the topmost classes, where each object has one tag (its
  // ancestor's), and compare there by reference.
  const hierarchyCommon = classHierarchyCommonUnion(lowerer, left.type, right.type);
  if (hierarchyCommon !== null) {
    return {
      kind: "unionEq",
      unionId: hierarchyCommon.unionId,
      negated,
      sameValue: sameValueFor(hierarchyCommon.unionId),
      left: lowerer.coerceInto(leftNode, left, hierarchyCommon),
      right: lowerer.coerceInto(rightNode, right, hierarchyCommon),
      type: BOOL,
      loc,
    };
  }
  if ((sameUnion || !bothUnion) && lowerer.eqComparableUnion(ut.unionId)) {
    return {
      kind: "unionEq",
      unionId: ut.unionId,
      negated,
      sameValue: sameValueFor(ut.unionId),
      left: lowerer.coerceInto(leftNode, left, ut),
      right: lowerer.coerceInto(rightNode, right, ut),
      type: BOOL,
      loc,
    };
  }
  if (left.type.kind === "union" && right.type.kind === "union") {
    const leftDef = lowerer.unions.get(left.type.unionId);
    const rightDef = lowerer.unions.get(right.type.unionId);
    if (leftDef && rightDef) {
      const leftValues = leftDef.arms.filter((arm) => !isUnitType(arm));
      const rightValues = rightDef.arms.filter((arm) => !isUnitType(arm));
      const sameValueArms = leftValues.length === rightValues.length &&
        leftValues.every((arm) => rightValues.some((candidate) => typeEquals(candidate, arm)));
      // Different unions (tsc admits partially-overlapping ones):
      // both sides widen into the union of all their arms and
      // compare per tag (reference arms by identity). Two class
      // arms where one derives from the other would split one
      // object over two tags, so those keep the narrow-first fence.
      const mergedArms = [...leftDef.arms];
      for (const arm of rightDef.arms) {
        if (!mergedArms.some((candidate) => typeEquals(candidate, arm))) mergedArms.push(arm);
      }
      sortArms(mergedArms);
      const classArms = mergedArms.filter((arm): arm is IrType & { kind: "object" } => arm.kind === "object");
      const relatedClassArms = classArms.some((a) => classArms.some((b) =>
        a !== b && (lowerer.isSubclassOf(a.className, b.className) || lowerer.isSubclassOf(b.className, a.className))));
      const widenable = sameValueArms || (!relatedClassArms && lowerer.eqComparableUnion(lowerer.unions.intern(mergedArms)));
      if (widenable) {
        const arms = mergedArms;
        const common: IrType & { kind: "union" } = {
          kind: "union",
          unionId: lowerer.unions.intern(arms),
        };
        return {
          kind: "unionEq",
          unionId: common.unionId,
          negated,
          sameValue: sameValueFor(common.unionId),
          left: lowerer.coerceInto(leftNode, left, common),
          right: lowerer.coerceInto(rightNode, right, common),
          type: BOOL,
          loc,
        };
      }
    }
  }
  return null;
}

/** The union a `===`/`!==` between class instances of one hierarchy compares in, or null where the existing union
 * comparisons apply. Both sides hold only class arms and unit arms, some class on one side derives from a class on
 * the other, and the plain fences would refuse: two different unions (whose merge would give one object two tags), or
 * a plain class value with neither its own arm nor an ancestor's in the union (its wrap would be a downcast). The
 * result keeps the unit arms and the topmost classes; every side widens into it (a subclass arm re-tags as its
 * ancestor's, a plain value wraps), so an object has one tag there and identity is a reference compare. */
function classHierarchyCommonUnion(lowerer: Lowerer, left: IrType, right: IrType): (IrType & { kind: "union" }) | null {
  const armsOf = (t: IrType): IrType[] | null => t.kind === "union" ? lowerer.unions.get(t.unionId)?.arms ?? null : [t];
  const leftArms = armsOf(left), rightArms = armsOf(right);
  if (leftArms === null || rightArms === null) return null;
  const all = [...leftArms, ...rightArms];
  if (!all.every((arm) => arm.kind === "object" || isUnitType(arm))) return null;
  const classes = all.filter((arm): arm is IrType & { kind: "object" } => arm.kind === "object");
  if (classes.length === 0) return null;
  const derives = (a: string, b: string): boolean => a !== b && lowerer.isSubclassOf(a, b);
  const related = classes.some((a) => classes.some((b) => derives(a.className, b.className)));
  if (!related) return null;
  if (left.kind === "union" && right.kind === "union") {
    if (typeEquals(left, right)) return null;
  } else {
    const plain = left.kind === "union" ? right : left;
    const union = (left.kind === "union" ? left : right) as IrType & { kind: "union" };
    if (plain.kind !== "object") return null;
    const unionArms = lowerer.unions.get(union.unionId)?.arms ?? [];
    const home = unionArms.some((arm) => arm.kind === "object" &&
      (arm.className === plain.className || lowerer.isSubclassOf(plain.className, arm.className)));
    if (home) return null;
  }
  const arms: IrType[] = [];
  for (const arm of all) {
    if (arm.kind === "object" && classes.some((other) => derives(arm.className, other.className))) continue;
    if (!arms.some((kept) => typeEquals(kept, arm))) arms.push(arm);
  }
  if (arms.length < 2) return null;
  sortArms(arms);
  const common: IrType & { kind: "union" } = { kind: "union", unionId: lowerer.unions.intern(arms) };
  if (!lowerer.eqComparableUnion(common.unionId)) return null;
  if (lowerer.widthLiftPlan(left, common) === null || lowerer.widthLiftPlan(right, common) === null) return null;
  return common;
}

/** A page value read at `node` whose checker type is a class of the program (or one or nothing), as that instance: an
 * object that stands in for an instance of a class whose module never runs (Lowerer.neverRunClassFiles) holds such
 * members, and their methods are compiled ones. Anything else stays the page value. */
export function pageClassExit(lowerer: Lowerer, node: ts.Node, value: IrExpr): IrExpr {
  if (lowerer.neverRunClassFiles.size === 0 || value.type.kind !== "jsval") return value;
  const declared = pageExitDeclared(lowerer, node);
  if (declared === null) return value;
  const arms = declared.kind === "union" ? lowerer.unions.get(declared.unionId)?.arms ?? [] : [declared];
  const present = arms.filter((arm) => !isUnitType(arm));
  if (present.length === 0 || !present.every((arm) => arm.kind === "object" && lowerer.classes.get(arm.className)?.decl)) return value;
  return lowerer.coerceToExpected(value, declared);
}

/** The type a page value read at `node` exits to, from the checker's type of the read: null when that type is never.
 * Never is no declaration of the value. Flow narrowing reaches it when the checker believed a slot always holds null
 * or undefined (a member read after `ref.current &&` where `current` was inferred null from untyped code), and never
 * maps to a number slot, which would convert whatever the page put there. Such a read stays a page value. */
export function pageExitDeclared(lowerer: Lowerer, node: ts.Node): IrType | null {
  const t = lowerer.typeOf(node);
  return (t.flags & ts.TypeFlags.Never) !== 0 ? null : lowerer.mapTypeOf(t);
}
