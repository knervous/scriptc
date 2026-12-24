/** One piece of code a partial build fenced: where, what, and the refusal that caused it. */
export interface PartialFence { file: string; line: number; /** In a bundle: the module the code came from. */ module?: string; name: string; kind: "function" | "class" | "variable" | "statement"; code: string; message: string }

/** How a module links with other wasm modules (docs/linking.md). */
export interface WasmGcLink {
  /** Prefixes every export (`app.main`) and names the module's host imports `<namespace>:host`, so several compiled
   * modules can share one binary or one page. Default: none. */
  namespace?: string;
  /** The import module FFI-manifest functions come from (each imported under its manifest `symbol`). */
  ffiModule?: string;
  /** Per-function overrides: an FFI function's import module, or module and name, such as another compiled module's
   * prefixed export: `{ uiAdd: { module: "ui", name: "ui.uiAdd" } }`. */
  imports?: Record<string, string | { module: string; name: string }>;
  /** Import the linear memory instead of defining one. `shared: true` for a shared memory (worker threads, or a page's
   * memory shared with other modules; a page then needs cross-origin isolation). */
  memory?: { module: string; name: string; shared?: boolean };
  /** The allocator that owns the memory: `alloc(size) -> pointer` (16-byte aligned) and `free(pointer)`. The module
   * takes every typed array's storage from it. Link one whenever another module allocates in the same memory. */
  allocator?: { module: string; alloc: string; free: string };
  /** Entry-module functions to export for other modules and the host to call (`<namespace>.<name>`). */
  exports?: string[];
  /** Of `exports`, the ones the host wraps with `WebAssembly.promising` (JSPI), for programs that await host calls. */
  promising?: string[];
}

export interface CompileOptions {
  /** Run the migration rules as a build-time preprocessor (see `migrate`): "exact" or "assume". The files are not
   * changed; `<outPath>.migrate.json` lists the edits applied. */
  migrate?: "exact" | "assume";
  /** A partial build: when the compiler refuses code, the smallest function, method or top-level declaration holding
   * each refusal is fenced (calling it throws an error naming the refusal) and the build runs again until it passes.
   * The files are not changed; the result's `partial` and `<outPath>.partial.json` list every fence. */
  partial?: boolean;
  /** A `project-gen` output directory. With an overlay there (project-gen --apply overlay), each typed copy is read in
   * place of its source while the source is unchanged; the result's `overlay` says which. */
  profile?: string;
  /** An FFI manifest (a JSON file): binds functions the program declares (`declare function f(...)`) to functions
   * another wasm module supplies. Each call is a wasm import from the link's `ffiModule`. The manifest's `libraries`
   * are for native builds and are not read here, so one manifest serves both. See docs/linking.md. */
  ffi?: string;
  /** Link the module with another wasm module (a C, Rust or compiled TypeScript module) in one memory: the object, or
   * the path of a JSON file holding it. Instantiate the result with `instantiateLinked` (`scriptw/host`). */
  link?: string | WasmGcLink;
  /** Splits the module, so that a page first loads only what it runs at the start. `"record"` builds a module that
   * records: use the page, then keep `program.recording()` as JSON. Building with that file (or several, in the order a
   * visit gets to them) writes the first module to `outPath` and the rest beside it, as `<out>.cold.<hash>.wasm`;
   * `loadWasmGc` finds and loads them. A recording decides what comes first, never what the program does. */
  split?: "record" | string | string[];
  /** With `split` and recordings: prove that the files together are the module built whole, before they are written. The
   * build fails with SC3030 and the reason when that cannot be shown. */
  proveSplit?: boolean;
  /** Where to write the module. Default: the entry with a `.wasm` extension. Its host sidecar, the list of host
   * imports it uses, is written beside it as `<outPath>.host.json`. */
  outPath?: string;
  /** A page program: DOM, timers and typed `host:` modules, for a web page to load with `scriptw/host`. */
  browser?: boolean;
  /** A release build. */
  release?: boolean;
  /** Capability modes: `auto` (the default), `baseline` or `compat`, and/or a list such as
   * `eh=legacy,views=fixed:128,relaxed-simd,threads=shared,-jspi`. `auto` builds one compat variant
   * (`<out>.compat.wasm`) only when a target needs it and the program uses the feature that differs. `threads=shared`
   * builds a module for worker threads: it imports a shared `env.memory`, and the entry's exported functions are the
   * calls each thread's instance answers (`startWasmGcThreads` in `scriptw/host` runs it). `threads=auto` is refused
   * for now: it needs a single-threaded variant the compiler does not build yet. */
  capabilities?: string;
  /** The engines to support. Default `chrome>=137,firefox>=134,safari>=26.2,node>=24.15`. */
  targets?: string | string[];
  /** Package export and import conditions to add, such as `dom-stream`. `wasmgc` is always on: a package that maps it
   * to TypeScript source (`"wasmgc": "./src/index.ts"`) is compiled into the module from that source. */
  conditions?: string[];
  /** npm packages to compile into the module: their JavaScript is compiled with the program rather than loaded as npm
   * JavaScript. A package the compiler cannot take this way either stays npm JavaScript (with a note on stderr) or
   * fails the build with its diagnostics. */
  compilePackages?: string[];
  /** With `compilePackages` and `browser`: whether the program's `any` values are compiled values (the default,
   * `true`), as the compiled-in packages' values are, or page values (`false`, the representation without
   * `compilePackages`). */
  nativeAny?: boolean;
  /** An intrinsics manifest, as a path to its JSON or the object: functions of `compilePackages` packages replaced by
   * intrinsic kernels, each checked against the original at build time (README, "Intrinsic substitutions"). */
  intrinsics?: string | IntrinsicsManifest;
  /** With `browser`: how dynamic values are represented. `native` (the default) compiles them as WasmGC values, which
   * UI libraries and frameworks need; `engine` keeps them as engine values behind host calls, for the smallest module. */
  dynModel?: "native" | "engine";
  /** With `browser`: `Math.sin`, `Math.cos` and `Math.tan` are the page's own (`true`, the default), so a compiled call
   * returns the bits the page's JavaScript gets at the same cost for any argument; `false` computes them in the module
   * (fdlibm), the same double on every engine. A program importing `scriptw/math` always computes them in the module. */
  hostMath?: boolean;
  /** `Math.sin` and `Math.cos` are the module's fast routines (`true`, the default): within 2 ulp of the exact result,
   * faster, and computed two at a time in SIMD lanes inside number loops. `false` keeps them exact (the page's own with
   * `hostMath`, else fdlibm). A program importing `scriptw/math` always keeps them exact. */
  fastMath?: boolean;
}

