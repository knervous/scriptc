// The utility process: background compute that no window owns. It runs the hash module (threads=shared) on
// worker_threads through startWasmGcThreads; a utility process shares memory without COOP/COEP. Requests come from
// the renderer over a MessagePort the main process handed to both (MessageChannelMain): the main process is not on
// the data's path. The data stays here (the module fills its 4 MiB corpus itself, as a file read would); only the
// answer crosses.
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const { startWasmGcThreads, detectCapabilities } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/backend/wasmgc/host.js")).href);
const driver = await import(pathToFileURL(path.join(repo, "benchmarks/intrinsics/hash/threaded.mjs")).href);
const module = await WebAssembly.compile(readFileSync(path.join(here, "dist/hash.wasm")), { builtins: ["js-string"], importedStringConstants: "'" });
const pools = new Map();
const pool = async (workers) => {
  if (!pools.has(workers)) pools.set(workers, await startWasmGcThreads(module, { workers, memory: new WebAssembly.Memory(driver.memory) }));
  return pools.get(workers);
};

process.parentPort.on("message", (e) => {
  const port = e.ports?.[0];
  if (!port) return;
  port.on("message", async ({ data }) => {
    try {
      const threads = await pool(data.workers);
      const lines = (await driver.run(threads)).trim().split("\n");
      port.postMessage({ id: data.id, layer: `utility process, ${threads.threads} worker_threads (${threads.environment})`, lines, isolated: detectCapabilities()["cross-origin-isolation"] });
    } catch (err) {
      port.postMessage({ id: data.id, error: String(err?.stack ?? err) });
    }
  });
  port.start();
});
