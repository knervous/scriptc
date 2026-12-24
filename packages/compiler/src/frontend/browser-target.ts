// The enums alone: this module holds compile-scoped flags the IR and both backends read, and must not pull in the
// tsgo host (the adapter) for one SyntaxKind.
import { SyntaxKind } from "./ts7/enums.js";
import { remapSourcePath, sourceSitePaths, sourceTextPaths, type SourcePathPrefixMap } from "../source-paths.js";
import { canonicalBuiltinModule } from "./builtin-modules.js";
import { stripJsonc } from "./jsonc.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
/* The browser target (WasmGC experiment): DOM programs compile with the
 * page's engine as the dynamic island. When on, `lib.dom` joins the program,
 * DOM declarations map to island handles (jsval) like an npm package's
 * .d.ts, and reads of ambient DOM globals (`document`, `window`, ...) become
 * island globalGet reads instead of Node's ReferenceError.
 *
 * Compile-scoped state: compile() sets it on entry for every request (the
 * experiment avoids threading a new option through each layer). */
let browser = false;
export const setBrowserTarget = (on: boolean): void => { browser = on; };
export const browserTarget = (): boolean => browser;
/** Batch compiles (test runners): every compile of a batch loads ONE program
 * rooted at all the batch's entries and lowers its own entry from it.
 * Requires the shared tsgo host (SCRIPTC_SHARE_TS7_HOST=1) and unchanging files. */
/** Browser target with untyped JS as compiled wasm values (dynModel "native"):
 * JS rest parameters take the dyn ABI instead of the island's engine array. */
let native = false;
export const setNativeDyn = (on: boolean): void => { native = on; };
/** Builds for size (`smallCode`), LLVM lane: a TypeScript class's members by a computed key (`value[key]`, `key in value`,
 * stores through an untyped value) find the field in the class's field table, one search for every class
 * (lowering/class-key-tables.ts slot tables, backend/llvm/key-fields.ts), not a branch per member. The typed editor is
 * 4.94 MB smaller with them, but a tight loop of such reads or `in` tests runs up to twice as slow, so other builds keep
 * the branches. */
let keyFieldTablesOn = false;
export const setKeyFieldTables = (on: boolean): void => { keyFieldTablesOn = on; };
export const keyFieldTables = (): boolean => keyFieldTablesOn;
export const nativeDyn = (): boolean => native;
/** Undefined slots (on by default; experimentalUndefinedSlots: false or SCRIPTC_NO_UNDEFINED_SLOTS=1 turns them off): on
 * the WasmGC lanes, JavaScript's undefined reaching a slot declared `number` or `string` (an element or character read
 * past the end, a checked value from untyped code) is held there as JavaScript holds it (the reserved undefined NaN,
 * the null string) instead of trapping. The LLVM lanes are unaffected, the native page lane (browser target on the
 * LLVM backend, where wasmGcLaneTarget() also answers true) among them: its library has none of the slots' calls. */
let undefinedSlotsOption = true;
export const setUndefinedSlots = (on: boolean): void => { undefinedSlotsOption = on; };
export const undefinedSlots = (): boolean =>
  undefinedSlotsOption && process.env["SCRIPTC_NO_UNDEFINED_SLOTS"] !== "1" && wasmGcLaneTarget() && !llvmLaneTarget();
/** Typed JavaScript class instances (browser target with native dyn): a JS class instance held by a never-reassigned
 * `const x = new C(…)` keeps its class type where it is used as a method uses `this`. On by default;
 * SCRIPTC_NO_JS_TYPED_OBJECTS=1 turns it off (A/B measurement). */
export const jsTypedObjectsEnabled = (): boolean => browser && native && process.env["SCRIPTC_NO_JS_TYPED_OBJECTS"] !== "1";
/** experimentalPageBuffersStayPage (browser native dyn): a typed-array construction in JavaScript over a buffer the
 * checker cannot prove compiled is decided at run time (containers/bytes.ts), and typed code adopts a page buffer at
 * its binding (arrayBuffer.adopt). */