/** An argument shape for the equivalence check: `num`, `int:<n>,<n>…`, `<kinds>[<length>]` with kinds among `f32`,
 * `f64` and `arr` joined by `|`, `=<k>` or `=this` (the same object as argument k or the receiver), or an object whose
 * fields are shapes. */
export type IntrinsicsArgShape = string | { [field: string]: IntrinsicsArgShape };

export interface IntrinsicsSubstitution {
  package: string;
  /** A semver range the installed version must satisfy. */
  version: string;
  /** The module file, relative to the package root. */
  module: string;
  /** The exported function, or */
  export?: string;
  /** `Class.prototype.method` or `Class.method` (the replacement takes the receiver first). */
  member?: string;
  /** `<module>#<export>`: relative to the manifest, or a package specifier such as `scriptw/math3d`. */
  with: string;
  /** `exact` (the default): bit-identical results; `relaxed-f32`: within `ulps` f32 ulps, refused under math=strict. */
  precision?: "exact" | "relaxed-f32";
  ulps?: number;
  /** `sha256:<hex>` of the original function's tokens; a build without it prints the value and leaves the function. */
  body?: string;
  check: { cases: { this?: IntrinsicsArgShape; args: IntrinsicsArgShape[] }[]; rounds?: number };
}

export interface IntrinsicsManifest { substitutions: IntrinsicsSubstitution[] }

/** A substitution a build applied. */
export interface AppliedSubstitution {
  package: string;
  version: string;
  module: string;
  target: string;
  with: string;
  precision: "exact" | "relaxed-f32";
  body: string;
  /** Rounds the equivalence check ran. */
  checked: number;
}

export type Requirement =
  | "wasm-gc" | "exnref" | "legacy-eh" | "simd" | "relaxed-simd"
  | "js-string-builtins" | "imported-string-constants"
  | "resizable-memory-buffer" | "jspi" | "shared-memory" | "cross-origin-isolation";

/** The resolved capabilities of a built module (also in `<out>.wasm.capabilities.json` and the module itself). */
export interface ResolvedCapabilities {
  schema: "wgc-cap/1";
  key: string;
  mode: { eh: "exnref" | "legacy"; views: "resizable" | `fixed:${number}`; relaxedSimd: boolean; threads: "off" | "shared" | "auto" };
  variant: "preferred" | "compat";
  requires: Requirement[];
  /** The intrinsic libraries the module imports. */
  intrinsics?: string[];
  /** The intrinsics manifest's substitutions the module carries. */
  substitutions?: AppliedSubstitution[];
}

