#!/usr/bin/env node
// The kernel lane's tuning sweep on this machine's GPU: tune.ts compiled once (a browser build), then one headless
// Chromium page per lane configuration, each sweeping kernels, workgroup sizes, modes and sizes (tune.ts says what one
// configuration measures). Pages:
// - `cpu`: the WasmGC CPU lane (kernel host in "cpu" mode), the reference;
// - `gpu`: the GPU lane with the loader's default upload policy (`auto`: writeBuffer straight from bytes WebGPU takes
//   or under 64 KiB, mapped staging buffers for larger resizable module memory), every workgroup size;
// - `gpu write`: every upload by queue.writeBuffer, through a plain staging copy of resizable module memory (the
//   phase-1 path; kernel-host.ts `tuning.upload`);
// - `gpu per-run groups`: a bind group created per run instead of reused (`tuning.bindGroups`);
// - `gpu timestamps`: the compute pass's time on the device per run (`tuning.timestamps`), with Chromium's
//   timestamp quantization off; this page's run times include the query readback, so only its pass times are used
//   (it keeps every run's report; the other pages keep the host's default 10,000 and count uploads from its totals);
// - `cpu heavy` / `gpu heavy`: the integer kernel with 64 rounds instead of 8.
// Before each page the runner waits until the machine is quiet (load and other benchmark processes) and records what
// it saw. Pages are served cross-origin isolated, so performance.now() resolves to a few microseconds.
//
//   node benchmarks/intrinsics/kernel-tuning/run.mjs [--out receipt.json] [--quick] [--pages cpu,gpu,...]
//     [--capabilities views=fixed:1024] [--ns 1000,100000] [--no-wait]
// --capabilities builds tune.ts with those capability modes (views=fixed:N: a fixed memory of N MiB, whose views
// WebGPU takes as they are, so uploads go direct; the memory must hold the largest configuration). --ns replaces the
// swept sizes. Each run's uploads are reported by path (direct, staged, mapped).
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const quick = args.includes("--quick");
const outFile = flag("--out");
const only = flag("--pages")?.split(",");
const capabilities = flag("--capabilities");

const NS = flag("--ns")?.split(",").map(Number) ?? (quick ? [1000, 100000] : [100, 1000, 10000, 30000, 100000, 300000, 1000000, 3000000]);
const common = { budget: quick ? 40 : 150, reps: quick ? 2 : 5, rounds: 8 };
const PAGES = [
  { name: "cpu", kernels: "cpu", p: { ...common, kinds: [0, 1], wgs: [1], modes: [0], ns: NS } },
  { name: "gpu", kernels: "gpu", p: { ...common, kinds: [0, 1], wgs: [0, 1, 2, 3], modes: [0, 1], ns: NS } },
  { name: "gpu write", kernels: "gpu", tuning: { upload: "write" }, p: { ...common, kinds: [0, 1], wgs: [1], modes: [0, 1], ns: NS } },
  { name: "gpu per-run groups", kernels: "gpu", tuning: { bindGroups: "per-run" }, p: { ...common, kinds: [0, 1], wgs: [1], modes: [0, 1], ns: NS } },
  { name: "gpu timestamps", kernels: "gpu", tuning: { timestamps: true }, reportLimit: 200000, args: ["--enable-dawn-features=allow_unsafe_apis", "--disable-dawn-features=timestamp_quantization"],
    p: { ...common, budget: 40, reps: 1, kinds: [0, 1], wgs: [0, 1, 2, 3], modes: [1], ns: NS } },
  { name: "cpu heavy", kernels: "cpu", p: { ...common, rounds: 64, kinds: [0], wgs: [1], modes: [0], ns: NS } },
  { name: "gpu heavy", kernels: "gpu", p: { ...common, rounds: 64, kinds: [0], wgs: [1], modes: [0, 1], ns: NS } },
].filter((pg) => !only || only.includes(pg.name));

/** Load averages and the busiest processes; `busy` names other benchmark or test processes running now. */
function machine() {
  const load = os.loadavg().map((x) => Number(x.toFixed(2)));
  const ps = execSync("ps -Ao pcpu,command -r", { encoding: "utf8" }).split("\n").slice(1, 8).map((l) => l.trim()).filter(Boolean);
  const all = execSync("ps -Ao pid,command", { encoding: "utf8" }).split("\n");
  const mine = new Set([String(process.pid)]);
  const busy = all.filter((l) => /benchmarks\/(3d|intrinsics)\/run\.mjs|gate\.mjs|vitest|sandbox-test|tsc -p|wasm-opt/.test(l) && !mine.has(l.trim().split(/\s+/)[0]) && !l.includes("kernel-tuning"))
    .map((l) => l.trim().slice(0, 160));
  return { load, top: ps.map((l) => l.slice(0, 140)), busy };
}
async function waitQuiet(label) {
  // --no-wait: a functional run (which paths ran, errors); its times are not to be used.
  if (args.includes("--no-wait")) { const m = machine(); return { ...m, waits: 0, seen: [], quiet: m.busy.length === 0 && m.load[0] < 4, noWait: true }; }
  const seen = [];
  for (let tries = 0; ; tries++) {
    const m = machine();
    seen.push({ at: new Date().toISOString(), load: m.load, busy: m.busy });
    if ((m.busy.length === 0 && m.load[0] < 4) || tries >= 120) return { ...m, waits: tries, seen: seen.slice(-3), quiet: m.busy.length === 0 && m.load[0] < 4 };
    if (tries === 0) console.error(`${label}: waiting for a quiet machine (load ${m.load.join(" ")}; ${m.busy.length} other processes)`);
    await new Promise((r) => setTimeout(r, 30000));
  }
}

