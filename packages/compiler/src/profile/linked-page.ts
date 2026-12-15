/* project-gen's page for a linked app (profile/linked.ts): every piece's record build started together, as the app's
 * own page starts them, with no code of the app's.
 *
 * - The core comes first when the config names one: instantiated with the memory it imports (if it does), its other
 *   imports answering 0, and its initializer run once. Its exports are the FFI module.
 * - Without one, the page is the core: one memory, shared as the pieces import it and sized by their limits; a plain
 *   allocator in it (16-byte aligned blocks above the first MiB, freed blocks reused by size); and every FFI function
 *   the pieces import as a function that answers 0.
 * - A piece's imports of another piece's exports go through a forwarder that calls that piece's export when called, so
 *   pieces may import each other in a cycle and be instantiated in any order.
 * - Every function import nothing supplies answers 0, and `stubbed` counts its calls: what the run did not exercise
 *   really (the report lists them).
 * - `run` calls each piece's main in the config's order (a piece's main may call the pieces before it), then each
 *   piece's frame export once per animation frame. The counters are there before it: a main that never settles still
 *   leaves the page explorable.
 *
 * The counters: `coverage` is every piece's sites reached, and `dump` their tables one after another in piece order,
 * as project-gen concatenates the pieces' site tables. This module is loaded by a page: it imports no Node built-in. */
import { instantiateLinked, linkedCompileOptions } from "../backend/wasmgc/host.js";

export interface LinkedPagePiece {
  name: string;
  bytes: Uint8Array;
  /** The sites of its record build's table (project-gen reads them from the table, not the module). */
  sites: number;
  frame?: string;
}
export interface LinkedPageOptions {
  pieces: LinkedPagePiece[];
  ffiModule?: string;
  memory?: { module: string; name: string; shared?: boolean };
  allocator?: { module: string; alloc: string; free: string };
  core?: { bytes: Uint8Array; init?: string };
  /** The counters per site of a record build (ir/profile-record.ts SITE_SLOTS). */
  siteSlots: number;
  /** Host options given to every piece's namespace (WasmGcHostOptions). */
  hostOptions?: Record<string, unknown>;
  /** Call each frame export once per animation frame (a page); without it the caller calls `frame`. */
  animate?: boolean;
  log?: (line: string) => void;
}
export interface StartedPiece { name: string; exports: Record<string, unknown>; error?: string }
export interface LinkedPage {
  /** Runs each piece's main once, in order (a piece whose main threw keeps its exports, and the next runs), then, with
   * `animate`, the frame exports once per animation frame. */
  run(): Promise<void>;
  pieces: StartedPiece[];
  /** Function imports nothing supplied, each answering 0, by `module.name`: how often each was called. */
  stubbed: Record<string, number>;
  frame(time: number): void;
  coverage(): number;
  dump(): { sites: number; data: number[]; cls: number[]; keys: string[] };
  text(e: unknown): string;
}