export interface Diagnostic {
  message: string;
  /** The compiler's diagnostic code, such as `SC1001`, when it has one. */
  code?: string;
  file?: string;
  /** The 1-based line in `file`. */
  line?: number;
  /** How to change the program, when the compiler has a suggestion. */
  hint?: string;
}

export type CompileResult =
  | {
      ok: true;
      wasmPath: string;
      hostSidecarPath: string;
      /** `<out>.wasm.capabilities.json`. */
      capabilitiesPath: string;
      capabilities: ResolvedCapabilities;
      /** Preferred first; a second entry when a compat variant was built. */
      variants: { wasmPath: string; key: string; requires: Requirement[] }[];
      /** `<out>.wasm.variants.json`, present when there are two variants. */
      variantsPath?: string;
      /** Why each capability was chosen. */
      explainCapabilities: string[];
      /** The intrinsics manifest's substitutions this build applied. */
      substitutions: AppliedSubstitution[];
      /** Manifest entries left out (a changed function, a version outside the range, a package not compiled in). */
      substitutionWarnings: string[];
      /** The kernel lane (scriptw/kernel): the WGSL sidecars written next to the module, the kernels they hold, and each kernel that stays on the CPU, with the reason (code SC3020). Present when the program imports the library. */
      /** With `partial`: each fence the build placed (empty when nothing was refused). */
      partial?: PartialFence[];
      /** With `profile` (a project-gen output directory holding an overlay): the typed copies read in place of their
       * sources, and the stale ones (sources edited since project-gen), which compiled as written. */
      overlay?: { used: string[]; stale: string[] };
      kernels?: { wgsl: string; manifest: string; accepted: string[]; refused: { code: string; kernel: string; message: string; file: string; line: number; column: number }[] };
    }
  | { ok: false; diagnostics: Diagnostic[] };

/** Compiles a TypeScript or JavaScript entry and everything it imports to one WasmGC module. */
export function compile(entry: string, options?: CompileOptions): Promise<CompileResult>;

/** A diagnostic as text: `file:line: code: message`, with the parts it has, and its hint on a second line. */
export function formatDiagnostic(diagnostic: Diagnostic): string;

/** What a split's proof compared, or why there is none. */
export type SplitProof =
  | { proven: true; functions: number; unreached: number; stubs: number; partStubs: number; globals: number; imports: number; twoReferences: number }
  | { proven: false; reason: string };

/** Proves that a split build is the program built whole: `whole` is the file of the same build without `split`, `first`
 * the split build's first file, with the others beside it. Rejects when one of the two cannot be read. */
export function proveSplit(whole: string, first: string): Promise<SplitProof>;

export interface MigrationEdit { rule: string; level: "exact" | "assume"; file: string; line: number; summary: string; assumption?: string; start: number; end: number; text: string }
export interface MigrationPlan { kept: MigrationEdit[]; dropped: { edit: MigrationEdit; reason: string }[]; baseline: number; checks: number }
export interface MigrateOptions {
  /** "exact" (the default): only edits that keep the program's meaning. "assume": also edits that keep it under a named
   * assumption and may tighten static types. */
  level?: "exact" | "assume";
  /** Only these rules (ids). */
  rules?: string[];
  /** As in CompileOptions: packages compiled into the module, so the type check sees them as the build does. */
  compilePackages?: string[];
  /** Write the kept edits into the source files. */
  write?: boolean;
  /** Also compile the program before and after the edits and report the compiler's refusals and dynamic sites. */
  measure?: boolean;
  /** For `measure`: compile as a page program, as `CompileOptions.browser` does. */
  browser?: boolean;
  conditions?: string[];
}
/** `dynamicSites`: the program's own; `generatedSites`: those of the code the compiler generates. */
export interface MigrationMeasure { ok: boolean; refusals: number; dynamicSites: number; generatedSites: number }
/** Plans the migration rules over a program's own sources: each proposed edit, type-checked, kept or not with why. */
export function migrate(entry: string, options?: MigrateOptions): Promise<{ plan: MigrationPlan; report: string; written: string[]; measure?: { before: MigrationMeasure; after: MigrationMeasure } }>;

/** The hard WebAssembly features this engine lacks to run scriptw's modules (WasmGC, exception handling), by name;
 * empty when it has them all. */
export function missingWasmFeatures(): string[];

/** The plain-JavaScript fallbacks the loader takes on this engine (`strings:constants`, `strings:polyfill`). */
export function wasmFallbacks(): string[];

/** A message naming the missing features and the Node.js release that has them, or null when none is missing. */
export function unsupportedRuntimeMessage(): string | null;
