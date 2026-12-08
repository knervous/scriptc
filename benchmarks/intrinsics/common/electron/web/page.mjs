// run-program.mjs in an Electron renderer (electron.mjs): ?job=<json> on the page's own thread, or with &in=worker in
// a module Worker it starts (worker.mjs). Reports through window.__result.
import * as host from "/dist/backend/wasmgc/host.js";
import { runProgram } from "/bench/run-program.mjs";

const query = new URLSearchParams(location.search);
const job = JSON.parse(query.get("job"));
const read = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const inWorker = () => new Promise((resolve) => {
  const w = new Worker("/worker.mjs", { type: "module" });
  w.onmessage = (e) => { w.terminate(); resolve(e.data); };
  w.onerror = (e) => { w.terminate(); resolve({ error: `worker: ${e.message ?? "failed to start"}` }); };
  w.postMessage(job);
});
(query.get("in") === "worker" ? inWorker() : runProgram(job, { host, read }))
  .then((r) => { window.__result = { ...r, cores: navigator.hardwareConcurrency, crossOriginIsolated }; },
    (e) => { window.__result = { error: String(e?.stack ?? e) }; });
