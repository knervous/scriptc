/** A part of a split module: its bytes, or the module compiled with {@link linkedCompileOptions}. With `imports`, further
 * import modules of this part's own (string constants supplied per file, under `'`). */
export type ColdModule = Uint8Array | object | { module: Uint8Array | object; imports: Record<string, Record<string, unknown>> };

/** Where the parts of a split module (experimentalColdSplit) come from, by their number in {@link splitRecord}'s `parts`. */
export interface ColdModuleSource {
  /** Asked when the program calls into a part before it has arrived. */
  now(part: number): ColdModule;
  /** Asked for each part in turn in the background, once the first module is instantiated. */
  later?(part: number): Promise<ColdModule>;
}

/** Options for {@link instantiateWasmGc}. Every field is optional. */
export interface WasmGcHostOptions {
  /** Where `console.log`, `console.info` and `console.debug` go in a program built without `--browser`. Default:
   * the engine's `console.log`. A page program (`--browser`) uses the page's own `console`. */
  log?: (...values: unknown[]) => void;
  /** Where `console.error` and `console.warn` go in a program built without `--browser`. Default: the engine's
   * `console.error`. */
  error?: (...values: unknown[]) => void;
  /** An exception escaping a timer callback or a microtask drain. Default: the engine's own report. */
  onUncaught?: (error: unknown) => void;
  /** Modules the program imports but does not compile, by specifier: typed `host:` modules (`"host:clock"`) and npm
   * packages a page program keeps as JavaScript. Each is a namespace object of functions and values. */
  modules?: Record<string, Record<string, unknown>>;
  /** `import(key)` of a module outside the program: a loader answering its namespace (else `modules[key]`). */
  importModule?: (key: string) => Promise<unknown>;
  /** `import.meta.env`, for a page program built against a bundler's build-time environment. */
  env?: Record<string, unknown>;
  /** The most promise-returning host calls admitted at once; a call beyond it rejects with a busy error. Default 64. */
  promisingLimit?: number;
  /** `auto` (the default): a capability the engine lacks but the loader can supply (the JS String Builtins and
   * imported string constants) is supplied from plain JavaScript and listed in `capabilities.fallbacks`. `strict`:
   * refuse instead. */
  capabilities?: "auto" | "strict";
  /** How strings are served: `auto`, `engine` (refuse when the engine lacks them), `constants` (the engine's builtins,
   * the string constants as an ordinary import module) or `polyfill` (no engine string support). */
  strings?: "auto" | "engine" | "constants" | "polyfill";
  /** A module built `threads=shared` runs on a shared memory under `auto` (the default) and `shared`, which refuse,
   * naming what is missing, where the engine or page cannot share memory (a page must be cross-origin isolated);
   * `off` refuses it. `shared` refuses a module built without threads, which `auto` and `off` load as before. */
  threads?: "auto" | "off" | "shared";
  /** With a `threads=shared` module: the shared `WebAssembly.Memory` it runs on (the one the other threads' instances
   * use), or the limits, in 64 KiB pages, of the one the loader makes (default: the module's minimum, up to 16384). */
  memory?: object | { initial?: number; maximum?: number };
  /** A split module (experimentalColdSplit): where its other parts come from. loadWasmGc finds them beside the first. */
  cold?: ColdModuleSource;
}

/** An engine capability a module can require. The two string capabilities are soft: the loader supplies them. */
export type Requirement =
  | "wasm-gc" | "exnref" | "legacy-eh" | "simd" | "relaxed-simd"
  | "js-string-builtins" | "imported-string-constants"
  | "resizable-memory-buffer" | "jspi" | "shared-memory" | "cross-origin-isolation";

/** The capability mode a module was built under. */
export interface CapabilityMode {
  eh: "exnref" | "legacy";
  views: "resizable" | `fixed:${number}`;
  relaxedSimd: boolean;
  threads: "off" | "shared" | "auto";
}

