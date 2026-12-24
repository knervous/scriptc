// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import type { TargetCpu } from "./backend/target-cpu.js";
import type { ObjectUnit } from "./link/module-tag.js";
import type { HostCallCheck } from "./frontend/browser-target.js";
import type { WindowsSubsystem } from "./backend/targets.js";
import type { NativeLinkInfo } from "./backend/native-link-info.js";
import type { EarlyExecutableNativeFeatures } from "./executable/executable-cache.js";
import type { NativeOptimization } from "./backend/optimization.js";
import type { NativeProfileMatch } from "./backend/native-profile.js";
import type { ScrDiagnostic } from "./diagnostics/diagnostic.js";
import type { CoverageInput } from "./coverage/report.js";
import type { WasmOptReceipt } from "./backend/wasmgc/emitter.js";
import type { CapabilityRequest, CapabilityUses, Requirement, ResolvedCapabilities } from "./backend/wasmgc/capabilities.js";
import type { LowerStats } from "./frontend/lowering/lowerer.js";
import type { WidthCopyFact } from "./frontend/lowering/width-copies.js";
import type { TierMode } from "./frontend/tier-analysis.js";
import type { NodeIslandOptions } from "./node-islands/policy.js";
import type { Defines } from "./frontend/defines.js";
import type { IrModule } from "./ir/ir.js";

export type CompileOutputKind = "ir" | "wasmgc" | "llvm" | "asm" | "obj" | "exe";

/** A WasmGC module as emitted, before any of it is written: the binary and the sidecars the page's runtime reads. */
export interface WasmGcArtifactParts {
  /** The module's bytes (`<out>`). */
  binary: Uint8Array;
  /** The host imports the module names (`<out>.host.json`). */
  hostImports: string[];
  /** Typed host-module imports (`<out>.host-modules.json`), when the module has any. */
  hostModules?: { module: string; name: string; params: string[]; result: string }[];
  /** The source map JSON (`<out>.map`), when one was asked for. */
  sourceMap?: string;
}

/** What a WasmGC transform is told about the build it runs in. */
export interface WasmGcTransformContext {
  /** The entry file compiled. */
  entryPath: string;
  /** Where the module will be written. */
  outPath: string;
  /** A release build (CompileBaseOptions.release). */
  release: boolean;
  /** Finish passes still to run on the written module (the artifact's pendingFinish), if any. */
  pendingFinish?: readonly string[];
}

/** A transform of a WasmGC module between emission and the write (CompileBaseOptions.wasmTransforms): it returns the
 * parts it replaces (any field left out keeps its value), or nothing to keep them all. */
export type WasmGcTransform = (parts: Readonly<WasmGcArtifactParts>, context: WasmGcTransformContext) =>
  Partial<WasmGcArtifactParts> | void | Promise<Partial<WasmGcArtifactParts> | void>;

