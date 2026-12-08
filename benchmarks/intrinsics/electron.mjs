#!/usr/bin/env node
// The intrinsics programs in every layer of an Electron app: which code runs fastest where, and what moving its data
// between layers costs (docs/capabilities.md §2.1).
//
//   node benchmarks/intrinsics/electron.mjs [app ...] [--runs=3] [--layers=<list>] [--counts=1,4] [--no-threads]
//        [--no-ipc] [--show] [--js-flags=<v8 flags>] [--electron=<binary>]
//
// Each app's four single-thread lanes (run.mjs: js = baseline.ts, js+fallback = main.ts, wasmgc-base and wasmgc, the
// two compiled to WasmGC, release) run in each layer:
//   node             this Node (the reference: run.mjs's lanes)
//   electron-node    Electron's own Node, ELECTRON_RUN_AS_NODE=1 (Node 24 on Chromium's V8)
//   main             the main process (one isolate; a fresh module instance per run)
//   utility          a utilityProcess, fresh per run
//   worker_thread    a worker_thread of the main process, fresh per run
//   renderer         a sandboxed renderer's page thread (hidden window unless --show; cross-origin isolated)
//   renderer-worker  a module Worker of that page
// Apps with a threaded program (<app>/threaded.mjs) add `wasmgc threads=shared N` in every layer (startWasmGcThreads:
// worker_threads in the Node realms, module Workers in the renderer and its Worker). Every lane is the median of
// --runs runs: the single-thread lanes of their `time` line, the threaded lanes of the line their threaded.mjs names
// (default `time`), each compared with the node js lane's same line. Every lane's result lines must match the node js
// lane's, or, where results depend on Math: this engine's js lane's (‡), the strict-math library's (†, node
// js+fallback), or the lane's own in every layer (§, a module's in-module math=fast Math). Native lanes are not here:
// they need the LLVM helper (run.mjs).
// Writes receipts/electron/<app>.json and receipts/electron/ipc.json, and prints the tables.
// Electron: --electron, else $ELECTRON, else the `electron` package resolvable from here or through NODE_PATH.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const APPS = ["hash", "qoi", "lz4", "bitset", "physics", "snapshot", "particles", "f16-mesh", "blur"];
const LAYERS = ["node", "electron-node", "main", "utility", "worker_thread", "renderer", "renderer-worker"];
const THREAD_LAYERS = ["node", "electron-node", "main", "utility", "worker_thread", "renderer", "renderer-worker"];
const apps = args.filter((a) => !a.startsWith("--"));
const runs = Number(opt("runs", "3"));
const layers = opt("layers", LAYERS.join(",")).split(",");
const counts = opt("counts", "1,4").split(",").map(Number);
const threads = !args.includes("--no-threads"), ipc = !args.includes("--no-ipc"), show = args.includes("--show");
// V8 flags for every Electron process (Electron's --js-flags) and for electron-node: a lever an app has and a page
// does not.
const jsFlags = opt("js-flags", "");
const electron = opt("electron", process.env.ELECTRON) ?? (() => { try { return createRequire(import.meta.url)("electron"); } catch { return null; } })();
if (typeof electron !== "string" || !fs.existsSync(electron)) { console.error("electron.mjs: no Electron binary (--electron=<binary>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }

const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "intrinsics-electron-"));
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const split = (text) => {
  const lines = (text ?? "").split("\n").filter(Boolean);
  return { results: lines.filter((l) => !l.startsWith("time")), times: Object.fromEntries(lines.filter((l) => l.startsWith("time")).map((l) => { const [k, v] = l.split(" "); return [k, Number(v)]; })) };
};