/** experimentalTsFences (exploratory wasmgc builds only): a TypeScript statement with no lowering compiles to a runtime
 * fence, as a JavaScript one does, instead of failing the build. Release builds never set it. */
let tsFences = false;
export const setTsFences = (on: boolean): void => { tsFences = on; };
export const tsFencesEnabled = (): boolean => tsFences;
/** experimentalTsUntyped: TypeScript runs untyped where typed lowering refuses it (native page programs under native any). */
let untypedTs = false;
export const setTsUntyped = (on: boolean): void => { untypedTs = on; };
export const tsUntyped = (): boolean => untypedTs && nativeAny && browser && llvmLane && !pageEngine;
let pageBuffersStayPage = false;
export const setPageBuffersStayPage = (on: boolean): void => { pageBuffersStayPage = on; };
export const pageBuffersStayPageEnabled = (): boolean => pageBuffersStayPage;
/** experimentalCheckedJsdoc (browser target): JSDoc types are descriptions except where checkJs verifies a function's body
 * (frontend/lowering/checked-jsdoc.ts). */
let checkedJsdoc = false;
export const setCheckedJsdoc = (on: boolean): void => { checkedJsdoc = on; };
export const checkedJsdocEnabled = (): boolean => checkedJsdoc;
/** experimentalJsxLowering (browser target): the checker reads a .tsx or .jsx file's JSX as tsc does (`jsx: "react-jsx"`
 * with the project's jsxImportSource), so attributes take their contextual types and generic components their
 * inferred type arguments, and the lowering turns each element into its page runtime's call (lowering/lower-jsx.ts),
 * in place of the text rewrite into calls (jsx-rewrite.ts), whose `props: unknown` left every callback untyped. */
let jsxLowering = false;
export const setJsxLowering = (on: boolean): void => { jsxLowering = on; };
export const jsxLoweringEnabled = (): boolean => jsxLowering;
/** Opt-in browser/native TS any values use checked Wasm storage, including host references. */
let nativeAny = false;
export const setNativeAny = (on: boolean): void => { nativeAny = on; };
export const nativeAnyEnabled = (): boolean => nativeAny;
/** The native host (hostHandles) with native dyn: the page cannot enumerate or read a compiled value, so surfaces that would marshal one
 * to the page (Object.keys over a typed record) stay compiled-side. */
/** Typed host modules (HOST_IMPORT_ABI section 7): refuse, rather than leave on the untyped page-module path, a host module the typed ABI cannot express. */
let strictHostModules = false;
export const setStrictHostModules = (on: boolean): void => { strictHostModules = on; };
export const strictHostModulesEnabled = (): boolean => strictHostModules;
/** Typed host modules: the specifier schemes (`host` for `host:fetch`) whose ambient `declare module` declarations take the typed
 * import path (CompileBaseOptions.hostModuleSchemes). Null, the default: every scheme except `node:`. */
let hostModuleSchemes: ReadonlySet<string> | null = null;
export const setHostModuleSchemes = (schemes: readonly string[] | undefined): void => {
  hostModuleSchemes = schemes === undefined ? null : new Set(schemes.map((s) => s.replace(/:$/, "").toLowerCase()));
};
/** Whether `spec` is a `scheme:name` specifier of a typed host-module scheme (never `node:`, a package or a relative path). */
export const isHostModuleScheme = (spec: string): boolean => {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(spec)?.[1]?.toLowerCase();
  if (scheme === undefined || scheme === "node") return false;
  return hostModuleSchemes === null || hostModuleSchemes.has(scheme);
};
/** Production builds: no source sites in runtime text (CompileBaseOptions.stripSourceSites). */
let stripSites = false;
export const setStripSourceSites = (on: boolean): void => { stripSites = on; };
export const stripSourceSites = (): boolean => stripSites;
/** Source paths as runtime text shows them (CompileBaseOptions.sourcePathPrefixMap): stack frames, refusal and fence
 * messages. Empty: the paths as the program was loaded from. */