export interface CompileBaseOptions {
  /** The Node island policy's command-line half (`--node-islands`,
   * `--node-island`, `--native`): which npm packages run in Node islands. */
  nodeIslands?: NodeIslandOptions;
  /** Primary artifact path. The CLI supplies the output-kind default. */
  outPath: string;
  /** The persistent build cache's directory for this compile, in place of
   * `SCRIPTC_CACHE_DIR` (the compiled native code, its partitions and the
   * early frontend results); "" turns it off. `SCRIPTC_NO_CACHE=1` still
   * turns every cache off. */
  cacheDir?: string;
  /** The build cache's size cap in megabytes for this compile, in place of
   * `SCRIPTC_CACHE_MAX_MB`; least recently used entries go first. */
  cacheMaxMb?: number;
  /** Where generated intermediates and compatibility side artifacts land. */
  outDir: string;
  /** @deprecated This option no longer controls output cleanup; sibling artifacts are retained. */
  defaultOutputPath?: boolean;
  /** Compatibility-only additive IR side artifact for executable builds.
   * The CLI's deprecated --emit-ir flag supplies this option. */
  emitIr?: boolean;
  sanitize?: boolean;
  /** Embed the dynamic-island engine (--dynamic). Off = the static default:
   * island constructs are diagnostics and nothing about codegen or linking
   * changes. */
  dynamic?: boolean;
  /** Browser target (WasmGC): lib.dom joins the program and DOM values are
   * island handles over the page's engine. Implies dynamic. */
  browser?: boolean;
  /** Native executables that reach an embedding host (the browser target's page operations, typed `host:` modules):
   * which host answers the host island's scr_host_ops() vtable (backend/host-island.ts), from the target's host pack
   * (`@scriptw/host-<platform>`, or SCRIPTW_HOST_PACK). "auto", the default: the pack's smallest set holding the host
   * services the program reaches (backend/host-features.ts; every service when it reads globals by a name the
   * compiler cannot see). A set's name ("full", "ui", "headless", "offline", or one the pack adds; "generic" is
   * "full"): that set. "quickjs": no host island; the engine island links as before. */
  host?: "auto" | "full" | "generic" | "ui" | "headless" | "offline" | "quickjs" | (string & {});
  /** With `host: "auto"`: host services to add ("audio") or remove ("-rtc") on top of what the program reaches
   * (window, gpu, audio, net, rtc, wasm; SCRIPTC_HOST_FEATURES). A removed service is absent for the program. */
  hostFeatures?: readonly string[];
  /** Print the chosen host set and why on stderr (SCRIPTC_EXPLAIN_HOST=1). */
  explainHost?: boolean;
  /** An embedder's static archive defining scr_host_ops(), linked in place of the host pack's (SCRIPTC_HOST_LIB). */
  hostLib?: string;
  /** Link arguments that follow `hostLib` (frameworks, system libraries; SCRIPTC_HOST_LINK_ARGS). */
  hostLinkArgs?: readonly string[];
  /** The same host as `hostLib` built with its `wasm` service (WebAssembly on wasmtime): linked in its place when the
   * program reaches `WebAssembly` (backend/host-features.ts), so a program that never does links no wasmtime. */
  hostLibWasm?: string;
  /** The same host built with its `net` and `wasm` services: linked in place of both when the program can reach the
   * network (a fetch whose URL the source does not show to be relative or of the app's own scheme, XMLHttpRequest). */
  hostLibNet?: string;
  /** WebAssembly with its JIT: a program that reaches `WebAssembly` links the host pack's `wasm-jit` set (Cranelift,
   * about 8 MB more) instead of `wasm`, so modules no precompiled file matches compile at run time. With `hostLib`, name
   * the JIT build as `hostLibWasm` instead. */
  wasmJit?: boolean;
  /** What the executable lane links. "executable", the default. "android-main" (SCRIPTC_TARGET=aarch64-linux-android
   * only): one shared library, `libmain.so`, whose exported `main` an Android Activity calls (backend/android-main.ts). */
  nativeOutput?: "executable" | "android-main";
  /** Browser target: specifiers (or prefixes) the page keeps as JavaScript and
   * supplies through instantiateWasmGc({ modules }), e.g. ["@app/engine"]. */
  hostModules?: readonly string[];
  /** Browser target: the module runs in a Node realm (Electron's main, preload and utility processes, worker_threads,
   * Node): @types/node's globals (`process`, `Buffer`, timers) are the host's values, read through the engine, and every
   * Node builtin module (`node:fs`, `path`, ...) is a host module, supplied through instantiateWasmGc({ modules }). */
  nodeHost?: boolean;
  /** nodeHost on the LLVM lane: where Node's builtin modules come from. "host" (the default) has the host serve each, as
   * on WasmGC. "native" compiles them against scriptw's own Node library, as the Node target does: `fs`, `crypto`,
   * `child_process` and the rest run in the program, with no host call. A builtin named in hostModules still comes from
   * the host, and so do @types/node's globals (`process`). WasmGC has no Node library and refuses "native". */
  nodeBuiltins?: "host" | "native";
  /** Typed host modules (HOST_IMPORT_ABI section 7): the specifier schemes whose ambient `declare module "<scheme>:<name>"`
   * declarations compile as typed wasm imports, without the colon (`["host"]` admits `host:fetch`). Unset, the default:
   * every scheme except `node:`. A specifier of another scheme stays on the untyped page-module path (island.import). */
  hostModuleSchemes?: readonly string[];
  /** Calls a native host serves only for some arguments, checked at build time (a native page program: `browser` on
   * the LLVM lane). A call of a method named `method` that the package `module` declares is refused (SC2020, with the
   * check's `message` and `hint`) unless its first argument is a string literal that `source` (a regular expression's
   * source) matches. The Electron generator checks `executeJavaScript` this way. */
  hostCallChecks?: readonly HostCallCheck[];
  /** WasmGC output: transforms applied, in order, to the emitted module and its sidecars before anything is written
   * (WasmGcTransform). A build's own post-processing (renaming, string or section rewriting, a custom optimizer) plugs in
   * here. None by default: the output is exactly what the emitter produced. The receipts and the release manifest
   * describe the emitted module; a transform that changes what they report owns keeping them true. */
  wasmTransforms?: readonly WasmGcTransform[];
  /** Test runners: the other entries compiled in this batch. With the shared
   * tsgo host, one program serves them all (see browser-target.ts). */
  batchRoots?: readonly string[];
  /** Browser target: where untyped JS values live. "engine" (default): JS
   * engine values behind host calls. "native": compiled wasm values in the
   * same runtime (docs/WASMGC_NATIVE_OBJECT_MODEL.md). */
  dynModel?: "engine" | "native";
  /** Experimental native WasmGC profiles: guarded read paths, narrow
   * closed-module admission, or guards from a V8 site profile ("profile",
   * with experimentalJsSpecializeProfile). None invents types for arbitrary
   * JS: every guard falls back to the unchanged generic path. */
  experimentalJsSpecialize?: "guarded" | "closed" | "profile";
  /** "profile" mode: path of a scriptc-pgo-site-profile/1 JSON file (see
   * tests/wasmgc-react/pgo). Sites in files whose sha256 changed are dropped. */
  experimentalJsSpecializeProfile?: string;
  /** Class-site experiment (browser native WasmGC; also SCRIPTC_WASMGC_CLASS_SITES): "record:<table.json>" builds a module
   * that notes the classes of untyped member sites' receivers, a profile path (relative to the entry's directory)
   * guards each hot site's usual classes with the unchanged call behind, "all" guards every eligible site with its
   * dispatcher's first two classes. Writes <outPath>.class-sites.json naming the mode and profile. */
  experimentalClassSites?: string;
  /** Internal (scriptw project-gen): build the program with observation points (ir/profile-record.ts) and write its site
   * table to <outPath>.profile-sites.json. A native build counts its functions instead (profile/functions.ts): the program
   * writes the counts to SCRIPTC_PROFILE_OUT when it ends. */
  profileRecord?: boolean;
  /** Internal: the directory a native record build names its source files from (default: the entry's). */
  profileRoot?: string;
  /** Internal (compile() sets it from `profile`): the profile.json whose cold functions a native build compiles for size. */
  functionProfile?: string;
  /** Internal (compile() sets it from `profile`): the project-gen output directory whose member and field decisions a
   * browser native WasmGC build guards its dynamic sites with (profile/observed.ts). */
  observedProfile?: string;
  /** A `scriptw project-gen` output directory (docs/profile-pipeline.md): what running the program showed, for the
   * build to guard typed paths on. */
  profile?: string;
  /** Number shadows for untyped locals and number sinks for untyped element writes (browser native WasmGC): "compact"
   * (a tree over local leaves tests them once, the default there; SCRIPTC_WASMGC_NUM_SHADOWS=full for the other) or
   * "full" (every node tests its operands). Off with SCRIPTC_WASMGC_NO_NUM_SHADOWS=1. */
  experimentalNumberShadows?: "compact" | "full";
  /** EXPERIMENT (browser native WasmGC, without a site profile; or SCRIPTC_JS_STATIC_PLAIN_SITES=1): plain-object property
   * sites whose receiver the program shows comes from exactly one object literal test that literal's layout first
   * (static-plain-sites.ts), as a site profile's recorded layouts do. */
  experimentalStaticPlainSites?: boolean;
  /** "profile" mode with a counted profile (one recorded with its guard counts):
   * guard only the hottest sites that together take this fraction (0 < c <= 1)
   * of the counted guard hits, of each counted operation kind's when the
   * profile has per-operation counts; the rest keep the generic path. */
  experimentalJsSpecializeCoverage?: number;
  /** LLVM is the production code generator. */
  backend?: "llvm";
  /** Native optimization posture. Release is the shipped -O2 default; dev
   * uses -O0, source line tables, and stable multi-TU object caching for
   * large LLVM programs. Darwin executables include an adjacent .dSYM. Speed
   * is -O2 plus size-for-speed optimizations (larger executables, longer
   * builds); release output never depends on them. */
  optimization?: NativeOptimization;
  /** A native release build whose program functions are compiled for size (LLVM's minsize, and reference counting as
   * calls): a large untyped program is about a quarter smaller, and its hot loops about a quarter slower. With a `profile`
   * that has counted functions, the hot ones stay fast. */
  smallCode?: boolean;
  /** Remove symbol/debug payload from an executable at link time. */
  strip?: boolean;
  /** How much debug info a dev build carries: "line-tables" (the default)
   * keeps source lines for breakpoints and steps, "full" adds local
   * variables and types for debugger inspection. Other profiles ignore it. */
  debugInfo?: "full" | "line-tables";
  /** Link the C library and the other system libraries into the executable
   * (`--static`). glibc executables link as static PIE and need the C
   * library's static archives on the build host; musl executables are always
   * static. Linux executables only. */
  staticLink?: boolean;
  /** Windows PE executable subsystem. Console is the default; GUI suppresses
   * automatic console-window creation. Only valid for Windows executables. */
  windowsSubsystem?: WindowsSubsystem;
  /** On Linux, hand the address-space teardown after `process.exit` to a
   * helper process so the parent sees the exit sooner. The helper keeps the
   * executable mapped and the memory charged for up to ~100 ms after exit.
   * Executables only; no effect on other platforms. */
  detachedExit?: boolean;
  /** Keep JavaScript-visible stdout in the runtime's 64 KiB buffer when fd 1
   * is not a terminal, settling it when the buffer fills and at every point
   * the runtime has to publish output (a stderr write, the event loop's
   * sleep, a blocking stdin read, process.kill, process.exit, an uncaught
   * exception, exit). A terminal keeps one submission per call. Executables
   * only; the observable contract on a pipe or file is the opting build's. */
  stdoutBuffering?: boolean;
  /** Where a program that calls into Node.js (@scriptc/node) loads Node
   * from: a libnode pack directory recorded into the executable, or
   * "beside" to copy the pack next to the executable. Default: the pack in
   * SCRIPTC_LIBNODE at build time. SCRIPTC_LIBNODE overrides the recorded
   * directory at run time (node-islands/libnode.ts). */
  libnode?: string;
  /** On Linux, move the executable's code onto 2 MiB transparent huge pages
   * at startup when the system allows them. The moved code stays resident.
   * Executables only; no effect on other platforms. */
  largePages?: boolean;
  /** Internal: `false` links a Linux executable with 4 KiB segment alignment
   * even when its program code is large enough for text on huge pages
   * (backend/huge-text.ts). The scriptc CLI is linked this way
   * (scripts/build-native-cli.mts): most of its runs are short, and a short
   * run maps every 2 MiB text window it touches whole. */
  hugeText?: false;
  /** How often the program throws (`--exceptions`). `rare` puts recursive
   * functions and those near a `throw` on the unwinding exception ABI too:
   * calls to them need no pending-flag test, and an exception that crosses
   * them costs a native unwind. Linux executables only; `common` (the
   * default) and other targets keep the default rules. */
  exceptions?: "common" | "rare";