/** What a module records about itself (its `scriptc.capabilities` section, and `<out>.wasm.capabilities.json`). */
export interface ResolvedCapabilities {
  schema: "wgc-cap/1";
  /** The canonical mode key, for example `wgc-cap/1;eh=exnref;views=resizable;relaxed=0;threads=off`. */
  key: string;
  mode: CapabilityMode;
  variant: "preferred" | "compat";
  requires: Requirement[];
}

/** What this engine and page offer, by probe (each probe is a module of a few dozen bytes, validated, never run). */
export type EngineCapabilities = Record<Requirement, boolean> & { sharedArrayBuffer: boolean; atomicsWaitAsync: boolean };

/** What an instance needed, what the engine offered, and each fallback taken (`strings:constants`,
 * `strings:polyfill`). `required` is null for a module built before capabilities were recorded. */
export interface InstanceCapabilities {
  required: ResolvedCapabilities | null;
  provided: EngineCapabilities;
  fallbacks: string[];
}

/** A variant set (`<out>.wasm.variants.json`): artifacts in order of preference. */
export interface VariantSet {
  schema: "wgc-variants/1";
  variants: { file: string; key: string; requires: Requirement[] }[];
}

/** An instantiated module. */
export interface WasmGcInstance {
  /** The WebAssembly instance. */
  instance: { exports: Record<string, unknown> };
  /** Runs the program's top level. A module with top-level await returns its evaluation promise. */
  main(): void | Promise<void>;
  /** Timers still scheduled (set, not yet fired or cleared) that keep the program alive, as in Node. */
  pendingTimers(): number;
  /** Cancels every scheduled timer. */
  stopTimers(): void;
  /** What the module needed, what the engine offered, and the fallbacks taken. */
  capabilities: InstanceCapabilities;
  /** A `threads=shared` module: the shared memory it runs on. */
  memory?: object;
  /** A split module: settles when every part is in place. */
  cold?: Promise<void>;
  /** A module built with `--split record`: the functions that have run so far, to keep as JSON and build again with. */
  recording?(): { schema: string; functions: string[] };
}

/** A module scriptw built, for a loader: a response holding it, awaited or not (`fetch("/page.wasm")`), its bytes, or
 * the module compiled. A response from the network is compiled as it arrives when it is served as `application/wasm`,
 * which is also what lets Chromium keep the compiled code for the next visit; any other response is read first. */
export type WasmGcSource = ModuleResponse | PromiseLike<ModuleResponse> | Uint8Array | object;
/** What the loader reads of a response (the global `Response`, which not every program's types have). */
export interface ModuleResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly url: string;
  readonly headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Compiles and instantiates a module scriptw built, with its host imports. Call `main()` on the result to run it. */
export function instantiateWasmGc(source: WasmGcSource, opts?: WasmGcHostOptions): Promise<WasmGcInstance>;

/** What {@link instantiateLinked} answers. */
export interface WasmGcLinkedInstance {
  /** The WebAssembly instance. */
  instance: { exports: Record<string, unknown> };
  /** What the binary needed, what the engine offered, and the fallbacks taken. */
  capabilities: InstanceCapabilities;
  /** Each compiled module in the binary, by its link namespace ("" for a link with none): its exports with the
   * namespace prefix removed, and `main()`, which runs its top level. */
  modules: Record<string, Omit<WasmGcInstance, "instance" | "capabilities"> & { exports: Record<string, unknown> }>;
}

/** Instantiates a module built with a link (`link` in compile, `--link`), or a binary merging several. `namespaces`
 * gives each compiled module its host options, keyed by its link namespace ("" for a link with none). `imports` supplies
 * every other import module: the linked modules' exports under their module names, and the memory when the link
 * imports one (`{ env: { memory }, lib: lib.instance.exports }`). Instantiate the modules it imports from first, run
 * any initializer they need, then call each compiled module's `main()` once, before calling its exports. See
 * docs/linking.md. */
