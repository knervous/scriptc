// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { batchRoots, browserTarget, isAssetSpecifier, isBundlerSpecifier, isHostModule, llvmLaneTarget, wasmGcLaneTarget, nativeAnyEnabled, nativePageWithoutEngine, nodeHost, projectConfig, projectDeclarationRoots, projectLib, strictFrontend, tsFencesEnabled, tsUntyped, pageWorkerRoots } from "./browser-target.js";
import { readdirSync as browserReaddir, readFileSync as browserRead, statSync as browserStat } from "node:fs";
/* THE program lifecycle: load → preflight — tsconfig adoption, the tsc
 * gate with its project-world second chance, the import/export form
 * fences, CommonJS require discipline, and the module evaluation order —
 * on the native TypeScript compiler (one spawned tsgo server behind
 * Ts7Host, through the ts7/ adapter) with scriptc's OWN resolver
 * (resolve.ts) standing in for ts.resolveModuleName /
 * ts.resolveTypeReferenceDirective, which typescript@7.0.2 no longer
 * ships.
 *
 * HISTORY. This began as a deliberately MECHANICAL PORT of the
 * typescript@5.9.3 checkPreflight (the adapter's design: swap the ts
 * import, keep every spelling), shipped alongside it for phases 2-3 with
 * the order-parity suite holding both lanes to identical diagnostics and
 * module order over the whole corpus. The phase-4 flip deleted the 5.9.3
 * pipeline; its recorded verdicts live on as the canary baselines
 * (test/ts7/baselines/order-parity.json), and the rationale prose the old
 * program.ts carried was folded in here where behavior demands it.
 *
 * Differences from the retired 5.9.3 lane, each deliberate and each
 * pinned by the canary baselines:
 *  - Module resolution is resolve.ts (answer-parity proven by its suite).
 *  - Diagnostics carry pos/end and flat text + messageChain; toPassthrough
 *    renders through the adapter's flattenDiagnosticMessageText, whose
 *    output shape matches 5.9.3's flattener byte for byte.
 *  - Finding 5 (tsgo models CommonJS strictly): TS2309 joins the JS-file
 *    relaxation here — 5.9.3 never fires it on JS CJS files, tsgo does on
 *    the table-then-member pattern. The EXPORT-IDENTITY fences do not live
 *    in tsc codes at all: cjsExportDiscardReason (lowering) names every
 *    genuinely discarded export, so relaxing the checker's stricter
 *    modeling loses nothing.
 *  - isNodeEsmFile: 7's client SourceFile has no impliedNodeFormat, so this
 *    lane spells Node's format decision directly: fixed extensions first,
 *    then an explicit nearest-package `type`, then syntax detection for
 *    ambiguous .js/.ts files.
 *  - Malformed tsconfig.json: tsgo's parseConfigFile swallows JSONC syntax
 *    errors (recovers to empty options) where 5.9.3 reported a passthrough
 *    diagnostic, so this lane validates the config's JSONC syntax itself
 *    (jsoncSyntaxError) and fails preflight like 5.9.3 does — with
 *    JSON.parse's wording rather than tsc's, the one message-text delta on
 *    that path (no snapshot pins it). */

import { builtinModules, createRequire } from "node:module";
import { dirname, isAbsolute, resolve } from "node:path";
import * as ts from "./ts7/adapter.js";
import { bundlerJsxRuntimesKey, importSourceOf as jsxImportSourceOf, rewriteJsx } from "./jsx-rewrite.js";
import { rewriteCjsNamespaceImports, rewriteCssModuleImports, rewriteJsonNamedImports, rewriteJsonRequires } from "./css-modules.js";
import { rewriteHoistedMemberKeys, rewriteRegisteredMemberKeys } from "./hoisted-member-keys.js";
import { rewriteDecoratedMembers } from "./decorated-members.js";
import { rewriteStaticBlockFields } from "./static-block-fields.js";
import { rewriteComputedErrorBases } from "./computed-error-base.js";
import { rewriteCommaHeritage } from "./comma-heritage.js";
import { rewriteAsyncMethodBodies } from "./async-method-bodies.js";
import { rewriteTypeOnlyImports } from "./import-elision.js";
import { rewriteLegacyDecorators } from "./legacy-decorators.js";
import { parseJsonc, stripJsonc } from "./jsonc.js";
import { parseSourceFile } from "./ts7/source-parser-node.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import {
  commonJsModuleSyntaxDiag,
  invalidPackageConfigDiag,
  strictNullChecksFloorDiag,
  strictFamilyFloorDiag,
  tscPassthroughDiag,
  unsupportedDiag,
} from "../diagnostics/diagnostic.js";
import { compileConditions, isNodeModulesPath, nearestInvalidPackageJsonPath, nearestPackageType, nearestPkgJsonPath, formatTwinSibling, isImportedTwin, projectDtsRuntimeSibling, setImportedTwins, resolveBareModule, resolveProjectModule, resolveTypeDirective, resolveWorkspaceSourceModule, setProjectPathMappings, setProjectRealm } from "./resolve.js";
import { probeNodeImportRefusal, probeNodeRequireRefusal } from "./npm.js";
import { nodeWorldPackageJson, nodeWorldRewrite, resolutionWorldMisses, setResolutionWorldEntry } from "./resolution-worlds.js";
import { isNpmStaticPackage, npmStaticActive, npmStaticFsShadow, npmStaticOrigin, npmStaticPackageOfPath, reportNpmStaticOffender, setNpmStaticDeclarationFunctions, setNpmStaticDeclarationOverloads, setNpmStaticDeclarationTypes, setNpmStaticPackages } from "./npm-static.js";
import { hasPrunableSourcePackage, isPrunedNpmReexport, planNpmStaticReexports } from "./npm-static-prune.js";
import { isNpmStaticSubclassArgument } from "./npm-static-subtyping.js";
import { npmStaticDeclarationReexports, npmStaticDeclarationTypedefs, npmStaticRuntimeClassTargets, parseNpmStaticDeclarationFunctions, parseNpmStaticDeclarationOverloads, parseNpmStaticDeclarationProperties, parseNpmStaticDeclarationTypes } from "./npm-static-declaration-syntax.js";
import type { FrontendServices } from "./services.js";
import type { NpmStaticDeclarationFunctions, NpmStaticDeclarationOverloads, NpmStaticDeclarationProperties, NpmStaticDeclarationType, NpmStaticDeclarationTypes, NpmStaticOverloadSignature } from "./npm-static-declaration-syntax.js";
import { provenanceEntryFor, provenancePaths } from "./provenance-registry.js";
import { cjsLexedExportsOfFile, cjsVisibleNames, isModuleExports } from "./cjs-syntax.js";
import {
  ambientDtsPath,
  fallbackDtsPath,
  isNodeTypesPath,
  overridesDtsPath,
  tsgoPath,
} from "./dts-paths.js";
import {
  builtinDefaultImportModule,
  canonicalBuiltinModule,
  SUPPORTED_NODE_MODULES,
  unsupportedModuleFeatureOf,
} from "./builtin-modules.js";
import {
  clearWorkspacePackages,
  isRelativeSpecifier,
  isWorkspacePackageName,
  npmPackageNameOf,
  isConditionSourcePath,
  packageNameOfSpecifier,
  registerWorkspacePackage,
  workspacePackageOfPath,
} from "./workspace-registry.js";
import {
  ADOPTED_OPTIONS,
  isJsSourceFileName,
  JS_ANY_OPERATOR_CODES,
  JS_RELAXED_TSC_CODES,
  JS_UNTYPED_TSC_CODES,
} from "./tsc-codes.js";
import { trackedFileExists, trackedReadFile, trackedRealpath, virtualSource } from "./input-tracker.js";
import { forkTargetPaths } from "./fork-target.js";
import { workerTargetPaths } from "./worker-target.js";
import { inferredJsDiagnosticSuppressed } from "./inferred-js-diagnostics.js";

const BASE_OPTIONS: ts.Ts7CompilerOptions = {
  strict: true,
};

/** The strict family's members the lowering relies on (each defaults to `strict`, which BASE_OPTIONS sets): a project
 * value of `false` is refused with SC0002, and the member is never adopted, so `strict: true` holds it. noImplicitAny
 * and strictBuiltinIteratorReturn are adopted (strictFrontend forces the first). */
export const REQUIRED_STRICT_FLAGS = [
  "strictNullChecks",
  "strictFunctionTypes",
  "strictBindCallApply",
  "strictPropertyInitialization",
  "noImplicitThis",
  "alwaysStrict",
  "useUnknownInCatchVariables",
] as const;

const FORCED_OPTIONS: ts.Ts7CompilerOptions = {
  target: ts.ScriptTarget.ESNext as number,
  module: ts.ModuleKind.ESNext as number,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  // Every file Node executes has its own lexical module wrapper: ESM has a
  // module environment and CommonJS has the per-file function wrapper. In
  // particular, an ambiguous file whose ONLY ESM marker is top-level await
  // must not remain a TypeScript global script (otherwise declarations in
  // sibling files merge and reads cross module boundaries). Runtime format
  // classification is intentionally independent below; this option is only
  // the binder's scope decision.
  moduleDetection: ts.ModuleDetectionKind.Force,
  // Explicit resource management is an ESNext library slice in TS 7 even
  // though Node 24 ships the runtime protocol. Include that focused lib
  // without widening the rest of the standard-library target past ES2025.
  lib: ["lib.es2025.d.ts", "lib.esnext.disposable.d.ts"],
  types: [],
  allowImportingTsExtensions: true,
  allowJs: true,
  checkJs: true,
  resolveJsonModule: true,
  noEmit: true,
  // JSX never reaches the checker (jsx-rewrite.ts turns it into runtime calls first), but importing a .tsx or .jsx
  // file at all needs the option set (TS6142).
  // The tsconfig spelling: serializeOptions passes the value through as written.
  jsx: "preserve" as unknown as NonNullable<ts.Ts7CompilerOptions["jsx"]>,
};

/** The tsconfig's compilerOptions as JSONC (browser target adoption). */
function parsedBrowserOptions(configFile: string): Record<string, unknown> | null {
  try {
    return (JSON.parse(stripJsonc(ts.sys.readFile(configFile) ?? "")) as { compilerOptions?: Record<string, unknown> }).compilerOptions ?? null;
  } catch { return null; }
}

/** The browser target adds TypeScript's DOM library; the compile's extra
 * resolution conditions reach the checker as its customConditions. */
