// The fixtures in a page (chromium.mjs serves it, with or without cross-origin isolation): each module through
// startWasmGcThreads with module Workers. Reports every fixture's printed lines, or the refusal, through
// window.__result.
import { startWasmGcThreads } from "/dist/backend/wasmgc/host.js";
import { drive, memory, threadedCalls } from "/fixtures/fixtures.mjs";

const run = async () => {
  const query = new URLSearchParams(location.search);
  const workers = Number(query.get("workers") ?? 3), out = {};
  for (const fixture of query.get("fixtures").split(",")) {
    const lines = [];
    const print = (...v) => lines.push(v.join(" "));
    try {
      const t = await startWasmGcThreads(new Uint8Array(await (await fetch(`/out/${fixture}.wasm`)).arrayBuffer()), { workers, memory, log: print });
      try { await drive(fixture, threadedCalls(t), print); } finally { await t.terminate(); }
      out[fixture] = { stdout: lines.map((l) => `${l}\n`).join("") };
    } catch (e) {
      out[fixture] = { refused: String(e?.message ?? e) };
    }
  }
  return { crossOriginIsolated, fixtures: out };
};
run().then((r) => { window.__result = r; }, (e) => { window.__result = { error: String(e?.stack ?? e) }; });