export function instantiateLinked(source: WasmGcSource, namespaces: Record<string, WasmGcHostOptions>,
  imports?: Record<string, Record<string, unknown>>): Promise<WasmGcLinkedInstance>;

export interface WasmGcThreadsOptions extends Omit<WasmGcHostOptions, "threads"> {
  /** How many worker threads, each with its own instance on the shared memory. */
  workers: number;
  /** The worker script. Default: the loader's own `thread-worker.js`; a bundled page names where it put it. */
  workerUrl?: string | URL;
}

/** A `threads=shared` module running on this thread (the owner) and on `threads` workers, every instance on one
 * shared memory. */
export interface WasmGcThreads {
  environment: "node" | "browser";
  threads: number;
  /** The compiled module the instances share. */
  module: object;
  /** The shared memory, or undefined for a module that imports none. */
  memory: object | undefined;
  /** This thread's instance, its top level already run. */
  owner: WasmGcInstance;
  /** The owner instance's exports: the entry's exported functions. */
  exports: Record<string, (...args: any[]) => any>;
  /** Calls an export on one worker's instance. A worker runs its calls one at a time, in order. */
  call(worker: number, name: string, ...args: unknown[]): Promise<unknown>;
  /** Calls an export on every worker at once, with `args` or `args(worker)`: the results by worker. */
  all(name: string, args?: readonly unknown[] | ((worker: number) => readonly unknown[])): Promise<unknown[]>;
  /** Stops the workers; pending calls reject. */
  terminate(): Promise<void>;
}

/** Runs a module built with `--capabilities threads=shared` on `workers` worker threads (Node `worker_threads`, or a
 * page's module Workers) plus this thread, all on one shared memory. The calls take scalars and byte arrays as
 * (address, length) in that memory. Refuses a module built without threads, and a page that is not cross-origin
 * isolated, naming what is missing. */
export function startWasmGcThreads(source: WasmGcSource, options: WasmGcThreadsOptions): Promise<WasmGcThreads>;

export interface LoadWasmGcOptions extends WasmGcHostOptions {
  /** Reads a URL's bytes in place of `fetch`, for example for file: URLs under Node. */
  read?: (url: URL) => Promise<Uint8Array | ArrayBuffer>;
  /** Compile the module from the network response as it arrives, which is what lets Chromium keep the compiled code for
   * the next visit. Default: true; false reads the bytes first, as a response that is not `application/wasm`, a `read` of
   * your own and a `strings` mode always do. */
  stream?: boolean;
}

/** Loads a module by URL: a variant set (`app.wasm.variants.json`, of which only the first variant this engine runs
 * is downloaded) or a `.wasm` (with its variant set when one sits beside it). The other parts of a split module are
 * found beside the first. */
export function loadWasmGc(source: string | URL, opts?: LoadWasmGcOptions): Promise<WasmGcInstance & { variant: string }>;

/** The options a page that compiles a module itself (`WebAssembly.compile(bytes, linkedCompileOptions(false))`) compiles
 * it with, before it hands the compiled module to instantiateWasmGc. `suppliedStrings`: the page serves the
 * string constants (import module `'`) itself. */
export function linkedCompileOptions(suppliedStrings: boolean): { builtins: string[]; importedStringConstants?: string };

/** What the first module of a split build (experimentalColdSplit) says about its other parts: their file names, beside it.
 * Null for a whole module. */
export function splitRecord(module: Uint8Array | object): { schema: string; parts: string[]; slots: number; imports: [string, string][] } | null;

/** The parts of a split module at `urls` (one, or each part's), for the `cold` option: `later` loads a part once the page
 * is idle, and a call that cannot wait reads it with a synchronous request. */
export function coldModuleAt(urls: URL | readonly URL[], later: (part: number) => Promise<ColdModule>): ColdModuleSource;

/** The first variant of a set this engine runs; throws, naming each variant's gap, when none does. */
export function chooseVariant(set: VariantSet, caps?: EngineCapabilities): VariantSet["variants"][number];