  /** The x86-64 microarchitecture level the executable's code may require
   * (`x86-64-v2` to `x86-64-v4`). The program's functions are compiled for
   * that level, and the executable then runs only on CPUs that support it.
   * Unset or `baseline`, the code runs on any x86-64 CPU. x86-64 targets
   * only; the runtime pack keeps its baseline code. */
  targetCpu?: TargetCpu;

  /** Give the executable an x86-64-v3 copy of each program function, which
   * it runs instead of the baseline code on CPUs that support that level
   * (`SCRIPTC_CPU_LEVEL` caps the level at run time). Executables for x86-64
   * targets without a `targetCpu` only; off by default. */
  cpuDispatch?: boolean;

  /** Instrument the executable for profile-guided optimization. Each run
   * writes a raw profile to this path pattern (`%p` expands to the process
   * id; `LLVM_PROFILE_FILE` overrides the pattern at run time). Linux
   * executables only. */
  profileGenerate?: string;
  /** Optimize the executable with this indexed profile (`scriptc
   * merge-profiles`). Code the profile does not describe, or describes
   * from an older version of the program, is optimized as without one. */
  profileUse?: string;
  /** Compiler development: also write the lowered program, what the frontend
   * hands the backend, to this file (executable/lowered.ts). */
  emitLowered?: string;
  /** Compiler development: build from the lowered program in this file
   * instead of running the frontend. The build refuses a file whose
   * compiler, options or inputs differ from its own. */
  fromLowered?: string;
  /** The differences a `fromLowered` build accepts: "compiler", "options",
   * "inputs". */
  fromLoweredAccept?: readonly string[];
  /** A function layout (scripts/refresh-cli-layout.mjs; gzip-compressed when
   * the name ends in .gz): the listed functions are written first, by tier,
   * so the code that runs together sits together in the executable. The
   * native compiler's build uses it. Executables and LLVM output. */
  functionLayout?: string;
  /** --npm-static: package names whose shipped, unminified JS compiles
   * STATICALLY as program modules (inference types the bodies; statements
   * the lowering cannot prove become runtime fences). "auto" opts in every
   * directly-imported package passing the eligibility heuristics (own
   * .d.ts, unminified JS, no build-transform markers). A package whose
   * preflight refuses marks itself an offender and falls back to the
   * island (--dynamic) or the requires-dynamic diagnostic (static builds)
   * — never a silent misbuild. Off by default: nothing changes without
   * the flag. */
  npmStatic?: readonly string[] | "auto";

  /** `--define` and bundler-style constant definitions (esbuild's and Vite's
   * `define`): each key a free dotted name (`process.env.NODE_ENV`,
   * `__DEV__`), each value JSON text (`'"production"'`, `'{"commit":"abc"}'`).
   * The executable sets each defined `process.env.NAME` when it starts,
   * whatever its environment holds, and JavaScript `if` statements the
   * values decide compile only their taken branches (the untaken branches'
   * modules never load). A read of any other defined name whose root is not
   * a program binding (undeclared, or declared only ambiently: a declaration
   * file, `declare const`) compiles as that value, so libraries' branches
   * fold as their bundled form does; an object or array is JSON.parse of its
   * text, checked into the type the name is declared with. */
  define?: Defines;