let sourcePathMap: SourcePathPrefixMap = [];
let sourceSiteOf: (file: string) => string = (file) => file;
export const setSourcePathPrefixMap = (map: SourcePathPrefixMap): void => { sourcePathMap = map; sourceSiteOf = (file) => remapSourcePath(file, map); };
export const sourcePathPrefixMap = (): SourcePathPrefixMap => sourcePathMap;
/** A file as the program names it by URL (`import.meta.url`, `import.meta.filename`, asset URLs): the map's path, and
 * one outside every mapped folder under the text root's mapped path (sourceSitePaths). */
export const sourceSitePath = (file: string): string => sourceSiteOf(file);
/** Source paths in runtime text alone (CompileBaseOptions.sourceTextRoot): `import.meta.url` and asset URLs, which the
 * program finds files by, keep sourceSitePath. Set after the map. */
let sourceTextRootDir: string | null = null;
let sourceTextOf: ((file: string) => string) | null = null;
export const setSourceTextRoot = (root: string | null, hasPackage: (folder: string) => boolean = () => false, real: string | null = root): void => {
  sourceTextRootDir = root;
  sourceTextOf = root === null ? null : sourceTextPaths(root, hasPackage, real ?? root);
  sourceSiteOf = sourceSitePaths(sourcePathMap, root, hasPackage, real);
};
export const sourceTextRoot = (): string | null => sourceTextRootDir;
/** A file as a WasmGC page module's runtime text and file globals show it: from the text root when the build has one (a
 * release build: CompileBaseOptions.sourceTextRoot), else `fallback` (the absolute path, or a form of it). A page has no
 * file system to find the absolute one in, and a shipped module names no folder of the machine that built it. */
export const pageSourcePath = (file: string, fallback: (file: string) => string = (f) => f): string =>
  browser && !llvmLane && sourceTextRootDir !== null ? sourceTextPath(file) : fallback(file);
export const sourceTextPath = (file: string): string => (sourceTextOf ?? sourceSitePath)(file);
/** CompileBaseOptions.projectLib: check against the libraries the tsconfig's `lib` names. */
let projectLibOn = false;
export const setProjectLib = (on: boolean): void => { projectLibOn = on; };
export const projectLib = (): boolean => projectLibOn;

/** CompileBaseOptions.onDeferred: where a lowered program's put-off refusals are reported. */
let deferredSinkFn: ((deferred: readonly ScrDiagnostic[]) => void) | null = null;
export const setDeferredSink = (sink: typeof deferredSinkFn): void => { deferredSinkFn = sink; };
export const deferredSink = (): typeof deferredSinkFn => deferredSinkFn;

/** CompileBaseOptions.processModules: the files whose modules see Node's `process`; null when every module does. */
let processModuleFiles: readonly string[] | null = null;
export const setProcessModules = (files: readonly string[] | null): void => { processModuleFiles = files; };
export const processModules = (): readonly string[] | null => processModuleFiles;

/** CompileBaseOptions.bundledCjsModules: the files whose own modules the app's bundler turns into CommonJS; null for none. */
let bundledCjsFiles: readonly string[] | null = null;
export const setBundledCjsModules = (files: readonly string[] | null): void => { bundledCjsFiles = files; };
export const bundledCjsModules = (): readonly string[] | null => bundledCjsFiles;

/** CompileBaseOptions.nodeFetchModules: whose modules call Node's fetch; null when every module calls the page's. */
let nodeFetchFiles: { readonly from: readonly string[]; readonly except: readonly string[] } | null = null;
export const setNodeFetchModules = (files: typeof nodeFetchFiles): void => { nodeFetchFiles = files; };
export const nodeFetchModules = (): typeof nodeFetchFiles => nodeFetchFiles;

