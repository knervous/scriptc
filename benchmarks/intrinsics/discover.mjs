// Kernel discovery on the intrinsic-library apps: every loop of each app's `baseline.ts` (plain TypeScript) and
// `main.ts` (the same work with the libraries), with whether a WGSL kernel could compute it (backend/wgsl/discover.ts)
// and its trips over one run under Node. Each program is built with experimentalKernelDiscovery "count", so its run
// is a measurement run: its time means nothing.
//
//   node benchmarks/intrinsics/discover.mjs [--apps hash,qoi,...] [--top 12] [--out <file>.json]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { format } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const apps = opt("apps", "hash,qoi,lz4,bitset,physics,snapshot,particles,f16-mesh,blur").split(",");
const top = Number(opt("top", 12)), outFile = opt("out", null);
const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const { instantiateWasmGc } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/backend/wasmgc/host.js")).href);

const results = [];
for (const app of apps) {
  for (const program of ["baseline.ts", "main.ts"]) {
    const file = path.join(here, app, program);
    if (!fs.existsSync(file)) continue;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `discover-${app}-`));
    try {
      const outPath = path.join(dir, "m.wasm");
      const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath, experimentalKernelDiscovery: "count" });
      if (!r.ok) { console.log(`${app}/${program}: does not build: ${r.diagnostics[0]?.message.slice(0, 200)}`); continue; }
      const report = JSON.parse(fs.readFileSync(path.join(dir, "m.kernel-discovery.json"), "utf8"));
      const trips = new Float64Array(report.loops.length + 1), entries = new Float64Array(report.loops.length + 1);
      globalThis.__kernelDiscovery = {
        enter(site, bound, start, inclusive, step) { const t = Math.ceil((Number(bound) - start + (inclusive ? 1 : 0)) / step); if (t > 0) trips[site] += t; entries[site]++; },
        step(site) { trips[site]++; },
      };
      const m = await instantiateWasmGc(fs.readFileSync(outPath), { log: (...v) => void format(...v), error: (...v) => void format(...v) });
      await m.main();
      await new Promise((res) => setTimeout(res, 0));
      while (m.pendingTimers() > 0) await new Promise((res) => setTimeout(res, 2));
      m.stopTimers();
      const loops = report.loops.map((l) => ({ ...l, trips: trips[l.site], entries: l.counted === "entry" ? entries[l.site] : null }));
      const ran = loops.filter((l) => l.trips > 0), total = ran.reduce((s, l) => s + l.trips, 0);
      const acceptedTrips = ran.filter((l) => l.verdict === "accept").reduce((s, l) => s + l.trips, 0);
      console.log(`\n${app}/${program}: ${loops.length} loops, ${loops.filter((l) => l.verdict === "accept").length} accepted; ${ran.length} ran, ${(100 * acceptedTrips / (total || 1)).toFixed(1)}% of trips in accepted loops`);
      for (const l of [...loops].sort((a, b) => b.trips - a.trips).slice(0, top)) {
        if (l.trips === 0) break;
        console.log(`  ${String(l.trips).padStart(10)} trips  ${l.verdict === "accept" ? `accept ${l.precision}` : `refuse ${l.category}`}  ${l.function} (${l.file}:${l.line})${l.reason ? `: ${l.reason}` : ""}`);
      }
      results.push({ app, program, loops });
    } finally {
      delete globalThis.__kernelDiscovery;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ schema: "scriptw-intrinsics-kernel-discovery/1", results }, null, 1) + "\n");