  /** Extra package resolution conditions, as Vite's `resolve.conditions`
   * and TypeScript's `customConditions`: matched (in the package.json's key
   * order, like the defaults) by project `imports`/`exports` maps, so a
   * package can name the module a compiled build takes (`"wasmgc"`) beside
   * the one every other build takes (`"default"`). The checker resolves with
   * the same conditions. */
  conditions?: readonly string[];
  /** Experimental browser/native lane: TS any uses checked Wasm values,
   * retaining foreign host references. This does not infer static types. */
  experimentalTsNativeAny?: boolean;
  /** Structural types accept classes: a record type a program class flows
   * into (a Vector3 into `{ x; y; z }`) holds either a record or the class,
   * by reference, dispatching members per arm (interface-class-arms.ts).
   * Default: on for WasmGC output (browser or not), off for the LLVM lane. */
  interfaceClassArms?: boolean;
  /** The strict frontend. The strict family the lowering depends on (strict, strictNullChecks, strictFunctionTypes,
   * strictBindCallApply, strictPropertyInitialization, noImplicitThis, alwaysStrict, useUnknownInCatchVariables) is
   * always required: a tsconfig that turns one off fails with SC0002. This option forces more:
   * - `noImplicitAny`: implicit `any` becomes the checker's own error at each site, whatever the tsconfig says;
   * - `trap`: a value of type `any` the checker did not pin (an implicit-any binding, an `any` member or return of a
   *   declaration) that the lowering would carry as a dynamic value or island handle is refused at its source site
   *   (SC1200) instead of lowering silently;
   * - `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`: forced on whatever the tsconfig says.
   * `true` means `{ noImplicitAny: true, trap: true }`. Default: off; SCRIPTC_STRICT_FRONTEND ("1", or the object as
   * JSON) sets it for a build that passes no value. */
  strictFrontend?: boolean | { noImplicitAny?: boolean; trap?: boolean; noUncheckedIndexedAccess?: boolean; exactOptionalPropertyTypes?: boolean };
  /** Experimental browser/native profile (off by default; CHANGES WHAT PAGE
   * JAVASCRIPT OBSERVES). A compiled object or array stored on a page object
   * (`node[key] = value`, React-DOM's fiber and props expandos on DOM nodes)
   * is stored as an opaque reference instead of a live Proxy facade, unless
   * it already has a facade. The key itself is unchanged (`in`, enumeration,
   * `delete`, a frozen node's TypeError), and compiled code reading the key
   * back gets the same value. Page JavaScript reading it sees an opaque
   * WebAssembly object (no properties, not the facade other crossings of the
   * same value produce). Saves a Proxy, its target and two brand stamps per
   * store. */
  experimentalOpaquePageExpandos?: boolean;
  /** WasmGC: fuse `if (ref.test T x)` whose arm casts `x` to T into one br_on_cast (off by default). Each fused pair is one type
   * check instead of two; the module grows slightly (about 0.8% after -O2) and a large build takes a few seconds longer. Under
   * V8 the fused code measured no faster; it is meant for an ahead-of-time native build (Cranelift) that keeps every check. */
  fuseTestCasts?: boolean;
  /** WasmGC: a module that never runs on a JavaScript page (the native host: a compiled value crosses as itself, and nothing
   * calls a page facade's members) emits no per-type facade exports (records', classes' and arrays' accessors and methods).
   * Each export keeps its function alive through optimization and costs an ahead-of-time entry trampoline. Off by default:
   * a hostHandles module run by the web host (the gate's browser lanes) still builds its facades through them. */
  noPageFacades?: boolean;
  /** WasmGC: Math.sin/cos/tan/asin/acos/atan/atan2/exp/expm1/log/log1p/log2/log10/pow/sinh/cosh/tanh/asinh/acosh/atanh/cbrt are
   * compiled into the module (V8's fdlibm, only the routines a program reaches), not imported as `math.*` host members. The
   * results are the same on every host. On by default; `false` (or SCRIPTC_WASMGC_HOST_MATH=1) takes them from the host again.
   * `Math.random` is always the host's. */
  inModuleMath?: boolean;
  /** WasmGC: an integer number with |x| < 2^53 becomes its string in the module (`String(n)`, `n + ""`, template literals,
   * `n.toString()`, and `n.toString(radix)` for radix 2-36) instead of through the host's `num.toString`. The text is the same;
   * other numbers keep the host path. On by default; `false` (or SCRIPTC_NO_WASMGC_INT_STRINGS=1) takes every number's text
   * from the host again. */
  inModuleIntStrings?: boolean;
  /** Browser builds (on by default): `Math.sin`, `Math.cos` and `Math.tan` are the host's own (the page's `Math.sin`,
   * passed to the module unwrapped as its `math.sin` import), so their bits are those of the engine the program runs
   * beside, on every engine and architecture, and a call costs the same at any argument; the other transcendentals stay
   * in the module. `false` computes them in the module instead (fdlibm, the same double on every engine). A math=strict
   * build (one that imports `scriptw/math`, or asks for it) keeps them in the module whatever this says.
   * SCRIPTC_WASMGC_HOST_TRIG=1 forces it on, SCRIPTC_WASMGC_NO_HOST_TRIG=1 off. The functions are bound when the module is
   * instantiated, as the in-module kernels are fixed: a later reassignment of `Math.sin` is not seen either way. */
  hostMath?: boolean;
  /** WasmGC (on by default): `Math.sin` and `Math.cos` are the module's fast routines: one branch-free argument reduction,
   * both polynomial kernels and the quadrant chosen by select, within 2 ulp of the exact result (most results equal;
   * arguments past 2^20*pi/2, near multiples of pi/2, and non-finite ones take the exact routine). Faster, since no branch
   * depends on the argument's quadrant. It takes precedence over `hostMath` for these two. `false` keeps them exact (the
   * host's with `hostMath`, else fdlibm); a math=strict build, or one importing `scriptw/math`, always does.
   * SCRIPTC_WASMGC_NO_FAST_MATH=1 turns it off for a test run. */
  fastMath?: boolean;
  /** The migration rules as a build-time preprocessor (migrate/): the program's own sources reach the compiler with
   * the rules' edits applied, the files on disk untouched, and `<outPath>.migrate.json` lists each edit applied and
   * each one not. "exact" applies only the edits that keep the program's meaning; "assume" also those that keep it
   * under a named assumption and may tighten static types. Every edit is type-checked before it is applied. Off by
   * default. */
  migrate?: "exact" | "assume";
  /** A partial build (partial/partial.ts): when the compiler refuses code, the smallest function, method or top-level
   * declaration holding each refusal is fenced (its body throws an error naming the refusal) and the build runs again,
   * until it passes. The files on disk are untouched; the result's `partial` and `<outPath>.partial.json` list every
   * fence. Internal compiler errors are never fenced. Off by default. */
  partial?: boolean;
  /** @deprecated The former name of `hostMath` (which is now on by default): `true` is `hostMath: true`. */
  experimentalHostMath?: boolean;
  /** Experimental WasmGC option (off by default; RESULTS MAY DIFFER IN THE
   * LOW BITS): the SIMD library's `relaxed_*` operations (f32x4.relaxed_madd,
   * relaxed_nmadd) lower to Relaxed SIMD instructions instead of their
   * deterministic mul-then-add form, so a multiply-add may be fused (one
   * rounding) and its result may differ from the library's scalar fallback
   * and between machines, within the relaxed-SIMD contract. The module then
   * requires Relaxed SIMD: Chrome 114+, Firefox 145+, Node 21+; Safari
   * rejects it (JavaScriptCore keeps relaxed SIMD behind a flag). */
  experimentalRelaxedSimd?: boolean;
  /** An intrinsics manifest (docs/intrinsics.md, "Substitutions"): a path to its JSON, or the object. Each entry
   * replaces a function of a package compiled into the module (npmStatic) by a replacement, after its body hash and
   * a build-time equivalence check against the original under Node. */
  intrinsics?: string | import("./frontend/intrinsic-substitutions.js").IntrinsicsManifest;
  /** WasmGC capability modes (docs/capabilities.md §4): a preset (`auto`, the default; `baseline`; `compat`) and/or a
   * list such as `eh=legacy,views=fixed:128,relaxed-simd,threads=auto,-jspi`, or the parsed request. */
  capabilities?: string | CapabilityRequest;
  /** WasmGC: the engines to support, `chrome>=137,firefox>=134,safari>=26.2,node>=24` (the default). `auto`
   * capabilities build a compat variant only for a target that needs one, and a requirement no variant meets is an error. */
  targets?: string | readonly string[];
  /** Experimental browser/native profile (off by default): objects built by a
   * recognized JS constructor (an ordinary function whose body starts with
   * assignments of constant property names on `this`) are WasmGC structs with
   * a field per property (i32 for properties initialized with an int32
   * constant, or that the site profile saw hold only Smis); property sites
   * read and write the field behind one global test and one type test,
   * unboxed for int consumers. Every generic operation keeps JS semantics:
   * one the fields cannot serve (a new key, a delete, an attribute change, a
   * value an i32 field cannot hold) converts that object to an ordinary one,
   * after which the constructor's other objects keep only their dispatcher
   * paths. See backend/wasmgc/ctor-structs.ts. */
  experimentalJsConstructorStructs?: boolean; // default on for browser native WasmGC without a shared runtime (2026-10-16); false opts out
  /** Experimental, with experimentalJsConstructorStructs and a site profile (off by default):
   * object literals sharing one list of distinct constant keys get a struct of their own when
   * the profile saw plain objects of that layout (with a counted profile, at least 1000 guard
   * hits), and behave as constructor structs from there. See backend/wasmgc/ctor-structs.ts. */
  experimentalJsLiteralStructs?: boolean;
  /** Experimental, browser native dyn (off by default): run the points-to analysis (ir/points-to.ts,
   * hint mode) at compile time. Its facts only choose guarded code: a struct field every value of
   * which it sees as an int32 is an i32 field, and static constructor arms keep the constructors a
   * site's receivers can be. Costs compile time (seconds on React). */
  experimentalJsPointsTo?: boolean;
  /** Experimental browser/native profile (off by default): a dyn number that
   * is an integer in [-2^30, 2^30) (not -0) is an i31ref instead of a heap
   * box, and every such integer is (one canonical representation); other
   * numbers keep their box. Observable behavior is unchanged: every dyn
   * consumer (typeof, equality, ToNumber, keys, JSON, Map/Set SameValueZero,
   * page crossings) reads either form. V8 internalizes JS Smis to i31ref, so
   * page integers cross without a box in either direction. */
  experimentalDynI31?: boolean;
  /** Experimental browser/native profile (off by default; CHANGES WHAT PAGE
   * JAVASCRIPT OBSERVES, see backend/wasmgc/dom-mirror.ts): DOM nodes compiled
   * code creates through `document.createElement` / `createTextNode` /
   * `createComment` get a Wasm-side mirror. Compiled code holds the mirror
   * (the page still sees the node itself), so `===`, Map keys and reads such
   * as nodeType, ownerDocument, parentNode, firstChild, lastChild,
   * nextSibling and previousSibling are answered in Wasm while no page
   * JavaScript can have run since the mirror learned them; mutations the
   * mirror can prove run no page code (inert elements, primitive arguments,
   * the DOM's own methods) skip the invalidation. Assumptions: the DOM's own
   * accessors for the mirrored members are not overridden on mirrored nodes,
   * and no legacy mutation event listener observes them. On a mirrored node a
   * key no DOM interface defines (React's `__reactFiber$…`) is compiled
   * code's own: such expandos live in Wasm, page JavaScript no longer sees
   * them, and compiled code no longer sees page-set properties of such keys. */
  experimentalDomMirror?: boolean;
  /** Kernel discovery (backend/wgsl/discover.ts): "report" writes `<stem>.kernel-discovery.json`, every loop of the
   * program with whether a WGSL kernel could compute it and, if not, the first reason why. "count" also makes each
   * loop report its trips at run time to `globalThis.__kernelDiscovery` (`enter(site, bound, start, inclusive, step)` once per
   * entry of a counted loop, `step(site)` once per iteration of any other), for trips per frame. Count builds are
   * measurement builds: the calls slow every loop down. "lower" also lowers each accepted loop whose output the next
   * statement uploads whole to a GPU buffer and no CPU code reads (backend/wgsl/auto-lower.ts): the kernel host runs it
   * on the GPU when its guards hold, and the loop runs otherwise. Its kernels go into `<stem>.kernels.wgsl` and the
   * manifest's `auto`. "shadow" also runs every other accepted top-level loop beside its kernel (the shadow lane,
   * `autoShadow`/`autoCompare`): the CPU's result stays the program's, the GPU's is compared with it, and the host
   * reports both lanes' times. For test and bench builds only. */
  experimentalKernelDiscovery?: "report" | "count" | "lower" | "shadow";
  /** Browser native dyn: each loop kernel discovery accepts (an untyped loop over typed arrays) gets a typed twin, chosen
   * once at loop entry when every array the loop touches is a compiled typed array of its kind, every number it reads
   * is a number and every index it reaches is in range; otherwise the loop runs as written
   * (backend/wgsl/loop-twins.ts). */
  experimentalTypedLoopTwins?: boolean;
  /** WasmGC modules: leave the functions a recorded run did not reach out of the module a page loads first
   * (backend/wasmgc/split.ts). "record" builds the module that records: run the page, then keep recordedFunctions' answer
   * for it as JSON. A path (relative to the entry's directory) names that recording: the build writes the first module to
   * `outPath` and the rest to `<stem>.cold.<hash>.wasm`, which loadWasmGc finds beside it and loads after the program
   * starts, or at once when the program calls into it earlier. Several paths, separated by commas, are recordings in the
   * order a visit gets to them: what each later one adds is a file of its own, loaded in that order, before the rest. What
   * is larger than 8 MB, which Chrome would refuse to load at once, goes into several files. A recording from another
   * version of the program still gives a correct build, only a less useful split. `<out>.split.json` says what went
   * where, or why the module stayed whole. Off by default. */
  experimentalColdSplit?: string;
  /** With experimentalColdSplit and recordings: before anything is written, prove that the first module and its parts are the
   * module they were made from (backend/wasmgc/split-proof.ts), or fail the build with SC3030 and the reason. A module the
   * split leaves whole needs no proof. `<out>.split.json` says what was proven. Off by default. */
  experimentalSplitProof?: boolean;
  /** Browser native dyn: `{ ...o }` and `f(...xs)` in untyped code copy a compiled object's properties or a compiled
   * array's items inside the module; a page value, an object with an accessor, one the page has seen and any other
   * iterable still go through the page, as every spread does with `false`. On by default, but for native hosts. */
  experimentalNativeSpread?: boolean;
  /** Browser native dyn: a page ArrayBuffer (a WebGPU mapped range, a fetch body) stays the page's own value when
   * it enters untyped code, instead of being copied into compiled memory at the crossing. It is copied in, once
   * per page buffer, only where compiled code builds a view over it (`new Float32Array(buf)`, `new DataView(buf)`,
   * a buffer source), and every such view shares that one copy, as views of a crossed buffer do by default. The
   * variable keeps the page's buffer: the page gets its own buffer back, and later views see the page's writes
   * made before them, but writes through a compiled view stay in the copy. */
  experimentalPageBuffersStayPage?: boolean;
  /** Exploratory (non-release) builds only: a TypeScript statement whose construct has no lowering compiles to a
   * runtime fence (a TypeError naming it when that statement runs), as JavaScript statements already do, instead of a
   * compile error, so a program with a few unlowered TypeScript statements can run and be measured. Release builds
   * ignore it: every refusal still fails them. */
  experimentalTsFences?: boolean;
  /** Native page programs under `experimentalTsNativeAny`: TypeScript that typed lowering refuses runs untyped instead, as
   * the same JavaScript would, and lists and plain objects stay one object where untyped code hands them to typed code. */
  experimentalTsUntyped?: boolean;
  /** WasmGC lanes: JavaScript's undefined reaching a slot declared `number` or `string` is held there (the reserved
   * undefined NaN, the null string) instead of trapping. On by default; false (or SCRIPTC_NO_UNDEFINED_SLOTS=1) turns
   * it off. */
  experimentalUndefinedSlots?: boolean;
  /** WasmGC native lanes: a cast of an untyped object to a pure dictionary (`unknown as Record<string, T>`) is a view of
   * that object (reads checked per read, writes, deletes and keys the object's own) instead of a checked copy. Also
   * SCRIPTC_WASMGC_CAST_WRITE_THROUGH=1. Opt-in while it is measured. */
  experimentalCastWriteThrough?: boolean;
  /** Browser target: a JavaScript function's JSDoc parameter types are trusted only where the checker (checkJs)
   * verifies its body with zero diagnostics, and only through a typed clone that verified callers reach directly and
   * every other caller reaches through an entry check on the arguments (frontend/lowering/checked-jsdoc.ts). The types
   * trusted are number, string, boolean and one JavaScript class of the program (a compiled instance of it or of a
   * subclass). Every other JSDoc type is a description, as under SCRIPTC_JS_SPECULATIVE_TYPES=1. Also
   * SCRIPTC_WASMGC_CHECKED_JSDOC=1. */
  experimentalCheckedJsdoc?: boolean;
  /** Browser target: JSX is read by the checker as tsc reads it (`jsx: "react-jsx"`, the project's jsxImportSource) and
   * lowered to the page runtime's calls (`jsx`, `jsxs`, `Fragment`), in place of rewriting it into calls before the
   * checker reads the file. Attributes then take their contextual types (`onChange={(e) => ...}` types `e`), generic
   * components their inferred type arguments, and the checker reports JSX errors as tsc does. For a runtime that is page
   * JavaScript (React in a browser build); a file whose runtime only a bundler names keeps the rewrite. Also
   * SCRIPTC_JSX_LOWERING=1. Off by default. */
  experimentalJsxLowering?: boolean;
  /** Browser target: check the program against the libraries its tsconfig's `lib` names (itself or through `extends`),
   * in place of ESNext and the DOM. A class that implements `Map<K, V>` or `Set<T>` as an older ES version declares them
   * is an error against ESNext, which adds members to both. Off by default. */
  projectLib?: boolean;
  /** Native-host builds (docs/HOST_IMPORT_ABI.md §5/§7): page nodes arrive as the host's
   * handle struct; compiled-value tests treat it as a page value. */
  hostHandles?: boolean;
  /** Production builds: runtime text carries no source sites. Refusal and fence messages drop their
   * `at <file>:<line>` suffix, and a module namespace's runtime id string is an opaque hash instead of its
   * `file:<absolute path>`. Compile-time diagnostics are unchanged. */
  stripSourceSites?: boolean;
  /** Source paths in runtime text (stack frames, refusal and fence messages) with a prefix replaced, as a C
   * compiler's `-ffile-prefix-map` does: `[["/home/me/project/", ""]]` makes them relative to the project. The first
   * matching `[from, to]` applies (`/` separators; a `from` with a drive letter matches without regard to case).
   * Compile-time diagnostics are unchanged. Ignored where stripSourceSites leaves no path. */
  sourcePathPrefixMap?: readonly (readonly [string, string])[];
  /** The folder that source paths in runtime text (stack frames, refusal and fence messages, module names) are relative
   * to: `node_modules/pkg/index.js`, `src/main.ts`. A file outside it shows as `external-<hash>/` and its path from the
   * folder around its package. `import.meta.url` and asset URLs keep `sourcePathPrefixMap`'s paths. Default: for a native
   * build with `optimization: "release"` and for a WasmGC `release` build, with no `sourcePathPrefixMap`, the repository
   * around the entry (the nearest folder with a `.git`, else with a package.json, else the entry's own), so a shipped
   * binary does not name its developer's folders (a WasmGC module's `__dirname` and `__filename` take that form too);
   * otherwise, and with `false`, the text has the paths `sourcePathPrefixMap` gives. */
  sourceTextRoot?: string | false;
  /** The tsconfig whose options, `types` and declaration files (`include`) the program takes, instead of the one nearest
   * the entry. A native page program's worker modules compile under the page program's config this way (their own
   * directory's config may be another project's, or a solution-style file with no options). */
  projectConfig?: string;
  /** Called with the refusals a JavaScript file's statements put off until run time (each throws where it runs), once the
   * program is lowered. A partial build calls it for every round. */
  onDeferred?: (deferred: readonly ScrDiagnostic[]) => void;
  /** Native page programs that hold an app's pages and its Node side in one program (an Electron app): the files whose
   * modules see Node's `process`. In every module none of them reaches, `process` is a page's: `typeof process` is
   * "undefined" and reading it throws (process.env stays, as bundlers replace it). Absent: every module sees it. */
  processModules?: readonly string[];
  /** The same programs: which modules call Node's fetch (no CORS check, as in Node), which the host serves as
   * `scriptcNodeFetch`: those the `from` files reach and the `except` files do not. A module both reach calls the page's
   * fetch, which the host checks. Absent: every module calls the page's. */
  nodeFetchModules?: { readonly from: readonly string[]; readonly except: readonly string[] };
  /** The same programs: the files whose modules resolve packages as Node resolves them (an Electron app's main process
   * and its utility processes), where the program's other modules resolve them as the page's bundler does. A package's
   * exports answer those modules with Node's conditions (`node`, then `import` or `require`, then `default`, and the
   * compile's `conditions`), and the other modules with the page's (`browser` and `module` first). A package file the
   * two worlds reach through different conditions is two files, so two modules. A module both worlds reach is one
   * module, which resolves as the page's (the result's notes say where Node's answer differs). The resolution world
   * reaches the checker as each module's specifier (resolution-worlds.ts). Absent: every module resolves as the page's. */
  nodeResolutionModules?: readonly string[];
  /** A page program that runs in Node only (project-gen --electron's main process, utility process or worker thread,
   * each compiled as its own layer): Electron's Node realms have no `window` or `document`, so in every module
   * `typeof window` and `typeof document` are "undefined" and reading either throws its ReferenceError, as for the
   * modules only nodeResolutionModules reach in a program that holds both worlds. */
  nodeWorld?: boolean;
  /** The conditions the modules of nodeResolutionModules match in package exports, besides `import` or `require` and
   * `default` (and the compile's `conditions`), each taken at its key's position as Node and bundlers take the first
   * matching key: `["node"]`, Node's own (the default), or `["module", "node"]`, as Vite's and electron-vite's
   * server-side build of a main process resolves (`ssr.resolve.conditions`). */
  nodeResolutionConditions?: readonly string[];
  /** The same programs: files whose modules the app ships bundled as CommonJS (an Electron layer whose bundler writes a
   * `.cjs` file from ES modules). In the app's own modules they reach (not node_modules), `__dirname` and `__filename`
   * are defined, as the bundle defines them, where an ES module run as written has neither: the module's own file and
   * folder, through the source path map, as `import.meta.filename` and `import.meta.dirname` give them. */
  bundledCjsModules?: readonly string[];
  /** JSX that the app's bundler compiles with an automatic runtime (project-gen reads @vitejs/plugin-react from a layer's
   * Vite config): a .jsx or .tsx file under `root` whose tsconfig names no runtime (no "jsx", "preserve", or no
   * tsconfig) is rewritten into calls of `importSource`'s jsx-runtime, as with `"jsx": "react-jsx"`. */
  jsxRuntimes?: readonly { readonly root: string; readonly importSource: string }[];
  /** WasmGC output: also write `<out>.map`, a source map from the module's code to the original sources (statement
   * locations and calls), and a `sourceMappingURL` custom section naming it. Off by default: the module is then
   * byte-identical to a build without the option. Environment: SCRIPTC_WASMGC_SOURCE_MAP=1. `sources` are the file
   * paths the compiler read; a build script rewrites them to URLs. */
  sourceMap?: boolean;
  /** With sourceMap: the URL the module's sourceMappingURL section names (default `<out file name>.map`). A page that instantiates
   * from bytes (WebAssembly.compile of a fetched ArrayBuffer) has a `wasm://` script URL a relative name cannot resolve against:
   * give the map's absolute URL. Environment: SCRIPTC_WASMGC_SOURCE_MAP_URL. */
  sourceMapUrl?: string;
  /** With sourceMap: embed each source's text (`sourcesContent`; larger maps). Environment: SCRIPTC_WASMGC_SOURCE_MAP_CONTENT=1. */
  sourceMapContent?: boolean;
  /** Typed host modules (HOST_IMPORT_ABI section 7): an ambient `declare module "scheme:name"` the typed ABI cannot express (a non-function export, an
   * unmappable parameter or result) is a compile-time refusal. Off (default): such a module stays on the untyped page-module path (island.import). */
  strictHostModules?: boolean;
  /** Browser native WasmGC (GC_DISCOVERY.md; default 5 for profile-guided browser native WasmGC
   * without a shared runtime, else 0, DEFAULT_DYN_INLINE_SLOTS in index.ts; 0 turns it off):
   * the first N property slots of every native object are fields of the
   * object itself (dyn:obj {shape, slots, proto, js, s0..sN-1}) instead of
   * elements of a separate slot array, so an object with at most N
   * properties is one allocation instead of two (V8's in-object properties).
   * Slots past N live in the overflow array. Unobservable: only the layout
   * changes. 0 keeps every slot in the array. 1..16. */
  experimentalDynInlineSlots?: number;
  /** Restrict the experimental read path to these constant property names. */
  experimentalJsSpecializeProperties?: readonly string[];
  /** Separate diagnostic lane: export guard-hit/fallback counters (guarded:
   * per dispatcher, exported globals; profile: per guarded site, __pgo_sites()
   * and __pgo_count(i), entries at 2k and fallbacks at 2k + 1 for the site
   * whose report entry has counter k). */
  experimentalJsSpecializeCounters?: boolean;
  /** wasmgc RELEASE build (tests/wasmgc-browser/release-contract.mjs checks it): an optimized
   * artifact or an actionable failure. Any reachable compiler-generated
   * unsupported-operation fence fails the build (one diagnostic per site),
   * and a capability manifest (`<out>.manifest.json`) is written beside the
   * artifact. Exploratory builds (the default) keep fences as runtime errors:
   * in JavaScript sources, a construct the wasmgc backend cannot emit fences
   * at the innermost expression (else statement, else function) holding it,
   * a TypeError naming the construct when that code runs; TypeScript sources
   * stay compile errors. `<out>.fences.json` lists every fence of the build. */
  release?: boolean;
  /** wasmgc: how the module links with other wasm modules (C, Rust or compiled TypeScript) in one memory, instantiated
   * side by side or merged into one binary: where its FFI imports, memory and allocator come from (docs/linking.md;
   * see WasmGcLink). */
  wasmLink?: {
    namespace?: string;
    ffiModule?: string;
    imports?: Record<string, string | { module: string; name: string }>;
    memory?: { module: string; name: string; shared?: boolean };
    allocator?: { module: string; alloc: string; free: string };
    exports?: string[];
    /** JSPI: link exports wrapped with WebAssembly.promising (see WasmGcLink). */
    promising?: string[];
    /** Runtime kernels a linked Rust std module provides (see WasmGcLink). */
    kernels?: { fmod?: { module: string; name: string } };
    /** Experimental discrete library compilation: dyn values cross modules (see WasmGcLink). */
    sharedRuntime?: { role: "owner" } | { role: "client"; owner: string; atoms: string[] };
  };
  /** Experimental separate compilation (link/object.ts, docs-draft/OBJECT_FILES_POC.md): lower the entry as one object
   * unit. Symbols are tagged by their file's path relative to `root` instead of by its position in the program, and the
   * entry's own declarations are reachability roots. Only `compileObject` and `compileProgramObjects` set it. */
  objectUnit?: ObjectUnit;
  /** With `outputKind: "ir"`: the lowered module is handed here instead of being written to `outPath`. A whole program's
   * IR can exceed V8's longest string as JSON; compileProgramObjects partitions it in memory. With `outputKind:
   * "wasmgc"`: the module as the WasmGC lane lowers it is handed here and nothing is emitted (migration measures). */
  objectIrSink?: (mod: IrModule) => void;
  /** Called with the lowered program before code generation, which then goes on (the project-gen check, profile/check.ts).
   * A build restored from the build cache lowers nothing and does not call it. */
  onLowered?: (mod: IrModule) => void;
  /** Shape inference's typed overlay for opted-in packages' JavaScript.
   * True enables it, false disables it (`--no-shape-overlay`); unset
   * follows SCRIPTC_SHAPE_OVERLAY. A package opts out with
   * `"scriptc": { "packages": { "<name>": { "shapes": false } } }`. */
  shapeOverlay?: boolean;
  /** Outbound native FFI manifest. Its signature-only TypeScript bindings
   * lower to direct C ABI calls. Source outputs retain those declarations;
   * archive/system-library inputs join only an executable link. */
  ffiProfilePath?: string;
  /** Attach the machine-readable external link recipe to an object result.
   * Valid only with outputKind "obj"; it never invokes a linker. */
  nativeLinkInfo?: boolean;
  /** LLVM lane, one program among several in one process (a piece of the threaded client): the program's entry
   * function and whether it runs the event loop. `symbol` replaces `main` (same signature, `int (int argc, char
   * **argv)`); with `runsLoop: false` the entry runs the program's top-level code and returns 0 (1 on an uncaught
   * throw) without running the loop, so a later entry on the same thread runs the loop that serves both (the runtime
   * keeps one loop per thread under SCR_THREAD_INSTANCES). Absent: the classic `main` that runs the loop. */
  nativeEntry?: { symbol: string; runsLoop: boolean };
  /** LLVM lane: entry-module functions exported as C symbols for another program in the same process to call (a
   * piece's seam: the WasmGC lane's wasmLink.exports). Each entry is a seam manifest's function (`*.link.json`):
   * `name` the function's IR name, `symbol` the C symbol, `params` per-argument classes -- f64 (double), u32, i32,
   * bool (uint8_t), bytes (pointer + length, copied in), mutable-bytes (pointer + length, a Uint8Array viewing the
   * caller's memory in place) -- and `returns` void, f64 or bool. A throw escaping the function is reported as
   * uncaught. The functions must be synchronous. */
  nativeExports?: readonly { name: string; symbol: string; params: readonly string[]; returns: string }[];
  /** LLVM lane: the program links a thread-instanced runtime (the pack's thread-* flavor, SCR_THREAD_INSTANCES) and
   * keeps its module state thread-local, so each thread runs a runtime instance of its own. A page program's
   * executable sets it itself when it has worker pieces (`workerPieces`); a worker piece is compiled with it and a
   * `nativeEntry`. */
  threadInstances?: boolean;
  /** LLVM lane, a page program's executable (`browser`): its page-style worker pieces, as `compile()` builds them
   * (frontend/page-worker-pieces.ts): each a privatized program object with its entry, registered with the host before
   * main and linked beside the program. Absent: `compile()` finds the program's worker modules and builds them; an
   * empty list builds none. `features` is what the piece needs from the link (its artifact's `linkFeatures`). */
  workerPieces?: readonly {
    name: string;
    entry: string;
    object: string;
    features?: EarlyExecutableNativeFeatures;
  }[];
  /** LLVM lane, a worker piece (`nativeEntry`, `threadInstances`) that holds several page workers: each worker module
   * and the symbol a thread enters it by, the program's entry module first. A thread runs the module its symbol names
   * (and what that imports), with module state of its own, as a piece of its own would; the modules the workers share
   * compile once. `nativeEntry` is then the program's own start, which the symbols call. */
  pageWorkers?: readonly { source: string; entry: string }[];
  /** LLVM lane, a page program's executable (`browser`) with two or more workers that are ES modules: true compiles
   * them as one program (one piece with an entry for each, `pageWorkers`), false compiles each alone. Absent: as one
   * program when their own modules repeat at least PAGE_WORKERS_TOGETHER_MIN_SHARE of their code across the workers'
   * module graphs (frontend/page-worker-pieces.ts pageWorkersShare), and the result's `notes` give the share when
   * they don't. One program builds the shared modules once (smaller, and faster to build when they share much); for
   * workers that share little it saves little and takes more time and memory to build. */
  pageWorkersTogether?: boolean;
  /** `--tier` (frontend/tier-analysis.ts). "static-only" keeps every demotion
   * request a refusal (design invariant I2). Until demotion lands both modes
   * compile exactly as before. */
  tier?: TierMode;
  /** `--strict`: Node islands are refused and untyped values fail, so under
   * --provenance-sources a mapped source's published dependencies compile
   * from their shipped JavaScript (typed by the app's declarations) instead
   * of becoming islands or refusals. Outside strict the default build is
   * unchanged. */
  strict?: boolean;
}

