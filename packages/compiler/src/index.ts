// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { setShapeOverlayMemoDir, shapeOverlayEnabled } from "./frontend/shape-inference/index.js";
import { jsInferenceEnabled } from "./frontend/js-inference.js";
import {
  beginCompileServices,
  compileFrontendServices,
  createNodeFrontendServices,
  endCompileServices,
  nodeFrontendServices,
} from "./frontend/services-node.js";
import {
  runTypePatchCommand,
  type TypePatchCommandRequest,
  type TypePatchCommandResult,
} from "./frontend/type-patches/command.js";
import { optimizationField, type NativeOptimization } from "./backend/optimization.js";
import { targetCpuField, targetCpuTargetRefusal } from "./backend/target-cpu.js";
import {
  compilationTiming,
  timingProcessMetrics,
  type CompilationTiming,
  type TimingClock,
} from "./timing.js";
import { prepareExecutableModule, type PreparedExecutableModule } from "./executable/prepare.js";
import { finishNodeIslands } from "./executable/islands.js";
import {
  loweringOptions,
  prepareLoweredProgram,
  usesLoweredProgram,
} from "./executable/lowered.js";
import type { LowerStats } from "./frontend/lowering/lowerer.js";
import { nodeIslandOptionsKey } from "./node-islands/policy.js";
import { installNodeIslandBuildHost } from "./node-islands/host-node.js";
import {
  prepareLibrary,
  libraryLocalizeSymbols,
  libraryWasmExports,
  libraryWasmRefusal,
} from "./library/prepare.js";
import { analyzeWithFrontend } from "./frontend/analysis.js";
import { checkerCacheIdentity, checkerContentIdentity } from "./frontend/ts7/checker-backend.js";
import { setLibDiagnosticsStore } from "./frontend/ts7/lib-diagnostics.js";
import { analyzeWithVerdictCache, fileVerdictStore } from "./coverage/verdict-cache.js";
import { coverageCompilerIdentity } from "./coverage/verdict-startup.js";
import {
  directoryUnitStore,
  unitReuseEnabled,
  type UnitStore,
} from "./frontend/lowering/unit-reuse.js";
import { commentOnlyReplay } from "./coverage/verdict-semantic.js";
import { llvmRefusalDiags, targetRefusalDiag } from "./backend/target-diagnostics.js";
import type { CompileOptions, CompileSourceOptions, CompileRequestOptions, CompileSourceResult, CompileResult, CompileExecutableResult, CompileRequestResult, CompileLibraryOptions, CompileLibraryResult, CompileFailure, AnalyzeOptions, AnalyzeResult, CompileBaseOptions, WasmGcArtifactParts, WasmGcTransform, WasmGcTransformContext } from "./compile-types.js";
export type { WasmGcArtifactParts, WasmGcTransform, WasmGcTransformContext } from "./compile-types.js";
export type {
  CompileOutputKind,
  CompileBaseOptions,
  CompileOptions,
  CompileSourceOptions,
  CompileRequestOptions,
  CompileArtifact,
  CompileFailure,
  CompileSourceResult,
  CompileResult,
  CompileExecutableResult,
  CompileRequestResult,
  CompileLibraryOptions,
  CompileLibraryResult,
  AnalyzeOptions,
  AnalyzeResult,
} from "./compile-types.js";
import { compilePackedLibrary } from "./backend/library-pack.js";
import { node24FetchCompatProfile } from "./compat/fetch-profile.js";
import { libFnSignatures } from "./ir/builtin-signatures.js";
import {
  type FunctionLayout,
  hasStartupTier,
  parseFunctionLayout,
  startupCalleesOf,
  startupSymbolsOf,
} from "./backend/llvm/function-layout.js";
import { InternalCompilerError } from "./errors.js";
import { frontendProcessExecArgv } from "./frontend-process-args.js";
import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";import { migrationManifest, planMigration, sourceRewriteFor, type MigrationLevel, type MigrationOptions, type MigrationPlan } from "./migrate/engine.js";
import { getCatchSetting, getSourceRewrite, setCatchSetting, setSourceRewrite, sourceRewriteIdentity, withSyntaxRewritten } from "./frontend/program.js";
import type { PartialFence } from "./partial/partial.js";
import { PAGE_WORKERS_TOGETHER_MIN_SHARE, pageProgramConfig, pageWorkerIsModule, pageWorkerPieces, pageWorkersShare } from "./frontend/page-worker-pieces.js";
import { programAssets, recordProgramAsset, resetProgramAssets } from "./frontend/program-assets.js";
import { buildNotes, recordBuildNote, resetBuildNotes } from "./frontend/build-notes.js";
import { deferredSink, type DefinedValue, setBatchRoots, setBrowserTarget, setHostCallChecks, setProcessModules, setBundledCjsModules, setNodeFetchModules, setNodeResolutionModules, setNodeResolutionConditions, setNodeWorld, setLlvmLane, setWasmGcLane, setKeyFieldTables, setDefines, setHostModules, setNodeHost, setNodeBuiltinsNative, setHostModuleSchemes, setNativeDyn, setNativeAny, setPageBuffersStayPage, setTsFences, setTsUntyped, setUndefinedSlots, setHostHandles, setStripSourceSites, setSourcePathPrefixMap, setSourceTextRoot, llvmLaneTarget, setProjectConfig, setDeferredSink, setProjectLib, setStrictHostModules, setInterfaceClassArms, setStrictFrontend, setCheckedJsdoc, setJsxLowering, setPageEngine, setPageWorkerRoots } from "./frontend/browser-target.js";
import { repositoryAround } from "./source-root.js";
import { collectFences, releaseFenceMessage } from "./release-fences.js";
import { rmSync, writeFileSync as writeMigrationManifest } from "node:fs";
import { staticPlainSiteProfile } from "./backend/wasmgc/static-plain-sites.js";
import { bindKernelHostCalls } from "./backend/wasmgc/kernel-dispatch.js";
import { analyzeKernels } from "./backend/wgsl/analysis.js";
import { intrinsicModule } from "./ir/intrinsic-libraries.js";
import { emitKernelSidecars, type KernelBuildReport } from "./backend/wgsl/emit.js";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  clearCcCaches,
  configuredTargetPlatform,
  type NativeArtifactDependency,
} from "./backend/native-toolchain.js";
import { buildCacheRoot, prepareBuildCacheRoot, pruneBuildCache, withBuildCacheSettings } from "./backend/build-cache.js";
import { finishObservedUnits } from "./units/finalize.js";
import { unitsModeRefusal, unitsModeValue } from "./units/mode.js";
import {
  CcCompileError,
  compileExternalC,
  compileExternalCLibrary,
  executableNativeEnvironmentFingerprint,
  mobileLibraryTarget,
  mobileTargetRefusal,
  resolveCc,
} from "./backend/external-c.js";
import { emitLlvmModuleSource, LlvmUnsupportedError, lowRegionTarget, type LlvmTargetOptions } from "./backend/llvm/emitter.js";
import { inlineRcOption } from "./backend/llvm/shapes.js";
import { emitNativeArtifact, llvmInputBytes, type LlvmInput, NativeCodegenError, readProfileFunctionNames, writeLlvmSource } from "./backend/native-codegen.js";
import {
  generatedDispatchOptFor,
  nativeBuildPartitions,
  nativePartitionPaths,
} from "./backend/native-codegen-core.js";
import { privateSiblingPath } from "./backend/build-cache.js";
import {
  nativeCodegenTarget,
  nativeCodegenTargetRefusal,
  staticLinkRefusal,
} from "./backend/targets.js";
import { windowsSubsystemLinkerArgs, type WindowsSubsystem } from "./backend/targets.js";
import type { NativeLinkFeatures } from "./backend/native-link-info.js";
import { createNativeLinkInfo } from "./backend/native-link-info.js";
import {
  RuntimePackError,
  loadRuntimePack,
  type RuntimePackSelection,
} from "./backend/runtime-pack.js";
import { createNativeLinkPlan } from "./backend/link-plan.js";
import { foldingLinkerArgs } from "./backend/lld.js";
import {
  nativeProfileKey,
  nativeProfileLayout,
  nativeProfileRefusal,
  profileBlocksPath,
  profileHasContextCounts,
  recordProfileBlocksPath,
  type NativeProfileMatch,
  type NativeProfileOptions,
} from "./backend/native-profile.js";
import {
  executableLinkerEnvironmentFingerprint,
  installRuntimeDataFiles,
  linkNativeExecutable,
  platformLinkerSupportsPersistentCache,
  resolvePlatformLinker,
} from "./backend/linker.js";
import {
  splitLlvmLibraryProgram,
  splitLlvmProgram,
  splitLlvmProgramFile,
} from "./backend/llvm/split.js";
import { splitSanitizedProgramFile } from "./backend/llvm/partition.js";
import {
  emitLibraryIdentityLines,
  replaceLibraryIdentity,
  stripLibraryIdentity,
} from "./backend/library-identity-markers.js";
import { ffiNativeBuildDiag, iceDiag, nativeCodegenDiag, type ScrDiagnostic, intrinsicsDiag, splitProofDiag } from "./diagnostics/diagnostic.js";
import { setBundlerJsxRuntimes } from "./frontend/jsx-rewrite.js";
import { libnodeCacheKey, libnodeTarget } from "./node-islands/libnode.js";
import { loadLibraryProfile, type LibraryProfile } from "./library/library-profile.js";
import { clearFenceEvalCaches, decorateLibraryRefusals } from "./library/fence-eval.js";
import {
  canonicalModuleGraph,
  clearSidecarCaches,
  compilerReleaseVersion,
  libraryIdentityHashes,
  updateSidecarIdentity,
} from "./library/sidecar.js";
import { type IrModule, type SrcLoc } from "./ir/ir.js";
import { jsObjectModelFact, moduleRuntimeFeatures, type RuntimeFeatures, moduleFetchesNatively } from "./ir/runtime-features.js";
import { hostReach, mergeHostReach } from "./backend/host-features.js";
import { checkClosedProfile } from "./backend/wasmgc/closed-profile.js";
import { readObserved, type ObservedIndex } from "./profile/observed.js";
import { indexSiteProfile, SiteProfileError, type SiteProfileIndex } from "./backend/wasmgc/site-profile.js";
import { profileRecordPass, SITE_SLOTS, VALUE_KINDS } from "./ir/profile-record.js";
import { coldFunctions, countFunctions, type FunctionDecision } from "./profile/functions.js";
import { entryFunctionExports, requestedThreads, THREAD_MEMORY } from "./backend/wasmgc/thread-build.js";
import { mergeRecordings, recordingModule, splitModule, SplitUnsupportedError, withoutNames, type RanProfile } from "./backend/wasmgc/split.js";
import { DEFAULT_TARGETS, pageViewsMode, parseCapabilities, parseTargets, planVariants, preferredMode, VARIANTS_SCHEMA, type AppliedSubstitution, type CapabilityMode, type CapabilityRequest, type CapabilityUses, type Requirement, type VariantSet } from "./backend/wasmgc/capabilities.js";
import { classesLeftOut, intrinsicSubstitutions, kernelLibraryFile, planSubstitutions, readIntrinsicsManifest, setIntrinsicSubstitutions, versionSatisfies } from "./frontend/intrinsic-substitutions.js";
import { FAST_ALIASES, FAST_ALIAS_PACKAGES } from "./frontend/fast-aliases.js";
import { planUploadKernels, resetUploadKernels, uploadKernelsReport } from "./frontend/upload-kernels.js";
import { discoverKernelLoops, instrumentKernelLoops } from "./backend/wgsl/discover.js";
import { lowerAutoKernels, type AutoLowering } from "./backend/wgsl/auto-lower.js";
import { twinLoops } from "./backend/wgsl/loop-twins.js";

/** Auto kernels' first WGSL binding number: above the kernel library's (numbered from 0), below WebGPU's 1000. */
const AUTO_KERNEL_FIRST_BINDING = 500;
import { emitWasmGcModule, WASMGC_HOST_ABI, WasmGcUnsupportedError, type WasmGcEmitResult, type WasmGcLink } from "./backend/wasmgc/emitter.js";
import { serializeModule, serializeModuleParts } from "./ir/serialize.js";
import { isFileTextPart, readTextParts, type TextPart, writeTextParts, bytesOfPart } from "./text-parts.js";
import { validateModule } from "./ir/validate.js";
import { compilerOwnedFileRoots } from "./frontend/dts-paths.js";
import { loadProgramWithServices } from "./frontend/program-node.js";
import { programHostLoads } from "./frontend/services.js";
import { runFrontend, type FrontendFactory } from "./frontend/pipeline.js";
import {
  type ProvenanceSources,
  provenanceSources,
  setProvenanceSources,
} from "./frontend/provenance-registry.js";
import { clearResolveCaches, setCompileConditions } from "./frontend/resolve.js";
import { resolutionWorldNotes } from "./frontend/resolution-worlds.js";
import { loadFfiProfile, type FfiProfile } from "./ffi/ffi-manifest.js";
import { carriesDebugSources, executableLinkFeatures } from "./backend/executable-features.js";
import { noLinkFeatures, withRequiredLinkFeatures } from "./backend/native-link-info-core.js";
import { hostCacheIdentity, linksHostIsland, moduleCallsHost, type HostLinkOptions } from "./backend/host-island.js";
import { androidMainTarget, writeAndroidMainVersionScript } from "./backend/android-main.js";
import { sourceTextLoader } from "./backend/source-text-loader.js";
import { youngNurseryRequested } from "./backend/young-nursery.js";
import { heapCensusRequested } from "./backend/llvm/heap-census.js";
import { debugJsIcWays } from "./backend/llvm/js-ic.js";
import { invalidIrSourceLoc } from "./backend/llvm/invalid-ir-loc.js";
import { dynIndexFastpath } from "./ir/js-ic.js";
import { representationReportPath } from "./backend/llvm/repr-report.js";
import { type FrontendInputSnapshot, FrontendInputTracker, trackedReadFile, virtualSource } from "./frontend/input-tracker.js";
import {
  libraryFrontendImplementationFingerprint,
  publishEarlyLibraryCache,
  readEarlyLibraryCache,
  readSemanticLibraryCache,
  type EarlyLibraryCacheOptions,
  type EarlyLibraryCachePublish,
  type EarlyLibraryNativeFeatures,
  type SemanticLibraryCacheHit,
} from "./library/library-cache.js";
import { executableLaneIdentity } from "./executable/cache-identity.js";
import { ts7Executable } from "./frontend/ts7/executable.js";
import { hasEarlyExecutableNativeBuild, publishEarlyExecutableCache, publishEarlyExecutableRoute, readEarlyExecutableCache, recordEarlyExecutableNativeBuild, type EarlyExecutableCacheOptions, type EarlyExecutableNativeFeatures, publishEarlyExecutableRefusal, readEarlyExecutableRefusal } from "./executable/executable-cache.js";
import { compilerIdentity, compilerImplementationIdentity } from "./library/compiler-self-identity.js";

export const VERSION = "0.0.1";

export {
  EXTERNAL_OBJECT_ABI_STABILITY,
  RUNTIME_ABI_MARKER,
  RUNTIME_ABI_VERSION,
} from "./backend/runtime-abi.js";
export type { NativeLinkInfo, NativeLinkFeatures } from "./backend/native-link-info.js";
export type { WindowsSubsystem } from "./backend/targets.js";

export * as capabilities from "./backend/wasmgc/capabilities.js";
export { functionNames, mergeRecordings, recordedFunctions, recordingModule, RAN_EXPORT, splitModule, SplitUnsupportedError, type RanProfile, type SplitOptions, type SplitReport } from "./backend/wasmgc/split.js";

export { InternalCompilerError } from "./errors.js";
export type { ProjectGenConfig, ProjectGenResult } from "./profile/project-gen.js";
export type { LinkedConfig, LinkedPiece } from "./profile/linked.js";
export { formatMigration, measureMigration, migrationManifest, planMigration, writeMigration, type MigrationLevel, type MigrationMeasure, type MigrationOptions, type MigrationPlan } from "./migrate/engine.js";
export { TYPED_RULES as MIGRATION_TYPED_RULES } from "./migrate/typed-rules.js";
export { RULES as MIGRATION_RULES, type MigrationEdit } from "./migrate/rules.js";
export {
  compileExternalC as compileC,
  compileExternalC,
  runtimeSrcDir,
  type CcOptions,
  type NativeCacheWarmProfile,
  type WarmNativeCachesOptions,
  type WarmNativeCachesResult,
} from "./backend/external-c.js";
export { warmNativeCaches } from "./backend/warm-cache.js";
export { mergeNativeProfiles as mergeProfiles } from "./backend/native-codegen.js";

/** `scriptc types patch|list` with the Node frontend's parser. */
export async function typePatches(
  request: TypePatchCommandRequest,
): Promise<TypePatchCommandResult> {
  return runTypePatchCommand(request, (path, text, kind) =>
    nodeFrontendServices().parse(path, text, kind),
  );
}
export { collectGarbageUnderHeapPressure } from "./heap-collection.js";
export {
  ANDROID_MIN_API,
  IPHONEOS_MIN_VERSION,
  isAndroidTarget,
  isIosTarget,
  isMobileTarget,
  mobileLibraryTarget,
  mobileTargetRefusal,
} from "./backend/external-c.js";
export { emitLlvmModule, type LlvmTargetOptions } from "./backend/llvm/emitter.js";
export type { ScrDiagnostic } from "./diagnostics/diagnostic.js";
import { warningSourceTexts } from "./diagnostics/build-warnings.js";
export {
  renderDiagnostics,
  renderDiagnostics as renderAll,
  renderDiagnostic,
} from "./diagnostics/render.js";
export {
  renderCoverage,
  renderExplainDynamic,
  renderExplainIsland,
  coverageEnvelope,
  coveragePasses,
  type CoverageInput,
  type CoverageFailOn,
} from "./coverage/report.js";
export type { NodeIslandReport, NodeIslandEntry } from "./node-islands/summary.js";
export type { NodeIslandOptions, NodeIslandsMode } from "./node-islands/policy.js";
export {
  TIER_MODES,
  type DemotedUnit,
  type DemotionRequest,
  type DemotionSeed,
  type DemotionUnit,
  type DemotionUnitKind,
  type TierMode,
  type TierReport,
} from "./frontend/tier-analysis.js";
export {
  buildEnvelope,
  DIAGNOSTICS_SCHEMA_VERSION,
  type DiagnosticsEnvelope,
  type DiagnosticGroup,
  type LocatedDiagnostic,
  type DiagnosticCategory,
  type DiagnosticScope,
} from "./diagnostics/envelope.js";
export {
  generateSurfaceManifest,
  renderSurfaceManifest,
  MANIFEST_SCHEMA_VERSION,
  type SurfaceManifest,
  type SurfaceManifestEntry,
} from "./coverage/surface-manifest.js";
export {
  node24FetchCompatProfile,
  type FetchCompatEvidence,
  type FetchCompatFacet,
  type FetchCompatInventory,
  type FetchCompatInventoryEntry,
  type FetchCompatInventoryExclusion,
  type FetchCompatInventoryPlacement,
  type FetchCompatInventoryStatus,
  type FetchCompatOperation,
  type FetchCompatOption,
  type FetchCompatProfile,
} from "./compat/fetch-profile.js";
export { libFnSignatures } from "./ir/builtin-signatures.js";
/** @deprecated Use `libFnSignatures()`. Built when this module loads; the
 * native compiler does not load this module. */
export const LIB_FN_SIGS = libFnSignatures();
/** @deprecated Use `node24FetchCompatProfile()`. Built when this module
 * loads; the native compiler does not load this module. */
export const NODE24_FETCH_COMPAT_PROFILE = node24FetchCompatProfile();

export { validateModule } from "./ir/validate.js";
export {
  assignLegacyTiers,
  dynamicOperationOf,
  functionTier,
  type DynamicFunction,
  type IrTier,
} from "./ir/tiers.js";
export {
  deserializeModule,
  deserializeModuleBytes,
  IR_VERSION,
  serializeModule,
  serializeModuleParts,
} from "./ir/serialize.js";
export {
  resolveLibraryFences,
  type LibraryFenceDecl,
  type ResolvedLibraryFence,
} from "./library/fence-eval.js";
export {
  emittedSourcePath,
  loadLibraryProfile,
  profileTeaching,
  profileRemediation,
  LIB_PARAM_CLASSES,
  LIB_RETURN_CLASSES,
  type LibraryProfile,
  type LibraryExportEntry,
  type LibrarySidecarConfig,
  type LibParamClass,
  type LibReturnClass,
} from "./library/library-profile.js";
export {
  loadFfiProfile,
  FFI_CALLBACK_PARAM_CLASSES,
  FFI_PARAM_CLASSES,
  FFI_RETURN_CLASSES,
  type FfiCallbackParam,
  type FfiCallbackParamClass,
  type FfiContextParam,
  type FfiFunction,
  type FfiParamClass,
  type FfiProfile,
  type FfiReturnClass,
  type FfiValueParamClass,
} from "./ffi/ffi-manifest.js";
export {
  assembleTrapTeaching,
  TRAP_TEACHING_MARKER,
  TRAP_TEACHING_SEP,
} from "./library/trap-teaching.js";
export {
  abiExportSuffixes,
  buildSidecar,
  canonicalModuleGraph,
  canonicalPath,
  compilerReleaseVersion,
  libraryIdentityHashes,
  SIDECAR_FORMAT,
  type SidecarDoc,
  type SidecarBuildInput,
  type SidecarBuildResult,
  type TypeRef,
  type PayloadDescriptor,
} from "./library/sidecar.js";
export { validateSidecar } from "./library/sidecar-validate.js";
export {
  BUILD_ID_SEED,
  SOURCE_HASH_SEED,
  hex16,
  lengthPrefixedStream,
  wyhash64,
} from "./library/wyhash.js";
export {
  STDLIB_SURFACE,
  STATIC_MATH_PROPS,
  type StdlibFnEntry,
} from "./frontend/lowering/surfaces.js";
export {
  ambientDtsPath,
  isExactExternalTypeSpecifier,
  overridesDtsPath,
} from "./frontend/program-node.js";
export { resolveProvenanceSources } from "./frontend/provenance.js";
export { wasiGuestPath, type HostPathFlavor } from "./wasi-paths.js";
export {
  setProvenanceSources,
  type ProvenancePackageSource,
  type ProvenanceSources,
} from "./frontend/provenance-registry.js";
export * as ir from "./ir/api.js";

/** Clang may print every warning from the generated/runtime translation
 * units before the actionable linker failure. Keep the source diagnostic
 * precise by starting at the first portable linker marker; if the driver
 * supplied no recognizable marker, retain only its bounded tail. */
function ffiNativeBuildDetail(err: CcCompileError): string {
  const lines = err.stderr.trim().split(/\r?\n/);
  const linkerMarker = lines.findIndex((line) =>
    /(?:Undefined symbols|undefined reference to|unresolved external symbol|duplicate symbol|library not found for|cannot find -l|unable to find library|file format not recognized|linker command failed|fatal error LNK|lld-link: error)/i.test(
      line,
    ),
  );
  const relevant = linkerMarker >= 0 ? lines.slice(linkerMarker) : lines.slice(-40);
  const output = relevant.join("\n").trim();
  return (
    `${err.driver} ${linkerMarker >= 0 ? "could not link the generated program" : "failed while building the generated program"}` +
    (output.length > 0 ? `:\n${output}` : "")
  );
}

/** Platform semantics depend on the output target, without compiler discovery. */
export function buildTargetPlatform(env: NodeJS.ProcessEnv = process.env): string {
  return configuredTargetPlatform(env);
}

/** Target-platform classification without compiler or SDK discovery. Source
 * artifacts need target semantics for lowering, but do not need a native
 * toolchain merely to decide whether that target is Windows, WASI, etc. */
export function sourceTargetPlatform(env: NodeJS.ProcessEnv = process.env): string {
  return configuredTargetPlatform(env);
}

/** experimentalCheckedJsdoc, or SCRIPTC_WASMGC_CHECKED_JSDOC=1 for a build whose script cannot pass it. */
function checkedJsdocRequested(opts: { experimentalCheckedJsdoc?: boolean }): boolean {
  return opts.experimentalCheckedJsdoc ?? process.env["SCRIPTC_WASMGC_CHECKED_JSDOC"] === "1";
}

/** experimentalJsxLowering, or SCRIPTC_JSX_LOWERING=1 for a build whose script cannot pass it. */
function jsxLoweringRequested(opts: { experimentalJsxLowering?: boolean }): boolean {
  return opts.experimentalJsxLowering ?? process.env["SCRIPTC_JSX_LOWERING"] === "1";
}

/** SCRIPTC_STRICT_FRONTEND: `strictFrontend` for a build whose script cannot pass it ("1" for `true`, or the option
 * object as JSON). An explicit option wins. */
function strictFrontendFromEnv(): CompileBaseOptions["strictFrontend"] {
  const raw = process.env["SCRIPTC_STRICT_FRONTEND"];
  if (raw === undefined || raw === "" || raw === "0") return undefined;
  if (raw === "1" || raw === "true") return true;
  return JSON.parse(raw) as CompileBaseOptions["strictFrontend"];
}

export function analyze(entryPath: string, opts: AnalyzeOptions = {}): AnalyzeResult {
  const browser = opts.browser === true;
  setBrowserTarget(browser);
  setLlvmLane(false);
  setWasmGcLane(false);
  setKeyFieldTables(false);
  setHostModules([]);
  setNodeHost(browser && (opts as { nodeHost?: boolean }).nodeHost === true);
  setNodeBuiltinsNative((opts as { nodeBuiltins?: string }).nodeBuiltins === "native");
  setHostModuleSchemes(undefined);
  setNativeDyn(browser && opts.dynModel === "native");
  setNativeAny(browser && opts.dynModel === "native" && opts.experimentalTsNativeAny === true);
  setPageBuffersStayPage(browser && opts.dynModel === "native" && (opts as { experimentalPageBuffersStayPage?: boolean }).experimentalPageBuffersStayPage === true);
  setTsFences((opts as { experimentalTsFences?: boolean }).experimentalTsFences === true && (opts as { release?: boolean }).release !== true);
  setTsUntyped((opts as { experimentalTsUntyped?: boolean }).experimentalTsUntyped === true);
  setUndefinedSlots((opts as { experimentalUndefinedSlots?: boolean }).experimentalUndefinedSlots !== false);
  setCheckedJsdoc(browser && checkedJsdocRequested(opts as { experimentalCheckedJsdoc?: boolean }));
  setJsxLowering(browser && jsxLoweringRequested(opts as { experimentalJsxLowering?: boolean }));
  setInterfaceClassArms(opts.interfaceClassArms ?? browser);
  setStrictFrontend(opts.strictFrontend ?? strictFrontendFromEnv());
  setCompileConditions(opts.conditions ?? []);
  // One scope for the whole analysis: its island reload and retry lowerings
  // load the program again, and they reuse the checker that answered the
  // first load instead of starting a cold one.
  const services = beginCompileServices();
  try {
    return analyzeWithFrontend(entryPath, browser ? { ...opts, dynamic: true } : opts, buildTargetPlatform(), nodeFrontend);
  } finally {
    endCompileServices(services);
  }
}

/** analyze() behind the coverage verdict cache (the CLI's `scriptc
 * coverage`): an unchanged program, or one whose TypeScript edits only
 * touch comments, replays the previous verdict without lowering. */
export async function analyzeCached(
  entryPath: string,
  opts: AnalyzeOptions = {},
): Promise<AnalyzeResult> {
  entryPath = resolve(entryPath);
  const root = await prepareBuildCacheRoot(buildCacheRoot());
  if (root === null || provenanceSources() !== null) return analyze(entryPath, opts);
  const directory = join(root, "coverage-v1");
  const implementation = await coverageCompilerIdentity(directory);
  if (implementation === null) return analyze(entryPath, opts);
  const { result, outcome } = analyzeWithVerdictCache(
    entryPath,
    opts,
    {
      store: fileVerdictStore(directory),
      identity: implementation.digest,
      platform: buildTargetPlatform(),
      semanticReplay: commentOnlyReplay,
    },
    () => analyze(entryPath, opts),
  );
  if (process.env["SCRIPTC_TIMING"] === "1") {
    process.stderr.write(`scriptc coverage cache ${JSON.stringify({ outcome })}\n`);
  }
  return result;
}

// Island builds ask Node where the compiler runs under it (node-islands/host.ts).
installNodeIslandBuildHost();

