// Where a browser-gate fixture's time goes, phase by phase, over a sample of fixtures (for GATE-SPEED.md).
//
//   node gate-phases.mjs [--lane engine|native|production] [--mode dev|release] [--sample N] [--batch chunk|all|own]
//                        [--chunk 40] [--json out.json]
//
// Compiles each sampled fixture as gate.mjs does (one worker, the shared TypeScript host) with SCRIPTC_TIMING=1 and
// sorts the compiler's own phase timings into: TypeScript load (program creation), check (the preflight's diagnostics
// and structure), lowering (to IR, and IR validation), emit (the WasmGC backend), wasm-opt (the backend's optimisation,
// release builds), and the rest of the compile call. Then it times the compiled run (run-wasm.mjs) and the Node run of
// the fixture (the oracle), each a process as the gate spawns it. --batch: the program the compiles share: "chunk"
// (groups of --chunk fixtures, as gate.mjs now does), "all" (every sampled fixture: gate.mjs before), "own" (none).
// The sample is every k-th fixture by name, skipping fixtures the lane skips and compile-time refusals.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { compileOptions, laneSettings, preludeImport, runner, skipReason } from "./gate-check.mjs";
import { fixtureIndex } from "./fixture-dirs.mjs";
import { wasmNodeArgs } from "./node-flags.mjs";

const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); return i < 0 ? d : argv[i + 1]; };
const laneName = opt("--lane", "engine"), mode = opt("--mode", "dev"), sampleN = Number(opt("--sample", "120"));
const batchMode = opt("--batch", "chunk"), chunk = Number(opt("--chunk", "40")), jsonOut = opt("--json", null);
const LANES = { engine: { dyn: "engine" }, native: { dyn: "native" }, "native-any": { dyn: "native", nativeAny: true }, production: { production: true } };
const L = laneSettings({ ...LANES[laneName], full: mode === "release" });
const idx = fixtureIndex();
const eligible = [...idx.keys()].sort().filter((n) => {
  const src = fs.readFileSync(idx.get(n), "utf8");
  return !n.endsWith(".d") && !/^\/\/ @refuse: /m.test(src) && !/^\/\/ @(world|options): /m.test(src) && !skipReason(L, src, { named: false });
});
const step = Math.max(1, Math.floor(eligible.length / sampleN));
const sample = eligible.filter((_, i) => i % step === 0).slice(0, sampleN);
const out = path.join(path.dirname(new URL(import.meta.url).pathname), ".out", "phases");
fs.mkdirSync(out, { recursive: true });

process.env.SCRIPTC_SHARE_TS7_HOST = "1";
process.env.SCRIPTC_TIMING = "1";
const { compile } = await import("../../packages/compiler/dist/index.js");

const PHASES = ["tsLoad", "check", "lower", "emit", "wasmOpt", "otherCompile", "compiledRun", "nodeRun"];
const totals = Object.fromEntries(PHASES.map((p) => [p, 0]));
const rows = [];
const realWrite = process.stderr.write.bind(process.stderr);
let captured = [];
process.stderr.write = (chunkText, ...rest) => {
  const s = String(chunkText);
  if (s.startsWith("scriptc ")) { captured.push(s); return true; }
  return realWrite(chunkText, ...rest);
};
// Warm the process (the first compile pays module loading and JIT warm-up, which a gate worker pays once).
await compile(idx.get(sample[0]), compileOptions(L, { outDir: out, outPath: path.join(out, "warm.wasm"), batch: [idx.get(sample[0])], mode }));
const started = performance.now();
for (const [i, n] of sample.entries()) {
  const file = idx.get(n);
  const batch = batchMode === "own" ? [file] : batchMode === "all" ? sample.map((x) => idx.get(x)) : sample.slice(i - (i % chunk), i - (i % chunk) + chunk).map((x) => idx.get(x));
  const wasm = path.join(out, `${n}.wasm`);
  const src = fs.readFileSync(file, "utf8");
  const extraOptions = JSON.parse(/^\/\/ @options: (.+)$/m.exec(src)?.[1] ?? "{}");
  captured = [];
  const t0 = performance.now();
  let ok = false;
  try { ok = (await compile(file, compileOptions(L, { outDir: out, outPath: wasm, extraOptions, batch, mode }))).ok; } catch { ok = false; }
  const wall = performance.now() - t0;
  const row = { name: n, ok, wall: Math.round(wall), tsLoad: 0, check: 0, lower: 0, emit: 0, wasmOpt: 0 };
  for (const line of captured.join("").split("\n")) {
    const m = /^scriptc (\w+) (\{.*\})$/.exec(line);
    if (!m) continue;
    let j; try { j = JSON.parse(m[2]); } catch { continue; }
    const ms = j.phase_ms ?? 0;
    if (m[1] === "frontend") { if (j.phase === "load") row.tsLoad += ms; else if (j.phase.startsWith("preflight")) row.check += ms; }
    else if (m[1] === "timing") {
      if (j.phase === "lower" || j.phase === "ir-validate") row.lower += ms;
      else if (j.phase === "wasmgc.optimisation") row.wasmOpt += ms;
      else if (j.phase.startsWith("wasmgc.")) row.emit += ms;
    }
  }
  row.otherCompile = Math.max(0, wall - row.tsLoad - row.check - row.lower - row.emit - row.wasmOpt);
  const cwd = path.dirname(file);
  if (ok) {
    let t = performance.now();
    spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, runner, wasm], { cwd, encoding: "utf8", timeout: 20000 });
    row.compiledRun = performance.now() - t;
    t = performance.now();
    spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, file], { cwd, encoding: "utf8", timeout: 20000 });
    row.nodeRun = performance.now() - t;
  } else row.compiledRun = row.nodeRun = 0;
  for (const p of PHASES) totals[p] += row[p];
  rows.push(row);
  fs.rmSync(wasm, { force: true });
}
const elapsed = performance.now() - started;
process.stderr.write = realWrite;
const sum = PHASES.reduce((a, p) => a + totals[p], 0);
console.log(`gate-phases: ${sample.length} fixtures (every ${step}th of ${eligible.length}), lane ${laneName}, ${mode}, batch ${batchMode}${batchMode === "chunk" ? ` of ${chunk}` : ""}; ${Math.round(elapsed / 1000)} s`);
for (const p of PHASES) console.log(`  ${p.padEnd(13)} ${(totals[p] / 1000).toFixed(1).padStart(7)} s  ${(100 * totals[p] / sum).toFixed(1).padStart(5)} %  ${(totals[p] / sample.length).toFixed(0).padStart(6)} ms per fixture`);
const slow = rows.slice().sort((a, b) => b.wall - a.wall).slice(0, 8).map((r) => `${r.name} ${r.wall} ms`);
console.log(`  slowest compiles: ${slow.join(", ")}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ lane: laneName, mode, batchMode, chunk, sample: sample.length, eligible: eligible.length, totals, elapsedMs: Math.round(elapsed), rows }, null, 1) + "\n");
process.exit(0);
