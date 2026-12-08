// Which browser-gate fixtures exercise the same compiler code (for GATE-SPEED.md's overlap section).
//
//   node gate-overlap.mjs [--lane engine|native|native-any|production] [--chunk 40] [--out overlap.json] [name ...]
//
// Compiles every fixture the lane runs (dev builds, the shared TypeScript host, batch programs of --chunk fixtures as
// gate.mjs makes them) under V8's precise block coverage of the compiler's own JavaScript (packages/compiler/dist), and
// records for each fixture the set of compiler blocks its compile executed. Two fixtures with the same set took the same
// compiler paths; a fixture whose set is inside another's took no path that one does not. Coverage of the compiler says
// nothing about the runtime, the host or the values a fixture checks, so this only lists candidates: a fixture is never
// retired on its coverage alone.
//
// The result: groups of fixtures with identical coverage, and for each fixture the fixtures whose coverage contains its
// own (up to 5, smallest first), with the number of blocks each covers.
import fs from "node:fs";
import path from "node:path";
import { Session } from "node:inspector/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compileOptions, laneSettings, skipReason } from "./gate-check.mjs";
import { fixtureIndex } from "./fixture-dirs.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const laneName = opt("--lane", "engine"), chunk = Number(opt("--chunk", "40")), outFile = opt("--out", null);
const LANES = { engine: { dyn: "engine" }, native: { dyn: "native" }, "native-any": { dyn: "native", nativeAny: true }, production: { production: true } };
const L = laneSettings(LANES[laneName]);
const idx = fixtureIndex();
for (const n of argv) if (!idx.has(n)) { console.error(`gate-overlap: no fixture ${n}`); process.exit(2); }
const names = (argv.length ? argv : [...idx.keys()].sort()).filter((n) => !n.endsWith(".d") && !skipReason(L, fs.readFileSync(idx.get(n), "utf8"), { named: argv.length > 0 }));
const out = path.join(here, ".out", "overlap");
fs.mkdirSync(out, { recursive: true });

process.env.SCRIPTC_SHARE_TS7_HOST = "1";
const dist = pathToFileURL(path.resolve(here, "../../packages/compiler/dist")).href + "/";
const session = new Session();
session.connect();
await session.post("Profiler.enable");
await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
const { compile } = await import("../../packages/compiler/dist/index.js");

/** The compiler blocks executed since the last call (takePreciseCoverage resets the counters). */
async function executedBlocks() {
  const { result } = await session.post("Profiler.takePreciseCoverage");
  const blocks = [];
  for (const script of result) {
    if (!script.url.startsWith(dist)) continue;
    const file = script.url.slice(dist.length);
    for (const fn of script.functions) {
      if (!fn.ranges[0] || fn.ranges[0].count === 0) continue;
      for (const r of fn.ranges) if (r.count > 0) blocks.push(`${file}:${r.startOffset}-${r.endOffset}`);
    }
  }
  return blocks;
}

// Warm-up: module loading and the first compile's one-time work are nobody's coverage.
await compile(idx.get(names[0]), compileOptions(L, { outDir: out, outPath: path.join(out, "warm.wasm"), batch: [idx.get(names[0])], mode: "dev" }));
await executedBlocks();

const ids = new Map(); // block -> small integer
const sets = new Map(); // fixture -> sorted block ids
const started = performance.now();
for (const [i, n] of names.entries()) {
  const file = idx.get(n);
  const src = fs.readFileSync(file, "utf8");
  const start = i - (i % chunk);
  const batch = names.slice(start, start + chunk).map((x) => idx.get(x));
  const extraOptions = JSON.parse(/^\/\/ @options: (.+)$/m.exec(src)?.[1] ?? "{}");
  const world = /^\/\/ @world: dom-only\s*$/m.test(src) ? "dom-only" : undefined;
  // The batch program is made by the first compile of each chunk: that program creation is the chunk's, not the case's.
  if (i === start) { try { await compile(file, compileOptions(L, { outDir: out, outPath: path.join(out, `${n}.wasm`), extraOptions, batch, world, mode: "dev" })); } catch { /* a refusal or a crash: covered below */ } await executedBlocks(); }
  try { await compile(file, compileOptions(L, { outDir: out, outPath: path.join(out, `${n}.wasm`), extraOptions, batch, world, mode: "dev" })); } catch { /* as above */ }
  fs.rmSync(path.join(out, `${n}.wasm`), { force: true });
  const blocks = await executedBlocks();
  sets.set(n, [...new Set(blocks.map((b) => { let id = ids.get(b); if (id === undefined) { id = ids.size; ids.set(b, id); } return id; }))].sort((a, b) => a - b));
  if ((i + 1) % 100 === 0) console.error(`gate-overlap: ${i + 1}/${names.length} (${Math.round((performance.now() - started) / 1000)} s)`);
}
await session.post("Profiler.stopPreciseCoverage");

// Identical sets, and containment (a ⊆ b), by sorted-array merge.
const key = (s) => s.join(",");
const groups = new Map();
for (const [n, s] of sets) { const k = key(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
const identical = [...groups.values()].filter((g) => g.length > 1).map((g) => ({ fixtures: g.sort(), blocks: sets.get(g[0]).length }));
const contains = (big, small) => { let i = 0; for (const x of small) { while (i < big.length && big[i] < x) i++; if (big[i] !== x) return false; } return true; };
const bySize = [...sets].sort((a, b) => a[1].length - b[1].length);
const within = {};
for (const [n, s] of sets) {
  const holders = [];
  for (const [m, t] of bySize) {
    if (m === n || t.length < s.length || key(t) === key(s)) continue;
    if (contains(t, s)) { holders.push({ name: m, blocks: t.length }); if (holders.length === 5) break; }
  }
  if (holders.length) within[n] = { blocks: s.length, in: holders };
}
const result = { lane: laneName, fixtures: sets.size, blocks: ids.size, identical, within, sizes: Object.fromEntries([...sets].map(([n, s]) => [n, s.length])) };
console.log(`gate-overlap: ${sets.size} fixtures, ${ids.size} compiler blocks executed, ${Math.round((performance.now() - started) / 1000)} s`);
console.log(`  identical coverage: ${identical.length} groups (${identical.reduce((a, g) => a + g.fixtures.length, 0)} fixtures)`);
for (const g of identical.slice(0, 30)) console.log(`    ${g.blocks} blocks: ${g.fixtures.join(" ")}`);
console.log(`  coverage inside another fixture's: ${Object.keys(within).length} fixtures`);
if (outFile) fs.writeFileSync(outFile, JSON.stringify(result, null, 1) + "\n");
process.exit(0);