/** CompileBaseOptions.nodeResolutionModules: the files whose modules resolve packages as Node does; null when every
 * module resolves as the page does (resolution-worlds.ts). */
let nodeResolutionFiles: readonly string[] | null = null;
export const setNodeResolutionModules = (files: readonly string[] | null): void => { nodeResolutionFiles = files; };
export const nodeResolutionModules = (): readonly string[] | null => nodeResolutionFiles;
/** CompileBaseOptions.nodeWorld: the whole program runs in Node (an Electron main process compiled as its own layer). */
let nodeWorldProgram = false;
export const setNodeWorld = (on: boolean): void => { nodeWorldProgram = on; };
export const nodeWorld = (): boolean => nodeWorldProgram;
/** CompileBaseOptions.nodeResolutionConditions: the conditions those modules' package exports match besides `import` or
 * `require` and `default`: Node's own (`node`), or a bundler's server-side build's (Vite's: `module`, `node`). */
let nodeResolutionConditionList: readonly string[] = ["node"];
export const setNodeResolutionConditions = (conditions: readonly string[] | null): void => { nodeResolutionConditionList = conditions ?? ["node"]; };
export const nodeResolutionConditions = (): readonly string[] => nodeResolutionConditionList;

/** CompileBaseOptions.projectConfig: the tsconfig the program takes in place of the one nearest its entry. */
let projectConfigFile: string | null = null;
export const setProjectConfig = (file: string | null): void => { projectConfigFile = file; };
export const projectConfig = (): string | null => projectConfigFile;
/** A module id (`file:<path>`, `builtin:<name>`) as runtime text and type keys carry it: a file's path through the
 * prefix map. The compiler's own lookups keep the loaded path (sourceFileOfModuleNamespace). */
export const runtimeModuleId = (id: string): string => (id.startsWith("file:") && (sourceTextOf !== null || sourcePathMap.length > 0) ? `file:${sourceTextPath(id.slice("file:".length))}` : id);
/** The program lowers for the LLVM lane (outputKind exe, obj, llvm or asm): native OS threads exist there, so the
 * Atomics surface lowers to real atomics and waits (lowerAtomicsCall). WasmGC and analysis leave it off. */
let llvmLane = false;
export const setLlvmLane = (on: boolean): void => { llvmLane = on; };
export const llvmLaneTarget = (): boolean => llvmLane;
/** A native page program (the browser target on the LLVM lane) links the host island and no JavaScript engine, unless
 * its host is the engine one (`host: "quickjs"`): a package it does not compile into itself has nowhere to run. */
let pageEngine = false;
export const setPageEngine = (on: boolean): void => { pageEngine = on; };
export const nativePageWithoutEngine = (): boolean => browser && llvmLane && !pageEngine;
/** Native page programs with native dyn: a class instance becomes an untyped value under its own class, whatever its static
 * type was there, so a class table tests one class per arm (backend/llvm/class-capsules.ts).
 * SCRIPTC_NO_EXACT_CLASS_CAPSULES=1 keeps the static type's capsule (A/B). */
export const exactClassCapsules = (): boolean => nativePageWithoutEngine() && nativeAny && process.env["SCRIPTC_NO_EXACT_CLASS_CAPSULES"] !== "1";
/** A WasmGC compile (outputKind "wasmgc", the browser target among them): module cycles whose top levels run code are
 * modeled (guarded %init calls in Node's evaluation order, early lexical reads checked by module-tdz.ts) rather than
 * refused. The native LLVM lane keeps the declaration-only admission. */