// Build every program once; each layer runs the same bytes.
const programs = [];   // { app, lane, job, layers, timeKey }
for (const app of apps.length ? apps : APPS) {
  const dir = path.join(here, app);
  fs.mkdirSync(path.join(work, app), { recursive: true });
  const driverFile = path.join(dir, "threaded.mjs");
  const driver = threads && fs.existsSync(driverFile) ? await import(pathToFileURL(driverFile).href) : null;
  const timeKey = driver?.timeKey ?? "time";
  programs.push({ app, lane: "js", job: { kind: "js", file: path.join(dir, "baseline.ts") }, layers, timeKey });
  programs.push({ app, lane: "js+fallback", job: { kind: "js", file: path.join(dir, "main.ts") }, layers, timeKey });
  for (const [lane, src, extra] of [["wasmgc-base", "baseline.ts", {}], ["wasmgc", "main.ts", {}], ...(driver ? [["threads", driver.program, { capabilities: "threads=shared" }]] : [])]) {
    const outPath = path.join(work, app, `${lane}.wasm`);
    const r = await compile(path.join(dir, src), { outputKind: "wasmgc", outDir: path.join(work, app), outPath, release: true, ...extra });
    if (!r.ok) { console.error(`${app} ${lane}: ${r.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ").slice(0, 300)}`); continue; }
    if (lane === "threads") for (const n of counts) programs.push({ app, lane: `wasmgc threads=shared ${n}`, job: { kind: "threads", file: outPath, driver: driverFile, workers: n }, layers: THREAD_LAYERS.filter((l) => layers.includes(l)), timeKey, bytes: fs.statSync(outPath).size });
    else programs.push({ app, lane, job: { kind: "wasm", file: outPath }, layers, timeKey, bytes: fs.statSync(outPath).size });
  }
}