const browserLib = (): Partial<ts.Ts7CompilerOptions> => ({
  ...(browserTarget() ? { lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts", "lib.dom.asynciterable.d.ts"], ...browserAdopted } : {}),
  ...(compileConditions().length > 0 ? { customConditions: [...compileConditions()] } : {}),
});
/** Browser target: project options that change checking semantics and are
 * honoured by the lowering (class field semantics). Set from the tsconfig. */
let browserAdopted: Partial<ts.Ts7CompilerOptions> = {};

/** JSONC syntax validation for a tsconfig text: tsgo's parseConfigFile
 * RECOVERS silently over syntax errors (probed: a hard-broken file answers
 * empty options, no diagnostic), where 5.9.3's readConfigFile reported the
 * first parse error — a preflight-visible difference (broken config: fail
 * loudly, never adopt silently). tsconfig's grammar is JSON plus comments
 * and trailing commas, so stripping exactly those and handing the rest to
 * JSON.parse decides validity without either TypeScript's parser. The
 * MESSAGE is JSON.parse's, not 5.9.3's ("'}' expected.") — the one
 * remaining wording delta on this path, unpinned by any snapshot. */
function jsoncSyntaxError(text: string): string | null {
  const out = stripJsonc(text);
  if (out.trim() === "") return null; // an empty config file is legal
  try {
    JSON.parse(out);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Preserve TypeScript 5.9's computed synthetic-default permission from the
 * project's own module settings. Preflight later forces ESNext/Bundler for
 * scriptc's checker, so those forced options must not decide which source
 * import forms were legal in the original project. */
function projectAllowsSyntheticDefaultImports(options: Record<string, unknown>): boolean {
  const explicitSyntheticDefaultImports = options["allowSyntheticDefaultImports"];
  if (explicitSyntheticDefaultImports !== undefined) return explicitSyntheticDefaultImports === true;
  const moduleKind = options["module"];
  const explicitEsModuleInterop = options["esModuleInterop"];
  const esModuleInterop = explicitEsModuleInterop !== undefined
    ? explicitEsModuleInterop === true
    : moduleKind === ts.ModuleKind.Node16 ||
      moduleKind === ts.ModuleKind.Node18 ||
      moduleKind === ts.ModuleKind.Node20 ||
      moduleKind === ts.ModuleKind.NodeNext ||
      moduleKind === ts.ModuleKind.Preserve;
  return esModuleInterop || moduleKind === ts.ModuleKind.System || options["moduleResolution"] === ts.ModuleResolutionKind.Bundler;
}

/** Where a tsconfig's `paths` targets are relative to, found through its `extends` chain as TypeScript finds it: the
 * `baseUrl` of the nearest config (itself first, then what it extends, the last `extends` entry first) that sets one,
 * resolved against that config's directory, and the directory of the nearest config that sets `paths`. */
function pathsBaseOf(configFile: string, seen = new Set<string>()): { baseUrl?: string; pathsDir?: string } {
  if (seen.has(configFile) || seen.size > 32) return {};
  seen.add(configFile);
  const raw = parseJsonc(ts.sys.readFile(configFile) ?? "") as { extends?: unknown; compilerOptions?: { baseUrl?: unknown; paths?: unknown } } | null;
  if (raw === null || typeof raw !== "object") return {};
  const dir = dirname(configFile);
  const own: { baseUrl?: string; pathsDir?: string } = {};
  if (typeof raw.compilerOptions?.baseUrl === "string") own.baseUrl = resolve(dir, raw.compilerOptions.baseUrl);
  if (raw.compilerOptions?.paths !== undefined) own.pathsDir = dir;
  const parents = typeof raw.extends === "string" ? [raw.extends] : Array.isArray(raw.extends) ? raw.extends.filter((e): e is string => typeof e === "string") : [];
  for (const spec of parents.reverse()) {
    if (own.baseUrl !== undefined && own.pathsDir !== undefined) break;
    const parent = extendedConfigPath(dir, configFile, spec);
    if (parent === null) continue;
    const up = pathsBaseOf(parent, seen);
    if (own.baseUrl === undefined && up.baseUrl !== undefined) own.baseUrl = up.baseUrl;
    if (own.pathsDir === undefined && up.pathsDir !== undefined) own.pathsDir = up.pathsDir;
  }
  return own;
}

/** A tsconfig's `paths` with absolute targets, found through its `extends` chain as TypeScript finds it: the map of the
 * nearest config that sets one, its targets relative to the chain's baseUrl, else to that config's directory. Null
 * when no config in the chain sets `paths`. */
export function configPathsMap(configFile: string): Record<string, string[]> | null {
  const rawOf = (file: string, seen: Set<string>): Record<string, unknown> | null => {
    if (seen.has(file) || seen.size > 32) return null;
    seen.add(file);
    const raw = parseJsonc(ts.sys.readFile(file) ?? "") as { extends?: unknown; compilerOptions?: { paths?: unknown } } | null;
    if (raw === null || typeof raw !== "object") return null;
    const own = raw.compilerOptions?.paths;
    if (own !== null && typeof own === "object") return own as Record<string, unknown>;
    const parents = typeof raw.extends === "string" ? [raw.extends] : Array.isArray(raw.extends) ? raw.extends.filter((e): e is string => typeof e === "string") : [];
    for (const spec of parents.reverse()) {
      const parent = extendedConfigPath(dirname(file), file, spec);
      const up = parent === null ? null : rawOf(parent, seen);
      if (up !== null) return up;
    }
    return null;
  };
  const raw = rawOf(configFile, new Set());
  if (raw === null) return null;
  const walked = pathsBaseOf(configFile);
  const base = walked.baseUrl ?? walked.pathsDir ?? dirname(configFile);
  const paths: Record<string, string[]> = {};
  for (const [key, targets] of Object.entries(raw)) {
    if (!Array.isArray(targets)) continue;
    paths[key] = targets.filter((t): t is string => typeof t === "string").map((t) => (isAbsolute(t) ? t : resolve(base, t)));
  }
  return paths;
}

/** A compiler option as a tsconfig's text sets it, itself or through its `extends` chain (the last entry wins), or
 * undefined when no config in the chain sets it. */
function inheritedOption(configFile: string, key: string, seen = new Set<string>()): unknown {
  if (seen.has(configFile) || seen.size > 32) return undefined;
  seen.add(configFile);
  const raw = parseJsonc(ts.sys.readFile(configFile) ?? "") as { extends?: unknown; compilerOptions?: Record<string, unknown> } | null;
  if (raw === null || typeof raw !== "object") return undefined;
  if (raw.compilerOptions?.[key] !== undefined) return raw.compilerOptions[key];
  const parents = typeof raw.extends === "string" ? [raw.extends] : Array.isArray(raw.extends) ? raw.extends.filter((e): e is string => typeof e === "string") : [];
  for (const spec of parents.reverse()) {
    const parent = extendedConfigPath(dirname(configFile), configFile, spec);
    const up = parent === null ? undefined : inheritedOption(parent, key, seen);
    if (up !== undefined) return up;
  }
  return undefined;
}

/** The file a tsconfig's `extends` entry names: a path (with `.json` added when it has none), or a package's config. */
function extendedConfigPath(dir: string, configFile: string, spec: string): string | null {
  if (spec.startsWith(".") || isAbsolute(spec)) {
    const p = resolve(dir, spec);
    return ts.sys.fileExists(p) ? p : ts.sys.fileExists(`${p}.json`) ? `${p}.json` : null;
  }
  const require = createRequire(configFile);
  for (const candidate of [spec, `${spec}/tsconfig.json`]) {
    try { return require.resolve(candidate); } catch { /* the next form */ }
  }
  return null;
}

/** The project's tsconfig adoption in the 7 world: tsgo's own config parser
 * (extends chains resolved server-side), the ADOPTED_OPTIONS subset taken,
 * the rest forced, the strictNullChecks floor enforced. */
function adoptProjectConfig7(
  host: ts.Ts7Host,
  entryPath: string,
): { configFile: string | null; options: ts.Ts7CompilerOptions; diags: ScrDiagnostic[] } {
  const configFile = projectConfig() ?? ts.findConfigFile(dirname(entryPath), ts.sys.fileExists) ?? null;
  if (!configFile) {
    return { configFile, options: { ...BASE_OPTIONS, ...strictFrontendForced(), ...FORCED_OPTIONS, ...browserLib() }, diags: [] };
  }
  const diags: ScrDiagnostic[] = [];
  const syntaxError = jsoncSyntaxError(ts.sys.readFile(configFile) ?? "");
  if (syntaxError !== null) {
    diags.push(tscPassthroughDiag(syntaxError, { file: configFile, start: 0, end: 0 }));
    return { configFile, options: { ...BASE_OPTIONS, ...strictFrontendForced(), ...FORCED_OPTIONS, ...browserLib() }, diags };
  }
  const parsed = host.parseConfigFile(configFile);
  const adopted: Record<string, unknown> = {};
  for (const key of ADOPTED_OPTIONS) {
    const value = parsed.options[key];
    if (value !== undefined) adopted[key] = value;
  }
  if (projectAllowsSyntheticDefaultImports(parsed.options)) {
    adopted["allowSyntheticDefaultImports"] = true;
  }
  // TS 7 accepts `paths`, but no longer accepts `baseUrl` as a compiler
  // option. Translate the established baseUrl+paths spelling into absolute
  // targets: the synthesized config lives beside the entry rather than the
  // real config, so preserving relative targets would silently change their
  // meaning. The absolute map is also the own resolver's configuration.
  const rawPaths = parsed.options["paths"];
  if (rawPaths !== undefined && typeof rawPaths === "object" && rawPaths !== null) {
    const configDir = dirname(configFile);
    const rawBaseUrl = parsed.options["baseUrl"];
    // As TypeScript decides it through `extends`: the baseUrl of the config that sets one, else the directory of the
    // config that sets `paths` (an inherited map stays relative to the file it is written in).
    const walked = pathsBaseOf(configFile);
    const base = walked.baseUrl ?? (typeof rawBaseUrl === "string"
      ? (isAbsolute(rawBaseUrl) ? rawBaseUrl : resolve(configDir, rawBaseUrl))
      : walked.pathsDir ?? configDir);
    const paths: Record<string, string[]> = {};
    for (const [key, targets] of Object.entries(rawPaths as Record<string, unknown>)) {
      if (!Array.isArray(targets)) continue;
      paths[key] = targets
        .filter((target): target is string => typeof target === "string")
        .map((target) => isAbsolute(target) ? target : resolve(base, target));
    }
    adopted["paths"] = paths;
  }
  // The strict family the lowering depends on is required, not adopted: a tsconfig that turns a member off (itself or
  // through `strict: false`) fails with SC0002 naming it, and the checker runs with it on. strictNullChecks keeps its own
  // wording (the original floor).
  const strictOff = adopted["strict"] === false;
  if (strictOff) {
    diags.push(strictFamilyFloorDiag(configFile, "strict"));
    adopted["strict"] = true;
    // The adopted members keep what `strict: false` gave them.
    adopted["noImplicitAny"] ??= false;
    adopted["strictBuiltinIteratorReturn"] ??= false;
  }
  for (const flag of REQUIRED_STRICT_FLAGS) {
    if (flag === "useUnknownInCatchVariables" && catchSetting !== "refused") {
      if (catchSetting === "annotated") delete adopted[flag];
      continue;
    }
    // (Under `strict: false` the members it switched off are covered by the one `strict` diagnostic.)
    if (adopted[flag] === false || (adopted[flag] === undefined && strictOff && flag === "strictNullChecks")) diags.push(flag === "strictNullChecks" ? strictNullChecksFloorDiag(configFile) : strictFamilyFloorDiag(configFile, flag));
    delete adopted[flag];
  }

  browserAdopted = {};
  if (browserTarget()) {
    if (inheritedOption(configFile, "useDefineForClassFields") === false) browserAdopted = { useDefineForClassFields: false } as Partial<ts.Ts7CompilerOptions>;
    // projectLib: the libraries the tsconfig names, in place of ESNext and the DOM (a class that implements Map<K, V> as
    // ES2024 declares it lacks the members ESNext adds).
    const lib = projectLib() ? inheritedOption(configFile, "lib") : undefined;
    if (Array.isArray(lib)) browserAdopted = { ...browserAdopted, lib: lib.filter((l): l is string => typeof l === "string").map((l) => /^lib\..*\.d\.ts$/.test(l) ? l : `lib.${l.toLowerCase()}.d.ts`) };
  }
  return { configFile, options: { ...BASE_OPTIONS, ...adopted, ...strictFrontendForced(), ...FORCED_OPTIONS, ...browserLib() }, diags };
}

/** What a strict-frontend compile forces over the project's values (CompileBaseOptions.strictFrontend); the checker's own
 * errors then name each site. */
function strictFrontendForced(): Partial<ts.Ts7CompilerOptions> {
  const sf = strictFrontend();
  return {
    ...(sf.noImplicitAny ? { noImplicitAny: true } : {}),
    ...(sf.noUncheckedIndexedAccess ? { noUncheckedIndexedAccess: true } : {}),
    ...(sf.exactOptionalPropertyTypes ? { exactOptionalPropertyTypes: true } : {}),
  } as Partial<ts.Ts7CompilerOptions>;
}

/** nodeHost (a Node realm on the browser target): @types/node, and each package the project's tsconfig lists in
 * compilerOptions.types (an Electron app's "electron", whose declarations add `process.parentPort`), as program roots.
 * A module that imports none of them still sees the realm's globals, as tsc does with the same tsconfig. */
function nodeHostTypeRoots(entryPath: string): string[] {
  const configFile = projectConfig() ?? ts.findConfigFile(dirname(entryPath), ts.sys.fileExists) ?? null;
  const listed = configFile ? parsedBrowserOptions(configFile)?.["types"] : undefined;
  const names = ["node", ...(Array.isArray(listed) ? listed.filter((n): n is string => typeof n === "string") : [])];
  const roots: string[] = [];
  for (const name of new Set(names)) {
    const file = resolveTypeDirective(name, entryPath);
    if (file !== null && !roots.includes(file)) roots.push(file);
  }
  return roots;
}

/** The target project's @types/node, resolved with the OWN resolver's
 * type-directive lookup anchored at the ENTRY (typeRoots-free — exactly the
 * secondary lookup 5.9.3 ran with typeRoots emptied). */
function resolveNodeTypes7(entryPath: string): string | null {
  const file = resolveTypeDirective("node", entryPath);
  return file !== null && isNodeTypesPath(file) ? file : null;
}

export interface LoadResult {
  program: ts.Program;
  entry: ts.SourceFile;
  /** User source files in Node's evaluation order: depth-first postorder
   * of the import graph from the entry, each module once. The entry is
   * last. Empty until checkPreflight runs (and empty when preflight fails
   * structurally). */
  moduleOrder: ts.SourceFile[];
  /** Node's startup refusal, when the graph carries an import edge Node
   * rejects before ANY module evaluates — a RESOLUTION refusal (a bare
   * specifier nothing installed resolves, an exports/imports map that
   * refuses the subpath or names a missing file, an invalid "#"
   * specifier: fetch/resolve phase, ERR_MODULE_NOT_FOUND and friends) or
   * the module-LINK SyntaxError (a named import of a CommonJS export
   * Node's lexer cannot detect: instantiate phase). Either way Node
   * refuses the whole program before evaluation, so the lowering compiles
   * the program to exactly that startup crash (buildMain); resolution
   * refusals win over the link SyntaxError because Node's fetch phase
   * runs first. Null when the graph resolves and links clean. Set by
   * checkPreflight. */
  startupCrash?: StartupCrash | null;
  configDiags: ScrDiagnostic[];
  /** Coverage-only external host modules: exact bare specifier → local
   * declaration file. These participate in checker resolution but never
   * become runtime module edges. */
  externalTypes: ReadonlyMap<string, string>;
  /** The mapped declarations plus their relative declaration-file closure,
   * keyed by normalized file name and attributed to every owning external
   * specifier. Multiple exact module names may deliberately share one
   * declaration surface. */
  externalTypeSpecifiersByFile: ReadonlyMap<string, readonly string[]>;
  projectWorld: () => ts.Program;
  /** Compiled-in packages that publish no types, when the project world reads them untyped (untypedStaticPackages). */
  untypedPackages?: readonly string[];
}

function declarationReexportTarget(fromFile: string, specifier: string): string | null {
  const base = resolve(dirname(fromFile), specifier);
  const candidates: string[] = [];
  const extension = /\.(mjs|cjs|js)$/.exec(base)?.[1];
  if (extension !== undefined) {
    const stem = base.slice(0, -(extension.length + 1));
    if (extension === "mjs") candidates.push(`${stem}.d.mts`, `${stem}.d.ts`);
    else if (extension === "cjs") candidates.push(`${stem}.d.cts`, `${stem}.d.ts`);
    else candidates.push(`${stem}.d.ts`, `${stem}.d.mts`, `${stem}.d.cts`);
  } else {
    candidates.push(base, `${base}.d.ts`, `${base}.d.mts`, `${base}.d.cts`);
  }
  candidates.push(
    resolve(base, "index.d.ts"),
    resolve(base, "index.d.mts"),
    resolve(base, "index.d.cts"),
  );
  return candidates.find((candidate) => trackedFileExists(candidate)) ?? null;
}

function runtimeReexportTarget(fromFile: string, specifier: string): string | null {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.cjs`,
    resolve(base, "index.js"),
    resolve(base, "index.mjs"),
    resolve(base, "index.cjs"),
  ];
  const target = candidates.find((candidate) => trackedFileExists(candidate) && isJsSourceFileName(candidate));
  return target === undefined ? null : (trackedRealpath(target) ?? target);
}

/** Visits an opted package's own declaration entry and relative barrel
 * closure. This is intentionally narrower than TypeScript module
 * resolution: bare edges name other packages and never inherit trust. */
function visitNpmStaticDeclarationClosure(
  services: FrontendServices,
  entryPath: string,
  onSource: (path: string, source: string) => void,
): void {
  const seen = new Set<string>();
  const packageJson = nearestPkgJsonPath(entryPath);
  const packageRoot = (packageJson === null ? dirname(entryPath) : dirname(packageJson)).split("\\").join("/");
  const visit = (path: string): void => {
    path = resolve(path);
    const normalized = path.split("\\").join("/");
    if (normalized !== packageRoot && !normalized.startsWith(packageRoot + "/")) return;
    if (seen.has(path)) return;
    seen.add(path);
    const source = trackedReadFile(path);
    if (source === null) return;
    onSource(path, source);
    for (const specifier of npmStaticDeclarationReexports(services.parse(path, source, "ts"))) {
      const target = declarationReexportTarget(path, specifier);
      if (target !== null) visit(target);
    }
  };
  visit(entryPath);
}

function npmStaticDeclarationOverloadsOf(services: FrontendServices, entryPath: string): NpmStaticDeclarationOverloads {
  const classes = new Map<string, Map<string, readonly NpmStaticOverloadSignature[]>>();
  visitNpmStaticDeclarationClosure(services, entryPath, (path, source) => {
    for (const [className, methods] of parseNpmStaticDeclarationOverloads(services.parse(path, source, "ts"))) {
      const target = classes.get(className) ?? new Map<string, readonly NpmStaticOverloadSignature[]>();
      classes.set(className, target);
      for (const [methodName, signatures] of methods) {
        if (!target.has(methodName)) target.set(methodName, signatures);
      }
    }
  });
  return classes;
}

function npmStaticDeclarationFunctionsOf(services: FrontendServices, entryPath: string): NpmStaticDeclarationFunctions {
  const functions = new Map<string, string>();
  visitNpmStaticDeclarationClosure(services, entryPath, (path, source) => {
    for (const [name, type] of parseNpmStaticDeclarationFunctions(services.parse(path, source, "ts"))) {
      if (!functions.has(name)) functions.set(name, type);
    }
  });
  return functions;
}

/** A package's declared types across its declaration closure; a name two files declare differently is dropped. A type
 * one of them imports from another of the package's files (`import type { OmitUndefined } from "./types"`) comes along
 * unexported, with the types that file's declaration names; where the name already means another type, the importing
 * type is dropped. */
function npmStaticDeclarationTypesOf(services: FrontendServices, entryPath: string): NpmStaticDeclarationTypes {
  const types = new Map<string, NpmStaticDeclarationType | null>();
  const parsed = new Map<string, NpmStaticDeclarationTypes>();
  const importing: { path: string; name: string; entry: NpmStaticDeclarationType }[] = [];
  visitNpmStaticDeclarationClosure(services, entryPath, (path, source) => {
    const declared = parseNpmStaticDeclarationTypes(services.parse(path, source, "ts"));
    parsed.set(path, declared);
    for (const [name, entry] of declared) {
      if (entry !== null && entry.imports.size > 0) importing.push({ path, name, entry });
      const prior = types.get(name);
      if (prior === undefined) types.set(name, entry);
      else if (prior !== null && entry !== null && prior.comment === entry.comment) types.set(name, { ...prior, exported: prior.exported || entry.exported });
      else types.set(name, null);
    }
  });
  const typesIn = (path: string): NpmStaticDeclarationTypes => {
    let declared = parsed.get(path);
    if (declared === undefined) {
      const source = trackedReadFile(path);
      declared = source === null ? new Map() : parseNpmStaticDeclarationTypes(services.parse(path, source, "ts"));
      parsed.set(path, declared);
    }
    return declared;
  };
  const bring = (path: string, name: string): boolean => {
    const entry = typesIn(path).get(name) ?? null;
    const prior = types.get(name);
    if (entry === null || prior === null) return false;
    if (prior !== undefined) return prior.comment === entry.comment;
    types.set(name, { ...entry, exported: false });
    if (entry.deps.every((dep) => reach(path, entry, dep))) return true;
    types.set(name, null);
    return false;
  };
  const reach = (path: string, entry: NpmStaticDeclarationType, dep: string): boolean => {
    const from = entry.imports.get(dep);
    const target = from === undefined ? path : declarationReexportTarget(path, from);
    return target !== null && bring(target, dep);
  };
  for (const { path, name, entry } of importing) {
    if (types.get(name)?.comment === entry.comment && ![...entry.imports.keys()].every((dep) => reach(path, entry, dep))) types.set(name, null);
  }
  return types;
}

function npmStaticDeclarationPropertiesOf(services: FrontendServices, entryPath: string): NpmStaticDeclarationProperties {
  const classes = new Map<string, Map<string, string>>();
  visitNpmStaticDeclarationClosure(services, entryPath, (path, source) => {
    for (const [className, properties] of parseNpmStaticDeclarationProperties(services.parse(path, source, "ts"))) {
      const target = classes.get(className) ?? new Map<string, string>();
      classes.set(className, target);
      for (const [propertyName, type] of properties) {
        if (!target.has(propertyName)) target.set(propertyName, type);
      }
    }
  });
  return classes;
}

/** See LoadResult.startupCrash: Node's exact error message, the IR error
 * class that carries it (a RUNTIME_ERROR_CLASSES name — %Error for the
 * resolver's ERR_MODULE_NOT_FOUND family, %TypeError for invalid-specifier
 * refusals, %SyntaxError for either named-import link check), and the source
 * position of the refused edge. */
export interface StartupCrash {
  message: string;
  className: "%Error" | "%TypeError" | "%SyntaxError";
  loc: { file: string; start: number; end: number };
}

/** True when a coverage mapping names one exact bare host module. TypeScript
 * gives `paths` keys containing `*` pattern semantics, so accepting one here
 * would silently broaden the mapping beyond the specifier the caller named. */
export function isExactExternalTypeSpecifier(specifier: string): boolean {
  return (
    specifier !== "" &&
    !specifier.startsWith(".") &&
    !specifier.startsWith("/") &&
    !specifier.startsWith("#") &&
    !specifier.startsWith("node:") &&
    !specifier.includes("*")
  );
}

function externalHostModuleDiag7(specifier: string, node: ts.Node): ScrDiagnostic {
  return unsupportedDiag(
    "SC1010",
    locOf7(node),
    `the '${specifier}' external host module (types supplied by --external-types, but no runtime implementation or scriptc lowering was provided)`,
    "the declaration mapping is analysis-only: coverage continues through project code, while executing this module requires an embedder integration with explicit runtime semantics",
  );
}

/** Expand each mapped declaration entry through RELATIVE declaration
 * dependencies. Declaration packages commonly expose a barrel index.d.ts;
 * the structural types declared in its sibling files are part of the same
 * checker-only host surface. Bare imports deliberately do not inherit this
 * trust: they name a separate package/surface and need their own mapping. */
function externalTypeFileClosure7(
  program: ts.Program,
  externalTypes: ReadonlyMap<string, string>,
): ReadonlyMap<string, readonly string[]> {
  const ownersByFile = new Map<string, Set<string>>();
  const addOwner = (file: string, specifier: string): boolean => {
    let owners = ownersByFile.get(file);
    if (owners === undefined) {
      owners = new Set();
      ownersByFile.set(file, owners);
    }
    if (owners.has(specifier)) return false;
    owners.add(specifier);
    return true;
  };
  for (const [specifier, file] of externalTypes) {
    addOwner(tsgoPath(resolve(file)), specifier);
  }

  const queue: { sf: ts.SourceFile; owner: string }[] = [];
  for (const [owner, entry] of externalTypes) {
    const file = tsgoPath(resolve(entry));
    const sf = program.getSourceFile(file);
    if (sf?.isDeclarationFile) queue.push({ sf, owner });
  }
  const visited = new Set<string>();
  while (queue.length > 0) {
    const { sf, owner } = queue.shift()!;
    const file = tsgoPath(resolve(sf.fileName));
    const visitKey = `${file}\0${owner}`;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const admit = (dep: ts.SourceFile | null): void => {
      if (dep === null || !dep.isDeclarationFile) return;
      const depFile = tsgoPath(resolve(dep.fileName));
      if (!addOwner(depFile, owner)) return;
      queue.push({ sf: dep, owner });
    };
    // SourceFile.imports includes import/export declarations, import =
    // require(), and import("…") type nodes. Only relative edges inherit
    // the mapped entry's ownership.
    for (const node of sf.imports) {
      if (ts.isStringLiteralLike(node) && isRelativeSpecifier(node.text)) {
        admit(resolveImport7(program, sf, node.text));
      }
    }
    // Triple-slash path references are the other declaration-local edge.
    for (const ref of sf.referencedFiles) {
      const depPath = tsgoPath(resolve(dirname(sf.fileName), ref.fileName));
      admit(program.getSourceFile(depPath) ?? null);
    }
  }
  return new Map(
    [...ownersByFile].map(([file, owners]) => [file, [...owners]] as const),
  );
}

/** Program roots hidden behind canonical createRequire bindings. tsgo
 * discovers ordinary import/require edges itself, but a source binding
 * returned by createRequire is intentionally just a function to the type
 * checker. Rebuild the native program with each literal project target as
 * an explicit root, to a fixpoint, so the same TS 7 AST/checker world owns
 * their exports and transitive graph. */
function createRequireProgramRoots7(program: ts.Program): string[] {
  const known = new Set(program.getSourceFiles().map((sf) => tsgoPath(resolve(sf.fileName))));
  const roots = new Set<string>();
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || sf.fileName.endsWith(".json")) continue;
    const calls: { callee: ts.Identifier; spec: string }[] = [];
    ts.walkPreorder(sf, (node) => {
      if (
        !ts.isCallExpression(node) || node.questionDotToken !== undefined ||
        node.arguments.length !== 1 || !ts.isStringLiteralLike(node.arguments[0]!) ||
        !ts.isIdentifier(node.expression)
      ) {
        return undefined;
      }
      calls.push({ callee: node.expression, spec: node.arguments[0]!.text });
    });
    // Root discovery only needs the callee's binding. A first-miss lookup
    // otherwise fetches symbols and types for every identifier in the file,
    // including all unreachable bodies in large published packages.
    program.getTypeChecker().prefetchSymbolNodesExact(calls.map((call) => call.callee));
    for (const { callee, spec } of calls) {
      if (!isCreateRequireBinding7(program, callee)) continue;
      if (canonicalBuiltinModule(spec) !== null) continue;
      let target = resolveProjectModule(sf.fileName, spec);
      if (target === null && !spec.startsWith("#")) {
        const npm = resolveNpmImport7(sf.fileName, spec, "require");
        if (npm !== null && isNpmStaticPackage(npm.packageName) && isJsSourceFileName(npm.typesFile)) {
          target = npm.typesFile;
        }
      }
      // A directory's package.json may point at a native addon. Keep it
      // out of TypeScript's source roots so the require call can report
      // the native-addon boundary instead of an unsupported-file error.
      if (target === null || target.endsWith(".json") || target.endsWith(".node")) continue;
      const normalized = tsgoPath(resolve(target));
      if (!known.has(normalized)) roots.add(normalized);
    }
  }
  return [...roots].sort();
}

/** Classify the explicitly selected installed package's own sources. */
export function entryPackageFilePredicate(entryPath: string): (file: string) => boolean {
  const entryFile = tsgoPath(entryPath);
  const installedAt = entryFile.lastIndexOf("/node_modules/");
  const prefix = installedAt < 0
    ? null
    : entryFile.slice(0, installedAt) + "/node_modules/" + npmPackageNameOf(entryFile) + "/";
  return (file) => {
    const normalized = tsgoPath(file);
    // An installed package a compile condition points at TypeScript source (resolve.ts, conditionSourceModule).
    if (isConditionSourcePath(normalized)) return true;
    return normalized === entryFile || (
      prefix !== null && normalized.startsWith(prefix) &&
      !normalized.slice(prefix.length).split("/").includes("node_modules")
    );
  };
}

/** maxNodeModuleJsDepth can omit relative imports within an admitted
 * package. Discover its runtime sources to a fixpoint so the checker and
 * module resolver see the same graph regardless of import traversal order. */
function entryPackageProgramRoots7(program: ts.Program, entryPath: string): string[] {
  const belongsToEntry = entryPackageFilePredicate(entryPath);
  const roots = new Set<string>();
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || (!belongsToEntry(sf.fileName) && npmStaticPackageOfPath(sf.fileName) === null)) continue;
    for (const specifier of sf.imports) {
      if (!ts.isStringLiteralLike(specifier)) continue;
      const target = resolveProjectModule(sf.fileName, specifier.text);
      if (
        target !== null && (belongsToEntry(target) || npmStaticPackageOfPath(target) !== null) && isJsSourceFileName(target) &&
        program.getSourceFile(target) === undefined
      ) roots.add(target);
    }
  }
  return [...roots].sort();
}

function loadProgram7(
  host: ts.Ts7Host,
  entryPath: string,
  externalTypes: ReadonlyMap<string, string> = new Map(),
  /** A program that is only checked for diagnostics (the npm-static authored world), never lowered: static root discovery then
   * asks for just the symbols it reads, not the whole-file symbol sweeps lowering relies on. */
  diagnosticsOnly = false,
  /** node_modules JavaScript stays out of the program: a package without declarations is an untyped module. */
  packagesUntyped = false,
): LoadResult & { disposeAll: () => void } {
  const config = adoptProjectConfig7(host, entryPath);
  const configuredPaths = config.options["paths"];
  setProjectPathMappings(
    configuredPaths !== undefined && typeof configuredPaths === "object" && configuredPaths !== null
      ? configuredPaths as Record<string, string[]>
      : null,
  );
  const nodeTypes = config.configFile ? resolveNodeTypes7(entryPath) : null;
  // skipLibCheck is FORCED with @types/node in the program: checking a
  // third-party lib's internals against OUR lib choice (es2025, no dyn) is
  // not scriptc's fence and drowns real diagnostics in hundreds of
  // .d.ts-internal errors. Fence discipline never depended on it: the
  // lowerer checks provenance and forms at every use site.
  // Browser target: lib.dom and the ES libs are trusted declarations (the
  // standard skipLibCheck posture); checking them dominated every compile.
  let options: ts.Ts7CompilerOptions = nodeTypes || browserTarget() ? { ...config.options, skipLibCheck: true } : { ...config.options };
  // --npm-static: opted-in packages' shipped JS must be TYPE-INCLUDED (not
  // just resolved) — without maxNodeModuleJsDepth, node_modules JS types as
  // an implicit-any module (TS7016) and nothing infers. Only flagged
  // compiles pay this; flagless builds keep the exact historical options.
  // Eight levels retain package-internal re-export chains such as Effect's;
  // the former four-level cap left valid bindings outside the checker graph.
  if (npmStaticActive() && !packagesUntyped) options.maxNodeModuleJsDepth = 8;
  // --provenance-sources: the registered entries become tsconfig "paths"
  // so tsgo's OWN resolution of the bare specifiers lands on the same
  // source files the preflight resolver answers — the checker types the
  // driver against the package's real TypeScript, not its shipped .d.ts.
  const provenance = provenancePaths();
  if (provenance !== null || externalTypes.size > 0) {
    const paths: Record<string, string[]> = {
      ...(configuredPaths as Record<string, string[]> | undefined),
      ...(provenance ?? {}),
    };
    for (const [specifier, declarationPath] of externalTypes) {
      paths[specifier] = [declarationPath];
    }
    options = { ...options, paths };
  }
  // Browser target: lib.dom is the ambient world; Scriptc's Node-flavoured
  // ambients (TextEncoder, process, ...) would merge over the DOM's.
  // nodeHost: the realm's own declarations join, as tsc's `types` would load them (nodeHostTypeRoots).
  // A worker piece that holds several page workers has each of their modules as a root (CompileBaseOptions.pageWorkers).
  const coreRoots = browserTarget() ? [entryPath, ...pageWorkerRoots(), ...(nodeHost() ? nodeHostTypeRoots(entryPath) : [])] : [entryPath, ambientDtsPath(), nodeTypes ?? fallbackDtsPath()];
  const programRoots = [...coreRoots];
  // Browser target: the project's own .d.ts files (Window augmentations, Vite env types), from the config the program
  // compiles under (CompileBaseOptions.projectConfig), else the entry's nearest.
  if (browserTarget()) {
    const configFile = projectConfig() ?? ts.findConfigFile(dirname(entryPath), ts.sys.fileExists) ?? null;
    const list = (dir: string) => { try { return browserReaddir(dir).map(name => ({ name, dir: browserStat(`${dir}/${name}`).isDirectory() })); } catch { return []; } };
    // A twin that gives way to its JavaScript is hidden from the checker: as a root it would be a missing file.
    programRoots.push(...projectDeclarationRoots(configFile, p => { try { return browserRead(p, "utf8"); } catch { return undefined; } }, list)
      .filter((root) => projectDtsRuntimeSibling(root) === null));
  }
  // Batch (shared host only): one program rooted at every batch entry serves
  // each compile of the batch; the entry is this compile's own file.
  const batch = batchRoots();
  if (batch !== null && sharedHostSet.has(host)) {
    for (const r of batch) { const abs = resolve(r); if (!programRoots.includes(abs)) programRoots.push(abs); }
    const key = JSON.stringify([programRoots.slice().sort(), options]);
    let cached = batchPrograms.get(key);
    if (!cached) {
      let p = host.createProgram([...programRoots, overridesDtsPath()], options);
      for (let pass = 0; pass < 32; pass++) {
        const candidates = [...entryPackageProgramRoots7(p, entryPath), ...createRequireProgramRoots7(p), ...forkTargetPaths(p, p.getSourceFiles()), ...workerTargetPaths(p, p.getSourceFiles())];
        const extra = candidates.filter((root, index) => !programRoots.includes(root) && candidates.indexOf(root) === index);
        if (extra.length === 0) break;
        p.dispose();
        programRoots.push(...extra);
        p = host.createProgram([...programRoots, overridesDtsPath()], options);
      }
      let world: ts.Program | null = null;
      const roots = [...programRoots];
      cached = { host, program: p, projectWorld: () => (world ??= host.createProgram(roots, options)) };
      batchPrograms.set(key, cached);
    }
    const entry = cached.program.getSourceFile(entryPath);
    if (!entry) throw new Error(`could not load ${entryPath}`);
    return {
      program: cached.program, entry, moduleOrder: [], configDiags: config.diags, externalTypes,
      externalTypeSpecifiersByFile: externalTypeFileClosure7(cached.program, externalTypes),
      projectWorld: cached.projectWorld,
      disposeAll: () => {},
    };
  }
  let program = host.createProgram([...programRoots, overridesDtsPath()], options);
  try {
    for (let pass = 0; pass < 32; pass++) {
      const candidates = [
        ...entryPackageProgramRoots7(program, entryPath),
        ...createRequireProgramRoots7(program),
        ...forkTargetPaths(program, program.getSourceFiles(), diagnosticsOnly),
        ...workerTargetPaths(program, program.getSourceFiles()),
      ];
      const extraRoots = candidates.filter(
        (root, index) => !programRoots.includes(root) && candidates.indexOf(root) === index,
      );
      if (extraRoots.length === 0) break;
      program.dispose();
      programRoots.push(...extraRoots);
      program = host.createProgram([...programRoots, overridesDtsPath()], options);
      if (pass === 31) throw new Error("static program-root discovery did not converge");
    }
    const entry = program.getSourceFile(entryPath);
    if (!entry) throw new Error(`could not load ${entryPath}`);
    const externalTypeSpecifiersByFile = externalTypeFileClosure7(program, externalTypes);
    let projectWorld: ts.Program | null = null;
    return {
      program,
      entry,
      moduleOrder: [],
      configDiags: config.diags,
      externalTypes,
      externalTypeSpecifiersByFile,
      projectWorld: () => (projectWorld ??= host.createProgram(programRoots, options)),
      disposeAll: () => {
        try { projectWorld?.dispose(); }
        finally { program.dispose(); }
      },
    };
  } catch (error) {
    program.dispose();
    throw error;
  }
}

/** The pipeline surface: ONE tsgo program serves preflight AND the
 * lowering. The caller runs checkPreflight, hands program/entry/
 * moduleOrder straight to lowerToIr, and MUST dispose() when done — the
 * spawned tsgo server must not outlive the compile. */
export interface ProgramLoadOptions {
  /** Package names whose shipped JavaScript is compiled as program code. */
  npmStatic?: readonly string[];
  /** Exact host module specifiers paired with their declaration paths. */
  externalTypes?: readonly (readonly [string, string])[];
}

export function loadProgram(
  entryPath: string,
  services: FrontendServices,
  opts?: ProgramLoadOptions,
): LoadResult & { services: FrontendServices; dispose: () => void } {
  entryPath = resolve(entryPath);
  const externalTypeEntries = opts?.externalTypes ?? [];
  const externalTypes = new Map<string, string>();
  for (const [specifier, file] of externalTypeEntries) {
    if (!isExactExternalTypeSpecifier(specifier)) {
      throw new TypeError(
        `invalid external type specifier ${JSON.stringify(specifier)} (expected an exact bare package specifier)`,
      );
    }
    if (!/\.d\.(?:ts|mts|cts)$/.test(file)) {
      throw new TypeError(
        `invalid external type declaration ${JSON.stringify(file)} for ${JSON.stringify(specifier)} (expected a .d.ts, .d.mts, or .d.cts file)`,
      );
    }
    const declarationPath = resolve(file);
    if (!trackedFileExists(declarationPath)) {
      throw new TypeError(
        `external type declaration for ${JSON.stringify(specifier)} does not name a readable file: ${declarationPath}`,
      );
    }
    externalTypes.set(specifier, declarationPath);
  }
  const npmStaticPackages = [...new Set(opts?.npmStatic ?? [])];
  // Resolve authored declaration entries before enabling the JS-only
  // package resolver. Safe overload metadata binds through the runtime
  // entry to one exact implementation file; it never contributes values
  // or executable module edges.
  const declarationOverloads = new Map<string, NpmStaticDeclarationOverloads>();
  const declarationProperties = new Map<string, NpmStaticDeclarationProperties>();
  const projectionOwners = new Map<string, string | null>();
  for (const pkg of npmStaticPackages) {
    const resolved = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "types-only");
    if (
      resolved === null ||
      resolved.packageName !== pkg ||
      !/\.d\.(?:ts|mts|cts)$/.test(resolved.typesFile)
    ) {
      continue;
    }
    const overloads = npmStaticDeclarationOverloadsOf(services, resolved.typesFile);
    const properties = npmStaticDeclarationPropertiesOf(services, resolved.typesFile);
    const classNames = new Set([...overloads.keys(), ...properties.keys()]);
    if (classNames.size === 0) continue;
    const runtime = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "js-only");
    if (runtime === null || !isJsSourceFileName(runtime.typesFile)) continue;
    const runtimeSource = trackedReadFile(runtime.typesFile);
    if (runtimeSource === null) continue;
    const targets = npmStaticRuntimeClassTargets(services.parse(runtime.typesFile, runtimeSource, "js"), runtimeSource, classNames);
    for (const [className, { specifier, localName }] of targets) {
      const methods = overloads.get(className);
      const fields = properties.get(className);
      if (methods === undefined && fields === undefined) continue;
      const target = specifier === null ? runtime.typesFile : runtimeReexportTarget(runtime.typesFile, specifier);
      if (target === null) continue;
      const targetPackage = npmPackageNameOf(target);
      const targetNorm = target.split("\\").join("/");
      const insideWorkspace = runtime.workspaceDir !== undefined &&
        targetNorm.startsWith(runtime.workspaceDir.split("\\").join("/") + "/");
      if (targetPackage !== pkg && !insideWorkspace) continue;
      const projectionKey = JSON.stringify([targetNorm, localName]);
      const previousOwner = projectionOwners.get(projectionKey);
      if (previousOwner !== undefined && previousOwner !== className) {
        // Two public class declarations naming one runtime class are
        // ambiguous. Keep inference instead of choosing one alias's ABI.
        projectionOwners.set(projectionKey, null);
        const priorMethods = new Map(declarationOverloads.get(targetNorm) ?? []);
        priorMethods.delete(localName);
        declarationOverloads.set(targetNorm, priorMethods);
        const priorFields = new Map(declarationProperties.get(targetNorm) ?? []);
        priorFields.delete(localName);
        declarationProperties.set(targetNorm, priorFields);
        continue;
      }
      projectionOwners.set(projectionKey, className);
      // The safe declaration grammar can name only its own class. Bind
      // that type to the actual runtime class after a named ESM alias.
      const renameSelf = (type: string): string => type.split(/([\s[\]<>()|,]+)/).map((name) => name === className ? localName : name).join("");
      if (methods !== undefined) {
        const byClass = new Map(declarationOverloads.get(targetNorm) ?? []);
        byClass.set(localName, new Map([...methods].map(([name, signatures]) => [name, signatures.map((signature) => ({
          parameters: signature.parameters.map((parameter) => ({
            name: parameter.name,
            type: renameSelf(parameter.type),
            optional: parameter.optional,
          })),
          returnType: renameSelf(signature.returnType),
        }))])));
        declarationOverloads.set(targetNorm, byClass);
      }
      if (fields !== undefined) {
        const byClass = new Map(declarationProperties.get(targetNorm) ?? []);
        byClass.set(localName, new Map([...fields].map(([name, type]) => [name, renameSelf(type)])));
        declarationProperties.set(targetNorm, byClass);
      }
    }
  }
  setNpmStaticPackages(npmStaticPackages);
  setNpmStaticDeclarationOverloads(declarationOverloads, declarationProperties);
  // Declared function signatures (generic hooks, overload groups) project
  // onto the runtime entry's exported functions. An explicit opt-in may
  // take them from the package's DefinitelyTyped twin: the projection only
  // types calls, and results still meet the declared types at the checked
  // return boundary.
  const declarationFunctions = new Map<string, NpmStaticDeclarationFunctions>();
  for (const pkg of npmStaticPackages) {
    const resolved = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "types-only");
    const typesTwin = `@types/${pkg.startsWith("@") ? pkg.slice(1).replace("/", "__") : pkg}`;
    if (resolved === null || (resolved.packageName !== pkg && resolved.packageName !== typesTwin) ||
        !/\.d\.(?:ts|mts|cts)$/.test(resolved.typesFile)) continue;
    const functions = npmStaticDeclarationFunctionsOf(services, resolved.typesFile);
    if (functions.size === 0) continue;
    const runtime = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "js-only");
    if (runtime === null || !isJsSourceFileName(runtime.typesFile)) continue;
    declarationFunctions.set(runtime.typesFile.split("\\").join("/"), functions);
  }
  setNpmStaticDeclarationFunctions(declarationFunctions);
  // Declared types (type aliases and interfaces, `export type { … }`) ride on the runtime entry as JSDoc typedefs: with
  // the declarations hidden, a type-only import would otherwise name nothing.
  const declarationTypes = new Map<string, string>();
  for (const pkg of npmStaticPackages) {
    const resolved = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "types-only");
    if (resolved === null || resolved.packageName !== pkg || !/\.d\.(?:ts|mts|cts)$/.test(resolved.typesFile)) continue;
    const runtime = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg, "js-only");
    if (runtime === null || !isJsSourceFileName(runtime.typesFile)) continue;
    const runtimeSource = trackedReadFile(runtime.typesFile);
    if (runtimeSource === null) continue;
    const typedefs = npmStaticDeclarationTypedefs(npmStaticDeclarationTypesOf(services, resolved.typesFile), runtimeSource);
    if (typedefs !== "") declarationTypes.set(runtime.typesFile.split("\\").join("/"), typedefs);
  }
  setNpmStaticDeclarationTypes(declarationTypes);
  // Workspace-package registrations reset per load (same discipline as the
  // npm-static set), then the opted-in names are probed UP FRONT: a
  // workspace-linked opt-in resolves to files whose realpaths carry no
  // node_modules segment, and the tsgo host's fs shadow must already
  // recognize those directories while the PROGRAM is created (hiding the
  // package's declaration twins along its internal relative edges).
  // Non-opted workspace packages register lazily as preflight's own
  // resolver discovers their import edges.
  clearWorkspacePackages();
  for (const pkg of opts?.npmStatic ?? []) {
    const probe = resolveBareModule(npmStaticOrigin(pkg, entryPath), pkg);
    if (probe?.workspaceDir !== undefined) registerWorkspacePackage(probe.packageName, probe.workspaceDir);
  }
  // Declaration-twin hiding is scoped to the entry's own package realm
  // (see projectDtsRuntimeSibling) — set before the host exists so the
  // program never sees an out-of-realm twin hidden. A program compiled under
  // another project's config (projectConfig: a native page program's worker
  // module) takes that project's realm, so a module both reach is read the
  // same way in both, its twins hidden or kept alike.
  setProjectRealm(projectConfig() ?? entryPath);
  // A program that resolves in two worlds scans its module graph from here (resolution-worlds.ts) when the host first
  // reads a file, the project's paths known by then.
  setResolutionWorldEntry(entryPath);
  const configFile = projectConfig() ?? ts.findConfigFile(dirname(entryPath), ts.sys.fileExists) ?? null;
  legacyDecorators = configFile !== null && inheritedOption(configFile, "experimentalDecorators") === true;
  catchIsAny = configFile !== null && (inheritedOption(configFile, "useUnknownInCatchVariables") ?? inheritedOption(configFile, "strict")) === false;
  elideImports = legacyDecorators && !["verbatimModuleSyntax", "isolatedModules", "emitDecoratorMetadata"].some((key) => inheritedOption(configFile!, key) === true);
  projectChecksJs = configFile !== null && inheritedOption(configFile, "checkJs") === true;
  // Two fs shadows compose: --npm-static's per-package hiding, and the
  // always-on project declaration-TWIN hiding (a .d.ts beside runtime JS
  // outside node_modules — the classic typed-JS-library entry — must not exist for
  // the checker, so its resolution lands on the JS Node actually loads;
  // resolve.ts answers the same sibling for scriptc's own edges).
  const npmShadow = npmStaticFsShadow(services, (path, text) => {
    const source = withBundlerImportsRewritten(path, activeSourceRewrite?.(path, text) ?? text);
    return /\.[cm]?js$/.test(path) ? withJsRewritten(path, source) : withMemberKeysRewritten(source);
  });
  // In a native page program, and for a WasmGC program's statically imported twins, a JavaScript module whose declaration
  // twin is hidden carries that twin's types as JSDoc typedefs, after its own text: a type-only import of them would
  // otherwise name nothing.
  setImportedTwins([]);
  const carriesTypes = (twin: string): boolean => (browserTarget() && llvmLaneTarget()) || isImportedTwin(twin);
  const twinTypes = new Map<string, string>();
  const withTwinTypes = (path: string, text: string | undefined): string | undefined => {
    const js = /\.([mc]?)js$/.exec(path);
    if (js === null) return text;
    const twin = `${path.slice(0, -js[0].length)}.d.${js[1]}ts`;
    if (!carriesTypes(twin)) return text;
    let typedefs = twinTypes.get(path);
    if (typedefs === undefined) {
      const source = projectDtsRuntimeSibling(twin) !== null && trackedFileExists(twin) ? trackedReadFile(path) : null;
      typedefs = source === null ? "" : npmStaticDeclarationTypedefs(npmStaticDeclarationTypesOf(services, twin), source);
      twinTypes.set(path, typedefs);
    }
    if (typedefs === "") return text;
    const own = text ?? trackedReadFile(path);
    return own === null ? text : own + typedefs;
  };
  let hidTwin = false;
  const fsShadow = {
    // A source file reaches the checker through the active source rewrite (setSourceRewrite: the migration rules),
    // then, a .tsx/.jsx file with JSX, rewritten into calls of its JSX runtime (jsx-rewrite.ts).
    // A program that resolves in two worlds reads every package.json with its Node world's subpaths
    // (resolution-worlds.ts; an opted-in package's through npm-static's transform).
    readFile: (path: string) => npmShadow?.readFile(path) ?? nodeWorldPackageJson(path) ?? withTwinTypes(path, shadowSource(path)),
    hideFile: (path: string) => {
      if (npmShadow?.hideFile(path) ?? false) return true;
      if (projectDtsRuntimeSibling(path) === null) return false;
      hidTwin ||= carriesTypes(path);
      return true;
    },
  };
  // Opt-in for serial test runners (SCRIPTC_SHARE_TS7_HOST=1): one tsgo
  // server per directory serves every compile, so lib.dom and the rest of the
  // ambient world parse once instead of per fixture. Only without npm-static
  // shadowing (whose per-compile file view a shared server cannot honour);
  // a changed source file retires the server and its programs (sharedHostCurrent).
  const shareKey = process.env.SCRIPTC_SHARE_TS7_HOST === "1" && npmShadow === null && activeSourceRewrite === null ? `${dirname(entryPath)}|${browserTarget()}` : null;
  let shared = shareKey !== null ? sharedHosts.get(shareKey) : undefined;
  // A source revision boundary: the host and its batch programs hold the text they read, so a changed file retires them.
  if (shared && !sharedHostCurrent(shared)) { retireSharedHost(shareKey!, shared); shared = undefined; }
  if (shareKey !== null && !shared) { shared = services.createProgramHost({ cwd: dirname(entryPath), fsShadow }); sharedHosts.set(shareKey, shared); sharedHostSet.add(shared); }
  frontendStamp("start");
  let host = shared ?? services.createProgramHost({ cwd: dirname(entryPath), fsShadow });
  frontendStamp("host");
  const closeHost = () => { if (!shared) host.close(); };
  try {
    let load = loadProgram7(host, entryPath, externalTypes);
    if (shared) recordSharedHostFiles(shared, load.program);
    // The JavaScript that replaces a twin can import further ones. A host keeps the files it has read: each round has its own.
    for (let twins = staticallyImportedTwins(load.program, []); twins !== null; twins = staticallyImportedTwins(load.program, twins)) {
      setImportedTwins(twins);
      load.disposeAll();
      closeHost();
      shared = undefined;
      host = services.createProgramHost({ cwd: dirname(entryPath), fsShadow });
      load = loadProgram7(host, entryPath, externalTypes);
    }
    // A program that resolves in two worlds: an import the world scan did not see, in a module it reached, would load
    // in a world nobody decided. Each fails the build (resolution-worlds.ts).
    const worldMisses = resolutionWorldMisses(load.program.getSourceFiles());
    if (worldMisses.length > 0) load = { ...load, configDiags: [...load.configDiags, ...worldMisses] };
    frontendStamp("load");
    let authoredHost: ts.Ts7Host | null = null;
    let authoredLoad: ReturnType<typeof loadProgram7> | null = null;
    const untypedPackages = untypedStaticPackages(npmStaticPackages, entryPath);
    return {
      ...load,
      services,
      untypedPackages,
      projectWorld: () => {
        // Those hidden declaration twins count as packages' do: the app was written to them.
        if (npmStaticPackages.length === 0 && !hidTwin) return load.projectWorld();
        // Check authored code against the package's published declarations.
        // Runtime bodies still lower from JavaScript in the original world;
        // inference there must not manufacture errors in valid user code.
        if (!authoredLoad) {
          // Legacy decorators stay rewritten: the options it checks with are the rewritten program's.
          authoredHost = services.createProgramHost({ cwd: dirname(entryPath), fsShadow: {
            readFile: (path: string) => legacyDecorators && /\.(tsx|[cm]?ts)$/.test(path) ? shadowSource(path) : undefined,
            hideFile: () => false,
          } });
          authoredLoad = loadProgram7(authoredHost, entryPath, externalTypes, true, untypedPackages.length > 0);
        }
        return authoredLoad.projectWorld();
      },
      dispose: () => {
        try { authoredLoad?.disposeAll(); }
        finally {
          authoredHost?.close();
          try { load.disposeAll(); }
          finally { closeHost(); }
        }
      },
    };
  } catch (error) {
    closeHost();
    throw error;
  }
}

/** On the WasmGC lane, `known` and the further per-format declaration twins (`lib.d.mts` beside `lib.mjs`) that the program
 * imports values from with a static import; null when there are none. Nothing there could run such a module: every use of
 * the import was refused. */
function staticallyImportedTwins(program: ts.Program, known: readonly string[]): string[] | null {
  if (!wasmGcLaneTarget() || llvmLaneTarget()) return null;
  const files = program.getSourceFiles(), twins = new Set(files.map((sf) => sf.fileName).filter((f) => formatTwinSibling(f) !== null));
  if (twins.size === 0) return null;
  const found = files.filter((sf) => !sf.isDeclarationFile && !isNodeModulesPath(sf.fileName))
    .flatMap((sf) => orderedImportsOf(program, sf).map(({ dep }) => dep?.fileName)).filter((f): f is string => f !== undefined && twins.has(f) && !known.includes(f));
  return found.length === 0 ? null : [...new Set([...known, ...found])];
}

/** The compiled-in packages that publish no declarations (none of their own, no @types), on the lanes with native any.
 * Nothing the program's author wrote says what such a package's values are: the types inferred from its JavaScript are the
 * compiler's, and they miss what a constructor defines through `Object.defineProperties` or an alias of `this`. So the
 * project world reads these packages untyped, and an error in authored code counts only when both worlds report it. A place
 * only the inferred types refuse compiles on any. */
function untypedStaticPackages(packages: readonly string[], entryPath: string): string[] {
  if (!nativeAnyEnabled()) return [];
  return packages.filter((pkg) => {
    const types = resolveBareModule(entryPath, pkg, "types-only");
    return types === null || !/\.d\.(?:ts|mts|cts)$/.test(types.typesFile);
  });
}

/** Whether the project asks tsc to check its JavaScript (`checkJs`). The compiler always has the checker read it, for types. */
let projectChecksJs = false;

/** Errors JavaScript itself has, in the checker's 2xxx range: a name, a constructor or a default export declared twice. */
const PLAIN_JS_CODES: ReadonlySet<number> = new Set([2300, 2392, 2451, 2528]);

/** `override` codes (the modifier is missing, or the base class has no such member). The modifier changes nothing at run
 * time, and a fenced base class keeps its members in another form. */
const OVERRIDE_TSC_CODES: ReadonlySet<number> = new Set([4112, 4113, 4114, 4115, 4116, 4117]);

/** An import the package's JavaScript does not satisfy (no such export, no default export, not a module). */
const MODULE_SURFACE_CODES: ReadonlySet<number> = new Set([1192, 2305, 2306, 2307, 2497, 2613, 2614, 2724]);
/** A declaration left without a type (noImplicitAny): what a package without types leaves behind, as in a callback it takes. */
const IMPLICIT_ANY_CODES: ReadonlySet<number> = new Set([7005, 7006, 7008, 7010, 7011, 7016, 7018, 7019, 7022, 7023, 7024, 7031, 7034, 7053]);

/** The program's classes that extend a class of one of `packages`, directly or through each other, by name. The checker drops
 * an untyped base class, and with it every inherited member (TS2339 and TS4112 at each use). */
function classesOverUntyped(program: ts.Program, packages: readonly string[]): ReadonlySet<string> {
  const bases = new Map<string, string[]>(), found = new Set<string>();
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || isNodeModulesPath(sf.fileName)) continue;
    const imported = new Set<string>();
    for (const s of sf.statements) {
      if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !packages.includes(packageNameOfSpecifier(s.moduleSpecifier.text))) continue;
      const named = s.importClause?.namedBindings;
      if (s.importClause?.name) imported.add(s.importClause.name.text);
      if (named) for (const name of ts.isNamespaceImport(named) ? [named.name] : named.elements.map((e) => e.name)) imported.add(name.text);
    }
    ts.walkPreorder(sf, (n) => {
      if (!(ts.isClassDeclaration(n) || ts.isClassExpression(n))) return undefined;
      const name = n.name?.text ?? (ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : undefined);
      let base: ts.Node | undefined = n.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;
      while (base && ts.isPropertyAccessExpression(base)) base = base.expression;
      if (name === undefined || !base || !ts.isIdentifier(base)) return undefined;
      if (imported.has(base.text)) found.add(name);
      else bases.set(name, [...(bases.get(name) ?? []), base.text]);
      return undefined;
    });
  }
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const [name, over] of bases) if (over.some((b) => found.has(b))) found.add(name);
  }
  return found;
}

/** The file Node did not find when an installed package names an entry that is not there (a workspace package before its
 * build), or null when the package itself was not found. */
const unbuiltEntry = (message: string): string | null => /^Cannot find module '([^']+)' imported from /.exec(message)?.[1] ?? null;

/** Whether `pos` is in an import that loads a value: not in a type-only import, nor in a type elsewhere in the file. */
function inValueImport(sf: ts.SourceFile | undefined, pos: number | undefined): boolean {
  const at = pos === undefined ? undefined : sf?.statements.find((s) => s.getStart(sf) <= pos && pos < s.getEnd());
  if (!at || pos === undefined || !ts.isImportDeclaration(at) || at.importClause?.isTypeOnly) return false;
  const named = at.importClause?.namedBindings;
  return !(named && ts.isNamedImports(named) && named.elements.some((e) => e.isTypeOnly && e.getStart(sf) <= pos && pos < e.getEnd()));
}

/** SCRIPTC_TIMING=1: the frontend's own phases (tsgo host, program load, the preflight's tsc gate), as the lowering's. */
const frontendTiming = process.env["SCRIPTC_TIMING"] === "1";
let frontendStampLast = 0;
function frontendStamp(phase: string, detail: Record<string, unknown> = {}): void {
  if (!frontendTiming) return;
  const now = performance.now();
  if (phase !== "start") process.stderr.write(`scriptc frontend ${JSON.stringify({ phase, phase_ms: Math.round((now - frontendStampLast) * 10) / 10, ...detail })}\n`);
  frontendStampLast = now;
}
/** Shared tsgo servers (SCRIPTC_SHARE_TS7_HOST), by directory and target. */
const sharedHosts = new Map<string, ts.Ts7Host>();
const sharedHostSet = new Set<ts.Ts7Host>();
/** Batch programs on shared hosts, by roots and options. */
const batchPrograms = new Map<string, { host: ts.Ts7Host; program: ts.Program; projectWorld: () => ts.Program }>();
/** The files each shared host's programs read, with the text read and the file's stat when it was checked against it.
 * A host is current while every file still has that stat, or (the stat changed) that text. */
const sharedHostFiles = new Map<ts.Ts7Host, Map<string, { text: string; mtimeMs: number; size: number }>>();

/** Resolution inputs of each shared host (Astra §15.6): for every directory holding a loaded source file, outside
 * node_modules, its listing and the text of the package manifests and tsconfig files in it. A file added or removed
 * there can change what an import resolves to without touching any loaded file; a host whose directories differ is
 * retired with its programs. Package installs under node_modules are not watched: they need a fresh process. */
const sharedHostDirs = new Map<ts.Ts7Host, Map<string, string>>();
function directorySignature(dir: string): string {
  let names: string[];
  try { names = browserReaddir(dir).sort(); } catch { return "\0missing"; }
  const manifests = names.filter((n) => n === "package.json" || /^tsconfig.*\.json$/.test(n))
    .map((n) => { try { return `${n}\0${browserRead(`${dir}/${n}`, "utf8")}`; } catch { return `${n}\0?`; } });
  return `${names.join("\0")}\0\0${manifests.join("\0")}`;
}

function recordSharedHostFiles(host: ts.Ts7Host, program: ts.Program): void {
  let dirs = sharedHostDirs.get(host);
  if (!dirs) sharedHostDirs.set(host, (dirs = new Map()));
  for (const sf of program.getSourceFiles()) {
    const dir = dirname(sf.fileName);
    if (!dirs.has(dir) && !/[\\/]node_modules[\\/]/.test(dir)) dirs.set(dir, directorySignature(dir));
  }
  let files = sharedHostFiles.get(host);
  if (!files) sharedHostFiles.set(host, (files = new Map()));
  for (const sf of program.getSourceFiles()) {
    if (files.has(sf.fileName)) continue;
    // Checked once against the disk as recorded: an edit between the host's read and now marks the file changed
    // (a stat no file has), so the next compile retires the host.
    let mtimeMs = -1, size = -1;
    try {
      const st = browserStat(sf.fileName);
      if (browserRead(sf.fileName, "utf8") === sf.text) { mtimeMs = st.mtimeMs; size = st.size; }
    } catch { /* not on disk (a virtual file): only its stat can say it changed, and it has none */ }
    files.set(sf.fileName, { text: sf.text, mtimeMs, size });
  }
}

function sharedHostCurrent(host: ts.Ts7Host): boolean {
  for (const [dir, signature] of sharedHostDirs.get(host) ?? []) if (directorySignature(dir) !== signature) return false;
  for (const [path, file] of sharedHostFiles.get(host) ?? []) {
    let st: { mtimeMs: number; size: number } | null = null;
    try { st = browserStat(path); } catch { st = null; }
    if (st === null) { if (file.size !== -1) return false; continue; }
    if (st.mtimeMs === file.mtimeMs && st.size === file.size) continue;
    let text: string | null = null;
    try { text = browserRead(path, "utf8"); } catch { text = null; }
    if (text !== file.text) return false;
    file.mtimeMs = st.mtimeMs; file.size = st.size;
  }
  return true;
}

function retireSharedHost(key: string, host: ts.Ts7Host): void {
  for (const [batchKey, cached] of batchPrograms) if (cached.host === host) batchPrograms.delete(batchKey);
  sharedHostFiles.delete(host);
  sharedHostDirs.delete(host);
  sharedHosts.delete(key);
  sharedHostSet.delete(host);
  host.close();
}

/** tsc diagnostics (syntax + types), the supported-import fence, and the
 * module evaluation order: fills load.moduleOrder (the SourceFiles
 * themselves — the lowering consumes them directly) and returns the
 * preflight diagnostics. Preserve the caller's complete load shape when
 * mutating it, including its owned services and disposal callback. */
export function checkPreflight<T extends LoadResult>(load: T): ScrDiagnostic[] {
  const { diags, moduleOrder, startupCrash } = preflight7(load);
  load.moduleOrder = moduleOrder;
  load.startupCrash = startupCrash;
  // Batch: the program also holds the other entries; only this entry's own
  // module graph (and declaration files) may report.
  if (batchRoots() !== null) {
    const graph = new Set(moduleOrder.map((sf) => resolve(sf.fileName)));
    graph.add(resolve(load.entry.fileName));
    return diags.filter((d) => !d.loc?.file || graph.has(resolve(d.loc.file)) || /\.d\.[cm]?ts$/.test(d.loc.file));
  }
  return diags;
}

/* Finding 5: tsgo's strict CommonJS modeling fires checker codes on JS
 * shapes 5.9.3 accepted, and the real hazards those shapes carry are fenced
 * by scriptc's OWN analysis, never by these codes — so for JS FILES ONLY
 * they join the relaxation (TS sources keep the full gate; the order-parity
 * harness holds both lanes to identical verdicts, so a case where 5.9.3
 * itself raises one of these on a JS file would fail there, not slip by):
 *  - TS2309 ("export assignment with other exported elements") on the
 *    table-then-member pattern — cjsExportDiscardReason names every export
 *    Node actually discards.
 *  - TS2323 ("cannot redeclare exported variable") on symbol-keyed expando
 *    assignments in CJS classes (`this[kSym] = v` under `module.exports =
 *    Class`) — 5.9.3 synthesized expando symbols, tsgo trips its
 *    redeclaration check instead (the corpus's countdown fixture). */
// Ordinary JavaScript functions are constructable even when the checker
// retains only their call signature after a factory return. Heritage
// lowering separately verifies the actual constructor implementation.
const TS7_JS_RELAXED_EXTRA: ReadonlySet<number> = new Set([2309, 2323, 2507]);

function suppressedJsStrictness7(d: ts.Diagnostic): boolean {
  const file = d.fileName;
  if (!file) return false;
  // A TypeScript copy of a JavaScript module (a project-gen overlay's) is as lenient as the module where it adds no types.
  if (!isJsSourceFileName(file)) return JS_UNTYPED_TSC_CODES.has(d.code) && virtualSource(file) !== undefined;
  if (JS_RELAXED_TSC_CODES.has(d.code) || TS7_JS_RELAXED_EXTRA.has(d.code)) return true;
  // The 8xxx range is TypeScript's JSDoc-specific diagnostic family
  // (malformed tags, signature/tag mismatches): comment semantics with no
  // runtime meaning in a JS file.
  if (d.code >= 8000 && d.code <= 8999) return true;
  if (JS_ANY_OPERATOR_CODES.has(d.code)) {
    return ts.flattenDiagnosticMessageText(d, "\n").includes("'any'");
  }
  return false;
}

/** noUnusedLocals / noUnusedParameters codes (a declaration nothing reads). */
const UNUSED_TSC_CODES: ReadonlySet<number> = new Set([6133, 6138, 6192, 6196, 6198, 6199, 6205]);

/** A declaration left unread by the active source rewrite: a partial build's fence replaces a body, and the imports and
 * locals only that body read become unused. That is the fence's doing, not the program's, so in a file the rewrite
 * changed the project's noUnused* settings do not refuse it. Nor does an `override` modifier in any file. */
function rewriteLeftUnused(p: ts.Program, d: ts.Diagnostic): boolean {
  if (activeSourceRewrite === null || d.fileName === undefined) return false;
  if (OVERRIDE_TSC_CODES.has(d.code)) return true;
  if (!UNUSED_TSC_CODES.has(d.code)) return false;
  let original: string;
  try { original = browserRead(d.fileName, "utf8"); } catch { return false; }
  return p.getSourceFile(d.fileName)?.text !== original;
}

/** The specifier of a `require("...")` call: the callee is the bare
 * identifier `require` and the single argument a string literal. The one
 * recognizer preflight edges, global collection, and statement lowering
 * share — anything require-shaped it does NOT match (computed specifiers,
 * extra arguments) is not a module edge and fences at its use site. */
function requireSpecOf7(node: ts.Node, aliases?: ReadonlySet<string>): string | null {
  let value = node;
  while (
    ts.isParenthesizedExpression(value) || ts.isAsExpression(value) ||
    ts.isTypeAssertion(value) || ts.isNonNullExpression(value)
  ) {
    value = value.expression;
  }
  if (!ts.isCallExpression(value)) return null;
  if (!ts.isIdentifier(value.expression) || (value.expression.text !== "require" && !aliases?.has(value.expression.text))) return null;
  if (value.arguments.length !== 1) return null;
  const arg = value.arguments[0]!;
  return ts.isStringLiteral(arg) ? arg.text : null;
}

/** The names a file gives createRequire's loader other than `require` (`const requireLayer =
 * createRequire(import.meta.url)`): a literal call through one is a module edge as `require("x")` is, so the module it
 * names runs there (before, it was a root of the program outside the module order, and the call ran nothing). The
 * walks confirm each call's binding (requireCallBindingKind7). */
function createRequireAliasesOf7(program: ts.Program, sf: ts.SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  if (sf.isDeclarationFile || !sf.text.includes("createRequire")) return out;
  ts.walkPreorder(sf, (n) => {
    if (!ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || n.name.text === "require" || n.initializer === undefined) return undefined;
    if (ts.isCallExpression(stripRequireCasts7(n.initializer)) && isCreateRequireBaseCall7(program, n.initializer)) out.add(n.name.text);
    return undefined;
  });
  return out;
}

/** The callee's name of a require-shaped call or declaration (requireSpecOf7's forms). */
function requireCalleeName7(node: ts.Node): string | null {
  const raw = ts.isVariableDeclaration(node) ? node.initializer : node;
  const call = raw && ts.isExpression(raw) ? stripRequireCasts7(raw) : raw;
  return call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) ? call.expression.text : null;
}

/** True for statements that are CommonJS require IMPORTS at a module's top
 * level: `const x = require("s")` / `const { a, b } = require("s")`
 * (every declarator a require), and the bare side-effect `require("s");`.
 * These lower to NOTHING — the bindings are alias plumbing (tsc models
 * them as import aliases) and the module edge lives in the order walk. */
function isRequireStatement7(stmt: ts.Statement): boolean {
  if (ts.isExpressionStatement(stmt)) return requireSpecOf7(stmt.expression) !== null;
  if (!ts.isVariableStatement(stmt)) return false;
  const decls = stmt.declarationList.declarations;
  return decls.length > 0 && decls.every((d) => d.initializer !== undefined && requireSpecOf7(d.initializer) !== null);
}

/** The require() occurrences of one top-level statement: the declaration
 * forms and the bare side-effect call. Empty for everything else. */
function requiresOf7(
  stmt: ts.Statement,
  aliases?: ReadonlySet<string>,
): { spec: string; node: ts.Node; decl: ts.VariableDeclaration | null }[] {
  if (ts.isExpressionStatement(stmt)) {
    const spec = requireSpecOf7(stmt.expression, aliases);
    if (spec !== null) return [{ spec, node: stmt.expression, decl: null }];
    // `module.exports = require("./impl")`: a whole-module re-export (a NODE_ENV-switched entry once its switch
    // folds) is a module edge too; importers bind through it to the required module's exports.
    const e = stmt.expression;
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken && isModuleExports(e.left)) {
      const rhs = stripRequireCasts7(e.right);
      const reexport = ts.isCallExpression(rhs) ? requireSpecOf7(rhs) : null;
      if (reexport !== null) return [{ spec: reexport, node: rhs, decl: null }];
    }
    return [];
  }
  if (!ts.isVariableStatement(stmt)) return [];
  const out: { spec: string; node: ts.Node; decl: ts.VariableDeclaration | null }[] = [];
  for (const decl of stmt.declarationList.declarations) {
    const spec = decl.initializer !== undefined ? requireSpecOf7(decl.initializer, aliases) : null;
    if (spec !== null) out.push({ spec, node: decl, decl });
  }
  return out;
}

/** The exact `Object.defineProperty(exports|module.exports, "__esModule",
 * { value: true })` interop stamp (shared by preflight and the no-op lowering). */
export function isEsModuleStamp(expr: ts.Expression): boolean {
  if (!ts.isCallExpression(expr) || expr.questionDotToken !== undefined) return false;
  const callee = expr.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) ||
    callee.expression.text !== "Object" ||
    !ts.isIdentifier(callee.name) ||
    callee.name.text !== "defineProperty"
  ) {
    return false;
  }
  if (expr.arguments.length !== 3) return false;
  const [recv, nameArg, desc] = expr.arguments as unknown as [ts.Expression, ts.Expression, ts.Expression];
  const isExports =
    (ts.isIdentifier(recv) && recv.text === "exports") ||
    (ts.isPropertyAccessExpression(recv) &&
      ts.isIdentifier(recv.expression) &&
      recv.expression.text === "module" &&
      ts.isIdentifier(recv.name) &&
      recv.name.text === "exports");
  if (!isExports) return false;
  if (!ts.isStringLiteral(nameArg) || nameArg.text !== "__esModule") return false;
  if (!ts.isObjectLiteralExpression(desc) || desc.properties.length !== 1) return false;
  const p = desc.properties[0]!;
  return (
    ts.isPropertyAssignment(p) &&
    ts.isIdentifier(p.name) &&
    p.name.text === "value" &&
    p.initializer.kind === ts.SyntaxKind.TrueKeyword
  );
}

/** Plain CommonJS prologue writes only publish values; in particular,
 * publishing a hoisted function does not invoke its body. Later runnable
 * statements may call the export or mutate its receiver, and still need
 * the conservative TDZ scan over the whole prefix. */
function pureCjsExport7(program: ts.Program, stmt: ts.Statement): boolean {
  const cjs = cjsExportAssignmentOf(stmt);
  if (cjs === null) return false;
  const sf = stmt.getSourceFile();
  const plainMember = (left: ts.Expression): boolean => {
    if (!ts.isPropertyAccessExpression(left) || left.questionDotToken) return false;
    // A replacement export can have setters or non-writable function
    // properties. Only the wrapper's original object gets this exception.
    if (sf.statements.some((s) => cjsExportAssignmentOf(s)?.kind === "table")) return false;
    if (left.name.text === "__proto__" || left.name.text === "__esModule") return false;
    let receiver = left.expression;
    if (isModuleExportsAccess(receiver)) {
      receiver = receiver.expression;
      return ts.isIdentifier(receiver) && !sourceBinding7(program, receiver);
    }
    return ts.isIdentifier(receiver) && receiver.text === "exports" && !sourceBinding7(program, receiver);
  };
  if (cjs.kind === "member") {
    if (!plainMember(cjs.expr.left)) return false;
  } else {
    const receiver = (cjs.expr.left as ts.PropertyAccessExpression).expression as ts.Identifier;
    if (sourceBinding7(program, receiver)) return false;
  }
  let value = cjs.expr.right;
  // tsc emits chains such as exports.A = exports.B = void 0.
  while (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    if (!plainMember(value.left)) return false;
    value = value.right;
  }
  if (ts.isVoidExpression(value) && ts.isNumericLiteral(value.expression)) return true;
  if (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value) ||
      value.kind === ts.SyntaxKind.TrueKeyword || value.kind === ts.SyntaxKind.FalseKeyword ||
      value.kind === ts.SyntaxKind.NullKeyword) return true;
  if (!ts.isIdentifier(value)) return false;
  if (value.text === "undefined" && !sourceBinding7(program, value)) return true;
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(value);
  // A class is published only after its declaration (before it, the read throws).
  return symbol !== undefined && checker.declarationsOf(symbol).some(
    (decl) => (ts.isFunctionDeclaration(decl) || (ts.isClassDeclaration(decl) && decl.end <= stmt.pos)) && decl.parent === stmt.parent,
  );
}

function sourceBinding7(program: ts.Program, ident: ts.Identifier): boolean {
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(ident);
  return symbol !== undefined && checker.declarationsOf(symbol).some(
    (decl) => !decl.getSourceFile().isDeclarationFile && !ts.isSourceFile(decl),
  );
}

function purePrefixDecl7(decl: ts.VariableDeclaration): boolean {
  const init = decl.initializer;
  return init === undefined || requireSpecOf7(init) !== null ||
    ts.isStringLiteralLike(init) || ts.isNumericLiteral(init) ||
    init.kind === ts.SyntaxKind.TrueKeyword || init.kind === ts.SyntaxKind.FalseKeyword ||
    init.kind === ts.SyntaxKind.NullKeyword;
}

/** True for top-level statements that cannot run user code: directives,
 * empty statements, hoisted declarations, require statements themselves,
 * literal-initialized variables, and CommonJS function-export prologues.
 * A require preceded ONLY by these cannot observe its own bindings early;
 * require cycles are checked separately by the module graph fences. */
function purePrefixStmt7(program: ts.Program, s: ts.Statement): boolean {
  if (ts.isEmptyStatement(s) || ts.isFunctionDeclaration(s)) return true;
  if (ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)) return true; // directive
  if (isRequireStatement7(s)) return true;
  if (isCjsJsFile7(s.getSourceFile(), program)) {
    if (ts.isExpressionStatement(s) && isEsModuleStamp(s.expression)) {
      const call = s.expression as ts.CallExpression;
      const object = (call.expression as ts.PropertyAccessExpression).expression as ts.Identifier;
      let receiver = call.arguments[0]!;
      if (ts.isPropertyAccessExpression(receiver)) receiver = receiver.expression;
      if (!sourceBinding7(program, object) && ts.isIdentifier(receiver) && !sourceBinding7(program, receiver)) return true;
    }
    if (pureCjsExport7(program, s)) return true;
  }
  if (ts.isVariableStatement(s)) {
    return s.declarationList.declarations.every(purePrefixDecl7);
  }
  return false;
}

/** Can code that runs BEFORE the declaration at index `k` reach one of
 * its bindings? Static require aliases and symbol field keys bypass
 * storage reads, so an early use could erase a TDZ error or a var's
 * initial undefined value. Conservative reachability: earlier
 * statements' whole subtrees (arrows and function expressions included)
 * read the binding directly, or reference a hoisted function/class whose
 * body (transitively through other hoisted declarations) reads it — a
 * referenced function value may be invoked immediately by whatever takes
 * it. Asynchronously-scheduled callbacks run after the whole module body,
 * hence after the require: never an early read. Returns the first
 * reachable binding's name, or null when position is provably free.
 * (The CheckerFacade memoizes symbol queries, and 7's client dedupes
 * symbol identity by server handle, so the Map-keyed-by-Symbol discipline
 * carries over from the 5.9.3 original unchanged.) */
export function bindingEarlyUse7(
  program: ts.Program,
  sf: ts.SourceFile,
  k: number,
  decl: ts.VariableDeclaration,
  precedingDecls: readonly ts.VariableDeclaration[],
): string | null {
  const checker = program.getTypeChecker();
  const bound: ts.Identifier[] = [];
  if (ts.isIdentifier(decl.name)) bound.push(decl.name);
  else if (ts.isObjectBindingPattern(decl.name)) {
    for (const el of decl.name.elements) if (el.name !== undefined && ts.isIdentifier(el.name)) bound.push(el.name);
  }
  const bindings = new Map<ts.Symbol, string>();
  for (const id of bound) {
    const sym = checker.getSymbolAtLocation(id);
    if (sym) bindings.set(sym, id.text);
  }
  if (bindings.size === 0) return null;
  const stmts = sf.statements;
  const hoisted = new Map<ts.Symbol, ts.Statement>();
  for (const s of stmts) {
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) {
      const sym = checker.getSymbolAtLocation(s.name);
      if (sym) hoisted.set(sym, s);
    }
  }
  let hit: string | null = null;
  const scanned = new Set<ts.Statement>();
  const work: ts.Statement[] = [];
  const scan = (root: ts.Node): void => {
    // Iterative walk (walkPreorder): a statement's subtree can be
    // pathologically deep (the binderBinaryExpressionStress chains), and
    // this scan must survive it so the nesting fence can answer later.
    ts.walkPreorder(root, (n) => {
      if (ts.isIdentifier(n)) {
        const sym = ts.isShorthandPropertyAssignment(n.parent)
          ? checker.getShorthandAssignmentValueSymbol(n.parent)
          : checker.getSymbolAtLocation(n);
        if (sym) {
          const name = bindings.get(sym);
          if (name !== undefined) {
            hit = name;
            return "stop";
          }
          const target = hoisted.get(sym);
          if (target && !scanned.has(target)) {
            scanned.add(target);
            work.push(target);
          }
        }
      }
      return undefined;
    });
  };
  // A class declaration runs, as it is defined, only its heritage, its decorators, its computed member names, its
  // static field initializers and its static blocks: its methods and instance fields run when something reaches the
  // class, which then scans it whole (a reference pushes it to `work`).
  const definitionParts = (c: ts.ClassDeclaration): ts.Node[] => {
    const parts: ts.Node[] = [...(c.heritageClauses ?? []), ...(c.modifiers ?? []).filter((m) => m.kind === ts.SyntaxKind.Decorator)];
    for (const m of c.members) {
      parts.push(...(m.modifiers ?? []).filter((mod) => mod.kind === ts.SyntaxKind.Decorator));
      if (m.name !== undefined && ts.isComputedPropertyName(m.name)) parts.push(m.name);
      const isStatic = (ts.getModifiers(m) ?? []).some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword);
      if (ts.isClassStaticBlockDeclaration(m)) parts.push(m);
      else if (isStatic && ts.isPropertyDeclaration(m) && m.initializer !== undefined) parts.push(m.initializer);
    }
    return parts;
  };
  // Publishing a hoisted function or an earlier class (`module.exports = Range`) runs neither; only code that later
  // calls the export reaches its body, and in this file's own prefix that code names `module`, `exports` or `this`
  // (a cycle through another module's require is the module graph's fence). Without such a reader, the publishing
  // statement is no root.
  const prefix = stmts.slice(0, k);
  const readsExports = (n: ts.Node): boolean => {
    let found = false;
    ts.walkPreorder(n, (x) => {
      if (x.kind === ts.SyntaxKind.ThisKeyword || (ts.isIdentifier(x) && (x.text === "module" || x.text === "exports") && !sourceBinding7(program, x))) {
        found = true;
        return "stop";
      }
      return undefined;
    });
    return found;
  };
  const publishing = prefix.filter((stmt) => pureCjsExport7(program, stmt));
  const skipPublishing = publishing.length > 0 &&
    [...prefix.filter((stmt) => !publishing.includes(stmt) && !ts.isFunctionDeclaration(stmt) && !isRequireStatement7(stmt)), ...precedingDecls]
      .flatMap((stmt) => ts.isClassDeclaration(stmt) ? definitionParts(stmt) : [stmt]).every((n) => !readsExports(n));
  // These are the exact roots the TDZ analysis scans eagerly. Their files
  // are phase-managed already, so warm their deferred identifiers as one
  // symbol-only batch instead of paying one IPC query per occurrence.
  const roots = [
    ...prefix.filter((stmt) => !ts.isFunctionDeclaration(stmt) && !(skipPublishing && publishing.includes(stmt))).flatMap((stmt) => ts.isClassDeclaration(stmt) ? definitionParts(stmt) : [stmt]),
    ...precedingDecls,
  ];
  checker.prefetchSymbolRoots(roots);
  for (const root of roots) {
    if (hit !== null) break;
    scan(root);
  }
  while (hit === null && work.length > 0) {
    // A scanned reference can make a hoisted declaration's body reachable
    // to this analysis. Batch every currently discovered root before
    // retaining the historical LIFO traversal order.
    checker.prefetchSymbolRoots(work);
    scan(work.pop()!);
  }
  return hit;
}

/** Bare `require("...")` EXPRESSION STATEMENTS anywhere below the top
 * level of a file — inside top-level ifs/blocks/loops and inside function
 * bodies (the lazy-require idiom). No bindings, pure side-effect loads. */
function nestedBareRequiresOf7(sf: ts.SourceFile, aliases?: ReadonlySet<string>): ts.CallExpression[] {
  const out: ts.CallExpression[] = [];
  // Iterative walk (walkPreorder): this sweep sees every JS file whole,
  // including pathologically deep expression chains that must live to be
  // fenced by name, not crash a recursive visit.
  ts.walkPreorder(sf, (n) => {
    if (
      ts.isExpressionStatement(n) &&
      !ts.isSourceFile(n.parent) &&
      ts.isCallExpression(n.expression) &&
      requireSpecOf7(n.expression, aliases) !== null
    ) {
      out.push(n.expression);
    }
  });
  return out;
}

type RequireCallBindingKind7 = "ambient" | "createRequire" | "source";

function stripRequireCasts7(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (
    ts.isParenthesizedExpression(cur) ||
    ts.isAsExpression(cur) ||
    ts.isTypeAssertion(cur) ||
    ts.isNonNullExpression(cur)
  ) {
    cur = cur.expression;
  }
  return cur;
}

/** The supported-builtin provenance of an imported identifier, narrowed to
 * the one member this preflight distinction needs. Mirrors the lowering's
 * builtinImportOf alias handling so a re-export facade remains supported. */
function isCreateRequireImport7(program: ts.Program, ident: ts.Identifier): boolean {
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(ident);
  const decl = symbol ? checker.declarationsOf(symbol)[0] : undefined;
  if (decl === undefined || !ts.isImportSpecifier(decl)) return false;
  const importDecl = decl.parent?.parent?.parent;
  if (ts.isImportDeclaration(importDecl) && ts.isStringLiteral(importDecl.moduleSpecifier)) {
    const module = canonicalBuiltinModule(importDecl.moduleSpecifier.text);
    const member = decl.propertyName?.text ?? decl.name.text;
    if (module === "module" && member === "createRequire") return true;
  }
  if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
    const target = checker.getAliasedSymbol(symbol);
    const targetDecl = checker.declarationsOf(target)[0];
    if (targetDecl !== undefined && targetDecl.getSourceFile().isDeclarationFile) {
      for (let p: ts.Node | undefined = targetDecl.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
        if (ts.isModuleDeclaration(p) && ts.isStringLiteral(p.name)) {
          return canonicalBuiltinModule(p.name.text) === "module" && target.name === "createRequire";
        }
      }
    }
  }
  return false;
}

/** True only for createRequire bindings the lowering can erase. Mutable
 * declaration syntax needs a whole-file proof: no writes or escapes, and
 * no code before initialization can reach the binding. */
export function isCreateRequireBinding7(program: ts.Program, callee: ts.Identifier): boolean {
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(callee);
  const decl = symbol
    ? checker.declarationsOf(symbol).find((d): d is ts.VariableDeclaration => ts.isVariableDeclaration(d))
    : undefined;
  if (
    decl === undefined ||
    decl.initializer === undefined ||
    !ts.isVariableDeclarationList(decl.parent)
  ) {
    return false;
  }
  return isCreateRequireBaseCall7(program, decl.initializer) && (
    (decl.parent.flags & ts.NodeFlags.Const) !== 0 ||
    stableCreateRequireBindingReason7(program, decl) === null
  );
}

/** Only literal calls and literal resolution queries can erase the loader
 * value. In particular, assignments, exported aliases, shorthand properties,
 * optional calls, and passing the loader to user code cannot pass this test. */
function staticCreateRequireUse7(expr: ts.Expression): boolean {
  let use: ts.Node = expr;
  while (ts.isParenthesizedExpression(use.parent)) use = use.parent;
  if (ts.isPropertyAccessExpression(use.parent) && use.parent.expression === use && use.parent.name.text === "resolve" && !use.parent.questionDotToken) {
    use = use.parent;
    if (ts.isPropertyAccessExpression(use.parent) && use.parent.expression === use && use.parent.name.text === "paths" && !use.parent.questionDotToken) use = use.parent;
  }
  const call = use.parent;
  return ts.isCallExpression(call) && call.expression === use && !call.questionDotToken &&
    call.arguments.length === 1 && ts.isStringLiteralLike(call.arguments[0]!);
}

function stableCreateRequireBindingReason7(program: ts.Program, decl: ts.VariableDeclaration): string | null {
  const cache = program.analysis.createRequireReasons;
  if (cache.has(decl)) return cache.get(decl)!;
  const check = (): string | null => {
    const stmt = decl.parent?.parent;
    if (!ts.isIdentifier(decl.name) || !ts.isVariableStatement(stmt) || !ts.isSourceFile(stmt.parent)) {
      return "its mutable createRequire binding is outside the module's top level";
    }
    const checker = program.getTypeChecker();
    const symbol = checker.getSymbolAtLocation(decl.name);
    if (!symbol || checker.declarationsOf(symbol).length !== 1) return "its createRequire binding is redeclared";
    if ((ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Export) !== 0) return "its createRequire result escapes through an exported binding";
    const sf = decl.getSourceFile();
    const refs = identifierOccurrences7(sf, decl.name.text);
    checker.prefetchSymbolNodesExact(refs);
    for (const ref of refs) {
      if (ref === decl.name || inTypePosition7(ref)) continue;
      let target = ts.isShorthandPropertyAssignment(ref.parent)
        ? checker.getShorthandAssignmentValueSymbol(ref.parent)
        : checker.getSymbolAtLocation(ref);
      if (target && (target.flags & ts.SymbolFlags.Alias) !== 0) target = checker.getAliasedSymbol(target);
      if (target === symbol && !staticCreateRequireUse7(ref)) {
        return "its createRequire binding is reassigned, escapes, or uses a computed specifier";
      }
    }
    const preceding = stmt.declarationList.declarations.slice(0, stmt.declarationList.declarations.indexOf(decl));
    if (bindingEarlyUse7(program, sf, sf.statements.indexOf(stmt), decl, preceding) !== null) {
      return "its createRequire binding can be used before initialization";
    }
    return null;
  };
  const reason = check();
  cache.set(decl, reason);
  return reason;
}

function isCreateRequireBaseCall7(program: ts.Program, expr: ts.Expression): boolean {
  const init = stripRequireCasts7(expr);
  if (
    !ts.isCallExpression(init) ||
    init.questionDotToken !== undefined ||
    !ts.isIdentifier(init.expression) ||
    !isCreateRequireImport7(program, init.expression) ||
    init.arguments.length !== 1
  ) {
    return false;
  }
  const base = stripRequireCasts7(init.arguments[0]!);
  if (ts.isIdentifier(base) && base.text === "__filename") return !sourceBinding7(program, base);
  return (
    ts.isPropertyAccessExpression(base) &&
    base.questionDotToken === undefined &&
    ts.isMetaProperty(base.expression) &&
    base.expression.keywordToken === ts.SyntaxKind.ImportKeyword &&
    (base.name.text === "url" || base.name.text === "filename")
  );
}

/** A node:module import alone does not require an engine. Retain npm
 * fallback for require indirection the lowering cannot erase, while
 * admitting literal calls through the same stable/inline shapes as program
 * code. Inspect symbols, not names: nested shadows are unrelated bindings. */
function npmStaticModuleImportReason7(program: ts.Program, stmt: ts.ImportDeclaration): string | null {
  const clause = stmt.importClause;
  if (!clause) return null;
  const bindings = clause.namedBindings;
  if (clause.name || (bindings && !ts.isNamedImports(bindings))) {
    return "its node:module namespace or default import has no static createRequire usage proof";
  }
  if (!bindings || !ts.isNamedImports(bindings)) return null;
  const checker = program.getTypeChecker();
  const sf = stmt.getSourceFile();
  for (const specifier of bindings.elements) {
    if ((specifier.propertyName?.text ?? specifier.name.text) !== "createRequire") continue;
    const imported = checker.getSymbolAtLocation(specifier.name);
    if (!imported) return "its createRequire import could not be resolved";
    checker.prefetchSymbolNodesExact(identifierOccurrences7(sf, specifier.name.text));
    let reason: string | null = null;
    const checkUse = (expr: ts.Expression): void => {
      if (!staticCreateRequireUse7(expr)) {
        reason = "its createRequire result escapes or is used with a computed specifier (static requires need literal specifiers)";
      }
    };
    ts.walkPreorder(sf, (node) => {
      if (reason || !ts.isIdentifier(node) || node.text !== specifier.name.text || node === specifier.name || checker.getSymbolAtLocation(node) !== imported) return;
      const call = node.parent;
      if (!ts.isCallExpression(call) || call.expression !== node || !isCreateRequireBaseCall7(program, call)) {
        reason = "its createRequire import is used outside a supported call based on the current file";
        return;
      }
      const decl = call.parent;
      if (ts.isVariableDeclaration(decl) && decl.initializer === call && ts.isIdentifier(decl.name)) {
        if ((ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Export) !== 0) {
          reason = "its createRequire result escapes through an exported binding";
          return;
        }
        if (!isCreateRequireBinding7(program, decl.name)) {
          reason = stableCreateRequireBindingReason7(program, decl);
          return;
        }
        const sym = checker.getSymbolAtLocation(decl.name);
        const name = decl.name.text;
        checker.prefetchSymbolNodesExact(identifierOccurrences7(sf, name));
        ts.walkPreorder(sf, (ref) => {
          if (ts.isIdentifier(ref) && ref.text === name && ref !== decl.name && checker.getSymbolAtLocation(ref) === sym) checkUse(ref);
        });
      } else {
        checkUse(call);
      }
    });
    if (reason) return reason;
  }
  return null;
}

/** Classifies a require-shaped call as Node's ambient CommonJS global, the
 * one supported createRequire source binding, or another source binding.
 * The scanners still collect createRequire calls because they carry static
 * module edges; other source bindings get a pointed fence before lowering
 * can mistake them for module syntax. */
function requireCallBindingKind7(program: ts.Program, node: ts.Node): RequireCallBindingKind7 {
  const raw = ts.isVariableDeclaration(node) ? node.initializer : node;
  const call = raw && ts.isExpression(raw) ? stripRequireCasts7(raw) : raw;
  if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return "ambient";
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(call.expression);
  if (symbol === undefined) return "ambient";
  const decls = checker.declarationsOf(symbol);
  if (decls.length === 0 || decls.every((d) => d.getSourceFile().isDeclarationFile)) return "ambient";
  return isCreateRequireBinding7(program, call.expression) ? "createRequire" : "source";
}

function esmRequireFeature7(kind: Exclude<RequireCallBindingKind7, "createRequire">): string {
  return kind === "ambient"
    ? "require() in an ES module (Node throws ReferenceError — use import)"
    : "calls through a source binding named 'require' (this spelling is reserved for CommonJS/createRequire module edges — rename the binding)";
}

const CJS_WRAPPER_NAMES = new Set(["require", "module", "exports", "__dirname", "__filename"]);

function bindingDeclaresCjsWrapper7(name: ts.BindingName): ts.Identifier | null {
  if (ts.isIdentifier(name)) return CJS_WRAPPER_NAMES.has(name.text) ? name : null;
  for (const el of name.elements) {
    if (el.name === undefined) continue;
    const hit = bindingDeclaresCjsWrapper7(el.name);
    if (hit !== null) return hit;
  }
  return null;
}

function insideFunctionLike7(node: ts.Node): boolean {
  for (let p = node.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
    if (ts.isFunctionLike(p)) return true;
  }
  return false;
}

/** The first syntax marker Node's ambiguous-file detector recognizes. This
 * cannot use ts.isExternalModule: moduleDetection=force deliberately gives
 * EVERY executable file module-local checker scope, including CommonJS.
 * Runtime classification remains Node's own narrower question: value-level
 * import/export forms, import.meta, top-level await/for-await, or a top-level
 * lexical declaration that would redeclare a CommonJS wrapper binding. */
function nodeEsmSyntaxMarker7(sf: ts.SourceFile): ts.Node | null {
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && !erasedTypeOnlyImport(stmt)) return stmt;
    if (
      ts.isExportDeclaration(stmt) &&
      !stmt.isTypeOnly &&
      !erasedTypeOnlyReexport(stmt)
    ) {
      return stmt;
    }
    if (ts.isExportAssignment(stmt)) return stmt;
    if (
      ts.canHaveModifiers(stmt) &&
      ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true
    ) {
      return stmt;
    }
    if (
      ts.isVariableStatement(stmt) &&
      (stmt.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) !== 0
    ) {
      for (const decl of stmt.declarationList.declarations) {
        const hit = bindingDeclaresCjsWrapper7(decl.name);
        if (hit !== null) return hit;
      }
    }
    if (ts.isClassDeclaration(stmt) && stmt.name !== undefined && CJS_WRAPPER_NAMES.has(stmt.name.text)) {
      return stmt.name;
    }
  }

  let found: ts.Node | null = null;
  ts.walkPreorder(sf, (node) => {
    if (
      ts.isMetaProperty(node) &&
      node.keywordToken === ts.SyntaxKind.ImportKeyword
    ) {
      found = node;
      return "stop";
    }
    // Only await syntax needs an ancestor walk. Doing this for every node
    // makes a deeply nested expression take quadratic time to classify.
    if (
      (ts.isAwaitExpression(node) ||
        (ts.isForOfStatement(node) && node.awaitModifier !== undefined)) &&
      !insideFunctionLike7(node)
    ) {
      found = node;
      return "stop";
    }
    return undefined;
  });
  return found;
}

/** True when Node would treat this file as an ES MODULE (never defining
 * require/__dirname there): fixed extensions first, then an explicit
 * nearest-package type, then Node's syntax markers for ambiguous .js/.ts
 * files. TypeScript's external-module bit is forced for checker scoping and
 * therefore intentionally plays no part in this runtime decision. */
function isNodeEsmFile7(sf: ts.SourceFile, program?: ts.Program): boolean {
  const cached = program?.analysis.nodeEsmFiles.get(sf);
  if (cached !== undefined) return cached;
  let result: boolean;
  if (sf.fileName.endsWith(".cjs") || sf.fileName.endsWith(".cts")) {
    result = false;
  } else if (sf.fileName.endsWith(".mjs") || sf.fileName.endsWith(".mts")) {
    result = true;
  } else {
    const packageType = nearestPackageType(sf.fileName);
    result = packageType === "module"
      ? true
      : packageType === "commonjs"
        ? false
        : nodeEsmSyntaxMarker7(sf) !== null;
  }
  program?.analysis.nodeEsmFiles.set(sf, result);
  return result;
}

/** Whether Node runs a source file as an ES module, isNodeEsmFile7's question asked by path, before any program exists
 * (project-gen's scaffold loads a CommonJS preload through a require and an ES module through import()). */
export function nodeRunsAsEsm(fileName: string): boolean {
  if (fileName.endsWith(".cjs") || fileName.endsWith(".cts")) return false;
  if (fileName.endsWith(".mjs") || fileName.endsWith(".mts")) return true;
  const packageType = nearestPackageType(fileName);
  if (packageType !== null) return packageType === "module";
  const kind = fileName.endsWith(".tsx") ? "tsx" : fileName.endsWith(".ts") ? "ts" : fileName.endsWith(".jsx") ? "jsx" : "js";
  return nodeEsmSyntaxMarker7(parseSourceFile(fileName, browserRead(fileName, "utf8"), kind) as unknown as ts.SourceFile) !== null;
}

/** A JavaScript source file Node treats as CommonJS (not an ES module):
 * ESM namespace/default machinery must not claim it — its export surface
 * is module.exports, read through the CJS interop paths and their own
 * fences. */
function isCjsJsFile7(sf: ts.SourceFile, program?: ts.Program): boolean {
  return isJsSourceFileName(sf.fileName) && !isNodeEsmFile7(sf, program);
}

/** The exported spelling of isCjsJsFile7 (the lowering's gate for
 * module.exports surfaces — `ts.isExternalModule` is NOT the CJS test:
 * tsgo marks CJS files with export assignments as external modules). */
export function isCjsJsFile(sf: ts.SourceFile, program?: ts.Program): boolean {
  return isCjsJsFile7(sf, program);
}

/** The self-import TDZ fences: for `import { x } from "<self>"` (default
 * and namespace forms included), any TOP-LEVEL reference lexically above
 * the aliased declaration observes Node's temporal dead zone — the direct
 * spelling of the same read is tsc's own TS2448, which the import
 * indirection dodges, so preflight restores the bar with SC1030. Function
 * aliases hoist (initialized at link — readable anywhere); references
 * inside function-like bodies follow the direct spelling's existing
 * policy (tsc accepts those too) and are not fenced here. Namespace
 * bindings fence per MEMBER access (`self.x` above x's declaration);
 * the bare namespace binding itself is never TDZ. */
function selfImportTdzFences7(
  program: ts.Program,
  sf: ts.SourceFile,
  clause: ts.ImportClause,
  diags: ScrDiagnostic[],
): void {
  const checker = program.getTypeChecker();
  const insideFunction = (node: ts.Node): boolean => {
    for (let p = node.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
      if (ts.isFunctionLike(p)) return true;
    }
    return false;
  };
  // The aliased declaration's TDZ horizon: the position after which reads
  // are initialized. Hoisted functions have none.
  const tdzEndOf = (aliased: ts.Symbol): number | null => {
    const d = checker.valueDeclarationOf(aliased) ?? checker.declarationsOf(aliased)[0];
    if (d === undefined || d.getSourceFile() !== sf) return null;
    if (ts.isFunctionDeclaration(d)) return null;
    return d.getEnd();
  };
  const fence = (ref: ts.Identifier, name: string): void => {
    diags.push(
      unsupportedDiag(
        "SC1030",
        { file: sf.fileName, start: ref.getStart(sf), end: ref.getEnd() },
        `the self-import binding '${name}' read above its declaration (the import aliases this module's OWN binding — Node initializes it when the declaration executes, so this read throws ReferenceError; move the read below the declaration)`,
      ),
    );
  };
  const checkNamed = (bindingName: ts.Identifier): void => {
    const sym = checker.getSymbolAtLocation(bindingName);
    if (sym === undefined || !(sym.flags & ts.SymbolFlags.Alias)) return;
    checker.prefetchSymbolNodesExact(identifierOccurrences7(sf, bindingName.text));
    const end = tdzEndOf(checker.getAliasedSymbol(sym));
    if (end === null) return;
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        node !== bindingName &&
        node.text === bindingName.text &&
        node.getStart(sf) < end &&
        !insideFunction(node) &&
        checker.getSymbolAtLocation(node) === sym
      ) {
        fence(node, bindingName.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  };
  if (clause.name !== undefined) checkNamed(clause.name);
  if (clause.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings)) {
    for (const el of clause.namedBindings.elements) {
      if (!el.isTypeOnly) checkNamed(el.name);
    }
  }
  if (clause.namedBindings !== undefined && ts.isNamespaceImport(clause.namedBindings)) {
    const nsName = clause.namedBindings.name;
    const nsSym = checker.getSymbolAtLocation(nsName);
    if (nsSym === undefined) return;
    checker.prefetchSymbolNodesExact(identifierOccurrences7(sf, nsName.text));
    const visit = (node: ts.Node): void => {
      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === nsName.text &&
        ts.isIdentifier(node.name) &&
        !insideFunction(node) &&
        checker.getSymbolAtLocation(node.expression) === nsSym
      ) {
        const memberSym = checker.getSymbolAtLocation(node.name);
        if (memberSym !== undefined) {
          const end = tdzEndOf(memberSym);
          if (end !== null && node.getStart(sf) < end) fence(node.expression, `${nsName.text}.${node.name.text}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

/** True when every reference to the namespace-import binding `nsName`
 * (outside its own declaration) is exactly a bare expression statement's
 * expression — the shape whose lowering is Node's no-op. A self-import's
 * references all live in the importing file, so one file-local scan
 * answers completely. */
function nsBindingUsesAreBareStatements7(
  program: ts.Program,
  sf: ts.SourceFile,
  nsName: ts.Identifier,
): boolean {
  const checker = program.getTypeChecker();
  const bindingSym = checker.getSymbolAtLocation(nsName);
  if (bindingSym === undefined) return false;
  checker.prefetchSymbolNodesExact(identifierOccurrences7(sf, nsName.text));
  let bareOnly = true;
  const visit = (node: ts.Node): void => {
    if (!bareOnly) return;
    if (
      ts.isIdentifier(node) &&
      node !== nsName &&
      node.text === nsName.text &&
      checker.getSymbolAtLocation(node) === bindingSym
    ) {
      if (!(node.parent !== undefined && ts.isExpressionStatement(node.parent) && node.parent.expression === node)) {
        bareOnly = false;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return bareOnly;
}

/* ── cycle admission ─────────────────────────────────────────────────────
 * Node runs legal ESM cycles all over the ecosystem: the revisited module
 * is a cache hit, and the only hazard is an access to a binding before its
 * declaration executed (TDZ ReferenceError for let/const/class, a stale
 * `undefined` for var). ES-module cycles are admitted: the guarded %init
 * calls reproduce Node's evaluation order, and lowering/module-tdz.ts finds
 * the bindings an init window can reach early, which keep initialization
 * flags (checked accesses throw Node's ReferenceError) or undefined-armed
 * var storage. A cycle through a CommonJS module keeps the SC1016 fence: a
 * require() hands over partial exports mid-body. */

/** A module edge, carrying what cycle admission needs when it turns out
 * to close one. `stmt` is the importing/re-exporting statement; absent
 * for require() edges, which are never admitted (their CJS home fails the
 * cluster check anyway). */
export interface CycleEdge {
  dep: ts.SourceFile;
  stmt?: ts.ImportDeclaration | ts.ExportDeclaration;
}

/** True for identifiers in pure TYPE positions (annotations, `typeof`
 * queries, interface/alias bodies) — erased at runtime, never a read. A
 * CLASS `extends` heritage expression is the one TypeNode-shaped position
 * that IS a runtime read. */
function inTypePosition7(node: ts.Node): boolean {
  for (let p: ts.Node | undefined = node.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
    if (ts.isTypeNode(p)) {
      const heritage = p.parent;
      const isClassExtends =
        p.kind === ts.SyntaxKind.ExpressionWithTypeArguments &&
        heritage !== undefined &&
        ts.isHeritageClause(heritage) &&
        heritage.token === ts.SyntaxKind.ExtendsKeyword &&
        (ts.isClassDeclaration(heritage.parent) || ts.isClassExpression(heritage.parent));
      if (!isClassExtends) return true;
    }
    if (ts.isTypeAliasDeclaration(p) || ts.isInterfaceDeclaration(p)) return true;
  }
  return false;
}

/** Identifier occurrences a binding-identity preflight scan will query.
 * Gathered without checker traffic so managed deferred bodies can be
 * warmed in one exact symbol batch before the semantic walk. */
function identifierOccurrences7(root: ts.Node, text: string): ts.Identifier[] {
  const out: ts.Identifier[] = [];
  ts.walkPreorder(root, (node) => {
    if (ts.isIdentifier(node) && node.text === text) out.push(node);
    return undefined;
  });
  return out;
}

/** The cycle admission engine over one import graph, shared by
 * preflight's static-module walk and the --dynamic subgraph walk
 * (appendDynamicImportModules). Given a BACK edge (importer → e.dep with
 * e.dep already mid-initialization in a depth-first walk), answers null
 * to ADMIT the cycle — the guarded %init calls reproduce Node's cache-hit
 * order, and module-tdz.ts models the early accesses — or the
 * human-readable reason it keeps the SC1016 fence: the cycle runs through
 * a require() edge or a CommonJS module (the cycle admission block above).
 * A closing statement that binds nothing, or only namespace objects whose
 * every use is a bare expression statement, is admitted without looking at
 * its cluster. Tarjan SCCs (lazy, rooted at each queried importer) and
 * cluster verdicts are memoized across calls, so `edgesOf` must answer the
 * same edges for the same file every time. */
export function makeCycleAdmission(
  program: ts.Program,
  edgesOf: (sf: ts.SourceFile) => readonly CycleEdge[],
): (importer: ts.SourceFile, e: CycleEdge) => string | null {
  // Tarjan over the same edges the order walk uses (self-edges skipped —
  // Node's self-reference rule makes those benign before admission is
  // ever asked). State persists across lazily-added roots: a later
  // strongconnect over an unvisited root composes with earlier runs
  // exactly like the classic all-roots loop.
  const sccOf = new Map<ts.SourceFile, ts.SourceFile[]>();
  const index = new Map<ts.SourceFile, number>();
  const low = new Map<ts.SourceFile, number>();
  const onStack = new Set<ts.SourceFile>();
  const tstack: ts.SourceFile[] = [];
  let next = 0;
  const strongconnect = (v: ts.SourceFile): void => {
    index.set(v, next);
    low.set(v, next);
    next++;
    tstack.push(v);
    onStack.add(v);
    for (const e of edgesOf(v)) {
      const w = e.dep;
      if (w === v) continue;
      if (!index.has(w)) {
        strongconnect(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp: ts.SourceFile[] = [];
      for (;;) {
        const w = tstack.pop()!;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      for (const w of comp) sccOf.set(w, comp);
    }
  };
  // Cluster verdict memo (keyed by the component array identity): the
  // reason the cluster's cycles stay fenced, or null when its every
  // member passes the inert-top-level bar.
  const sccVerdict = new Map<ts.SourceFile[], string | null>();
  return (importer: ts.SourceFile, e: CycleEdge): string | null => {
    if (e.stmt === undefined) return "the cycle closes through a require() edge";
    // Cheap per-edge admission: nothing readable binds through the edge.
    if (ts.isImportDeclaration(e.stmt)) {
      const clause = e.stmt.importClause;
      if (
        clause === undefined ||
        (clause.name === undefined &&
          (clause.namedBindings === undefined ||
            (ts.isNamespaceImport(clause.namedBindings) &&
              nsBindingUsesAreBareStatements7(program, importer, clause.namedBindings.name))))
      ) {
        return null;
      }
    }
    if (!index.has(importer)) strongconnect(importer);
    const comp = sccOf.get(e.dep);
    if (comp === undefined || comp.length < 2 || !comp.includes(importer)) {
      return "the cycle's module cluster could not be analyzed";
    }
    if (!sccVerdict.has(comp)) {
      let reason: string | null = null;
      for (const m of comp) {
        if (isCjsJsFile7(m, program)) {
          reason = `${m.fileName} is a CommonJS module — admission covers ES-module cycles only`;
          break;
        }
        // Init-time code and early reads inside an ES-module cycle are modeled, not fenced: the guarded %init calls reproduce
        // Node's evaluation order and module-tdz.ts flags the bindings an init window can reach early (checked accesses throw
        // Node's ReferenceError; what has no checked form is refused there).
      }
      sccVerdict.set(comp, reason);
    }
    const clusterReason = sccVerdict.get(comp);
    if (clusterReason === undefined) throw new Error("missing module-cycle verdict");
    if (clusterReason !== null) return clusterReason;
    return null;
  };
}

/** Resolves an import specifier from `from` to a source file of the
 * program, or null (unresolvable / outside the program). Exported (as
 * resolveImport) for the lowering: CommonJS require statements lower to
 * guarded %init calls of exactly the module preflight resolved here. */
function resolveImport7(program: ts.Program, from: ts.SourceFile, specifier: string, resolutionKind: "import" | "require" = "import"): ts.SourceFile | null {
  // Browser target: host modules (the page's JavaScript) never resolve to program files.
  if (isHostModule(specifier)) return null;
  const resolved = resolveProjectModule(from.fileName, specifier);
  if (resolved !== null) return program.getSourceFile(resolved) ?? null;
  const npm = resolveNpmImport7(from.fileName, specifier, resolutionKind);
  return npm && isNpmStaticPackage(npm.packageName)
    ? npmStaticProgramDep(program, npm.packageName, npm.typesFile) : null;
}

/** An import that resolves into node_modules: the package's shipped .d.ts
 * is the type surface, and the package's shipped JS runs in the dynamic
 * island under --dynamic. Resolution rides the own resolver (resolve.ts).
 * Null for relative and node: specifiers, and for anything that doesn't
 * resolve into node_modules. */
function resolveNpmImport7(
  fromFileName: string,
  specifier: string,
  resolutionKind: "import" | "require" = "import",
): { packageName: string; version?: string; typesFile: string } | null {
  if (isRelativeSpecifier(specifier) || specifier.startsWith("node:")) {
    return null;
  }
  // --provenance-sources: a registered specifier is NOT an npm import —
  // its attested source compiles as program modules (resolveProjectModule
  // answers the entry), so no island embed and no .d.ts type surface.
  if (provenanceEntryFor(specifier) !== null) return null;
  const resolved = resolveBareModule(fromFileName, specifier, undefined, resolutionKind);
  if (!resolved) return null;
  if (!isNodeModulesPath(resolved.typesFile)) {
    // A workspace-linked package (the node_modules entry is a symlink into
    // the project — every monorepo tool's internal-package install): Node
    // resolves and runs it exactly like any installed package, so it IS an
    // npm import; the realpath'd answer escaping node_modules must not
    // refuse the edge. Registered so path-keyed package attribution
    // (workspace-registry.ts) recognizes the package's real files. Anything else
    // whose answer left node_modules stays refused.
    if (resolved.workspaceDir === undefined) return null;
    registerWorkspacePackage(resolved.packageName, resolved.workspaceDir);
  }
  return {
    packageName: resolved.packageName,
    ...(resolved.version !== undefined ? { version: resolved.version } : {}),
    typesFile: resolved.typesFile,
  };
}

function locOf7(node: ts.Node): { file: string; start: number; end: number } {
  const sf = node.getSourceFile();
  return { file: sf.fileName, start: node.getStart(sf), end: node.getEnd() };
}

/** The PROGRAM source file an opted-in --npm-static package's resolved
 * entry maps to, or null with the package marked an offender (resolution
 * still answering declarations, or the file missing from the type-checked
 * program — a path-identity mismatch between the two resolvers). */
function npmStaticProgramDep(
  program: ts.Program,
  packageName: string,
  resolvedFile: string,
): ts.SourceFile | null {
  // (A package that ships its TypeScript sources resolves to a source file, never a declaration: that file compiles.)
  const tsSource = /\.(?:ts|tsx|mts|cts)$/.test(resolvedFile) && !/\.d\.[mc]?ts$/.test(resolvedFile);
  if (!isJsSourceFileName(resolvedFile) && !tsSource) {
    reportNpmStaticOffender(
      packageName,
      `its import resolves to '${resolvedFile}', not to runtime JavaScript`,
    );
    return null;
  }
  let dep = program.getSourceFile(resolvedFile) ?? null;
  if (dep === null) {
    // A workspace-linked package shipping its .ts SOURCE beside the
    // compiled .js: the checker's resolution preferred the source (it
    // outranks the sibling .js under bundler resolution), so the program
    // holds the .ts twin at the same stem — the same module, in its
    // richer spelling.
    for (const ext of [".ts", ".tsx", ".mts", ".cts"]) {
      dep = program.getSourceFile(resolvedFile.replace(/\.(js|mjs|cjs)$/, ext)) ?? null;
      if (dep !== null) break;
    }
  }
  if (dep === null) {
    reportNpmStaticOffender(
      packageName,
      `its entry '${resolvedFile}' did not join the type-checked program`,
    );
    return null;
  }
  return dep;
}

/** `const process = require('node:process')` (identifier binding) and the
 * bare side-effect `require('node:process')`: Node's process module IS
 * the global process object, so the binding is a stdlib-global alias
 * (surfaces.ts registers it; reads lower through the process surface) and
 * the bare load is a no-op. These forms are exempt from the SC1010
 * builtin fence; every other shape (destructuring, subpath) keeps it. */
function processModuleAliasRequire7(spec: string, decl: ts.VariableDeclaration | null): boolean {
  if (spec !== "process" && spec !== "node:process") return false;
  return decl === null || ts.isIdentifier(decl.name);
}

/** `import process from 'node:process'`: the ESM spelling of the same
 * global-object alias as processModuleAliasRequire7. Keep this exemption
 * deliberately narrow: named and namespace imports need a represented
 * module namespace, while the default binding is exactly globalThis.process. */
function processModuleAliasImport7(spec: string, stmt: ts.ImportDeclaration): boolean {
  if (spec !== "process" && spec !== "node:process") return false;
  const clause = stmt.importClause;
  return clause !== undefined && clause.name !== undefined && clause.namedBindings === undefined;
}

/** The whole TS7-lane lifecycle for one entry: spawn (or share) a tsgo
 * host, build the lowering-world program, run preflight, and release its
 * snapshot. The caller owns the supplied host and can reuse or close it. */
export function checkPreflightTs7(
  entryPath: string,
  host: ts.Ts7Host,
): { diags: ScrDiagnostic[]; moduleOrder: string[] } {
  const load = loadProgram7(host, resolve(entryPath));
  try {
    const { diags, moduleOrder } = preflight7(load);
    return { diags, moduleOrder: moduleOrder.map((sf) => sf.fileName) };
  } finally {
    load.disposeAll();
  }
}

function preflight7(load: LoadResult): {
  diags: ScrDiagnostic[];
  moduleOrder: ts.SourceFile[];
  startupCrash: StartupCrash | null;
} {
  const { program, entry } = load;
  const diags: ScrDiagnostic[] = [...load.configDiags];

  // An explicit entry can itself live in an installed package. Its own
  // source files are program code, including relative barrels and sibling
  // modules; their location must not silently erase the module graph.
  // Match the full installed directory, not just the package name, and
  // exclude nested installations so dependencies keep their npm policy.
  const entryPackageFile = entryPackageFilePredicate(entry.fileName);

  // Workspace-linked packages register BEFORE the tsc gate. Their files
  // live at realpaths OUTSIDE node_modules (the monorepo-tool symlink
  // shape), so nothing path-shaped marks them as npm surface — yet their
  // shipped JS is the identical foreign-tsconfig story as node_modules JS
  // (the island executes it under --dynamic; the author's own build
  // checked it, the program's author cannot fix it). The lazy
  // registration inside the import-fence walk below runs AFTER errorsOf,
  // too late for the gate, so one pass over the program's import edges
  // registers them up front: every bare specifier any program file loads —
  // import/export declarations, dynamic import("literal") (tsgo chases
  // those into the program too; a CLI reaches its workspace sibling exactly
  // that way), require("literal") — resolved with the own resolver,
  // workspace answers recorded.
  {
    const supportedBuiltins = new Set<string>(SUPPORTED_NODE_MODULES);
    const probed = new Set<string>();
    const probe = (fromFile: string, spec: string): void => {
      if (
        isRelativeSpecifier(spec) ||
        spec.startsWith("#") ||
        spec.startsWith("node:") ||
        supportedBuiltins.has(spec)
      ) {
        return;
      }
      const key = `${dirname(fromFile)} ${spec}`;
      if (probed.has(key)) return;
      probed.add(key);
      const r = resolveBareModule(fromFile, spec);
      if (r !== null && r.workspaceDir !== undefined) registerWorkspacePackage(r.packageName, r.workspaceDir);
      // An installed package whose condition-selected entry is TypeScript source registers as program code here.
      else resolveWorkspaceSourceModule(fromFile, spec);
    };
    for (const sf of program.getSourceFiles()) {
      if (sf.isDeclarationFile || sf.fileName.endsWith(".json")) continue;
      ts.walkPreorder(sf, (n) => {
        if (
          (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
          n.moduleSpecifier !== undefined &&
          ts.isStringLiteral(n.moduleSpecifier)
        ) {
          probe(sf.fileName, n.moduleSpecifier.text);
          return "skip";
        }
        if (ts.isCallExpression(n)) {
          const arg = n.arguments[0];
          const isImportCall = n.expression.kind === ts.SyntaxKind.ImportKeyword;
          const isRequireCall = ts.isIdentifier(n.expression) && n.expression.text === "require";
          if ((isImportCall || isRequireCall) && arg !== undefined && ts.isStringLiteralLike(arg)) {
            probe(sf.fileName, arg.text);
          }
        }
        return undefined;
      });
    }
  }

  const toPassthrough = (d: ts.Diagnostic): ScrDiagnostic => {
    const message = ts.flattenDiagnosticMessageText(d, "\n");
    // File-less (global/options) diagnostics anchor at the entry with a
    // zero span, exactly like the 5.9.3 lane's `d.start ?? 0` fallback.
    const file = d.fileName ?? entry.fileName;
    const start = d.fileName !== undefined ? d.pos : 0;
    const end = d.fileName !== undefined ? d.end : 0;
    return tscPassthroughDiag(message, { file, start, end });
  };
  /* TS7 checker change (not finding 5, same discipline): tsgo types a
   * NAMESPACE import as the spec's non-callable module namespace object
   * even when the module is declared with the callable `export =` shape —
   * 5.9.3 bound the callable value directly, so `import * as a from
   * "node:assert"; a(x)` typechecked there and draws TS2349 here. Those
   * callable module objects are scriptc's OWN declared surface, and calls
   * through the namespace binding are fenced per site by the lowering (the
   * assert-fences fixture pins the wording), so tsgo's extra TS2349 on
   * exactly those callees — an identifier that is a namespace-import
   * binding of a supported builtin module — is suppressed to the 5.9.3
   * verdict. Nothing else rides this: any other non-callable call keeps
   * tsc's voice in both lanes. */
  const builtinNamespaceNames = new Map<string, Set<string>>();
  const namespaceCalleeSuppressed = (p: ts.Program, d: ts.Diagnostic): boolean => {
    if (d.code !== 2349 || d.fileName === undefined) return false;
    let names = builtinNamespaceNames.get(d.fileName);
    if (!names) {
      names = new Set();
      builtinNamespaceNames.set(d.fileName, names);
      const sf = p.getSourceFile(d.fileName);
      for (const stmt of sf?.statements ?? []) {
        if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
        if (canonicalBuiltinModule(stmt.moduleSpecifier.text) === null) continue;
        const bindings = stmt.importClause?.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) names.add(bindings.name.text);
      }
    }
    if (names.size === 0) return false;
    const sf = p.getSourceFile(d.fileName);
    return sf !== undefined && names.has(sf.text.slice(d.pos, d.end));
  };
  /* --npm-static: checker errors INSIDE an opted-in package's files never
   * gate the build — the package's author checked that JS under a foreign
   * tsconfig (their own lib choices, their own strictness), the program's
   * author cannot fix it, and the JS design already names where inference
   * gaps land: the per-statement runtime fences (trust-but-verify — a
   * statement the checker could not prove compiles to its honest trap,
   * never to a silent guess). scriptc's OWN SC1xxx fences in those files
   * still count — preflight structure problems mark the package an
   * offender and it falls back to the island. */
  const npmStaticFileSuppressed = (d: ts.Diagnostic): boolean =>
    d.fileName !== undefined && npmStaticPackageOfPath(d.fileName) !== null;
  /* The same doctrine for node_modules JS the opt-in never NAMED:
   * maxNodeModuleJsDepth (set only on --npm-static loads) admits ANY
   * node_modules JavaScript the checker's resolution touches — e.g. an
   * ambient `declare module "punycode"` in @types/node now loses to an
   * INSTALLED punycode package's JS, which checkJs then checks. Those
   * files' errors are the identical foreign-tsconfig story (third-party
   * shipped JS the program's author cannot fix), they were invisible to
   * every flagless compile (depth 0 keeps node_modules JS out of the
   * program), and the packages themselves still island — so their checker
   * errors never gate a build. */
  /* WORKSPACE-LINKED shipped JS is the same story at a different path: the
   * package's files realpath OUTSIDE node_modules (so depth-0 exclusion
   * never saw them and allowJs+checkJs pulls them straight into the
   * program), but they are npm surface all the same — the island executes
   * them, the program's author cannot fix them (a workspace package shipping
   * an ncc bundle with dozens of checker errors). Registered up front (the
   * pass above), suppressed here unless --npm-static opted them into being
   * program modules. */
  const islandJsFile = (file: string): boolean =>
    isJsSourceFileName(file) &&
    !entryPackageFile(file) &&
    npmStaticPackageOfPath(file) === null &&
    (isNodeModulesPath(file) || workspacePackageOfPath(file) !== null);
  const nodeModulesJsSuppressed = (d: ts.Diagnostic): boolean =>
    d.fileName !== undefined && islandJsFile(d.fileName);
  /* VENDORED bundles are the same story inside the program's own tree: a
   * JavaScript file a bundler produced from npm packages (esbuild's and
   * webpack's module markers name each bundled file's node_modules path)
   * is the packages' code, checked under their authors' settings, which the
   * program's author cannot fix. Its checker errors never gate the build;
   * what cannot compile meets the per-statement runtime fences (and the
   * fence receipt lists them), exactly as in --npm-static package files. */
  const vendoredBundles = new Map<string, boolean>();
  const vendoredBundleSuppressed = (p: ts.Program, d: ts.Diagnostic): boolean => {
    if (d.fileName === undefined || !isJsSourceFileName(d.fileName)) return false;
    let vendored = vendoredBundles.get(d.fileName);
    if (vendored === undefined) {
      const text = p.getSourceFile(d.fileName)?.text ?? "";
      vendored = /^\s*\/\/ (?:\.\.\/)*(?:[\w.@-]+\/)*node_modules\/\S+\.[cm]?js\s*$/m.test(text) ||
        /^\/\*{3}\/ "\.\/node_modules\/\S+":/m.test(text);
      vendoredBundles.set(d.fileName, vendored);
    }
    return vendored;
  };
  /* JSDoc TYPE positions in JS files are documentation Node never reads:
   * a name-resolution failure THERE (2304/2552 — the pattern's utilities.js
   * spells a mapped type over a @template name it never declared) types
   * as the error-any and the per-site fences apply, same stance as the
   * strictness families above. A 2300 duplicate-identifier PAIR formed by
   * a @typedef and a same-named class/function is the same story — the
   * typedef half sits inside the comment, and the code half is suppressed
   * exactly when its partner (same file, same name) was comment-side, so
   * a REAL duplicate declaration (both halves in code — Node's own
   * SyntaxError) keeps tsc's voice. */
  const insideBlockComment = (text: string, pos: number): boolean => {
    const open = text.lastIndexOf("/*", pos);
    if (open < 0) return false;
    const close = text.indexOf("*/", open + 2);
    return close === -1 || close >= pos;
  };
  const jsdocTypeSuppressed = (p: ts.Program, d: ts.Diagnostic, commentDup: Set<string>): boolean => {
    if (d.fileName === undefined || !isJsSourceFileName(d.fileName)) return false;
    if (d.code !== 2304 && d.code !== 2552 && d.code !== 2300 && d.code !== 1003) return false;
    if (d.pos === undefined) return false;
    const sf = p.getSourceFile(d.fileName);
    if (!sf) return false;
    if (insideBlockComment(sf.text, d.pos)) return true;
    return d.code === 2300 && commentDup.has(`${d.fileName}:${sf.text.slice(d.pos, d.end)}`);
  };
  /* The program's own JavaScript, on the lanes with native any, in a project that does not ask for `checkJs`: the author's tsc
   * reports nothing here, and the build reports nothing for a compiled-in package's JavaScript. Most codes are relaxed in
   * JavaScript on every lane (JS_RELAXED_TSC_CODES); here the rest are too (a write to a `@readonly` field, a global
   * nothing declares). What JavaScript itself refuses still counts, as it does in an unchecked file under tsc. */
  const uncheckedJs = new Map<string, boolean>();
  const uncheckedJsSuppressed = (p: ts.Program, d: ts.Diagnostic, commentDup: Set<string>): boolean => {
    if (!nativeAnyEnabled() || projectChecksJs || d.fileName === undefined || d.pos === undefined || !isJsSourceFileName(d.fileName)) return false;
    const text = p.getSourceFile(d.fileName)?.text ?? "";
    let unchecked = uncheckedJs.get(d.fileName);
    if (unchecked === undefined) uncheckedJs.set(d.fileName, unchecked = !/^\s*\/\/\s*@ts-check\b/m.test(text.slice(0, 4096)));
    if (!unchecked) return false;
    if (insideBlockComment(text, d.pos)) return true;
    // (1016: a required parameter after one the JSDoc calls optional.)
    if (d.code === 1016 || (d.code === 2300 && commentDup.has(`${d.fileName}:${text.slice(d.pos, d.end)}`))) return true;
    return d.code >= 2000 && !PLAIN_JS_CODES.has(d.code);
  };
  /* A workspace member installed by COPY ships its JS inside node_modules,
   * where depth-0 exclusion keeps it out of the checker's program — an
   * UNTYPED member then types as an implicit-any module (TS7016) at every
   * import site. The symlinked install of the same tree never sees this
   * (the realpath escapes node_modules and allowJs types the member from
   * its JS), and the package is the program author's own workspace code
   * with the island as its execution home — "install @types" is not
   * actionable — so the copied shape must not gate either: a 7016 whose
   * specifier names a REGISTERED workspace package (the eager
   * registration pass above runs first) is suppressed, and the import
   * takes the same per-site island story as any untyped npm package. */
  const workspaceImplicitAnySuppressed = (p: ts.Program, d: ts.Diagnostic): boolean => {
    if (d.code !== 7016 || d.fileName === undefined || d.pos === undefined || d.end === undefined) return false;
    const sf = p.getSourceFile(d.fileName);
    if (!sf) return false;
    const spec = sf.text.slice(d.pos, d.end).replace(/^['"]|['"]$/g, "");
    const prefix = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!;
    return isWorkspacePackageName(prefix);
  };
  /** The program's tsc errors after the suppressions below; `onlyFiles`: per-file diagnostics of those files only (the
   * program-wide ones always). */
  const errorsOf = (p: ts.Program, onlyFiles?: ReadonlySet<string>): ts.Diagnostic[] => {
    const all = onlyFiles === undefined ? ts.getPreEmitDiagnostics(p) : [
      ...p.getConfigFileParsingDiagnostics(), ...p.getProgramDiagnostics(), ...p.getGlobalDiagnostics(),
      ...[...onlyFiles].flatMap((fileName) => {
        const sf = p.getSourceFile(fileName);
        return sf ? [...p.getSyntacticDiagnostics(sf), ...p.getSemanticDiagnostics(sf)] : [];
      }),
    ];
    // First pass: every comment-side 2300's (file, name) — the partners
    // the second pass forgives.
    const commentDup = new Set<string>();
    for (const d of all) {
      if (d.code !== 2300 || d.fileName === undefined || d.pos === undefined || d.end === undefined) continue;
      if (!isJsSourceFileName(d.fileName)) continue;
      const sf = p.getSourceFile(d.fileName);
      if (sf && insideBlockComment(sf.text, d.pos)) commentDup.add(`${d.fileName}:${sf.text.slice(d.pos, d.end)}`);
    }
    return all.filter(
      (d) =>
        d.category === ts.DiagnosticCategory.Error &&
        !suppressedJsStrictness7(d) &&
        !rewriteLeftUnused(p, d) &&
        !npmStaticFileSuppressed(d) &&
        !nodeModulesJsSuppressed(d) &&
        !vendoredBundleSuppressed(p, d) &&
        !namespaceCalleeSuppressed(p, d) &&
        !inferredJsDiagnosticSuppressed(p, d) &&
        !isNpmStaticSubclassArgument(p, d) &&
        !workspaceImplicitAnySuppressed(p, d) &&
        !jsdocTypeSuppressed(p, d, commentDup) &&
        !uncheckedJsSuppressed(p, d, commentDup),
    );
  };

  // The tsc gate, with a second chance: the LOWERING world's checker
  // includes the divergence overrides (JSON.parse(): unknown, the Promise
  // executor shape, ...), which are TIGHTER than the standard lib — a
  // project that typechecks clean under its own tsc can still error here
  // (any-typed JSON.parse results, most commonly). Those errors are OURS,
  // not the project's, so they must not fail preflight: when the lowering
  // world has errors, the PROJECT world (same program without the override
  // declarations) is built and consulted. Clean there → preflight passes
  // and the override-affected sites meet the lowerer's honest fences
  // instead (the SC1100 checked-cast family). Dirty there → the project-
  // world errors are the ones reported: they are reproducible with the
  // project's own tsc, which is what "fix type errors first" asks for.
  frontendStamp("preflight.workspaces");
  const tscErrors = errorsOf(program);
  // (preflight.tsc-gate below then times the project-world second chance alone, when there is one.)
  frontendStamp("preflight.tsc-gate.lowering-world", { errors: tscErrors.length, codes: [...new Set(tscErrors.map((d) => d.code))].slice(0, 8) });
  // SCRIPTC_DEBUG_TSC_GATE=1: the lowering world's errors, each of which costs a second (project-world) program check.
  if (process.env["SCRIPTC_DEBUG_TSC_GATE"] === "1") {
    for (const d of tscErrors) {
      const sf = d.fileName === undefined ? undefined : program.getSourceFile(d.fileName);
      const line = sf && d.pos !== undefined ? sf.text.slice(0, d.pos).split("\n").length : 0;
      process.stderr.write(`scriptc tsc-gate TS${d.code} ${d.fileName}:${line} ${ts.flattenDiagnosticMessageText(d, " ").slice(0, 300)}\n`);
    }
  }
  if (tscErrors.length > 0) {
    // The second chance forgives what the overrides manufactured, file by file: only the files with lowering-world errors
    // are checked again in the project world. A file clean in the lowering world passes as it would with no error
    // elsewhere (the gate never consults the project world for it), so its verdict no longer depends on another file's
    // errors, and a slip in one file costs a few files' check rather than the whole program's (3-4 s per large module).
    const erroring = new Set(tscErrors.flatMap((d) => (d.fileName === undefined ? [] : [d.fileName])));
    const programWide = tscErrors.some((d) => d.fileName === undefined);
    const projectErrors = errorsOf(load.projectWorld(), programWide ? undefined : erroring);
    if (!load.untypedPackages?.length) for (const d of projectErrors) diags.push(toPassthrough(d));
    else {
      // Compared by text: the project world reads the files as written, so a rewritten file's positions differ.
      const key = (d: ts.Diagnostic): string => `${d.fileName}\0${d.code}\0${ts.flattenDiagnosticMessageText(d, "\n")}`;
      const inferred = new Set(tscErrors.map(key));
      const over = classesOverUntyped(program, load.untypedPackages);
      const inherited = (d: ts.Diagnostic): boolean => OVERRIDE_TSC_CODES.has(d.code) || ((d.code === 2339 || d.code === 2551) &&
        (/ on type '([^']+)'/.exec(ts.flattenDiagnosticMessageText(d, "\n"))?.[1]?.match(/[$\w]+/g)?.some((name) => over.has(name)) ?? false));
      const own = projectErrors.filter((d) => inferred.has(key(d)) && !IMPLICIT_ANY_CODES.has(d.code) && !inherited(d));
      const reported = new Set(own.map(key));
      // (An import of a name the package does not export fails when the module loads, types or not.)
      for (const d of tscErrors) if (MODULE_SURFACE_CODES.has(d.code) && !reported.has(key(d)) && inValueImport(program.getSourceFile(d.fileName ?? ""), d.pos)) own.push(d);
      for (const d of own) diags.push(toPassthrough(d));
    }
  }
  frontendStamp("preflight.tsc-gate");

  // Preflight and lowering share this CheckerFacade. Claim executable
  // source files after workspace discovery and the tsc gate but before
  // structural preflight checker queries, so a miss cannot trigger the old
  // whole-file sweep (and eagerly fetch every dead body's answers). The
  // structure wave includes declaration headers and top-level code;
  // reachable bodies are added by lowering's worklists.
  const ambient = ambientDtsPath();
  const programFiles = program
    .getSourceFiles()
    .filter(
      (sf) =>
        sf.fileName !== ambient &&
        !sf.isDeclarationFile &&
        !sf.fileName.endsWith(".json") &&
        (!isNodeModulesPath(sf.fileName) || entryPackageFile(sf.fileName) || npmStaticPackageOfPath(sf.fileName) !== null) &&
        !islandJsFile(sf.fileName),
    );
  const userFiles = npmStaticActive() || hasPrunableSourcePackage(programFiles)
    ? planNpmStaticReexports(
        program,
        entry,
        programFiles,
        [...createRequireProgramRoots7(program), ...forkTargetPaths(program, program.getSourceFiles()), ...workerTargetPaths(program, program.getSourceFiles())],
        (sf, spec, resolutionKind) => resolveImport7(program, sf, spec, resolutionKind) ?? npmStaticDepSf7(program, sf, spec, resolutionKind),
      )
    : programFiles;
  program.getTypeChecker().prefetchSourceFileStructures(userFiles);

  // node_modules JS that no --npm-static opt-in claims is NOT program
  // source even when maxNodeModuleJsDepth pulled it into the checker's
  // program (see nodeModulesJsSuppressed above): its execution home is the
  // island, so preflight's statement walks skip it — no import fences, no
  // module edges, no statement counts from files the lowering never lowers.
  // Node stops at the nearest package.json even when it is malformed, and
  // an explicit CommonJS scope (or .cjs/.cts extension) disables ambiguous-
  // file syntax detection entirely. TypeScript's bundler checker models
  // neither loader rule, so restore them before any module-edge analysis:
  // one malformed-scope diagnostic per package file, and one pointed syntax
  // diagnostic per CommonJS source file.
  const invalidPackageConfigs = new Set<string>();
  for (const sf of userFiles) {
    const invalidConfig = nearestInvalidPackageJsonPath(sf.fileName);
    if (invalidConfig !== null) {
      if (!invalidPackageConfigs.has(invalidConfig)) {
        invalidPackageConfigs.add(invalidConfig);
        diags.push(invalidPackageConfigDiag(invalidConfig, { file: sf.fileName, start: 0, end: 0 }));
      }
      continue;
    }
    if (!isNodeEsmFile7(sf, program)) {
      const marker = nodeEsmSyntaxMarker7(sf);
      if (marker !== null) diags.push(commonJsModuleSyntaxDiag(locOf7(marker)));
    }
  }

  const ambientModules = new Set<string>(SUPPORTED_NODE_MODULES);

  // Ambient `declare module "name"` declarations anywhere in the program —
  // exact names and `*` patterns — so the import fence can say "type
  // surface only, no runtime module" instead of the generic package story.
  // Computed lazily: the scan only runs when a bare-import fence is about
  // to fire.
  let ambientModuleDecls: { names: Set<string>; patterns: string[] } | null = null;
  const ambientDeclared = (spec: string): boolean => {
    if (ambientModuleDecls === null) {
      ambientModuleDecls = { names: new Set(), patterns: [] };
      for (const f of program.getSourceFiles()) {
        for (const s of f.statements) {
          if (!ts.isModuleDeclaration(s) || !ts.isStringLiteral(s.name)) continue;
          const name = s.name.text;
          if (name.includes("*")) ambientModuleDecls.patterns.push(name);
          else ambientModuleDecls.names.add(name);
        }
      }
    }
    if (ambientModuleDecls.names.has(spec)) return true;
    return ambientModuleDecls.patterns.some((p) => {
      const star = p.indexOf("*");
      return (
        spec.length >= p.length - 1 &&
        spec.startsWith(p.slice(0, star)) &&
        spec.endsWith(p.slice(star + 1))
      );
    });
  };

  // Module edges. An edge that closes a cycle is judged by the shared
  // admission engine (makeCycleAdmission): admissible when nothing can
  // OBSERVE the partially-initialized module through it — the importing
  // statement binds nothing (side-effect import) or binds only NAMESPACE
  // objects (initialized at link, never TDZ) whose every use is a bare
  // expression statement (the no-op lowering; no member is ever read),
  // or the cycle passes the declaration-only init window analysis (the
  // benign-cycle admission block above). Node evaluates such cycles
  // benignly (the revisited module is a cache hit, and no binding read
  // can hit TDZ or a stale slot), so the guarded %init calls reproduce
  // its order exactly. Cycles that fail both keep the SC1016 fence,
  // because a read through them mid-cycle observes TDZ (let/const) or
  // undefined (var) in Node — runtime evaluation-order semantics the
  // static story does not model.
  const edges = new Map<ts.SourceFile, CycleEdge[]>();
  // Import edges Node's RESOLUTION refuses before any module evaluates —
  // recorded in source order per file (interleaved with the resolved deps
  // via `pos`) so the Node-order walk below can answer which refusal Node
  // reports first. Each carries a fallback fence: a refusal in a module
  // the entry never reaches contributes no startup crash (Node never
  // resolves it), so it keeps today's compile-time diagnostic instead.
  interface RefusalCandidate {
    crash: StartupCrash;
    fallback: ScrDiagnostic;
    pos: number;
  }
  const refusals = new Map<ts.SourceFile, RefusalCandidate[]>();
  const depPositions = new Map<ts.SourceFile, { dep: ts.SourceFile; pos: number }[]>();
  for (const sf of userFiles) {
    const deps: CycleEdge[] = [];
    edges.set(sf, deps);
    refusals.set(sf, []);
    depPositions.set(sf, []);
    for (const stmt of sf.statements) {
      if (ts.isImportEqualsDeclaration(stmt)) {
        // The ENTITY form (`import a = A`, `import x = N.y`) is namespace
        // alias plumbing — the lowerer resolves references through it and
        // fences what it cannot honor (lower-namespaces.ts). Only the
        // require form is a module edge, and its RUNTIME form stays fenced
        // (under the forced ESNext module world tsc itself rejects it, so
        // only nested/namespace-internal sites can reach the lowering's
        // fence); `import type x = require(...)` is pure type surface and
        // lowers to nothing.
        if (ts.isExternalModuleReference(stmt.moduleReference) && !stmt.isTypeOnly) {
          const spec = stmt.moduleReference.expression;
          if (spec !== undefined && ts.isStringLiteralLike(spec) && load.externalTypes.has(spec.text)) {
            diags.push(externalHostModuleDiag7(spec.text, stmt));
          } else {
            diags.push(unsupportedDiag("SC1013", locOf7(stmt), "import = require(...) assignments"));
          }
        }
        continue;
      }
      if (ts.isExportAssignment(stmt)) {
        if (stmt.isExportEquals) {
          diags.push(unsupportedDiag("SC1012", locOf7(stmt), "export = assignments"));
        }
        continue;
      }
      if (ts.isExportDeclaration(stmt)) {
        if (stmt.isTypeOnly || erasedTypeOnlyReexport(stmt) || isPrunedNpmReexport(program, stmt)) continue;
        if (!stmt.moduleSpecifier) continue;
        const fromSpec = ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : "";
        if (load.externalTypes.has(fromSpec)) {
          diags.push(externalHostModuleDiag7(fromSpec, stmt));
          continue;
        }
        const projectReexport = resolveImport7(program, sf, fromSpec);
        if (!isRelativeSpecifier(fromSpec) && projectReexport === null) {
          // NAMED re-exports from a SUPPORTED builtin pass (`export { ok }
          // from "node:assert"` — a universal re-export facade facade): the
          // statement binds nothing locally and evaluates nothing (builtins
          // have no %init), and importers' references chase the alias to
          // the builtin's own declarations exactly as if they imported the
          // builtin directly — per-member support stays the lowering's
          // per-site business. Star and namespace re-exports and package
          // specifiers keep the fence.
          if (
            canonicalBuiltinModule(fromSpec) !== null &&
            stmt.exportClause !== undefined &&
            ts.isNamedExports(stmt.exportClause)
          ) {
            continue;
          }
          // NAMED re-exports from an INSTALLED npm package (`export
          // { isUrl } from "url-or-path"` — the pattern's universal facade,
          // `export { visitorKeys as default } from "@glimmer/syntax"`):
          // import-plus-export plumbing. collectNpmImports registers the
          // island load at this statement's position in the exporter's
          // init and keys each binding by the same aliased symbol a
          // direct import would, so consumer reads resolve identically
          // through the alias chain. Star re-exports and unresolvable
          // specifiers keep the fence (no member list to bind / nothing
          // installed to load).
          if (
            stmt.exportClause !== undefined &&
            ts.isNamedExports(stmt.exportClause) &&
            !fromSpec.startsWith("#") &&
            resolveNpmImport7(sf.fileName, fromSpec) !== null
          ) {
            continue;
          }
          diags.push(unsupportedDiag("SC1014", locOf7(stmt), "re-exports from packages or builtin modules"));
          continue;
        }
        const reDep = projectReexport;
        // `export * as ns from "./m"` re-exports the module NAMESPACE
        // object under a name: importers' `x.ns.member` reads resolve
        // statically through the same alias machinery as `import * as ns`
        // (moduleNsSymbolOf follows the chain to the module symbol), so a
        // RESOLVED user module lowers; everything else keeps the fence —
        // there is no namespace object to materialize.
        if (stmt.exportClause && ts.isNamespaceExport(stmt.exportClause)) {
          if (reDep === null || reDep.fileName.endsWith(".json") || isCjsJsFile7(reDep, program)) {
            diags.push(unsupportedDiag("SC1013", locOf7(stmt), "namespace re-exports (export * as ns) of this module form"));
            continue;
          }
        }
        if (reDep && !reDep.fileName.endsWith(".json")) {
          deps.push({ dep: reDep, stmt });
          depPositions.get(sf)!.push({ dep: reDep, pos: stmt.getStart(sf) });
        }
        continue;
      }
      if (!ts.isImportDeclaration(stmt)) continue;
      if (erasedTypeOnlyImport(stmt)) continue;

      // Import-like nodes whose specifier the parse could not shape into a
      // string literal — the jsdoc `/** @import x = require(...) */`
      // materialization and `import defer type * as ns` both arrive here
      // with no specifier text. Neither is a runtime module edge (both are
      // type-only forms), and where the form is malformed TS the SC0001
      // passthrough above already names it — never a crash here.
      const specNode: ts.Expression | undefined = stmt.moduleSpecifier;
      if (specNode === undefined || !ts.isStringLiteral(specNode)) continue;
      const spec = specNode.text;
      if (load.externalTypes.has(spec)) {
        diags.push(externalHostModuleDiag7(spec, stmt));
        continue;
      }
      const isRelative = isRelativeSpecifier(spec);
      const isBare = !isRelative && !ambientModules.has(spec);
      // Npm packages can use the same static createRequire forms as program
      // code. Preserve fallback for bundler banners that pass the require
      // value around or feed it computed specifiers during initialization.
      if (canonicalBuiltinModule(spec) === "module") {
        const pkg = npmStaticPackageOfPath(sf.fileName);
        if (pkg !== null) {
          const reason = npmStaticModuleImportReason7(program, stmt);
          if (reason !== null) reportNpmStaticOffender(pkg, reason);
        }
      }
      // An import edge Node's own resolution refuses BEFORE any module
      // evaluates: recorded as a startup-crash candidate (the Node-order
      // walk below picks the first one Node would report; the program
      // compiles to exactly that crash — buildMain) with a compile-fence
      // fallback for candidates the entry never reaches. The bindings of a
      // refused edge never link, so every clause fence below is skipped —
      // their uses meet the lowering's own fences if the code demands
      // values from them.
      const refuse = (
        message: string,
        className: StartupCrash["className"],
        fallbackFeature: string,
      ): void => {
        refusals.get(sf)!.push({
          crash: { message, className, loc: locOf7(stmt) },
          fallback: unsupportedDiag("SC1010", locOf7(stmt), fallbackFeature),
          pos: stmt.getStart(sf),
        });
      };
      // Project modules win before npm fallback: this is the source graph
      // tsgo type-checked for tsconfig paths, package imports/self-references,
      // and provenance entries. Ordinary packages still answer null here.
      const projDep = isBare ? resolveImport7(program, sf, spec) : null;
      // "#" specifiers can never name an npm package — they are the
      // imports-field family, resolved by the project arm above.
      const npm = isBare && projDep === null && !spec.startsWith("#")
        ? resolveNpmImport7(sf.fileName, spec)
        : null;
      // A host module (compile option hostModules) comes from the host, as a bundler's module does, including a Node
      // builtin the runtime doesn't serve and the host does (the Electron host's node:sqlite).
      if (browserTarget() && isHostModule(spec)) continue;
      if (npm && isNodeTypesPath(npm.typesFile)) {
        diags.push(unsupportedDiag("SC1010", locOf7(stmt), unsupportedModuleFeatureOf(spec)));
        continue;
      }
      // --npm-static: an opted-in package's import is a PROGRAM-MODULE
      // edge — its resolution (types stripped) answered the shipped JS,
      // which allowJs + maxNodeModuleJsDepth pulled into the program, so
      // the entry joins the module order like any user module and the
      // clause fences below apply to it as to program JS. A miss (the
      // resolution still answers declarations, or the file never joined
      // the program) marks the package an OFFENDER: the frontend's
      // fallback loop rebuilds without it and the import islands as ever.
      let npmStaticDep: ts.SourceFile | null = null;
      if (npm !== null) {
        if (isNpmStaticPackage(npm.packageName)) {
          npmStaticDep = npmStaticProgramDep(program, npm.packageName, npm.typesFile);
          if (npmStaticDep === null) continue;
        } else {
          // Types resolved, but Node's RUNTIME resolution can still refuse
          // the edge (a types-only package whose exports target ships no JS,
          // most commonly): that program is Node's startup crash, not an
          // island candidate — there is nothing to execute anywhere.
          const refusal = probeNodeImportRefusal(sf.fileName, spec);
          if (refusal !== null) {
            refuse(refusal.message, "%Error", `the '${spec}' package (its runtime resolution fails: ${refusal.message})`);
          }
          continue;
        }
      }
      // PROJECT imports: tsconfig paths and package.json-mediated specifiers
      // that resolve to the program's own sources. A source answer is an
      // ordinary user-module edge, exactly like a relative import (the
      // checker resolved the bindings the same way); a refused resolution is
      // Node's startup crash with Node's exact message; what keeps a compile
      // fence is unsupported builtin or types-only surface.
      if (isBare && npmStaticDep === null) {
        if (projDep !== null && projDep.isDeclarationFile) {
          diags.push(
            unsupportedDiag(
              "SC1010",
              locOf7(stmt),
              `the '${spec}' import (it resolves only to type declarations — there is no runtime implementation to compile)`,
            ),
          );
          continue;
        }
        if (projDep === null) {
          // node:process's default export is the global process object. It
          // contributes no module-order edge; the imported binding lowers
          // through stdlibGlobalNameOf exactly like the bare global.
          if (processModuleAliasImport7(spec, stmt)) continue;
          const nodeBuiltin = spec.startsWith("node:") || nodeBuiltinNames.has(spec);
          if (nodeBuiltin) {
            diags.push(unsupportedDiag("SC1010", locOf7(stmt), unsupportedModuleFeatureOf(spec)));
            continue;
          }
          if (spec === "#") {
            refuse(
              `Invalid module "#" is not a valid internal imports specifier name imported from ${sf.fileName}`,
              "%TypeError",
              `the '#' import (Node rejects the bare '#' specifier as invalid)`,
            );
            continue;
          }
          if (spec.startsWith("#")) {
            const pkgJson = nearestPkgJsonPath(sf.fileName);
            refuse(
              `Package import specifier "${spec}" is not defined${pkgJson !== null ? ` in package ${pkgJson}` : ""} imported from ${sf.fileName}`,
              "%TypeError",
              `the '${spec}' import (no package.json imports-field entry maps it)`,
            );
            continue;
          }
          // Browser target: the page's bundler provides this module (host modules).
          if (browserTarget() && isBundlerSpecifier(spec)) continue;
          const refusal = probeNodeImportRefusal(sf.fileName, spec);
          if (refusal !== null) {
            const ambientNote = ambientDeclared(spec)
              ? `the '${spec}' module (it exists only as an ambient 'declare module' type surface — there is no runtime module to import)`
              : unbuiltEntry(refusal.message) !== null
                ? `the '${spec}' package (it is installed, but its entry ${unbuiltEntry(refusal.message)} does not exist: is the package built?)`
                : `the '${spec}' package (nothing installed resolves it)`;
            refuse(refusal.message, "%Error", ambientNote);
            continue;
          }
          // Runtime-resolvable (or a shape the probe stays conservative
          // about) with no compilable types answer: scriptc's fence.
          diags.push(
            unsupportedDiag(
              "SC1010",
              locOf7(stmt),
              ambientDeclared(spec)
                ? `the '${spec}' module (it exists only as an ambient 'declare module' type surface — there is no runtime module to import)`
                : `the '${spec}' package (nothing installed resolves it)`,
            ),
          );
          continue;
        }
      }
      const clause = stmt.importClause;
      const dep = isRelative ? resolveImport7(program, sf, spec) : (npmStaticDep ?? projDep);
      const isJson = dep !== null && dep.fileName.endsWith(".json");
      // SELF-imports: the bindings alias this module's OWN declarations,
      // so a TOP-LEVEL read lexically above the aliased declaration is
      // Node's TDZ ReferenceError at runtime (exactly what tsc's TS2448
      // refuses for the DIRECT spelling — imports are exempt from that
      // check, so the fence restores the same bar). Hoisted function
      // aliases initialize at link and read fine anywhere; reads inside
      // function bodies keep the direct spelling's existing policy.
      if (dep === sf && clause !== undefined) {
        selfImportTdzFences7(program, sf, clause, diags);
      }
      if (clause) {
        // Default imports of SUPPORTED builtins pass where the spelling is
        // legal: Node's default export of a CJS builtin IS the module
        // object, so the binding exposes exactly the namespace-import
        // surface and the lowering keys the same tables
        // (builtinNamespaceModuleOf's default-import twin). JS sources
        // always (Node never asks for interop flags); TS sources when the
        // project's explicit or implied synthetic-default permission accepts
        // the spelling. A TS project without that permission keeps the
        // SC1012 fence. The callable module objects (assert, events, test)
        // stay allowed everywhere. The process default is the global process
        // alias, including when combined with named builtin imports.
        const syntheticDefaultsOn =
          (program.getCompilerOptions() as { allowSyntheticDefaultImports?: boolean }).allowSyntheticDefaultImports === true;
        const defaultOk =
          spec === "process" || spec === "node:process" ||
          builtinDefaultImportModule(spec) !== null ||
          ((isJsSourceFileName(sf.fileName) || syntheticDefaultsOn) && canonicalBuiltinModule(spec) !== null);
        if (clause.name && !isJson && dep === null && !defaultOk && !(browserTarget() && isBundlerSpecifier(spec)) && !(browserTarget() && llvmLaneTarget() && isAssetSpecifier(spec))) {
          diags.push(unsupportedDiag("SC1012", locOf7(clause.name)));
        }
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings) && isJson) {
          diags.push(
            unsupportedDiag(
              "SC1012",
              locOf7(clause.namedBindings),
              "named imports from JSON modules",
            ),
          );
        }
        if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
          // `import * as ns from "./m"` of a RESOLVED user module lowers:
          // ns.member accesses resolve statically through the checker to
          // the exporter's own registrations (lower-namespaces.ts's
          // module-namespace paths); the ns OBJECT as a first-class value
          // fences per site. What keeps a fence here: JSON modules (their
          // namespace object has no static story — default imports bake
          // the data), CommonJS JS modules (Node builds their namespace
          // from its lexer's static analysis, a different surface),
          // and unresolved specifiers. Supported builtins pass through as
          // before (their namespace members are the declared surface).
          if (isJson) {
            diags.push(unsupportedDiag("SC1013", locOf7(clause.namedBindings), "namespace imports of JSON modules"));
          } else if (dep !== null && isCjsJsFile7(dep, program)) {
            // A CJS namespace binding whose every use is a bare expression
            // statement (`cjs;` — the corpus's "the import linked"
            // assertion) carries no surface question: the statement lowers
            // to Node's no-op, the module still evaluates through its
            // ordinary init edge, and no member is ever read through the
            // lexer facade (self-imports of a CJS module included — the
            // partially-built exports are never observed). Any OTHER use
            // keeps the fence.
            if (!nsBindingUsesAreBareStatements7(program, sf, clause.namedBindings.name)) {
              diags.push(unsupportedDiag("SC1013", locOf7(clause.namedBindings), "namespace imports of CommonJS modules"));
            }
          } else if (dep === null && !(!isRelative && ambientModules.has(spec))) {
            diags.push(unsupportedDiag("SC1013", locOf7(clause.namedBindings)));
          }
        }
      }
      if (dep && !isJson) {
        deps.push({ dep, stmt });
        depPositions.get(sf)!.push({ dep, pos: stmt.getStart(sf) });
      }
    }
    {
      const jsRequireFile = isJsSourceFileName(sf.fileName);
      const stmts = sf.statements;
      let firstRunnable = -1;
      stmts.forEach((s, i) => {
        if (firstRunnable < 0 && !purePrefixStmt7(program, s)) firstRunnable = i;
      });
      const createRequireAliases = createRequireAliasesOf7(program, sf);
      for (let k = 0; k < stmts.length; k++) {
        const stmt = stmts[k]!;
        for (const req of requiresOf7(stmt, createRequireAliases)) {
          const loc = { file: sf.fileName, start: req.node.getStart(sf), end: req.node.getEnd() };
          const bindingKind = requireCallBindingKind7(program, req.node);
          if (requireCalleeName7(req.node) !== "require" && bindingKind !== "createRequire") continue;
          // TypeScript source files join this scan only through the
          // canonical createRequire bridge. Their ordinary require-shaped
          // calls retain the existing checker/lowering diagnostics; JS
          // files keep the full CommonJS scan.
          if (!jsRequireFile && bindingKind !== "createRequire") continue;
          if (isNodeEsmFile7(sf, program)) {
            if (bindingKind !== "createRequire") {
              diags.push(unsupportedDiag("SC1013", loc, esmRequireFeature7(bindingKind)));
              continue;
            }
          }
          if (load.externalTypes.has(req.spec)) {
            continue;
          }
          if (req.decl && ts.isArrayBindingPattern(req.decl.name)) {
            diags.push(unsupportedDiag("SC1012", loc, "array-destructuring require() bindings"));
            continue;
          }
          if (req.decl && ts.isObjectBindingPattern(req.decl.name)) {
            const bad = req.decl.name.elements.find(
              (e) => e.name === undefined || !ts.isIdentifier(e.name) || e.initializer !== undefined || e.dotDotDotToken !== undefined,
            );
            if (bad) {
              diags.push(
                unsupportedDiag("SC1012", loc, "require() destructuring with defaults, rest, or nested patterns"),
              );
              continue;
            }
          }
          const isRelative = isRelativeSpecifier(req.spec);
          let dep = resolveImport7(program, sf, req.spec, "require");
          if (dep === null && !isRelative) {
            // --npm-static: a require() of an OPTED-IN package is a
            // program-module edge exactly like the import-declaration
            // form above (bundle dists require their workspace siblings —
            // the same resolution, the same offender discipline on a
            // miss).
            const npmReq = !req.spec.startsWith("#") ? resolveNpmImport7(sf.fileName, req.spec, "require") : null;
            if (npmReq !== null && isNpmStaticPackage(npmReq.packageName)) {
              dep = npmStaticProgramDep(program, npmReq.packageName, npmReq.typesFile);
              if (dep === null) continue; // offender recorded — the fallback loop reloads
            } else {
              // createRequire's non-program targets belong to its own
              // lowering: installed packages select static-vs-island
              // there, and missing packages become catchable
              // MODULE_NOT_FOUND throws. Only resolved program targets are
              // module-order edges in this preflight walk.
              if (bindingKind === "createRequire") continue;
              // A host module (compile option hostModules: `require("electron")` in a CommonJS preload) comes from
              // the host, as its import does.
              if (browserTarget() && isHostModule(req.spec)) continue;
              if (
                canonicalBuiltinModule(req.spec) === null &&
                !processModuleAliasRequire7(req.spec, req.decl)
              ) {
                // A binding-less require of a package NOTHING resolves:
                // Node throws MODULE_NOT_FOUND at the require site — the
                // lowering compiles exactly that catchable throw (the
                // optional-dependency try/require pattern), so no fence.
                // Binding forms keep the fence: their downstream reads
                // would need the module that never loads.
                if (req.decl !== null || probeNodeRequireRefusal(sf.fileName, req.spec) === null) {
                  diags.push(unsupportedDiag("SC1010", loc, unsupportedModuleFeatureOf(req.spec)));
                }
              }
              continue;
            }
          }
          if (dep && dep.fileName.endsWith(".json")) {
            if (bindingKind === "createRequire") continue;
            diags.push(unsupportedDiag("SC1012", loc, "require() of JSON modules"));
            continue;
          }
          // Earlier declarators run too: `const x = read(), dep =
          // require('./dep')` must not lose the guard merely because both
          // initializers share one VariableStatement.
          const precedingDecls = req.decl && ts.isVariableStatement(stmt)
            ? stmt.declarationList.declarations.slice(0, stmt.declarationList.declarations.indexOf(req.decl))
            : [];
          const prefixCanRun = (firstRunnable >= 0 && firstRunnable < k) ||
            precedingDecls.some((decl) => !purePrefixDecl7(decl));
          const tdzName =
            prefixCanRun && req.decl
              ? bindingEarlyUse7(program, sf, k, req.decl, precedingDecls)
              : null;
          if (tdzName !== null) {
            diags.push(
              unsupportedDiag(
                "SC1013",
                loc,
                `require() below code that can reach its binding '${tdzName}' (Node initializes the binding AT the require and throws ReferenceError on any earlier access, which is not modeled — move the require above the code that can run first)`,
              ),
            );
            continue;
          }
          if (dep) deps.push({ dep });
        }
      }
      const nestedBareRequires = nestedBareRequiresOf7(sf, createRequireAliases);
      program.getTypeChecker().prefetchSymbolNodesExact(
        nestedBareRequires.flatMap((call) => ts.isIdentifier(call.expression) ? [call.expression] : []),
      );
      for (const call of nestedBareRequires) {
        const spec = requireSpecOf7(call, createRequireAliases)!;
        const loc = { file: sf.fileName, start: call.getStart(sf), end: call.getEnd() };
        const bindingKind = requireCallBindingKind7(program, call);
        if (requireCalleeName7(call) !== "require" && bindingKind !== "createRequire") continue;
        if (!jsRequireFile && bindingKind !== "createRequire") continue;
        if (isNodeEsmFile7(sf, program)) {
          if (bindingKind !== "createRequire") {
            diags.push(unsupportedDiag("SC1013", loc, esmRequireFeature7(bindingKind)));
            continue;
          }
        }
        if (load.externalTypes.has(spec)) {
          continue;
        }
        const projectDep = resolveImport7(program, sf, spec, "require");
        if (projectDep !== null) {
          if (projectDep.fileName.endsWith(".json")) {
            if (bindingKind === "createRequire") continue;
            diags.push(unsupportedDiag("SC1012", loc, "require() of JSON modules"));
            continue;
          }
          deps.push({ dep: projectDep });
          continue;
        }
        if (!isRelativeSpecifier(spec)) {
          // --npm-static: opted-in packages ride the program-module edge
          // (the statement-level require branch above).
          const npmReq = !spec.startsWith("#") ? resolveNpmImport7(sf.fileName, spec, "require") : null;
          if (npmReq !== null && isNpmStaticPackage(npmReq.packageName)) {
            const nDep = npmStaticProgramDep(program, npmReq.packageName, npmReq.typesFile);
            if (nDep !== null) deps.push({ dep: nDep });
            continue;
          }
          if (bindingKind === "createRequire") continue;
          if (browserTarget() && isHostModule(spec)) continue;
          if (canonicalBuiltinModule(spec) === null && !processModuleAliasRequire7(spec, null)) {
            // Binding-less by construction — same require-site throw
            // channel as the statement-level form above.
            if (probeNodeRequireRefusal(sf.fileName, spec) === null) {
              diags.push(unsupportedDiag("SC1010", loc, unsupportedModuleFeatureOf(spec)));
            }
          }
          continue;
        }
      }
    }
  }

  // Node's evaluation order: depth-first postorder from the entry, each
  // module once, back-edges answered from the cache (a module already
  // evaluating is skipped) — which the guarded %init calls reproduce
  // exactly. Cycles are admitted only where Node's partially-initialized
  // semantics are UNOBSERVABLE (JS's partial-initialization is otherwise a
  // silent-misbehavior trap, so SC1016 stays for the rest):
  //  - a DIRECT SELF-IMPORT (the package self-name reference resolving to
  //    the importing module itself — Node's self-reference rule): the
  //    imported bindings alias the module's OWN top-level bindings with
  //    identical timing, evaluation happens once — always benign;
  //  - a back edge the shared admission engine (makeCycleAdmission)
  //    clears: the cheap per-edge rule (nothing binds, or only namespace
  //    objects bound to bare-statement uses — no read can hit TDZ or a
  //    stale slot) or the DECLARATION-ONLY INIT WINDOW analysis (the
  //    benign-cycle admission block: every module of the cycle's
  //    strongly-connected component has an inert top level and the
  //    closing edge's bindings are used only in deferred positions, so no
  //    read can execute before every member initialized).
  const cycleAdmissionReason = makeCycleAdmission(program, (sf) => edges.get(sf) ?? []);
  const order: ts.SourceFile[] = [];
  const state = new Map<ts.SourceFile, "visiting" | "done">();
  const stack: string[] = [];
  const visit = (sf: ts.SourceFile): void => {
    state.set(sf, "visiting");
    stack.push(sf.fileName);
    for (const e of edges.get(sf) ?? []) {
      if (e.dep === sf) continue; // self-import: a Node cache hit, not a cycle
      const s = state.get(e.dep);
      if (s === "done") continue;
      if (s === "visiting") {
        // A back-edge: Node answers it from the cache (the module is
        // already evaluating) — benign exactly when nothing can observe
        // the partial initialization through this edge's bindings, by the
        // cheap per-edge rule or the declaration-only init window rule.
        const reason = cycleAdmissionReason(sf, e);
        if (reason !== null) {
          const cycleStart = stack.indexOf(e.dep.fileName);
          const cycle = [...stack.slice(cycleStart), e.dep.fileName].join(" → ");
          diags.push(
            unsupportedDiag(
              "SC1016",
              { file: e.dep.fileName, start: 0, end: 0 },
              `circular imports (${cycle}; ${reason})`,
            ),
          );
        }
        continue;
      }
      visit(e.dep);
    }
    stack.pop();
    state.set(sf, "done");
    order.push(sf);
  };
  visit(entry);

  // The startup crash Node's RESOLUTION phase reports: modules resolve
  // their request specifiers in source order, children linking depth-first
  // as each resolves (ModuleJob.syncLink) — a preorder walk over the
  // resolved edges, statement-interleaved, so the first refusal found here
  // is the one Node reports. Refusal candidates in modules the entry never
  // reaches keep their compile-fence fallback instead (Node never resolves
  // them). A found resolution crash wins over the CJS link check below:
  // Node's fetch/resolve phase runs before instantiate.
  let resolveCrash: StartupCrash | null = null;
  {
    const seen = new Set<ts.SourceFile>();
    const walk = (sf: ts.SourceFile): StartupCrash | null => {
      if (seen.has(sf)) return null;
      seen.add(sf);
      const steps: { pos: number; dep?: ts.SourceFile; crash?: StartupCrash }[] = [
        ...(depPositions.get(sf) ?? []),
        ...(refusals.get(sf) ?? []).map((r) => ({ pos: r.pos, crash: r.crash })),
      ].sort((a, b) => a.pos - b.pos);
      for (const step of steps) {
        if (step.crash !== undefined) return step.crash;
        if (step.dep !== undefined && step.dep !== sf) {
          const hit = walk(step.dep);
          if (hit !== null) return hit;
        }
      }
      return null;
    };
    resolveCrash = walk(entry);
    // The crash channel engages only for programs that OTHERWISE pass
    // preflight: when any other diagnostic already fails the build, every
    // refusal keeps its compile-fence fallback instead — the report names
    // each import's story rather than silently dropping edges whose crash
    // will never compile. (No reachable refusal → same: fallbacks only.)
    if (resolveCrash === null || diags.length > 0) {
      resolveCrash = null;
      for (const cands of refusals.values()) {
        for (const c of cands) diags.push(c.fallback);
      }
    }
  }

  const linkCrash = resolveCrash !== null
    ? null
    : earlierLinkCrash(
        order,
        cjsNamedImportLinkCheck(program, entry, order, diags),
        esmNamedImportLinkCheck(program, entry, order, diags),
      );

  frontendStamp("preflight.structure");
  return { diags, moduleOrder: order, startupCrash: resolveCrash ?? linkCrash };
}