let wasmgcLane = false;
export const setWasmGcLane = (on: boolean): void => { wasmgcLane = on; };
export const wasmGcLaneTarget = (): boolean => wasmgcLane || browser;
/** The WasmGC emitter consumes this program's IR (a WasmGC lane, not a native page program on the LLVM lane): an
 * upstream lowering whose IR that emitter has no case for stays off here. Only for that: a rule about the page itself
 * (which globals it has, how the fork reads a union or an assertion) asks wasmGcLaneTarget(), or a native page program
 * loses it and is refused, or is answered as Node. */
export const wasmGcEmitterTarget = (): boolean => wasmGcLaneTarget() && !llvmLane;
/** The brand test of a checked-dynamic class instance (`#x in value`, a method's receiver): dyn.typedRefBrandIs, which
 * answers for an instance whatever prototype Object.setPrototypeOf gave it, or on the WasmGC emitter (which has no
 * replaced-prototype table, so its dyn.typedRefIs already answers that way) dyn.typedRefIs, as before the rebase. */
export const typedRefBrandIsFn = (): "dyn.typedRefIs" | "dyn.typedRefBrandIs" =>
  wasmGcEmitterTarget() ? "dyn.typedRefIs" : "dyn.typedRefBrandIs";
/** An untyped class instance's key is its own class: exactClassCapsules, and WasmGC page programs with native any, where the
 * value is the instance itself and dyn.typedRefIs tests its class exactly. A class table then tests one class per arm
 * (with every boxed ancestor's key in each arm, three/webgpu's 416 classes took 58 MB of arms). */
export const classKeyedInstances = (): boolean => exactClassCapsules() ||
  browser && wasmgcLane && !llvmLane && nativeAny && process.env["SCRIPTC_NO_EXACT_CLASS_CAPSULES"] !== "1";
/** Unions whose members have several record layouts each keep their members' tags (type-mapper.ts SharedUnionTags). WasmGC
 * tells values from outside (JSON, messages) apart by a union's discriminator alone, which such a union lacks: there the
 * conversions these tags allow stay refused, rather than take a value from outside for the wrong member. */
export const sharedUnionTagsKept = (): boolean => !wasmGcLaneTarget() || llvmLaneTarget();
let hostHandles = false;
export const setHostHandles = (on: boolean): void => { hostHandles = on; };
export const hostHandlesEnabled = (): boolean => hostHandles;
/** Opt-in: structural record types a program class flows into map to a
 * record-or-class union (interface-class-arms.ts). */
/** The strict frontend (CompileBaseOptions.strictFrontend): checker options forced beyond the always-required strict
 * family, and the lowering trap that refuses an unpinned `any` reaching a dynamic or island path. */
export interface StrictFrontendConfig {
  readonly noImplicitAny: boolean;
  readonly trap: boolean;
  readonly noUncheckedIndexedAccess: boolean;
  readonly exactOptionalPropertyTypes: boolean;
}
const STRICT_FRONTEND_OFF: StrictFrontendConfig = { noImplicitAny: false, trap: false, noUncheckedIndexedAccess: false, exactOptionalPropertyTypes: false };
let strictFrontendConfig: StrictFrontendConfig = STRICT_FRONTEND_OFF;
/** `true` is noImplicitAny plus the trap; an object names each part (unnamed parts off). */
export const setStrictFrontend = (option: boolean | Partial<StrictFrontendConfig> | undefined): void => {
  strictFrontendConfig = option === true ? { ...STRICT_FRONTEND_OFF, noImplicitAny: true, trap: true }
    : option === undefined || option === false ? STRICT_FRONTEND_OFF : { ...STRICT_FRONTEND_OFF, ...option };
};
export const strictFrontend = (): StrictFrontendConfig => strictFrontendConfig;
let interfaceClassArms = false;
export const setInterfaceClassArms = (on: boolean): void => { interfaceClassArms = on; };
export const interfaceClassArmsEnabled = (): boolean => interfaceClassArms;
/** Bundler-style constant definitions (CompileBaseOptions.define): dotted
 * free-name expression -> its JSON literal value. */
