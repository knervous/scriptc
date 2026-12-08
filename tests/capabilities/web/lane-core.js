// One lane of the capability matrix (docs/capabilities.md §4.6), shared by the browser page (probe.js), its Worker
// (probe-worker.js) and the Electron layers (electron/): every probe module under every strings mode. A module whose
// recorded requirements the engine meets must print exactly its golden output; one it does not meet must be refused,
// naming what is missing. The caller passes the compiler's host and capabilities modules and a reader, so the same
// file runs in a page, a Worker, Node and every Electron process.
export const MODES = ["auto", "engine", "constants", "polyfill"];

async function runOnce(host, bytes, strings) {
  const out = [];
  const push = (...a) => out.push(a.map(String).join(" "));
  const inst = await host.instantiateWasmGc(bytes, { log: push, error: push, strings });
  const log = console.log, error = console.error;
  console.log = push; console.error = push;
  try { await inst.main(); await new Promise((r) => setTimeout(r, 5)); } finally { console.log = log; console.error = error; inst.stopTimers(); }
  return { out: out.join("\n"), fallbacks: inst.capabilities.fallbacks };
}

/** Every module under every strings mode: `{ engine, rows, failures }`. `read(file)` answers a module's bytes. */
export async function laneRows({ host, caps, golden, modules, read }) {
  const engine = caps.detectCapabilities();
  globalThis.sink = (u8) => `len=${u8.length} first=${u8[0]}`;
  const rows = [];
  let failures = 0;
  for (const file of modules) {
    const bytes = await read(file);
    const required = host.requiredCapabilities(bytes);
    for (const strings of MODES) {
      const missing = (required?.requires ?? []).filter((r) => (strings === "engine" || !caps.SOFT_REQUIREMENTS.has(r)) && !engine[r]);
      let verdict;
      try {
        const r = await runOnce(host, bytes, strings);
        verdict = missing.length ? `FAIL: ran, but this engine lacks ${missing.join(", ")}`
          : r.out !== golden[file] ? `FAIL: output differs: ${JSON.stringify(r.out).slice(0, 200)}`
          : `ok${r.fallbacks.length ? ` [${r.fallbacks.join(", ")}]` : ""}`;
      } catch (e) {
        const message = String(e?.message ?? e);
        verdict = missing.length && /this module requires|this host lacks|this engine lacks/.test(message) ? `refused (${missing.join(", ")})` : `FAIL: ${message.slice(0, 200)}`;
      }
      if (verdict.startsWith("FAIL")) failures++;
      rows.push(`${file} ${strings}: ${verdict}`);
    }
  }
  return { engine, rows, failures };
}

/** The realm as the runtime sees it: what it is, what it offers, and which thread pool startWasmGcThreads picks. */
export function realm(host, caps) {
  const g = globalThis;
  const proc = g.process;
  return {
    processType: proc?.type ?? null,
    node: typeof proc?.versions?.node === "string" ? proc.versions.node : null,
    electron: proc?.versions?.electron ?? null,
    v8: proc?.versions?.v8 ?? null,
    crossOriginIsolated: g.crossOriginIsolated ?? null,
    sharedArrayBuffer: typeof g.SharedArrayBuffer === "function",
    worker: typeof g.Worker === "function",
    // WebGPU, the kernel lane's GPU path (docs/intrinsics.md): renderers and their Workers only.
    webgpu: typeof g.navigator?.gpu === "object" && g.navigator.gpu !== null,
    engine: caps.detectCapabilities(),
    deployment: host.deploymentCapabilities(),
  };
}

/** The threads probe: a threads=shared program on `workers` threads through startWasmGcThreads, driven by `driver`
 * (an intrinsics app's threaded.mjs). Answers its result lines without the time, the pool's environment, or the
 * refusal. */
export async function threadsProbe({ host, binary, driver, workers = 2, workerUrl }) {
  try {
    const threads = await host.startWasmGcThreads(binary, { workers, ...(workerUrl ? { workerUrl } : {}), ...(driver.memory ? { memory: new WebAssembly.Memory(driver.memory) } : {}) });
    try {
      const out = await driver.run(threads);
      return { environment: threads.environment, result: out.split("\n").filter((l) => l && !l.startsWith("time")).join("\n") };
    } finally { await threads.terminate(); }
  } catch (e) {
    return { error: String(e?.message ?? e).slice(0, 300) };
  }
}