/* ── the CJS named-import link check ─────────────────────────────────────
 * Node builds a CommonJS module's ESM facade from its LEXER (cjs-lexer.ts
 * mirrors it), never from execution — so a named import the checker binds
 * happily can still fail Node's instantiate phase with a SyntaxError,
 * thrown before ANY module in the graph evaluates. The checker's word is
 * NOT Node's word exactly here, and shipping the checker's answer is the
 * silent-divergence trap (`module.exports = { a: 7 }` served `a` where
 * Node refuses the program). This walk asks Node's question at compile
 * time, in Node's exact ORDER, and answers with Node's exact message. */

interface BadCjsImport {
  /** The export name requested from the CJS module. */
  exportName: string;
  /** The import specifier as written. */
  spec: string;
  /** The failing name token (`a` in `import { a }` / `export { a } from`,
   * the PROPERTY name in the aliased forms). */
  nameNode: ts.Node;
  sf: ts.SourceFile;
}

/** Walks the entry's ESM instantiate graph exactly as V8 does — children
 * in request order, each module's own imports checked AFTER its children
 * (postorder), regular imports sorted by LOCAL name (code units), then
 * `export ... from` re-exports in source order — and answers the first
 * named import of a lexer-INVISIBLE CommonJS export as Node's link-time
 * SyntaxError (the caller compiles the program to that startup crash).
 * ESM modules OUTSIDE the instantiate graph (reached only through
 * require() of an ES module from CommonJS) instantiate mid-evaluation in
 * Node, where the SyntaxError interleaves with output already produced —
 * not modeled: those get a pointed fence instead. */
