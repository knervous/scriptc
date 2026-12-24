/* The threads=shared loader (docs/capabilities.md §4.3, §4.4): one module, an instance on this thread (the owner) and
 * one in each of N workers, every instance on one shared WebAssembly.Memory. Node (and Electron's main and utility
 * processes) runs the workers as worker_threads; a page or worker, an Electron renderer included, runs them as module
 * Workers and must be cross-origin isolated.
 *
 * The module is compiled once here and posted to the workers, so they share its code. Each worker instantiates it on
 * the shared memory, runs its top-level code (main) and then answers calls of its exports, one at a time, in the order
 * they were posted. Only memory crosses threads: the calls take and answer scalars, and byte arrays as (address,
 * length) in the shared memory, as the module's link exports do.
 *
 * No static Node imports: pages load it as is. */

import { instantiateWasmGc, linkedCompileOptions, moduleSource, type WasmGcHostOptions, type WasmGcInstance } from "./host.js";
import { hostRealm } from "./capabilities.js";
import { requireThreads, threadedModule, threadMemory } from "./threads.js";

export interface WasmGcThreadsOptions extends Omit<WasmGcHostOptions, "threads"> {
  /** How many worker threads (each with its own instance). */
  workers: number;
  /** The worker script: thread-worker.js beside this file by default. A bundled page names where it put it. */
  workerUrl?: string | URL;
}

export interface WasmGcThreads {
  /** "node" (worker_threads) or "browser" (module Workers). */
  environment: "node" | "browser";
  /** The number of workers. */
  threads: number;
  /** The compiled module every instance shares. */
  module: object;
  /** The shared memory, or undefined for a module that imports none. */
  memory: object | undefined;
  /** This thread's instance, its top-level code already run. */
  owner: WasmGcInstance;
  /** The owner instance's exports. */
  exports: Record<string, unknown>;
  /** Calls `name` on worker `worker`'s instance; resolves to its result. A call waits behind that worker's earlier calls. */
  call(worker: number, name: string, ...args: unknown[]): Promise<unknown>;
  /** Calls `name` on every worker at once (each with `args`, or `args(worker)`); resolves to the results by worker. */
  all(name: string, args?: readonly unknown[] | ((worker: number) => readonly unknown[])): Promise<unknown[]>;
  /** Stops every worker. Calls still pending reject. */
  terminate(): Promise<void>;
}

interface Port { post(message: unknown): void; onMessage(f: (data: any) => void): void; onError(f: (error: unknown) => void): void; terminate(): Promise<void> }

// An Electron renderer with nodeIntegration is a web realm: module Workers, never worker_threads (capabilities.ts).
const isNode = hostRealm() === "node";
// A computed specifier: bundlers for pages leave it alone.
const NODE_WORKER_THREADS = "node:worker_threads";

/** Starts `workers` worker threads on a module built threads=shared, after the owner's instance. Refuses, naming what
 * is missing, on a module built without threads, and where this engine or page cannot share memory. */
export async function startWasmGcThreads(source: Uint8Array | object, options: WasmGcThreadsOptions): Promise<WasmGcThreads> {
  const n = options.workers;
  if (!Number.isInteger(n) || n < 1) throw new RangeError("startWasmGcThreads: workers must be a positive integer");
  const W = (globalThis as unknown as { WebAssembly: { compile(b: Uint8Array, o: unknown): Promise<object> } }).WebAssembly;
  const binary = await moduleSource(source, options);
  const module = binary instanceof Uint8Array ? await W.compile(binary, linkedCompileOptions(false)) : binary;
  const threaded = threadedModule(module);
  if (threaded === null) throw new Error("startWasmGcThreads runs a module built threads=shared; this one was built without threads: build it with --capabilities threads=shared");
  requireThreads();
  if (!isNode && typeof (globalThis as { Worker?: unknown }).Worker !== "function") throw new Error("this module is built threads=shared, which requires Worker in this context; this engine lacks it");
  const memory = threaded.memory ? threadMemory(threaded.memory, options.memory) : undefined;
  const { workers: _workers, workerUrl, ...host } = options;
  const owner = await instantiateWasmGc(module, { ...host, threads: "shared", ...(memory ? { memory } : {}) });
  await owner.main();
  const url = workerUrl ?? new URL("./thread-worker.js", import.meta.url);
  const spawn = isNode ? await nodeSpawner() : browserSpawner;
  const pending = Array.from({ length: n }, () => new Map<number, { resolve(v: unknown): void; reject(e: unknown): void }>());
  let nextId = 0, stopped = false;
  const ports: Port[] = [];
  const fail = (i: number, e: unknown) => { for (const p of pending[i]!.values()) p.reject(e); pending[i]!.clear(); };
  try {
    await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((resolve, reject) => {
      const port = spawn(url);
      ports[i] = port;
      port.onError((e) => { reject(e); fail(i, e); });
      port.onMessage((data) => {
        if (data?.type === "ready") return resolve();
        if (data?.type === "error") { const e = new Error(`worker ${i}: ${data.error}`); reject(e); return fail(i, e); }
        if (data?.type !== "result") return;
        const p = pending[i]!.get(data.id);
        if (!p) return;
        pending[i]!.delete(data.id);
        if ("error" in data) p.reject(new Error(`worker ${i}: ${data.error}`)); else p.resolve(data.value);
      });
      port.post({ type: "init", module, memory, worker: i });
    })));
  } catch (e) {
    await Promise.all(ports.filter(Boolean).map(p => p.terminate()));
    throw e;
  }
  const call = (worker: number, name: string, ...args: unknown[]): Promise<unknown> => {
    if (stopped) return Promise.reject(new Error("the threads were terminated"));
    if (!(worker >= 0 && worker < n)) return Promise.reject(new RangeError(`worker ${worker}: there are ${n}`));
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending[worker]!.set(id, { resolve, reject });
      ports[worker]!.post({ type: "call", id, name, args });
    });
  };
  return {
    environment: isNode ? "node" : "browser", threads: n, module, memory, owner,
    exports: (owner as unknown as { exports: Record<string, unknown> }).exports,
    call,
    all: (name, args = []) => Promise.all(Array.from({ length: n }, (_, i) => call(i, name, ...(typeof args === "function" ? args(i) : args)))),
    terminate: async () => {
      if (stopped) return;
      stopped = true;
      await Promise.all(ports.map(p => p.terminate()));
      for (let i = 0; i < n; i++) fail(i, new Error("the threads were terminated"));
      owner.stopTimers();
    },
  };
}

async function nodeSpawner(): Promise<(url: string | URL) => Port> {
  const { Worker } = await import(NODE_WORKER_THREADS) as { Worker: new (url: string | URL) => any };
  return (url) => {
    const w = new Worker(url);
    return {
      post: (m) => w.postMessage(m),
      onMessage: (f) => w.on("message", f),
      onError: (f) => w.on("error", f),
      terminate: async () => { await w.terminate(); },
    };
  };
}

function browserSpawner(url: string | URL): Port {
  const w = new (globalThis as unknown as { Worker: new (url: string | URL, o: { type: string }) => any }).Worker(url, { type: "module" });
  return {
    post: (m) => w.postMessage(m),
    onMessage: (f) => w.addEventListener("message", (e: { data: unknown }) => f(e.data)),
    onError: (f) => w.addEventListener("error", (e: { message?: string }) => f(new Error(`worker: ${e.message ?? "failed to start"}`))),
    terminate: async () => { w.terminate(); },
  };
}