const nodeFrontend: FrontendFactory = (
  entry,
  npmStatic,
  externalTypes,
  libraryNpmStatic,
  options,
) => {
  // One syntax parser for every load of this compile, and program hosts
  // that serve several loads (FrontendServices.reuseProgramHosts). Inside a
  // compile scope (beginCompileServices) the later frontends — the island
  // reload and each retry round's loads — share the hosts this one leaves
  // idle instead of starting a cold checker each.
  const shared = compileFrontendServices();
  const services = shared ?? createNodeFrontendServices();
  try {
    services.reuseProgramHosts(programHostLoads());
    const frontend = runFrontend(
      entry,
      (path, loadOptions) => loadProgramWithServices(path, services, loadOptions),
      npmStatic,
      externalTypes,
      libraryNpmStatic,
      options,
    );
    return {
      ...frontend,
      dispose: () => {
        try {
          frontend.dispose();
        } finally {
          // A shared scope closes its services when the compile ends.
          if (shared === null) services.close();
        }
      },
    };
  } catch (error) {
    if (shared === null) services.close();
    throw error;
  }
};

/** The checker's part of the executable cache key (`checkerCacheIdentity`), as the CLI's startup route computes it. */
function checkerField(): { checker?: string } {
  const checker = checkerCacheIdentity();
  return checker === undefined ? {} : { checker };
}

/** The checker's part of a lowered program's compiler identity: the checker
 * version alone, so a file written on one runner is accepted on another at
 * the same commit. The executable cache above stays per host. */
function checkerContentField(): { checker?: string } {
  const checker = checkerContentIdentity();
  return checker === undefined ? {} : { checker };
}

/** The whole pipeline: load → preflight → lower → validate → emit LLVM → link. */
function clearCompileSessionCaches(): void {
  resetProgramAssets();
  resetBuildNotes();
  clearResolveCaches();
  clearCcCaches();
  clearSidecarCaches();
  clearFenceEvalCaches();
}

/** This compile's intrinsics manifest outcome (planSubstitutions), for the WasmGC artifact. */
let substitutionReport: { applied: AppliedSubstitution[]; warnings: string[] } | null = null;
/** The cache identity of an executable's worker pieces: each piece's name and its object's digest. */
async function workerPiecesIdentity(pieces: readonly { name: string; object: string }[]): Promise<string> {
  const parts: string[] = [];
  for (const piece of pieces) {
    const digest = createHash("sha256").update(await readFile(piece.object)).digest("hex");
    parts.push(`${piece.name}=${digest}`);
  }
  return parts.join(",");
}

/** The objects of an executable's worker pieces, each once: the page workers of one program share it. */
function workerPieceObjects(pieces: CompileBaseOptions["workerPieces"]): string[] {
  return [...new Set((pieces ?? []).map((piece) => piece.object))];
}

/** A native page program's executable with page-style workers (frontend/page-worker-pieces.ts): the worker modules
 * compile as worker pieces (thread-instanced objects whose only global symbols are their entries,
 * worker_<stem>_main, returning after the module's top-level code), and the program itself compiles thread-instanced
 * with the pieces linked beside it and registered with the host before main (scr_host_register_worker). Workers that
 * are ES modules share one piece, a program with an entry for each (CompileBaseOptions.pageWorkers), so the modules
 * they share compile once, when they share enough of their code (PAGE_WORKERS_TOGETHER_MIN_SHARE) or the build asks
 * for it (pageWorkersTogether); a classic script compiles alone, and so does every worker when they share less or fail
 * together (the result's `notes` say why). The host's
 * workers.rs starts a piece on a thread of its own, in a runtime instance of its own, for `new Worker(url)` and a
 * `?worker` import's constructor. Null when the build is not one (another output, no browser, no worker modules, or
 * `workerPieces` given). */
async function buildWorkerPieces(entryPath: string, opts: CompileRequestOptions): Promise<CompileRequestResult | null> {
  const kind = (opts as { outputKind?: string }).outputKind;
  if (kind !== undefined && kind !== "exe") return null;
  if ((opts as { browser?: boolean }).browser !== true) return null;
  if ((opts as { backend?: string }).backend !== undefined && (opts as { backend?: string }).backend !== "llvm") return null;
  if (opts.workerPieces !== undefined || opts.nativeEntry !== undefined || opts.threadInstances === true) return null;
  let found: ReturnType<typeof pageWorkerPieces>;
  try {
    found = pageWorkerPieces(entryPath);
  } catch (err) {
    return {
      ok: false,
      diagnostics: [nativeCodegenDiag("SC3002", err instanceof Error ? err.message : String(err), entryPath)],
      sourceTexts: new Map(),
    };
  }
  if (found.length === 0) return null;
  const dir = join(opts.outDir, ".scriptc-worker-pieces");
  await mkdir(dir, { recursive: true });
  // Each worker module compiles under the page program's config: the paths, types and options its imports were
  // written against, whatever config sits nearest the worker's own file.
  const projectConfigFile = opts.projectConfig ?? pageProgramConfig(entryPath);
  const pieces: { name: string; entry: string; object: string; features?: EarlyExecutableNativeFeatures }[] = [];
  const failed: CompileRequestResult[] = [];
  const pieceAssets: string[] = [];
  const build = (source: string, object: string, entry: string, together?: typeof found) => compile(source, {
    ...(opts as CompileBaseOptions),
    outputKind: "obj",
    outDir: dir,
    outPath: object,
    nativeEntry: { symbol: entry, runsLoop: false },
    threadInstances: true,
    workerPieces: [],
    ...(together === undefined ? {} : { pageWorkers: together.map((piece) => ({ source: piece.source, entry: piece.entry })) }),
    ...(projectConfigFile ? { projectConfig: projectConfigFile } : {}),
  } as CompileRequestOptions);
  const built = (r: CompileRequestResult, object: string, held: typeof found): void => {
    if (!r.ok) {
      failed.push(r);
      return;
    }
    const features = r.artifact.kind === "obj" ? r.artifact.linkFeatures : undefined;
    for (const piece of held) pieces.push({ name: piece.name, entry: piece.entry, object, ...(features === undefined ? {} : { features }) });
    pieceAssets.push(...((r as { assets?: readonly string[] }).assets ?? []));
  };
  let alone = found;
  const notes: string[] = [];
  const together = found.filter((piece) => pageWorkerIsModule(piece.source));
  // Module workers compile as one program when the build asks for it (pageWorkersTogether), and otherwise when they
  // repeat enough of their own code across their module graphs to pay for the one larger build; the note says when not.
  const asked = (opts as { pageWorkersTogether?: boolean }).pageWorkersTogether;
  let joint = together.length > 1 && asked !== false;
  if (joint && asked === undefined) {
    const share = pageWorkersShare(together.map((piece) => piece.source), projectConfigFile);
    if (share < PAGE_WORKERS_TOGETHER_MIN_SHARE) {
      joint = false;
      notes.push(`the module workers ${workersShown(entryPath, together)} share ${(share * 100).toFixed(1)}% of their code (cutoff ${PAGE_WORKERS_TOGETHER_MIN_SHARE * 100}%): one piece each (pageWorkersTogether: true compiles them as one program)`);
    }
  }
  if (joint) {
    const object = join(dir, "page-workers.o");
    const r = await build(together[0]!.source, object, "sc_page_workers_start", together);
    // Workers that don't compile as one program compile each alone, where any failure is reported as its own. The
    // build says so, with the reason: otherwise it only comes out larger and slower to build.
    if (r.ok) {
      built(r, object, together);
      alone = found.filter((piece) => !together.includes(piece));
    } else notes.push(jointWorkersNote(entryPath, together, r));
  }
  for (const piece of alone) {
    const object = join(dir, `${piece.name}.o`);
    built(await build(piece.source, object, piece.entry), object, [piece]);
  }
  const noted = <T extends CompileRequestResult>(r: T): T => {
    if (notes.length > 0) Object.assign(r, { notes: [...((r as { notes?: readonly string[] }).notes ?? []), ...notes] });
    return r;
  };
  if (failed.length === 0) {
    const page = await compile(entryPath, { ...opts, threadInstances: true, workerPieces: pieces });
    // The files the workers reach by URL ship with the page program's (frontend/program-assets.ts).
    const assets = [...new Set([...pieceAssets, ...((page as { assets?: readonly string[] }).assets ?? [])])].sort();
    if (page.ok && assets.length > 0) Object.assign(page, { assets });
    return noted(page);
  }
  // A piece that does not compile fails the build. Every piece was tried, and the page program is checked as far as
  // its LLVM IR (nothing to link), so one build reports every refusal at once (a partial build fences them in one
  // round). The check runs on the LLVM lane, as the executable's build does: the lane decides what the page program's
  // modules lower to (and which declaration twins its checker reads), so a check on another lane would report refusals
  // the build does not have and miss ones it does.
  const page = await compile(entryPath, {
    ...(opts as CompileBaseOptions),
    outputKind: "llvm",
    outDir: dir,
    outPath: join(dir, "page-program.ll"),
    threadInstances: true,
    workerPieces: [],
  } as CompileRequestOptions);
  const [first, ...rest] = [...failed, page].filter((r): r is Extract<CompileRequestResult, { ok: false }> => !r.ok);
  if (first === undefined) throw new Error("buildWorkerPieces: a worker piece failed without a failed result");
  const sourceTexts = new Map<string, string>();
  for (const r of [first, ...rest]) for (const [file, text] of r.sourceTexts) sourceTexts.set(file, text);
  return noted({ ...first, diagnostics: [first, ...rest].flatMap((r) => r.diagnostics), sourceTexts });
}

/** buildWorkerPieces' note when a page program's module workers compile one piece each because as one program they
 * did not compile: which workers, what that costs, and the joint build's first refusal (paths from the entry's folder). */
function jointWorkersNote(entryPath: string, workers: readonly { source: string }[], r: Extract<CompileRequestResult, { ok: false }>): string {
  const [first, ...more] = r.diagnostics;
  const why = first === undefined
    ? "the build failed without a diagnostic"
    : `${first.code} ${first.message.replace(/\s+/g, " ")}${first.loc?.file ? ` (${shownFrom(entryPath, first.loc.file)})` : ""}${more.length > 0 ? `, and ${more.length} more` : ""}`;
  return `the module workers ${workersShown(entryPath, workers)} compiled one piece each, so the modules they share compile once per worker: as one program they did not compile: ${why}`;
}

/** A file as buildWorkerPieces' notes name it: its path from the entry's folder. */
const shownFrom = (entryPath: string, file: string): string => relative(dirname(entryPath), file).split(sep).join("/");
const workersShown = (entryPath: string, workers: readonly { source: string }[]): string => workers.map((w) => shownFrom(entryPath, w.source)).join(", ");

export { readFunctionCounts, writeFunctionProfile } from "./profile/functions.js";

/** scriptw project-gen (profile/project-gen.ts) with the record build compiled here: the config's compile options, a
 * dev build (exploring needs no optimizer), and the observation points. */
export async function runProjectGen(config: import("./profile/project-gen.js").ProjectGenConfig, opts: { force?: boolean; log?: (line: string) => void } = {}) {
  const { projectGen } = await import("./profile/project-gen.js");
  // The libraries the project's tsconfig names, as tsc checks it: its classes may implement an older Map or Set.
  config = { ...config, compile: { projectLib: true, ...config.compile } };
  let listed = false;
  const run = projectGen(config, async (entry, outPath, options) => {
    const r = await compile(entry, { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], ...options,
      profileRecord: true, release: false, optimization: "dev", outPath, outDir: join(dirname(outPath), "gen") } as CompileRequestOptions);
    listed = !r.ok;
    return { ok: r.ok, ...(r.ok ? {} : { message: r.diagnostics.slice(0, 3).map((d) => d.message).join("; ") }), ...((r as { partial?: PartialFence[] }).partial ? { fences: (r as { partial?: PartialFence[] }).partial } : {}),
      refusals: (r as { partialRefusals?: readonly ScrDiagnostic[] }).partialRefusals ?? (r.ok ? [] : r.diagnostics) };
  }, opts);
  // A build no longer asks for project-gen once it ran, or listed the refusals it could not build around: for a linked
  // app, a build of any of its pieces.
  const ran = async (): Promise<void> => {
    const { noteProjectGenRan } = await import("./profile/check.js");
    const npmStatic = config.compile?.["npmStatic"];
    const entries = config.linked ? config.linked.pieces.map((p) => p.entry) : [config.entry];
    for (const entry of entries) await noteProjectGenRan(entry, config.out ?? join(dirname(resolve(config.entry)), ".scriptw", "gen"), Array.isArray(npmStatic) ? npmStatic as string[] : []);
  };
  try { const result = await run; await ran(); return result; } catch (e) { if (listed) await ran(); throw e; }
}

/** project-gen --electron (electron/electron-gen.ts): every layer of an Electron app compiled, and the app to package
 * written with generic loaders. Each layer builds as a release browser build (Node realms with the Node host realm). */
export async function runElectronGen(config: import("./electron/electron-gen.js").ElectronGenConfig, opts: { log?: (line: string) => void } = {}) {
  const { electronGen } = await import("./electron/electron-gen.js");
  return electronGen(config, async (entry, outPath, options) => {
    const r = await compile(entry, { conditions: ["wasmgc"], ...options, outPath, outDir: dirname(outPath) } as CompileRequestOptions);
    return { ok: r.ok, ...(r.ok ? {} : { message: r.diagnostics.slice(0, 3).map((d) => `${d.code ? `${d.code} ` : ""}${d.message}`).join("; ") }), ...((r as { partial?: PartialFence[] }).partial ? { fences: (r as { partial?: PartialFence[] }).partial } : {}) };
  }, opts);
}

/** project-gen --electron --native (electron/electron-native.ts): the whole app compiled into one executable on the
 * native Electron host (the LLVM backend), its pages on the host's Blitz document. */
export async function runElectronNativeGen(config: import("./electron/electron-native.js").ElectronNativeConfig, opts: { log?: (line: string) => void } = {}) {
  const { electronNativeGen } = await import("./electron/electron-native.js");
  return electronNativeGen(config, async (entry, outPath, options) => {
    const put: ScrDiagnostic[] = [];
    const r = await compile(entry, { conditions: ["wasmgc"], ...options, outPath, outDir: dirname(outPath), onDeferred: (d: readonly ScrDiagnostic[]) => put.push(...d) } as CompileRequestOptions);
    const notes = r.notes === undefined ? {} : { notes: r.notes };
    if (!r.ok) return { ok: false, message: r.diagnostics.slice(0, 3).map((d) => `${d.code ? `${d.code} ` : ""}${d.message}${d.loc?.file ? ` (${d.loc.file})` : ""}`).join("; "), ...notes };
    const { binaryPath, assets, partial } = r as { binaryPath?: string; assets?: readonly string[]; partial?: PartialFence[] };
    const deferred = put.map((d) => ({ code: d.code, message: d.message, file: d.loc.file, start: d.loc.start }));
    return { ok: true, ...(binaryPath ? { binaryPath } : {}), ...(assets ? { assets } : {}), ...(partial ? { fences: partial } : {}), ...(deferred.length > 0 ? { deferred } : {}), ...notes };
  }, opts);
}

/** compile() with a project-gen output directory (CompileOptions.profile): its overlay's typed copies (profile/overlay.ts)
 * read in place of the sources they were made from while those are unchanged. The result's `overlay` names the copies
 * read and the stale ones (sources edited since). */
async function compileWithOverlay(entryPath: string, opts: CompileRequestOptions, profileDir: string): Promise<CompileRequestResult> {
  const { readOverlay } = await import("./profile/overlay.js");
  const { profile: _profile, ...others } = opts as CompileRequestOptions & { profile?: string };
  const functionProfile = join(resolve(profileDir), "profile.json");
  // The run's decisions, for the WasmGC build's guarded paths (profile/observed.ts).
  const rest = { ...(existsSync(functionProfile) ? { ...others, functionProfile } : others), observedProfile: resolve(profileDir) };
  const overlay = readOverlay(profileDir);
  if (overlay === null) { const result = await compile(entryPath, rest as CompileRequestOptions); return Object.assign(result, observedSummary(opts)); }
  const outer = getSourceRewrite(), outerIdentity = sourceRewriteIdentity();
  setSourceRewrite(outer ? (path, text) => { const t = outer(path, text) ?? text; return overlay.rewrite(path, t) ?? (t === text ? undefined : t); } : overlay.rewrite);
  const catches = getCatchSetting();
  if (overlay.catchesAnnotated) setCatchSetting("annotated");
  // TypeScript copies of JavaScript modules: files beside their modules for this build alone.
  const { setVirtualSources, virtualSourcesNow } = await import("./frontend/input-tracker.js");
  const virtualBefore = overlay.virtual.size ? setVirtualSources(new Map([...virtualSourcesNow(), ...overlay.virtual])) : null;
  try {
    // The entry is imported by nothing: when it has a TypeScript copy, the build starts from the copy.
    const result = await compile(overlay.copyOf.get(resolve(entryPath)) ?? entryPath, rest as CompileRequestOptions);
    return Object.assign(result, { overlay: { used: [...overlay.used].sort(), stale: [...overlay.stale].sort() }, ...observedSummary(opts) });
  } finally { setSourceRewrite(outer, outerIdentity); setCatchSetting(catches); if (overlay.virtual.size) setVirtualSources(virtualBefore); }
}

/** What a build given a project-gen run used of it (`<out>.observed.json`): the run's member and field sites it read
 * (`used`), the ones it left out (`left`: their files' text is not what the record build read), and those files. A run
 * whose sites were mostly left out guards almost nothing, so callers warn. */
function observedSummary(opts: CompileRequestOptions): { observed?: { used: number; left: number; staleFiles: string[]; missingFiles: string[] } } {
  const outPath = (opts as { outPath?: string }).outPath;
  if (outPath === undefined || !existsSync(`${outPath}.observed.json`)) return {};
  try {
    const r = JSON.parse(readFileSync(`${outPath}.observed.json`, "utf8")) as { sites: { member: number; field: number; stale: number }; files: { stale: string[]; missing: string[] } };
    return { observed: { used: r.sites.member + r.sites.field, left: r.sites.stale, staleFiles: r.files.stale, missingFiles: r.files.missing } };
  } catch { return {}; }
}

/** compile() as a partial build (CompileOptions.partial, partial/partial.ts): a refusal fences the smallest function or
 * declaration that holds it, and the build runs again until it passes. The fences are the result's `partial` and, beside
 * the output, `<out>.partial.json`. */
async function compilePartial(entryPath: string, opts: CompileRequestOptions): Promise<CompileRequestResult> {
  const { buildPartial } = await import("./partial/partial.js");
  const { partial: _partial, ...rest } = opts as CompileRequestOptions & { partial?: boolean };
  const outer = getSourceRewrite(), outerIdentity = sourceRewriteIdentity();
  // The text the checker reads, which the refusals' offsets point into: a .tsx file's JSX is rewritten into calls (with
  // an import before its first line), so its offsets are not the file's on disk, and its fences go into that text. A
  // virtual source (project-gen's TypeScript copy of a JavaScript module) is read as the checker reads it, not from disk.
  const read = (path: string): string => { const raw = virtualSource(path) ?? readFileSync(path, "utf8"); return withSyntaxRewritten(path, outer?.(path, raw) ?? raw); };
  try {
    const { result, fences, rounds, texts, refusals } = await buildPartial(async (rewrite, fenced) => {
      if (rewrite) setSourceRewrite((path, text) => rewrite(path, text) ?? outer?.(path, text), textIdentity([outerIdentity, ...[...fenced].flat()]));
      else setSourceRewrite(outer, outerIdentity);
      return compile(entryPath, rest as CompileRequestOptions) as Promise<CompileRequestResult & { ok: boolean; diagnostics?: ScrDiagnostic[] }>;
    }, read);
    const outPath = (opts as { outPath?: string }).outPath;
    // (A build that stops after lowering, objectIrSink's, writes nothing else: its output folder may not exist yet.)
    if (outPath !== undefined && result.ok) { mkdirSync(dirname(outPath), { recursive: true }); writeMigrationManifest(`${outPath}.partial.json`, JSON.stringify({ rounds, fences }, null, 1) + "\n"); }
    // partialSources: each fenced file's text as compiled (internal; project-gen's overlay copies them).
    // partialRefusals: what the program as written was refused for (internal; project-gen's refusals.json).
    return Object.assign(result, { partial: fences, partialSources: texts, partialRefusals: refusals });
  } finally { setSourceRewrite(outer, outerIdentity); }
}

const textIdentity = (parts: readonly string[]): string => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

/** compile() with the migration rules as a preprocessor (CompileOptions.migrate): plan and verify the edits, compile with
 * them applied through the checker's file shadow, and record them beside the output. */
async function compileMigrated(entryPath: string, opts: CompileRequestOptions, level: MigrationLevel): Promise<CompileRequestResult> {
  const npmStatic = (opts as { npmStatic?: readonly string[] | "auto" }).npmStatic;
  // The edits are checked as the build checks the program: its target, its libraries, its host modules.
  const settings = await compileProgram(entryPath, opts, true);
  if (!settings.ok) return settings;
  const plan = planMigration(entryPath, { level, ...(Array.isArray(npmStatic) ? { npmStatic } : {}) });
  setSourceRewrite(plan.kept.length ? sourceRewriteFor(plan.kept) : null, textIdentity([JSON.stringify(plan.kept)]));
  const catches = getCatchSetting();
  if (plan.catchesAnnotated) setCatchSetting("annotated");
  try {
    const { migrate: _level, ...rest } = opts as CompileRequestOptions & { migrate?: MigrationLevel };
    const result = await compile(entryPath, rest as CompileRequestOptions);
    const outPath = (opts as { outPath?: string }).outPath;
    // (A refused build's list too: it says which edits the refusals are left after.)
    if (outPath !== undefined) writeMigrationManifest(`${outPath}.migrate.json`, JSON.stringify(migrationManifest(plan, level), null, 1) + "\n");
    return result;
  } finally { setSourceRewrite(null); setCatchSetting(catches); }
}

/** Sets the build settings a type check of `entryPath` reads (target, libraries, conditions, host modules) as a WasmGC page
 * build with `opts` sets them, compiling nothing: project-gen's assistant checks each piece of a linked app
 * (profile/linked.ts) as that piece builds. Throws when the options are refused. */
export async function useBuildSettings(entryPath: string, opts: Record<string, unknown>): Promise<void> {
  const settings = await compileProgram(entryPath, { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], projectLib: true, ...opts, outDir: "." } as unknown as CompileRequestOptions, true);
  if (!settings.ok) throw new Error(settings.diagnostics.map((d) => d.message).join("; "));
}

/** The migration rules' plan for `entryPath`, checked as a build with `opts` checks the program (its target, its libraries,
 * its compiled-in packages). A program that uses the DOM and was not said to be a page program is read as one; `browser` in
 * the answer says which it was. */
export async function planBuildMigration(entryPath: string, rules: Omit<MigrationOptions, "npmStatic">, opts: CompileRequestOptions): Promise<MigrationPlan & { browser: boolean }> {
  const npmStatic = (opts as { npmStatic?: readonly string[] | "auto" }).npmStatic;
  const planAs = async (browser: boolean): Promise<MigrationPlan & { browser: boolean }> => {
    const settings = await compileProgram(entryPath, { ...opts, outputKind: "wasmgc", outDir: ".", ...(browser ? { browser: true, dynModel: (opts as { dynModel?: string }).dynModel ?? "native", projectLib: true } : { experimentalTsNativeAny: false }) } as CompileRequestOptions, true);
    if (!settings.ok) throw new Error(settings.diagnostics.map((d) => d.message).join("; "));
    return { ...planMigration(entryPath, { ...rules, ...(Array.isArray(npmStatic) ? { npmStatic } : {}) }), browser };
  };
  const asked = (opts as { browser?: boolean }).browser;
  const plan = await planAs(asked === true);
  return asked === undefined && plan.before?.groups.some((g) => /compiler option to include 'dom'/.test(g.example)) ? planAs(true) : plan;
}

/** Whether this build sets SCRIPTC_UNITS at all (a refused value still takes
 * the full path, so its refusal is the one diagnostic). */
function unitsObserving(): boolean {
  const raw = unitsModeValue();
  return raw !== undefined && raw !== "";
}

/** SCRIPTC_UNITS' gate: separate compilation is a development-build feature,
 * and only M0's observe mode exists. A refused build reports one diagnostic
 * before any load, so it costs nothing. */
function unitsOptionRefusal(entryPath: string, opts: CompileRequestOptions): CompileFailure | null {
  const refusal = unitsModeRefusal(opts.optimization);
  if (refusal === null) return null;
  return {
    ok: false,
    diagnostics: [nativeCodegenDiag("SC3002", refusal.message, entryPath, refusal.hint)],
    sourceTexts: new Map(),
  };
}

export function compile(
  entryPath: string,
  opts: CompileSourceOptions,
): Promise<CompileSourceResult>;
export function compile(entryPath: string, opts: CompileOptions): Promise<CompileExecutableResult>;
export function compile(
  entryPath: string,
  opts: CompileRequestOptions,
): Promise<CompileRequestResult>;
export async function compile(
  entryPath: string,
  opts: CompileRequestOptions,
): Promise<CompileRequestResult> {
  const unitsRefusal = unitsOptionRefusal(entryPath, opts);
  if (unitsRefusal !== null) return unitsRefusal;
  return withBuildCacheSettings(
    {
      ...(opts.cacheDir === undefined ? {} : { dir: opts.cacheDir }),
      ...(opts.cacheMaxMb === undefined ? {} : { maxMb: opts.cacheMaxMb }),
    },
    () => compileRequest(entryPath, opts),
  );
}

async function compileRequest(entryPath: string, opts: CompileRequestOptions): Promise<CompileRequestResult> {
  if (opts.smallCode === true && opts.outputKind === "wasmgc") return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "smallCode is for native builds", entryPath)], sourceTexts: new Map() };
  {
    const profileDir = (opts as { profile?: string }).profile;
    if (profileDir !== undefined) return compileWithOverlay(entryPath, opts, profileDir);
  }
  {
    const migrate = (opts as { migrate?: MigrationLevel }).migrate;
    if (migrate !== undefined) return compileMigrated(entryPath, opts, migrate);
  }
  if ((opts as { partial?: boolean }).partial === true) return compilePartial(entryPath, opts);
  {
    const pieced = await buildWorkerPieces(entryPath, opts);
    if (pieced !== null) return pieced;
  }
  clearCompileSessionCaches();
  const result = await compileProgram(entryPath, opts);
  // A native page program's files reached by URL (frontend/program-assets.ts), which ship beside the executable.
  const assets = programAssets();
  if (result.ok && assets.length > 0) Object.assign(result, { assets });
  // Imports in modules the main process and a page both reach, which resolve as the page's where Node's answer differs.
  // And what lowering noted (frontend/build-notes.ts): members the redefined-members guard cannot cover, and the like.
  const noted = [...resolutionWorldNotes(), ...buildNotes()];
  if (noted.length > 0) Object.assign(result, { notes: [...((result as { notes?: readonly string[] }).notes ?? []), ...noted] });
  return result;
}

/** compile() for one program: its options checked, then lowered and emitted (or restored from the build cache).
 * `settingsOnly` stops once the options are checked and in force: the frontend then reads the program as this build would. */