/** Executable compile options. This remains the compatibility type for the
 * historical compile() API, whose omitted output kind means executable. */
export interface CompileOptions extends CompileBaseOptions {
  outputKind?: "exe";
  /** Internal validation lane retained for helper-object artifact tests.
   * Supported ordinary LLVM executable builds select this path automatically. */
  nativeProgramObject?: boolean;
}

/** Source-artifact compile options, discriminated by the required kind. */
export interface CompileSourceOptions extends CompileBaseOptions {
  outputKind: Exclude<CompileOutputKind, "exe">;
}

/** Internal/dynamic request shape for callers that select the kind at runtime.
 * Statically executable/source callers should prefer the narrower interfaces. */
export interface CompileRequestOptions extends CompileBaseOptions {
  outputKind?: CompileOutputKind;
  /** Internal validation lane for executable requests. */
  nativeProgramObject?: boolean;
}

export type CompileArtifact =
  | { kind: "ir"; path: string }
  | {
      kind: "wasmgc"; path: string;
      /** Async/generator frame liveness: resume functions pruned, kept whole (a node the pass cannot see; the counts are by Binaryen
       * expression id), and dead reference slots cleared at a suspension. */
      asyncLiveness?: { pruned: number; kept: number; slotsCleared: number; opaqueKinds: Record<number, number> };
      /** What the release optimisation ran: tool hashes, ordered arguments, the staged path taken (emitter.ts WasmOptReceipt). */
      optimizer?: WasmOptReceipt;
      /** Wall time per backend phase, ms (emitter.ts WasmGcEmitResult.phases), generated helpers' share, and the artifact writes. */
      emitPhases?: Record<string, number>;
      emitHelpers?: { count: number; ms: number };
      /** SCRIPTC_WASMGC_DEFER_FINISH: the wasm-opt passes the caller still owes the module (WasmGcEmitResult.pendingFinish). */
      pendingFinish?: string[];
      writeMs?: number;
      /** The resolved capabilities the artifact records (its scriptc.capabilities section and `<out>.capabilities.json`). */
      capabilities?: ResolvedCapabilities;
      /** What the module uses that the capability plan reads. */
      capabilityUses?: CapabilityUses;
      /** The variant set, preferred first: one entry, or two when a compat variant was built (`<out>.variants.json`). */
      variants?: { path: string; key: string; requires: Requirement[] }[];
      /** Why each capability value was chosen (--explain-capabilities). */
      explainCapabilities?: string[];
      /** The intrinsics manifest's outcome: what was substituted, and the entries left out with why. */
      substitutions?: { applied: import("./backend/wasmgc/capabilities.js").AppliedSubstitution[]; warnings: string[] };
      /** The kernel lane's sidecars and the kernels that stay on the CPU (backend/wgsl). */
      kernels?: import("./backend/wgsl/emit.js").KernelBuildReport;
      /** Upload kernels (frontend/upload-kernels.ts): each `queue.writeBuffer` site scanned, lowered or why not. */
      uploadKernels?: import("./frontend/upload-kernels.js").UploadKernelsReport;
    }
  | { kind: "llvm"; path: string }
  | { kind: "asm"; path: string }
  | {
      kind: "obj";
      path: string;
      nativeLinkInfo?: NativeLinkInfo;
      /** A worker piece's link needs, which its page program's link adds (`workerPieces`). */
      linkFeatures?: EarlyExecutableNativeFeatures;
    }
  | {
      kind: "exe";
      path: string;
      translationUnitPath: string;
      backend: "llvm";
      /** How a `profileUse` build's profile matched the program's functions. */
      profileMatch?: NativeProfileMatch;
    };

