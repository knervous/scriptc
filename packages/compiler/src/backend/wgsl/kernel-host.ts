/* The kernel lane's loader (docs/intrinsics.md, "kernel"): serves the kernel library's lane calls from a build's
 * sidecars (`<out>.kernels.wgsl`, `<out>.kernels.json`) and a WebGPU device.
 * - `host.imports` is the `scriptw:kernels` host module for a compiled program:
 *   `instantiateWasmGc(bytes, { modules: { "scriptw:kernels": host.imports } })`.
 * - `host.runtime` is the same for an uncompiled program: `useKernelRuntime(host.runtime)`.
 * One run: check the bindings (reads in range, written bindings overlapping nothing, layout strides), copy each
 * binding in with `queue.writeBuffer` (which copies at the call), dispatch, copy the written bindings out, `mapAsync`,
 * and copy them back into the program's views. A verifying host (`verify: true`) answers lane 2: the GPU runs on the
 * inputs captured at the call while the CPU reference runs on the real bindings, and the written elements are then
 * compared against the kernel's declared tolerance and reported.
 * Resident bindings (`resident(binding)` in the library; DESIGN 5.3): bytes the host keeps in a device buffer between
 * runs. Each is in one of three states: the CPU copy is current (`cpu`), both are (`both`), or only the device's is
 * (`gpu`). A run uploads a `cpu` resident, leaves a written one `gpu`, and never reads it back; `read` is the only
 * way device values return. A run on the CPU first asks `cpuRun`, which refuses when a binding is `gpu`.
 * This module has no Node imports; it runs in a page and under Node alike. */
import type { AutoKernel } from "./auto-lower.js";
import type { KernelManifest, ManifestBinding, ManifestKernel } from "./emit.js";

export const LANE_CPU = 0, LANE_GPU = 1, LANE_VERIFY = 2;
export const DISPATCH_RUN = 1, DISPATCH_SHADOW = 2, DISPATCH_COMPARE = 3;

/* The compiler's tsconfig has no WebGPU types; the surface used here. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type GPUDevice = any;
type GPUBuffer = any;
const usage = () => (globalThis as any).GPUBufferUsage as { STORAGE: number; COPY_DST: number; COPY_SRC: number; MAP_READ: number; MAP_WRITE: number; UNIFORM: number; VERTEX: number; QUERY_RESOLVE: number };
const mapMode = () => (globalThis as any).GPUMapMode as { READ: number };

export interface KernelHostOptions {
  manifest: KernelManifest;
  wgsl: string;
  /** A device to run on. Without one, `auto` asks `navigator.gpu` for one. `"program"`: the program hands over its
   * own device (`useKernelDevice`), so its rendering and the kernels share buffers; until then every kernel runs on
   * the CPU. */
  device?: GPUDevice | "program";
  /** auto (default): the GPU when a device is available, else the CPU. gpu: refuse without a device (or, with
   * `device: "program"`, without the program's). cpu: never the GPU. */
  kernels?: "auto" | "gpu" | "cpu";
  /** Run every GPU run as a verified run (lane 2) and report its error against the CPU reference. */
  verify?: boolean;
  /** An upload site's lane (the IR-lowered loops, auto-lower.ts). "measured" (the default with kernels "auto"): for a
   * kernel whose precision is exact (its bytes are the loop's), the GPU kernel or the program's own loop, whichever
   * costs the page less script time per run, as measured while the page runs; a relaxed kernel takes the kernel
   * whenever its guards pass, as under "gpu", so its results do not change with the path the chooser takes.
   * "measured-relaxed": relaxed kernels are measured and switched too (the program accepts results that differ within
   * the kernel's tolerance from run to run). "gpu" (the default with kernels "gpu"): the kernel whenever its guards
   * pass. Under every choice, the runs before the kernel is ready on the device run the loop. */
  autoChoice?: "measured" | "measured-relaxed" | "gpu";
  /** Fill a resident's CPU bytes with 0xff whenever only the device holds its current values, so a program that
   * reads them without `read()` prints something else. For tests. */
  poison?: boolean;
  /** Measurement knobs (benchmarks/intrinsics/kernel-tuning):
   * - `upload`: how bindings are copied in. `"auto"` (default): `queue.writeBuffer` straight from the bytes when
   *   WebGPU takes them (a plain or a fixed-length shared buffer: a cross-origin-isolated build's shared memory), or
   *   when they are under 64 KiB; otherwise a mapped staging buffer from a pool, filled from the bytes, and a
   *   buffer-to-buffer copy before the pass. `"write"` always uses `writeBuffer` (through a plain staging copy when
   *   the bytes are resizable module memory, which WebGPU refuses); `"mapped"` always uses the staging pool.
   * - `bindGroups`: `"cache"` (default) reuses a kernel's bind group while its buffers are the same; `"per-run"`
   *   creates one per run.
   * - `timestamps`: when the adapter has `timestamp-query`, ask for it and record each run's pass time on the device
   *   (`passMs`). A browser may quantize timestamps (Chromium does unless its developer features are enabled). */
  tuning?: { upload?: "auto" | "write" | "mapped"; bindGroups?: "cache" | "per-run"; timestamps?: boolean };
  /** How many run reports `reports` keeps: the latest, 10,000 by default. `totals` counts every run. */
  reportLimit?: number;
}

/** Every reported run, however many `reports` still holds. */
export interface KernelTotals {
  /** Reported runs by lane (`cpu`: runs a GPU-lane kernel left on the CPU, with a reason). */
  runs: { cpu: number; gpu: number; verify: number };
  /** Bytes uploaded by path, and bytes uploaded and read back, over every GPU run. */
  uploads: { direct: number; staged: number; mapped: number };
  bytesIn: number;
  bytesOut: number;
}

export interface KernelRunReport {
  kernel: string;
  lane: "cpu" | "gpu" | "verify";
  n: number;
  precision: "exact" | "relaxed";
  /** Why the run stayed on the CPU. */
  reason?: string;
  /** Submit to results mapped, ms; for a run that reads nothing back, submit to the queue's work done. */
  gpuMs?: number;
  /** The compute pass's time on the device, from timestamp queries (`tuning.timestamps`). */
  passMs?: number;
  /** Bytes uploaded (resident bindings only when they were stale on the device) and read back. */
  bytesIn?: number;
  bytesOut?: number;
  /** The bindings served from residents. */
  resident?: string[];
  /** Bytes uploaded by path: `direct` (writeBuffer from the program's bytes), `staged` (writeBuffer from a plain copy
   * of resizable module memory), `mapped` (a mapped staging buffer). */
  uploads?: { direct: number; staged: number; mapped: number };
  /** Verified runs: the largest f32 difference in ulps and absolute, integer mismatches, and elements over tolerance. */
  maxUlps?: number;
  maxAbs?: number;
  intMismatches?: number;
  overTolerance?: number;
  compared?: number;
  /** Verified runs: f32 differences where either side is NaN, an infinity or a subnormal (results the relaxed class
   * leaves unspecified), counted apart from the ulp error and the tolerance. */
  special?: { nan: number; inf: number; subnormal: number };
  /** Shadow runs (auto kernels): the CPU loop's time, and each fold's results. */
  shadow?: true;
  cpuMs?: number;
  folds?: { name: string; cpu: number; gpu: number; ok: boolean }[];
}

export interface ResidentReport {
  id: number;
  label: string;
  bytes: number;
  /** "released" once `release` freed it. */
  state: "cpu" | "both" | "gpu" | "released";
  uploads: number;
  bytesUp: number;
  readbacks: number;
  bytesDown: number;
  copies: number;
  bytesCopied: number;
}

export interface KernelHost {
  /** "gpu" once the host has a device. */
  readonly lane: "gpu" | "cpu";
  readonly device: GPUDevice | null;
  readonly adapter: { vendor?: string; architecture?: string; description?: string } | null;
  /** The latest run reports (`reportLimit`), oldest first. */
  readonly reports: KernelRunReport[];
  readonly totals: KernelTotals;
  /** Per resident, live: its state and what moved. */
  readonly residents: ResidentReport[];
  /** Device validation errors noticed after the fact (a copy into a buffer of another device, ...). */
  readonly errors: string[];
  readonly imports: Record<string, (...args: any[]) => any>;
  readonly runtime: {
    lane: (name: string) => number; dispatch: (name: string, mode: number, n: number, io: unknown) => Promise<void>; accepts: (name: string, n: number, io: unknown) => boolean;
    cpuRun: (name: string, n: number, io: unknown) => boolean; resident: (label: string, binding: unknown) => number; write: (id: number, binding: unknown) => void;
    read: (id: number, binding: unknown) => Promise<void>; buffer: (id: number) => unknown; copy: (id: number, dst: unknown, dstOffset: number, srcOffset: number, byteLength: number) => boolean;
    release: (id: number) => void; device: (device: unknown) => Promise<void>;
  };
  /** Why kernels were not compiled on the device (shader errors), by kernel. */
  readonly unavailable: Map<string, string>;
  /** Settles when the kernels are ready on the current device (at once without one). */
  ready(): Promise<void>;
  /** Bench builds: each shadow kernel's last run again, `times` times one after another, see replayShadow below. */
  replayShadow(times: number): Promise<ShadowReplay[]>;
  destroy(): void;
}

type View = ArrayBufferView & { length?: number };
/** One shadow kernel's replays: per replay, the round trip (`ms`) and the page's part of it before the submit. */
export interface ShadowReplay { kernel: string; site: number; n: number; bytesIn: number; bytesOut: number; submitMs: number[]; ms: number[] }
type Bound = Record<string, View | number>;