async function compileProgram(entryPath: string, opts: CompileRequestOptions, settingsOnly = false): Promise<CompileRequestResult> {
  // threads=shared without a link contract of its own (docs/capabilities.md §4.4): the module imports a shared
  // env.memory that every worker's instance runs on, and the entry's exported functions are the calls a host makes on
  // each worker (thread-build.ts). threads=auto needs the single-threaded consumer variant (§4.3), which is not built yet.
  if ((opts as { outputKind?: string }).outputKind === "wasmgc" && !(opts as { wasmLink?: WasmGcLink }).wasmLink) {
    const threads = requestedThreads(opts.capabilities);
    if (threads === "auto")
      return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "threads=auto is not available yet: it builds the threaded module together with a single-threaded variant, which the compiler does not emit yet. Build with threads=shared for cross-origin-isolated pages and Node, and with threads=off (the default) elsewhere", entryPath)], sourceTexts: new Map() };
    if (threads === "shared") {
      if ((opts as { browser?: boolean }).browser)
        return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "threads=shared builds a module for worker instances on one shared memory, which a page program (--browser) is not: build the threaded part as its own module without --browser", entryPath)], sourceTexts: new Map() };
      opts = { ...opts, wasmLink: { exports: entryFunctionExports(entryPath), memory: { ...THREAD_MEMORY } } } as CompileRequestOptions;
    }
  }
  // Browser target: DOM through the page's engine as the island (implies dynamic).
  const browser = Boolean((opts as { browser?: boolean }).browser);
  setBrowserTarget(browser);
  {
    const kind = (opts as { outputKind?: string }).outputKind;
    // Plain IR (`--emit=ir`, no browser target, no object unit or in-process emitter) is what upstream's LLVM emitter
    // reads back (serialized-ir-emission.test.ts): it lowers for the LLVM lane, so it matches an LLVM build's IR.
    const irOnly = kind === "ir" && !browser && opts.objectUnit === undefined && opts.objectIrSink === undefined;
    setLlvmLane(kind === undefined || kind === "exe" || kind === "obj" || kind === "llvm" || kind === "asm" || irOnly);
    setWasmGcLane(kind === "wasmgc");
  }
  // A build for size finds a class's members by computed key in its field table (smaller, slower in tight loops).
  setKeyFieldTables(opts.smallCode === true);
  setPageEngine(opts.host === "quickjs");
  setHostModules((opts as { hostModules?: readonly string[] }).hostModules ?? []);
  setHostCallChecks(opts.hostCallChecks ?? []);
  setNodeHost(browser && (opts as { nodeHost?: boolean }).nodeHost === true);
  setNodeBuiltinsNative((opts as { nodeBuiltins?: string }).nodeBuiltins === "native");
  setNativeDyn(browser && (opts as { dynModel?: string }).dynModel === "native");
  setNativeAny(browser && opts.dynModel === "native" && opts.experimentalTsNativeAny === true);
  setPageBuffersStayPage(browser && opts.dynModel === "native" && opts.experimentalPageBuffersStayPage === true);
  setTsFences((opts as { experimentalTsFences?: boolean }).experimentalTsFences === true && (opts as { release?: boolean }).release !== true);
  setTsUntyped((opts as { experimentalTsUntyped?: boolean }).experimentalTsUntyped === true);
  setUndefinedSlots(opts.experimentalUndefinedSlots !== false);
  setCheckedJsdoc(browser && checkedJsdocRequested(opts));
  setJsxLowering(browser && jsxLoweringRequested(opts));
  setHostHandles(browser && opts.dynModel === "native" && opts.hostHandles === true);
  setStripSourceSites(opts.stripSourceSites === true);
  setSourcePathPrefixMap(opts.sourcePathPrefixMap ?? []);
  // A shipped build names no folder of the machine that built it: a native build that is not a dev build, and a WasmGC
  // release build, show source paths from the repository around the entry. A WasmGC dev build keeps them absolute.
  const shipped = llvmLaneTarget() ? opts.optimization !== "dev" : (opts as { outputKind?: string }).outputKind === "wasmgc" && (opts as { release?: boolean }).release === true;
  const textRoot = opts.sourceTextRoot === false ? null
    : opts.sourceTextRoot !== undefined ? resolve(opts.sourceTextRoot)
      : shipped && opts.sourcePathPrefixMap === undefined ? repositoryAround(entryPath) : null;
  // The root also by its real path: a package's files arrive by their real paths (macOS's /var is /private/var).
  const realTextRoot = textRoot === null ? null : (() => { try { return realpathSync(textRoot); } catch { return textRoot; } })();
  setSourceTextRoot(textRoot, (folder) => existsSync(join(folder, "package.json")), realTextRoot);
  setProjectLib(opts.projectLib === true);
  setDeferredSink(opts.onDeferred ?? null);
  setProcessModules(opts.processModules ?? null);
  setBundledCjsModules(opts.bundledCjsModules ?? null);
  setBundlerJsxRuntimes(opts.jsxRuntimes ?? null);
  setNodeFetchModules(opts.nodeFetchModules ?? null);
  setNodeResolutionModules(opts.nodeResolutionModules?.map((file) => resolve(file)) ?? null);
  setNodeResolutionConditions(opts.nodeResolutionConditions ?? null);
  setNodeWorld(opts.nodeWorld === true);
  setProjectConfig(opts.projectConfig === undefined ? null : resolve(opts.projectConfig));
  setPageWorkerRoots((opts.pageWorkers ?? []).slice(1).map((worker) => resolve(worker.source)));
  setStrictHostModules(opts.strictHostModules === true);
  setHostModuleSchemes(opts.hostModuleSchemes);
  // Class arms are the WasmGC lanes' structural-type model (browser or not): without them a class instance entering a
  // record type is a width copy, which declines a type the class satisfies through a method.
  setInterfaceClassArms(opts.interfaceClassArms ?? (browser || opts.outputKind === "wasmgc"));
  setStrictFrontend(opts.strictFrontend ?? strictFrontendFromEnv());
  // Constructor structs are on by default wherever they apply (a project decision, 2026-10-16: both gates clean, ~15% on
  // compiled React, every generic operation keeps JS semantics); `experimentalJsConstructorStructs: false` opts out.
  if (opts.experimentalJsConstructorStructs === undefined && browser && opts.dynModel === "native" && opts.outputKind === "wasmgc"
    && !(opts as { wasmLink?: WasmGcLink }).wasmLink?.sharedRuntime)
    opts = { ...opts, experimentalJsConstructorStructs: true };
  {
    // define: validated up front (a free dotted name to a JSON value; an object or array is kept as its text).
    const table = new Map<string, DefinedValue>();
    for (const [key, text] of Object.entries(opts.define ?? {})) {
      let value: unknown;
      try { value = JSON.parse(text); } catch { value = undefined; }
      if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(key) || value === undefined)
        return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", `define: '${key}' must be a dotted name mapped to JSON text`, entryPath)], sourceTexts: new Map() };
      table.set(key, value !== null && typeof value === "object" ? { json: JSON.stringify(value) } : value as string | number | boolean | null);
    }
    setDefines(table);
  }
  if ((opts.conditions ?? []).some((c) => typeof c !== "string" || !/^[\w.:-]+$/.test(c) || ["types", "import", "require", "default", "node"].includes(c)))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "conditions: each must be a plain condition name other than the defaults (types, import, require, default, node)", entryPath)], sourceTexts: new Map() };
  setCompileConditions(opts.conditions ?? []);
  // An object (outputKind "ir" with objectUnit), or IR handed to an in-process emitter (objectIrSink), is WasmGC output too.
  // SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY=1: the LLVM lane takes native-any too (the native host island experiment).
  const llvmNativeAny = process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] === "1" && (opts.outputKind === "obj" || opts.outputKind === "exe" || opts.outputKind === "llvm" || opts.outputKind === undefined);
  if ((opts as { nodeBuiltins?: string }).nodeBuiltins === "native" && (opts as { outputKind?: string }).outputKind === "wasmgc") {
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "nodeBuiltins \"native\" needs the LLVM lane: WasmGC has no Node library, so a WasmGC Node realm takes its builtins from the host", entryPath)], sourceTexts: new Map() };
  }
  if (opts.experimentalTsNativeAny && !llvmNativeAny && (!browser || opts.dynModel !== "native" || (opts.outputKind !== "wasmgc" && !(opts.outputKind === "ir" && (opts.objectUnit || opts.objectIrSink)))))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalTsNativeAny requires browser native WasmGC", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalOpaquePageExpandos && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc"))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalOpaquePageExpandos requires browser native WasmGC", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalDynInlineSlots !== undefined && opts.experimentalDynInlineSlots !== 0 && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc"
    || !Number.isInteger(opts.experimentalDynInlineSlots) || opts.experimentalDynInlineSlots < 0 || opts.experimentalDynInlineSlots > 16))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalDynInlineSlots needs browser native WasmGC and an integer 0..16", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalDomMirror && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc" || (opts as { wasmLink?: WasmGcLink }).wasmLink?.sharedRuntime))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalDomMirror requires browser native WasmGC without a shared runtime", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalPageBuffersStayPage && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc" || opts.hostHandles))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalPageBuffersStayPage requires browser native WasmGC without hostHandles", entryPath)], sourceTexts: new Map() };
  // The mirror's "is a compiled value" test knows only the module's own types; the native host's own types (host strings, node handles)
  // would be misclassified as compiled values, a silent wrong-result path.
  if (opts.experimentalDomMirror && opts.hostHandles)
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalDomMirror cannot be combined with hostHandles: the mirror's compiled-value test cannot tell host-owned values (strings, node handles) from compiled ones", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalDynI31 && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc"))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalDynI31 requires browser native WasmGC", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalJsConstructorStructs && (!browser || opts.dynModel !== "native" || opts.outputKind !== "wasmgc"))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalJsConstructorStructs requires browser native WasmGC", entryPath)], sourceTexts: new Map() };
  if (opts.experimentalRelaxedSimd && opts.outputKind !== "wasmgc")
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalRelaxedSimd requires WasmGC output", entryPath)], sourceTexts: new Map() };
  // An intrinsics manifest: each entry resolved, its body hash compared and its equivalence checked under Node before
  // anything compiles (frontend/intrinsic-substitutions.ts); the npm-static rewrites then apply the active ones.
  setIntrinsicSubstitutions([]);
  substitutionReport = null;
  if (opts.intrinsics !== undefined) {
    const caps = opts.capabilities;
    const strictMath = typeof caps === "string" ? /(^|,)math=strict(,|$)/.test(caps) : caps?.math === "strict";
    const compiled = opts.npmStatic === "auto" ? [] : [...opts.npmStatic ?? []];
    const plan = await planSubstitutions(opts.intrinsics, entryPath, compiled, { strictMath });
    if (plan.errors.length)
      return { ok: false, diagnostics: plan.errors.map((e) => intrinsicsDiag(e.message, typeof opts.intrinsics === "string" ? opts.intrinsics : entryPath, e.hint)), sourceTexts: new Map() };
    setIntrinsicSubstitutions(plan.active, plan.leftOut);
    substitutionReport = {
      applied: plan.active.map(({ package: pkg, version, module, target, with: by, precision, body, checked }) => ({ package: pkg, version, module, target, with: by, precision, body, checked })),
      warnings: plan.warnings,
    };
  }
  // The fastMath aliases (frontend/fast-aliases.ts): compiled-in package functions replaced by scriptw's faster kernels,
  // planned and checked as manifest entries are. Not under fastMath: false, math=strict or SCRIPTC_WASMGC_NO_FAST_MATH=1;
  // a function the project's manifest substitutes keeps the manifest's replacement. An alias that does not apply (another
  // version, a changed function, a failed check) leaves the package's own function, quietly: the build never fails on it.
  {
    const caps = opts.capabilities;
    const strictMath = typeof caps === "string" ? /(^|,)math=strict(,|$)/.test(caps) : caps?.math === "strict";
    const compiled = opts.npmStatic === "auto" ? [] : [...opts.npmStatic ?? []];
    if (opts.outputKind === "wasmgc" && opts.fastMath !== false && !strictMath && process.env["SCRIPTC_WASMGC_NO_FAST_MATH"] !== "1"
      && compiled.some((p) => FAST_ALIAS_PACKAGES.has(p))) {
      const plan = await planSubstitutions(FAST_ALIASES, entryPath, compiled, { strictMath });
      const taken = new Set(intrinsicSubstitutions().map((s) => `${s.file}#${s.target}`));
      // Entry numbers past any manifest's: the rewritten module names each replacement by its entry.
      const fast = plan.active.filter((s) => !taken.has(`${s.file}#${s.target}`)).map((s) => ({ ...s, entry: s.entry + 100000 }));
      if (process.env["SCRIPTC_DEBUG_FAST_ALIASES"] === "1") for (const m of [...plan.warnings, ...plan.errors.map((e) => e.message)]) console.error(`fast alias: ${m}`);
      if (fast.length) {
        setIntrinsicSubstitutions([...intrinsicSubstitutions(), ...fast], classesLeftOut());
        const applied = fast.map(({ package: pkg, version, module, target, with: by, precision, body, checked }) => ({ package: pkg, version, module, target, with: by, precision, body, checked }));
        substitutionReport = { applied: [...substitutionReport?.applied ?? [], ...applied], warnings: substitutionReport?.warnings ?? [] };
      }
    }
  }
  // Upload kernels (frontend/upload-kernels.ts): the manifest's packages, or the program, scanned for loops that only
  // feed a GPU upload; in "lower" mode the qualifying ones are rewritten to run on the kernel lane.
  resetUploadKernels();
  const uploadEntries = opts.intrinsics !== undefined ? readIntrinsicsManifest(opts.intrinsics)?.uploadKernels : undefined;
  if (uploadEntries?.length) {
    const where = typeof opts.intrinsics === "string" ? opts.intrinsics : entryPath;
    const kernelLibrary = kernelLibraryFile(entryPath);
    if (opts.outputKind !== "wasmgc" || !opts.outPath)
      return { ok: false, diagnostics: [intrinsicsDiag("intrinsics: uploadKernels needs a WasmGC build with an output path (the generated kernel modules go beside it)", where)], sourceTexts: new Map() };
    if (!kernelLibrary) return { ok: false, diagnostics: [intrinsicsDiag("intrinsics: uploadKernels cannot find the kernel library (scriptw/kernel)", where)], sourceTexts: new Map() };
    const caps = opts.capabilities;
    const strictMath = typeof caps === "string" ? /(^|,)math=strict(,|$)/.test(caps) : caps?.math === "strict";
    const r = planUploadKernels(uploadEntries, { entryPath, compiled: opts.npmStatic === "auto" ? [] : [...opts.npmStatic ?? []], outPath: opts.outPath, kernelLibrary, versionSatisfies, strictMath });
    if (r.errors.length) return { ok: false, diagnostics: r.errors.map((m) => intrinsicsDiag(`intrinsics: ${m}`, where)), sourceTexts: new Map() };
  }
  setBatchRoots(process.env.SCRIPTC_SHARE_TS7_HOST === "1" ? (opts as { batchRoots?: readonly string[] }).batchRoots ?? null : null);
  if (browser) opts = { ...opts, dynamic: true };
  if (settingsOnly) return { ok: true } as CompileRequestResult;
  // `shapeOverlay` reaches the frontend (and its child process) through
  // the environment the overlay reads.
  const overlayEnv = process.env["SCRIPTC_SHAPE_OVERLAY"];
  if (opts.shapeOverlay !== undefined)
    process.env["SCRIPTC_SHAPE_OVERLAY"] = opts.shapeOverlay ? "1" : "0";
  const frontendInputs = new FrontendInputTracker();
  const warnings: CompileWarningSink = { warnings: [], sourceTexts: null };
  // compileTracked starts it for a build with no earlier build of the same invocation.
  const frontendProcess = preparesInChildProcess(opts) ? new FrontendProcess() : undefined;
  try {
    const result = await frontendInputs.run(() =>
      compileTracked(entryPath, opts, frontendInputs, warnings, frontendProcess),
    );
    return withCompileWarnings(result, warnings, opts.strict === true);
  } finally {
    setLibDiagnosticsStore(null);
    frontendProcess?.release();
    if (opts.shapeOverlay !== undefined) {
      if (overlayEnv === undefined) delete process.env["SCRIPTC_SHAPE_OVERLAY"];
      else process.env["SCRIPTC_SHAPE_OVERLAY"] = overlayEnv;
    }
  }
}

/** Divergence warnings collected while a compile lowers (none when a cache
 * hit skips lowering), and the Node islands the build ran. */
interface CompileWarningSink {
  warnings: ScrDiagnostic[];
  sourceTexts: Map<string, string> | null;
  islands?: { packages: string[]; modules: string[] };
  /** What the build's frontend pass lowered (CompileWarnings.stats). */
  stats?: LowerStats;
}

/** The Node islands a build ran, stored with its cache entry so a cache hit
 * reports them again (a runner reads them to tell an island pass from a
 * native one). */
function islandFields(sink: CompileWarningSink | undefined): {
  islands?: { packages: string[]; modules: string[] };
} {
  return sink?.islands === undefined ? {} : { islands: sink.islands };
}

/** Every warning the build reported, stored with its cache entry so a cache
 * hit repeats them exactly: a hit skips lowering, and skipping it must not
 * hide a diagnostic the cold build prints. The texts their frames render from
 * ride along for the files the frontend rewrote (its JSX): the file on disk
 * no longer holds the positions the warnings name. */
function warningFields(sink: CompileWarningSink | undefined): {
  warnings?: ScrDiagnostic[];
  warningTexts?: ReadonlyMap<string, string>;
} {
  const warnings = sink?.warnings ?? [];
  if (warnings.length === 0) return {};
  const texts = new Map<string, string>();
  for (const w of warnings) {
    const text = sink?.sourceTexts?.get(w.loc.file);
    if (text !== undefined) texts.set(w.loc.file, text);
  }
  return { warnings, ...(texts.size === 0 ? {} : { warningTexts: texts }) };
}

/** The profile match of a --profile-use build's program object, for its
 * artifact and its executable cache entry, which a cache hit reports again. */
function profileMatchField(object: NativeProgramObject | null): {
  profileMatch?: NativeProfileMatch;
} {
  return object?.profileMatch === undefined ? {} : { profileMatch: object.profileMatch };
}

/** The partitions a divided module's executable was linked from, for its
 * executable cache entry (executable/executable-cache.ts). */
function partitionsField(object: NativeProgramObject | null): { partitions?: number } {
  return object?.partitions === undefined ? {} : { partitions: object.partitions };
}

function withCompileWarnings<T extends CompileRequestResult>(
  result: T,
  sink: CompileWarningSink,
  strict: boolean,
): T {
  if (!result.ok) return result;
  const islands = sink.islands === undefined ? {} : { islands: sink.islands };
  const stats = sink.stats === undefined ? {} : { stats: sink.stats };
  // SC6107 is strict mode's finding. The build stores it with its warnings,
  // so a --strict build answered from an ordinary build's cache entry still
  // sees it; the ordinary result a caller reads leaves it out.
  const warnings = strict
    ? sink.warnings
    : sink.warnings.filter((warning) => warning.code !== "SC6107");
  if (warnings.length === 0) return { ...result, ...islands, ...stats };
  return {
    ...result,
    warnings,
    sourceTexts: sink.sourceTexts ?? new Map(),
    ...islands,
    ...stats,
  };
}

/** Build-time API compatibility fence: a caller's existing CompileOptions
 * variable must retain the executable result aliases without narrowing. */
async function assertCompileOptionsCompatibility(
  entryPath: string,
  opts: CompileOptions,
): Promise<void> {
  const result = await compile(entryPath, opts);
  if (result.ok) {
    const binaryPath: string = result.binaryPath;
    void binaryPath;
  }
}
void assertCompileOptionsCompatibility;

/** The historical exported CompileResult itself remains executable-shaped. */
function assertCompileResultCompatibility(result: CompileResult): void {
  if (result.ok) {
    const binaryPath: string = result.binaryPath;
    void binaryPath;
  }
}
void assertCompileResultCompatibility;

function executableNativeFeatures(
  mod: IrModule,
  backend: "llvm",
  /** --dynamic: the program links the embedded engine island. */
  dynamic: boolean,
  optimization: NativeOptimization,
  largePages: boolean,
  strip: boolean,
  knownRuntimeFeatures?: RuntimeFeatures,
  hostIsland = false,
): EarlyExecutableNativeFeatures {
  const link = executableLinkFeatures(
    mod,
    dynamic || hostIsland,
    largePages,
    carriesDebugSources(optimization, strip),
    nativeCodegenTarget()?.objectFormat === "coff",
    knownRuntimeFeatures,
  );
  const features = {
    backend,
    ...optimizationField(optimization),
    // The host island answers the page in place of the engine island
    // (host-island.ts); the requirement table turns on what it links with.
    // Its `fetch` is the host's too: the runtime's fetch unit links only for a static fetch (moduleFetchesNatively).
    ...(hostIsland ? withRequiredLinkFeatures({ ...link, fetch: moduleFetchesNatively(mod), hostIsland: true }) : link),
    // The host services the program reaches, for the host pack's set (host-features.ts).
    ...(hostIsland ? { hostReach: hostReach(mod) } : {}),
  };
  // The executable cache record spells every boolean key (BOOLEAN_NATIVE_KEYS
  // in executable-cache.ts), and mutableBuffers is optional in the link
  // features so that a program without the fact keeps its link identity.
  return { ...features, mutableBuffers: features.mutableBuffers === true };
}

/** A page program's link features with those of its worker pieces: one link serves the program and the pieces beside
 * it, so a runtime unit or a host service that only a worker reaches links too. */
function withWorkerPieceFeatures(
  program: EarlyExecutableNativeFeatures,
  pieces: readonly { features?: EarlyExecutableNativeFeatures }[],
): EarlyExecutableNativeFeatures {
  const merged = { ...program };
  for (const { features } of pieces) {
    if (features === undefined) continue;
    const { backend: _backend, optimization: _optimization, hostReach: reach, ...link } = features;
    for (const name of Object.keys(link) as (keyof NativeLinkFeatures)[]) {
      if (link[name] === true) merged[name] = true;
    }
    if (reach !== undefined) merged.hostReach = merged.hostReach === undefined ? reach : mergeHostReach(merged.hostReach, reach);
  }
  return merged;
}

/** The host options of a compile (host-island.ts). */
function hostLinkOptions(opts: CompileRequestOptions): HostLinkOptions {
  return {
    ...(opts.host === undefined ? {} : { host: opts.host }),
    ...(opts.hostLib === undefined ? {} : { hostLib: opts.hostLib }),
    ...(opts.hostLibWasm === undefined ? {} : { hostLibWasm: opts.hostLibWasm }),
    ...(opts.hostLibNet === undefined ? {} : { hostLibNet: opts.hostLibNet }),
    ...(opts.hostLinkArgs === undefined ? {} : { hostLinkArgs: opts.hostLinkArgs }),
    ...(opts.hostFeatures === undefined ? {} : { hostFeatures: opts.hostFeatures }),
    ...(opts.wasmJit === true ? { wasmJit: true } : {}),
    ...(opts.explainHost === true ? { explainHost: true } : {}),
  };
}

/** The emitter options upstream's driver passes for an executable's code
 * (and for textual output, which shows that code): sanitizer attributes,
 * the low allocator window, inline refcount fast paths for optimized
 * builds, the start-up section and the x86-64-v3 copies of --cpu-dispatch. */
/** What a native build does with its functions' profile (profile/functions.ts): counts them, or compiles the cold ones for
 * size (`smallCode`: all but the hot ones). A profile without `functions` (a page's types) changes nothing here. */
function nativeFunctionProfile(mod: IrModule, opts: CompileRequestOptions, entryPath: string, sourceTexts: ReadonlyMap<string, string>): { module: IrModule; options: Partial<LlvmTargetOptions> } {
  const texts = new Map<string, string | undefined>();
  const textOf = (file: string): string | undefined => {
    if (!texts.has(file)) { let t = sourceTexts.get(file); try { t ??= readFileSync(file, "utf8"); } catch { /* a generated module */ } texts.set(file, t); }
    return texts.get(file);
  };
  const from = (root: string) => (file: string): string => relative(root, file).split(sep).join("/");
  if (opts.profileRecord === true) {
    const root = resolve(opts.profileRoot ?? dirname(resolve(entryPath))), counted = countFunctions(mod, textOf, from(root));
    return { module: counted.module, options: { countedFunctions: { program: from(root)(resolve(entryPath)), functions: counted.functions } } };
  }
  if (opts.optimization === "dev") return { module: mod, options: {} };
  const profile = opts.functionProfile === undefined ? {} : JSON.parse(readFileSync(opts.functionProfile, "utf8")) as { root?: string; functions?: FunctionDecision[] };
  if (profile.functions === undefined && opts.smallCode !== true) return { module: mod, options: {} };
  const root = resolve(dirname(opts.functionProfile ?? entryPath), profile.root ?? ".");
  return { module: mod, options: { coldFunctions: coldFunctions(mod, profile.functions ?? [], textOf, from(root), opts.smallCode === true) } };
}

function nativeEmissionOptions(
  opts: CompileRequestOptions,
  buildPlatform: string,
): Partial<LlvmTargetOptions> {
  const sanitize = opts.sanitize === true;
  return {
    objectAudit: sanitize,
    sanitizeAttributes: sanitize,
    lowRegion: lowRegionTarget(buildPlatform, sanitize),
    startupSection: buildPlatform === "linux",
    ...inlineRcOption(opts.optimization, sanitize),
    ...(opts.cpuDispatch === true ? { cpuDispatch: true } : {}),
    ...targetCpuField(opts.targetCpu),
  };
}

/** Install the run-time data files of the selected runtime pack beside an
 * executable this build linked while features.intl is true (ICU's
 * icudt78l.dat). Every path that produces an Intl executable calls it: the
 * pack link path installs them from its own selection (linker.ts), and the
 * C-source path — sanitized builds, and links that do not start from a
 * program object — compiles the runtime itself and would otherwise leave a
 * binary whose Intl forms throw at run time for want of data. */
async function installRuntimeDataBesideExecutable(
  features: EarlyExecutableNativeFeatures,
  outPath: string,
): Promise<void> {
  const pack = await intlRuntimePack(features);
  if (pack !== null) await installRuntimeDataFiles(pack, outPath);
}

/** The host target's runtime pack selection for an Intl program, or null
 * when the program does not use Intl or the build has no host target. */
async function intlRuntimePack(
  features: EarlyExecutableNativeFeatures,
): Promise<RuntimePackSelection | null> {
  if (features.intl !== true) return null;
  const target = nativeCodegenTarget();
  if (target === null) return null;
  return loadRuntimePack({
    target,
    features,
    optimization: features.optimization ?? "release",
  });
}

/** The pack's ICU archive and the include root of the ICU headers it ships
 * (`<root>/unicode/*.h`), both verified by loadRuntimePack, for the
 * C-source path to link and compile scr_intl.c against. Null when the pack
 * lists no headers: that path then builds ICU from its fetched release. */
function runtimePackIcuInputs(
  pack: RuntimePackSelection | null,
): { archive: string; include: string } | null {
  if (pack === null) return null;
  const header = pack.selectedHeaderArtifacts[0];
  const index = pack.selectedArchiveArtifacts.findIndex(
    (artifact) => "id" in artifact && artifact.id === "icu",
  );
  if (header === undefined || index < 0) return null;
  return {
    archive: pack.archives[index]!,
    include: join(pack.root, dirname(dirname(header.path))),
  };
}