export type DefinedValue = string | number | boolean | null | { readonly json: string };
let defineTable: ReadonlyMap<string, DefinedValue> = new Map();
export const setDefines = (table: ReadonlyMap<string, DefinedValue>): void => { defineTable = table; };
export const defines = (): ReadonlyMap<string, DefinedValue> => defineTable;
/** The table's string, number, boolean and null entries (what a branch test can compare against). */
export const primitiveDefines = (): ReadonlyMap<string, string | number | boolean | null> =>
  new Map([...defineTable].filter((e): e is [string, string | number | boolean | null] => e[1] === null || typeof e[1] !== "object"));
/** CompileBaseOptions.pageWorkers: the further worker modules a worker piece runs (every one but its entry). */
let pageWorkerFiles: readonly string[] = [];
export const setPageWorkerRoots = (files: readonly string[]): void => { pageWorkerFiles = files; };
export const pageWorkerRoots = (): readonly string[] => pageWorkerFiles;
let batch: readonly string[] | null = null;
export const setBatchRoots = (roots: readonly string[] | null): void => { batch = roots && roots.length ? roots : null; };
export const batchRoots = (): readonly string[] | null => batch;
/** TypeScript's DOM library files. */
export const isDomLibFile = (fileName: string): boolean => /[\\/]lib\.(dom|webworker)[a-z.]*\.d\.ts$/.test(fileName);
/** @types/node's declarations of the web globals the DOM library ALSO declares and that the
 * page owns -- `fetch`/`Response`/`Headers`/`Request` and `navigator`. Newer @types/node merges them
 * in unconditionally beside lib.dom, so a symbol like `Response` carries both. On the browser
 * target the page's is the real one (DOM wins): these files are not the static stdlib there. */
export const isNodeWebGlobalMirror = (fileName: string): boolean => /[\\/]@types[\\/]node[\\/]web-globals[\\/](fetch|navigator)\.d\.ts$/.test(fileName);
/** TypeScript's bundled ECMAScript library files (lib.es5.d.ts, lib.es2020.intl.d.ts, ...). */
export const isEsLibFile = (fileName: string): boolean => /[\\/]lib\.es[a-z0-9.]*\.d\.ts$/.test(fileName);
/** Browser target: a declaration the page owns, as an island handle rather
 * than a static stdlib surface: the DOM library's, and the ECMA-402 `Intl`
 * namespace (locale data is the page engine's ICU; a compiled copy would be
 * a second, divergent one). */
export const isPageOwnedDecl = (decl: { getSourceFile(): { fileName: string }; parent?: unknown; kind: number; name?: unknown }): boolean => {
  const file = decl.getSourceFile().fileName;
  if (isDomLibFile(file) || isNodeWebGlobalMirror(file) || isNodeHostTypesFile(file)) return true;
  if (!isEsLibFile(file)) return false;
  for (let node: any = decl; node; node = node.parent) {
    if (node.kind === SyntaxKind.ModuleDeclaration && node.name?.text === "Intl") return true;
  }
  return false;
};
/** Whether a symbol with these declarations is the page's (an island value): one of them is page-owned. Under nodeHost,
 * @types/node's additions to a standard type (`ErrorConstructor.captureStackTrace`, `Array`, `String`) do not make it
 * the host's: a symbol the ECMAScript library declares stays the compiled standard type. */
export const pageOwnedAmong = (decls: readonly { getSourceFile(): { fileName: string }; parent?: unknown; kind: number; name?: unknown }[]): boolean => {
  if (!nodeHost()) return decls.some((d) => isPageOwnedDecl(d));
  const standard = decls.some((d) => isEsLibFile(d.getSourceFile().fileName));
  return decls.some((d) => isPageOwnedDecl(d) && !(standard && isNodeHostTypesFile(d.getSourceFile().fileName)));
};

/** The global the browser host installs for `import.meta` ({ env, url }). */
export const BROWSER_IMPORT_META = "__wasmgcImportMeta";