function cjsNamedImportLinkCheck(
  program: ts.Program,
  entry: ts.SourceFile,
  moduleOrder: ts.SourceFile[],
  diags: ScrDiagnostic[],
): StartupCrash | null {
  const lexMemo = new Map<ts.SourceFile, Set<string>>();
  // Project specifiers resolve as ever; aliases and package.json-mediated
  // edges (#alias/self-name) join relative imports so
  // a named import THROUGH one of a CommonJS module keeps Node's lexer
  // check. Builtin/npm targets contribute nothing here — except opted-in
  // --npm-static packages, whose CJS entries face Node's lexer exactly
  // like program CJS files (their JS IS the program now).
  const resolveEdge = (from: ts.SourceFile, spec: string): ts.SourceFile | null => {
    const project = resolveImport7(program, from, spec);
    if (project !== null) return project;
    const npmStatic = npmStaticDepSf7(program, from, spec);
    return npmStatic;
  };
  // Reexport targets union in only when they resolve to CommonJS program
  // files (Node's cjsPreparseModuleExports rule).
  const resolveCjsDep = (from: ts.SourceFile, spec: string): ts.SourceFile | null => {
    const dep = resolveImport7(program, from, spec, "require") ?? npmStaticDepSf7(program, from, spec, "require");
    return dep !== null && isCjsJsFile7(dep, program) ? dep : null;
  };
  const visible = (dep: ts.SourceFile, name: string): boolean =>
    // `default` is the module.exports binding itself — always provided.
    // The program already owns native source ASTs; reuse them without
    // starting another syntax session or reparsing their source text.
    name === "default" || cjsVisibleNames(dep, cjsLexedExportsOfFile, resolveCjsDep, lexMemo).has(name);

  /** The statement's resolved LOCAL CommonJS dependency, when it is an
   * import/re-export from one. */
  const cjsDepOf = (sf: ts.SourceFile, spec: string): ts.SourceFile | null => {
    const dep = resolveEdge(sf, spec);
    return dep !== null && isCjsJsFile7(dep, program) ? dep : null;
  };

  /** The first lexer-invisible CJS name request of ONE module, in V8's
   * check order: all regular named imports sorted by local binding name,
   * then `export { x } from` elements in source order. */
  const firstInvisibleOf = (sf: ts.SourceFile): BadCjsImport | null => {
    const entries: { local: string; exportName: string; nameNode: ts.Node; spec: string; dep: ts.SourceFile }[] = [];
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) || stmt.moduleSpecifier === undefined || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
      const clause = stmt.importClause;
      if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
      const spec = stmt.moduleSpecifier.text;
      const dep = cjsDepOf(sf, spec);
      if (dep === null) continue;
      for (const e of clause.namedBindings.elements) {
        if (e.isTypeOnly) continue;
        const nameNode = e.propertyName ?? e.name;
        entries.push({ local: e.name.text, exportName: nameNode.text, nameNode, spec, dep });
      }
    }
    entries.sort((a, b) => (a.local < b.local ? -1 : a.local > b.local ? 1 : 0));
    for (const e of entries) {
      if (!visible(e.dep, e.exportName)) return { exportName: e.exportName, spec: e.spec, nameNode: e.nameNode, sf };
    }
    for (const stmt of sf.statements) {
      if (!ts.isExportDeclaration(stmt) || stmt.isTypeOnly) continue;
      if (stmt.moduleSpecifier === undefined || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
      if (!stmt.exportClause || !ts.isNamedExports(stmt.exportClause)) continue;
      const spec = stmt.moduleSpecifier.text;
      const dep = cjsDepOf(sf, spec);
      if (dep === null) continue;
      for (const e of stmt.exportClause.elements) {
        if (e.isTypeOnly) continue;
        const nameNode = e.propertyName ?? e.name;
        if (!visible(dep, nameNode.text)) return { exportName: nameNode.text, spec, nameNode, sf };
      }
    }
    return null;
  };

  // The instantiate graph: from an ESM entry, every import/re-export
  // request in source order, recursing into ESM dependencies only (CJS
  // and JSON modules are leaves — their own requires never join V8's
  // linking). A CommonJS ENTRY has no instantiate phase at all.
  const visited = new Set<ts.SourceFile>();
  const dfs = (sf: ts.SourceFile): BadCjsImport | null => {
    if (visited.has(sf)) return null;
    visited.add(sf);
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) && !(ts.isExportDeclaration(stmt) && !stmt.isTypeOnly)) continue;
      if (ts.isExportDeclaration(stmt) && isPrunedNpmReexport(program, stmt)) continue;
      if (ts.isImportDeclaration(stmt) && stmt.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const specNode = stmt.moduleSpecifier;
      if (specNode === undefined || !ts.isStringLiteral(specNode)) continue;
      const spec = specNode.text;
      const dep = resolveEdge(sf, spec);
      if (dep === null || dep.fileName.endsWith(".json") || !isNodeEsmFile7(dep, program)) continue;
      const bad = dfs(dep);
      if (bad !== null) return bad;
    }
    return firstInvisibleOf(sf);
  };
  const bad = isNodeEsmFile7(entry, program) ? dfs(entry) : null;

  // ESM modules only require() reaches: same invisibility, but Node's
  // SyntaxError fires mid-evaluation at the require — a pointed fence
  // instead of a mismodeled crash position.
  for (const sf of moduleOrder) {
    if (!isNodeEsmFile7(sf, program) || visited.has(sf)) continue;
    const b = firstInvisibleOf(sf);
    if (b !== null) {
      diags.push(
        unsupportedDiag(
          "SC1013",
          locOf7(b.nameNode),
          `a named import of a CommonJS export Node's lexer cannot detect, reached through require() of an ES module (Node throws its SyntaxError mid-evaluation at that require; import the CommonJS module's default and read members off it instead)`,
        ),
      );
    }
  }
  if (bad === null) return null;

  // Node's message: V8's generic missing-export SyntaxError, rewritten to
  // the CommonJS hint form only when the failing SPECIFIER STRING is also
  // one of the ENTRY module's own requests and the entry's resolution of
  // it is CommonJS (module_job.js consults the ROOT job's moduleRequests/
  // commonJsDeps — a deep module's failure keeps the generic wording).
  let flavored = false;
  for (const stmt of entry.statements) {
    if (!ts.isImportDeclaration(stmt) && !(ts.isExportDeclaration(stmt) && !stmt.isTypeOnly)) continue;
    if (ts.isImportDeclaration(stmt) && stmt.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    const specNode = stmt.moduleSpecifier;
    if (specNode === undefined || !ts.isStringLiteral(specNode) || specNode.text !== bad.spec) continue;
    if (cjsDepOf(entry, bad.spec) !== null) {
      flavored = true;
      break;
    }
  }
  const loc = locOf7(bad.nameNode);
  if (!flavored) {
    return { message: `The requested module '${bad.spec}' does not provide an export named '${bad.exportName}'`, className: "%SyntaxError", loc };
  }
  // The destructuring hint: Node regexes the failing name's SOURCE LINE
  // for its brace group (greedy, first `{` to last `}` on the line) and
  // swaps ` as ` for `: ` — reproduced byte for byte, quirks included
  // (multi-line import statements simply lose the hint).
  const text = bad.sf.text;
  const pos = bad.nameNode.getStart(bad.sf);
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
  const lineEnd = text.indexOf("\n", pos);
  let line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd);
  if (line.endsWith("\r")) line = line.slice(0, -1);
  const braces = /{.*}/.exec(line);
  const destructuring = braces === null ? null : braces[0].replace(/\s+as\s+/g, ": ");
  return {
    message:
      `Named export '${bad.exportName}' not found. The requested module '${bad.spec}' is a CommonJS module, which may not support all module.exports as named exports.\n` +
      "CommonJS modules can always be imported via the default export, for example using:\n\n" +
      `import pkg from '${bad.spec}';\n` +
      (destructuring !== null ? `const ${destructuring} = pkg;\n` : ""),
    className: "%SyntaxError",
    loc,
  };
}

