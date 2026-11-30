// Kernel discovery on the 3d scenes: every loop of a WasmGC lane, with whether a WGSL kernel could compute it (the
// compiler's report, backend/wgsl/discover.ts) and how often it runs: its trips per frame and while the scene is built,
// at the mesh counts asked for. Build each lane with the count option first:
//
//   node benchmarks/3d/build-wasm.mjs lite benchmarks/3d/out/lite.discover.wasm --compile-packages --options '{"experimentalKernelDiscovery":"count"}'
//   node benchmarks/3d/discover.mjs --wasm lite=benchmarks/3d/out/lite.discover.wasm --counts 10000 --out <file>.json
//
// A count build calls the page from every loop, so its frame times mean nothing; only the counts are read. The report
// is the build's `<stem>.kernel-discovery.json` beside the module. Each lane prints its loops with trips, busiest first.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const named = (spec) => { const i = spec.indexOf("="); return { name: spec.slice(0, i), file: spec.slice(i + 1) }; };
const meshCounts = opt("counts", "10000").split(",").map(Number);
const warmup = Number(opt("warmup", 5)), frames = Number(opt("frames", 10)), top = Number(opt("top", 25));
const outFile = opt("out", null);
const host = "packages/compiler/dist/backend/wasmgc/host.js";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const hardware = args.includes("--hardware");
const browser = await chromium.launch({ args: hardware ? ["--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] });

const results = [];
for (const { name, file } of all("wasm").map(named)) {
  const reportPath = path.resolve(root, file.replace(/\.wasm$/, "") + ".kernel-discovery.json");
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  if (report.mode !== "count") throw new Error(`${name}: ${file} is not a count build (its report says mode ${report.mode})`);
  for (const n of meshCounts) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // The counters: trips and entries per site, read as snapshots around the timed frames.
    await page.addInitScript(() => {
      const trips = new Float64Array(1 << 16), entries = new Float64Array(1 << 16);
      globalThis.__kernelDiscovery = {
        enter(site, bound, start, inclusive, step) { const t = Math.ceil((Number(bound) - start + (inclusive ? 1 : 0)) / step); if (t > 0) trips[site] += t; entries[site]++; },
        step(site) { trips[site]++; },
        snapshot() { return { trips: Array.from(trips), entries: Array.from(entries) }; },
      };
    });
    await page.goto(`${origin}/benchmarks/3d/page/index.html?lane=wasm&wasm=/${file}&host=/${host}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 })
      .catch((e) => { throw new Error(`${name} never got ready: ${errors.slice(0, 3).join(" | ") || e.message}`); });
    const before = await page.evaluate(() => globalThis.__kernelDiscovery.snapshot());
    await page.evaluate((count) => window.bench.setup(count), n);
    const built = await page.evaluate(() => globalThis.__kernelDiscovery.snapshot());
    await page.evaluate((w) => window.bench.run(w, 0), warmup);
    const start = await page.evaluate(() => globalThis.__kernelDiscovery.snapshot());
    await page.evaluate((f) => window.bench.run(0, f), frames);
    const end = await page.evaluate(() => globalThis.__kernelDiscovery.snapshot());
    await page.close();
    if (errors.length) console.error(`${name} at ${n}: page errors: ${errors.slice(0, 3).join(" | ")}`);
    const loops = report.loops.map((l) => ({
      ...l,
      tripsPerFrame: (end.trips[l.site] - start.trips[l.site]) / frames,
      entriesPerFrame: l.counted === "entry" ? (end.entries[l.site] - start.entries[l.site]) / frames : null,
      setupTrips: built.trips[l.site] - before.trips[l.site],
    }));
    const byTrips = [...loops].sort((a, b) => b.tripsPerFrame - a.tripsPerFrame || b.setupTrips - a.setupTrips);
    const running = loops.filter((l) => l.tripsPerFrame > 0);
    const accepted = loops.filter((l) => l.verdict === "accept");
    const refusedRunning = {};
    for (const l of running) if (l.verdict === "refuse") refusedRunning[l.category] = (refusedRunning[l.category] ?? 0) + l.tripsPerFrame;
    console.log(`\n${name} at ${n} meshes: ${loops.length} loops, ${accepted.length} accepted; ${running.length} run per frame, ${running.filter((l) => l.verdict === "accept").length} of them accepted`);
    console.log(`  trips per frame by refusal: ${Object.entries(refusedRunning).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ")}`);
    for (const l of byTrips.slice(0, top)) {
      if (l.tripsPerFrame === 0 && l.setupTrips === 0) break;
      console.log(`  ${String(Math.round(l.tripsPerFrame)).padStart(9)}/frame ${String(l.setupTrips).padStart(9)} setup  ${l.verdict === "accept" ? `accept ${l.precision}` : `refuse ${l.category}`}  ${l.function} (${l.file}:${l.line})${l.reason ? `: ${l.reason}` : ""}`);
    }
    results.push({ lane: name, file, meshes: n, warmup, frames, loops });
  }
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ schema: "scriptw-3d-kernel-discovery/1", hardware, results }, null, 1) + "\n");
// (closing a hardware-GPU browser can hang; the results are written)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
server.closeAllConnections();
server.close();
process.exit(0);
