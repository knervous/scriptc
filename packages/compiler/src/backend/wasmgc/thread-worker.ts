/* One worker of startWasmGcThreads (thread-pool.ts): a Node worker_thread or a page's module Worker. It receives the
 * compiled module and the shared memory, instantiates the module on that memory, runs its top-level code, and then
 * answers calls of its exports in the order they arrive.
 *
 * No static Node imports: a page loads it as is. */

import { hostRealm } from "./capabilities.js";
import { instantiateWasmGc } from "./host.js";

type Post = (message: unknown) => void;
// A Web Worker with nodeIntegrationInWorker has `process` too; it is still a web worker (capabilities.ts).
const isNode = hostRealm() === "node";
const NODE_WORKER_THREADS = "node:worker_threads";

let exports: Record<string, unknown> | null = null;
let queue: Promise<void> = Promise.resolve();

/** An error's text: a compiled exception's own text (the module's exnText export), else its stack or string. */
function text(e: unknown): string {
  const W = (globalThis as unknown as { WebAssembly: { Exception: new (...a: never[]) => { is(t: unknown): boolean; getArg(t: unknown, i: number): unknown } } }).WebAssembly;
  const ex = exports as { exn?: unknown; exnText?: (v: unknown) => unknown } | null;
  if (e instanceof W.Exception && ex?.exn && ex.exnText && e.is(ex.exn)) {
    try { return `Uncaught ${String(ex.exnText(e.getArg(ex.exn, 0)))}`; } catch { /* below */ }
  }
  try { return String((e as { stack?: unknown })?.stack ?? e); } catch { return "Uncaught exception thrown by the program"; }
}

async function handle(data: any, post: Post): Promise<void> {
  if (data?.type === "init") {
    try {
      const instance = await instantiateWasmGc(data.module, { threads: "shared", ...(data.memory ? { memory: data.memory } : {}) });
      await instance.main();
      exports = (instance as unknown as { exports: Record<string, unknown> }).exports;
      post({ type: "ready" });
    } catch (e) {
      post({ type: "error", error: text(e) });
    }
    return;
  }
  if (data?.type !== "call") return;
  try {
    const f = exports?.[data.name];
    if (typeof f !== "function") throw new Error(`the module has no export ${String(data.name)}`);
    let value = (f as (...a: unknown[]) => unknown)(...data.args);
    if (value !== null && typeof value === "object" && typeof (value as { then?: unknown }).then === "function") value = await value;
    post({ type: "result", id: data.id, value });
  } catch (e) {
    post({ type: "result", id: data.id, error: text(e) });
  }
}

// Messages are handled one at a time, in arrival order.
const receive = (post: Post) => (data: unknown) => { queue = queue.then(() => handle(data, post)); };

if (isNode) {
  void import(NODE_WORKER_THREADS).then(({ parentPort }: { parentPort: { postMessage: Post; on(e: string, f: (d: unknown) => void): void } | null }) => {
    if (parentPort) parentPort.on("message", receive((m) => parentPort.postMessage(m)));
  });
} else {
  const self = globalThis as unknown as { postMessage: Post; onmessage: ((e: { data: unknown }) => void) | null };
  const onData = receive((m) => self.postMessage(m));
  self.onmessage = (e) => onData(e.data);
}