/* ── the native ESM named-import link check ─────────────────────────────
 * TypeScript accepts `import { Shape } from "./types.ts"` when Shape is an
 * interface or type alias: the checker is answering a TYPE question. Node's
 * ESM linker asks a VALUE question instead. Because Node 24's strip-only
 * execution leaves that import request in the module graph, the request
 * fails before any module evaluates unless the source uses `import type`.
 *
 * Keep this separate from cjsNamedImportLinkCheck. CommonJS exports are
 * determined by Node's source lexer and have their own interop message and
 * ordering rules; native ESM exports come from the resolved TypeScript
 * module symbol and use Node's generic missing-export SyntaxError. */
interface BadEsmImport {
  exportName: string;
  spec: string;
  nameNode: ts.Node;
  sf: ts.SourceFile;
}

interface EsmNamedImportLinkAnalysis {
  crash: StartupCrash | null;
  visited: Set<ts.SourceFile>;
  firstMissingOf: (sf: ts.SourceFile) => BadEsmImport | null;
}

/** Node's strip-only loader exposes an empty `default` export for a default
 * interface only when the `.ts` file is in an ambiguous (typeless) package
 * scope. Explicitly ESM files (`.mts` and `.mjs`) and `.ts` files in a
 * `"type": "module"` package do not get that placeholder. */