// Jobs, interleaved by run so that drift spreads over every lane.
const results = [];
const nodeJob = (bin, env, job, flags = []) => {
  const entry = path.join(here, "common/electron/node-entry.mjs");
  const j = { ...job, url: pathToFileURL(job.file).href, ...(job.driver ? { driver: pathToFileURL(job.driver).href } : {}) };
  const t0 = performance.now();
  const r = spawnSync(bin, [...flags, entry, `--job=${JSON.stringify(j)}`], { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 1 << 26 });
  const line = r.stdout.split("\n").find((l) => l.startsWith("@@RESULT "));
  return { wallMs: performance.now() - t0, ...(line ? JSON.parse(line.slice(9)) : { error: `exited ${r.status}: ${(r.stderr || r.stdout).slice(-400)}` }) };
};
const inApp = [];
for (let run = 0; run < runs; run++) {
  for (const p of programs) for (const layer of p.layers) {
    const id = `${p.app}|${p.lane}`;
    if (layer === "node") results.push({ id, layer, run, ...nodeJob(process.execPath, {}, p.job) });
    else if (layer === "electron-node") results.push({ id, layer, run, ...nodeJob(electron, { ELECTRON_RUN_AS_NODE: "1" }, p.job, jsFlags ? jsFlags.split(" ") : []) });
    else inApp.push({ id, layer, run, job: p.job });
  }
}
let versions = null, ipcSeries = null;
if (inApp.length || ipc) {
  const specFile = path.join(work, "spec.json"), outFile = path.join(work, "out.json"), userData = path.join(work, "user-data");
  fs.writeFileSync(specFile, JSON.stringify({ work, jobs: inApp, ipc, show, progress: false }));
  const r = spawnSync(electron, [...(jsFlags ? [`--js-flags=${jsFlags}`] : []), path.join(here, "common/electron/main.cjs"), `--spec=${specFile}`, `--out=${outFile}`, `--user-data-dir=${userData}`], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 3 * 3600_000 });
  if (!fs.existsSync(outFile)) { console.error(`electron.mjs: the Electron app wrote no results (exit ${r.status ?? r.signal}): ${(r.stderr || r.stdout).slice(-800)}`); process.exit(1); }
  const out = JSON.parse(fs.readFileSync(outFile, "utf8"));
  versions = out.versions; ipcSeries = out.ipc;
  results.push(...out.results);
}
if (!versions) versions = JSON.parse(spawnSync(electron, ["-p", "JSON.stringify(process.versions)"], { encoding: "utf8", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).stdout);
fs.rmSync(work, { recursive: true, force: true });

// Receipts and tables.
const machine = { platform: `${process.platform}-${process.arch}`, cpus: os.cpus().length, cpu: os.cpus()[0]?.model, node: process.version,
  electron: versions.electron, chrome: versions.chrome, v8: versions.v8, electronNode: versions.node, date: new Date().toISOString(), runs, hidden: !show,
  ...(jsFlags ? { jsFlags } : {}) };
// A run with V8 flags or shown windows is a variant beside the default receipts: receipts/electron/variants/<name>/.
const variant = [show ? "shown" : "", jsFlags.replace(/[^a-z0-9=-]+/gi, "_").replace(/^[_-]+|_+$/g, "")].filter(Boolean).join("+");
const receipts = path.join(here, "receipts", "electron", ...(variant ? ["variants", variant] : []));
fs.mkdirSync(receipts, { recursive: true });
const ms = (v) => (v === undefined ? "" : v >= 100 ? v.toFixed(0) : v.toFixed(1));
const failures = [];
for (const app of [...new Set(programs.map((p) => p.app))]) {
  const mine = programs.filter((p) => p.app === app);
  const timeKey = mine[0].timeKey;
  // The result lines every lane must print: node js's, or (for a program whose js lane calls the engine's Math, which
  // differs between V8 releases: physics) the same lane's on this engine, or the intrinsic library's (node
  // js+fallback), which is the same on every engine. engineResults records where the engines differ.
  const first = (lane, pick) => split(results.find((r) => r.id === `${app}|${lane}` && pick(r.layer) && !r.error)?.stdout).results;
  const electronJs = first("js", (l) => l !== "node");
  // Without the node layer (--layers), this engine's js lane is the reference.
  const hasNode = results.some((r) => r.id === `${app}|js` && r.layer === "node" && !r.error);
  const ref = hasNode ? first("js", (l) => l === "node") : electronJs;
  const library = first("js+fallback", (l) => hasNode ? l === "node" : l !== "node");
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const engineResults = same(ref, electronJs) ? {} : { [`node ${process.version} js`]: ref, [`electron ${versions.electron} js`]: electronJs, "intrinsic library (node js+fallback)": library };
  const lanes = {}, moduleResults = {};
  for (const p of mine) {
    lanes[p.lane] = { ...(p.bytes ? { bytes: p.bytes } : {}), layers: {} };
    for (const layer of p.layers) {
      const rs = results.filter((r) => r.id === `${app}|${p.lane}` && r.layer === layer);
      const errors = rs.filter((r) => r.error);
      if (errors.length) { lanes[p.lane].layers[layer] = { error: errors[0].error.slice(0, 400) }; failures.push(`${app} ${p.lane} ${layer}: ${errors[0].error.split("\n")[0]}`); continue; }
      const parsed = rs.map((r) => split(r.stdout));
      const own = layer === "node" ? ref : electronJs;
      // Or, for a compiled lane, the same lines in every layer: the module's own in-module Math (the backend lowers
      // Math.sin and the rest to fdlibm, math=fast), which is the same on every engine but is neither engine's Math
      // nor the strict-math library's (physics' wasmgc-base).
      const everywhere = p.job.kind !== "js" && results.filter((r) => r.id === `${app}|${p.lane}` && !r.error).every((r) => same(split(r.stdout).results, parsed[0].results));
      const match = parsed.every((x) => same(x.results, ref)) ? true : parsed.every((x) => same(x.results, own)) ? "engine" : parsed.every((x) => same(x.results, library)) ? "library" : everywhere ? "module" : false;
      if (match === "module") moduleResults[p.lane] = parsed[0].results;
      if (!match) failures.push(`${app} ${p.lane} ${layer}: result lines differ from node js, this engine's js, the intrinsic library's and the lane's own in other layers`);
      const key = p.job.kind === "threads" ? timeKey : "time";
      const times = parsed.map((x) => x.times[key]);
      const keys = Object.fromEntries(Object.keys(parsed[0].times).map((k) => [k, median(parsed.map((x) => x.times[k]))]));
      const inst = rs.map((r) => r.instantiateMs).filter((v) => v !== undefined);
      lanes[p.lane].layers[layer] = { key, medianMs: median(times), runs: times, times: keys, match, ...(inst.length ? { instantiateMs: median(inst) } : {}),
        wallMs: median(rs.map((r) => r.wallMs)), ...(rs[0].environment ? { environment: rs[0].environment } : {}) };
    }
  }
  fs.writeFileSync(path.join(receipts, `${app}.json`), JSON.stringify({ app, timeKey, machine, results: ref, ...(Object.keys(engineResults).length ? { engineResults } : {}), ...(Object.keys(moduleResults).length ? { moduleResults } : {}), lanes }, null, 2) + "\n");
  const cols = layers;
  console.log(`\n${app} (median of ${runs}; ms, × node js on the same time line${timeKey === "time" ? "" : `; threaded lanes on ${timeKey}`})\n`);
  console.log(`| Lane | ${cols.join(" | ")} |`);
  console.log(`|---|${cols.map(() => "---").join("|")}|`);
  const refTimes = lanes.js?.layers.node?.times ?? {};
  for (const [lane, l] of Object.entries(lanes)) {
    console.log(`| ${lane} | ${cols.map((c) => { const x = l.layers[c]; if (!x) return ""; if (x.error) return "error"; const base = refTimes[x.key]; return `${ms(x.medianMs)}${base ? ` (${(x.medianMs / base).toFixed(2)}×)` : ""}${x.match === true ? "" : x.match === "engine" ? " ‡" : x.match === "library" ? " †" : x.match === "module" ? " §" : " ≠"}`; }).join(" | ")} |`);
  }
  if (Object.keys(moduleResults).length) console.log(`\n§ the same lines in every layer, from the module's in-module Math (math=fast fdlibm): ${Object.entries(moduleResults).map(([k, v]) => `${k}: ${v[0]}`).join("; ")}`);
  if (Object.keys(engineResults).length) console.log(`\n‡ this engine's own Math results, † the intrinsic library's (the same on every engine): ${Object.entries(engineResults).map(([k, v]) => `${k}: ${v[0]}`).join("; ")}`);
}
if (ipcSeries) {
  fs.writeFileSync(path.join(receipts, "ipc.json"), JSON.stringify({ machine, series: ipcSeries }, null, 2) + "\n");
  const sizes = [...new Set(ipcSeries.flatMap((s) => s.rows.map((r) => r.size)))].filter((s) => s > 0);
  const label = (n) => (n >= 1 << 20 ? `${n >> 20} MiB` : n >= 1024 ? `${n >> 10} KiB` : `${n} B`);
  console.log(`\nBoundaries (round trip, median ms)\n`);
  console.log(`| Boundary | ${sizes.map(label).join(" | ")} |`);
  console.log(`|---|${sizes.map(() => "---").join("|")}|`);
  for (const s of ipcSeries) {
    const any = s.rows.find((r) => r.size === 0);
    console.log(`| ${s.name} | ${sizes.map((n) => { const r = any ?? s.rows.find((x) => x.size === n); return r ? r.medianMs.toFixed(3) : ""; }).join(" | ")} |`);
  }
}
console.log(`\nElectron ${versions.electron} (Chromium ${versions.chrome}, V8 ${versions.v8}, Node ${versions.node}); reference Node ${process.version}; ${machine.cpus} × ${machine.cpu}${show ? "" : "; renderer windows hidden"}`);
if (failures.length) { console.log(`\n${failures.length} problem(s):\n${failures.map((f) => `- ${f}`).join("\n")}`); process.exitCode = 1; }