interface Wasm {
  Memory: new (d: { initial: number; maximum?: number; shared?: boolean }) => { buffer: { byteLength: number }; grow(pages: number): number };
  Module: { imports(m: object): { module: string; name: string; kind: string }[]; exports(m: object): { name: string; kind: string }[] };
  compile(bytes: Uint8Array, options?: object): Promise<object>;
  instantiate(m: object, imports: object): Promise<{ exports: Record<string, unknown> }>;
  Exception: new (...a: never[]) => { is(tag: unknown): boolean; getArg(tag: unknown, i: number): unknown };
}
const W = (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly;
type Fn = (...a: unknown[]) => unknown;

/** The limits a module declares for the memory it imports as module.name, or null (none, or a section this reader does
 * not know). */
export function memoryImport(bytes: Uint8Array, module: string, name: string): { min: number; max?: number; shared: boolean } | null {
  let at = 8;
  const u = (): number => { let r = 0, shift = 0, b: number; do { b = bytes[at++]!; r += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80); return r; };
  const s33 = (): void => { while (bytes[at++]! & 0x80) { /* skip */ } };
  const text = (): string => { const n = u(), s = new TextDecoder().decode(bytes.subarray(at, at + n)); at += n; return s; };
  // A value type: one byte, or a reference with its heap type.
  const valtype = (): void => { const b = bytes[at++]!; if (b === 0x63 || b === 0x64) s33(); };
  const limits = (): { min: number; max?: number; shared: boolean } => { const flags = u(), min = u(), max = flags & 1 ? u() : undefined; return { min, ...(max === undefined ? {} : { max }), shared: (flags & 2) !== 0 }; };
  while (at < bytes.length) {
    const id = bytes[at++]!, size = u(), end = at + size;
    if (id !== 2) { at = end; continue; }
    for (let i = u(); i > 0; i--) {
      const m = text(), n = text(), kind = bytes[at++]!;
      if (kind === 0) u();
      else if (kind === 1) { valtype(); limits(); }
      else if (kind === 2) { const l = limits(); if (m === module && n === name) return l; }
      else if (kind === 3) { valtype(); at++; }
      else if (kind === 4) { at++; u(); }
      else return null;
    }
    return null;
  }
  return null;
}

/** Starts the pieces together (see the file's comment). */
export async function startLinked(o: LinkedPageOptions): Promise<LinkedPage> {
  const log = o.log ?? (() => {});
  const stubbed: Record<string, number> = {};
  const stub = (module: string, name: string): Fn => { const key = `${module}.${name}`; stubbed[key] ??= 0; return () => { stubbed[key]!++; return 0; }; };
  const names = new Set(o.pieces.map((p) => p.name));
  const hostModules = new Set(["host", "'", "wasm:js-string", ...o.pieces.map((p) => `${p.name}:host`)]);
  const compiled = async (bytes: Uint8Array): Promise<object | null> => { try { return await W.compile(bytes, linkedCompileOptions(false)); } catch { return null; } };
  const coreModule = o.ffiModule ?? "core";
  const imports: Record<string, Record<string, unknown>> = {};
  const into = (module: string): Record<string, unknown> => (imports[module] ??= {});

  // The memory: the core's, or one the page makes to fit every module that imports it.
  let memory: { buffer: { byteLength: number }; grow(pages: number): number } | undefined;
  const makeMemory = (): void => {
    if (memory || !o.memory) return;
    const limits = [...o.pieces.map((p) => p.bytes), ...(o.core ? [o.core.bytes] : [])].map((b) => memoryImport(b, o.memory!.module, o.memory!.name)).filter((l) => l !== null);
    const shared = o.memory.shared ?? limits.some((l) => l.shared);
    // Room for the allocator's first block (at 1 MiB) when the limits allow it; it grows the memory as it needs.
    const maxes = limits.flatMap((l) => (l.max === undefined ? [] : [l.max]));
    const maximum = maxes.length ? Math.min(...maxes) : shared ? 65536 : undefined;
    const initial = Math.min(Math.max(17, ...limits.map((l) => l.min)), maximum ?? Infinity);
    memory = new W.Memory({ initial, ...(maximum === undefined ? {} : { maximum }), ...(shared ? { shared: true } : {}) });
    into(o.memory.module)[o.memory.name] = memory;
  };

  // The core, when there is one.
  let core: Record<string, unknown> | null = null;
  if (o.core) {
    const module = await compiled(o.core.bytes);
    if (!module) throw new Error("the core module does not compile in this engine");
    const own: Record<string, Record<string, unknown>> = {};
    for (const i of W.Module.imports(module)) {
      if (i.kind === "memory") { if (o.memory) { makeMemory(); (own[i.module] ??= {})[i.name] = memory; } }
      else if (i.kind === "function") (own[i.module] ??= {})[i.name] = stub(i.module, i.name);
    }
    core = (await W.instantiate(module, own)).exports;
    const init = o.core.init ?? (typeof core["_initialize"] === "function" ? "_initialize" : undefined);
    if (init) (core[init] as Fn)();
    Object.assign(into(coreModule), core);
    if (o.memory && o.memory.module === coreModule && core[o.memory.name] !== undefined) memory = core[o.memory.name] as typeof memory;
  }
  makeMemory();

  // The allocator: the core's, or a plain one in the memory.
  if (o.allocator && memory && !(core && o.allocator.module === coreModule && typeof core[o.allocator.alloc] === "function")) {
    const sizes = new Map<number, number>(), free = new Map<number, number[]>();
    let top = 1 << 20;
    const room = (end: number): void => { const have = memory!.buffer.byteLength; if (end > have) memory!.grow(Math.ceil((end - have) / 65536)); };
    into(o.allocator.module)[o.allocator.alloc] = (size: number): number => {
      const n = (Math.max(1, size) + 15) & ~15, reused = free.get(n)?.pop();
      const address = reused ?? top;
      if (reused === undefined) { top += n; room(top); }
      sizes.set(address, n);
      return address;
    };
    into(o.allocator.module)[o.allocator.free] = (address: number): void => {
      const n = sizes.get(address);
      if (n === undefined) return;
      sizes.delete(address);
      let list = free.get(n);
      if (!list) free.set(n, list = []);
      list.push(address);
    };
  }

  // The pieces: each instantiated with the others' exports through forwarders, and stubs for what nothing supplies.
  const raw = new Map<string, Record<string, unknown>>();
  const started: (StartedPiece & { main?: () => unknown; frameFn?: Fn })[] = [];
  for (const p of o.pieces) {
    const module = await compiled(p.bytes);
    const own: Record<string, Record<string, unknown>> = { ...imports };
    for (const [m, v] of Object.entries(imports)) own[m] = { ...v };
    if (module) for (const i of W.Module.imports(module)) {
      if (i.kind !== "function" || hostModules.has(i.module) || own[i.module]?.[i.name] !== undefined) continue;
      const target = i.module;
      (own[target] ??= {})[i.name] = names.has(target)
        ? (...a: unknown[]) => { const f = raw.get(target)?.[i.name]; if (typeof f !== "function") throw new Error(`${target}.${i.name}: the piece ${target} is not started`); return (f as Fn)(...a); }
        : stub(target, i.name);
    }
    const linked = await instantiateLinked(module ?? p.bytes, { [p.name]: { ...(o.hostOptions ?? {}) } as never }, own);
    raw.set(p.name, linked.instance.exports);
    const view = linked.modules[p.name]!;
    started.push({ name: p.name, exports: view.exports, main: view.main as () => unknown, ...(p.frame ? { frameFn: view.exports[p.frame] as Fn } : {}) });
  }
  const page: LinkedPage = {
    async run() {
      for (const p of started) {
        try { await p.main?.(); } catch (e) { p.error = page.text(e); log(`${p.name}: its main threw: ${p.error}`); }
      }
      for (const p of started) delete p.main;
      if (o.animate && started.some((p) => p.frameFn)) {
        const raf = (globalThis as unknown as { requestAnimationFrame: (f: (t: number) => void) => void }).requestAnimationFrame;
        const tick = (t: number): void => { page.frame(t); if (started.some((p) => p.frameFn && p.error === undefined)) raf(tick); };
        raf(tick);
      }
    },
    pieces: started,
    stubbed,
    frame(time) {
      for (const p of started) {
        if (!p.frameFn || p.error !== undefined) continue;
        try { p.frameFn(time); } catch (e) { p.error = page.text(e); log(`${p.name}: its frame threw: ${p.error}`); }
      }
    },
    coverage: () => started.reduce((sum, p) => sum + (typeof p.exports["__prof_cov"] === "function" ? (p.exports["__prof_cov"] as () => number)() : 0), 0),
    dump() {
      const data: number[] = [], cls: number[] = [], keys: string[] = [];
      o.pieces.forEach((piece, i) => {
        const ex = started[i]!.exports, n = piece.sites, offset = keys.length;
        const get = ex["__prof_get"] as ((k: number) => number) | undefined, clsOf = ex["__prof_cls"] as ((k: number) => number) | undefined;
        for (let k = 0; k < n * o.siteSlots; k++) data.push(get ? get(k) : 0);
        for (let k = 0; k < n * 2; k++) { const c = clsOf ? clsOf(k) : 0; cls.push(c > 0 ? c + offset : 0); }
        const count = typeof ex["__prof_cls_n"] === "function" ? (ex["__prof_cls_n"] as () => number)() : 0;
        for (let c = 1; c <= count; c++) keys.push(String((ex["__prof_cls_key"] as (c: number) => unknown)(c)));
      });
      return { sites: o.pieces.reduce((a, p) => a + p.sites, 0), data, cls, keys };
    },
    text(e) {
      for (const p of started) {
        const tag = p.exports["exn"], textOf = p.exports["exnText"];
        if (e instanceof W.Exception && tag !== undefined && typeof textOf === "function" && e.is(tag)) return String((textOf as Fn)(e.getArg(tag, 0)));
      }
      return String(e !== null && typeof e === "object" && "message" in e ? (e as { message: unknown }).message : e);
    },
  };
  return page;
}