function hasNodeTsDefaultInterfacePlaceholder7(sf: ts.SourceFile): boolean {
  return sf.fileName.endsWith(".ts") && nearestPackageType(sf.fileName) === null;
}

/** Finds the first native-ESM link failure in the static module graph rooted
 * at `entry`. This is used both for startup linking of the entry graph and
 * for dynamic imports: a dynamically loaded graph rejects its import promise
 * at this same link point instead of running any module body. */
function analyzeEsmNamedImportLinks(
  program: ts.Program,
  entry: ts.SourceFile,
): EsmNamedImportLinkAnalysis {
  const checker = program.getTypeChecker();
  const resolveEdge = (from: ts.SourceFile, spec: string): ts.SourceFile | null => {
    const project = resolveImport7(program, from, spec);
    if (project !== null) return project;
    return npmStaticDepSf7(program, from, spec);
  };

  const runtimeExport = (
    dep: ts.SourceFile,
    name: string,
    seenModules: ReadonlySet<ts.SourceFile> = new Set(),
  ): ts.Symbol | undefined => {
    if (seenModules.has(dep)) return undefined;
    const nextSeen = new Set(seenModules);
    nextSeen.add(dep);
    const module = checker.getSymbolAtLocation(dep);
    const exported = module?.getExports().get(ts.escapeLeadingUnderscores(name));
    if (exported !== undefined) {
      let resolved = exported;
      const seenSymbols = new Set<ts.Symbol>();
      while ((resolved.flags & ts.SymbolFlags.Alias) !== 0 && !seenSymbols.has(resolved)) {
        seenSymbols.add(resolved);
        resolved = checker.getAliasedSymbol(resolved);
      }
      if (resolved.flags & ts.SymbolFlags.Value) return resolved;
      // Node's strip-only TypeScript loader materializes a direct `export
      // default interface X {}` as an empty default export in an ambiguous
      // `.ts` file. The checker correctly classifies the declaration as
      // type-only, but the native ESM linker sees the runtime placeholder.
      if (
        name === "default" &&
        hasNodeTsDefaultInterfacePlaceholder7(dep) &&
        checker.declarationsOf(resolved).some(
          (declaration) =>
            ts.isInterfaceDeclaration(declaration) &&
            ts.getModifiers(declaration)?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) === true &&
            ts.getModifiers(declaration)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true,
        )
      ) {
        return resolved;
      }
      return undefined;
    }

    // TypeScript 7's client-side module symbol exposes the module's own
    // export table but not names contributed by `export *`. Follow those
    // source edges explicitly, applying the ESM ambiguity rule: the same
    // resolved symbol may arrive through multiple stars, while distinct
    // symbols make the name unavailable. `default` never star-reexports.
    if (name === "default") return undefined;
    let starExport: ts.Symbol | undefined;
    for (const stmt of dep.statements) {
      if (!ts.isExportDeclaration(stmt) || stmt.isTypeOnly || stmt.exportClause !== undefined) continue;
      if (stmt.moduleSpecifier === undefined || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
      const target = resolveEdge(dep, stmt.moduleSpecifier.text);
      if (target === null || target.fileName.endsWith(".json") || !isNodeEsmFile7(target, program)) continue;
      const candidate = runtimeExport(target, name, nextSeen);
      if (candidate === undefined) continue;
      if (starExport !== undefined && starExport !== candidate) return undefined;
      starExport = candidate;
    }
    return starExport;
  };

  const firstMissingOf = (sf: ts.SourceFile): BadEsmImport | null => {
    const imports: { local: string; exportName: string; spec: string; nameNode: ts.Node; dep: ts.SourceFile }[] = [];
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
      const clause = stmt.importClause;
      if (clause === undefined || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const spec = stmt.moduleSpecifier.text;
      const dep = resolveEdge(sf, spec);
      if (dep === null || dep.fileName.endsWith(".json") || !isNodeEsmFile7(dep, program)) continue;
      if (clause.name !== undefined) {
        imports.push({ local: clause.name.text, exportName: "default", spec, nameNode: clause.name, dep });
      }
      if (clause.namedBindings === undefined || !ts.isNamedImports(clause.namedBindings)) continue;
      for (const element of clause.namedBindings.elements) {
        if (element.isTypeOnly) continue;
        // Browser target: the page's bundler (esbuild/Vite, isolatedModules) erases an import whose binding is only a type,
        // so it never reaches the linker; Node's type stripping keeps it and fails to link. Follow the bundler there.
        if (browserTarget()) {
          let target = checker.getSymbolAtLocation(element.name);
          if (target && (target.flags & ts.SymbolFlags.Alias) !== 0) target = checker.getAliasedSymbol(target);
          if (target && (target.flags & ts.SymbolFlags.Value) === 0) continue;
        }
        const nameNode = element.propertyName ?? element.name;
        imports.push({
          local: element.name.text,
          exportName: nameNode.text,
          spec,
          nameNode,
          dep,
        });
      }
    }
    // Node checks regular named requests in local-binding order. Keeping the
    // same order as the CommonJS linker matters when one statement asks for
    // more than one erased TypeScript export.
    imports.sort((a, b) => (a.local < b.local ? -1 : a.local > b.local ? 1 : 0));
    for (const request of imports) {
      if (runtimeExport(request.dep, request.exportName) === undefined) {
        return {
          exportName: request.exportName,
          spec: request.spec,
          nameNode: request.nameNode,
          sf,
        };
      }
    }

    for (const stmt of sf.statements) {
      if (!ts.isExportDeclaration(stmt) || stmt.isTypeOnly) continue;
      const moduleSpecifier = stmt.moduleSpecifier;
      const exportClause = stmt.exportClause;
      if (moduleSpecifier === undefined || exportClause === undefined) continue;
      if (!ts.isStringLiteral(moduleSpecifier) || !ts.isNamedExports(exportClause)) continue;
      const spec = moduleSpecifier.text;
      const dep = resolveEdge(sf, spec);
      if (dep === null || dep.fileName.endsWith(".json") || !isNodeEsmFile7(dep, program)) continue;
      for (const element of exportClause.elements) {
        if (element.isTypeOnly) continue;
        const nameNode = element.propertyName ?? element.name;
        if (runtimeExport(dep, nameNode.text) === undefined) {
          return { exportName: nameNode.text, spec, nameNode, sf };
        }
      }
    }
    return null;
  };

  // The ESM instantiate graph is the same depth-first graph used by the CJS
  // linker: dependencies are linked before the importing module, and a
  // CommonJS/JSON target is a leaf for this native-export check.
  const visited = new Set<ts.SourceFile>();
  const dfs = (sf: ts.SourceFile): BadEsmImport | null => {
    if (visited.has(sf)) return null;
    visited.add(sf);
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) && !(ts.isExportDeclaration(stmt) && !stmt.isTypeOnly)) continue;
      if (ts.isExportDeclaration(stmt) && isPrunedNpmReexport(program, stmt)) continue;
      if (ts.isImportDeclaration(stmt) && stmt.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const moduleSpecifier = stmt.moduleSpecifier;
      if (moduleSpecifier === undefined || !ts.isStringLiteral(moduleSpecifier)) continue;
      const dep = resolveEdge(sf, moduleSpecifier.text);
      if (dep === null || dep.fileName.endsWith(".json") || !isNodeEsmFile7(dep, program)) continue;
      const bad = dfs(dep);
      if (bad !== null) return bad;
    }
    return firstMissingOf(sf);
  };

  // Native ESM linking itself starts only from an ESM entry. The caller
  // supplies dynamic-only roots here too; each such root gets its own
  // promise rejection rather than a startup crash.
  const bad = isNodeEsmFile7(entry, program) ? dfs(entry) : null;
  if (bad !== null) {
    return {
      crash: {
        message: `The requested module '${bad.spec}' does not provide an export named '${bad.exportName}'`,
        className: "%SyntaxError",
        loc: locOf7(bad.nameNode),
      },
      visited,
      firstMissingOf,
    };
  }

  return { crash: null, visited, firstMissingOf };
}