/** What the build decided on its own that its author should hear about, one line each, whether the build passed or
 * not: page workers that compiled one piece each because as one program they did not compile, with the reason.
 * Omitted when there is nothing to say. */
type BuildNotes = { notes?: readonly string[] };

export type CompileFailure = {
  ok: false;
  diagnostics: ScrDiagnostic[];
  sourceTexts: Map<string, string>;
} & BuildNotes;

/** The files a native page program (`browser` on the LLVM lane) reaches by URL, absolute and sorted: every asset-URL
 * import (`./x.png?url`) and each WebAssembly module `new URL("./x.wasm", import.meta.url)` names. The program names them
 * by their mapped file: URLs (`sourcePathPrefixMap`), which the native host reads under its document root, so whoever
 * installs the executable ships each at its mapped path there. Omitted when there are none. */
type ProgramAssets = { assets?: readonly string[] };

/** Non-failing findings of a successful build: divergence warnings
 * (SC6xxx — sites that compile but can behave differently from Node), with
 * the sources they point into. Present only when the build lowered the
 * program and found at least one; a cache hit that skips lowering carries
 * none (`scriptc coverage` always reports them). */
export interface CompileWarnings {
  warnings?: ScrDiagnostic[];
  sourceTexts?: Map<string, string>;
  /** The Node islands the build ran: the npm packages and the program
   * modules (absolute file paths). Reported again on an executable cache
   * hit, so a runner can tell an island result from a native one. */
  islands?: { packages: string[]; modules: string[] };
  /** What the build's frontend pass lowered (lowerer.ts's coverage stats):
   * statements attempted, statements that could not be lowered, functions
   * whose signatures were skipped, and how many statements compile into
   * dynamic-tier functions. The build measured these on the program it
   * compiled, so a caller can assert its lowering quality without a second
   * `analyze()` pass over the same program. Absent on an executable cache
   * hit, which skips the frontend; `scriptc coverage` reports coverage from
   * the analysis that always lowers. */
  stats?: LowerStats;
}

