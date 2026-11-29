// One threaded lane under Node: the app's threads=shared module on N worker_threads plus this thread, through the
// compiler's host loader (startWasmGcThreads), driven by the app's threaded.mjs. Prints what the driver returns.
//   node threads-run.mjs <app dir> <module.wasm> <workers> <compiler dist/backend/wasmgc/host.js URL>
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [dir, wasm, workers, hostUrl] = process.argv.slice(2);
const { startWasmGcThreads } = await import(hostUrl);
const driver = await import(pathToFileURL(path.join(path.resolve(dir), "threaded.mjs")).href);
const threads = await startWasmGcThreads(readFileSync(wasm), { workers: Number(workers), ...(driver.memory ? { memory: new WebAssembly.Memory(driver.memory) } : {}) });
try {
  process.stdout.write(await driver.run(threads));
} finally {
  await threads.terminate();
}