export function esmNamedImportLinkCrash(
  program: ts.Program,
  entry: ts.SourceFile,
): StartupCrash | null {
  return analyzeEsmNamedImportLinks(program, entry).crash;
}

function esmNamedImportLinkCheck(
  program: ts.Program,
  entry: ts.SourceFile,
  moduleOrder: ts.SourceFile[],
  diags: ScrDiagnostic[],
): StartupCrash | null {
  const analysis = analyzeEsmNamedImportLinks(program, entry);
  if (analysis.crash !== null) return analysis.crash;

  // A CommonJS entry can synchronously require an ESM graph. Node links that
  // graph at the require site, after the CommonJS module has already begun
  // evaluating, so this cannot use startupCrash (which would move the error
  // before earlier output). Keep the compile-time fence used by the CJS link
  // checker for the analogous mid-evaluation failure instead.
  for (const sf of moduleOrder) {
    if (!isNodeEsmFile7(sf, program) || analysis.visited.has(sf)) continue;
    const childFailure = analysis.firstMissingOf(sf);
    if (childFailure !== null) {
      diags.push(
        unsupportedDiag(
          "SC1013",
          locOf7(childFailure.nameNode),
          "a named import of an unavailable export in an ES module reached through require() (Node throws its SyntaxError mid-evaluation at that require; make the import match the module's runtime exports)",
        ),
      );
    }
  }
  return null;
}