/** This engine's capabilities, probed once per realm (`fresh` probes again). */
export function detectCapabilities(fresh?: boolean): EngineCapabilities;

/** The capabilities a module records, from its bytes or a compiled `WebAssembly.Module`; null for an older module. */
export function requiredCapabilities(module: Uint8Array | object): ResolvedCapabilities | null;

/** What the page offers for a shared-memory (threaded) deployment. */
export interface DeploymentCapabilities {
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  atomics: boolean;
  atomicsWaitAsync: boolean;
  sharedWasmMemory: boolean;
  growableSharedViews: boolean;
  jspi: boolean;
}
export function deploymentCapabilities(): DeploymentCapabilities;
/** Throws an actionable error (naming COOP/COEP when the page is not isolated) unless every `required` entry holds. */
export function requireDeploymentCapabilities(required?: (keyof DeploymentCapabilities)[]): DeploymentCapabilities;

/** Statuses the task ring writes itself, and its claim/publish refusals. */
export const STATUS_CANCELLED: -3, STATUS_STALE: -4, STATUS_FAILED: -5;
export const RING_FULL: -1, RING_STOPPED: -2, RING_BAD_PUBLISH: -3;

export interface TaskRingLayout {
  /** Tasks in flight. Default 8. */
  slots?: number;
  /** Bytes per payload region, a multiple of 16. Default 64 KiB. */
  payloadBytes?: number;
}

/** Runs one task: the first `length` bytes of `payload` are its input. Answers a status (0 for success) and a result. */
export type TaskRunner = (entry: number, payload: Uint8Array, length: number, work: number) => { status: number; result: number };

export interface TaskRingOptions extends TaskRingLayout {
  /** `off`: the consumer is a task on this thread. `shared`: a consumer thread (needs `startConsumer` and shared
   * memory, which a page has only when cross-origin isolated). `auto` (the default): `shared` when possible, else `off`. */
  threads?: "auto" | "off" | "shared";
  /** The task runner, for `off` and for `auto`'s fallback. */
  run?: TaskRunner;
  /** Starts a consumer thread (a Worker that calls `runTaskConsumer` with these arguments). */
  startConsumer?: (buffer: SharedArrayBuffer, byteOffset: number, layout: Required<TaskRingLayout>) => void;
  buffer?: ArrayBufferLike;
  byteOffset?: number;
}

/** A bounded single-producer/single-consumer task ring. Both threads modes run the same protocol: the same tasks
 * give the same ids, statuses, results, refusals and order; only timing differs. */
export interface TaskRing {
  readonly threads: "shared" | "off";
  readonly buffer: ArrayBufferLike;
  readonly byteOffset: number;
  readonly slots: number;
  readonly payloadBytes: number;
  /** The next slot to fill, `RING_FULL` or `RING_STOPPED`. */
  claim(): number;
  payload(slot: number): Uint8Array;
  /** The task id, or `RING_BAD_PUBLISH`. */
  publish(slot: number, entry: number, length: number, work: number): number;
  /** Reaps completed tasks in submission order: how many. */
  reap(done: (taskId: number, status: number, result: number) => void): number;
  /** Tasks completed so far: read it before reaping, then wait from it. */
  completed(): number;
  waitForCompletion(seen: number): Promise<void>;
  /** No new tasks; queued ones settle as `STATUS_CANCELLED`. */
  stop(): void;
  /** Holds the consumer between tasks while set. */
  hold(on: boolean): void;
  /** 0 idle, 1 running, 2 exited. */
  consumerState(): number;
}

export function createTaskRing(options?: TaskRingOptions): TaskRing;
/** The consumer thread's loop: call it in a Worker over the ring's memory. Returns once the ring is stopped. */
export function runTaskConsumer(buffer: SharedArrayBuffer, byteOffset: number, layout: TaskRingLayout, run: TaskRunner): void;
/** Bytes a ring of `layout` needs. */
export function taskRingBytes(layout?: TaskRingLayout): number;

