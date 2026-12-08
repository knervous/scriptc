// The smallest set of neighbours with which a case behaves differently in a domain program (domain-gate.mjs notes an
// interaction: a case whose frame differs merged but that passes alone). Delta debugging over the neighbours.
//
//   node domain-bisect.mjs --lane engine|native|native-any|production|native-sim [--compile] <case> <neighbour ...>
//
// The domain's order is kept: list the case among its neighbours to keep its place (else it comes last). Each program
// is compiled with its cases' options as domain-gate.mjs compiles a domain (domain-plan.mjs domainOptions).
// A set reproduces when the case's frame in the compiled domain program [neighbours..., case] differs from its own
// Node output (the order of the domain is kept). With --compile, when that program does not compile (a case that
// compiles alone but not beside others). Prints the minimal set and the two outputs, or the compiler's diagnostic.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compileOptions, laneSettings, preludeImport, runner } from "./gate-check.mjs";
import { caseMarkPath, domainOptions, splitFrames, syncCase, writeDomainEntry } from "./domain-plan.mjs";
import { fixtureIndex } from "./fixture-dirs.mjs";
import { wasmNodeArgs } from "./node-flags.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const li = argv.indexOf("--lane");
const laneName = li >= 0 ? argv.splice(li, 2)[1] : "engine";
const ci = argv.indexOf("--compile");
const compileMode = ci >= 0 && !!argv.splice(ci, 1);
const LANES = { engine: { dyn: "engine" }, native: { dyn: "native" }, "native-any": { dyn: "native", nativeAny: true }, production: { production: true }, "native-sim": { nativeSim: true } };
const L = laneSettings(LANES[laneName]);
const [target, ...listed] = argv;
const neighbours = listed.filter((n) => n !== target);
const idx = fixtureIndex();
const file = idx.get(target);
const dir = path.dirname(file);
const domainImport = pathToFileURL(path.join(here, "gate-domain.mjs")).href;
const env = { ...process.env, ...(L.nativeSim ? { SCRIPTC_WASMGC_NATIVE_SIM: "1" } : {}) };
const nodeRun = (args) => spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, "--import", domainImport, ...args], { cwd: dir, encoding: "utf8", env, timeout: 60000 });
const own = nodeRun([file]).stdout;
process.env.SCRIPTC_SHARE_TS7_HOST = "1";
const { compile } = await import("../../packages/compiler/dist/index.js");
const out = path.join(here, ".out", "bisect");
fs.mkdirSync(out, { recursive: true });
const order = new Map((listed.includes(target) ? listed : [...listed, target]).map((n, i) => [n, i]));
let tries = 0;

/** Whether the case differs beside `set`: true, false, or null when the program does not compile or run. */
async function differs(set) {
  const cases = [...set, target].sort((a, b) => order.get(a) - order.get(b));
  const d = { id: `bisect-${process.pid}-${tries++}`, lane: L.laneTag, engine: L.dynModel === "engine", sync: cases.every((n) => syncCase(idx.get(n))), dir, cases };
  const entry = writeDomainEntry(d);
  try {
    const results = [];
    for (const mode of L.modes) {
      const wasm = path.join(out, `${d.id}.${mode}.wasm`);
      const extraOptions = domainOptions(cases.map((n) => fs.readFileSync(idx.get(n), "utf8")));
      const r = await compile(entry, compileOptions(L, { outDir: out, outPath: wasm, extraOptions, batch: [entry], mode }));
      if (!r.ok) return compileMode ? r.diagnostics.map((x) => x.message.split("\n")[0]).join(" | ") || "compile failed" : null;
      if (compileMode) continue;
      const run = spawnSync(process.execPath, [...wasmNodeArgs, "--import", preludeImport, "--import", domainImport, runner, wasm], { cwd: dir, encoding: "utf8", env, timeout: 60000 });
      const got = splitFrames(run.stdout).frames.get(target);
      if (got === undefined) return null;
      results.push(got !== own ? got : null);
    }
    return compileMode ? false : results.find((g) => g !== null) ?? false;
  } finally {
    // The entry, and the marker modules of a synchronous entry (domain-gate.mjs removes its own at the end of a run).
    fs.rmSync(entry, { force: true });
    if (d.sync) for (const n of cases) fs.rmSync(caseMarkPath(dir, n), { force: true });
  }
}

const all = await differs(neighbours);
if (!all) { console.log(`${target} does not ${compileMode ? "fail to compile" : "differ"} beside these ${neighbours.length} neighbours in the ${laneName} lane (${all === null ? "the program does not compile or run" : compileMode ? "it compiles" : "same output"})`); process.exit(1); }
// ddmin over the neighbours.
let set = neighbours.slice(), n = 2;
while (set.length >= 2) {
  const size = Math.ceil(set.length / n);
  const chunks = Array.from({ length: Math.ceil(set.length / size) }, (_, i) => set.slice(i * size, (i + 1) * size));
  let reduced = false;
  for (const c of chunks) if (await differs(c)) { set = c; n = 2; reduced = true; break; }
  if (!reduced) for (const c of chunks) { const rest = set.filter((x) => !c.includes(x)); if (rest.length && await differs(rest)) { set = rest; n = Math.max(n - 1, 2); reduced = true; break; } }
  if (!reduced) { if (n >= set.length) break; n = Math.min(set.length, n * 2); }
}
if (set.length === 1 && await differs([])) set = [];
const got = await differs(set);
console.log(`${target} ${compileMode ? "fails to compile" : "differs"} in the ${laneName} lane beside: ${set.join(" ") || "(nothing: the domain entry alone)"} (${tries} programs)`);
if (compileMode) console.log(`compiler: ${got}`);
else { console.log(`Node:     ${JSON.stringify(own)}`); console.log(`compiled: ${JSON.stringify(got)}`); }
process.exit(0);