/** Both named-export link checks run independently because their export
 * questions are different (Node's CJS lexer versus TypeScript's value
 * symbols). Their first failures still share one Node instantiate order: the
 * module postorder established by preflight, then regular named imports by
 * local binding name, then source-order re-exports. Pick the earlier result
 * so a native ESM failure in a child cannot be hidden by a CJS failure in a
 * later parent. */
function earlierLinkCrash(
  moduleOrder: ts.SourceFile[],
  first: StartupCrash | null,
  second: StartupCrash | null,
): StartupCrash | null {
  if (first === null) return second;
  if (second === null) return first;
  const moduleIndex = new Map(moduleOrder.map((sf, index) => [sf.fileName, index]));
  const firstIndex = moduleIndex.get(first.loc.file) ?? Number.MAX_SAFE_INTEGER;
  const secondIndex = moduleIndex.get(second.loc.file) ?? Number.MAX_SAFE_INTEGER;
  if (firstIndex !== secondIndex) return firstIndex < secondIndex ? first : second;
  if (first.loc.start !== second.loc.start) {
    const sf = moduleOrder[firstIndex];
    if (sf === undefined) return first.loc.start < second.loc.start ? first : second;
    const rank = (crash: StartupCrash): [number, number] => {
      const entries: { local: string; start: number; kind: 0 | 1 }[] = [];
      for (const stmt of sf.statements) {
        if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
          const clause = stmt.importClause;
          if (clause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
          if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
            for (const element of clause.namedBindings.elements) {
              if (!element.isTypeOnly) {
                entries.push({
                  local: element.name.text,
                  start: (element.propertyName ?? element.name).getStart(sf),
                  kind: 0,
                });
              }
            }
          }
        }
      }
      entries.sort((a, b) => (a.local < b.local ? -1 : a.local > b.local ? 1 : 0));
      const direct = entries.findIndex((entry) => entry.start === crash.loc.start);
      if (direct >= 0) return [0, direct];
      let reexport = 0;
      for (const stmt of sf.statements) {
        const exportClause = ts.isExportDeclaration(stmt) ? stmt.exportClause : undefined;
        if (!ts.isExportDeclaration(stmt) || stmt.isTypeOnly || exportClause === undefined || !ts.isNamedExports(exportClause)) continue;
        for (const element of exportClause.elements) {
          if (!element.isTypeOnly && (element.propertyName ?? element.name).getStart(sf) === crash.loc.start) {
            return [1, reexport];
          }
          if (!element.isTypeOnly) reexport++;
        }
      }
      return [2, crash.loc.start];
    };
    const firstRank = rank(first);
    const secondRank = rank(second);
    if (firstRank[0] !== secondRank[0]) return firstRank[0] < secondRank[0] ? first : second;
    return firstRank[1] <= secondRank[1] ? first : second;
  }
  return first;
}

/* node's builtin-module name list, for the SC1010 wording decision ("the
 * 'fs' module" vs the generic package message) — shared verbatim with the
 * retired 5.9.3 lane's builtinModules use. */
const nodeBuiltinNames: ReadonlySet<string> = new Set(builtinModules);

/* ── the lowering-facing surface ─────────────────────────────────────────
 * A family of world-typed helpers the LOWERING imports (require
 * recognizers, the CJS export-identity analysis, ordered imports,
 * resolution, locations), exported under the names the 5.9.3 program.ts
 * established (the phase-2 port kept every spelling); the world-neutral
 * helpers re-export from their focused modules. */

export {
  ambientDtsPath,
  fallbackDtsPath,
  isNodeTypesPath,
  overridesDtsPath,
} from "./dts-paths.js";

export {
  builtinDefaultImportModule,
  canonicalBuiltinModule,
  SUPPORTED_BUILTIN_MODULES,
} from "./builtin-modules.js";

export {
  npmPackageNameOf,
  workspacePackageOfPath,
} from "./workspace-registry.js";

export {
  requireSpecOf7 as requireSpecOf,
  isRequireStatement7 as isRequireStatement,
  requiresOf7 as requiresOf,
  isNodeEsmFile7 as isNodeEsmFile,
  resolveImport7 as resolveImport,
  resolveNpmImport7 as resolveNpmImport,
  locOf7 as locOf,
};

/** True for JavaScript source files (.js/.mjs/.cjs) — the files whose
 * types come entirely from inference (checkJs + JSDoc) and whose classes
 * declare fields by constructor assignment. */
export function isJsSourceFile(sf: ts.SourceFile): boolean {
  return isJsSourceFileName(sf.fileName);
}

/** A file whose refusals become throws at run time instead of failing the build: JavaScript, and with experimentalTsFences
 * TypeScript too (partial builds). */
export const defersRefusals = (sf: ts.SourceFile): boolean => isJsSourceFile(sf) || tsFencesEnabled();

/** JavaScript source on the native page lane with native any (experimentalTsNativeAny): there the checker's types of
 * values it inferred from JavaScript are descriptions, so a slot holds what JavaScript would put in it. */
export const untypedPageJs = (node: ts.Node): boolean =>
  nativePageWithoutEngine() && nativeAnyEnabled() && isJsSourceFile(node.getSourceFile());

/** `import type …` declarations and named clauses whose every element is
 * `type`-qualified are ERASED by tsc at emit — Node's module graph has no
 * edge there, so module order, cycle detection, init calls, and the
 * startup-refusal probe must not count them either (zod v4's core modules
 * are "cyclic" only through `import type * as ns` namespaces — 27 phantom
 * SC1016 sites against 1 real value-level cycle; and a type-only import
 * of a module Node cannot resolve is NOT a startup crash — Node never
 * resolves it). Originated as the provenance-sources pilot's flag-gated
 * prototype (SCRIPTC_TYPE_ONLY_EDGES), promoted to always-on with the
 * full-suite differential green. Side-effect imports (no clause) stay
 * real edges. */
function erasedTypeOnlyImport(stmt: ts.ImportDeclaration): boolean {
  const clause = stmt.importClause;
  if (clause === undefined) return false; // side-effect import: a real edge
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true;
  return (
    clause.name === undefined &&
    clause.namedBindings !== undefined &&
    ts.isNamedImports(clause.namedBindings) &&
    clause.namedBindings.elements.length > 0 &&
    clause.namedBindings.elements.every((e) => e.isTypeOnly)
  );
}

/** The re-export twin: `export { type X } from "./m"` with every element
 * `type`-qualified erases at emit exactly like `export type { X } from`
 * (which stmt.isTypeOnly already covers) — no module edge. */
function erasedTypeOnlyReexport(stmt: ts.ExportDeclaration): boolean {
  return (
    stmt.exportClause !== undefined &&
    ts.isNamedExports(stmt.exportClause) &&
    stmt.exportClause.elements.length > 0 &&
    stmt.exportClause.elements.every((e) => e.isTypeOnly)
  );
}

/** A file's import declarations — and value re-exports with a specifier
 * (`export { x } from "./y.js"`, `export * from "./y.js"`), which Node
 * evaluates exactly like imports — in SOURCE ORDER, each with its resolved
 * user-module dependency (null for npm/builtin/JSON specifiers — those are
 * not module-order edges). The per-file %init header (lowerFileInit) uses
 * this to interleave island imports with user-module init calls exactly
 * where Node would evaluate them. CommonJS require statements are
 * deliberately NOT here: Node evaluates a require AT ITS STATEMENT, inline
 * in the module body, so the statement lowering emits their guarded %init
 * calls in place instead of hoisting them. */
export function orderedImportsOf(
  program: ts.Program,
  sf: ts.SourceFile,
): { stmt: ts.Statement; dep: ts.SourceFile | null }[] {
  const out: { stmt: ts.Statement; dep: ts.SourceFile | null }[] = [];
  for (const stmt of sf.statements) {
    if (ts.isExportDeclaration(stmt) && isPrunedNpmReexport(program, stmt)) continue;
    if (ts.isExportDeclaration(stmt) && (stmt.isTypeOnly || erasedTypeOnlyReexport(stmt) || !stmt.moduleSpecifier)) continue;
    if (!ts.isImportDeclaration(stmt) && !ts.isExportDeclaration(stmt)) continue;
    if (ts.isImportDeclaration(stmt) && erasedTypeOnlyImport(stmt)) continue;
    if (!stmt.moduleSpecifier || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const spec = stmt.moduleSpecifier.text;
    // Every project edge (relative, tsconfig alias, #alias, or self-name)
    // resolves to the same dep so the importer's %init header calls theirs.
    // Builtin and npm bare specifiers stay null — EXCEPT opted-in --npm-static
    // packages, whose entries are program modules the header must init.
    // Browser target: host modules (the page's JavaScript) are never program edges.
    const dep = isHostModule(spec) ? null : resolveImport7(program, sf, spec) ?? npmStaticDepSf7(program, sf, spec);
    const isJson = dep !== null && dep.fileName.endsWith(".json");
    out.push({ stmt, dep: isJson ? null : dep });
  }
  return out;
}

/** The program source file a bare specifier reaches when it names an
 * opted-in --npm-static package (the shipped-JS entry preflight admitted
 * as a module edge), else null. No offender reporting here — preflight
 * already classified the import; this is the lookup the module-order and
 * lowering paths share. */
export function npmStaticDepSf7(program: ts.Program, sf: ts.SourceFile, spec: string, resolutionKind: "import" | "require" = "import"): ts.SourceFile | null {
  if (!npmStaticActive() || isRelativeSpecifier(spec)) return null;
  if (spec.startsWith("node:") || spec.startsWith("#")) return null;
  const npm = resolveNpmImport7(sf.fileName, spec, resolutionKind);
  if (npm === null || !isNpmStaticPackage(npm.packageName)) return null;
  if (!isJsSourceFileName(npm.typesFile)) return null;
  return program.getSourceFile(npm.typesFile) ?? null;
}

/** True when `expr` is the `module.exports` property access. */
export function isModuleExportsAccess(expr: ts.Expression): expr is ts.PropertyAccessExpression {
  return (
    ts.isPropertyAccessExpression(expr) &&
    !expr.questionDotToken &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "module" &&
    expr.name.text === "exports"
  );
}

/** Classifies a statement as a CommonJS EXPORT assignment:
 *   - table:  `module.exports = { ... }` — the whole export table at once
 *             (obj is null when the RHS is not an object literal — the
 *             recognized-but-unsupported form, fenced by the caller);
 *   - member: `exports.f = <expr>` / `module.exports.f = <expr>`.
 * Null for everything else. Callers gate on top-level position in a JS
 * module file — these forms anywhere else keep their generic fences. */
export function cjsExportAssignmentOf(stmt: ts.Statement):
  | { kind: "table"; obj: ts.ObjectLiteralExpression | null; expr: ts.BinaryExpression }
  | { kind: "member"; name: ts.MemberName; value: ts.Expression; expr: ts.BinaryExpression }
  | null {
  if (!ts.isExpressionStatement(stmt)) return null;
  const e = stmt.expression;
  if (!ts.isBinaryExpression(e) || e.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return null;
  if (isModuleExportsAccess(e.left)) {
    return { kind: "table", obj: ts.isObjectLiteralExpression(e.right) ? e.right : null, expr: e };
  }
  if (ts.isPropertyAccessExpression(e.left) && !e.left.questionDotToken) {
    const recv = e.left.expression;
    const isExports = ts.isIdentifier(recv) && recv.text === "exports";
    if (isExports || isModuleExportsAccess(recv)) {
      return { kind: "member", name: e.left.name, value: e.right, expr: e };
    }
  }
  return null;
}

/** Why Node would DISCARD this CommonJS export statement, or null when it
 * survives (Node's export-object identity rules — checker-free, pure
 * AST): `module.exports = {...}` REPLACES the export object, so members
 * attached before it (either spelling), any earlier table, and
 * `exports.f =` after it (exports still references the replaced object)
 * are never seen by importers. Lowering fences these instead of shipping
 * the checker's everything-is-live answer — the checker/runtime split is
 * exactly the silent-divergence trap. */
export function cjsExportDiscardReason(stmt: ts.Statement): string | null {
  const sf = stmt.parent;
  if (!ts.isSourceFile(sf)) return null;
  const mine = cjsExportAssignmentOf(stmt);
  if (!mine) return null;
  const stmts = sf.statements;
  let lastTable = -1;
  for (let i = 0; i < stmts.length; i++) {
    if (cjsExportAssignmentOf(stmts[i]!)?.kind === "table") lastTable = i;
  }
  if (lastTable < 0) return null;
  const myIdx = stmts.indexOf(stmt as never);
  if (mine.kind === "table") {
    return myIdx < lastTable
      ? "multiple 'module.exports =' assignments (Node keeps only the last one — this table is discarded)"
      : null;
  }
  if (myIdx < lastTable) {
    return "export members attached before a 'module.exports =' assignment (Node replaces the export object — importers never see this member; attach it to module.exports AFTER the table)";
  }
  const left = mine.expr.left as ts.PropertyAccessExpression;
  return ts.isIdentifier(left.expression) && left.expression.text === "exports"
    ? "'exports.f =' after a 'module.exports =' assignment ('exports' still references the replaced object — Node discards this member; write module.exports.f instead)"
    : null;
}

/** The object literal a `module.exports = <expr>` statement's RHS
 * RESOLVES to (syntactically): the literal itself; `new Proxy(target,
 * handler)` — Node programs export identity-forwarding proxies over a
 * table, and the TARGET is the table (traps cannot run in a compiled
 * program: every member access is statically resolved against the
 * target's own type); or an identifier naming a top-level const whose
 * initializer is the literal. Null for everything else. */
export function cjsExportTargetLiteral(e: ts.Expression, sf: ts.SourceFile): ts.ObjectLiteralExpression | null {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (ts.isObjectLiteralExpression(e)) return e;
  if (
    ts.isNewExpression(e) &&
    ts.isIdentifier(e.expression) &&
    e.expression.text === "Proxy" &&
    (e.arguments?.length ?? 0) >= 1
  ) {
    return cjsExportTargetLiteral(e.arguments![0]!, sf);
  }
  if (ts.isIdentifier(e)) {
    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      if ((stmt.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
      for (const d of stmt.declarationList.declarations) {
        if (d.name !== undefined && ts.isIdentifier(d.name) && d.name.text === e.text && d.initializer) {
          let init: ts.Expression = d.initializer;
          while (ts.isParenthesizedExpression(init)) init = init.expression;
          return ts.isObjectLiteralExpression(init) ? init : null;
        }
      }
    }
  }
  return null;
}

/** The class expression a JS module's WHOLE export is (`module.exports =
 * class …{}`): the kept (last) top-level `module.exports =` statement's
 * paren-unwrapped RHS when it is a class expression, together with the
 * statement it sits in (in-file `module.exports` reads gate on source
 * order against it). Null when the kept export is anything else. */
export function cjsClassExprWholeExportOf(
  sf: ts.SourceFile,
): { classExpr: ts.ClassExpression; stmt: ts.Statement } | null {
  let last: { classExpr: ts.ClassExpression; stmt: ts.Statement } | null = null;
  for (const stmt of sf.statements) {
    const cjs = cjsExportAssignmentOf(stmt);
    if (!cjs || cjs.kind !== "table") continue;
    let rhs: ts.Expression = cjs.expr.right;
    while (ts.isParenthesizedExpression(rhs)) rhs = rhs.expression;
    // Any LATER table replaces the export object — a non-class one takes
    // the class answer back off the table.
    last = ts.isClassExpression(rhs) ? { classExpr: rhs, stmt } : null;
  }
  return last;
}

/** True when `obj` is the effective export-table literal of a JS module:
 * the object literal of a top-level `module.exports = { ... }` statement
 * directly, OR the RESOLVED TARGET of the module's kept `module.exports =`
 * statement (the identifier/Proxy forms — see cjsExportTargetLiteral).
 * The gate for the CJS export-property alias re-resolution
 * (resolveValueSymbol) and the accessor-read lift. */
export function isCjsExportTableLiteral(obj: ts.ObjectLiteralExpression): boolean {
  const assign = obj.parent;
  if (
    ts.isBinaryExpression(assign) &&
    assign.right === obj &&
    isModuleExportsAccess(assign.left) &&
    ts.isExpressionStatement(assign.parent) &&
    ts.isSourceFile(assign.parent.parent)
  ) {
    return isJsSourceFile(assign.parent.parent);
  }
  const decl = obj.parent;
  if (!ts.isVariableDeclaration(decl) || decl.initializer !== obj) return false;
  const sf = obj.getSourceFile();
  if (!isJsSourceFile(sf)) return false;
  for (const stmt of sf.statements) {
    const cjs = cjsExportAssignmentOf(stmt);
    if (cjs?.kind === "table" && cjsExportDiscardReason(stmt) === null) {
      return cjsExportTargetLiteral(cjs.expr.right, sf) === obj;
    }
  }
  return false;
}

/** A source rewrite every program load applies until it is cleared: the migration engine's edits (migrate/engine.ts),
 * for its verification checks and for a build that runs them as a preprocessor. It answers a file's new text, or
 * undefined to leave the file as it is. A load with one active never shares a checker host. */
let activeSourceRewrite: ((path: string, text: string) => string | undefined) | null = null;
let activeRewriteIdentity = "";
let unnamedRewrites = 0;
/** `identity` names the rewrite's edits for the executable cache, whose key otherwise knows the files on disk only. A
 * rewrite without one is never taken for another build's. */
export function setSourceRewrite(rewrite: ((path: string, text: string) => string | undefined) | null, identity?: string): void {
  activeSourceRewrite = rewrite;
  activeRewriteIdentity = rewrite ? identity ?? `${process.pid}-${Date.now()}-${++unnamedRewrites}` : "";
}

/** What names the source rewrite in force ("" for none). */
export function sourceRewriteIdentity(): string {
  return activeRewriteIdentity;
}

/** The source rewrite in force (a caller composing its own with it: a partial build inside a migrated one). */
export function getSourceRewrite(): ((path: string, text: string) => string | undefined) | null {
  return activeSourceRewrite;
}

/** A source file as the checker reads it: the active source rewrite, then the syntax rewrites (withSyntaxRewritten);
 * undefined when neither changes it. */
function shadowSource(path: string): string | undefined {
  if (!/\.(tsx|jsx|ts|mts|cts|js|mjs|cjs)$/.test(path)) return undefined;
  if (activeSourceRewrite === null && !legacyDecorators && !tsUntyped() && !/\.(tsx|jsx|[cm]?js)$/.test(path) && !(browserTarget() && llvmLaneTarget() && /(?<!\.d)\.m?ts$/.test(path))) return undefined;
  let text: string;
  try { text = virtualSource(path) ?? browserRead(path, "utf8"); } catch { return undefined; }
  const result = withSyntaxRewritten(path, activeSourceRewrite?.(path, text) ?? text);
  return result === text ? undefined : result;
}

/** Whether the project's tsconfig sets `experimentalDecorators` (itself or through `extends`). Set per program load. */
let legacyDecorators = false;
/** Whether the project's own tsconfig types a catch variable `any` (`useUnknownInCatchVariables: false`, or `strict: false`
 * without it). Set per program load. */
let catchIsAny = false;
export const projectCatchIsAny = (): boolean => catchIsAny;
/** What a project's `useUnknownInCatchVariables: false` does to the build. "annotated": its migration edits annotate every
 * catch variable the program reads (migrate's catch-any), so the setting changes nothing and the checker runs with it on.
 * "project": project-gen's own builds, which read the sources before those edits, check them as the project does. */
type CatchSetting = "refused" | "annotated" | "project";
let catchSetting: CatchSetting = "refused";
export const getCatchSetting = (): CatchSetting => catchSetting;
export const setCatchSetting = (to: CatchSetting): void => { catchSetting = to; };
/** Whether such a project also leaves imports to TypeScript's emit, which drops the ones used only as types. */
let elideImports = false;

/** A file's text (after the source rewrite) as the checker reads it: a .tsx or .jsx file's JSX rewritten into runtime
 * calls (jsx-rewrite.ts), and under `experimentalDecorators` a TypeScript file's decorators into calls
 * (legacy-decorators.ts); any other file as it is. The offsets of the diagnostics in such a file are offsets into this
 * text (a partial build fences there). One rewrite per file text. */
const syntaxRewrites = new Map<string, { text: string; legacy: boolean; untyped: boolean; jsxRuntimes: string; jsxSource: string | null; out: string }>();
const withMemberKeysRewritten = (text: string): string => {
  const hoisted = rewriteHoistedMemberKeys(text) ?? text;
  return rewriteRegisteredMemberKeys(hoisted) ?? hoisted;
};
const withJsRewritten = (path: string, text: string): string => {
  const rekeyed = withMemberKeysRewritten(text);
  // esbuild's decorated subclasses (`class extends (_a = Base, _dec = [d], _a)`) on every lane (comma-heritage.ts).
  const keyed = rewriteCommaHeritage(path, rekeyed, parseSourceFile) ?? rekeyed;
  if (!browserTarget()) return keyed;
  if (!llvmLaneTarget()) return rewriteComputedErrorBases(path, keyed, parseSourceFile) ?? keyed;
  const decorated = rewriteDecoratedMembers(path, keyed, parseSourceFile) ?? keyed;
  const fields = rewriteStaticBlockFields(path, decorated, parseSourceFile) ?? decorated;
  return (nativeAnyEnabled() ? rewriteAsyncMethodBodies(path, fields, parseSourceFile) : null) ?? fields;
};
/** Whether a bare import from `from` reaches a CommonJS package entry: its runtime JavaScript is `.cjs`, or `.js` in a
 * package that is not `"type": "module"` and has no import or export statement. A specifier the tsconfig maps
 * outside node_modules (a typed port) is program source, not a package. */
function commonJsPackageEntry(from: string, spec: string): boolean {
  if (spec.startsWith("node:") || isHostModule(spec)) return false;
  const types = resolveBareModule(from, spec);
  if (types !== null && !isNodeModulesPath(types.typesFile)) return false;
  const js = resolveBareModule(from, spec, "js-only");
  if (js === null || /\.mjs$/.test(js.typesFile)) return false;
  if (/\.cjs$/.test(js.typesFile)) return true;
  if (nearestPackageType(js.typesFile) === "module") return false;
  const source = trackedReadFile(js.typesFile) ?? "";
  return !/^\s*(?:import\s*[\w{*"']|export\s)/m.test(source);
}

/** On the native page lane, which has no bundler, a source's imports as a bundler answers them (css-modules.ts): a CSS
 * module's class map, a JSON document's named imports and requires, and a CommonJS package's namespace import. The
 * program's own files and npm packages' files both read through it. */
function withBundlerImportsRewritten(path: string, text: string): string {
  // A main-process module's imports that Node answers with another file than the page does name that file's world
  // (resolution-worlds.ts).
  text = nodeWorldRewrite(path, text) ?? text;
  if (!(browserTarget() && llvmLaneTarget())) return text;
  text = rewriteCssModuleImports(path, text, trackedReadFile) ?? text;
  text = rewriteJsonNamedImports(text) ?? text;
  text = rewriteCjsNamespaceImports(text, (spec) => commonJsPackageEntry(path, spec)) ?? text;
  if (/\.[cm]?js$/.test(path)) text = rewriteJsonRequires(path, text, trackedReadFile) ?? text;
  return text;
}

export function withSyntaxRewritten(path: string, text: string): string {
  text = withBundlerImportsRewritten(path, text);
  if (/\.[cm]?js$/.test(path)) return withJsRewritten(path, text);
  const jsx = /\.(tsx|jsx)$/.test(path);
  const legacy = legacyDecorators && /\.(tsx|[cm]?ts)$/.test(path) && !/[\\/]node_modules[\\/]/.test(path);
  if (!jsx && !legacy) return (tsUntyped() && !/\.d\.[cm]?ts$/.test(path) ? rewriteAsyncMethodBodies(path, text, parseSourceFile, "ts") : null) ?? text;
  // The JSX runtime the file's calls import, looked up again on every use: it comes from the nearest tsconfig.json, which
  // the build reads (and the executable cache keys) whether the rewrite is made now or was made before.
  const jsxSource = jsx && text.includes("<") ? jsxImportSourceOf(path, text) : null;
  const known = syntaxRewrites.get(path);
  if (known && known.text === text && known.legacy === legacy && known.untyped === tsUntyped() && known.jsxRuntimes === bundlerJsxRuntimesKey() && known.jsxSource === jsxSource) return known.out;
  let out = legacy ? withMemberKeysRewritten(text) : text;
  if (legacy) out = rewriteLegacyDecorators(path, out, parseSourceFile) ?? out;
  if (!jsx && tsUntyped()) out = rewriteAsyncMethodBodies(path, out, parseSourceFile, "ts") ?? out;
  if (jsx) out = rewriteJsx(path, out, parseSourceFile) ?? out;
  // After the JSX: its factory (`React.createElement`) is a use of an import the source does not name.
  if (legacy && elideImports) out = rewriteTypeOnlyImports(path, out, parseSourceFile) ?? out;
  syntaxRewrites.set(path, { text, legacy, untyped: tsUntyped(), jsxRuntimes: bundlerJsxRuntimesKey(), jsxSource, out });
  return out;
}