export type CompileSourceResult =
  | ({
      ok: true;
      artifact: Extract<CompileArtifact, { kind: "ir" | "wasmgc" | "llvm" | "asm" | "obj" }>;
    } & ProgramAssets &
      BuildNotes &
      CompileWarnings)
  | CompileFailure;

/** Historical executable result shape retained for source compatibility. */
export type CompileResult =
  | {
      ok: true;
      binaryPath: string;
      llvmPath: string;
      irPath?: string;
      backend: "llvm";
    }
  | CompileFailure;

export type CompileExecutableResult =
  /** The generated LLVM source is retained beside the executable. */
  | (Extract<CompileResult, { ok: true }> & ProgramAssets & BuildNotes & {
      artifact: Extract<CompileArtifact, { kind: "exe" }>;
    } & CompileWarnings)
  | CompileFailure;

/** Result union for callers that choose outputKind dynamically. */
export type CompileRequestResult = CompileSourceResult | CompileExecutableResult;

export interface CompileLibraryOptions {
  profilePath: string;
  /** Where the archive and the kept program TU land. */
  outDir: string;
  /** Artifact path. Default: <stem>.lib.a, or <stem>.wasm for wasm32-wasi. */
  outPath?: string;
  emitIr?: boolean;
  sanitize?: boolean;
}

