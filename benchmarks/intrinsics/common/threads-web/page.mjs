// One threaded lane in a page (threads-browser.mjs serves it cross-origin isolated): the module through
// startWasmGcThreads, which starts module Workers, driven by the app's threaded.mjs. Reports through window.__result.
import { startWasmGcThreads } from "/dist/backend/wasmgc/host.js";
import * as driver from "/app/threaded.mjs";

const run = async () => {
  const query = new URLSearchParams(location.search);
  const module = await WebAssembly.compileStreaming(fetch(`/out/${query.get("module")}`), { builtins: ["js-string"], importedStringConstants: "'" });
  const threads = await startWasmGcThreads(module, { workers: Number(query.get("workers") ?? 4), ...(driver.memory ? { memory: new WebAssembly.Memory(driver.memory) } : {}) });
  try {
    return { stdout: await driver.run(threads), cores: navigator.hardwareConcurrency };
  } finally {
    await threads.terminate();
  }
};
run().then((r) => { window.__result = r; }, (e) => { window.__result = { error: String(e?.stack ?? e) }; });