const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const { runInChromium } = await import(pathToFileURL(path.join(repo, "tests/wgsl-kernels/chromium.mjs")).href);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-tuning-"));
const r = await compile(path.join(here, "tune.ts"), { outputKind: "wasmgc", outDir: work, outPath: path.join(work, "tune.wasm"), release: true, browser: true, dynModel: "native", ...(capabilities ? { capabilities } : {}) });
if (!r.ok) { console.error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")); process.exit(1); }
const sizes = { wasm: fs.statSync(path.join(work, "tune.wasm")).size, wgsl: fs.statSync(path.join(work, "tune.kernels.wgsl")).size, manifest: fs.statSync(path.join(work, "tune.kernels.json")).size };

const receipt = { tool: "benchmarks/intrinsics/kernel-tuning", date: new Date().toISOString(), capabilities: r.artifact.capabilities?.key ?? null, host: { platform: `${os.platform()} ${os.release()}`, cpu: os.cpus()[0]?.model, cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30), node: process.version },
  sizes, pages: [] };
for (const pg of PAGES) {
  const before = await waitQuiet(pg.name);
  const t0 = Date.now();
  const g = await runInChromium({ dir: work, stem: "tune", dist: path.join(repo, "packages/compiler/dist"), kernels: pg.kernels, tuning: pg.tuning ?? null, args: pg.args ?? [],
    extra: "/bench/io-host.mjs", serve: { "/bench/": here }, query: `&p=${encodeURIComponent(JSON.stringify(pg.p))}`, isolated: true, timeout: 3600000, failOnPageError: true, reportLimit: pg.reportLimit ?? 0 }).catch((e) => ({ error: String(e?.message ?? e), console: "", reports: [] }));
  const after = machine();
  if (g.error || g.pageErrors?.length) { console.error(`${pg.name}: ${g.error ?? g.pageErrors.join("; ")}`); }
  const rows = g.console.split("\n").filter((l) => l.startsWith("cfg ")).map((l) => {
    const w = l.split(" "), at = (k) => w[w.indexOf(k) + 1];
    const ms = at("ms").split(",").map(Number).sort((a, b) => a - b);
    return { kernel: at("cfg"), wg: Number(at("wg")), mode: at("mode"), n: Number(at("n")), runs: Number(at("runs")), ms, median: ms[Math.floor(ms.length / 2)], read: Number(at("read")), hash: Number(at("hash")) };
  });
  // Device pass times by configuration, in run order (the reports follow the program's order of runs).
  let passes = null;
  if (pg.tuning?.timestamps) {
    passes = {};
    for (const rep of g.reports ?? []) if (rep.passMs !== undefined) (passes[`${rep.kernel} ${rep.n}`] ??= []).push(rep.passMs);
    for (const k of Object.keys(passes)) { const v = passes[k].sort((a, b) => a - b); passes[k] = { runs: v.length, median: v[Math.floor(v.length / 2)], min: v[0], max: v[v.length - 1] }; }
  }
  const uploads = g.totals?.uploads ?? { direct: 0, staged: 0, mapped: 0 };
  receipt.pages.push({ name: pg.name, uploads, kernels: pg.kernels, tuning: pg.tuning ?? null, args: pg.args ?? [], params: pg.p, chromium: g.chromium, adapter: g.adapter, crossOriginIsolated: true,
    seconds: (Date.now() - t0) / 1000, machineBefore: before, machineAfter: { load: after.load, busy: after.busy }, rows, passes, errors: g.errors ?? [] });
  console.error(`${pg.name}: ${rows.length} configurations in ${((Date.now() - t0) / 1000).toFixed(0)} s (load before ${before.load.join(" ")}, after ${after.load.join(" ")})`);
}
fs.rmSync(work, { recursive: true, force: true });
if (outFile) fs.writeFileSync(outFile, JSON.stringify(receipt, null, 1) + "\n");

// Summary: per-run medians (ms) by n, the CPU lane against the GPU lanes, and the break-even sizes.
const page = (name) => receipt.pages.find((p) => p.name === name);
const cell = (pg, kernel, wg, mode, n) => pg?.rows.find((x) => x.kernel === kernel && (wg === null || x.wg === wg) && x.mode === mode && x.n === n);
const fmt = (row) => (row ? `${row.median.toFixed(3)} (${row.ms[0].toFixed(3)}–${row.ms[row.ms.length - 1].toFixed(3)})` : "");
for (const [kernel, cpuName, gpuName] of [["mix", "cpu", "gpu"], ["step", "cpu", "gpu"], ["mix", "cpu heavy", "gpu heavy"]]) {
  const cpu = page(cpuName), gpu = page(gpuName);
  if (!cpu || !gpu) continue;
  console.log(`\n### ${kernel}${cpuName.includes("heavy") ? " (64 rounds)" : kernel === "mix" ? " (8 rounds)" : ""}: ms per run, median (min–max of ${common.reps})\n`);
  console.log("| n | WasmGC CPU lane | GPU copy (wg 64) | GPU resident (wg 64) |");
  console.log("|---|---|---|---|");
  for (const n of NS) console.log(`| ${n} | ${fmt(cell(cpu, kernel, null, "copy", n))} | ${fmt(cell(gpu, kernel, 64, "copy", n))} | ${fmt(cell(gpu, kernel, 64, "resident", n))} |`);
  for (const mode of ["copy", "resident"]) {
    const be = NS.find((n) => { const c = cell(cpu, kernel, null, "copy", n), g = cell(gpu, kernel, 64, mode, n); return c && g && g.median < c.median; });
    console.log(`\nbreak-even (${mode}): ${be === undefined ? "none in the sweep" : `n = ${be} is the smallest swept size where the GPU lane's median is below the CPU lane's`}`);
  }
}