/** The kernel manifest a build writes next to the module (`<out>.kernels.json`, schema `scriptw.kernels/1`). */
export interface KernelManifest { schema: "scriptw.kernels/1"; wgsl: string; kernels: unknown[]; refused: { name: string; code: string; reason: string; file: string; line: number; column: number }[] }

/** One kernel run as the host saw it. Verified runs carry the error against the CPU reference. */
export interface KernelRunReport {
  kernel: string;
  lane: "cpu" | "gpu" | "verify";
  n: number;
  precision: "exact" | "relaxed";
  reason?: string;
  gpuMs?: number;
  /** Bytes uploaded (a resident only when its device copy was stale) and read back. */
  bytesIn?: number;
  bytesOut?: number;
  /** The bindings served from residents. */
  resident?: string[];
  maxUlps?: number;
  maxAbs?: number;
  intMismatches?: number;
  overTolerance?: number;
  compared?: number;
  /** f32 differences involving NaN, an infinity or a subnormal, which the relaxed class leaves unspecified. */
  special?: { nan: number; inf: number; subnormal: number };
}

/** A resident binding as the host holds it: whose copy is current, and what moved. */
export interface KernelResidentReport {
  id: number;
  label: string;
  bytes: number;
  /** `cpu`: the CPU copy is current; `both`; `gpu`: only the device's is; `released`. */
  state: "cpu" | "both" | "gpu" | "released";
  uploads: number;
  bytesUp: number;
  readbacks: number;
  bytesDown: number;
  copies: number;
  bytesCopied: number;
}

/** Every reported run, however many `reports` still holds. */
export interface KernelTotals {
  /** Reported runs by lane (`cpu`: runs a GPU-lane kernel left on the CPU, with a reason). */
  runs: { cpu: number; gpu: number; verify: number };
  /** Bytes uploaded by path over every GPU run, and bytes uploaded and read back. */
  uploads: { direct: number; staged: number; mapped: number };
  bytesIn: number;
  bytesOut: number;
}

/** A kernel host: pass `imports` as `modules: { "scriptw:kernels": host.imports }` to {@link instantiateWasmGc}, or
 * `runtime` to the kernel library's `useKernelRuntime` in an uncompiled program. */
export interface KernelHost {
  /** "gpu" once the host has a device. */
  readonly lane: "gpu" | "cpu";
  /** The device the kernels run on: share it with rendering to draw from residents' buffers. */
  readonly device: unknown;
  readonly adapter: { vendor?: string; architecture?: string; description?: string } | null;
  /** The latest run reports (`reportLimit`, 10,000 by default), oldest first. */
  readonly reports: KernelRunReport[];
  readonly totals: KernelTotals;
  readonly residents: KernelResidentReport[];
  /** Device validation errors noticed after the fact (a copy into a buffer of another device, ...). */
  readonly errors: string[];
  readonly imports: Record<string, (...args: any[]) => any>;
  readonly runtime: Record<string, (...args: any[]) => any>;
  /** Kernels with no GPU lane, and why. */
  readonly unavailable: Map<string, string>;
  /** Settles when the kernels are ready on the current device. */
  ready(): Promise<void>;
  destroy(): void;
}

/** A host for a build's kernels. `kernels`: `auto` (the GPU when WebGPU offers a device, else the CPU), `gpu`
 * (refuse without one) or `cpu`. `device`: a GPUDevice to run on, or `"program"` to wait for the program's own
 * (`useKernelDevice`), so its rendering shares the kernels' buffers. `verify`: check every GPU run against the CPU
 * reference and report the error. `poison`: fill a resident's CPU bytes with 0xff while only the device holds its
 * values, so a program that reads them without `read()` shows it (for tests). `reportLimit`: how many run reports
 * `reports` keeps (the latest; `totals` counts every run). */
export function createKernelHost(options: { manifest: KernelManifest; wgsl: string; device?: unknown; kernels?: "auto" | "gpu" | "cpu"; verify?: boolean; poison?: boolean; reportLimit?: number }): Promise<KernelHost>;