async function compileExecutableNative(
  features: EarlyExecutableNativeFeatures,
  llvmPath: string,
  outPath: string,
  sanitize: boolean,
  ffi: FfiProfile | null,
  windowsSubsystem?: WindowsSubsystem,
  strip?: boolean,
  staticLink = false,
  programSplit: ReturnType<typeof splitLlvmProgram> = null,
  programObjectDependencies: readonly NativeArtifactDependency[] = [],
  onArtifactReady?: NonNullable<Parameters<typeof compileExternalC>[0]["onArtifactReady"]>,
  programPartitions: readonly string[] = [],
  profileGenerate = false,
  /** The kept LLVM text's shared name, when `llvmPath` is the build's private copy of it
   * (BuildSources): the spelling clang sees and native cache keys name. */
  llvmVisiblePath?: string,
  profileLayout = false,
  hugeText = true,
  startupSymbols: readonly string[] = [],
  /** A native page program's host (host-island.ts): its options and the services it reaches. */
  host: HostLinkOptions = {},
  /** The android-main output: one shared library the NDK's clang links (android-main.ts). */
  androidMain = false,
  /** smallCode: identical-code folding where the linker supports it. */
  small = false,
): Promise<void> {
  const programIsObject = /\.(?:o|obj)$/.test(llvmPath);
  const codegenTarget = programIsObject && !sanitize ? nativeCodegenTarget() : null;
  if (androidMain && codegenTarget === null) {
    throw new RuntimePackError(
      "the android-main output links against the precompiled Android runtime pack; this build compiles the runtime from source (--sanitize)",
      "unsupported",
    );
  }
  // android-main: the NDK's clang links one shared library (android-main.ts).
  const versionScript = androidMain ? `${outPath}.version-script` : null;
  const runtimePackTarget = codegenTarget !== null && versionScript !== null
    ? androidMainTarget(codegenTarget, await writeAndroidMainVersionScript(versionScript), process.env, features.hostIsland === true)
    : codegenTarget;
  if (runtimePackTarget !== null) {
    try {
    const { hostReach: reach, ...linkFeatures } = features;
    const plan = await createNativeLinkPlan({
      target: runtimePackTarget,
      programObject: llvmPath,
      programPartitions,
      outPath,
      features: linkFeatures,
      ffi,
      optimization: features.optimization ?? "release",
      ...(strip ? { strip: true } : {}),
      ...(small && features.optimization !== "dev" ? { small: true } : {}),
      ...(staticLink ? { staticLink: true } : {}),
      ...(windowsSubsystem === undefined ? {} : { windowsSubsystem }),
      ...(profileGenerate ? { profileGenerate: true } : {}),
      ...(profileLayout ? { profileLayout: true } : {}),
      ...(hugeText ? {} : { hugeText: false }),
      ...(startupSymbols.length === 0 ? {} : { startupSymbols }),
      programObjectDependencies,
      host: reach === undefined ? host : { ...host, reach },
    });
    const cacheableLinker =
      onArtifactReady !== undefined &&
      !(small && runtimePackTarget.platform === "darwin") &&
      platformLinkerSupportsPersistentCache(process.env, runtimePackTarget);
    await linkNativeExecutable(plan, {
      // A caller-selected linker can be a mutable wrapper with hidden inputs,
      // and a PATH-selected `clang` can be one too. A mutable linker search
      // environment likewise names transitive files that the top-level
      // dependency snapshot cannot prove. Only a direct driver in a stable
      // link environment may publish a reusable final executable.
      //
      // An FFI profile's inputs are provable: its libraries are plan inputs
      // and dependency paths, and the objects, archives, and system libraries
      // the driver resolves for them are in the pre-link trace the publish
      // checks (objectLinkerDependencyPaths). A profile whose inputs the trace
      // cannot name leaves the proof null, and the build publishes nothing.
      ...(cacheableLinker ? { onArtifactReady } : {}),
    });
    return;
    } finally {
      if (versionScript !== null) await rm(versionScript, { force: true });
    }
  }
  let partitionDirectory: string | null = null;
  let effectiveProgramSplit = programSplit;
  if (
    effectiveProgramSplit === null &&
    !programIsObject &&
    features.optimization === "dev" &&
    features.backend === "llvm"
  ) {
    if (sanitize) {
      // The helper's text partitioner emits only the declarations each
      // partition references, so a large debug module becomes partitions
      // instead of several copies of every declaration. Sharding is an
      // optimization: an installation without the helper keeps the
      // in-process splitter below.
      const partitioned = await splitSanitizedProgramFile(llvmPath).catch((error: unknown) => {
        if (error instanceof NativeCodegenError && error.diagnosticCode === "SC3003") return null;
        throw error;
      });
      if (partitioned !== null) {
        effectiveProgramSplit = partitioned;
        partitionDirectory = partitioned.directory;
      }
    }
    effectiveProgramSplit ??= splitLlvmProgramFile(llvmPath);
  }
  if (programIsObject)
    throw new InternalCompilerError("program objects must link against a precompiled runtime pack");
  if (staticLink)
    throw new InternalCompilerError("--static executables link against a precompiled runtime pack");
  // The source-TU link (sanitized builds) compiles the runtime from source;
  // it has no host-island route yet.
  if (features.hostIsland === true) {
    throw new RuntimePackError(
      "the host island links only against a precompiled runtime pack; this build compiles the runtime from source (--sanitize)",
      "unsupported",
      "build without --sanitize, or with --host=quickjs",
    );
  }
  const intlPack = await intlRuntimePack(features);
  const icuPack = runtimePackIcuInputs(intlPack);
  await compileExternalC({
    ...(llvmVisiblePath === undefined || llvmVisiblePath === llvmPath
      ? { cPath: llvmPath }
      : { cPath: llvmVisiblePath, cSourcePath: llvmPath }),
    outPath,
    cacheIdentity: "scriptc-generated-v1",
    ...optimizationField(features.optimization),
    ...(strip ? { strip: true } : {}),
    ...(windowsSubsystem === undefined ? {} : { windowsSubsystem }),
    ...(effectiveProgramSplit === null
      ? {}
      : {
          programShards: effectiveProgramSplit.shards,
          programPublicSymbols: effectiveProgramSplit.publicSymbols,
        }),
    sanitize,
    // --dynamic: the embedded engine island links into the runtime the source build compiles.
    dynamic: features.dynamic,
    regex: features.regex,
    copying: features.copying,
    textDecoderLegacy: features.textDecoderLegacy,
    bigintBytes: features.bigintBytes,
    fileHandle: features.fileHandle,
    fetch: features.fetch,
    netIsland: features.netIsland,
    ...(features.eventTarget ? { eventTarget: true } : {}),
    ...(features.wasm ? { wasm: true } : {}),
    ...(features.warningReplace ? { warningReplace: true } : {}),
    ...(features.promiseRejectDyn ? { promiseRejectDyn: true } : {}),
    ...(jsObjectModelFact(features) ? { jsObjectModel: true } : {}),
    ...(features.mutableBuffers === true ? { mutableBuffers: true } : {}),
    ...(features.fsFlags ? { fsFlags: true } : {}),
    ...(features.fsExistsValue ? { fsExistsValue: true } : {}),
    ...(features.moduleCompileCache ? { moduleCompileCache: true } : {}),
    ...(features.sourceMap ? { sourceMap: true } : {}),
    ...(features.fnMemberProps ? { fnMemberProps: true } : {}),
    ...(features.fsBytesWrites ? { fsBytesWrites: true } : {}),
    ...(features.strdecDyn ? { strdecDyn: true } : {}),
    ...(features.processExtras ? { processExtras: true } : {}),
    ...(features.streamWriteErrors ? { streamWriteErrors: true } : {}),
    ...(features.stdioObject ? { stdioObject: true } : {}),
    ...(features.ttyColors ? { ttyColors: true } : {}),
    ...(features.consoleOptions ? { consoleOptions: true } : {}),
    ...(features.streamPipeEvents ? { streamPipeEvents: true } : {}),
    // The IncomingMessage body bridge (SCR_HTTP_BODY_ITER): the same fact
    // executableLinkFeatures selects the pack's variant with.
    ...(features.httpBodyIter ? { httpBodyIter: true } : {}),
    ...(features.assertIfErrorDyn ? { assertIfErrorDyn: true } : {}),
    ...(features.fsStreamSignal ? { fsStreamSignal: true } : {}),
    ...(features.nodeIsland ? { nodeIsland: true } : {}),
    ...(features.moduleNamespace ? { moduleNamespace: true } : {}),
    ...(features.moduleNamespaceDyn ? { moduleNamespaceDyn: true } : {}),
    ...(features.moduleClass ? { moduleClass: true } : {}),
    ...(features.primitiveWrapper ? { primitiveWrapper: true } : {}),
    ...(features.iteratorProto ? { iteratorProto: true } : {}),
    zlib: features.zlib,
    ...(features.brotli ? { brotli: true } : {}),
    ...(features.zstd ? { zstd: true } : {}),
    ...(features.intl ? { intl: true } : {}),
    ...(icuPack === null ? {} : { icuPack }),
    assert: features.assert,
    inspect: features.inspect,
    dynInvoke: features.dynInvoke,
    dc: features.dc,
    dynAsync: features.dynAsync,
    ...(features.fsOpenAsBlob ? { fsOpenAsBlob: true } : {}),
    ...(features.dynTier ? { dynTier: true } : {}),
    ...(features.promiseGeneric ? { promiseGeneric: true } : {}),
    ...(features.streamDyn ? { streamDyn: true } : {}),
    ...(features.handleProps ? { handleProps: true } : {}),
    ...(features.childLifecycle ? { childLifecycle: true } : {}),
    ...(features.processFeatures ? { processFeatures: true } : {}),
    ...(features.islandChild ? { islandChild: true } : {}),
    ...(features.childOptionExt ? { childOptionExt: true } : {}),
    ...(features.cluster ? { cluster: true } : {}),
    ...(features.spawnCaptureBytes ? { spawnCaptureBytes: true } : {}),
    ...(features.childErrorFields ? { childErrorFields: true } : {}),
    ...(features.childStreamFlow ? { childStreamFlow: true } : {}),
    ...(features.declAdopt ? { declAdopt: true } : {}),
    ...(features.typeOrigins ? { typeOrigins: true } : {}),
    ...(features.conversionTrace ? { conversionTrace: true } : {}),
    ...(features.dynForAwait ? { dynForAwait: true } : {}),
    ...(features.dynCollections ? { dynCollections: true } : {}),
    ...(features.dynIntegrityQueries ? { dynIntegrityQueries: true } : {}),
    ...(features.reflectProtoTarget ? { reflectProtoTarget: true } : {}),
    ...(features.classTestPrototype ? { classTestPrototype: true } : {}),
    ...(features.recordSourceDelete ? { recordSourceDelete: true } : {}),
    ...(features.recordViewFrozen ? { recordViewFrozen: true } : {}),
    ...(features.genBind ? { genBind: true } : {}),
    ...(features.genReceiver ? { genReceiver: true } : {}),
    ...(features.recordSourceGet ? { recordSourceGet: true } : {}),
    ...(features.arrJoinStr ? { arrJoinStr: true } : {}),
    ...(features.eventsOnceSignal ? { eventsOnceSignal: true } : {}),
    ...(features.mime ? { mime: true } : {}),
    ...(features.sqlite ? { sqlite: true } : {}),
    ...(features.largePages ? { largePages: true } : {}),
    ...(features.webStreams ? { webStreams: true } : {}),
    ...(features.fsWebStream ? { fsWebStream: true } : {}),
    ...(features.fsUtf8Stream ? { fsUtf8Stream: true } : {}),
    // The C-source link (a sanitized build) compiles the runtime itself, so it
    // needs the same Blob/File body define the runtime pack selects.
    ...(features.webBodies ? { webBodies: true } : {}),
    ...(features.abortSignal ? { abortSignal: true } : {}),
    ...(features.utilTiming ? { utilTiming: true } : {}),
    ...(features.utilMarkPromiseAsHandled ? { utilMarkPromiseAsHandled: true } : {}),
    ...(features.utilTraceSigInt ? { utilTraceSigInt: true } : {}),
    ...(features.dynBuffer ? { dynBuffer: true } : {}),
    ...(features.fsPathValue ? { fsPathValue: true } : {}),
    ...(features.builtinValues ? { builtinValues: true } : {}),
    ...(features.stdlibPrototypeValue ? { stdlibPrototypeValue: true } : {}),
    ...(features.dataViewPrototypeValue ? { dataViewPrototypeValue: true } : {}),
    ...(features.hostAbsentGlobals ? { hostAbsentGlobals: true } : {}),
    ...(features.deferredFence ? { deferredFence: true } : {}),
    ...(features.functionOwnWrite ? { functionOwnWrite: true } : {}),
    ...(features.arrayLikeDispatch ? { arrayLikeDispatch: true } : {}),
    ...(features.builtinMethodValue ? { builtinMethodValue: true } : {}),
    ...(features.computedRequire ? { computedRequire: true } : {}),
    events: features.events,
    emitter: features.emitter,
    symbol: features.symbol,
    bigint: features.bigint,
    ...(features.bigstats ? { bigstats: true } : {}),
    searchParams: features.searchParams,
    qs: features.qs,
    utilPromisify: features.utilPromisify,
    dynBuiltinClass: features.dynBuiltinClass,
    dynBuiltinStream: features.dynBuiltinStream,
    parseArgs: features.parseArgs,
    stream: features.stream,
    net: features.net,
    http: features.http,
    http2: features.http2,
    dgram: features.dgram,
    dnsPromises: features.dnsPromises,
    dnsResolve: features.dnsResolve,
    dgramDyn: features.dgramDyn,
    textCodecDyn: features.textCodecDyn,
    watch: features.watch,
    watchFile: features.watchFile,
    watchEvents: features.watchEvents,
    foreignFfi: features.foreignFfi,
    ...(features.workers ? { workers: true } : {}),
    ...(features.youngNursery ? { youngNursery: true } : {}),
    nodeTest: features.nodeTest,
    tls: features.tls,
    tlsCa: features.tlsCa,
    cipher: features.cipher,
    ecdh: features.ecdh,
    dh: features.dh,
    argon2: features.argon2 || features.webcrypto,
    mlkem: features.mlkem,
    pki: features.pki,
    ed25519: features.ed25519,
    x509: features.x509,
    webcrypto: features.webcrypto,
    perfLoop: features.perfLoop,
    ...(features.urlPattern ? { urlPattern: true } : {}),
    ...(features.webSocket ? { webSocket: true } : {}),
    ...(onArtifactReady === undefined ? {} : { onArtifactReady }),
    ...(ffi === null
      ? {}
      : {
          linkInputs: ffi.libraries,
          systemLibraries: ffi.systemLibraries,
          frameworks: ffi.frameworks,
        }),
  }).finally(() => {
    if (partitionDirectory === null) return;
    try {
      rmSync(partitionDirectory, { recursive: true, force: true });
    } catch {
      // The artifact is written; a leftover private directory must not fail a
      // build whose result is already decided.
    }
  });
  if (intlPack !== null) await installRuntimeDataFiles(intlPack, outPath);
}

/** The program object the native helper compiled, with the further
 * partition objects linked after it. */
interface NativeProgramObject {
  linkPath: string;
  /** Further partition objects linked after linkPath. */
  partitionPaths: string[];

  /** The partitions the helper compiled (nativeBuildPartitions). Absent when
   * the link took one object the helper did not compile from partitions. */
  partitions?: number;
  artifactPath: string;
  dependencies: NativeArtifactDependency[];
  profileMatch?: NativeProfileMatch;
}

async function emitNativeProgramObject(
  entryPath: string,
  opts: CompileRequestOptions,
  llvm: LlvmInput,
  profile: NativeProfileOptions | undefined,
): Promise<NativeProgramObject> {
  const stem = basename(entryPath).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "");
  const artifactPath = join(opts.outDir, `${stem}.helper.o`);
  // compileExecutableNative recognizes object inputs by suffix. The random
  // private name isolates concurrent builds; retain .o so the driver links
  // it rather than attempting to compile it as source.
  const linkPath = `${privateSiblingPath(artifactPath, "native-program-object")}.o`;
  // The validated program-object artifact is a single object by contract.
  const target = nativeCodegenTarget();
  const single = opts.nativeProgramObject === true || target === null;
  const partitions = nativeBuildPartitions(llvmInputBytes(llvm), {
    singleObject: single,
    cpuDispatch: opts.cpuDispatch === true,
    unoptimized: opts.optimization === "dev",
  });
  try {
    const artifact = await emitNativeArtifact({
      outputPath: linkPath,
      llvm,
      outputKind: "obj",
      sourcePath: entryPath,
      optimization: opts.optimization === "dev" ? "0" : "2",
      dispatchOpt: generatedDispatchOptFor(opts.optimization),
      ...(opts.sanitize === undefined ? {} : { sanitize: opts.sanitize }),
      ...(foldsEqualFunctions(opts) ? { addressSignificance: true } : {}),
      partitions,
      ...(profile === undefined ? {} : { profile }),
    });
    // A divided module's count depends on the host's thread count, which chose
    // it, so the executable cache entry records the count a later build
    // compares again (executable/executable-cache.ts).
    return {
      linkPath,
      partitionPaths: artifact.outputPaths.slice(1),
      ...(single ? {} : { partitions }),
      artifactPath,
      dependencies: artifact.dependencies,
      ...(artifact.profileMatch === undefined ? {} : { profileMatch: artifact.profileMatch }),
    };
  } catch (error) {
    await removeNativeProgramObject(linkPath, nativePartitionPaths(linkPath, partitions));
    throw error;
  }
}

/** Whether the program's link folds equal functions (lld.ts), which needs its objects' address-significance tables. */
function foldsEqualFunctions(opts: CompileRequestOptions): boolean {
  const target = opts.smallCode === true && opts.optimization !== "dev" ? nativeCodegenTarget() : null;
  return target !== null && foldingLinkerArgs(target).length !== 0;
}

async function removeNativeProgramObject(
  linkPath: string,
  partitionPaths: readonly string[],
): Promise<void> {
  await Promise.all(
    [linkPath, ...partitionPaths].map((path) => rm(path, { force: true }).catch(() => undefined)),
  );
}

/** The request's profile. An indexed profile and the block-count file beside
 * it are read here so every cache keys their bytes. */
async function readNativeProfile(
  opts: CompileRequestOptions,
): Promise<NativeProfileOptions | undefined> {
  const generate = opts.profileGenerate;
  if (opts.profileUse === undefined) return generate === undefined ? undefined : { generate };
  const path = resolve(opts.profileUse);
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (err) {
    throw new Error(
      `cannot read --profile-use file ${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const blocksPath = profileBlocksPath(path);
  const blockBytes = existsSync(blocksPath) ? await readFile(blocksPath) : null;
  const use = {
    path,
    digest: createHash("sha256").update(bytes).digest("hex"),
    contextSensitive: profileHasContextCounts(bytes),
    ...(blockBytes === null
      ? {}
      : {
          blocks: {
            path: blocksPath,
            digest: createHash("sha256").update(blockBytes).digest("hex"),
          },
        }),
  };
  const recordBlocks = recordProfileBlocksPath(process.env);
  return {
    ...(generate === undefined ? {} : { generate }),
    use,
    ...(recordBlocks === undefined ? {} : { recordBlocks: resolve(recordBlocks) }),
  };
}

/** The start-up symbols the module a build links carries (function-layout.ts).
 * A layout without a start-up tier has none, and then the module text need not
 * be read at all. */
async function startupSymbolsOfModule(
  opts: CompileRequestOptions,
  path: string,
): Promise<string[]> {
  if (!hasStartupTier((await readFunctionLayout(opts)).functionLayout)) return [];
  const parts = await readTextParts(path);
  return [...startupSymbolsOf(parts), ...startupCalleesOf(parts)];
}

/** The program functions a `--cpu-dispatch` build's profile names, when the
 * build uses one: emission copies only these, with the functions whose loop
 * x86-64-v3 widens. The profile names a function of a source file
 * `<file>;<name>`, and a profile collected before the build stopped copying
 * while recording names its copies `<name>.base`/`<name>.v3`, so both are
 * dropped here. Undefined without a profile, or when the helper cannot
 * report its functions. */
async function cpuCopyFunctions(
  opts: CompileRequestOptions,
): Promise<ReadonlySet<string> | undefined> {
  if (opts.cpuDispatch !== true || opts.profileUse === undefined) return undefined;
  const names = await readProfileFunctionNames(resolve(opts.profileUse));
  if (names === null) return undefined;
  const functions = new Set<string>();
  for (const name of names) {
    const local = name.slice(name.lastIndexOf(";") + 1).replace(/\.(?:base|v3)$/, "");
    if (local !== "") functions.add(local);
  }
  // A profile the helper read but that names no function of the program
  // leaves the build its own rule rather than copying nothing.
  return functions.size === 0 ? undefined : functions;
}

/** The digest of the request's function layout file, which keys the
 * executable cache: the layout changes the code's order, not its frontend
 * input. */
async function functionLayoutKey(opts: CompileRequestOptions): Promise<string | undefined> {
  if (opts.functionLayout === undefined) return undefined;
  const path = resolve(opts.functionLayout);
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (err) {
    throw new Error(
      `cannot read function layout ${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return createHash("sha256").update(bytes).digest("hex");
}

/** The request's function layout. */
async function readFunctionLayout(
  opts: CompileRequestOptions,
): Promise<{ functionLayout?: FunctionLayout }> {
  if (opts.functionLayout === undefined) return {};
  const path = resolve(opts.functionLayout);
  const bytes = await readFile(path);
  return {
    functionLayout: parseFunctionLayout(
      (path.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8"),
    ),
  };
}

function usesPrecompiledRuntimePack(opts: CompileRequestOptions, backend: "llvm"): boolean {
  if (backend !== "llvm" || opts.sanitize === true || process.env["SCRIPTC_FETCH_CURL"] === "1")
    return false;
  return nativeCodegenTarget() !== null;
}

function runtimePackDiagnostic(error: RuntimePackError, entryPath: string): ScrDiagnostic {
  return nativeCodegenDiag(
    error.code === "unsupported" ? "SC3002" : "SC3003",
    error.message,
    entryPath,
    error.hint,
  );
}

/** The unit store of a Node-hosted build (unit-reuse.ts), keyed by the
 * compiler, the entry, the options that reach lowering and the target
 * platform. */
async function nodeUnitStore(
  entryPath: string,
  opts: CompileRequestOptions,
  ffi: FfiProfile | null,
  buildPlatform: string,
): Promise<UnitStore | null> {
  if (!unitReuseEnabled() || provenanceSources() !== null) return null;
  const root = await prepareBuildCacheRoot(buildCacheRoot());
  if (root === null) return null;
  const directory = join(root, "units-v1");
  const implementation = await coverageCompilerIdentity(directory);
  if (implementation === null) return null;
  const key = createHash("sha256")
    .update(
      JSON.stringify({
        schema: 1,
        entry: resolve(entryPath),
        options: loweringOptions(opts),
        ffi,
        platform: buildPlatform,
        compiler: implementation.digest,
      }),
    )
    .digest("hex");
  return directoryUnitStore(directory, key);
}

/** The paths an executable build writes, which the frontend's probes do not
 * observe (as the executable cache's exclusions name them). */
function loweredBuildOutputs(entryPath: string, opts: CompileRequestOptions): string[] {
  const stem = basename(entryPath).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "");
  return [
    opts.outPath,
    `${opts.outPath}.dSYM`,
    join(opts.outDir, `${stem}.ll`),
    join(opts.outDir, `${stem}.ir.json`),
  ];
}

interface PreparedExecutable {
  llvmSource: LlvmInput;

  /** The kept LLVM text beside the executable, installed when the build ends. */
  llvmPath: string;
  /** This build's private copy of the LLVM text (BuildSources). */
  llvmSourcePath: string;
  irPath: string | undefined;
  irSourcePath: string | undefined;
  nativeFeatures: EarlyExecutableNativeFeatures;
  programSplit: ReturnType<typeof splitLlvmProgram>;
  sourceTexts: Map<string, string>;
  /** What this build's frontend pass lowered (see CompileWarnings.stats). */
  stats: LowerStats;
  /** The Node islands the build ran, reported with its result (a runner
   * reads them to tell an island result from a native one). */
  islands?: { packages: string[]; modules: string[] };
}

/** Finish frontend work in a separate scope so the AST, checker caches and
 * typed IR can be reclaimed before the native optimizer needs its heap. */
async function prepareExecutableInput(
  entryPath: string,
  opts: CompileRequestOptions,
  ffi: FfiProfile | null,
  buildPlatform: string,
  timing: CompilationTiming,
  warningSink?: CompileWarningSink,
): Promise<PreparedExecutable | CompileRequestResult> {
  const outputKind = opts.outputKind ?? "exe";
  // The frontend loads of one build — the island decision's reload and every
  // retry round's load — share one services scope, so each load after the
  // first rebinds the checker the previous one leaves idle instead of
  // starting a cold one. The scope ends with the last load: LLVM emission and
  // native code generation run after it, and no idle checker process holds
  // its heap through them.
  const unitStore =
    opts.fromLowered === undefined
      ? await nodeUnitStore(entryPath, opts, ffi, buildPlatform)
      : null;
  const frontend = (): PreparedExecutableModule | CompileFailure => {
    const services = beginCompileServices();
    try {
      return prepareExecutableModule(
        entryPath,
        opts,
        ffi,
        buildPlatform,
        nodeFrontend,
        timing,
        new Map(),
        true,
        unitStore,
      );
    } finally {
      endCompileServices(services);
    }
  };
  // A lowered program (executable/lowered.ts) is written from, or read in
  // place of, what the frontend prepares. Its compiler is what the
  // executable cache keys a build of the compiler by: the package's content,
  // the checker and the Node release that runs them.
  const compilerIdentity = usesLoweredProgram(opts)
    ? createHash("sha256")
        .update(
          JSON.stringify({
            implementation: (
              await compilerImplementationIdentity(false, undefined, {
                ignoreInstalledPackages: true,
              })
            ).digest,
            node: process.version,
            ...checkerContentField(),
          }),
        )
        .digest("hex")
    : "";
  const prepared = prepareLoweredProgram(
    entryPath,
    opts,
    buildPlatform,
    timing,
    {
      compiler: () => compilerIdentity,
      outputs: loweredBuildOutputs(entryPath, opts),
    },
    frontend,
  );
  if (!prepared.ok) return prepared;
  if (prepared.unitObservation !== undefined)
    await finishObservedUnits(prepared.unitObservation, opts, ffi, buildPlatform);
  const { mod, sourceTexts } = prepared;
  opts.onLowered?.(mod);
  // The island steps (executable/islands.ts): the libnode record, the
  // deferral probe and the module tree.
  const islands = finishNodeIslands(mod, entryPath, {
    outputKind,
    outPath: opts.outPath,
    libnode: opts.libnode,
    target: () => libnodeTarget(process.env),
    ...(prepared.nodeIslandUse !== undefined ? { nodeIslandUse: prepared.nodeIslandUse } : {}),
  });
  if (!islands.ok) return { ok: false, diagnostics: [islands.diagnostic], sourceTexts };
  const nodeIslandModuleData = islands.moduleData;
  if (warningSink !== undefined && prepared.warnings.length > 0) {
    warningSink.warnings = prepared.warnings;
    warningSink.sourceTexts = sourceTexts;
  }
  if (warningSink !== undefined) warningSink.stats = prepared.stats;
  if (warningSink !== undefined && prepared.islands !== undefined)
    warningSink.islands = prepared.islands;

  const stem = basename(entryPath).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "");
  const defaultSourcePaths = {
    ir: join(opts.outDir, `${stem}.ir.json`),
    llvm: join(opts.outDir, `${stem}.ll`),
  } as const;
  const debugOptions = carriesDebugSources(opts.optimization, opts.strip)
    ? {
        debugSources: sourceTexts,
        debugInfo: (opts.debugInfo === "full" ? "full" : "line-tables") as "full" | "line-tables",
      }
    : {};
  // An executable, and a program object that carries its link information,
  // link what their features name (executableNativeFeatures sets
  // conversionTrace for the same builds). LLVM text, assembly and a bare
  // object are linked by whoever takes them.
  const traceOptions =
    "debugSources" in debugOptions &&
    (outputKind === "exe" || (outputKind === "obj" && opts.nativeLinkInfo === true))
      ? { conversionTrace: true }
      : {};

  // An IR sink on a WasmGC build takes the module as that lane lowered it (its defaults and option checks) and nothing
  // is emitted: what migration measures count is what the real build compiles.
  if (outputKind === "wasmgc" && opts.objectIrSink) { opts.objectIrSink(mod); return { ok: true, artifact: { kind: "ir", path: opts.outPath } }; }
  if (outputKind === "ir") {
    if (opts.objectIrSink) { opts.objectIrSink(mod); return { ok: true, artifact: { kind: "ir", path: opts.outPath } }; }
    await mkdir(dirname(opts.outPath), { recursive: true });
    await writeTextParts(opts.outPath, serializeModuleParts(mod, compilerOwnedFileRoots()));
    return { ok: true, artifact: { kind: "ir", path: opts.outPath } };
  }

  if (opts.experimentalJsSpecializeProperties !== undefined && opts.experimentalJsSpecialize !== "guarded")
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "specialization property selection requires guarded mode", entryPath)], sourceTexts };
  if (opts.experimentalJsSpecializeCounters && opts.experimentalJsSpecialize !== "guarded" && opts.experimentalJsSpecialize !== "profile")
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "specialization counters require guarded or profile mode", entryPath)], sourceTexts };
  if (opts.experimentalJsSpecializeProperties !== undefined && (!Array.isArray(opts.experimentalJsSpecializeProperties) || opts.experimentalJsSpecializeProperties.some(p => typeof p !== "string" || !p.length)))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "specialization properties must be an array of nonempty strings", entryPath)], sourceTexts };
  if (opts.experimentalJsSpecialize !== undefined && (opts.experimentalJsSpecialize !== "guarded" && opts.experimentalJsSpecialize !== "closed" && opts.experimentalJsSpecialize !== "profile" || outputKind !== "wasmgc" || !opts.browser || opts.dynModel !== "native"))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalJsSpecialize requires guarded, closed or profile mode on browser native WasmGC", entryPath)], sourceTexts };
  if (opts.experimentalJsSpecializeCoverage !== undefined && opts.experimentalJsSpecialize !== "profile")
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalJsSpecializeCoverage requires profile mode", entryPath)], sourceTexts };
  if ((opts.experimentalJsSpecialize === "profile") !== (typeof opts.experimentalJsSpecializeProfile === "string" && opts.experimentalJsSpecializeProfile.length > 0))
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalJsSpecialize \"profile\" and experimentalJsSpecializeProfile (a site profile path) go together", entryPath)], sourceTexts };
  let profileSites: SiteProfileIndex | undefined;
  if (opts.experimentalJsSpecialize === "profile") {
    const profilePath = resolve(opts.experimentalJsSpecializeProfile!);
    let json: string;
    try { json = await readFile(profilePath, "utf8"); }
    catch (err) { return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", `cannot read site profile ${profilePath}: ${(err as Error).message}`, entryPath)], sourceTexts }; }
    // The text the compiler read for a file, else what is on disk now.
    const onDisk = (file: string): string | undefined => { try { return readFileSync(file, "utf8"); } catch { return undefined; } };
    try { profileSites = indexSiteProfile(json, profilePath, file => sourceTexts.get(file) ?? onDisk(file), resolve(entryPath), opts.experimentalJsSpecializeCoverage); }
    catch (err) {
      if (!(err instanceof SiteProfileError)) throw err;
      return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", err.message, entryPath)], sourceTexts };
    }
  }

  // A project-gen run's decisions (CompileOptions.profile): member and field sites for the guarded paths.
  let observed: ObservedIndex | undefined;
  const observedDir = (opts as { observedProfile?: string }).observedProfile;
  if (observedDir !== undefined && outputKind === "wasmgc" && opts.browser && opts.dynModel === "native") {
    const onDisk = (file: string): string | undefined => { try { return readFileSync(file, "utf8"); } catch { return undefined; } };
    observed = readObserved(observedDir, file => sourceTexts.get(file) ?? onDisk(file), dirname(resolve(entryPath))) ?? undefined;
  }

  // Experiment: plain-object sites guarded by a layout predicted from the program (static-plain-sites.ts), without a run.
  if (!profileSites && outputKind === "wasmgc" && opts.browser && opts.dynModel === "native" &&
      (opts.experimentalStaticPlainSites === true || process.env["SCRIPTC_JS_STATIC_PLAIN_SITES"] === "1")) {
    const onDisk = (file: string): string | undefined => { try { return readFileSync(file, "utf8"); } catch { return undefined; } };
    profileSites = staticPlainSiteProfile(mod, file => sourceTexts.get(file) ?? onDisk(file), resolve(entryPath))?.profile;
  }

  if (opts.experimentalJsSpecialize === "closed") {
    const closed = checkClosedProfile(mod, opts.wasmLink?.exports ?? []);
    await mkdir(dirname(opts.outPath), { recursive: true });
    await writeFile(`${opts.outPath}.closed.json`, JSON.stringify(closed, null, 2) + "\n");
    if (!closed.admitted) {
      await rm(opts.outPath, { force: true });
      return { ok: false, sourceTexts, diagnostics: closed.refusals.map(f => ({ ...nativeCodegenDiag("SC3002", f.message, entryPath), ...(f.loc ? {loc: f.loc} : {}) })) };
    }
  } else await rm(`${opts.outPath}.closed.json`, { force: true });

  if (outputKind === "wasmgc" && opts.emitIr && opts.outPath) await writeFile(`${opts.outPath}.ir`, serializeModule(mod, true));
  if (outputKind === "wasmgc") return emitWasmGcArtifacts(mod, opts, entryPath, sourceTexts, profileSites, observed);

  const functions = nativeFunctionProfile(mod, opts, entryPath, sourceTexts);
  if (outputKind === "llvm" || outputKind === "asm" || outputKind === "obj") {
    let llvm: string | readonly TextPart[];
    try {
      llvm = emitLlvmModuleSource(functions.module, {
        ...functions.options,
        targetTriple: process.env["SCRIPTC_TARGET"] ?? "",
        ...debugOptions,
        positionSources: sourceTexts,
        ...(opts.fromLowered === undefined ? {} : { positionSourceLoader: sourceTextLoader() }),
        ...traceOptions,
        ...(await readFunctionLayout(opts)),
        pointerBits: buildPlatform === "wasi" ? 32 : 64,
        wasi: buildPlatform === "wasi",
        ...nativeEmissionOptions(opts, buildPlatform),
        // Textual output shows the code an executable gets; objects keep
        // the pending flag, since their link may not add an unwinder.
        unwindAbi: buildPlatform === "linux" && outputKind !== "obj",
        runtimeAbiMarker: outputKind === "obj",
        timing,
        ...(opts.exceptions === "rare" ? { rareExceptions: true } : {}),
        ...(opts.sanitize === true ? { wasmBoundsChecks: true } : {}),
        ...(nodeIslandModuleData === undefined ? {} : { nodeIslandModuleData }),
        // The island the executable would link (a worker piece's object links beside its page program's).
        ...(linksHostIsland({ browser: opts.browser === true, callsHost: moduleCallsHost(mod), ...hostLinkOptions(opts) })
          ? { hostIsland: true, ...(opts.experimentalTsNativeAny === true ? { untypedProgram: true } : {}) }
          : {}),
        ...(opts.nativeEntry !== undefined ? { nativeEntry: opts.nativeEntry } : {}),
        ...(opts.pageWorkers !== undefined && opts.pageWorkers.length > 0 ? { pageWorkerEntries: opts.pageWorkers.map((worker) => worker.entry) } : {}),
        ...(opts.threadInstances === true ? { threadInstances: true } : {}),
        ...(opts.workerPieces !== undefined && opts.workerPieces.length > 0 ? { workerPieces: opts.workerPieces.map(({ name, entry }) => ({ name, entry })) } : {}),
        ...(opts.nativeExports !== undefined ? { nativeExports: opts.nativeExports } : {}),
      });
    } catch (err) {
      if (!(err instanceof LlvmUnsupportedError)) throw err;
      return { ok: false, diagnostics: llvmRefusalDiags(err, entryPath), sourceTexts };
    }
    timing("llvm-emit");
    if (outputKind === "llvm") {
      await mkdir(dirname(opts.outPath), { recursive: true });
      await writeTextParts(opts.outPath, llvm);
      timing("llvm-write");
    } else {
      try {
        await emitNativeArtifact({
          outputPath: opts.outPath,
          llvm,
          outputKind,
          sourcePath: entryPath,
          optimization: opts.optimization === "dev" ? "0" : "2",
          dispatchOpt: generatedDispatchOptFor(opts.optimization),
          ...(opts.sanitize === undefined ? {} : { sanitize: opts.sanitize }),
          ...(outputKind === "obj" && foldsEqualFunctions(opts) ? { addressSignificance: true } : {}),
          // A worker piece (a thread-instanced object with an entry) links beside other programs: only its entry
          // stays global, or the entries of the page workers it holds.
          ...(outputKind === "obj" && opts.threadInstances === true && opts.nativeEntry !== undefined
            ? { preserveSymbols: opts.pageWorkers !== undefined && opts.pageWorkers.length > 0 ? opts.pageWorkers.map((worker) => worker.entry) : [opts.nativeEntry.symbol] }
            : {}),
        });
      } catch (err) {
        if (!(err instanceof NativeCodegenError)) throw err;
        // The helper reports the emitted IR it rejected. When its message
        // quotes a slot, name the construct whose lowering wrote it instead
        // of pointing at the entry (1:1).
        const diag = nativeCodegenDiag(err.diagnosticCode, err.message, entryPath);
        const loc = invalidIrSourceLoc(mod, err.message);
        return {
          ok: false,
          diagnostics: [loc === null ? diag : { ...diag, loc }],
          sourceTexts,
        };
      }
    }
    if (outputKind === "obj" && opts.nativeLinkInfo === true) {
      const target = nativeCodegenTarget();
      if (target === null) {
        throw new InternalCompilerError("native object emitted without a native target");
      }
      return {
        ok: true,
        artifact: {
          kind: "obj",
          path: opts.outPath,
          nativeLinkInfo: await createNativeLinkInfo({
            programObject: opts.outPath,
            target,
            features: executableNativeFeatures(
              mod,
              "llvm",
              opts.dynamic ?? false,
              opts.optimization ?? "release",
              opts.largePages === true,
              opts.strip === true,
              undefined,
              // The island the object was emitted for (above), so its link adds the same one.
              linksHostIsland({ browser: opts.browser === true, callsHost: moduleCallsHost(mod), ...hostLinkOptions(opts) }),
            ),
            ffi,
            optimization: opts.optimization ?? "release",
          }),
        },
      };
    }
    if (outputKind === "obj" && opts.threadInstances === true && opts.nativeEntry !== undefined) {
      // A worker piece: the page program's link adds what the piece reaches (withWorkerPieceFeatures).
      const linkFeatures = executableNativeFeatures(
        mod,
        "llvm",
        opts.dynamic ?? false,
        opts.optimization ?? "release",
        opts.largePages === true,
        opts.strip === true,
        undefined,
        linksHostIsland({ browser: opts.browser === true, callsHost: moduleCallsHost(mod), ...hostLinkOptions(opts) }),
      );
      return { ok: true, artifact: { kind: "obj", path: opts.outPath, linkFeatures } };
    }
    return { ok: true, artifact: { kind: outputKind, path: opts.outPath } };
  }

  await mkdir(opts.outDir, { recursive: true });
  const llvmPath = defaultSourcePaths.llvm;
  // The extension keeps clang reading the copy as LLVM IR rather than as a linker input.
  const llvmSourcePath = `${privateSiblingPath(llvmPath, "llvm")}.ll`;
  const backend = "llvm" as const;
  const useRuntimePack =
    opts.nativeProgramObject === true || usesPrecompiledRuntimePack(opts, backend);
  const cpuCopyFunctionNames = await cpuCopyFunctions(opts);
  // The emitter computes the module's runtime features for its own emission;
  // the link features below reuse them instead of walking every function
  // again.
  const emitted: { runtimeFeatures?: RuntimeFeatures } = {};
  let llvmSource: LlvmInput;
  try {
    llvmSource = emitLlvmModuleSource(functions.module, {
      ...functions.options,
      targetTriple: process.env["SCRIPTC_TARGET"] ?? "",
      ...debugOptions,
      positionSources: sourceTexts,
      ...(opts.fromLowered === undefined ? {} : { positionSourceLoader: sourceTextLoader() }),
      ...traceOptions,
      ...(await readFunctionLayout(opts)),
      pointerBits: buildPlatform === "wasi" ? 32 : 64,
      wasi: buildPlatform === "wasi",
      runtimeAbiMarker: useRuntimePack,
      ...nativeEmissionOptions(opts, buildPlatform),
      ...(linksHostIsland({ browser: opts.browser === true, callsHost: moduleCallsHost(mod), ...hostLinkOptions(opts) })
        ? { hostIsland: true, ...(opts.experimentalTsNativeAny === true ? { untypedProgram: true } : {}) }
        : {}),
      unwindAbi: buildPlatform === "linux",
      ...(opts.nativeEntry !== undefined ? { nativeEntry: opts.nativeEntry } : {}),
      ...(opts.threadInstances === true ? { threadInstances: true } : {}),
      ...(opts.workerPieces !== undefined && opts.workerPieces.length > 0 ? { workerPieces: opts.workerPieces.map(({ name, entry }) => ({ name, entry })) } : {}),
      ...(opts.nativeExports !== undefined ? { nativeExports: opts.nativeExports } : {}),
      timing,
      ...(opts.sanitize === true ? { wasmBoundsChecks: true } : {}),
      ...(opts.detachedExit === true ? { detachedExit: true } : {}),
      ...(opts.stdoutBuffering === true ? { stdoutBuffering: true } : {}),
      ...(nodeIslandModuleData === undefined ? {} : { nodeIslandModuleData }),
      ...(opts.exceptions === "rare" ? { rareExceptions: true } : {}),
      ...(opts.profileGenerate === undefined ? {} : { profileGenerate: true }),
      ...(cpuCopyFunctionNames === undefined ? {} : { cpuCopyFunctions: cpuCopyFunctionNames }),
      runtimeFeaturesOut: emitted,
    });
  } catch (err) {
    if (!(err instanceof LlvmUnsupportedError)) throw err;
    return { ok: false, diagnostics: llvmRefusalDiags(err, entryPath), sourceTexts };
  }
  timing("llvm-emit");
  const llvmBytes = llvmInputBytes(llvmSource);
  await writeLlvmSource(llvmSourcePath, llvmSource);
  timing("llvm-write");
  // Code generation reads the file, and a program's text can be hundreds of
  // megabytes: hand the file on and drop the heap it took before the helper
  // and the compiler need theirs.
  llvmSource = { file: llvmSourcePath, bytes: llvmBytes };
  let irPath: string | undefined;
  let irSourcePath: string | undefined;
  if (opts.emitIr) {
    irPath = defaultSourcePaths.ir;
    irSourcePath = privateSiblingPath(irPath, "ir");
    await writeTextParts(irSourcePath, serializeModuleParts(mod, compilerOwnedFileRoots()));
  }

  const nativeFeatures = {
    ...withWorkerPieceFeatures(
      executableNativeFeatures(
        mod,
        backend,
        opts.dynamic ?? false,
        opts.optimization ?? "release",
        opts.largePages === true,
        opts.strip === true,
        emitted.runtimeFeatures,
        linksHostIsland({ browser: opts.browser === true, callsHost: moduleCallsHost(mod), ...hostLinkOptions(opts) }),
      ),
      opts.workerPieces ?? [],
    ),
    // A thread-instanced executable links the pack's thread-* runtime objects (SCR_THREAD_INSTANCES).
    ...(opts.threadInstances === true ? { threadInstances: true } : {}),
  };
  timing("link-features");
  // A development build's shards are computed from the written file when the
  // link runs (compileExecutableNative): splitting here would hold the whole
  // text past emission.
  timing("llvm-split");
  return {
    llvmSource,
    llvmPath,
    llvmSourcePath,
    irPath,
    irSourcePath,
    nativeFeatures,
    programSplit: null,
    sourceTexts,
    stats: prepared.stats,
    ...(prepared.islands === undefined ? {} : { islands: prepared.islands }),
  };
}