interface ReadSlot { buf: GPUBuffer; busy: boolean }
interface KernelState {
  k: ManifestKernel;
  pipeline: any | null;
  /** The report of the shadow run awaiting its compare. */
  shadowReport: KernelRunReport | null;
  /** The last bind group and the buffers (and sizes) it binds. */
  group: { key: unknown[]; group: any } | null;
  /** Timestamp queries: the set, its resolve buffer, and a readback slot. */
  stamps: { set: any; resolve: GPUBuffer; read: ReadSlot } | null;
  buffers: Map<string, { gpu: GPUBuffer; read: ReadSlot | null; size: number }>;
  uniform: GPUBuffer | null;
  shadow: Promise<Map<string, Uint8Array>> | null;
}

interface Resident extends Omit<ResidentReport, "state"> {
  state: "cpu" | "both" | "gpu";
  buffer: ArrayBufferLike;
  offset: number;
  gpu: GPUBuffer | null;
  read: GPUBuffer | null;
  /** Bumped by every device write, so a readback that lands after a newer run leaves the resident `gpu`. */
  version: number;
  pending: Promise<void> | null;
}

export async function createKernelHost(options: KernelHostOptions): Promise<KernelHost> {
  const mode = options.kernels ?? "auto";
  const fromProgram = options.device === "program";
  let device: GPUDevice | null = null;
  let adapterInfo: KernelHost["adapter"] = null;
  const infoOf = (i: any) => (i ? { vendor: i.vendor, architecture: i.architecture, description: i.description } : null);
  if (mode !== "cpu" && !fromProgram) {
    device = options.device ?? null;
    if (device === null) {
      const gpu = (globalThis as any).navigator?.gpu;
      const adapter = gpu ? await gpu.requestAdapter() : null;
      const features = options.tuning?.timestamps && adapter?.features.has("timestamp-query") ? ["timestamp-query"] : [];
      if (adapter) { device = await adapter.requestDevice({ requiredFeatures: features }); adapterInfo = infoOf(adapter.info); }
    } else adapterInfo = infoOf(device.adapterInfo);
    if (device === null && mode === "gpu") throw new Error("kernels: \"gpu\" needs WebGPU: no device was given and navigator.gpu offered none");
  }
  const reports: KernelRunReport[] = [];
  const reportLimit = Math.max(1, options.reportLimit ?? 10000);
  const totals: KernelTotals = { runs: { cpu: 0, gpu: 0, verify: 0 }, uploads: { direct: 0, staged: 0, mapped: 0 }, bytesIn: 0, bytesOut: 0 };
  // Reports are bounded: a program that runs kernels every frame would otherwise keep one per run for its lifetime.
  const note = (report: KernelRunReport): void => {
    reports.push(report);
    totals.runs[report.lane]++;
    if (reports.length > reportLimit) reports.shift();
  };
  const errors: string[] = [];
  const unavailable = new Map<string, string>();
  const states = new Map<string, KernelState>();
  for (const k of options.manifest.kernels) states.set(k.name, { k, pipeline: null, group: null, stamps: null, buffers: new Map(), uniform: null, shadow: null, shadowReport: null });
  for (const r of options.manifest.refused) unavailable.set(r.name, `${r.code}: ${r.reason}`);
  /** Auto kernels (auto-lower.ts): loops of the program whose output goes straight into a GPU buffer. */
  interface AutoState {
    k: AutoKernel; pipeline: any | null; uniform: GPUBuffer | null; buffers: Map<number, GPUBuffer>; out: GPUBuffer | null;
    /** The bind group; autoBuffer clears it whenever it makes a buffer, so a group that is here is current. */
    group: { group: any } | null; pairs: Map<string, { hi: Float32Array; lo: Float32Array }>;
    /** Per input binding, what its buffer holds: the array's bytes as of `version` (the version proof's value). */
    held: Map<number, { buffer: ArrayBufferLike; offset: number; length: number; version: unknown }>;
    pending: Promise<Uint8Array> | null; pendingReport: KernelRunReport | null; guardFailures: Map<string, number>;
    shadowRun: { pending: Promise<{ bytes: Uint8Array; ms: number }>; parts: { at: number; bytes: number }[]; inits: number[]; n: number; groups: number;
      bytesIn: number; paths: { direct: number; staged: number; mapped: number }; cpuT0: number; absTolerance: number } | null;
    /** The last shadow run's arrays and guarded numbers, for replayShadow. */
    lastShadow: { arrays: View[]; g: { n: number; numbers: number[] } } | null;
    /** What the guards and the upload need of the kernel, computed once. */
    plan: AutoPlan | null;
    /** The arrays (each one and its byteLength) and the bound the array guards last passed for: the same again passes. */
    guarded: { arrays: View[]; byteLengths: number[]; bound: number } | null;
    /** The params uniform's bytes, written each run. */
    params: { buf: ArrayBuffer; u: Uint32Array; f: Float32Array; iv: Int32Array } | null;
    /** Under the measured choice: each path's script time per run (ms, a moving average; NaN until measured) at the
     * trip count `n`, the calls since, and when the CPU path now running started (-1: none). */
    cost: { gpu: number; cpu: number; n: number; calls: number; cpuT0: number; gpuWarm: boolean } | null;
  }
  interface AutoPlan {
    /** Per array, the prototype its values must have (null for DataView words, which take a DataView or a Uint8Array). */
    protos: (object | null)[];
    /** Per array, the element ranges its reads at loop-value indices and its writes reach (index = scale·i + [min, max]). */
    ranges: { scale: number; min: number; max: number }[][];
    out: AutoKernel["arrays"][number] | undefined;
    /** The output's first written byte, and the bytes each iteration writes. */
    firstByte: number; recordBytes: number;
  }
  const planOf = (k: AutoKernel): AutoPlan => {
    const out = k.arrays.find((a) => a.access === "read_write");
    return {
      protos: k.arrays.map((a) => (a.word ? null : ((globalThis as Record<string, any>)[a.ctor]?.prototype ?? {}))),
      ranges: k.arrays.map((a) => [...a.reads.filter((x) => !x.symbolic), ...a.writes].map((r) => ({ scale: r.scale, min: r.min, max: r.max }))),
      out,
      firstByte: out ? out.writes.reduce((m, w) => Math.min(m, w.scale * k.start + w.min), Infinity) * 4 : 0,
      recordBytes: (k.output?.elementsPerIteration ?? 0) * 4,
    };
  };
  const autoStates = new Map<number, AutoState>();
  for (const k of options.manifest.auto ?? []) autoStates.set(k.site, { k, pipeline: null, uniform: null, buffers: new Map(), out: null, group: null, pairs: new Map(), held: new Map(), pending: null, pendingReport: null, guardFailures: new Map(), shadowRun: null, lastShadow: null, plan: null, guarded: null, params: null, cost: null });

  /** Compiles the module and every pipeline on `d`. Kernels answer the CPU lane until their pipeline is ready. */
  const prepare = async (d: GPUDevice): Promise<void> => {
    if (states.size === 0 && autoStates.size === 0) return;
    const module = d.createShaderModule({ code: options.wgsl });
    const info = module.getCompilationInfo ? await module.getCompilationInfo() : { messages: [] };
    const errs = (info.messages as { type: string; message: string; lineNum: number }[]).filter((m) => m.type === "error");
    if (errs.length) {
      const text = errs.map((m) => `line ${m.lineNum}: ${m.message}`).join("; ");
      for (const name of [...states.keys(), ...[...autoStates.values()].map((a) => a.k.name)]) unavailable.set(name, `the WGSL module did not compile: ${text}`);
      return;
    }
    for (const s of [...states.values(), ...autoStates.values()]) {
      d.pushErrorScope("validation");
      const p = await d.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: s.k.entry } }).catch((e: Error) => { unavailable.set(s.k.name, e.message); return null; });
      const err = await d.popErrorScope();
      if (err) unavailable.set(s.k.name, err.message); else if (p) s.pipeline = p;
    }
  };
  let ready: Promise<void> = device !== null ? prepare(device) : Promise.resolve();
  await ready;

  const useDevice = (d: GPUDevice): Promise<void> => {
    if (mode === "cpu" || d === null || d === undefined) return Promise.resolve();
    if (device === d) return ready;
    if (device !== null) return Promise.reject(new Error("the kernel host already runs on another GPUDevice; create it with device: \"program\" to share the program's"));
    device = d;
    adapterInfo = infoOf(d.adapterInfo);
    ready = prepare(d);
    return ready;
  };

  const gpuLane = (name: string): boolean => device !== null && states.get(name)?.pipeline != null;
  const lane = (name: string): number => (gpuLane(name) ? (options.verify ? LANE_VERIFY : LANE_GPU) : LANE_CPU);

  /** The bytes of one binding value: a typed array, a DataView, or a layout view object holding `view`. */
  const bytesOf = (v: unknown): Uint8Array | null => {
    if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    const view = (v as { view?: unknown } | null)?.view;
    if (view && ArrayBuffer.isView(view)) return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    return null;
  };
  const align4 = (n: number) => Math.max(4, Math.ceil(n / 4) * 4);

  /* ── residents ── */

  const residents = new Map<number, Resident>();
  /* A compiled program's shared memory (a cross-origin-isolated threads build) hands out views over its current
   * SharedArrayBuffer, which the memory replaces with a longer one when it grows; the old one still covers the same
   * bytes. With the module's memory attached (`attachMemory`, called by instantiateWasmGc), every shared buffer the
   * host sees is that memory's. */
  let sharedModuleMemory = false;
  const isShared = (b: ArrayBufferLike): boolean => typeof SharedArrayBuffer !== "undefined" && b instanceof SharedArrayBuffer;
  const sameMemory = (a: ArrayBufferLike, b: ArrayBufferLike): boolean => sharedModuleMemory && isShared(a) && isShared(b);
  let nextResident = 1;
  /** The resident `bytes` are, or one they overlap without being it. */
  const residentOf = (bytes: Uint8Array): { r: Resident; exact: boolean } | null => {
    for (const r of residents.values()) {
      if (r.buffer !== bytes.buffer && !sameMemory(r.buffer, bytes.buffer)) continue;
      if (r.offset === bytes.byteOffset && r.bytes === bytes.byteLength) return { r, exact: true };
      if (r.offset < bytes.byteOffset + bytes.byteLength && bytes.byteOffset < r.offset + r.bytes) return { r, exact: false };
    }
    return null;
  };
  const cpuBytes = (r: Resident) => new Uint8Array(r.buffer, r.offset, r.bytes);
  const reportOf = (r: Resident): ResidentReport => ({ id: r.id, label: r.label, bytes: r.bytes, state: r.state, uploads: r.uploads, bytesUp: r.bytesUp, readbacks: r.readbacks, bytesDown: r.bytesDown, copies: r.copies, bytesCopied: r.bytesCopied });
  const gpuOf = (r: Resident): GPUBuffer => {
    const U = usage();
    r.gpu ??= device.createBuffer({ label: r.label, size: align4(r.bytes), usage: U.STORAGE | U.VERTEX | U.COPY_SRC | U.COPY_DST });
    return r.gpu;
  };
  const setState = (r: Resident, state: Resident["state"]) => {
    r.state = state;
    if (state === "gpu" && options.poison) cpuBytes(r).fill(0xff);
  };

  const staging = new Map<string, Uint8Array>();
  /** WebGPU takes no resizable or growable buffer (a compiled program's module memory is one): those bytes go through
   * a reused staging copy. */
  const uploadable = (key: string, bytes: Uint8Array): Uint8Array => {
    const b = bytes.buffer as { resizable?: boolean; growable?: boolean };
    if (!b.resizable && !b.growable) return bytes;
    let buf = staging.get(key);
    if (!buf || buf.byteLength < bytes.byteLength) { buf = new Uint8Array(new ArrayBuffer(align4(bytes.byteLength))); staging.set(key, buf); }
    buf.set(bytes);
    return buf.subarray(0, bytes.byteLength);
  };
  /* Mapped staging (`tuning.upload: "mapped"`): buffers mapped for writing, returned to the pool once the device has
   * copied out of them and they are mapped again. */
  const uploadMode = options.tuning?.upload ?? "auto";
  const MAPPED_FROM = 64 * 1024;
  const stagingPool: GPUBuffer[] = [];
  const stagingOf = (size: number): GPUBuffer => {
    let best = -1;
    for (let j = 0; j < stagingPool.length; j++) if (stagingPool[j].size >= size && (best < 0 || stagingPool[j].size < stagingPool[best].size)) best = j;
    if (best >= 0) return stagingPool.splice(best, 1)[0];
    const U = usage();
    return device.createBuffer({ label: "kernel upload staging", size: align4(size), usage: U.MAP_WRITE | U.COPY_SRC, mappedAtCreation: true });
  };
  const recycle = (used: GPUBuffer[]): void => {
    for (const b of used) b.mapAsync((globalThis as any).GPUMapMode.WRITE).then(() => { if (stagingPool.length < 16) stagingPool.push(b); else b.destroy(); }, () => b.destroy());
  };
  /** Copies `bytes` into `target` at 0, in queue order: `writeBuffer`, or a mapped staging copy recorded in `enc`
   * (or submitted at once without one). `used` collects staging buffers to recycle after the submit. */
  const put = (target: GPUBuffer, bytes: Uint8Array, key: string, enc: any | null, used: GPUBuffer[] | null, paths?: { direct: number; staged: number; mapped: number }): void => {
    const length = bytes.byteLength - (bytes.byteLength % 4);
    const b = bytes.buffer as { resizable?: boolean; growable?: boolean };
    const takenAsIs = !b.resizable && !b.growable;
    if (uploadMode === "write" || (uploadMode === "auto" && (takenAsIs || length < MAPPED_FROM))) {
      const src = uploadable(key, bytes);
      device.queue.writeBuffer(target, 0, src.buffer, src.byteOffset, length);
      if (paths) paths[src === bytes ? "direct" : "staged"] += length;
      return;
    }
    if (paths) paths.mapped += length;
    const st = stagingOf(length);
    new Uint8Array(st.getMappedRange(0, align4(length))).set(bytes.subarray(0, length));
    st.unmap();
    if (enc !== null) { enc.copyBufferToBuffer(st, 0, target, 0, align4(length)); used!.push(st); return; }
    const own = device.createCommandEncoder();
    own.copyBufferToBuffer(st, 0, target, 0, align4(length));
    device.queue.submit([own.finish()]);
    recycle([st]);
  };
  const upload = (r: Resident, bytes: Uint8Array, enc: any | null = null, used: GPUBuffer[] | null = null, paths?: { direct: number; staged: number; mapped: number }): number => {
    put(gpuOf(r), bytes, `resident:${r.id}`, enc, used, paths);
    r.uploads++; r.bytesUp += bytes.byteLength;
    r.state = "both";
    return bytes.byteLength;
  };

  const resident = (label: string, binding: unknown): number => {
    if (mode === "cpu" || (device === null && !fromProgram)) return 0;
    const bytes = bytesOf(binding);
    if (bytes === null || bytes.byteLength === 0) return 0;
    const hit = residentOf(bytes);
    if (hit) throw new Error(`kernel host: '${label}' overlaps the resident '${hit.r.label}'`);
    const r: Resident = { id: nextResident++, label: String(label), bytes: bytes.byteLength, state: "cpu", uploads: 0, bytesUp: 0, readbacks: 0, bytesDown: 0, copies: 0, bytesCopied: 0,
      buffer: bytes.buffer, offset: bytes.byteOffset, gpu: null, read: null, version: 0, pending: null };
    residents.set(r.id, r);
    return r.id;
  };
  const residentById = (id: number): Resident => {
    const r = residents.get(id);
    if (!r) throw new Error(`kernel host: no resident ${id} (released?)`);
    return r;
  };
  const write = (id: number, binding: unknown): void => {
    const r = residentById(id);
    if (device === null) { r.state = "cpu"; return; }
    upload(r, bytesOf(binding) ?? cpuBytes(r));
  };
  const read = (id: number, binding: unknown): Promise<void> => {
    const r = residentById(id);
    if (r.state !== "gpu" || device === null) return Promise.resolve();
    if (r.pending) return r.pending;
    const U = usage(), size = align4(r.bytes), version = r.version;
    r.read ??= device.createBuffer({ label: `${r.label} readback`, size, usage: U.MAP_READ | U.COPY_DST });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(r.gpu, 0, r.read, 0, size);
    device.queue.submit([enc.finish()]);
    const target = bytesOf(binding) ?? cpuBytes(r);
    const pending: Promise<void> = r.read.mapAsync(mapMode().READ, 0, size).then(() => {
      if (target.byteLength === 0 && r.bytes !== 0) { r.read.unmap(); throw new Error(`kernel host: '${r.label}' was detached before its values arrived`); }
      target.set(new Uint8Array(r.read.getMappedRange(0, size), 0, r.bytes));
      r.read.unmap();
      r.readbacks++; r.bytesDown += r.bytes;
      if (r.version === version) r.state = "both";
    }).finally(() => { r.pending = null; });
    r.pending = pending;
    return pending;
  };
  /** Pushes an error scope around device work whose validation would otherwise fail silently. */
  const scoped = (what: string, f: () => void): void => {
    device.pushErrorScope("validation");
    try { f(); } finally { device.popErrorScope().then((e: { message: string } | null) => { if (e) errors.push(`${what}: ${e.message}`); }); }
  };
  const buffer = (id: number): unknown => {
    const r = residentById(id);
    if (device === null) return null;
    if (r.state === "cpu") upload(r, cpuBytes(r));
    return gpuOf(r);
  };
  const copy = (id: number, dst: unknown, dstOffset: number, srcOffset: number, byteLength: number): boolean => {
    const r = residentById(id);
    if (device === null || dst === null || dst === undefined) {
      if (r.state === "gpu") throw new Error(`kernel host: '${r.label}' holds its current values on the device only, and there is no device copy to make`);
      return false;
    }
    if (dstOffset % 4 || srcOffset % 4 || byteLength % 4) {
      if (r.state === "gpu") throw new Error(`kernel host: a copy of '${r.label}' needs offsets and a length that are multiples of 4 (${dstOffset}, ${srcOffset}, ${byteLength})`);
      return false;
    }
    if (srcOffset < 0 || byteLength < 0 || srcOffset + byteLength > r.bytes) throw new RangeError(`kernel host: a copy of ${byteLength} bytes at ${srcOffset} is outside '${r.label}' (${r.bytes} bytes)`);
    if (byteLength === 0) return true;
    if (r.state === "cpu") upload(r, cpuBytes(r));
    scoped(`copy of '${r.label}'`, () => {
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(gpuOf(r), srcOffset, dst, dstOffset, byteLength);
      device.queue.submit([enc.finish()]);
    });
    r.copies++; r.bytesCopied += byteLength;
    return true;
  };
  const released: ResidentReport[] = [];
  const release = (id: number): void => {
    const r = residents.get(id);
    if (!r) return;
    r.gpu?.destroy(); r.read?.destroy();
    residents.delete(id);
    staging.delete(`resident:${id}`);
    released.push({ ...reportOf(r), state: "released" });
  };

  /** The CPU is about to run `name` over `io`: false when a binding is `gpu`. Otherwise the resident bindings the
   * run may write become `cpu` (every resident binding of a kernel the manifest does not describe). */
  const cpuRun = (name: string, n: number, io: Bound): boolean => {
    const known = states.get(name)?.k;
    const hits: Resident[] = [];
    for (const [key, v] of Object.entries(io)) {
      const bytes = bytesOf(v);
      if (bytes === null) continue;
      const hit = residentOf(bytes);
      if (hit === null) continue;
      if (hit.r.state === "gpu") {
        note({ kernel: name, lane: "cpu", n, precision: known?.precision ?? "exact", reason: `'${hit.r.label}' (binding '${key}') holds its current values on the device only` });
        return false;
      }
      // Whether the run may write it: a kernel the manifest describes says so per binding (one it lists no binding
      // for, its body never touches); a refused kernel, or bytes that only overlap the resident, may.
      const b = known?.bindings.find((x) => x.name === key);
      const mayWrite = known === undefined || !hit.exact ? true : b === undefined ? false : b.writes;
      if (mayWrite) hits.push(hit.r);
    }
    for (const r of hits) r.state = "cpu";
    return true;
  };

  /* ── runs ── */

  /** Why the GPU lane cannot take this run, or null. */
  const check = (k: ManifestKernel, n: number, io: Bound): string | null => {
    if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) return `n = ${n} is not a 32-bit count`;
    const spans: { name: string; bytes: Uint8Array; writes: boolean }[] = [];
    for (const f of k.params.fields) {
      if (f.name === "n" || f.name === "rows") continue;
      const v = io[f.name];
      if (typeof v !== "number") return `the scalar '${f.name}' is not a number`;
      if (f.type === "i32" && (v | 0) !== v) return `the scalar '${f.name}' = ${v} is not an int32`;
      if (f.type === "u32" && v >>> 0 !== v) return `the scalar '${f.name}' = ${v} is not a uint32`;
    }
    for (const b of k.bindings) {
      const bytes = bytesOf(io[b.name]);
      if (bytes === null) return `the binding '${b.name}' is not a typed array or a layout view`;
      if (b.kind === "array" && !(ArrayBuffer.isView(io[b.name]) && (io[b.name] as object).constructor.name === b.storage)) return `the binding '${b.name}' is not a ${b.storage}`;
      if (b.kind === "record" && bytes.byteLength % b.stride !== 0) return `the view '${b.name}' is not a whole number of ${b.stride}-byte records`;
      const count = Math.floor(bytes.byteLength / b.stride);
      if (b.writes && n > count) return `the run writes ${n} elements of '${b.name}', which has ${count}`;
      for (const r of b.reads) {
        const lo = Math.min(r.min, r.scale * (n - 1) + r.min), hi = Math.max(r.max, r.scale * (n - 1) + r.max);
        if (lo < 0 || hi >= count) return `a read of '${b.name}' reaches element ${lo < 0 ? lo : hi} of ${count}`;
      }
      const hit = residentOf(bytes);
      if (hit !== null && !hit.exact) return `the binding '${b.name}' overlaps the resident '${hit.r.label}' without being it`;
      spans.push({ name: b.name, bytes, writes: b.writes });
    }
    for (const a of spans) for (const b of spans) {
      if (a === b || !a.writes) continue;
      const same = a.bytes.buffer === b.bytes.buffer;
      const overlap = same && a.bytes.byteOffset < b.bytes.byteOffset + b.bytes.byteLength && b.bytes.byteOffset < a.bytes.byteOffset + a.bytes.byteLength;
      if (overlap) return `the written binding '${a.name}' overlaps '${b.name}'`;
    }
    return null;
  };

  const readSlot = (size: number, label: string): ReadSlot => ({ buf: device.createBuffer({ label, size, usage: usage().MAP_READ | usage().COPY_DST }), busy: false });
  const buffersFor = (s: KernelState, b: ManifestBinding, size: number) => {
    let e = s.buffers.get(b.name);
    if (!e || e.size < size) {
      e?.gpu.destroy(); if (e?.read && !e.read.busy) e.read.buf.destroy();
      const U = usage();
      e = { gpu: device.createBuffer({ label: `${s.k.name}.${b.name}`, size, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC }), read: null, size };
      s.buffers.set(b.name, e);
    }
    return e;
  };

  /** Uploads, dispatches and copies the written bindings out: `read` maps them (resident ones only when `shadow`, for
   * the compare). Resolves with their bytes. */
  const runOnGpu = (s: KernelState, n: number, io: Bound, report: KernelRunReport, shadow: boolean): Promise<Map<string, Uint8Array> | null> => {
    const k = s.k, U = usage();
    const groups = Math.ceil(n / k.workgroupSize);
    const x = Math.min(groups, 65535), y = Math.ceil(groups / x);
    const params = new ArrayBuffer(k.params.size);
    const pv = new DataView(params);
    for (const f of k.params.fields) {
      const v = f.name === "n" ? n : f.name === "rows" ? x * k.workgroupSize : Number(io[f.name]);
      if (f.type === "f32") pv.setFloat32(f.offset, v, true); else if (f.type === "i32") pv.setInt32(f.offset, v, true); else pv.setUint32(f.offset, v, true);
    }
    s.uniform ??= device.createBuffer({ label: `${k.name} params`, size: k.params.size, usage: U.UNIFORM | U.COPY_DST });
    device.queue.writeBuffer(s.uniform, 0, params);
    const entries = [{ binding: k.params.binding, resource: { buffer: s.uniform } }];
    const enc = device.createCommandEncoder();
    const used: GPUBuffer[] = [];
    const paths = { direct: 0, staged: 0, mapped: 0 };
    let bytesIn = 0, bytesOut = 0;
    const out: { name: string; src: GPUBuffer; slot: ReadSlot; size: number; temp: boolean }[] = [];
    const wrote: Resident[] = [];
    const residentNames: string[] = [];
    for (const b of k.bindings) {
      const bytes = bytesOf(io[b.name])!;
      const hit = residentOf(bytes);
      let src: GPUBuffer;
      if (hit !== null) {
        const r = hit.r;
        residentNames.push(b.name);
        if (r.state === "cpu") bytesIn += upload(r, bytes, enc, used, paths);
        src = gpuOf(r);
        entries.push({ binding: b.binding, resource: { buffer: src, size: align4(r.bytes) } as any });
        if (b.writes) wrote.push(r);
        if (!b.writes || !shadow) continue;
      } else {
        const size = align4(bytes.byteLength);
        const e = buffersFor(s, b, size);
        // A multiple of 4 bytes: a binding's bytes are 32-bit elements or 4-byte-aligned records.
        put(e.gpu, bytes, `${k.name}.${b.name}`, enc, used, paths);
        bytesIn += bytes.byteLength;
        src = e.gpu;
        entries.push({ binding: b.binding, resource: { buffer: e.gpu, size } as any });
        if (!b.writes) continue;
      }
      // A written binding to map: the kernel's slot, or a fresh one while that is still mapping an earlier run.
      const size = align4(bytes.byteLength);
      const e = hit === null ? s.buffers.get(b.name)! : null;
      let slot: ReadSlot, temp = false;
      if (e !== null) {
        if (e.read === null || e.read.buf.size < size) e.read = readSlot(e.size, `${k.name}.${b.name} readback`);
        if (e.read.busy) { slot = readSlot(size, `${k.name}.${b.name} readback`); temp = true; } else slot = e.read;
      } else { slot = readSlot(size, `${k.name}.${b.name} readback`); temp = true; }
      slot.busy = true;
      out.push({ name: b.name, src, slot, size: bytes.byteLength, temp });
      bytesOut += bytes.byteLength;
    }
    const key = entries.flatMap((e) => [e.resource.buffer, (e.resource as { size?: number }).size]);
    let group: any;
    if (options.tuning?.bindGroups !== "per-run" && s.group !== null && s.group.key.length === key.length && s.group.key.every((v, j) => v === key[j])) group = s.group.group;
    else { group = device.createBindGroup({ layout: s.pipeline.getBindGroupLayout(0), entries }); s.group = { key, group }; }
    const stamps = options.tuning?.timestamps && device.features?.has("timestamp-query") ? (s.stamps ??= {
      set: device.createQuerySet({ type: "timestamp", count: 2 }),
      resolve: device.createBuffer({ size: 16, usage: U.QUERY_RESOLVE | U.COPY_SRC }),
      read: readSlot(16, `${k.name} timestamps`),
    }) : null;
    const pass = enc.beginComputePass(stamps ? { timestampWrites: { querySet: stamps.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : undefined);
    pass.setPipeline(s.pipeline); pass.setBindGroup(0, group); pass.dispatchWorkgroups(x, y); pass.end();
    for (const w of out) enc.copyBufferToBuffer(w.src, 0, w.slot.buf, 0, align4(w.size));
    let stampSlot: ReadSlot | null = null;
    if (stamps) {
      stampSlot = stamps.read.busy ? readSlot(16, `${k.name} timestamps`) : stamps.read;
      stampSlot.busy = true;
      enc.resolveQuerySet(stamps.set, 0, 2, stamps.resolve, 0);
      enc.copyBufferToBuffer(stamps.resolve, 0, stampSlot.buf, 0, 16);
    }
    const t0 = performance.now();
    device.queue.submit([enc.finish()]);
    if (used.length) recycle(used);
    if (stampSlot !== null) {
      const slot = stampSlot, mine = slot === stamps!.read;
      slot.buf.mapAsync(mapMode().READ, 0, 16).then(() => {
        const t = new BigUint64Array(slot.buf.getMappedRange(0, 16).slice(0));
        slot.buf.unmap(); slot.busy = false;
        if (!mine) slot.buf.destroy();
        report.passMs = Number(t[1]! - t[0]!) / 1e6;
      });
    }
    for (const r of wrote) { r.version++; if (shadow) r.state = "both"; else setState(r, "gpu"); }
    report.bytesIn = bytesIn; report.bytesOut = bytesOut;
    totals.bytesIn += bytesIn; totals.bytesOut += bytesOut;
    if (bytesIn) { report.uploads = paths; totals.uploads.direct += paths.direct; totals.uploads.staged += paths.staged; totals.uploads.mapped += paths.mapped; }
    if (residentNames.length) report.resident = residentNames;
    if (out.length === 0) {
      device.queue.onSubmittedWorkDone().then(() => { report.gpuMs = performance.now() - t0; });
      return Promise.resolve(shadow ? new Map() : null);
    }
    // A run copies the mapped results straight into the program's views; a shadow keeps a copy for the compare.
    return Promise.all(out.map(async (w) => {
      const size = align4(w.size);
      await w.slot.buf.mapAsync(mapMode().READ, 0, size);
      const mapped = new Uint8Array(w.slot.buf.getMappedRange(0, size), 0, w.size);
      let bytes: Uint8Array | null = null;
      if (shadow) bytes = mapped.slice();
      else {
        const target = bytesOf(io[w.name])!;
        if (target.byteLength === 0 && w.size !== 0) { w.slot.buf.unmap(); w.slot.busy = false; throw new Error(`kernel '${k.name}': the binding '${w.name}' was detached before its results arrived`); }
        target.set(mapped.subarray(0, target.byteLength));
      }
      w.slot.buf.unmap();
      w.slot.busy = false;
      if (w.temp) w.slot.buf.destroy();
      return [w.name, bytes] as const;
    })).then((pairs) => { report.gpuMs = performance.now() - t0; return shadow ? new Map(pairs.map(([n, b]) => [n, b!])) : null; });
  };

  const compare = (k: ManifestKernel, io: Bound, gpu: Map<string, Uint8Array>, report: KernelRunReport): void => {
    let maxUlps = 0, maxAbs = 0, intMismatches = 0, over = 0, compared = 0;
    const specials = { nan: 0, inf: 0, subnormal: 0 };
    const tol = k.tolerance;
    // NaN, infinities and subnormals: a WGSL compiler may assume finite math and flush subnormals, so a relaxed
    // kernel's results there are unspecified. A difference involving one is counted on its own, not as ulp error.
    const special = (x: number) => (Number.isNaN(x) ? "nan" : !Number.isFinite(x) ? "inf" : x !== 0 && Math.abs(x) < 2 ** -126 ? "subnormal" : null);
    const f32 = (a: number, b: number) => {
      compared++;
      if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return;
      const sa = special(a), sb = special(b);
      if ((sa !== null || sb !== null) && !Object.is(a, b)) { specials[(sa ?? sb)!]++; return; }
      const abs = Math.abs(a - b);
      const m = Math.max(Math.abs(a), Math.abs(b));
      const ulp = m === 0 || !Number.isFinite(m) ? 2 ** -149 : Math.max(2 ** -149, 2 ** (Math.floor(Math.log2(m)) - 23));
      const ulps = a === b ? 0 : Number.isFinite(abs) ? abs / ulp : Infinity;
      if (ulps > maxUlps) maxUlps = ulps;
      if (abs > maxAbs || Number.isNaN(abs)) maxAbs = Number.isNaN(abs) ? Infinity : abs;
      if (!(ulps <= tol.ulps || abs <= tol.abs)) over++;
    };
    const int = (a: number, b: number) => { compared++; if (a !== b) { intMismatches++; over++; } };
    for (const b of k.bindings) {
      if (!b.writes) continue;
      const g = gpu.get(b.name)!, c = bytesOf(io[b.name])!;
      const gv = new DataView(g.buffer, g.byteOffset, g.byteLength), cv = new DataView(c.buffer, c.byteOffset, c.byteLength);
      const n = Math.min(g.byteLength, c.byteLength);
      const fields = b.kind === "array" ? [{ type: b.type!, offset: 0 }] : b.fields!;
      for (let at = 0; at + b.stride <= n; at += b.stride) {
        for (const f of fields) {
          const o = at + f.offset;
          if (f.type === "f32") f32(cv.getFloat32(o, true), gv.getFloat32(o, true));
          else if (f.type === "i32") int(cv.getInt32(o, true), gv.getInt32(o, true));
          else int(cv.getUint32(o, true), gv.getUint32(o, true));
        }
      }
    }
    Object.assign(report, { maxUlps, maxAbs, intMismatches, overTolerance: over, compared, special: specials });
  };

  const accepts = (name: string, n: number, io: Bound): boolean => {
    const s = states.get(name);
    if (!s || !gpuLane(name)) return false;
    const why = check(s.k, n, io);
    if (why !== null) { note({ kernel: name, lane: "cpu", n, precision: s.k.precision, reason: why }); return false; }
    return true;
  };

  const dispatch = (name: string, mode: number, n: number, io: Bound): Promise<void> => {
    const s = states.get(name);
    if (!s || !gpuLane(name)) return Promise.reject(new Error(`kernel '${name}' has no GPU lane`));
    if (mode === DISPATCH_RUN) {
      const report: KernelRunReport = { kernel: name, lane: "gpu", n, precision: s.k.precision };
      note(report);
      return runOnGpu(s, n, io, report, false).then(() => undefined);
    }
    if (mode === DISPATCH_SHADOW) {
      const report: KernelRunReport = { kernel: name, lane: "verify", n, precision: s.k.precision };
      note(report);
      s.shadowReport = report;
      // A failure here (a refused upload, a lost device) becomes the shadow's rejection, which the compare reports:
      // the library does not await the shadow call itself.
      try { s.shadow = runOnGpu(s, n, io, report, true) as Promise<Map<string, Uint8Array>>; } catch (e) { s.shadow = Promise.reject(e); s.shadow.catch(() => {}); }
      return Promise.resolve();
    }
    if (mode === DISPATCH_COMPARE) {
      const pending = s.shadow, report = s.shadowReport;
      s.shadow = null; s.shadowReport = null;
      if (pending === null || report === null) return Promise.reject(new Error(`kernel '${name}': a compare without a shadow run`));
      // The CPU reference as it is now, right after its loop: a later run may rewrite the bindings before the GPU's
      // results are mapped (runs whose written bindings are all resident need not be awaited).
      const cpu: Bound = {};
      for (const b of s.k.bindings) if (b.writes) cpu[b.name] = bytesOf(io[b.name])!.slice();
      return pending.then((gpu) => compare(s.k, cpu, gpu, report));
    }
    return Promise.reject(new Error(`kernel '${name}': unknown dispatch mode ${mode}`));
  };

  /* ── auto kernels ── */

  /** The run stays on the CPU: the loop (and its upload) run as the program wrote them. */
  const autoCpu = (s: AutoState, reason: string, guard = false): false => {
    if (guard) s.guardFailures.set(reason, (s.guardFailures.get(reason) ?? 0) + 1);
    note({ kernel: s.k.name, lane: "cpu", n: 0, precision: s.k.precision, reason });
    return false;
  };
  /* The measured choice (autoChoice "measured", for exact kernels; "measured-relaxed" for every kernel): an upload site
   * runs the GPU kernel or the program's loop, whichever costs the page less script time per run. The GPU path is timed from the call to its return (inputs in, the pass,
   * the copy, the submit); the CPU path from the call's false to autoVerify, which the site calls after the loop and
   * its own upload. Script time is what the page waits for; the GPU's own time runs beside it. The runs before the
   * kernel is ready measure the CPU path. The first GPU run at a trip count creates its buffers and is not counted; the
   * next one is. An estimate is kept per trip count within a factor of two: a run below it replaces it, one above it moves
   * it a fifth of the way, so a slow first run or a stall does not pin the choice. Each 512th call runs the other path
   * once, whatever its estimate, so a path that became cheaper is found again. */
  const autoChoice = options.autoChoice ?? "measured";
  const measuredChoice = mode === "auto" && !options.verify && (autoChoice === "measured" || autoChoice === "measured-relaxed");
  /** Whether the measured choice may switch this kernel between the GPU and the loop: only between bit-identical paths
   * (an exact kernel), unless the program accepted relaxed results that change with the path. */
  const measuredFor = (k: AutoKernel): boolean => measuredChoice && (k.precision === "exact" || autoChoice === "measured-relaxed");
  const average = (was: number, x: number): number => (Number.isNaN(was) || x < was ? x : was * 0.8 + x * 0.2);
  const costOf = (s: AutoState, n: number) => {
    const c = (s.cost ??= { gpu: NaN, cpu: NaN, n, calls: 0, cpuT0: -1, gpuWarm: false });
    if (n > c.n * 2 || n * 2 < c.n) { c.gpu = NaN; c.cpu = NaN; c.n = n; c.gpuWarm = false; }
    return c;
  };
  /** Whether this run takes the GPU path (true) or the loop (false; its time is measured up to autoVerify). */
  const chooseGpu = (s: AutoState, n: number): boolean => {
    const c = costOf(s, n);
    c.calls++;
    let gpu: boolean;
    if (Number.isNaN(c.cpu)) gpu = false;
    else if (Number.isNaN(c.gpu)) gpu = true;
    else {
      gpu = c.gpu <= c.cpu;
      if (c.calls % 512 === 0) gpu = !gpu;
    }
    if (!gpu) c.cpuT0 = performance.now();
    return gpu;
  };
  const rangeOf = (v: View): [ArrayBufferLike, number, number] => [v.buffer, v.byteOffset, v.byteOffset + v.byteLength];
  const overlaps = (a: View, b: View): boolean => {
    const [ab, a0, a1] = rangeOf(a), [bb, b0, b1] = rangeOf(b);
    return (ab === bb || sameMemory(ab, bb)) && a0 < b1 && b0 < a1;
  };
  const autoBuffer = (s: AutoState, binding: number, bytes: number, label: string): GPUBuffer => {
    let b = s.buffers.get(binding);
    if (!b || b.size < align4(bytes)) {
      b?.destroy();
      const U = usage();
      b = device.createBuffer({ label, size: align4(bytes), usage: U.STORAGE | U.COPY_DST | U.COPY_SRC });
      s.buffers.set(binding, b);
      s.group = null;
    }
    return b;
  };
  /** Elements of an array (32-bit words for a DataView). */
  const countOf = (a: AutoKernel["arrays"][number], v: View): number => (a.word ? v.byteLength >> 2 : (v as { length?: number }).length ?? 0);
  /** The guards the analysis named (the report's `guards`), and every index in range: the trip count and every number
   * the kernel takes (lengths computed here), or why the run stays on the CPU. */
  const autoGuards = (s: AutoState, bound: unknown, arrays: View[], passed: unknown[]): { n: number; numbers: number[] } | string => {
    const k = s.k, plan = (s.plan ??= planOf(k));
    if (typeof bound !== "number" || !Number.isInteger(bound) || bound < -(2 ** 31) || bound >= 2 ** 31) return "the bound is not an int32 number";
    const n = Math.max(0, Math.ceil((bound - k.start + (k.inclusive ? 1 : 0)) / k.step));
    // The array guards depend only on the arrays (a view's kind, buffer and offset never change; its byteLength can,
    // over a resizable or detached buffer) and the bound: the same as last time pass again.
    const was = s.guarded;
    let same = was !== null && was.bound === bound && was.arrays.length === arrays.length;
    if (same) for (let j = 0; j < arrays.length; j++) if (was!.arrays[j] !== arrays[j] || was!.byteLengths[j] !== arrays[j]?.byteLength) { same = false; break; }
    if (!same) {
      s.guarded = null;
      const last = k.start + (Math.max(n, 1) - 1) * k.step;
      for (const [j, a] of k.arrays.entries()) {
        const v = arrays[j]!;
        const proto = v !== null && typeof v === "object" ? Object.getPrototypeOf(v) : undefined;
        if (a.word ? !(proto === DataView.prototype || proto === Uint8Array.prototype) : proto !== plan.protos[j]) return `'${a.name}' is not a ${a.ctor}`;
        for (const r of plan.ranges[j]!) {
          const lo = Math.min(r.scale * k.start, r.scale * last) + r.min, hi = Math.max(r.scale * k.start, r.scale * last) + r.max;
          if (n > 0 && (lo < 0 || hi >= countOf(a, v))) return `'${a.name}' is indexed outside it`;
        }
        // A read at an index the loop's values set: the kernel clamps nothing, so such an array must be read whole only
        // where the CPU also reads it (the comparison of a shadow run catches the rest).
      }
      for (const [j, a] of k.arrays.entries()) {
        if (a.access !== "read_write") continue;
        for (const [m, b] of k.arrays.entries()) if (m !== j && overlaps(arrays[j]!, arrays[m]!)) return `'${a.name}' overlaps '${b.name}'`;
      }
      s.guarded = { arrays: arrays.slice(), byteLengths: arrays.map((v) => v.byteLength), bound };
    }
    const numbers: number[] = [];
    let p = 0;
    for (const sc of k.scalars) {
      const v = sc.lengthOf !== undefined ? countOf(k.arrays[sc.lengthOf]!, arrays[sc.lengthOf]!) : passed[p++];
      if (typeof v !== "number") return `'${sc.name}' is not a number`;
      if (sc.int && (!Number.isInteger(v) || v < -(2 ** 31) || v >= 2 ** 31)) return `'${sc.name}' is not an int32 number`;
      numbers.push(v);
    }
    return { n, numbers };
  };
  /** The arrays copied in (inputs; with `all`, the written arrays' current contents too, for a shadow run). */
  const autoUploadArrays = (s: AutoState, arrays: View[], all: boolean, version: unknown): { bytesIn: number; resident: string[]; paths: { direct: number; staged: number; mapped: number } } => {
    const k = s.k, paths = { direct: 0, staged: 0, mapped: 0 }, resident: string[] = [];
    let bytesIn = 0;
    for (const [j, a] of k.arrays.entries()) {
      const v = arrays[j]!;
      if (a.access === "read_write" && !all) continue;
      if (k.version && version !== undefined && k.version.inputs.includes(a.name)) {
        const had = s.held.get(a.binding);
        if (had && had.version === version && had.buffer === v.buffer && had.offset === v.byteOffset && had.length === v.byteLength && s.buffers.has(a.binding)) { resident.push(a.name); continue; }
        s.held.set(a.binding, { buffer: v.buffer, offset: v.byteOffset, length: v.byteLength, version });
      }
      if (a.elem === "f64") {
        const len = (v as unknown as Float64Array).length;
        let pr = s.pairs.get(a.name);
        if (!pr || pr.hi.length < len) { pr = { hi: new Float32Array(len), lo: new Float32Array(len) }; s.pairs.set(a.name, pr); }
        const x = v as unknown as Float64Array;
        for (let e = 0; e < len; e++) { const h = Math.fround(x[e]!); pr.hi[e] = h; pr.lo[e] = Math.fround(x[e]! - h); }
        const hi = new Uint8Array(pr.hi.buffer, 0, len * 4), lo = new Uint8Array(pr.lo.buffer, 0, len * 4);
        put(autoBuffer(s, a.binding, hi.byteLength, `${k.name} ${a.name} hi`), hi, `${k.name}:${a.binding}`, null, null, paths);
        put(autoBuffer(s, a.bindingLo!, lo.byteLength, `${k.name} ${a.name} lo`), lo, `${k.name}:${a.bindingLo}`, null, null, paths);
        bytesIn += hi.byteLength * 2;
      } else {
        let bytes = bytesOf(v)!;
        // A narrow array's last word, padded (the GPU binds words).
        if (bytes.byteLength % 4) { const pad = new Uint8Array(align4(bytes.byteLength)); pad.set(bytes); bytes = pad; }
        put(autoBuffer(s, a.binding, bytes.byteLength, `${k.name} ${a.name}`), bytes, `${k.name}:${a.binding}`, null, null, paths);
        bytesIn += bytes.byteLength;
      }
    }
    return { bytesIn, resident, paths };
  };
  /** Params (n, rows, then each number as hi, lo and its int32), the folds' partial buffers, and the bind group; the
   * dispatch's workgroup counts. */
  const autoPrepare = (s: AutoState, n: number, numbers: number[]): { x: number; y: number; groups: number } => {
    const k = s.k, U = usage();
    const groups = Math.max(1, Math.ceil(n / k.workgroupSize)), x = Math.min(groups, 65535), y = Math.ceil(groups / 65535);
    const p = (s.params ??= (() => { const buf = new ArrayBuffer(k.params.size); return { buf, u: new Uint32Array(buf), f: new Float32Array(buf), iv: new Int32Array(buf) }; })());
    const { u, f, iv } = p;
    u[0] = n; u[1] = x * k.workgroupSize;
    for (let j = 0; j < numbers.length; j++) { const v = numbers[j]!, h = Math.fround(v); f[2 + 3 * j] = h; f[3 + 3 * j] = Math.fround(v - h); iv[4 + 3 * j] = v | 0; }
    if (s.uniform === null) { s.uniform = device.createBuffer({ label: `${k.name} params`, size: k.params.size, usage: U.UNIFORM | U.COPY_DST }); s.group = null; }
    device.queue.writeBuffer(s.uniform, 0, p.buf);
    for (const fo of k.folds) {
      autoBuffer(s, fo.binding, groups * (fo.type === "u64" ? 8 : 4), `${k.name} ${fo.name} partials`);
      if (fo.absBinding !== undefined) autoBuffer(s, fo.absBinding, groups * 4, `${k.name} ${fo.name} abs partials`);
    }
    if (s.group === null) {
      const entries = [{ binding: k.params.binding, resource: { buffer: s.uniform } }, ...[...s.buffers.entries()].map(([binding, buffer]) => ({ binding, resource: { buffer } }))];
      s.group = { group: device.createBindGroup({ layout: s.pipeline.getBindGroupLayout(0), entries }) };
    }
    return { x, y, groups };
  };
  const autoPass = (s: AutoState, enc: any, x: number, y: number): void => {
    const pass = enc.beginComputePass();
    pass.setPipeline(s.pipeline);
    pass.setBindGroup(0, s.group!.group);
    pass.dispatchWorkgroups(x, y);
    pass.end();
  };
  const autoReady = (s: AutoState, dev: unknown): string | null => {
    if (device === null) { if (fromProgram && dev) void useDevice(dev as GPUDevice).catch(() => {}); return "no device yet"; }
    if (dev !== undefined && dev !== device) return "the upload's device is not the kernel host's";
    if (s.pipeline === null) return unavailable.get(s.k.name) ?? "the kernel is not ready on the device yet";
    return null;
  };

  /** `autoUpload.<site>(device, buffer, offset, size, bound, version, arrays..., numbers...)`: true when the GPU ran the
   * loop and queued the copy into `buffer`; false to run the loop (a guard failed, no device yet, or verify mode). */
  const autoUpload = (site: number, args: unknown[]): boolean => {
    const s = autoStates.get(site);
    if (!s || mode === "cpu" || s.k.mode !== "upload" || !s.k.output) return false;
    const k = s.k;
    const tEntry = performance.now();
    const [dev, target, offset, size, bound, version, ...rest] = args;
    const notReady = autoReady(s, dev);
    if (notReady) {
      if (measuredFor(k) && typeof bound === "number") costOf(s, Math.max(0, Math.ceil((bound - k.start) / k.step))).cpuT0 = tEntry;
      return autoCpu(s, notReady);
    }
    const arrays = rest.slice(0, k.arrays.length) as View[];
    const g = autoGuards(s, bound, arrays, rest.slice(k.arrays.length));
    if (typeof g === "string") return autoCpu(s, g, true);
    if (g.n === 0) return false;
    const plan = s.plan!;
    if (typeof offset !== "number" || typeof size !== "number" || size !== g.n * plan.recordBytes || offset % 4 !== 0) return autoCpu(s, "the upload's range is not the loop's output", true);
    if (!target || typeof (target as { size?: unknown }).size !== "number" || offset + size > (target as { size: number }).size) return autoCpu(s, "the upload's buffer is too small", true);
    if (measuredFor(k) && !chooseGpu(s, g.n)) return autoCpu(s, "measured: the loop takes less script time here");
    const t0 = performance.now();
    const up = autoUploadArrays(s, arrays, false, version);
    const outArray = plan.out!, firstByte = plan.firstByte;
    const out = autoBuffer(s, outArray.binding, arrays[outArray.arg]!.byteLength, `${k.name} ${outArray.name}`);
    const { x, y } = autoPrepare(s, g.n, g.numbers);
    const enc = device.createCommandEncoder();
    autoPass(s, enc, x, y);
    const report: KernelRunReport = { kernel: k.name, lane: options.verify ? "verify" : "gpu", n: g.n, precision: k.precision, bytesIn: up.bytesIn, uploads: up.paths, ...(up.resident.length ? { resident: up.resident } : {}) };
    if (options.verify) {
      const U = usage();
      const read = device.createBuffer({ label: `${k.name} readback`, size: align4(size), usage: U.MAP_READ | U.COPY_DST });
      enc.copyBufferToBuffer(out, firstByte, read, 0, align4(size));
      device.queue.submit([enc.finish()]);
      const pending: Promise<Uint8Array> = read.mapAsync(mapMode().READ).then(() => { const bytes = new Uint8Array(read.getMappedRange()).slice(0, size); read.unmap(); read.destroy(); return bytes; });
      pending.catch(() => {});
      s.pending = pending;
      s.pendingReport = report;
      report.bytesOut = size;
      return false;
    }
    enc.copyBufferToBuffer(out, firstByte, target, offset, size);
    device.queue.submit([enc.finish()]);
    const tEnd = performance.now();
    report.gpuMs = tEnd - t0;
    if (measuredFor(k)) { const c = costOf(s, g.n); if (c.gpuWarm) c.gpu = average(c.gpu, tEnd - tEntry); else c.gpuWarm = true; }
    totals.bytesIn += up.bytesIn;
    note(report);
    return true;
  };

  /** f32 words compared: exact (bits) or within the kernel's tolerance; NaN, infinities and subnormals apart. */
  const compareWords = (k: AutoKernel, cpu: Uint8Array, gpu: Uint8Array, float: boolean, report: KernelRunReport, absTolerance = k.tolerance.abs): void => {
    const a = new Float32Array(cpu.buffer, cpu.byteOffset, cpu.byteLength >> 2), b = new Float32Array(gpu.buffer, gpu.byteOffset, gpu.byteLength >> 2);
    const ai = new Int32Array(cpu.buffer, cpu.byteOffset, cpu.byteLength >> 2), bi = new Int32Array(gpu.buffer, gpu.byteOffset, gpu.byteLength >> 2);
    const special = report.special ?? { nan: 0, inf: 0, subnormal: 0 };
    const sub = (x: number) => x !== 0 && Math.abs(x) < 1.1754943508222875e-38;
    const exact = k.precision === "exact" || !float;
    let maxUlps = report.maxUlps ?? 0, maxAbs = report.maxAbs ?? 0, over = report.overTolerance ?? 0, mism = report.intMismatches ?? 0;
    for (let e = 0; e < a.length; e++) {
      if (ai[e] === bi[e]) continue;
      if (exact) { mism++; over++; continue; }
      if (Number.isNaN(a[e]) || Number.isNaN(b[e])) { special.nan++; continue; }
      if (!Number.isFinite(a[e]!) || !Number.isFinite(b[e]!)) { special.inf++; continue; }
      if (sub(a[e]!) || sub(b[e]!)) { special.subnormal++; continue; }
      const ulps = Math.abs((ai[e]! < 0 ? -2147483648 - ai[e]! : ai[e]!) - (bi[e]! < 0 ? -2147483648 - bi[e]! : bi[e]!)), abs = Math.abs(a[e]! - b[e]!);
      if (ulps > maxUlps) maxUlps = ulps;
      if (abs > maxAbs) maxAbs = abs;
      if (ulps > k.tolerance.ulps && abs > absTolerance) over++;
    }
    Object.assign(report, { compared: (report.compared ?? 0) + a.length, maxUlps, maxAbs, intMismatches: mism, overTolerance: over, special });
  };

  /** `autoVerify.<site>(out)`, after the loop ran: compares its output with the GPU's (verify mode). */
  const autoVerify = (site: number, args: unknown[]): void => {
    const s = autoStates.get(site);
    // The measured choice's CPU path ends here (the loop and the program's own upload ran).
    if (s?.cost && s.cost.cpuT0 >= 0) { s.cost.cpu = average(s.cost.cpu, performance.now() - s.cost.cpuT0); s.cost.cpuT0 = -1; }
    if (!s || s.pending === null || s.pendingReport === null) return;
    const outArray = s.k.arrays.find((a) => a.access === "read_write")!;
    const view = args[0] as View;
    const firstByte = outArray.writes.reduce((m, w) => Math.min(m, w.scale * s.k.start + w.min), Infinity) * 4;
    const report = s.pendingReport, pending = s.pending;
    s.pending = null; s.pendingReport = null;
    const cpu = new Uint8Array(view.buffer, view.byteOffset + firstByte, report.bytesOut!).slice();
    void pending.then((gpu) => { compareWords(s.k, cpu, gpu, outArray.elem === "f32", report); note(report); }, (e: Error) => errors.push(`${s.k.name}: ${e.message}`));
  };

  /** A shadow kernel on `arrays`: every array copied in, one pass, its written arrays and each fold's partials (and Σ|x|
   * partials) copied into one readback. `ms` is from the first copy in to the readback mapped; `submitMs` the part of
   * it the page spends before the submit (copies in and encoding). */
  const shadowSubmit = (s: AutoState, arrays: View[], g: { n: number; numbers: number[] }) => {
    const k = s.k;
    const t0 = performance.now();
    const up = autoUploadArrays(s, arrays, true, undefined);
    const { x, y, groups } = autoPrepare(s, g.n, g.numbers);
    const enc = device.createCommandEncoder();
    autoPass(s, enc, x, y);
    // One readback: the written arrays, then each fold's partials (and Σ|x| partials).
    const U = usage();
    const parts: { at: number; bytes: number }[] = [];
    let total = 0;
    for (const a of k.arrays) if (a.access === "read_write") { const b = align4(arrays[a.arg]!.byteLength); parts.push({ at: total, bytes: b }); total += b; }
    for (const fo of k.folds) { const b = groups * (fo.type === "u64" ? 8 : 4); parts.push({ at: total, bytes: b }); total += b; if (fo.absBinding !== undefined) { parts.push({ at: total, bytes: groups * 4 }); total += groups * 4; } }
    const read = device.createBuffer({ label: `${k.name} shadow readback`, size: Math.max(4, total), usage: U.MAP_READ | U.COPY_DST });
    let p = 0;
    for (const a of k.arrays) if (a.access === "read_write") { const part = parts[p++]!; enc.copyBufferToBuffer(s.buffers.get(a.binding), 0, read, part.at, part.bytes); }
    for (const fo of k.folds) {
      const part = parts[p++]!; enc.copyBufferToBuffer(s.buffers.get(fo.binding), 0, read, part.at, part.bytes);
      if (fo.absBinding !== undefined) { const ab = parts[p++]!; enc.copyBufferToBuffer(s.buffers.get(fo.absBinding), 0, read, ab.at, ab.bytes); }
    }
    device.queue.submit([enc.finish()]);
    const submitMs = performance.now() - t0;
    const pending: Promise<{ bytes: Uint8Array; ms: number }> = read.mapAsync(mapMode().READ).then(() => {
      const bytes = new Uint8Array(read.getMappedRange()).slice(); read.unmap(); read.destroy(); return { bytes, ms: performance.now() - t0 };
    });
    pending.catch(() => {});
    return { pending, parts, groups, up, submitMs };
  };

  /** `autoShadow.<site>(bound, arrays..., numbers..., fold inits...)`, before the loop runs: the kernel on the same
   * inputs, its written arrays and fold partials read back for autoCompare. Test and bench builds only. */
  const autoShadow = (site: number, args: unknown[]): void => {
    const s = autoStates.get(site);
    if (!s || mode === "cpu" || s.k.mode !== "shadow") return;
    const k = s.k;
    s.shadowRun = null;
    const notReady = autoReady(s, undefined);
    if (notReady) { autoCpu(s, notReady); return; }
    const [bound, ...rest] = args;
    const arrays = rest.slice(0, k.arrays.length) as View[];
    const passed = k.scalars.filter((x) => x.lengthOf === undefined).length;
    const g = autoGuards(s, bound, arrays, rest.slice(k.arrays.length, k.arrays.length + passed));
    if (typeof g === "string") { autoCpu(s, g, true); return; }
    if (g.n === 0) return;
    const inits = rest.slice(k.arrays.length + passed) as number[];
    const { pending, parts, groups, up } = shadowSubmit(s, arrays, g);
    s.lastShadow = { arrays, g };
    // An inner accumulation of L terms of magnitude at most M is within L²·M·2^-24 of the f64 sum (recursive summation
    // in f32): the bound for its outputs, from this run's trip count and inputs.
    let absTolerance = k.tolerance.abs;
    if (k.accumulates) {
      const L = typeof k.accumulates.trips === "number" ? k.accumulates.trips : Math.abs(g.numbers[k.accumulates.trips.scalar] ?? 0);
      let M = 0;
      for (const [j, a] of k.arrays.entries()) if (a.access === "read" && (a.elem === "f32" || a.elem === "f64")) {
        const v = arrays[j] as unknown as Float32Array;
        for (let e = 0; e < v.length; e++) { const x = Math.abs(v[e]!); if (x > M) M = x; }
      }
      absTolerance = Math.max(absTolerance, L * L * M * 2 ** -24);
    }
    s.shadowRun = { pending, parts, inits, n: g.n, groups, bytesIn: up.bytesIn, paths: up.paths, cpuT0: performance.now(), absTolerance };
  };

  /** `autoCompare.<site>(written arrays..., fold results...)`, after the loop: the CPU's results against the GPU's. */
  const autoCompare = (site: number, args: unknown[]): void => {
    const s = autoStates.get(site);
    const run = s?.shadowRun;
    if (!s || !run) return;
    s.shadowRun = null;
    const k = s.k, cpuMs = performance.now() - run.cpuT0;
    const written = k.arrays.filter((a) => a.access === "read_write");
    const cpuArrays = written.map((a, j) => { const v = args[j] as View; return new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice(); });
    const cpuFolds = args.slice(written.length) as number[];
    const report: KernelRunReport = { kernel: k.name, lane: "verify", n: run.n, precision: k.precision, bytesIn: run.bytesIn, uploads: run.paths, cpuMs, shadow: true } as KernelRunReport;
    void run.pending.then(({ bytes, ms }) => {
      report.gpuMs = ms;
      let p = 0;
      for (const [j, a] of written.entries()) {
        const part = run.parts[p++]!;
        const cpu = cpuArrays[j]!, gpu = bytes.subarray(part.at, part.at + cpu.byteLength);
        // A DataView's words of a relaxed kernel hold its f32 fields: compared as floats (a differing integer word is
        // far outside any float tolerance); integer arrays and exact kernels bit for bit.
        if (a.elem === "f32" || (a.word && k.precision === "relaxed")) compareWords(k, padTo4(cpu), padTo4(gpu.slice()), true, report, run.absTolerance);
        else compareWords(k, padTo4(cpu), padTo4(gpu), false, report);
      }
      report.bytesOut = bytes.byteLength;
      const folds: { name: string; cpu: number; gpu: number; ok: boolean }[] = [];
      for (const [j, fo] of k.folds.entries()) {
        const part = run.parts[p++]!, view = bytes.slice(part.at, part.at + part.bytes);
        const abs = fo.absBinding !== undefined ? new Float32Array(bytes.slice(run.parts[p]!.at, run.parts[p++]!.at + run.groups * 4).buffer) : null;
        const init = run.inits[j]!, cpu = cpuFolds[j]!;
        let gpu: number;
        if (fo.type === "u64") {
          const w = new Uint32Array(view.buffer);
          let t = 0n;
          for (let g = 0; g < run.groups; g++) t += BigInt.asIntN(64, (BigInt(w[2 * g + 1]!) << 32n) | BigInt(w[2 * g]!));
          gpu = init + Number(t);
        } else if (fo.type === "i32") {
          const w = new Int32Array(view.buffer);
          gpu = init;
          for (let g = 0; g < run.groups; g++) gpu = fo.op === "sum" || fo.op === "sum32" ? (gpu + w[g]!) | 0 : fo.op === "or" ? gpu | w[g]! : fo.op === "and" ? gpu & w[g]! : fo.op === "xor" ? gpu ^ w[g]!
            : fo.op === "min" ? (w[g]! < gpu ? w[g]! : gpu) : (w[g]! > gpu ? w[g]! : gpu);
        } else {
          const w = new Float32Array(view.buffer);
          gpu = init;
          for (let g = 0; g < run.groups; g++) gpu = fo.op === "sum" ? gpu + w[g]! : fo.op === "min" ? (w[g]! < gpu ? w[g]! : gpu) : (w[g]! > gpu ? w[g]! : gpu);
        }
        // A relaxed sum: within (⌈log2 n⌉ + 2) f32 roundings of Σ|x|; an exact fold: equal.
        let ok: boolean;
        if (fo.precision === "relaxed" && fo.op === "sum") {
          let sumAbs = Math.abs(init);
          for (let g = 0; g < run.groups; g++) sumAbs += abs![g]!;
          ok = Math.abs(gpu - cpu) <= (Math.ceil(Math.log2(Math.max(2, run.n))) + 2) * 2 ** -24 * sumAbs;
        } else if (fo.precision === "relaxed") ok = Math.abs(gpu - cpu) <= Math.max(k.tolerance.abs, 2 * 2 ** -23 * Math.abs(cpu));
        else ok = Object.is(gpu, cpu) || (gpu === cpu);
        folds.push({ name: fo.name, cpu, gpu, ok });
        if (!ok) report.overTolerance = (report.overTolerance ?? 0) + 1;
      }
      if (folds.length) (report as KernelRunReport & { folds?: unknown }).folds = folds;
      note(report);
    }, (e: Error) => errors.push(`${k.name}: ${e.message}`));
  };
  const padTo4 = (b: Uint8Array): Uint8Array => (b.byteLength % 4 ? (() => { const p = new Uint8Array(align4(b.byteLength)); p.set(b); return p; })() : b);

  /** A compiled program's call: (name, mode, n, key0, value0, key1, value1, ...). */
  const record = (pairs: unknown[]): Bound => {
    const io: Bound = {};
    for (let j = 0; j + 1 < pairs.length; j += 2) io[String(pairs[j])] = pairs[j + 1] as View | number;
    return io;
  };
  const fixed: Record<string, (...args: any[]) => any> = {
    lane,
    attachMemory: (memory: { buffer: ArrayBufferLike } | undefined) => { sharedModuleMemory = !!memory && isShared(memory.buffer); }, buffer: (id: number) => buffer(id), copy: (id: number, dst: unknown, d: number, s: number, n: number) => copy(id, dst, d, s, n),
    release: (id: number) => release(id), device: (d: unknown) => useDevice(d),
  };
  const imports = new Proxy(fixed, {
    get(target, key) {
      if (typeof key !== "string") return undefined;
      if (Object.hasOwn(target, key)) return target[key];
      const family = key.slice(0, key.indexOf("."));
      if (family === "dispatch") return (name: string, m: number, n: number, ...pairs: unknown[]) => dispatch(name, m, n, record(pairs));
      if (family === "check") return (name: string, n: number, ...pairs: unknown[]) => accepts(name, n, record(pairs));
      if (family === "cpu") return (name: string, n: number, ...pairs: unknown[]) => cpuRun(name, n, record(pairs));
      if (family === "resident") return (label: string, view: unknown) => resident(label, view);
      if (family === "write") return (id: number, view: unknown) => write(id, view);
      if (family === "read") return (id: number, view: unknown) => read(id, view);
      if (family === "autoUpload") { const site = Number(key.slice(key.indexOf(".") + 1)); return (...a: unknown[]) => autoUpload(site, a); }
      if (family === "autoVerify") { const site = Number(key.slice(key.indexOf(".") + 1)); return (...a: unknown[]) => autoVerify(site, a); }
      if (family === "autoShadow") { const site = Number(key.slice(key.indexOf(".") + 1)); return (...a: unknown[]) => autoShadow(site, a); }
      if (family === "autoCompare") { const site = Number(key.slice(key.indexOf(".") + 1)); return (...a: unknown[]) => autoCompare(site, a); }
      return undefined;
    },
  });
  /** Each shadow kernel's last run again, `times` times one after another, once the queue is empty. Nothing else is
   * queued and the page only waits while a replay is in flight, so `ms` is one pass's round trip (copies in, the pass,
   * the results mapped) as a program that waited for it would see it, without the time a shadow run in the program
   * spends behind earlier runs or behind the page's own work before its map callback runs. The arrays are read as they
   * are now: the last run's sizes, not necessarily its values. */
  const replayShadow = async (times: number): Promise<ShadowReplay[]> => {
    const out: ShadowReplay[] = [];
    for (const s of autoStates.values()) {
      const last = s.lastShadow;
      if (!last || !device || autoReady(s, undefined)) continue;
      await device.queue.onSubmittedWorkDone();
      const r: ShadowReplay = { kernel: s.k.name, site: s.k.site, n: last.g.n, bytesIn: 0, bytesOut: 0, submitMs: [], ms: [] };
      for (let t = 0; t < times; t++) {
        const run = shadowSubmit(s, last.arrays, last.g);
        const { bytes, ms } = await run.pending;
        r.submitMs.push(run.submitMs); r.ms.push(ms); r.bytesIn = run.up.bytesIn; r.bytesOut = bytes.byteLength;
      }
      out.push(r);
    }
    return out;
  };
  const runtime: KernelHost["runtime"] = {
    lane,
    dispatch: (name, m, n, io) => dispatch(name, m, n, io as Bound),
    accepts: (name, n, io) => accepts(name, n, io as Bound),
    cpuRun: (name, n, io) => cpuRun(name, n, io as Bound),
    resident, write, read, buffer, copy, release, device: useDevice,
  };
  const residentReports: ResidentReport[] = [];
  return {
    get lane() { return device !== null ? "gpu" as const : "cpu" as const; },
    get device() { return device; },
    get adapter() { return adapterInfo; },
    get residents() {
      residentReports.length = 0;
      residentReports.push(...released);
      for (const r of residents.values()) residentReports.push(reportOf(r));
      return residentReports.sort((x, y) => x.id - y.id);
    },
    reports, totals, errors, imports, runtime, unavailable,
    ready: () => ready,
    replayShadow,
    destroy() {
      for (const s of states.values()) { for (const e of s.buffers.values()) { e.gpu.destroy(); e.read?.buf.destroy(); } s.uniform?.destroy(); s.stamps?.set.destroy(); s.stamps?.resolve.destroy(); }
      for (const b of stagingPool) b.destroy();
      for (const r of residents.values()) { r.gpu?.destroy(); r.read?.destroy(); }
      residents.clear();
    },
  };
}

/** The `scriptw:kernels` module a loader serves when it has no kernel host: every kernel on the CPU, every resident
 * inert. */
export const CPU_KERNEL_MODULE: Record<string, (...args: any[]) => any> = new Proxy({
  lane: () => LANE_CPU, buffer: () => null, copy: () => false, release: () => undefined, device: () => Promise.resolve(),
} as Record<string, (...args: any[]) => any>, {
  get(target, key) {
    if (typeof key !== "string") return undefined;
    if (Object.hasOwn(target, key)) return target[key];
    const family = key.slice(0, key.indexOf("."));
    if (family === "check") return () => false;
    if (family === "dispatch") return () => Promise.reject(new Error("no kernel host: the GPU lane is not available"));
    if (family === "cpu") return () => true;
    if (family === "resident") return () => 0;
    if (family === "write") return () => undefined;
    if (family === "read") return () => Promise.resolve();
    if (family === "autoUpload") return () => false;
    if (family === "autoVerify" || family === "autoShadow" || family === "autoCompare") return () => undefined;
    return undefined;
  },
});