/** A slash-separated path without its `.` segments and with each `..` taken against the segment before it. */
function normalizeSlashPath(path: string): string {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === ".") continue;
    if (part === ".." && out.length > 0 && out[out.length - 1] !== "..") { out.pop(); continue; }
    out.push(part);
  }
  return out.join("/");
}

/** The project's own declaration files (global augmentations, env types): every .d.ts the tsconfig's `include` names,
 * as a file or under a directory (a glob's directory before its first wildcard). A config without its own `include`
 * takes the one it extends (a relative `extends`), relative to that config, as TypeScript does. */
export function projectDeclarationRoots(configFile: string | null, read: (p: string) => string | undefined, list: (dir: string) => { name: string; dir: boolean }[]): string[] {
  if (!configFile) return [];
  let include: string[] | undefined;
  let base = "";
  for (let file: string | null = configFile, hops = 0; file !== null && include === undefined && hops < 16; hops++) {
    let config: { include?: unknown; extends?: unknown };
    try { config = JSON.parse(stripJsonc(read(file) ?? "")) as typeof config; } catch { return []; }
    base = file.replace(/[\\/][^\\/]*$/, "");
    if (Array.isArray(config.include)) include = config.include.filter((i): i is string => typeof i === "string");
    else if (typeof config.extends === "string" && /^\.\.?[\\/]/.test(config.extends)) {
      const next = normalizeSlashPath(`${base}/${config.extends}`);
      file = read(next) !== undefined ? next : `${next}.json`;
    } else file = null;
  }
  const out: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > 8) return;
    for (const e of list(dir)) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const path = `${dir}/${e.name}`;
      if (e.dir) walk(path, depth + 1);
      else if (e.name.endsWith(".d.ts")) out.push(path);
    }
  };
  for (const inc of include ?? []) {
    const path = normalizeSlashPath(`${base}/${inc}`);
    if (/[*?]/.test(inc)) walk(path.slice(0, path.search(/[*?]/)).replace(/\/[^/]*$/, ""), 0);
    else if (inc.endsWith(".d.ts")) { if (read(path) !== undefined) out.push(path); }
    else walk(path, 0);
  }
  return out;
}

/** Specifiers the page's bundler resolves, not the compiler: asset queries
 * (`./x.wasm?url`, `?raw`, `?worker`) and scheme-named virtual modules
 * (`virtual:...`, `host:...`; never `node:`). On the browser target they
 * are host-provided modules: instantiateWasmGc({ modules }) keyed by the
 * specifier as written. */
/** A relative import of an asset a bundler answers with its URL (`import logo from "./logo.svg"`): on the native page
 * lane, which has no bundler, the compiler answers it the same way (lower-modules.ts), as it does `?url`. */
export const isAssetSpecifier = (spec: string): boolean =>
  /^\.\.?\//.test(spec) && /\.(?:svg|png|jpe?g|gif|webp|avif|ico|bmp|mp3|wav|ogg|flac|aac|m4a|mp4|webm|woff2?|ttf|otf)$/i.test(spec);

/** A stylesheet (`.css`, `.scss`, `.sass`, `.less`, `.styl`), which a page's bundler loads and a compiled program does not. */
export const isStylesheetSpecifier = (spec: string): boolean => /\.(?:css|scss|sass|less|styl)$/i.test(spec);

export const isBundlerSpecifier = (spec: string): boolean =>
  /\?[a-z]/i.test(spec) || (/^[a-z][a-z0-9+.-]*:/i.test(spec) && !spec.startsWith("node:")) || isHostModule(spec);

/** Modules the page keeps as JavaScript (compile option `hostModules`, e.g.
 * a page-side facade "@app/engine"): an entry names a specifier or a prefix
 * ("@babylonjs" covers "@babylonjs/core/..."). They come from the host like
 * npm packages and their source is never compiled. */
