// The shadow lane on the intrinsic-library apps: each app built for the browser with experimentalKernelDiscovery
// "shadow" and run in Chromium on the machine's GPU. Every accepted loop whose output the CPU reads runs beside its
// kernel. Per kernel the driver prints the comparisons and three times, as medians with their spread:
//   - in the program: from the first copy in to the results mapped. A program that does not yield until it ends sees
//     its map callbacks late, and its runs queue behind each other, so this is an upper bound, not a pass's cost;
//   - replayed: the kernel's last run again, one at a time once the program has finished, with the page idle while
//     it waits (the host's replayShadow): the round trip a program waiting on the GPU (JSPI) would see, and the part
//     of it the page spends copying in and encoding before the submit;
//   - the CPU loop's own time.
// These are the numbers a proposal to make such loops wait on the GPU would need. The page is cross-origin isolated
// so performance.now() is fine-grained. A shadow build is a test and bench build: its total time means nothing.
//
//   node benchmarks/intrinsics/shadow.mjs [--apps particles,bitset] [--program main.ts] [--replays 20] [--out <file>.json]
// (Playwright must resolve from here or through NODE_PATH.)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const apps = opt("apps", "particles,bitset,physics,f16-mesh,hash").split(",");
const programs = opt("program", "main.ts,baseline.ts").split(",");
const outFile = opt("out", null);
const replays = Number(opt("replays", "20"));
const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const { runInChromium } = await import(pathToFileURL(path.join(repo, "tests/wgsl-kernels/chromium.mjs")).href);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const spread = (xs) => (xs.length ? `${Math.min(...xs).toFixed(3)}–${Math.max(...xs).toFixed(3)}` : "–");

const results = [];
const loadBefore = os.loadavg();
let chromiumVersion = null, adapter = null;
for (const app of apps) for (const program of programs) {
  const file = path.join(here, app, program);
  if (!fs.existsSync(file)) continue;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shadow-${app}-`)), stem = program.replace(/\.ts$/, "");
  try {
    const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath: path.join(dir, `${stem}.wasm`), release: true, browser: true, dynModel: "native", experimentalKernelDiscovery: "shadow" });
    if (!r.ok) { console.log(`${app}/${program}: does not build for the browser: ${r.diagnostics[0]?.message.slice(0, 160)}`); continue; }
    if (!fs.existsSync(path.join(dir, `${stem}.kernels.json`))) { console.log(`${app}/${program}: no shadow kernel`); continue; }
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, `${stem}.kernels.json`), "utf8"));
    const run = await runInChromium({ dir, stem, dist: path.join(repo, "packages/compiler/dist"), kernels: "gpu", verify: false, timeout: 600000, reportLimit: 100000, replay: replays, isolated: true });
    if (run.error) { console.log(`${app}/${program}: ${run.error}`); continue; }
    chromiumVersion = run.chromium; adapter = run.adapter;
    console.log(`\n${app}/${program}: ${manifest.auto.filter((k) => k.mode === "shadow").length} shadow kernels${run.unavailable.length ? `; unavailable: ${run.unavailable.map(([k, why]) => `${k}: ${why}`).join("; ").slice(0, 300)}` : ""}`);
    const kernels = [];
    for (const k of manifest.auto.filter((x) => x.mode === "shadow")) {
      const runs = run.reports.filter((x) => x.kernel === k.name && x.shadow);
      const cpuOnly = run.reports.filter((x) => x.kernel === k.name && x.lane === "cpu");
      const failed = runs.filter((x) => (x.overTolerance ?? 0) > 0 || (x.folds ?? []).some((f) => !f.ok));
      const gpu = runs.map((x) => x.gpuMs), cpu = runs.map((x) => x.cpuMs);
      const row = { kernel: k.name, function: k.function, line: k.source.line, precision: k.precision, runs: runs.length, onCpu: cpuOnly.length, reasons: [...new Set(cpuOnly.map((x) => x.reason))],
        failed: failed.length, n: runs[0]?.n ?? 0, gpuMs: median(gpu), gpuSpread: spread(gpu), cpuMs: median(cpu), cpuSpread: spread(cpu),
        bytesIn: runs[0]?.bytesIn ?? 0, bytesOut: runs[0]?.bytesOut ?? 0, maxUlps: Math.max(0, ...runs.map((x) => x.maxUlps ?? 0)) };
      const rep = (run.replay ?? []).find((x) => x.kernel === k.name);
      if (rep) Object.assign(row, { replays: rep.ms.length, replayMs: median(rep.ms), replaySpread: spread(rep.ms), submitMs: median(rep.submitMs), submitSpread: spread(rep.submitMs) });
      kernels.push(row);
      if (process.env["SHADOW_DEBUG"] && failed[0]) console.log("  first failure:", JSON.stringify(failed[0]).slice(0, 600));
      console.log(`  ${k.function}:${k.source.line} (${k.precision}) n=${row.n}: ${row.runs} shadow runs, ${row.failed} failed; in the program ${row.gpuMs.toFixed(2)} ms (${row.gpuSpread}); `
        + (rep ? `replayed ${row.replayMs.toFixed(3)} ms (${row.replaySpread}, ${row.replays} runs), of it before the submit ${row.submitMs.toFixed(3)} ms (${row.submitSpread}); ` : "no replay; ")
        + `CPU loop ${row.cpuMs.toFixed(3)} ms (${row.cpuSpread}); ${row.bytesIn} B in, ${row.bytesOut} B back${row.onCpu ? `; ${row.onCpu} runs on the CPU only: ${row.reasons.join(", ").slice(0, 120)}` : ""}`);
    }
    results.push({ app, program, kernels, stdout: run.console });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// The machine's load averages (1, 5, 15 minutes) before and after: a busy machine is a reason to repeat the run.
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ schema: "scriptw-intrinsics-shadow/1", date: new Date().toISOString(), chromium: chromiumVersion, adapter, replays,
  load: { before: loadBefore.map((x) => +x.toFixed(2)), after: os.loadavg().map((x) => +x.toFixed(2)) }, results }, null, 1) + "\n");