/**
 * The kept LLVM text (`<entry stem>.ll`) and IR (`<entry stem>.ir.json`) sit beside the executable,
 * so programs whose entries share a name and are built into one output directory share them. Each
 * build therefore writes, compiles and caches private copies (privateSiblingPath) and moves them to
 * the shared names only when it is done (rename replaces a file in one step): a concurrent build of
 * another program cannot replace the text a build compiles or the translation unit it caches.
 * Builds that compile with the C driver install them before the native build instead
 * (stageDriverBuildSources).
 */
interface BuildSources {
  llvmPath: string;
  llvmSourcePath: string;
  irPath?: string | undefined;
  irSourcePath?: string | undefined;
  /** The shared name already holds the private copy's bytes (a cache hit's restored files): it is
   * left as it is, with its time stamps. */
  llvmPathCurrent?: boolean | undefined;
  irPathCurrent?: boolean | undefined;
}

/** Moves a build's private copies to the shared names, or drops them when that fails. */
async function installBuildSources(sources: BuildSources): Promise<void> {
  const install = async (
    source: string | undefined,
    destination: string | undefined,
    current: boolean | undefined,
  ) => {
    if (source === undefined || destination === undefined || source === destination) return;
    if (current === true) await rm(source, { force: true });
    else await rename(source, destination).catch(() => rm(source, { force: true }));
  };
  await Promise.all([
    install(sources.llvmSourcePath, sources.llvmPath, sources.llvmPathCurrent),
    install(sources.irSourcePath, sources.irPath, sources.irPathCurrent),
  ]);
}

/**
 * A build that compiles the LLVM text with the C driver (no precompiled runtime pack) records the
 * output directory in its native cache proofs, so that directory has to be in its final state before
 * the native build starts. The build therefore installs the shared names first and compiles and
 * caches copies in a private directory outside the output directory. Returns that directory and the
 * copies.
 */
async function stageDriverBuildSources(
  sources: BuildSources,
): Promise<{ dir: string; sources: BuildSources }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-program-"));
  const llvmSourcePath = join(dir, basename(sources.llvmPath));
  const irSourcePath =
    sources.irPath === undefined || sources.irSourcePath === undefined
      ? undefined
      : join(dir, basename(sources.irPath));
  try {
    await Promise.all([
      copyFile(sources.llvmSourcePath, llvmSourcePath),
      irSourcePath === undefined || sources.irSourcePath === undefined
        ? undefined
        : copyFile(sources.irSourcePath, irSourcePath),
    ]);
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
  await installBuildSources(sources);
  return {
    dir,
    sources: { llvmPath: sources.llvmPath, llvmSourcePath, irPath: sources.irPath, irSourcePath },
  };
}

/**
 * The child process that prepares an executable build's input: frontend, lowering and LLVM emission
 * (`runFrontendProcess`). Node's heap keeps the pages a build's frontend used for the life of the
 * process, so running them in a process of their own leaves the native helper the memory they took.
 */
/** The shape overlay's memo directory for the current executable build
 * (frontend/shape-inference/memo.ts): per compiler, in the build cache. */
let shapeOverlayMemo: string | null = null;

function shapeOverlayMemoDir(cacheRoot: string | null, implementation: string): string | null {
  return cacheRoot === null
    ? null
    : join(cacheRoot, "shape-overlay-v1", implementation.slice(0, 24));
}

const frontendProcessEntry = fileURLToPath(new URL("./frontend-process.js", import.meta.url));

/**
 * Whether `prepareExecutableInputInChild` may prepare this build: executables, when the compiler
 * runs from its built files. The frontend, lowering and emission hold the program's text and
 * typed IR, and the process exits when it has written the LLVM file, so code generation never
 * shares a heap with them. SCRIPTC_FRONTEND_PROCESS=0 keeps the frontend in-process.
 *
 * compileTracked starts the process only when no earlier build of the same invocation emitted its
 * native program object (`hasEarlyExecutableNativeBuild`). A rebuild finds most native partitions
 * in the helper's cache, so its memory peaks in the frontend, and the parent process would add to
 * that peak.
 */
function preparesInChildProcess(opts: CompileRequestOptions): boolean {
  return (
    process.env["SCRIPTC_FRONTEND_PROCESS"] !== "0" &&
    (opts.outputKind ?? "exe") === "exe" &&
    // Builds whose frontend state is set outside the options the child reads: a page program (the browser target),
    // migration rewrites, partial builds and project-gen overlays (compileRequest) stay in this process.
    (opts as { browser?: boolean }).browser !== true &&
    (opts as { migrate?: unknown }).migrate === undefined &&
    (opts as { partial?: boolean }).partial !== true &&
    (opts as { profile?: string }).profile === undefined &&
    existsSync(frontendProcessEntry)
  );
}

/**
 * The frontend process (frontend-process.ts) of one compile. `start` launches it; it then waits on
 * its stdin for the paths of a request and its result (`run`), and exits once its stdin closes
 * without them (`release`).
 */
class FrontendProcess {
  private child: ChildProcess | undefined;
  private exited: Promise<number | null> | undefined;
  private sent = false;

  /** Whether `start` launched the process. */
  get started(): boolean {
    return this.child !== undefined;
  }

  start(): void {
    if (this.child !== undefined) return;
    const execArgv = frontendProcessExecArgv(process.execArgv);
    const child = spawn(process.execPath, [...execArgv, frontendProcessEntry], {
      stdio: ["pipe", "inherit", "inherit"],
    });
    this.exited = new Promise<number | null>((resolveExit) => {
      child.on("error", () => resolveExit(null));
      child.on("exit", (code) => resolveExit(code));
    });
    // A failed start surfaces as a failed run; the build then prepares its input in-process.
    child.stdin!.on("error", () => undefined);
    this.child = child;
  }

  /** Sends the request at `requestPath`; resolves with the process's exit code. */
  run(requestPath: string, resultPath: string): Promise<number | null> {
    if (this.child === undefined || this.exited === undefined || this.sent)
      return Promise.resolve(null);
    this.sent = true;
    this.child.stdin!.end(`${requestPath}\n${resultPath}\n`);
    return this.exited;
  }

  /** Lets the process exit if no request was sent. */
  release(): void {
    if (this.child === undefined || this.sent) return;
    this.sent = true;
    this.child.stdin!.end();
    // The build is done with it: this process need not wait for it to exit.
    this.child.unref();
    (this.child.stdin as { unref?: () => void }).unref?.();
  }
}

interface FrontendProcessRequest {
  entryPath: string;
  opts: CompileRequestOptions;
  buildPlatform: string;
  /** The compile's SCRIPTC_TIMING clock, which the frontend process's phases continue. */
  timing: TimingClock;
  /** The compile's --provenance-sources mappings, which the frontend process installs. */
  provenance: ProvenanceSources | null;
  /** The shape overlay's memo directory (shapeOverlayMemoDir). */
  shapeOverlayMemo: string | null;
}

/** What the frontend process sends back. A thrown error comes back as `failed`. */
type FrontendProcessResult =
  | {
      kind: "prepared";
      llvmPath: string;
      /** The build's private copy of the LLVM text (BuildSources), which the native helper reads. */
      nativeInputPath: string;
      llvmBytes: number;
      irPath: string | undefined;
      irSourcePath: string | undefined;
      nativeFeatures: EarlyExecutableNativeFeatures;
      sourceTexts: [string, string][];
      warnings: ScrDiagnostic[];
      islands?: { packages: string[]; modules: string[] };
      /** The frontend pass's lowering coverage (CompileWarnings.stats). */
      stats: LowerStats;
      frontend: FrontendInputSnapshot;
    }
  | {
      kind: "diagnostics";
      diagnostics: ScrDiagnostic[];
      sourceTexts: [string, string][];
      warnings: ScrDiagnostic[];
      frontend: FrontendInputSnapshot;
    }
  | { kind: "failed" };

/**
 * `prepareExecutableInput` in the frontend process, with the LLVM text passed on as its file. The
 * process's frontend inputs join `frontendInputs` and its warnings `warningSink`. If it fails, the
 * input is prepared here, so the build reports the same errors.
 */
async function prepareExecutableInputInChild(
  frontendProcess: FrontendProcess,
  entryPath: string,
  opts: CompileRequestOptions,
  ffi: FfiProfile | null,
  buildPlatform: string,
  timing: CompilationTiming,
  timingClock: TimingClock,
  frontendInputs: FrontendInputTracker,
  warningSink?: CompileWarningSink,
): Promise<PreparedExecutable | CompileRequestResult> {
  await mkdir(opts.outDir, { recursive: true });
  const requestPath = privateSiblingPath(join(opts.outDir, "frontend-request.json"), "frontend");
  const resultPath = privateSiblingPath(join(opts.outDir, "frontend-result.json"), "frontend");
  let result: FrontendProcessResult = { kind: "failed" };
  try {
    const request: FrontendProcessRequest = {
      entryPath,
      opts,
      buildPlatform,
      timing: timingClock,
      provenance: provenanceSources(),
      shapeOverlayMemo,
    };
    await writeFile(requestPath, JSON.stringify(request), { mode: 0o600 });
    const exitCode = await frontendProcess.run(requestPath, resultPath);
    if (exitCode === 0)
      result = JSON.parse(await readFile(resultPath, "utf8")) as FrontendProcessResult;
  } catch {
    result = { kind: "failed" };
  } finally {
    await rm(requestPath, { force: true });
    await rm(resultPath, { force: true });
  }
  if (result.kind === "failed")
    return prepareExecutableInput(entryPath, opts, ffi, buildPlatform, timing, warningSink);
  timing("frontend-process");
  for (const probe of result.frontend.probes) frontendInputs.record(probe);
  if (!result.frontend.stable) frontendInputs.markUnstable(result.frontend.unstable);
  const sourceTexts = new Map(result.sourceTexts);
  if (warningSink !== undefined && result.warnings.length > 0) {
    warningSink.warnings = result.warnings;
    warningSink.sourceTexts = sourceTexts;
  }
  if (warningSink !== undefined && result.kind === "prepared" && result.islands !== undefined)
    warningSink.islands = result.islands;
  if (warningSink !== undefined && result.kind === "prepared") warningSink.stats = result.stats;
  if (result.kind === "diagnostics")
    return { ok: false, diagnostics: result.diagnostics, sourceTexts };
  return {
    llvmSource: {
      file: result.nativeInputPath,
      bytes: result.llvmBytes,
    },
    llvmPath: result.llvmPath,
    llvmSourcePath: result.nativeInputPath,
    irPath: result.irPath,
    irSourcePath: result.irSourcePath,
    nativeFeatures: result.nativeFeatures,
    programSplit: null,
    sourceTexts,
    stats: result.stats,
    ...(result.islands === undefined ? {} : { islands: result.islands }),
  };
}

/**
 * The frontend process (frontend-process.ts): prepares the executable input of the request at
 * `requestPath` as `compileTracked` would in-process, and writes what it prepared, without the LLVM
 * text, to `resultPath`.
 */
/** Has the build reuse the diagnostics of the declaration files scriptc
 * supplies (lib-diagnostics.ts) through the build cache at `root`, when the
 * build uses one (executables; source outputs create no cache) and the
 * checker is tsc-ts. */
function configureLibDiagnostics(root: string | null): void {
  let checker: string | undefined;
  try {
    checker = root === null ? undefined : checkerCacheIdentity();
  } catch {
    // A missing checker fails where the build starts it.
    checker = undefined;
  }
  setLibDiagnosticsStore(
    root === null || checker === undefined
      ? null
      : fileVerdictStore(join(root, "lib-diagnostics-v1")),
    checker ?? "",
  );
}

export async function runFrontendProcess(requestPath: string, resultPath: string): Promise<void> {
  const request = JSON.parse(await readFile(requestPath, "utf8")) as FrontendProcessRequest;
  // The process started before the build's options were known.
  if (request.opts.shapeOverlay !== undefined)
    process.env["SCRIPTC_SHAPE_OVERLAY"] = request.opts.shapeOverlay ? "1" : "0";
  clearCompileSessionCaches();
  setProvenanceSources(request.provenance);
  shapeOverlayMemo = request.shapeOverlayMemo;
  setShapeOverlayMemoDir(request.shapeOverlayMemo);
  // The compile that started this process prepared the cache root.
  configureLibDiagnostics(
    (request.opts.outputKind ?? "exe") === "exe" && provenanceSources() === null
      ? await prepareBuildCacheRoot(buildCacheRoot())
      : null,
  );
  // The fork's build settings are module state compileProgram sets from the options (lanes, strict front end,
  // conditions, experimental flags): set them again here from the same options before the program is read.
  await compileProgram(request.entryPath, request.opts, true);
  const frontendInputs = new FrontendInputTracker();
  const warnings: CompileWarningSink = { warnings: [], sourceTexts: null };
  let result: FrontendProcessResult = { kind: "failed" };
  try {
    let ffi: FfiProfile | null = null;
    if (request.opts.ffiProfilePath !== undefined) {
      const loaded = loadFfiProfile(resolve(request.opts.ffiProfilePath));
      if (!loaded.ok) throw new InternalCompilerError("the FFI profile could not be reloaded");
      ffi = loaded.profile;
    }
    const prepared = await frontendInputs.run(() =>
      prepareExecutableInput(
        request.entryPath,
        request.opts,
        ffi,
        request.buildPlatform,
        compilationTiming(request.timing),
        warnings,
      ),
    );
    const frontend = frontendInputs.snapshot();
    if (!("ok" in prepared)) {
      // The preparation wrote the text to the build's private file and hands
      // the file on (BuildSources); the result names it.
      result = {
        kind: "prepared",
        llvmPath: prepared.llvmPath,
        nativeInputPath: prepared.llvmSourcePath,
        llvmBytes: llvmInputBytes(prepared.llvmSource),
        irPath: prepared.irPath,
        irSourcePath: prepared.irSourcePath,
        nativeFeatures: prepared.nativeFeatures,
        sourceTexts: [...prepared.sourceTexts],
        warnings: warnings.warnings,
        ...(prepared.islands === undefined ? {} : { islands: prepared.islands }),
        stats: prepared.stats,
        frontend,
      };
    } else if (!prepared.ok) {
      result = {
        kind: "diagnostics",
        diagnostics: prepared.diagnostics,
        sourceTexts: [...prepared.sourceTexts],
        warnings: warnings.warnings,
        frontend,
      };
    }
  } catch {
    result = { kind: "failed" };
  } finally {
    setLibDiagnosticsStore(null);
  }
  await writeFile(resultPath, JSON.stringify(result), { mode: 0o600 });
}