let hostModules: readonly string[] = [];
export const setHostModules = (list: readonly string[]): void => { hostModules = list; };
/** A build-time check of a host method's calls (CompileBaseOptions.hostCallChecks). Declared here, not in
 * compile-types.ts (which re-exports it): every program that imports the IR reaches this module, and an import of
 * compile-types.ts would bring its backend types (the WasmGC emitter, the executable cache, Node's fs) into it. */
export interface HostCallCheck {
  /** The package whose declarations declare the method (`electron`). */
  module: string;
  method: string;
  /** What a served first argument is: a regular expression's source, matched against a string literal's text. */
  source: string;
  /** The refusal's message (the call is appended) and hint. */
  message: string;
  hint: string;
}
/** CompileBaseOptions.hostCallChecks (lowering/host-call-checks.ts). */
let hostCallCheckList: readonly HostCallCheck[] = [];
export const setHostCallChecks = (list: readonly HostCallCheck[]): void => { hostCallCheckList = list; };
export const hostCallChecks = (): readonly HostCallCheck[] => hostCallCheckList;
export const isHostModule = (spec: string): boolean =>
  browser && (hostModules.some(m => spec === m || spec.startsWith(m + "/") || namesBuiltin(m, spec)) ||
    (nodeHostOn && !nodeBuiltinsNative && isNodeBuiltinSpecifier(spec)));
/** A hostModules entry and a specifier that name the same Node builtin (`worker_threads`, `node:worker_threads`). */
const namesBuiltin = (entry: string, spec: string): boolean => {
  const a = canonicalBuiltinModule(entry);
  return a !== null && a === canonicalBuiltinModule(spec);
};

/** nodeHost (compile option, browser target): the engine the module runs in is a Node realm (Electron's main, preload
 * and utility processes, worker_threads, Node itself). @types/node's declarations are then the host's own, as lib.dom's
 * are a page's: `process`, `Buffer`, timers and the rest are island values read from the engine, not the compiler's
 * Node library, and every Node builtin module (`node:fs`, `path`, ...) is a host module, supplied through
 * instantiateWasmGc({ modules }) like `hostModules`. */
let nodeHostOn = false;
export const setNodeHost = (on: boolean): void => { nodeHostOn = on; };
export const nodeHost = (): boolean => browser && nodeHostOn;
/** nodeHost with nodeBuiltins "native" (LLVM lane): Node's builtin modules and @types/node's types are the compiler's
 * Node library, as on the Node target, and not the host's; a builtin named in hostModules is still the host's. */
let nodeBuiltinsNative = false;
export const setNodeBuiltinsNative = (on: boolean): void => { nodeBuiltinsNative = on; };
export const nodeBuiltinsNativeOn = (): boolean => nodeHost() && nodeBuiltinsNative;
/** A Node builtin's specifier: any `node:` one, or a bare builtin name. */
export const isNodeBuiltinSpecifier = (spec: string): boolean => spec.startsWith("node:") || canonicalBuiltinModule(spec) !== null;
/** nodeHost: @types/node and undici-types (its web globals), the host's declarations. */
export const isNodeHostTypesFile = (fileName: string): boolean => {
  if (!nodeHost()) return false;
  if (!nodeBuiltinsNative) return /[\\/]node_modules[\\/](?:@types[\\/]node|undici-types)[\\/]/.test(fileName);
  // nodeBuiltins "native": the host's are the realm's globals (globals.d.ts and process.d.ts both declare `process`; an
  // Electron process is more than Node's) and the declarations of a builtin the host still serves (hostModules), the
  // runtime's or not (the Electron host's node:sqlite, which the runtime doesn't serve).
  const module = /[\\/]node_modules[\\/]@types[\\/]node[\\/](.+)\.d\.ts$/.exec(fileName)?.[1]?.replace(/\\/g, "/");
  return module === "process" || module === "globals" || (module !== undefined && isHostModule(`node:${module}`));
};
