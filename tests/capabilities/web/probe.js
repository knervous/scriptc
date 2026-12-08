// The browser lane (docs/capabilities.md §4.6), the page half of chromium.mjs and electron.mjs: what this engine and
// page offer, then every probe module under every strings mode (lane-core.js), checked as lane.mjs checks it under
// Node. Query: mods=<a.wasm,...>; worker=1 runs the lane again in a module Worker; threads=<app> runs the threads
// probe (out/threads/<app>.wasm through startWasmGcThreads, driven by that intrinsics app's threaded.mjs).
import * as host from "/dist/backend/wasmgc/host.js";
import * as caps from "/dist/backend/wasmgc/capabilities.js";
import { createTaskRing } from "/dist/backend/wasmgc/task-ring.js";
import { laneRows, realm, threadsProbe } from "./lane-core.js";
import { runner, script } from "./ring-script.js";

const query = new URLSearchParams(location.search);
const golden = await (await fetch("/expected.json")).json();
const modules = (query.get("mods") ?? "").split(",").filter(Boolean);
const read = async (file) => new Uint8Array(await (await fetch(`/out/${file}`)).arrayBuffer());
const { engine, rows, failures: laneFailures } = await laneRows({ host, caps, golden, modules, read });
let failures = laneFailures;
// threads=auto: a consumer Worker when the page can share memory, else the owner's thread; the log is the same.
let ring;
try {
  let exited;
  const r = createTaskRing({ threads: "auto", run: runner, slots: 4, payloadBytes: 1024, startConsumer: (buffer, byteOffset, layout) => {
    const worker = new Worker(new URL("./ring-worker.js", import.meta.url), { type: "module" });
    exited = new Promise((resolve) => { worker.onmessage = (e) => { if (e.data === "exited") { worker.terminate(); resolve(); } }; });
    worker.postMessage({ buffer, byteOffset, layout });
  } });
  const log = await script(r);
  if (exited) await exited;
  ring = { threads: r.threads, consumerState: r.consumerState(), log };
} catch (e) { ring = { error: String(e?.message ?? e) }; failures++; }
const result = { userAgent: navigator.userAgent, engine, deployment: host.deploymentCapabilities(), rows, ring, failures };
if (query.has("threads") || query.has("worker")) result.realm = realm(host, caps);
if (query.has("threads")) {
  const app = query.get("threads");
  const driver = await import(`/app/${app}/threaded.mjs`);
  result.threads = await threadsProbe({ host, binary: await read(`threads/${app}.wasm`), driver });
}
if (query.has("worker")) {
  result.worker = await new Promise((resolve) => {
    const w = new Worker(new URL(`./probe-worker.js${location.search}`, import.meta.url), { type: "module" });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ error: `worker: ${e.message ?? "failed to start"}`, failures: 1 }); };
  });
  result.failures += result.worker.failures ?? 1;
}
window.__result = result;