async function compileTracked(
  entryPath: string,
  opts: CompileRequestOptions,
  frontendInputs: FrontendInputTracker,
  warningSink?: CompileWarningSink,
  frontendProcess?: FrontendProcess,
): Promise<CompileRequestResult> {
  const timing = compilationTiming();
  const timingStart = Date.now();
  entryPath = resolve(entryPath);
  shapeOverlayMemo = null;
  setShapeOverlayMemoDir(null);
  const outputKind = opts.outputKind ?? "exe";
  if (
    (opts.backend !== undefined && opts.backend !== "llvm") ||
    !["ir", "wasmgc", "llvm", "asm", "obj", "exe"].includes(outputKind)
  ) {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "supported outputs are ir, wasmgc, llvm, asm, obj, and exe",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.windowsSubsystem !== undefined && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "--windows-subsystem is only supported for executable output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.strip === true && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag("SC3002", "--strip is only supported for executable output", entryPath),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.detachedExit === true && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "--detached-exit is only supported for executable output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.stdoutBuffering === true && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "--stdout-buffering is only supported for executable output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.largePages === true && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "--large-pages is only supported for executable output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.cpuDispatch === true && outputKind !== "exe") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "--cpu-dispatch is only supported for executable output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.nativeLinkInfo === true && outputKind !== "obj") {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "native link info is available only for object output",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  if (opts.nativeProgramObject === true && (outputKind !== "exe" || opts.backend !== "llvm")) {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag(
          "SC3002",
          "native program-object validation requires an executable build with backend explicitly set to llvm",
          entryPath,
        ),
      ],
      sourceTexts: new Map(),
    };
  }
  // Mobile triples are library-mode targets: the archive an embedding app
  // links is the artifact, and only the library-admissible runtime surface
  // is verified on those device classes. The executable lane refuses before
  // any frontend work — a pure env check, so the refusal needs no toolchain.
  if (outputKind === "exe") {
    const entryLoc: SrcLoc = { file: entryPath, start: 0, end: 0 };
    const mobileTarget = mobileLibraryTarget();
    const androidMain = opts.nativeOutput === "android-main";
    if (androidMain && !(mobileTarget !== null && /^aarch64-(?:unknown-)?linux-android/.test(mobileTarget))) {
      return {
        ok: false,
        diagnostics: [{ code: "SC3002", message: "the android-main output needs SCRIPTC_TARGET=aarch64-linux-android", loc: entryLoc }],
        sourceTexts: new Map(),
      };
    }
    if (mobileTarget !== null && !androidMain) {
      return {
        ok: false,
        diagnostics: [
          targetRefusalDiag(
            mobileTarget,
            "standalone executable builds — mobile targets produce library-mode static archives (scriptc build --lib --profile <profile.json>) for an embedding app to link",
            entryLoc,
          ),
        ],
        sourceTexts: new Map(),
      };
    }
    const rawTarget = process.env["SCRIPTC_TARGET"] ?? "";
    const mobileRefusal = mobileTargetRefusal(rawTarget);
    if (mobileRefusal !== null && !androidMain) {
      return {
        ok: false,
        diagnostics: [{ code: "SC3002", message: mobileRefusal, loc: entryLoc }],
        sourceTexts: new Map(),
      };
    }
  }
  if (outputKind === "exe" && opts.sanitize !== true && process.env["SCRIPTC_FETCH_CURL"] !== "1") {
    const refusal = nativeCodegenTargetRefusal();
    if (refusal !== null)
      return {
        ok: false,
        diagnostics: [nativeCodegenDiag("SC3002", refusal, entryPath)],
        sourceTexts: new Map(),
      };
  }
  let ffi: FfiProfile | null = null;
  let ffiProfileBytes: Uint8Array | null = null;
  if (opts.ffiProfilePath !== undefined) {
    const ffiProfilePath = resolve(opts.ffiProfilePath);
    const loaded = loadFfiProfile(ffiProfilePath, { linkLibraries: outputKind !== "wasmgc" });
    if (!loaded.ok) {
      return { ok: false, diagnostics: loaded.diagnostics, sourceTexts: new Map() };
    }
    ffi = loaded.profile;
    ffiProfileBytes = loaded.profileBytes;
  }
  let buildPlatform: string;
  if (outputKind === "exe") {
    // Target semantics are needed before choosing the helper/runtime-pack
    // path. Do not make them contingent on the legacy C-driver resolver:
    // an LLVM-owned WASI build deliberately needs no SCRIPTC_CC.
    try {
      buildPlatform = sourceTargetPlatform();
    } catch (err) {
      return {
        ok: false,
        diagnostics: [
          {
            code: "SC3002",
            message: err instanceof Error ? err.message : String(err),
            loc: { file: entryPath, start: 0, end: 0 },
          },
        ],
        sourceTexts: new Map(),
      };
    }
  } else {
    try {
      buildPlatform = sourceTargetPlatform();
    } catch (err) {
      return {
        ok: false,
        diagnostics: [
          {
            code: "SC3002",
            message: err instanceof Error ? err.message : String(err),
            loc: { file: entryPath, start: 0, end: 0 },
          },
        ],
        sourceTexts: new Map(),
      };
    }
    if (outputKind === "asm" || outputKind === "obj") {
      const refusal = nativeCodegenTargetRefusal();
      if (refusal !== null) {
        return {
          ok: false,
          diagnostics: [nativeCodegenDiag("SC3002", refusal, entryPath)],
          sourceTexts: new Map(),
        };
      }
      if (opts.sanitize === true) {
        return {
          ok: false,
          diagnostics: [
            nativeCodegenDiag(
              "SC3002",
              `--sanitize is not supported with --emit=${outputKind}; AddressSanitizer instrumentation parity is not available in the LLVM native helper yet`,
              entryPath,
            ),
          ],
          sourceTexts: new Map(),
        };
      }
    }
  }
  const targetCpuRefusal = targetCpuTargetRefusal(
    opts.targetCpu,
    buildPlatform,
    nativeCodegenTarget()?.architecture ?? process.arch,
  );
  if (targetCpuRefusal !== null) {
    return {
      ok: false,
      diagnostics: [nativeCodegenDiag("SC3002", targetCpuRefusal, entryPath)],
      sourceTexts: new Map(),
    };
  }
  const staticRefusal = staticLinkRefusal({
    staticLink: opts.staticLink,
    outputKind,
    sanitize: opts.sanitize ?? false,
    target: nativeCodegenTarget(),
  });
  if (staticRefusal !== null) {
    return {
      ok: false,
      diagnostics: [nativeCodegenDiag("SC3002", staticRefusal, entryPath)],
      sourceTexts: new Map(),
    };
  }
  try {
    windowsSubsystemLinkerArgs(buildPlatform, opts.windowsSubsystem);
  } catch (err) {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag("SC3002", err instanceof Error ? err.message : String(err), entryPath),
      ],
      sourceTexts: new Map(),
    };
  }
  const profileRefusal = nativeProfileRefusal({
    ...opts,
    outputKind,
    optimization: opts.optimization ?? "release",
    sanitize: opts.sanitize ?? false,
    platform: buildPlatform,
  });
  let profile: NativeProfileOptions | undefined;
  let functionLayoutDigest: string | undefined;
  try {
    if (profileRefusal !== null) throw new Error(profileRefusal);
    profile = await readNativeProfile(opts);
    functionLayoutDigest = await functionLayoutKey(opts);
  } catch (err) {
    return {
      ok: false,
      diagnostics: [
        nativeCodegenDiag("SC3002", err instanceof Error ? err.message : String(err), entryPath),
      ],
      sourceTexts: new Map(),
    };
  }
  // Every option the early cache's other fields leave out, and the compiler's environment switches
  // (executable/cache-identity.ts); null for an option that is not plain data, which leaves the build uncached.
  const lane = outputKind === "exe" ? executableLaneIdentity(opts, sourceRewriteIdentity() || null) : "";
  // A build that records block counts reuses no cached executable.
  const cacheRoot =
    outputKind === "exe" &&
    provenanceSources() === null &&
    lane !== null &&
    profile?.recordBlocks === undefined
      ? await prepareBuildCacheRoot(buildCacheRoot())
      : null;
  configureLibDiagnostics(cacheRoot);
  let earlyCacheOptions: EarlyExecutableCacheOptions | null = null;
  if (outputKind === "exe") {
    const helperObjectRoute =
      opts.nativeProgramObject === true || usesPrecompiledRuntimePack(opts, "llvm");
    // An attribution build emits different code, so it is its own cache entry.
    const jsIcWays = debugJsIcWays();
    const routeOptions: Omit<
      EarlyExecutableCacheOptions,
      "implementation" | "implementationDependencies" | "nativeEnvironment"
    > = {
      entryPath,
      outDir: opts.outDir,
      outPath: opts.outPath,
      emitIr: opts.emitIr ?? false,
      sanitize: opts.sanitize ?? false,
      dynamic: opts.dynamic ?? false,
      backend: "llvm",
      ...optimizationField(opts.optimization),
      ...(opts.debugInfo === undefined ? {} : { debugInfo: opts.debugInfo }),
      ...(opts.strip ? { strip: true as const } : {}),
      ...(opts.staticLink === true ? { staticLink: true as const } : {}),
      ...(opts.windowsSubsystem === "gui" ? { windowsSubsystem: "gui" as const } : {}),
      ...(hostCacheIdentity(hostLinkOptions(opts)) === undefined
        ? {}
        : { host: hostCacheIdentity(hostLinkOptions(opts))! }),
      ...(opts.workerPieces !== undefined && opts.workerPieces.length > 0
        ? { workerPieces: await workerPiecesIdentity(opts.workerPieces) }
        : opts.threadInstances === true ? { workerPieces: "thread-instances" } : {}),
      ...(opts.profileRecord === true ? { functionProfile: `record:${opts.profileRoot ?? ""}` }
        : opts.functionProfile !== undefined || opts.smallCode === true ? { functionProfile: `${opts.smallCode === true ? "size:" : ""}${opts.functionProfile === undefined ? "" : textIdentity([readFileSync(opts.functionProfile, "utf8")])}` } : {}),
      ...(opts.detachedExit === true ? { detachedExit: true as const } : {}),
      ...(opts.stdoutBuffering === true ? { stdoutBuffering: true as const } : {}),
      // Calls into Node record the libnode pack; their entries record its
      // identity (node-islands/libnode.ts) and a hit requires it unchanged.
      libnodeIdentity: () => libnodeCacheKey(opts.libnode, process.env, dirname(entryPath)),
      ...(opts.largePages === true ? { largePages: true as const } : {}),
      ...(opts.hugeText === false ? { noHugeText: true as const } : {}),
      ...(opts.exceptions === "rare" ? { exceptions: "rare" as const } : {}),
      ...targetCpuField(opts.targetCpu),
      ...(opts.cpuDispatch === true ? { cpuDispatch: true as const } : {}),
      ...(profile === undefined ? {} : { profile: nativeProfileKey(profile) }),
      ...(functionLayoutDigest === undefined ? {} : { functionLayout: functionLayoutDigest }),
      ...checkerField(),
      ...(youngNurseryRequested() ? { youngNursery: true as const } : {}),
      ...(opts.tier === "static-only" ? { tier: "static-only" as const } : {}),
      ...(nodeIslandOptionsKey(opts.nodeIslands) !== ""
        ? { nodeIslands: nodeIslandOptionsKey(opts.nodeIslands) }
        : {}),
      ...(heapCensusRequested() ? { heapCensus: true as const } : {}),
      npmStatic: opts.npmStatic ?? null,
      ...(opts.define !== undefined ? { define: JSON.stringify(opts.define) } : {}),
      ...(shapeOverlayEnabled() ? { shapeOverlay: true as const } : {}),
      ...(jsInferenceEnabled() && process.env["SCRIPTC_SHAPE_OVERLAY"] !== "0"
        ? { jsInference: true as const }
        : {}),
      ...(jsIcWays === null ? {} : { jsIcWays }),
      ...(dynIndexFastpath() ? { dynIndexFastpath: true as const } : {}),
      ffiProfile:
        opts.ffiProfilePath === undefined || ffiProfileBytes === null
          ? null
          : { path: opts.ffiProfilePath, bytes: ffiProfileBytes },
      target: `${process.env["SCRIPTC_TARGET"] ?? "native"}:${buildPlatform}:${process.arch}:${
        opts.nativeProgramObject === true
          ? "helper-object"
          : helperObjectRoute
            ? "runtime-pack"
            : "driver-tu"
      }${opts.cpuDispatch === true ? ":cpu-dispatch" : ""}${opts.targetCpu === undefined || opts.targetCpu === "baseline" ? "" : `:cpu-${opts.targetCpu}`}${opts.nativeOutput === "android-main" ? ":android-main" : ""}${lane ?? ""}`,
      compiler: [
        helperObjectRoute
          ? resolvePlatformLinker(process.env, nativeCodegenTarget()?.defaultLinker)
          : (process.env["SCRIPTC_CC"] ?? "clang"),
        // The checker this build runs: the implementation digest covers its bytes, and the startup route, which proves
        // the implementation by the files it recorded, must also see which checker would run now.
        `checker:${ts7Executable()}`,
      ],
      nodeVersion: process.version,
    };
    // The frontend process prepares the first build of an invocation (preparesInChildProcess).
    // Started here, it loads the compiler while this process computes the rest of the cache key.
    if (
      frontendProcess !== undefined &&
      !(await hasEarlyExecutableNativeBuild(cacheRoot, routeOptions))
    )
      frontendProcess.start();
    // Package content and native driver discovery are independent inputs to
    // the same cache key. Start both before waiting so edits do not pay their
    // filesystem and subprocess latency serially.
    // The compiler identity covers the checker and the LLVM helper this build runs too (compilerIdentity).
    const [implementation, nativeEnvironment] = await Promise.all([
      compilerIdentity(),
      helperObjectRoute
        ? executableLinkerEnvironmentFingerprint(process.env, nativeCodegenTarget()?.defaultLinker)
        : executableNativeEnvironmentFingerprint(),
    ]);
    earlyCacheOptions = {
      ...routeOptions,
      nativeEnvironment,
      implementation: implementation.digest,
      implementationDependencies: implementation.dependencies,
    };
    shapeOverlayMemo = shapeOverlayMemoDir(cacheRoot, implementation.digest);
    setShapeOverlayMemoDir(shapeOverlayMemo);
  }
  // A cache hit emits no module, so it would write no representation report,
  // and it runs no frontend, so it would write or read no lowered program.
  // SCRIPTC_UNITS=observe reports from a lowering a hit would skip, so it
  // never reads the cache (it still writes its own unit store entries).
  const cachedHit =
    earlyCacheOptions === null ||
    representationReportPath() !== null ||
    usesLoweredProgram(opts) ||
    unitsObserving()
      ? null
      : await readEarlyExecutableCache(cacheRoot, earlyCacheOptions);
  // A --libnode=beside build that calls into Node places its island modules
  // next to the executable from the lowered module, which a cache hit does
  // not have: such builds take the full path.
  const earlyHit =
    cachedHit !== null && cachedHit.native.nodeIsland === true && opts.libnode === "beside"
      ? null
      : cachedHit;
  if (earlyHit !== null) {
    timing("executable-cache-hit");
    // The files the program reaches by URL, as the build that wrote the entry recorded them (compile() lists them).
    for (const asset of earlyHit.assets) recordProgramAsset(asset);
    for (const note of earlyHit.notes) recordBuildNote(note);
    // The refusals it put off until run time, reported as the build that wrote the entry reported them.
    if (earlyHit.deferred.length > 0) deferredSink()?.(earlyHit.deferred);
    if (earlyCacheOptions === null) {
      throw new InternalCompilerError("executable cache hit without executable cache options");
    }
    // A cached build repeats the warnings it reported: the code they name is
    // unchanged (the entry proved its inputs), and a hit that skipped
    // lowering must not hide a diagnostic.
    if (warningSink !== undefined && earlyHit.warnings !== undefined) {
      warningSink.warnings = earlyHit.warnings;
      warningSink.sourceTexts = warningSourceTexts(earlyHit.warnings, earlyHit.warningSources);
    }
    if (warningSink !== undefined && earlyHit.islands !== undefined)
      warningSink.islands = earlyHit.islands;
    const executableCacheOptions = earlyCacheOptions;
    // Route/proof metadata is independently evictable. A full-compiler
    // fallback that still finds the validated payload repairs that lightweight
    // index so the next identical CLI invocation can avoid this module graph.
    await publishEarlyExecutableRoute(cacheRoot, executableCacheOptions).catch(() => undefined);
    if (earlyHit.executableRestored) {
      // The executable came back from the cache without a link, so the data
      // files its Intl program loads at RUN time (ICU's icudt78l.dat) are not
      // beside it yet; a cache hit that links gets them from the linker.
      await installRuntimeDataBesideExecutable(earlyHit.native, opts.outPath);
      await pruneBuildCache(cacheRoot);
      timing("complete");
      return {
        ok: true,
        artifact: {
          kind: "exe",
          path: opts.outPath,
          translationUnitPath: earlyHit.llvmPath,
          backend: earlyHit.native.backend,
          ...(earlyHit.profileMatch === undefined ? {} : { profileMatch: earlyHit.profileMatch }),
        },
        binaryPath: opts.outPath,
        llvmPath: earlyHit.llvmPath,
        backend: earlyHit.native.backend,
        ...(earlyHit.irPath === undefined ? {} : { irPath: earlyHit.irPath }),
      };
    }
    // The build's private copies of the cached LLVM text and IR (BuildSources).
    const hitSources: BuildSources = {
      llvmPath: earlyHit.llvmPath,
      llvmSourcePath: earlyHit.llvmSourcePath ?? earlyHit.llvmPath,
      irPath: earlyHit.irPath,
      irSourcePath: earlyHit.irSourcePath,
      llvmPathCurrent: earlyHit.llvmPathCurrent,
      irPathCurrent: earlyHit.irPathCurrent,
    };
    // What the native build compiles and the cache publishes: hitSources, or their staged copies.
    let nativeSources = hitSources;
    let stagedDir: string | null = null;
    let nativeInputPath = hitSources.llvmSourcePath;
    let nativeProgramObject: NativeProgramObject | null = null;
    const useRuntimePack =
      opts.nativeProgramObject === true ||
      usesPrecompiledRuntimePack(opts, earlyHit.native.backend);
    try {
      if (useRuntimePack) {
        if (earlyHit.native.backend !== "llvm") {
          throw new InternalCompilerError(
            "native program-object cache hit restored a non-LLVM translation unit",
          );
        }
        try {
          nativeProgramObject = await emitNativeProgramObject(
            entryPath,
            opts,
            // A large program's LLVM exceeds the engine's string limit as one
            // string; the emitter takes it in parts, as on a cold build.
            await readTextParts(hitSources.llvmSourcePath),
            profile,
          );
          nativeInputPath = nativeProgramObject.linkPath;
        } catch (err) {
          if (!(err instanceof NativeCodegenError)) throw err;
          return {
            ok: false,
            diagnostics: [nativeCodegenDiag(err.diagnosticCode, err.message, entryPath)],
            sourceTexts: new Map(),
          };
        }
      } else {
        const staged = await stageDriverBuildSources(hitSources);
        stagedDir = staged.dir;
        nativeSources = staged.sources;
        nativeInputPath = nativeSources.llvmSourcePath;
      }
      const startupSymbols = await startupSymbolsOfModule(opts, nativeSources.llvmSourcePath);
      await compileExecutableNative(
        earlyHit.native,
        nativeInputPath,
        opts.outPath,
        opts.sanitize ?? false,
        ffi,
        opts.windowsSubsystem,
        opts.strip,
        opts.staticLink === true,
        null,
        nativeProgramObject?.dependencies,
        opts.nativeProgramObject === true
          ? undefined
          : async ({ dependencies, symbolOrder }) => {
              await publishEarlyExecutableCache(cacheRoot, executableCacheOptions, {
                ...earlyHit,
                llvmPath: nativeSources.llvmSourcePath,
                ...(nativeSources.irSourcePath === undefined
                  ? {}
                  : { irPath: nativeSources.irSourcePath }),
                executableRestored: true,
                nativeDependencies: dependencies,
                ...(symbolOrder === undefined ? {} : { symbolOrder }),
                frontend: earlyHit.frontend,
                deferred: earlyHit.deferred,
                ...(earlyHit.warningSources === undefined
                  ? {}
                  : { warningTexts: new Map(Object.entries(earlyHit.warningSources)) }),
                ...profileMatchField(nativeProgramObject),
                ...partitionsField(nativeProgramObject),
              });
            },
        [...(nativeProgramObject?.partitionPaths ?? []), ...workerPieceObjects(opts.workerPieces)],
        profile?.generate !== undefined,
        hitSources.llvmPath,
        nativeProfileLayout(profile),
        opts.hugeText !== false,
        startupSymbols,
        hostLinkOptions(opts),
        opts.nativeOutput === "android-main",
        opts.smallCode === true,
      );
      if (nativeProgramObject !== null && opts.nativeProgramObject === true) {
        await rename(nativeProgramObject.linkPath, nativeProgramObject.artifactPath);
      }
    } catch (err) {
      if (err instanceof RuntimePackError) {
        return {
          ok: false,
          diagnostics: [runtimePackDiagnostic(err, entryPath)],
          sourceTexts: new Map(),
        };
      }
      if (err instanceof CcCompileError) {
        return {
          ok: false,
          diagnostics: [
            ffi !== null
              ? ffiNativeBuildDiag(ffiNativeBuildDetail(err), opts.ffiProfilePath ?? entryPath)
              : nativeCodegenDiag("SC3004", err.message, entryPath),
          ],
          sourceTexts: new Map(),
        };
      }
      if (err instanceof NativeCodegenError) {
        return {
          ok: false,
          diagnostics: [nativeCodegenDiag(err.diagnosticCode, err.message, entryPath)],
          sourceTexts: new Map(),
        };
      }
      throw err;
    } finally {
      if (nativeProgramObject !== null) {
        await removeNativeProgramObject(
          nativeProgramObject.linkPath,
          nativeProgramObject.partitionPaths,
        );
      }
      if (stagedDir === null) await installBuildSources(hitSources);
      else await rm(stagedDir, { recursive: true, force: true });
    }
    await pruneBuildCache(cacheRoot);
    return {
      ok: true,
      artifact: {
        kind: "exe",
        path: opts.outPath,
        translationUnitPath: earlyHit.llvmPath,
        backend: earlyHit.native.backend,
        ...profileMatchField(nativeProgramObject),
      },
      binaryPath: opts.outPath,
      llvmPath: earlyHit.llvmPath,
      backend: earlyHit.native.backend,
      ...(earlyHit.irPath === undefined ? {} : { irPath: earlyHit.irPath }),
    };
  }
  timing("executable-cache-miss");
  // A partial build's first round over unchanged sources: the refusals the frontend gave them before.
  if (earlyCacheOptions !== null) {
    const refused = await readEarlyExecutableRefusal(cacheRoot, earlyCacheOptions);
    if (refused !== null) {
      timing("executable-cache-refusal");
      if (refused.deferred.length > 0) deferredSink()?.(refused.deferred);
      return { ok: false, diagnostics: refused.diagnostics, sourceTexts: refused.sourceTexts };
    }
  }
  // The refusals the frontend puts off until run time, kept with the cache entry so a restored build reports them too.
  const deferred: ScrDiagnostic[] = [];
  const reportDeferred = deferredSink();
  setDeferredSink((put) => { deferred.push(...put); reportDeferred?.(put); });
  let prepared: Awaited<ReturnType<typeof prepareExecutableInput>>;
  try {
    prepared =
      frontendProcess?.started === true
        ? await prepareExecutableInputInChild(
            frontendProcess,
            entryPath,
            opts,
            ffi,
            buildPlatform,
            timing,
            { start: timingStart, previous: Date.now() },
            frontendInputs,
            warningSink,
          )
        : await prepareExecutableInput(entryPath, opts, ffi, buildPlatform, timing, warningSink);
  } finally {
    setDeferredSink(reportDeferred);
  }
  if ("ok" in prepared) {
    if (!prepared.ok && earlyCacheOptions !== null)
      await publishEarlyExecutableRefusal(cacheRoot, earlyCacheOptions, {
        diagnostics: prepared.diagnostics,
        deferred,
        sourceTexts: prepared.sourceTexts,
        frontend: frontendInputs.snapshot(),
      }).catch(() => undefined);
    return prepared;
  }
  const buildSources: BuildSources = {
    llvmPath: prepared.llvmPath,
    llvmSourcePath: prepared.llvmSourcePath,
    irPath: prepared.irPath,
    irSourcePath: prepared.irSourcePath,
  };
  const { llvmSource, llvmPath, irPath } = prepared;
  const { nativeFeatures, programSplit, sourceTexts } = prepared;
  // What the native build compiles and the cache publishes: buildSources, or their staged copies.
  let { llvmSourcePath, irSourcePath } = buildSources;
  let stagedDir: string | null = null;
  const backend = "llvm" as const;
  await mkdir(dirname(opts.outPath), { recursive: true });
  if (earlyCacheOptions === null) {
    throw new InternalCompilerError("executable emission without executable cache options");
  }
  const executableCacheOptions = earlyCacheOptions;
  let publishedExecutable = false;
  let nativeProgramObject: NativeProgramObject | null = null;
  try {
    const useRuntimePack =
      opts.nativeProgramObject === true || usesPrecompiledRuntimePack(opts, backend);
    if (useRuntimePack) {
      if (backend !== "llvm" || llvmSource === null) {
        throw new InternalCompilerError(
          "native program-object validation requires the LLVM backend",
        );
      }
      try {
        nativeProgramObject = await emitNativeProgramObject(entryPath, opts, llvmSource, profile);
        timing("native-object");
        await recordEarlyExecutableNativeBuild(cacheRoot, executableCacheOptions).catch(
          () => undefined,
        );
      } catch (err) {
        if (!(err instanceof NativeCodegenError)) throw err;
        return {
          ok: false,
          diagnostics: [nativeCodegenDiag(err.diagnosticCode, err.message, entryPath)],
          sourceTexts,
        };
      }
    } else {
      const staged = await stageDriverBuildSources(buildSources);
      stagedDir = staged.dir;
      ({ llvmSourcePath, irSourcePath } = staged.sources);
    }
    const startupSymbols = await startupSymbolsOfModule(opts, llvmSourcePath);
    await compileExecutableNative(
      nativeFeatures,
      nativeProgramObject?.linkPath ?? llvmSourcePath,
      opts.outPath,
      opts.sanitize ?? false,
      ffi,
      opts.windowsSubsystem,
      opts.strip,
      opts.staticLink === true,
      programSplit,
      nativeProgramObject?.dependencies,
      opts.nativeProgramObject === true
        ? undefined
        : async ({ dependencies, symbolOrder }) => {
            await publishEarlyExecutableCache(cacheRoot, executableCacheOptions, {
              llvmPath: llvmSourcePath,
              native: nativeFeatures,
              executableRestored: true,
              nativeDependencies: dependencies,
              ...(symbolOrder === undefined ? {} : { symbolOrder }),
              frontend: frontendInputs.snapshot(),
              assets: programAssets(),
              notes: buildNotes(),
              deferred,
              ...(irSourcePath === undefined ? {} : { irPath: irSourcePath }),
              ...warningFields(warningSink),
              ...islandFields(warningSink),
              ...profileMatchField(nativeProgramObject),
              ...partitionsField(nativeProgramObject),
            });
            publishedExecutable = true;
          },
      [...(nativeProgramObject?.partitionPaths ?? []), ...workerPieceObjects(opts.workerPieces)],
      profile?.generate !== undefined,
      llvmPath,
      nativeProfileLayout(profile),
      opts.hugeText !== false,
      startupSymbols,
      hostLinkOptions(opts),
      opts.nativeOutput === "android-main",
      opts.smallCode === true,
    );
    timing("native-link");
    if (nativeProgramObject !== null && opts.nativeProgramObject === true) {
      await rename(nativeProgramObject.linkPath, nativeProgramObject.artifactPath);
    }
    if (!publishedExecutable) {
      await publishEarlyExecutableCache(cacheRoot, executableCacheOptions, {
        llvmPath: llvmSourcePath,
        native: nativeFeatures,
        executableRestored: false,
        frontend: frontendInputs.snapshot(),
        assets: programAssets(),
        notes: buildNotes(),
        deferred,
        ...(irSourcePath === undefined ? {} : { irPath: irSourcePath }),
        ...warningFields(warningSink),
        ...islandFields(warningSink),
        ...profileMatchField(nativeProgramObject),
        ...partitionsField(nativeProgramObject),
      }).catch(() => undefined);
    }
  } catch (err) {
    if (err instanceof RuntimePackError) {
      return { ok: false, diagnostics: [runtimePackDiagnostic(err, entryPath)], sourceTexts };
    }
    if (err instanceof CcCompileError) {
      return {
        ok: false,
        diagnostics: [
          ffi !== null
            ? ffiNativeBuildDiag(ffiNativeBuildDetail(err), opts.ffiProfilePath ?? entryPath)
            : nativeCodegenDiag("SC3004", err.message, entryPath),
        ],
        sourceTexts,
      };
    }
    if (err instanceof NativeCodegenError) {
      return {
        ok: false,
        diagnostics: [nativeCodegenDiag(err.diagnosticCode, err.message, entryPath)],
        sourceTexts,
      };
    }
    throw err;
  } finally {
    if (nativeProgramObject !== null) {
      await removeNativeProgramObject(
        nativeProgramObject.linkPath,
        nativeProgramObject.partitionPaths,
      );
    }
    if (stagedDir === null) await installBuildSources(buildSources);
    else await rm(stagedDir, { recursive: true, force: true });
  }
  await pruneBuildCache(cacheRoot);
  timing("complete");
  return {
    ok: true,
    artifact: {
      kind: "exe",
      path: opts.outPath,
      translationUnitPath: llvmPath,
      backend,
      ...profileMatchField(nativeProgramObject),
    },
    binaryPath: opts.outPath,
    llvmPath,
    backend,
    ...(irPath !== undefined ? { irPath } : {}),
  };
}

/* ── library emission mode ───────────────────────────────────────────────
 * `scriptc build --lib --profile <file>`: compile the profile's ONE entry module
 * to a linkable static archive (<name>.lib.a) exporting exactly the
 * profile-declared C-ABI symbols — no main, no event loop, no signal
 * handlers, traps to the host's registered sink. The profile pins the
 * emission; there is no fallback concept on this path (an out-of-tier
 * program under emission "llvm" reports SC3001). */

function libraryNativeFeatures(mod: IrModule, backend: "llvm"): EarlyLibraryNativeFeatures {
  const features = moduleRuntimeFeatures(mod);
  // The key set lives once, in NativeLinkFeatures: start from the shared
  // all-off link list and turn on what this program links, so this function
  // spells no list of keys of its own.
  const out: EarlyLibraryNativeFeatures = {
    ...noLinkFeatures(),
    backend,
    mutableBuffers: features.mutableBuffers,
    fnMemberProps: features.fnMemberProps,
  };
  out.regex = features.regex;
  out.assert = features.assert;
  out.inspect = features.inspect;
  out.symbol = features.symbol;
  out.bigint = features.bigint;
  out.searchParams = features.searchParams;
  out.emitter = features.emitter;
  out.zlib = features.zlib;
  out.x509 = features.x509;
  out.copying = features.copying;
  out.textDecoderLegacy = features.legacyTextDecoder;
  out.bigintBytes = features.bigintBytes;
  out.dynInvoke = features.dynInvoke;
  if (features.recordSourceGet) out.recordSourceGet = true;
  if (features.arrJoinStr) out.arrJoinStr = true;
  if (features.dynBuffer) out.dynBuffer = true;
  if (features.dynTier) out.dynTier = true;
  if (features.hostAbsentGlobals) out.hostAbsentGlobals = true;
  // A checked cast of a dynamic value calls the adoption unit, and an
  // instanceof on one reads the prototype unit. The archive must carry
  // both or the embedder's link fails on the symbols.
  if (features.declAdopt) out.declAdopt = true;
  if (features.classTestPrototype) out.classTestPrototype = true;
  // assert.ifError's inspect table: the archive compiles the
  // SCR_ASSERT_INSPECT_OPS build of scr_inspect.c and its initializer calls
  // scr_inspect_install(), without a constructor.
  if (features.assertIfErrorDyn) out.assertIfErrorDyn = true;
  if (mod.lib?.identity !== undefined) out.buildId = mod.lib.identity.buildId;
  return out;
}