export type CompileLibraryResult =
  /** `sidecarPath` is present exactly when the profile declares a
   * `sidecar` section: the contract JSON written beside the archive by
   * the same invocation (ask 2). */
  | {
      ok: true;
      archivePath: string;
      llvmPath: string;
      backend: "llvm";
      irPath?: string;
      sidecarPath?: string;
    }
  | { ok: false; diagnostics: ScrDiagnostic[]; sourceTexts: Map<string, string> };

/** What a coverage analysis lowers. "full" lowers the unreached remainder
 * in a throwaway pass; "reached" skips it, so the report covers the entry
 * path only. */
export type CoverageMode = "full" | "reached";

export interface AnalyzeOptions {
  /** Analyze as a --dynamic build (island constructs lower instead of
   * producing requires-dynamic diagnostics). */
  dynamic?: boolean;
  /** `--coverage`: "full" (the default) also lowers the code the entry never
   * reaches, in a throwaway pass. "reached" skips it: the report has no
   * unreached group, its statement totals count reached statements only,
   * and it says the unreached code was not analyzed. */
  coverage?: CoverageMode;
  /** --npm-static (see CompileOptions.npmStatic): the analysis compiles
   * opted-in packages' JS as program modules and the coverage report
   * carries each package's static/fallback status. */
  npmStatic?: readonly string[] | "auto";
  /** `--define` (see CompileBaseOptions.define). */
  define?: Defines;
  /** Analyze with the outbound native bindings from this FFI manifest. */
  ffiProfilePath?: string;
  /** Coverage-only external host type surfaces: exact bare module
   * specifier → local declaration file. The checker uses the declarations
   * to analyze project code, but imported runtime values remain explicit
   * SC1010 blockers rather than being counted as executable. */
  externalTypes?: Readonly<Record<string, string>>;
  /** Analyze for the browser target (WasmGC), as `compile`'s `browser`
   * does: lowering follows that target's rules and the analysis is dynamic. */
  browser?: boolean;
  /** With `browser`: the dynamic-value model, as `compile`'s `dynModel`. */
  dynModel?: "engine" | "native";
  /** Extra package resolution conditions, as `compile`'s `conditions`. */
  conditions?: readonly string[];
  /** As `compile`'s `interfaceClassArms`. */
  interfaceClassArms?: boolean;
  /** As `compile`'s `strictFrontend`. */
  strictFrontend?: CompileBaseOptions["strictFrontend"];
  /** As `compile`'s `experimentalTsNativeAny` (needs `browser` and the native `dynModel`):
   * the production recipe's TS `any` representation, so a census matches the shipped build. */
  experimentalTsNativeAny?: boolean;
  /** `--tier` (see CompileBaseOptions.tier). */
  tier?: TierMode;
  /** `--explain-dynamic`: attach the tier-assignment report
   * (CoverageInput.tiers). Such analyses bypass the verdict cache. */
  explainDynamic?: boolean;
  /** `--wasm <file>`: WebAssembly module files the program loads that its
   * sources do not name (absolute paths); reported with the discovered ones. */
  wasm?: readonly string[];
  /** The Node island policy's command-line half (report-only: coverage
   * reports which packages and modules would run in a Node island). */
  nodeIslands?: NodeIslandOptions;
  /** `--strict` (see CompileBaseOptions.strict): with --provenance-sources,
   * a mapped source's published dependencies compile from their shipped
   * JavaScript so the analysis reports what they cost, instead of the
   * island the default build would give them. */
  strict?: boolean;
}

export interface AnalyzeResult {
  coverage: CoverageInput;
  sourceTexts: Map<string, string>;
  /** The conversions of the lowered program that build a new object
   * (frontend/lowering/width-copies.ts), present when it has any. */
  widthCopies?: WidthCopyFact[];
}

/** A build-time check of a host method's calls (CompileBaseOptions.hostCallChecks), declared in
 * frontend/browser-target.ts beside the state that holds the checks. */
export type { HostCallCheck };
