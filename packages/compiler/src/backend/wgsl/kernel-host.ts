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
  destroy(): void;
}

type View = ArrayBufferView & { length?: number };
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

  /** Compiles the module and every pipeline on `d`. Kernels answer the CPU lane until their pipeline is ready. */
  const prepare = async (d: GPUDevice): Promise<void> => {
    if (states.size === 0) return;
    const module = d.createShaderModule({ code: options.wgsl });
    const info = module.getCompilationInfo ? await module.getCompilationInfo() : { messages: [] };
    const errs = (info.messages as { type: string; message: string; lineNum: number }[]).filter((m) => m.type === "error");
    if (errs.length) {
      const text = errs.map((m) => `line ${m.lineNum}: ${m.message}`).join("; ");
      for (const name of states.keys()) unavailable.set(name, `the WGSL module did not compile: ${text}`);
      return;
    }
    for (const s of states.values()) {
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
      return undefined;
    },
  });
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
    return undefined;
  },
});