async function compileLibraryNative(
  profile: LibraryProfile,
  llvmPath: string,
  archivePath: string,
  sanitize: boolean,
  features: EarlyLibraryNativeFeatures,
): Promise<void> {
  const wasmTarget = nativeCodegenTarget();
  if (wasmTarget?.platform === "wasi") {
    await compilePackedLibrary(
      {
        cPath: llvmPath,
        outPath: archivePath,
        optimization: profile.optimization,
        ...features,
      },
      wasmTarget,
      libraryWasmExports(profile),
    );
    return;
  }
  const localizeSymbols = libraryLocalizeSymbols(profile);
  let identityLlvmSource: string | undefined;
  let programSource: string | undefined;
  if (
    profile.sidecar !== null ||
    (profile.emission === "llvm" && profile.optimization === "dev" && !sanitize)
  ) {
    const publicSource = await readFile(llvmPath, "utf8");
    programSource = publicSource;
  }
  if (profile.sidecar !== null) {
    if (features.buildId === undefined)
      throw new InternalCompilerError("library identity TU has no build id");
    const withoutIdentity = stripLibraryIdentity(programSource!);
    if (withoutIdentity === programSource) {
      throw new InternalCompilerError("generated public library TU has no identity region");
    }
    programSource = withoutIdentity;
    identityLlvmSource = emitLibraryIdentityLines(
      {
        buildIdSymbol: profile.sidecar.buildIdSymbol,
        abiVersionSymbol: profile.sidecar.abiVersionSymbol,
        buildId: features.buildId,
        abiVersion: profile.sidecar.abiVersion,
      },
      "",
    ).join("\n");
  }
  const llvmSplit =
    profile.emission === "llvm" &&
    profile.optimization === "dev" &&
    !sanitize &&
    programSource !== undefined
      ? splitLlvmLibraryProgram(programSource)
      : null;
  const packTarget = !sanitize ? nativeCodegenTarget() : null;
  if (!sanitize && packTarget === null)
    throw new NativeCodegenError(
      "SC3002",
      nativeCodegenTargetRefusal() ?? "unsupported library target",
    );
  const archiveOptions: Parameters<typeof compileExternalCLibrary>[0] = {
    cPath: llvmPath,
    ...(programSource !== undefined ? { programSource } : {}),
    ...(identityLlvmSource !== undefined ? { identityLlvmSource } : {}),
    ...(llvmSplit !== null
      ? {
          programShards: llvmSplit.shards,
          programPublicSymbols: llvmSplit.publicSymbols,
        }
      : {}),
    outPath: archivePath,
    cacheIdentity: "scriptc-generated-library-v1",
    sanitize,
    optimization: profile.optimization,
    ...(localizeSymbols !== undefined ? { localizeSymbols } : {}),
    ...(profile.instancePerThread ? { threadInstances: true } : {}),
  };
  // The record's link features are turned on here; their names live in the
  // interface (and in noLinkFeatures()), not as a list in this literal.
  archiveOptions.regex = features.regex;
  archiveOptions.assert = features.assert;
  archiveOptions.inspect = features.inspect;
  archiveOptions.symbol = features.symbol;
  archiveOptions.bigint = features.bigint;
  archiveOptions.searchParams = features.searchParams;
  archiveOptions.emitter = features.emitter;
  archiveOptions.zlib = features.zlib;
  archiveOptions.x509 = features.x509;
  archiveOptions.copying = features.copying;
  archiveOptions.textDecoderLegacy = features.textDecoderLegacy;
  archiveOptions.bigintBytes = features.bigintBytes;
  archiveOptions.dynInvoke = features.dynInvoke;
  if (features.recordSourceGet === true) archiveOptions.recordSourceGet = true;
  if (features.arrJoinStr === true) archiveOptions.arrJoinStr = true;
  if (features.dynBuffer === true) archiveOptions.dynBuffer = true;
  if (features.dynTier === true) archiveOptions.dynTier = true;
  if (features.hostAbsentGlobals === true) archiveOptions.hostAbsentGlobals = true;
  // A library whose program can call assert.ifError with a non-Error value
  // compiles the SCR_ASSERT_INSPECT_OPS build of scr_inspect.c and calls
  // scr_inspect_install from its initializer (libraryNativeFeatures); the
  // archive must carry the same flag or the installer is not defined for an
  // embedder to link.
  if (features.assertIfErrorDyn === true) archiveOptions.assertIfErrorDyn = true;
  // A dynamic record cast adopts through scr_decl_adopt.c and an instanceof
  // on a checked-dynamic value walks scr_dyn_class_test.c; the archive must
  // carry both units or the embedder's link fails on the symbols.
  if (features.declAdopt === true) archiveOptions.declAdopt = true;
  if (features.classTestPrototype === true) archiveOptions.classTestPrototype = true;
  if (features.mutableBuffers === true) archiveOptions.mutableBuffers = true;
  if (features.fnMemberProps === true) archiveOptions.fnMemberProps = true;
  if (packTarget !== null) await compilePackedLibrary(archiveOptions, packTarget);
  else await compileExternalCLibrary(archiveOptions);
}

async function emitSemanticLibraryHit(
  hit: SemanticLibraryCacheHit,
  profile: LibraryProfile,
  opts: CompileLibraryOptions,
  archivePath: string,
  cacheRoot: string | null,
  cacheOptions: EarlyLibraryCacheOptions,
  timing: (phase: string, detail?: Record<string, unknown>) => void,
): Promise<CompileLibraryResult> {
  const mod = hit.mod;
  const rootDir = dirname(resolve(opts.profilePath));
  let sidecarJson = hit.sidecarJson;
  if (profile.sidecar !== null) {
    if (mod.lib?.identity === undefined || sidecarJson === null) {
      throw new InternalCompilerError("semantic library cache lost sidecar identity metadata");
    }
    const modules = canonicalModuleGraph(rootDir, hit.sourceTexts);
    const { buildId, sourceHash } = libraryIdentityHashes(
      compilerReleaseVersion(),
      profile.profileBytes,
      modules,
    );
    mod.lib.identity.buildId = buildId;
    hit.native.buildId = buildId;
    sidecarJson = updateSidecarIdentity(sidecarJson, buildId, sourceHash);
  }
  const validation = validateModule(mod);
  if (validation.length > 0) {
    return {
      ok: false,
      diagnostics: validation.map((violation) => iceDiag(violation.message, violation.loc)),
      sourceTexts: hit.sourceTexts,
    };
  }
  await mkdir(opts.outDir, { recursive: true });
  const stem = basename(profile.entry).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "");
  const llvmPath = join(opts.outDir, `${stem}.lib.ll`);
  let translationUnit = hit.translationUnit;
  if (profile.sidecar !== null) {
    translationUnit = replaceLibraryIdentity(translationUnit, mod.lib!.identity!);
  }
  await writeFile(llvmPath, translationUnit);
  timing("semantic-tu-restore", { output_bytes: Buffer.byteLength(translationUnit) });
  let irPath: string | undefined;
  if (opts.emitIr) {
    irPath = join(opts.outDir, `${stem}.lib.ir.json`);
    await writeTextParts(irPath, serializeModuleParts(mod, compilerOwnedFileRoots()));
  }
  await compileLibraryNative(profile, llvmPath, archivePath, opts.sanitize ?? false, hit.native);
  timing("native-archive");
  let sidecarPath: string | undefined;
  if (sidecarJson !== null) {
    sidecarPath =
      profile.sidecar!.path !== null
        ? resolve(dirname(archivePath), profile.sidecar!.path)
        : `${archivePath}.contract.json`;
    await writeFile(sidecarPath, sidecarJson);
  }
  await publishEarlyLibraryCache(cacheRoot, cacheOptions, {
    llvmPath,
    native: hit.native,
    frontend: hit.frontend,
    semantic: { mod, sources: hit.sourceTexts },
    ...(irPath !== undefined ? { irPath } : {}),
    ...(sidecarPath !== undefined ? { sidecarPath } : {}),
  }).catch(() => undefined);
  await pruneBuildCache(cacheRoot);
  timing("semantic-cache-publish");
  timing("complete");
  return {
    ok: true,
    archivePath,
    llvmPath,
    backend: profile.emission,
    ...(irPath !== undefined ? { irPath } : {}),
    ...(sidecarPath !== undefined ? { sidecarPath } : {}),
  };
}

export async function compileLibrary(opts: CompileLibraryOptions): Promise<CompileLibraryResult> {
  clearCompileSessionCaches();
  // A library is always native LLVM code: lower for that lane (native threads exist there, so the Atomics surface
  // lowers to real atomics), whatever an earlier compile in this process left set.
  setBrowserTarget(false);
  setNativeAny(false);
  setCheckedJsdoc(false);
  setJsxLowering(false);
  setLlvmLane(true);
  setWasmGcLane(false);
  const frontendInputs = new FrontendInputTracker();
  try {
    return await frontendInputs.run(() => compileLibraryTracked(opts, frontendInputs));
  } catch (error) {
    if (error instanceof RuntimePackError)
      return {
        ok: false,
        diagnostics: [runtimePackDiagnostic(error, opts.profilePath)],
        sourceTexts: new Map(),
      };
    if (error instanceof NativeCodegenError)
      return {
        ok: false,
        diagnostics: [nativeCodegenDiag(error.diagnosticCode, error.message, opts.profilePath)],
        sourceTexts: new Map(),
      };
    throw error;
  }
}

async function compileLibraryTracked(
  opts: CompileLibraryOptions,
  frontendInputs: FrontendInputTracker,
): Promise<CompileLibraryResult> {
  const timingOn = process.env["SCRIPTC_TIMING"] === "1";
  const timingStart = performance.now();
  let timingLast = timingStart;
  const timing = (phase: string, detail: Record<string, unknown> = {}): void => {
    if (!timingOn) return;
    const now = performance.now();
    process.stderr.write(
      `scriptc timing ${JSON.stringify({
        phase,
        phase_ms: Math.round((now - timingLast) * 10) / 10,
        total_ms: Math.round((now - timingStart) * 10) / 10,
        ...timingProcessMetrics(),
        ...detail,
      })}\n`,
    );
    timingLast = now;
  };
  const loadedProfile = loadLibraryProfile(resolve(opts.profilePath));
  timing("profile-load");
  if (!loadedProfile.ok) {
    return { ok: false, diagnostics: loadedProfile.diagnostics, sourceTexts: new Map() };
  }
  const profile = loadedProfile.profile;
  const entryPath = profile.entry;
  const profileDir = dirname(resolve(opts.profilePath));
  for (let directory = dirname(entryPath); ; directory = dirname(directory)) {
    for (const name of ["tsconfig.json", "package.json"]) {
      // Project configuration and package-realm metadata can affect the
      // frontend even when TypeScript did not request their bytes through
      // its delegated filesystem callbacks (tsgo may read them server-side).
      frontendInputs.run(() => {
        const path = join(directory, name);
        trackedReadFile(path);
      });
    }
    if (directory === profileDir || dirname(directory) === directory) break;
  }
  // Mobile-target admission first — a pure env/host check, so a refused
  // pairing never reaches toolchain discovery. iOS targets (device and
  // simulator) build on darwin hosts only: the Apple SDK sysroot and the
  // Mach-O localization linker live there. Android builds from any host
  // with an NDK; a near-miss mobile spelling refuses with the supported
  // set named.
  {
    const mobileRefusal = mobileTargetRefusal(process.env["SCRIPTC_TARGET"] ?? "");
    if (mobileRefusal !== null) {
      return {
        ok: false,
        diagnostics: decorateLibraryRefusals(
          [{ code: "SC3002", message: mobileRefusal, loc: { file: entryPath, start: 0, end: 0 } }],
          profile,
        ),
        sourceTexts: new Map(),
      };
    }
  }

  const buildPlatform = buildTargetPlatform();
  const archivePath =
    opts.outPath ??
    join(
      opts.outDir,
      `${basename(entryPath).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "")}${buildPlatform === "wasi" ? ".wasm" : ".lib.a"}`,
    );
  if (buildPlatform === "wasi") {
    const refusal = libraryWasmRefusal(profile, opts.sanitize ?? false);
    if (refusal !== null) return { ok: false, diagnostics: [refusal], sourceTexts: new Map() };
  }

  // Multi-instance library mode (abi.localize_runtime) localizes per
  // OBJECT FORMAT: ELF and COFF archives localize from any host (cross
  // ELF merges through the cross driver's own lld; COFF merges and
  // demotes in process — see native-toolchain.ts's localizeLibraryObjects), and Mach-O
  // localization runs the macOS host linker, so macos and ios targets
  // admit darwin hosts only (the mobile admission above already refused
  // an ios triple off darwin). Everything else refuses before frontend/
  // backend work, naming the pairing. WASI refuses localization above:
  // each WebAssembly.Instance already owns its runtime state.
  if (profile.localizeRuntime && buildPlatform !== "wasi") {
    const packTarget = nativeCodegenTarget();
    const driver = opts.sanitize
      ? resolveCc()
      : {
          target: packTarget?.llvmTriple ?? process.env["SCRIPTC_TARGET"] ?? null,
        };
    const platform = buildPlatform;
    const targetArch = driver.target?.split("-", 1)[0] ?? null;
    // Native Linux retains its host-binutils implementation. Cross ELF is
    // rebuilt in process and currently accepts the two verified ELF64,
    // little-endian architectures; COFF is rebuilt in process and accepts
    // AMD64 only. Keep this preflight in lockstep with object-localize.ts so
    // unsupported object classes refuse before frontend/backend work.
    const supported =
      (platform === "linux" &&
        (driver.target === null || targetArch === "x86_64" || targetArch === "aarch64")) ||
      (platform === "win32" &&
        (driver.target === null ? process.arch === "x64" : targetArch === "x86_64")) ||
      (platform === "darwin" && process.platform === "darwin");
    if (!supported) {
      const subject =
        platform === "win32"
          ? "runtime-localized (multi-instance) library archives (COFF localization currently requires x86_64)"
          : platform === "linux" && driver.target !== null
            ? "runtime-localized (multi-instance) library archives (cross-ELF localization currently requires x86_64 or aarch64)"
            : platform === "darwin"
              ? `runtime-localized (multi-instance) library archives on ${process.platform} hosts (Mach-O localization runs the macOS host linker)`
              : "runtime-localized (multi-instance) library archives";
      return {
        ok: false,
        diagnostics: decorateLibraryRefusals(
          [
            targetRefusalDiag(process.env["SCRIPTC_TARGET"] || driver.target || platform, subject, {
              file: entryPath,
              start: 0,
              end: 0,
            }),
          ],
          profile,
        ),
        sourceTexts: new Map(),
      };
    }
  }

  const cacheRoot =
    provenanceSources() === null ? await prepareBuildCacheRoot(buildCacheRoot()) : null;
  const earlyCacheOptions: EarlyLibraryCacheOptions = {
    profilePath: opts.profilePath,
    profileBytes: profile.profileBytes,
    entryPath,
    outDir: opts.outDir,
    ...(opts.outPath !== undefined ? { outPath: opts.outPath } : {}),
    emitIr: opts.emitIr ?? false,
    sanitize: opts.sanitize ?? false,
    target: `${process.env["SCRIPTC_TARGET"] ?? "native"}:${buildPlatform}:${process.arch}`,
    compiler: [process.env["SCRIPTC_CC"] ?? "clang"],
    nodeVersion: process.version,
    implementation: await libraryFrontendImplementationFingerprint(),
  };
  const earlyHit = await readEarlyLibraryCache(
    cacheRoot,
    earlyCacheOptions,
    profile.sidecar === null ? undefined : profile.sidecar.path,
  );
  if (earlyHit !== null) {
    timing("early-cache-hit");
    await compileLibraryNative(
      profile,
      earlyHit.llvmPath,
      archivePath,
      opts.sanitize ?? false,
      earlyHit.native,
    );
    timing("native-archive");
    timing("complete");
    return {
      ok: true,
      archivePath,
      llvmPath: earlyHit.llvmPath,
      backend: earlyHit.native.backend,
      ...(earlyHit.irPath !== undefined ? { irPath: earlyHit.irPath } : {}),
      ...(earlyHit.sidecarPath !== undefined ? { sidecarPath: earlyHit.sidecarPath } : {}),
    };
  }
  timing("early-cache-miss");
  const semanticHit = await readSemanticLibraryCache(
    cacheRoot,
    earlyCacheOptions,
    profile.sidecar === null ? undefined : profile.sidecar.path,
    // A dev library's translation unit carries the sources it was emitted
    // from, so a cached one is reusable only when no edit moved a source
    // position the frontend read (a comment or whitespace edit does).
    carriesDebugSources(profile.optimization, false),
  );
  if (semanticHit !== null) {
    timing("semantic-cache-hit", { changed_sources: semanticHit.changedSources.length });
    return emitSemanticLibraryHit(
      semanticHit,
      profile,
      opts,
      archivePath,
      cacheRoot,
      earlyCacheOptions,
      timing,
    );
  }
  timing("semantic-cache-miss");

  const prepared = prepareLibrary(
    profile,
    opts.profilePath,
    compilerReleaseVersion(),
    buildPlatform,
    nodeFrontend,
    timing,
  );
  if (!prepared.ok) return prepared;
  const { mod, sourceTexts, sidecarJson } = prepared;
  const fail = (diagnostics: ScrDiagnostic[]): CompileLibraryResult => ({
    ok: false,
    diagnostics: decorateLibraryRefusals(diagnostics, profile),
    sourceTexts,
  });

  await mkdir(opts.outDir, { recursive: true });
  const stem = basename(entryPath).replace(/\.(ts|mts|cts|js|mjs|cjs)$/, "");
  const llvmPath = join(opts.outDir, `${stem}.lib.ll`);
  try {
    const ll = emitLlvmModuleSource(mod, {
      targetTriple: process.env["SCRIPTC_TARGET"] ?? "",
      pointerBits: buildPlatform === "wasi" ? 32 : 64,
      wasi: buildPlatform === "wasi",
      objectAudit: opts.sanitize === true,
      sanitizeAttributes: opts.sanitize === true,
      timing,
      ...inlineRcOption(profile.optimization, opts.sanitize === true),
      // A dev library carries the sources a dev executable does, so native
      // debuggers and stack frames name the TypeScript lines.
      ...(carriesDebugSources(profile.optimization, false) ? { debugSources: sourceTexts } : {}),
      ...(profile.filePrefixMap.length === 0 ? {} : { sourcePathMap: profile }),
    });
    timing("llvm-emit", {
      output_bytes:
        typeof ll === "string"
          ? Buffer.byteLength(ll)
          : ll.reduce(
              (bytes, part) =>
                bytes + (isFileTextPart(part) ? part.length : Buffer.byteLength(part)),
              0,
            ),
    });
    await writeTextParts(llvmPath, ll);
    timing("llvm-write");
  } catch (err) {
    if (!(err instanceof LlvmUnsupportedError)) throw err;
    return fail(llvmRefusalDiags(err, entryPath));
  }

  let irPath: string | undefined;
  if (opts.emitIr) {
    irPath = join(opts.outDir, `${stem}.lib.ir.json`);
    await writeTextParts(irPath, serializeModuleParts(mod, compilerOwnedFileRoots()));
  }

  const nativeFeatures = libraryNativeFeatures(mod, profile.emission);
  await compileLibraryNative(
    profile,
    llvmPath,
    archivePath,
    opts.sanitize ?? false,
    nativeFeatures,
  );
  timing("native-archive");

  // The sidecar lands beside the compiled object, written by the same
  // invocation (profile-declared name; the neutral default when the
  // profile states none is <out>.contract.json).
  let sidecarPath: string | undefined;
  if (sidecarJson !== null) {
    sidecarPath =
      profile.sidecar!.path !== null
        ? resolve(dirname(archivePath), profile.sidecar!.path)
        : `${archivePath}.contract.json`;
    await writeFile(sidecarPath, sidecarJson);
  }
  const earlyPublish: EarlyLibraryCachePublish = {
    llvmPath,
    native: nativeFeatures,
    frontend: frontendInputs.snapshot(),
    semantic: { mod, sources: sourceTexts },
    ...(irPath !== undefined ? { irPath } : {}),
    ...(sidecarPath !== undefined ? { sidecarPath } : {}),
  };
  await publishEarlyLibraryCache(cacheRoot, earlyCacheOptions, earlyPublish).catch(() => undefined);
  await pruneBuildCache(cacheRoot);
  timing("early-cache-publish");
  timing("complete");
  return {
    ok: true,
    archivePath,
    llvmPath,
    backend: profile.emission,
    ...(irPath !== undefined ? { irPath } : {}),
    ...(sidecarPath !== undefined ? { sidecarPath } : {}),
  };
}

/** A lowered program as a WasmGC build: the release policy (no reachable unsupported-operation fence, no dev
 * optimization), the emit with the options the compile request resolves to, and the artifacts beside the binary (source
 * map, host imports and modules, fence receipt, link and specialization manifests, release manifest). Whole-program
 * builds and object links (link/build.ts emitLinkedWasmGc) share it, so both refuse and receipt alike. */
/** The WasmGC output under its capability modes (docs/capabilities.md §4): the preferred artifact, then at most one
 * compat variant when a declared target needs one and the program uses the feature that differs. */
async function emitWasmGcArtifacts(mod: IrModule, opts: CompileRequestOptions, entryPath: string, sourceTexts: Map<string, string>,
  profileSites: SiteProfileIndex | undefined, observed?: ObservedIndex): Promise<CompileRequestResult> {
  // Run-wide defaults for two experimental options, for a test run that turns one on for every build (a fixture's own
  // options win): SCRIPTC_WASMGC_KERNEL_DISCOVERY=report|count|lower|shadow and SCRIPTC_WASMGC_TYPED_LOOP_TWINS=1.
  const envDiscovery = process.env["SCRIPTC_WASMGC_KERNEL_DISCOVERY"];
  if (opts.experimentalKernelDiscovery === undefined && (envDiscovery === "report" || envDiscovery === "count" || envDiscovery === "lower" || envDiscovery === "shadow"))
    opts = { ...opts, experimentalKernelDiscovery: envDiscovery };
  if (opts.experimentalTypedLoopTwins === undefined && process.env["SCRIPTC_WASMGC_TYPED_LOOP_TWINS"] === "1") opts = { ...opts, experimentalTypedLoopTwins: true };
  // The kernel library's lane calls become calls into the scriptw:kernels host module (kernel-dispatch.ts).
  mod = bindKernelHostCalls(mod);
  // Kernel discovery (opt-in): the report of every loop, in "count" builds each loop's trip counter, and in "lower"
  // builds the fused-upload sites lowered to auto kernels.
  let autoLowering: AutoLowering | null = null;
  const discoveryPath = opts.outPath.replace(/\.wasm$/, "") + ".kernel-discovery.json";
  if (opts.experimentalKernelDiscovery) {
    const lineStarts = new Map<string, number[]>();
    const lineOf = (loc: SrcLoc): number => {
      let starts = lineStarts.get(loc.file);
      if (!starts) {
        const text = sourceTexts.get(loc.file) ?? (() => { try { return readFileSync(loc.file, "utf8"); } catch { return ""; } })();
        starts = [0];
        for (let k = 0; k < text.length; k++) if (text.charCodeAt(k) === 10) starts.push(k + 1);
        lineStarts.set(loc.file, starts);
      }
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= loc.start) lo = mid; else hi = mid - 1; }
      return lo + 1;
    };
    const base = dirname(resolve(entryPath));
    const discoveryOpts = { lineOf, fileName: (file: string) => relative(base, file).split(sep).join("/") };
    const report = discoverKernelLoops(mod, discoveryOpts);
    if (opts.experimentalKernelDiscovery === "lower" || opts.experimentalKernelDiscovery === "shadow") {
      autoLowering = lowerAutoKernels(mod, discoveryOpts, AUTO_KERNEL_FIRST_BINDING, opts.experimentalKernelDiscovery === "shadow");
      mod = autoLowering.module;
      for (const note of autoLowering.notes) Object.assign(report.loops[note.site]!, note.lowered ? { lowered: note.name, lane: note.mode, ...(note.reason ? { note: note.reason } : {}) } : { notLowered: note.reason });
    }
    await writeFile(discoveryPath, JSON.stringify({ ...report, mode: opts.experimentalKernelDiscovery }, null, 2) + "\n");
    if (opts.experimentalKernelDiscovery === "count") mod = instrumentKernelLoops(mod, report);
  } else await rm(discoveryPath, { force: true });
  // Typed loop twins (browser native dyn): each accepted loop's typed body, chosen at loop entry (loop-twins.ts). After
  // the auto lowering, so the loop an upload site keeps for the CPU gets one too. `<out>.loop-twins.json` says which.
  const twinsPath = opts.outPath.replace(/\.wasm$/, "") + ".loop-twins.json";
  if (opts.experimentalTypedLoopTwins && opts.browser === true && opts.dynModel === "native") {
    const twins = twinLoops(mod);
    mod = twins.module;
    await writeFile(twinsPath, JSON.stringify({ loops: twins.notes }, null, 2) + "\n");
  } else await rm(twinsPath, { force: true });
  // A profile record build (scriptw project-gen's first step): observation points in the program's own functions, and the
  // site table beside the module.
  if (opts.profileRecord === true) {
    const rec = profileRecordPass(mod);
    mod = rec.module;
    recordSiteCounts.set(mod, rec.sites.length);
    // `texts`: the sha256 of each file's text as this build read it (an npm package's after its source rewrites, a
    // .tsx file's with its JSX rewritten), which the sites' spans point into: a build given the run (profile/observed.ts)
    // uses a file's sites only while it reads that same text.
    const texts = Object.fromEntries([...new Set(rec.sites.map((s) => s.file))].sort().flatMap((f) => { const t = sourceTexts.get(f); return t === undefined ? [] : [[f, createHash("sha256").update(t).digest("hex")]]; }));
    await writeFile(`${opts.outPath}.profile-sites.json`, JSON.stringify({ schema: "scriptw-profile-sites/1", kinds: VALUE_KINDS, slots: SITE_SLOTS, sites: rec.sites, texts }) + "\n");
  }
  const parsedCaps = typeof opts.capabilities === "object" ? { request: opts.capabilities, errors: [] as string[] } : parseCapabilities(opts.capabilities);
  const parsedTargets = parseTargets(opts.targets ?? DEFAULT_TARGETS);
  const optionErrors = [...parsedCaps.errors, ...parsedTargets.errors];
  if (optionErrors.length) return { ok: false, diagnostics: optionErrors.map(m => nativeCodegenDiag("SC3002", m, entryPath)), sourceTexts };
  // Without capabilities or targets the compiler builds the baseline only (no variant set); the npm package asks for auto.
  const explicitCaps = opts.capabilities !== undefined || opts.targets !== undefined;
  const request: CapabilityRequest = { ...parsedCaps.request, ...(explicitCaps ? {} : { preset: "baseline" as const }), ...(parsedCaps.request.relaxedSimd === undefined && opts.experimentalRelaxedSimd === true ? { relaxedSimd: true } : {}) };
  let preferred = preferredMode(request);
  // A browser module that hands byte views to the page gets fixed memory unless the build asked for resizable views
  // (pageViewsMode): whether it does is known once the module is built, so the emitter asks then (settleMode).
  const settleMode = (uses: CapabilityUses): CapabilityMode | null => {
    const fixedViews = pageViewsMode(request, preferred, uses, opts.browser === true);
    if (fixedViews) preferred = fixedViews;
    return fixedViews;
  };
  const first = await emitWasmGcArtifact(mod, opts, entryPath, sourceTexts, profileSites, fences0(mod), preferred, "preferred", observed, settleMode);
  if (!first.ok || first.artifact.kind !== "wasmgc") return first;
  const uses = first.artifact.capabilityUses!;
  const plan = planVariants(request, preferred, uses, parsedTargets.targets);
  if (plan.errors.length) return { ok: false, diagnostics: plan.errors.map(m => nativeCodegenDiag("SC3002", m, entryPath)), sourceTexts };
  const variantsPath = `${opts.outPath}.variants.json`;
  const compatPath = opts.outPath.replace(/(\.wasm)?$/, ".compat.wasm");
  const variants: { path: string; key: string; requires: Requirement[] }[] = [{ path: opts.outPath, key: first.artifact.capabilities!.key, requires: first.artifact.capabilities!.requires }];
  if (plan.compat) {
    const second = await emitWasmGcArtifact(mod, { ...opts, outPath: compatPath }, entryPath, sourceTexts, profileSites, fences0(mod), plan.compat, "compat", observed);
    if (!second.ok || second.artifact.kind !== "wasmgc") return second;
    variants.push({ path: compatPath, key: second.artifact.capabilities!.key, requires: second.artifact.capabilities!.requires });
    const set: VariantSet = { schema: VARIANTS_SCHEMA, variants: variants.map(v => ({ file: basename(v.path), key: v.key, requires: v.requires })) };
    await writeFile(variantsPath, JSON.stringify(set, null, 2) + "\n");
  } else await rm(variantsPath, { force: true });
  const kernels = await writeKernelSidecars(mod, opts.outPath, sourceTexts, entryPath, first.artifact.capabilities!.key, autoLowering);
  const uploadKernels = uploadKernelsReport();
  const uploadReportPath = opts.outPath.replace(/\.wasm$/, "") + ".upload-kernels.json";
  if (uploadKernels) await writeFile(uploadReportPath, JSON.stringify(uploadKernels, null, 2) + "\n");
  else await rm(uploadReportPath, { force: true });
  const threadLink = (opts as { wasmLink?: WasmGcLink }).wasmLink;
  const explain = threadLink?.memory?.shared
    ? [...plan.explain, `threads: the module imports its memory as a shared ${threadLink.memory.module}.${threadLink.memory.name}; each thread's instance exports ${threadLink.exports?.length ? threadLink.exports.join(", ") : "no calls (the entry exports no plain functions)"}`]
    : plan.explain;
  return { ...first, artifact: { ...first.artifact, variants, explainCapabilities: explain, ...(substitutionReport ? { substitutions: substitutionReport } : {}), ...(kernels ? { kernels } : {}), ...(uploadKernels ? { uploadKernels } : {}) } };
}

/** The kernel lane's sidecars (backend/wgsl): `<stem>.kernels.wgsl` and `<stem>.kernels.json` next to the module, when
 * the program uses the kernel library; stale ones are removed otherwise. */
async function writeKernelSidecars(mod: IrModule, outPath: string, sourceTexts: Map<string, string>, entryPath: string, capabilityKey: string,
  auto: AutoLowering | null): Promise<KernelBuildReport | undefined> {
  const stem = outPath.replace(/\.wasm$/, "");
  const wgslPath = `${stem}.kernels.wgsl`, manifestPath = `${stem}.kernels.json`;
  const autoKernels = auto?.kernels.length ? auto : null;
  if (!intrinsicModule(mod, "kernel") && !autoKernels) { await rm(wgslPath, { force: true }); await rm(manifestPath, { force: true }); return undefined; }
  const analysis = intrinsicModule(mod, "kernel") ? analyzeKernels(sourceTexts, { strictMath: /;math=strict/.test(capabilityKey) }) : { accepted: [], refused: [] };
  const base = dirname(resolve(entryPath));
  const emitted = emitKernelSidecars(analysis, basename(wgslPath), (file) => relative(base, file).split(sep).join("/"));
  const wgsl = autoKernels ? `${emitted.wgsl}\n// Auto kernels (experimentalKernelDiscovery "lower"): loops of the program, generated from their IR.\n${autoKernels.wgsl}` : emitted.wgsl;
  const manifest = autoKernels ? { ...emitted.manifest, auto: autoKernels.kernels } : emitted.manifest;
  await writeFile(wgslPath, wgsl);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  return { wgsl: wgslPath, manifest: manifestPath, accepted: manifest.kernels.map((k) => k.name),
    refused: manifest.refused.map((r) => ({ code: r.code, kernel: r.name, message: `kernel '${r.name}' stays on the CPU: ${r.reason}`, file: r.file, line: r.line, column: r.column })) };
}

/** The fences of a module (the release gate's list). */
const fences0 = (mod: IrModule) => collectFences(mod);

/** Whether Math.sin, Math.cos and Math.tan are the host's (CompileBaseOptions.hostMath): browser builds, on unless
 * asked off (SCRIPTC_WASMGC_NO_HOST_TRIG=1 turns it off for a test run). The emitter keeps the in-module routines for a
 * math=strict build. */
function hostMathOn(opts: CompileRequestOptions): boolean {
  if (process.env["SCRIPTC_WASMGC_NO_HOST_TRIG"] === "1") return false;
  return opts.browser === true && opts.hostMath !== false;
}

async function emitWasmGcArtifact(mod: IrModule, opts: CompileRequestOptions, entryPath: string, sourceTexts: Map<string, string>,
  profileSites: SiteProfileIndex | undefined, collected: ReturnType<typeof collectFences>, capabilityMode: CapabilityMode, capabilityVariant: "preferred" | "compat", observed?: ObservedIndex,
  settleMode?: (uses: CapabilityUses) => CapabilityMode | null): Promise<CompileRequestResult> {
  // One list for the release gate and the fence receipt (the emitter copies before it changes the IR), so a fence
  // refuses a release exactly when the receipt reports it.
  const fences = collected;
  if (opts.release) {
    // A release build: optimized, and no reachable unsupported-operation fence.
    if (opts.optimization === "dev") return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "a release build cannot use optimization \"dev\"", entryPath)], sourceTexts };
    if (fences.length > 0) {
      return { ok: false, sourceTexts, diagnostics: fences.map((f) => ({ ...nativeCodegenDiag("SC3002",
        releaseFenceMessage(f.code, f.message), entryPath), loc: f.loc })) };
    }
  }
  {
    let emitted: WasmGcEmitResult;
    const wantSourceMap = opts.sourceMap === true || process.env["SCRIPTC_WASMGC_SOURCE_MAP"] === "1";
    // The text the compiler read for a file, else what is on disk now.
    const sourceText = (file: string): string | undefined => {
      const known = sourceTexts.get(file);
      if (known !== undefined) return known;
      try { return readFileSync(file, "utf8"); } catch { return undefined; }
    };
    try {
      emitted = emitWasmGcModule(mod, { jsFences: !opts.release, ...(wantSourceMap ? { sourceMap: { sourceText, url: opts.sourceMapUrl ?? process.env["SCRIPTC_WASMGC_SOURCE_MAP_URL"] ?? `${basename(opts.outPath)}.map`, sourcesContent: opts.sourceMapContent === true || process.env["SCRIPTC_WASMGC_SOURCE_MAP_CONTENT"] === "1" } } : {}), fuseTestCasts: opts.fuseTestCasts === true, noPageFacades: opts.noPageFacades === true, ...(opts.inModuleMath === false ? { inModuleMath: false } : {}), ...(opts.inModuleIntStrings === false ? { inModuleIntStrings: false } : {}), ...(hostMathOn(opts) ? { hostTrig: true } : {}), ...(opts.fastMath !== false ? { fastTrig: true } : {}), experimentalTsNativeAny: opts.experimentalTsNativeAny === true, experimentalOpaquePageExpandos: opts.experimentalOpaquePageExpandos === true, experimentalRelaxedSimd: capabilityMode.relaxedSimd, capabilityMode, capabilityVariant, ...(settleMode ? { settleMode } : {}), ...(substitutionReport?.applied.length ? { substitutions: substitutionReport.applied } : {}), experimentalDynI31: opts.experimentalDynI31 === true, experimentalDomMirror: opts.experimentalDomMirror === true, experimentalPageBuffersStayPage: opts.experimentalPageBuffersStayPage === true, undefinedSlots: opts.experimentalUndefinedSlots !== false && process.env["SCRIPTC_NO_UNDEFINED_SLOTS"] !== "1", castWriteThrough: opts.experimentalCastWriteThrough === true || process.env["SCRIPTC_WASMGC_CAST_WRITE_THROUGH"] === "1", hostHandles: opts.hostHandles === true, stripSourceSites: opts.stripSourceSites === true, ...(dynInlineSlots(opts) ? { experimentalDynInlineSlots: dynInlineSlots(opts) } : {}), experimentalJsConstructorStructs: opts.experimentalJsConstructorStructs === true, experimentalJsLiteralStructs: opts.experimentalJsLiteralStructs === true, experimentalJsPointsTo: opts.experimentalJsPointsTo === true, optimizeLevel: opts.optimization === "dev" ? 0 : 2, engineDyn: opts.browser === true && opts.dynModel !== "native", browser: opts.browser === true, ...(opts.experimentalJsSpecialize === "guarded" ? { experimentalJsSpecialize: opts.experimentalJsSpecialize, experimentalJsSpecializeProperties: opts.experimentalJsSpecializeProperties, experimentalJsSpecializeCounters: opts.experimentalJsSpecializeCounters } : {}), ...(classSitesOption(opts, entryPath) ? { classSites: classSitesOption(opts, entryPath)! } : {}), ...(recordSiteCounts.has(mod) ? { profileRecordSites: recordSiteCounts.get(mod)! } : {}), ...(opts.experimentalNumberShadows ? { numberShadows: opts.experimentalNumberShadows } : {}), ...(profileSites ? { profileSites, profileMinInvocations: Number(process.env["SCRIPTC_PGO_MIN_INVOCATIONS"] ?? 0) || 0, profileCounters: opts.experimentalJsSpecializeCounters === true } : {}), ...(observed ? { observed } : {}), ...(opts.experimentalColdSplit ? { keepNames: true } : {}), ...(nativeSpread(opts) ? { nativeSpread: true } : {}), ...((opts as { wasmLink?: WasmGcLink }).wasmLink ? { link: (opts as { wasmLink?: WasmGcLink }).wasmLink } : {}) });
    } catch (err) {
      if (!(err instanceof WasmGcUnsupportedError)) throw err;
      return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", err.message, entryPath)], sourceTexts };
    }
    // A release build emits with jsFences off, so a construct the backend cannot emit refuses above instead of fencing.
    // Should a backend fence reach a release module all the same, the release refuses it like a frontend fence.
    if (opts.release && emitted.fences?.length) {
      return { ok: false, sourceTexts, diagnostics: emitted.fences.map((f) => ({ ...nativeCodegenDiag("SC3002", releaseFenceMessage("SC3002", f.construct), entryPath),
        ...(f.loc ? { loc: f.loc } : {}) })) };
    }
    if (opts.wasmTransforms?.length) emitted = await applyWasmTransforms(emitted, opts.wasmTransforms, { entryPath, outPath: opts.outPath, release: opts.release === true, ...(emitted.pendingFinish ? { pendingFinish: emitted.pendingFinish } : {}) });
    const writeStart = performance.now();
    await mkdir(dirname(opts.outPath), { recursive: true });
    if (opts.experimentalColdSplit) {
      if (emitted.sourceMap !== undefined) return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "experimentalColdSplit does not carry a source map yet: build without one", entryPath)], sourceTexts };
      const recordings = opts.experimentalColdSplit === "record" ? [] : await readRecordings(opts.experimentalColdSplit, entryPath);
      if (typeof recordings === "string") return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", recordings, entryPath)], sourceTexts };
      const split = await coldSplit(emitted.binary, opts, recordings);
      if (typeof split === "string") return { ok: false, diagnostics: [splitProofDiag(split, entryPath)], sourceTexts };
      emitted = { ...emitted, binary: split };
    } else await rm(`${opts.outPath}.split.json`, { force: true });
    await writeFile(opts.outPath, emitted.binary);
    if (emitted.sourceMap !== undefined) await writeFile(`${opts.outPath}.map`, emitted.sourceMap);
    else await rm(`${opts.outPath}.map`, { force: true });
    await writeFile(`${opts.outPath}.host.json`, JSON.stringify(emitted.hostImports, null, 2) + "\n");
    // The resolved capabilities (the module's scriptc.capabilities section, as a file for tools that do not read wasm).
    if (emitted.capabilities) await writeFile(`${opts.outPath}.capabilities.json`, JSON.stringify(emitted.capabilities, null, 2) + "\n");
    if (emitted.hostModules) await writeFile(`${opts.outPath}.host-modules.json`, JSON.stringify(emitted.hostModules, null, 2) + "\n");
    else await rm(`${opts.outPath}.host-modules.json`, { force: true });
    // The fence receipt: every JavaScript construct this build compiled as a
    // runtime error instead of code (the frontend's deferred statement
    // fences and the backend's jsFences), so nothing is dropped silently.
    const frontendFences = fences, backendFences = emitted.fences ?? [];
    if (frontendFences.length || backendFences.length) await writeFile(`${opts.outPath}.fences.json`, JSON.stringify({ schema: "scriptc-wasmgc-fences/1",
      note: "JavaScript constructs compiled as runtime errors (each throws when its code runs); a release build refuses them",
      backend: backendFences, frontend: frontendFences }, null, 2) + "\n");
    else await rm(`${opts.outPath}.fences.json`, { force: true });
    // Discrete library compilation: a shared-runtime module's link manifest
    // (its compile-time atoms, which a client's continue).
    const sharedLink = (opts as { wasmLink?: WasmGcLink }).wasmLink;
    if (sharedLink?.sharedRuntime) await writeFile(`${opts.outPath}.link.json`, JSON.stringify({ schema: "scriptc-wasmgc-link/1", namespace: sharedLink.namespace, role: sharedLink.sharedRuntime.role, atoms: emitted.atoms ?? [] }) + "\n");
    else await rm(`${opts.outPath}.link.json`, { force: true });
    if (opts.experimentalJsSpecialize === "guarded") await writeFile(`${opts.outPath}.specialization.json`, JSON.stringify({ schema: "scriptc-js-specialization/1", mode: opts.experimentalJsSpecialize, properties: opts.experimentalJsSpecializeProperties ?? null, counters: emitted.specializationCounters, sites: emitted.specializations }, null, 2) + "\n");
    else if (profileSites) await writeFile(`${opts.outPath}.specialization.json`, JSON.stringify({ schema: "scriptc-js-specialization/1", mode: "profile", counters: opts.experimentalJsSpecializeCounters === true,
      profile: { path: profileSites.path, sha256: profileSites.sha256, kept: profileSites.kept, survived: profileSites.survived, dropped: profileSites.dropped, otherEntry: profileSites.otherEntry, unkeyed: profileSites.unkeyed, ...(profileSites.coverage ? { coverage: profileSites.coverage } : {}), files: profileSites.files },
      totals: emitted.profileReport?.totals ?? {}, sites: emitted.profileReport?.sites ?? [],
      // Lifted functions have no source name: their spans key CPU-profile frames back to source (and to profile sites' fn).
      functions: Object.fromEntries(mod.functions.filter(f => f.name.startsWith("%") && f.loc?.file).map(f => [f.name, f.loc])) }, null, 2) + "\n");
    else await rm(`${opts.outPath}.specialization.json`, { force: true });
    // A project-gen run's decisions: which files' sites the build used, which were stale, and what they guarded.
    if (observed) await writeFile(`${opts.outPath}.observed.json`, JSON.stringify({ schema: "scriptw-observed/1", profile: observed.dir, ...observed.report, guarded: emitted.observedReport ?? null }, null, 1) + "\n");
    else await rm(`${opts.outPath}.observed.json`, { force: true });
    // The class-site experiment: which mode and profile built this module, and what it guarded (receipts cite it).
    // A recording build's site table also gets the sha256 of each source text its sites name, as the compiler read it
    // (an npm package's text can differ from its file), so a site profile made from it matches those spans.
    const classSitesMode = classSitesOption(opts, entryPath) ?? process.env["SCRIPTC_WASMGC_CLASS_SITES"];
    const classSitesRecord = classSitesMode?.startsWith("record:") ? classSitesMode.slice("record:".length) : undefined;
    if (emitted.classSites?.mode === "record" && classSitesRecord) {
      try {
        const table = JSON.parse(readFileSync(classSitesRecord, "utf8")) as { keys: string[]; files?: Record<string, string> };
        if (!table.files) {
          table.files = {};
          for (const key of table.keys) {
            const file = /^[^|]*\|(.*):-?\d+--?\d+$/.exec(key)?.[1];
            const text = file === undefined || table.files[file] !== undefined ? undefined : sourceTexts.get(file) ?? (() => { try { return readFileSync(file, "utf8"); } catch { return undefined; } })();
            if (file !== undefined && text !== undefined) table.files[file] = createHash("sha256").update(text).digest("hex");
          }
          await writeFile(classSitesRecord, JSON.stringify(table) + "\n");
        }
      } catch { /* the table belongs to the emitter; without it there is nothing to add */ }
    }
    if (emitted.classSites) {
      const profile = emitted.classSites.mode === "profile" ? (classSitesOption(opts, entryPath) ?? process.env["SCRIPTC_WASMGC_CLASS_SITES"]) : undefined;
      await writeFile(`${opts.outPath}.class-sites.json`, JSON.stringify({ schema: "scriptw-class-sites-build/1", ...emitted.classSites,
        ...(profile ? { profile: basename(profile), profileSha256: createHash("sha256").update(readFileSync(profile)).digest("hex") } : {}) }, null, 1) + "\n");
    } else await rm(`${opts.outPath}.class-sites.json`, { force: true });
    if (opts.release) await writeFile(`${opts.outPath}.manifest.json`, JSON.stringify(wasmGcManifest(mod, emitted, opts), null, 2) + "\n");
    return { ok: true, artifact: { kind: "wasmgc", path: opts.outPath, asyncLiveness: emitted.asyncLiveness,
      ...(emitted.capabilities ? { capabilities: emitted.capabilities } : {}), ...(emitted.capabilityUses ? { capabilityUses: emitted.capabilityUses } : {}), ...(emitted.optimizer ? { optimizer: emitted.optimizer } : {}),
      ...(emitted.phases ? { emitPhases: emitted.phases } : {}), ...(emitted.helpers ? { emitHelpers: emitted.helpers } : {}), ...(emitted.pendingFinish ? { pendingFinish: emitted.pendingFinish } : {}), writeMs: Math.round(performance.now() - writeStart) } };
  }
}

/** The recordings experimentalColdSplit names, in order, or why one cannot be used. */
async function readRecordings(list: string, entryPath: string): Promise<RanProfile[] | string> {
  const recordings: RanProfile[] = [];
  for (const name of list.split(",")) {
    const file = resolve(dirname(entryPath), name.trim());
    try { recordings.push(mergeRecordings([JSON.parse(await readFile(file, "utf8")) as RanProfile])); }
    catch (e) { return `${shownFrom(entryPath, file)} is no recording to split by: ${(e as Error).message}`; }
  }
  return recordings;
}

/** experimentalColdSplit over a finished module that kept its function names: answers the module to write at `outPath`,
 * and writes its other parts and the report beside it. With experimentalSplitProof, why the split is not proven instead,
 * and nothing written. */
async function coldSplit(binary: Uint8Array, opts: CompileRequestOptions, [ran, ...then]: RanProfile[]): Promise<Uint8Array | string> {
  const reportPath = `${opts.outPath}.split.json`, keepNames = opts.optimization === "dev" || !!process.env["SCRIPTC_WASMGC_NAMED"];
  try {
    // An earlier build's parts, of which this one may have fewer.
    const before = await readFile(reportPath, "utf8").then((t) => JSON.parse(t) as { parts?: { file: string }[] }, () => null);
    for (const part of before?.parts ?? []) await rm(join(dirname(opts.outPath!), basename(part.file)), { force: true });
    if (opts.experimentalColdSplit === "record") { await rm(reportPath, { force: true }); return recordingModule(binary); }
    const stem = basename(opts.outPath!).replace(/\.wasm$/, "");
    const { first, parts, report } = splitModule(binary, ran!, { then, ...(process.env["SCRIPTC_SPLIT_ALL_TYPES"] === "1" ? { allTypes: true } : {}), ...(process.env["SCRIPTC_SPLIT_FIRST_STUBS"] === "1" ? { firstStubs: true } : {}), file: (_, bytes) => `${stem}.cold.${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.wasm`, keepNames });
    const proof = opts.experimentalSplitProof ? await (await import("./backend/wasmgc/split-proof.js")).proveSplit(binary, first, parts) : null;
    if (proof?.proven === false) return proof.reason;
    for (const part of parts) await writeFile(join(dirname(opts.outPath!), part.file), part.bytes);
    await writeFile(reportPath, JSON.stringify({ schema: "scriptw-split-report/2", split: true, ...report, ...(proof ? { proof } : {}) }, null, 1) + "\n");
    return first;
  } catch (e) {
    if (!(e instanceof SplitUnsupportedError)) throw e;
    await writeFile(reportPath, JSON.stringify({ schema: "scriptw-split-report/2", split: false, reason: e.message }, null, 1) + "\n");
    return keepNames ? binary : withoutNames(binary);
  }
}

/** CompileBaseOptions.wasmTransforms over an emitted module, in order. Each sees the parts the previous one left. */
async function applyWasmTransforms(emitted: WasmGcEmitResult, transforms: readonly WasmGcTransform[], context: WasmGcTransformContext): Promise<WasmGcEmitResult> {
  let out = emitted;
  for (const transform of transforms) {
    const parts: WasmGcArtifactParts = { binary: out.binary, hostImports: out.hostImports, ...(out.hostModules ? { hostModules: out.hostModules } : {}), ...(out.sourceMap !== undefined ? { sourceMap: out.sourceMap } : {}) };
    const changed = await transform(parts, context);
    if (!changed) continue;
    if (changed.binary !== undefined && !(changed.binary instanceof Uint8Array)) throw new TypeError("a wasmTransforms entry returned a binary that is not a Uint8Array");
    out = { ...out, ...changed };
  }
  return out;
}

/** emitWasmGcArtifacts for an object link's joined program: the build options are the compile options its objects
 * were lowered with, plus outPath (and release). */
export async function emitLinkedWasmGc(mod: IrModule, opts: CompileRequestOptions): Promise<CompileRequestResult> {
  if (opts.experimentalJsSpecialize !== undefined)
    return { ok: false, diagnostics: [nativeCodegenDiag("SC3002", "specialization profiles are not supported for object links yet", mod.sourceFile)], sourceTexts: new Map() };
  return emitWasmGcArtifacts(mod, { ...opts, outputKind: "wasmgc" }, mod.sourceFile, new Map(), undefined);
}

/** Profile record builds: the number of sites the record pass named, per module. */
const recordSiteCounts = new WeakMap<IrModule, number>();
/** experimentalClassSites with its paths absolute (a profile path is relative to the entry's directory). */
function classSitesOption(opts: CompileRequestOptions, entryPath: string): string | undefined {
  const v = opts.experimentalClassSites;
  if (!v || v === "all") return v;
  if (v.startsWith("record:")) return `record:${resolve(dirname(entryPath), v.slice("record:".length))}`;
  return resolve(dirname(entryPath), v);
}
/** The release capability manifest: what the artifact requires and promises. */
/** experimentalDynInlineSlots default for browser native WasmGC (unobservable;
 * GC_DISCOVERY.md, wave 9 w9-gc-floor): one allocation for objects of up to five
 * properties. A shared runtime keeps 0 (dyn:obj's layout is its ABI). */
export const DEFAULT_DYN_INLINE_SLOTS = 5;
/** Whether spreads of compiled values stay in the module: the option when given, else on in every page build (a native
 * host's emitter copies them by its own path). */
const nativeSpread = (opts: CompileRequestOptions): boolean => opts.experimentalNativeSpread ?? !opts.hostHandles;
/** The inline-slot count a compile uses: the option when given (0 turns it off), else the default. */
function dynInlineSlots(opts: CompileRequestOptions): number {
  if (opts.experimentalDynInlineSlots !== undefined) return opts.experimentalDynInlineSlots;
  // Profile-guided builds only: their sites read constant slots (a struct.get per inline field). Without
  // a profile an inline-cached read's slot is a run-time index, which an inline field can only answer
  // through a br_table (bench/loops: find, some and their JS twins 10–25% more instructions per element).
  return opts.browser && opts.dynModel === "native" && opts.experimentalJsSpecialize === "profile"
    && !(opts as { wasmLink?: WasmGcLink }).wasmLink?.sharedRuntime ? DEFAULT_DYN_INLINE_SLOTS : 0;
}
function wasmGcManifest(mod: IrModule, emitted: WasmGcEmitResult, opts: CompileRequestOptions): unknown {
  const imports = emitted.hostImports;
  const pageGlobals = new Set<string>();
  const visit = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    const node = n as { kind?: string; op?: string; name?: string };
    if (node.kind === "jsOp" && node.op === "globalGet" && node.name) pageGlobals.add(node.name);
    for (const v of Object.values(n)) if (v && typeof v === "object") visit(v);
  };
  for (const f of mod.functions) visit(f.body);
  const link = (opts as { wasmLink?: WasmGcLink }).wasmLink;
  return {
    manifest: "scriptc-wasmgc-release/1",
    compiler: { name: "scriptc", version: VERSION },
    hostAbi: WASMGC_HOST_ABI,
    linkAbi: link ? "scriptc-wasmgc-link/1 (scalars by value; byte arrays as borrowed (pointer, length-in-elements); retained-bytes spans pinned; shared-bytes returns read in place as non-owning views)" : null,
    dynModel: opts.browser ? (opts.dynModel === "native" ? "native" : "engine") : null,
    experimentalJsSpecialize: opts.experimentalJsSpecialize ?? null,
    ...(opts.experimentalJsSpecialize === "profile" ? { experimentalJsSpecializeProfile: opts.experimentalJsSpecializeProfile, ...(opts.experimentalJsSpecializeCoverage !== undefined ? { experimentalJsSpecializeCoverage: opts.experimentalJsSpecializeCoverage } : {}) } : {}),
    experimentalTsNativeAny: opts.experimentalTsNativeAny ?? false,
    experimentalOpaquePageExpandos: opts.experimentalOpaquePageExpandos ?? false,
    ...(opts.experimentalJsConstructorStructs ? { experimentalJsConstructorStructs: true } : {}),
    ...(opts.experimentalJsLiteralStructs ? { experimentalJsLiteralStructs: true } : {}),
    ...(opts.experimentalJsPointsTo ? { experimentalJsPointsTo: true } : {}),
    ...(opts.experimentalRelaxedSimd ? { experimentalRelaxedSimd: true } : {}),
    ...(opts.experimentalDynI31 ? { experimentalDynI31: true } : {}),
    ...(opts.experimentalNativeSpread !== undefined ? { experimentalNativeSpread: opts.experimentalNativeSpread } : {}),
    ...(opts.experimentalColdSplit ? { experimentalColdSplit: opts.experimentalColdSplit === "record" ? "record" : "split" } : {}),
    ...(opts.experimentalDomMirror ? { experimentalDomMirror: true } : {}),
    ...(opts.experimentalPageBuffersStayPage ? { experimentalPageBuffersStayPage: true } : {}),
    ...(dynInlineSlots(opts) ? { experimentalDynInlineSlots: dynInlineSlots(opts) } : {}),
    ...(emitted.functionEffects ? { functionEffects: emitted.functionEffects, pureCallElisions: emitted.pureCallElisions } : {}),
    asyncLiveness: emitted.asyncLiveness,
    ...(emitted.optimizer ? { optimizer: emitted.optimizer } : {}),
    experimentalJsSpecializeProperties: opts.experimentalJsSpecializeProperties ?? null,
    experimentalJsSpecializeCounters: opts.experimentalJsSpecializeCounters ?? false,
    browserCapabilities: [
      "WebAssembly GC", "exception handling (exnref, JSTag)", "JS String Builtins (wasm:js-string)", "imported string constants",
      // A shared memory never detaches, so it replaces the resizable-buffer requirement.
      ...(link?.memory?.shared
        ? ["cross-origin isolation (COOP same-origin + COEP require-corp)", "SharedArrayBuffer", "shared WebAssembly.Memory", "threads (wasm atomics)"]
        : imports.includes("bytes.toJs") ? ["WebAssembly.Memory.prototype.toResizableBuffer (retained byte views)"] : []),
      ...((mod.ffiImports ?? []).some(f => f.suspending) ? ["JSPI (WebAssembly.Suspending / WebAssembly.promising)"] : []),
      ...(opts.experimentalRelaxedSimd ? ["Relaxed SIMD (experimentalRelaxedSimd: Chrome 114+, Firefox 145+; not Safari)"] : []),
    ],
    hostImports: imports,
    pageGlobals: [...pageGlobals].sort(),
    exports: link?.exports ?? ["main"],
    profile: {
      acceptedDivergences: ["r2-bytes-buffer-observation", "r2-foreign-array-identity", "r2-wrong-kind-own-view"],
      declaredRefusals: opts.dynModel === "native" ? ["Reflect.preventExtensions / Object.freeze / Object.seal on compiled objects"] : [],
    },
    trust: "trusted application integration: the host bridge gives the module ambient access to the page (globalThis lookup, DOM objects). Not an extension sandbox.",
  };
}
