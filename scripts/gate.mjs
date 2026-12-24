#!/usr/bin/env node
// The gate in one command, at two levels, with one summary.
//
//   node scripts/gate.mjs                quick (daily): the WasmGC browser gate in the engine, native, production and
//                                        native-sim lanes, dev builds only, and the gate's own tests
//   node scripts/gate.mjs --full         full (release): every browser lane in dev and release builds, the compiler's
//                                        unit tests, the native corpus where its packs are built, and the suites that
//                                        need a Mac (run on macOS when --electron is given, otherwise listed as not run,
//                                        with the command that runs them)
//   node scripts/gate.mjs --domain classes,records [--grep REGEX] [fixture ...]
//                                        a slice: the browser suite alone, over these domains (domain-gate.mjs
//                                        --list-domains names them), matches and fixtures, in the level's lanes
//   --lanes a,b         the browser lanes to run instead of the level's
//   --no-cache          read no cached result: every Node run and every compiled run happens (results are still recorded)
//   --jobs N            parallel workers (default: every core); under a GNU make jobserver in MAKEFLAGS (make, cargo, a
//                       machine-wide pool: scripts/jobserver.mjs) the most at once, each worker's task taking a job slot
//   --only a,b          run only these suites; --skip a,b: run all but these (suite names below)
//   --electron=<path>   the Electron binary the Electron suites compare against
//   --react-node-modules=<dir>
//                       a node_modules with react 19.2.4, react-dom 19.2.4 and scheduler 0.27.0 for the React-DOM ladder
//                       (REACT_NODE_MODULES also works); the repository ships no React
//
// Suites, by level:
//   browser         quick + full   tests/wasmgc-browser/domain-gate.mjs: every fixture, each lane's verdicts as gate.mjs
//                                  would give them (cases share domain programs; content-addressed run caches)
//   gate-self       quick + full   node --test on the gate's own judging, cache keys, domain planning and pin rule, and
//                                  release modules that name no folder of the machine that built them, and what a page
//                                  loads importing no Node built-in (page-imports.mjs)
//   cli-default     quick + full   node --test npm/wasmgc/test/cli-default.test.mjs: the command line's default build
//                                  (no --browser) from the checkout, the npm package's samples against Node
//   units           full           vitest run packages/compiler/src
//   corpus          full           vitest run tests/harness/differential.test.ts (the native corpus: needs the LLVM
//                                  helper and the runtime pack for this host, their build:native scripts)
//   untyped-page, webgpu-page, electron-native
//                   full           macOS (webgpu-page and electron-native with --electron=<binary>); elsewhere listed as
//                                  not run, with the command for the Mac
//   react-ladder    full           macOS, with --electron=<binary> and --react-node-modules=<dir>: tests/untyped-page/react.mjs,
//                                  npm React DOM with the typed scheduler, rung by rung against Electron
//   electron-gen    full           with --electron=<binary> (under xvfb-run on Linux)
//
// A jobserver reaches every suite through the environment: the browser suite takes a slot per task; the vitest suites,
// whose runner cannot ask for slots, run with the slots free when they start (at least one), held until they end.
//
// Every suite's output is kept in the run directory (tests/.gate-runs/<time>/), with summary.json. The exit status is 1
// when any suite that ran failed, 2 when the command could not start. A suite that was not run is never a pass: the
// summary says why it did not run.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requirePinnedNode } from "./node-pin.mjs";
import { jobserver } from "./jobserver.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const flag = (f) => { const i = argv.indexOf(f); if (i < 0) return false; argv.splice(i, 1); return true; };
const option = (f) => { const i = argv.findIndex((a) => a === f || a.startsWith(`${f}=`)); if (i < 0) return null; const [a, value] = argv.slice(i, i + 2); argv.splice(i, a.includes("=") ? 1 : 2); return a.includes("=") ? a.slice(f.length + 1) : value ?? null; };
const full = flag("--full"), noCache = flag("--no-cache");
const jobs = Number(option("--jobs") ?? os.availableParallelism());
const only = option("--only")?.split(","), skip = option("--skip")?.split(",") ?? [];
const electron = option("--electron");
const reactModules = option("--react-node-modules") ?? process.env.REACT_NODE_MODULES ?? null;
const domain = option("--domain"), grep = option("--grep"), lanes = option("--lanes");
const fixtures = argv.filter((a) => !a.startsWith("--"));
argv.splice(0, argv.length, ...argv.filter((a) => a.startsWith("--")));
const selection = [...(domain === null ? [] : ["--domain", domain]), ...(grep === null ? [] : ["--grep", grep]), ...fixtures];
if (argv.length) { console.error(`gate: unknown argument${argv.length > 1 ? "s" : ""} ${argv.join(" ")}`); process.exit(2); }
if (!Number.isInteger(jobs) || jobs < 1) { console.error("gate: --jobs must be a positive integer"); process.exit(2); }

// The WasmGC browser gate is measured on arm64 (its expected outputs and timings); elsewhere it runs only when asked to,
// with GATE_ANY_ARCH=1, as tests/wasmgc-browser/gate.mjs requires.
if (process.arch !== "arm64" && process.env.GATE_ANY_ARCH !== "1") {
  console.error(`gate: the browser gate runs on arm64; this machine is ${process.arch}. Set GATE_ANY_ARCH=1 to run it here anyway.`);
  process.exit(2);
}
// The Node .node-version pins, as CI runs it (scripts/node-pin.mjs): another major is refused, another release warned of.
requirePinnedNode("gate");
const level = full ? "full" : "quick", kind = selection.length ? `${level}-slice` : level;
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const runDir = path.join(root, "tests", ".gate-runs", `${stamp}-${kind}`);
fs.mkdirSync(runDir, { recursive: true });
const nodeBin = process.execPath;
const env = { ...process.env };
// A working checkout's private fixtures (a top-level private/ directory, never in a public tree) are gated too.
const privateFixtures = path.join(root, "private", "tests", "wasmgc-browser", "fixtures");
if (env.SCRIPTC_EXTRA_FIXTURES === undefined && fs.existsSync(privateFixtures)) env.SCRIPTC_EXTRA_FIXTURES = privateFixtures;
const exists = (p) => fs.existsSync(path.join(root, p));
const onPath = (bin) => (process.env.PATH ?? "").split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, bin)));
const hostTag = `${process.platform === "win32" ? "win32" : process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : process.platform === "win32" ? "-msvc" : ""}`;

// The browser lanes of each level. Quick runs the engine, native, production and native-sim lanes in dev builds only (the
// production lane's recipe without its strict release build: domain-gate.mjs --dev). native-sim holds the hostHandles fixtures
// alone and takes under a minute; nothing else in the quick level sees a host whose strings and page values are GC objects.
// Full adds the native-any lane and release builds in every lane.
const BROWSER_LANES = lanes ?? (full ? "engine,native,native-any,production,native-sim" : "engine,native,production,native-sim");

/** The suites: what each runs, at which level, and why it cannot run here (null when it can). */
const suites = [
  {
    name: "browser", levels: ["quick", "full"],
    command: [nodeBin, "tests/wasmgc-browser/domain-gate.mjs", ...(selection.length ? selection : ["--all"]), "--lanes", BROWSER_LANES, "--jobs", String(jobs), ...(full ? ["--full"] : ["--dev"]), ...(noCache ? ["--no-cache"] : []), "--summary-json", path.join(runDir, "browser.json")],
    blocked: () => (Number(process.versions.node.split(".")[0]) < 24 ? `Node ${process.version}: the browser gate needs Node 24 or later` : null),
    parse: () => browserSummary(path.join(runDir, "browser.json")),
  },
  {
    name: "gate-self", levels: ["quick", "full"],
    command: [nodeBin, "--test", "--test-reporter=tap", ...["known-defect", "node-flags", "gate-cache", "domain-plan", "domain-hits", "stale-dist", "release-paths", "page-imports"].map((t) => `tests/wasmgc-browser/${t}.test.mjs`), "tests/jobserver/jobserver.test.mjs", "tests/gate-select/gate-select.test.mjs", "tests/gate-select/node-pin.test.mjs", "tests/gate-select/release-candidate.test.mjs", "tests/electron-gen/notes.test.mjs"],
    blocked: () => null,
    parse: (out) => nodeTestSummary(out),
  },
  {
    // The Electron host's method lists against its dispatchers (reads the Rust source; nothing to build).
    name: "host-methods", levels: ["quick", "full"],
    command: [nodeBin, "tests/electron-gen/host-methods.mjs"],
    blocked: () => null,
    parse: (out, code) => ({ ok: code === 0, detail: out.trim().split("\n").slice(-3).join(" | ") }),
  },
  {
    // The command line's default build (`scriptw run` without --browser: a WasmGC module run under Node), which the
    // browser lanes never build: the npm package's samples against Node, with its intrinsic libraries installed.
    name: "cli-default", levels: ["quick", "full"],
    command: [nodeBin, "--test", "--test-reporter=tap", "npm/wasmgc/test/cli-default.test.mjs"],
    blocked: () => (exists("packages/compiler/dist/index.js") ? null : "packages/compiler is not built (pnpm build)"),
    parse: (out) => nodeTestSummary(out),
  },
  {
    name: "units", levels: ["full"],
    command: [nodeBin, "node_modules/vitest/vitest.mjs", "run", "packages/compiler/src", "--reporter=json", `--outputFile=${path.join(runDir, "units.json")}`],
    env: { SCRIPTC_TEST_WORKERS: String(jobs) },
    blocked: () => (exists("node_modules/vitest/vitest.mjs") ? null : "vitest is not installed (pnpm install)"),
    parse: () => vitestSummary(path.join(runDir, "units.json")),
  },
  {
    name: "corpus", levels: ["full"],
    command: [nodeBin, "node_modules/vitest/vitest.mjs", "run", "tests/harness/differential.test.ts", "--reporter=json", `--outputFile=${path.join(runDir, "corpus.json")}`],
    env: { SCRIPTC_TEST_WORKERS: String(jobs) },
    blocked: () => {
      const helper = `packages/llvm-${hostTag}/bin/scriptc-llvm-codegen${process.platform === "win32" ? ".exe" : ""}`;
      const pack = `packages/runtime-${hostTag}`;
      if (!exists(helper)) return `the LLVM helper for this host is not built (${helper}: pnpm --filter @scriptc/llvm-${hostTag} build:native, with LLVM 22)`;
      if (!exists(`${pack}/artifacts`)) return `the runtime pack for this host is not built (${pack}: pnpm --filter @scriptc/runtime-${hostTag} build:native, with Zig 0.16.0)`;
      return null;
    },
    parse: () => vitestSummary(path.join(runDir, "corpus.json")),
  },
  // Suites that need a native window or Electron. `mac`: macOS only so far (the native host's window); `electron`: the
  // Electron binary they compare against (--electron); `xvfb`: on Linux, run under xvfb-run.
  ...[
    { name: "untyped-page", script: "tests/untyped-page/run.mjs", what: "the DOM as untyped JavaScript uses it, on the native page", mac: true, electron: true, prep: "pnpm build && node native/host/scripts/build-electron-host.mjs" },
    { name: "webgpu-page", script: "tests/webgpu-page/run.mjs", what: "WebGPU pixels on the native page against Electron", mac: true, electron: true, prep: "pnpm build && node native/host/scripts/build-electron-host.mjs" },
    { name: "electron-native", script: "tests/electron-gen/run-native.mjs", what: "an Electron app as one native executable", mac: true, electron: true, prep: "pnpm build && node native/host/scripts/build-electron-host.mjs" },
    { name: "electron-gen", script: "tests/electron-gen/run.mjs", what: "an Electron app compiled and run in Electron", mac: false, electron: true, prep: "pnpm build" },
    // npm React DOM and its scheduler come from outside the repository (no lockfile entry ships them).
    { name: "react-ladder", script: "tests/untyped-page/react.mjs", what: "the React-DOM ladder on the native page against Electron", mac: true, electron: true, prep: "pnpm build && node native/host/scripts/build-electron-host.mjs",
      args: [`--node-modules=${reactModules ?? "<dir>"}`], needs: () => (reactModules ? null : "needs --react-node-modules=<dir> (react 19.2.4, react-dom 19.2.4, scheduler 0.27.0) or REACT_NODE_MODULES") },
  ].map(({ name, script, what, mac, electron: needsElectron, prep, args = [], needs = () => null }) => ({
    name, levels: ["full"], what,
    command: [...(!mac && process.platform === "linux" ? ["xvfb-run", "-a"] : []), nodeBin, script, ...(needsElectron ? [`--electron=${electron ?? "<electron binary>"}`] : []), ...args],
    blocked: () => (mac && process.platform !== "darwin" ? `needs macOS (${what}); on the Mac: ${prep} && node ${script}${needsElectron ? " --electron=<electron binary>" : ""}${args.length ? ` ${args.join(" ")}` : ""}`
      : needsElectron && !electron ? `needs --electron=<electron binary> (${what})`
      : needs() ? `${needs()} (${what})`
      : !mac && process.platform === "linux" && !onPath("xvfb-run") ? "needs xvfb-run on Linux" : null),
    parse: (out, code) => ({ ok: code === 0, detail: out.trim().split("\n").slice(-3).join(" | ") }),
  })),
];

const selected = suites.filter((s) => s.levels.includes(level) && (!selection.length || s.name === "browser") && (!only || only.includes(s.name)) && !skip.includes(s.name));
for (const n of [...(only ?? []), ...skip]) if (!suites.some((s) => s.name === n)) { console.error(`gate: unknown suite ${n} (suites: ${suites.map((s) => s.name).join(", ")})`); process.exit(2); }
const slots = jobserver();
console.log(`gate (${kind}): ${selected.map((s) => s.name).join(", ")}; ${jobs} jobs${slots ? ` under the jobserver ${slots.auth}` : ""} on ${os.availableParallelism()} cores (${os.cpus()[0]?.model ?? "unknown cpu"}), Node ${process.version}, ${process.platform}-${process.arch}${noCache ? ", no cache" : ""}`);
console.log(`gate: output in ${path.relative(root, runDir)}`);

const results = [];
const started = performance.now();
for (const s of selected) {
  const why = s.blocked();
  if (why) { results.push({ suite: s.name, ran: false, why }); console.log(`\n── ${s.name}: not run: ${why}`); continue; }
  console.log(`\n── ${s.name}: ${s.command.map((a) => path.isAbsolute(a) && a.startsWith(root) ? path.relative(root, a) : a === nodeBin ? "node" : a).join(" ")}`);
  // Under a jobserver a vitest suite gets the slots free now, up to --jobs (the first is this process's own).
  const lease = [];
  for (let slot; slots && s.env?.SCRIPTC_TEST_WORKERS !== undefined && lease.length < jobs && (slot = slots.tryAcquire()); ) lease.push(slot);
  const suiteEnv = lease.length ? { ...s.env, SCRIPTC_TEST_WORKERS: String(lease.length) } : s.env;
  if (lease.length) console.log(`── ${s.name}: ${lease.length} of ${jobs} workers (the job slots free now)`);
  const t0 = performance.now();
  const { code, out } = await run(s.command, { ...env, ...(suiteEnv ?? {}) }, path.join(runDir, `${s.name}.log`), s.name === "browser");
  for (const slot of lease) slots.release(slot);
  const ms = Math.round(performance.now() - t0);
  let parsed;
  try { parsed = s.parse(out, code); } catch (e) { parsed = { ok: false, detail: `no result to read (${e.message})` }; }
  results.push({ suite: s.name, ran: true, exit: code, ms, ...parsed, ok: parsed.ok && code === 0 });
}
const wallMs = Math.round(performance.now() - started);

// The summary.
console.log(`\n══ gate (${kind}) summary ${"═".repeat(60)}`);
for (const r of results) {
  if (!r.ran) { console.log(`${r.suite.padEnd(16)} NOT RUN  ${r.why}`); continue; }
  console.log(`${r.suite.padEnd(16)} ${r.ok ? "ok  " : "FAIL"}     ${(r.ms / 1000).toFixed(1).padStart(7)} s  ${r.detail ?? ""}`);
  for (const l of r.lines ?? []) console.log(`${"".padEnd(26)}${l}`);
  for (const f of (r.failures ?? []).slice(0, 40)) console.log(`${"".padEnd(26)}FAIL ${f}`);
  if ((r.failures ?? []).length > 40) console.log(`${"".padEnd(26)}... and ${r.failures.length - 40} more (${r.suite}.log)`);
}
const failed = results.filter((r) => r.ran && !r.ok);
console.log(`wall ${(wallMs / 1000).toFixed(1)} s; ${results.filter((r) => r.ran).length} suites ran, ${results.filter((r) => !r.ran).length} not run, ${failed.length} failed`);
fs.writeFileSync(path.join(runDir, "summary.json"), JSON.stringify({ level, ...(selection.length ? { selection } : {}), jobs, jobserver: slots?.auth ?? null, cores: os.availableParallelism(), node: process.version, platform: `${process.platform}-${process.arch}`, noCache, wallMs, results }, null, 2) + "\n");
process.exit(failed.length ? 1 : 0);

/** Runs a command, its output to `log` (and to the console when `echo`), and resolves its exit status and output. */
function run(command, runEnv, log, echo) {
  return new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), { cwd: root, env: runEnv, stdio: ["ignore", "pipe", "pipe"] });
    const file = fs.openSync(log, "w");
    let out = "";
    const take = (d) => { fs.writeSync(file, d); out += d; if (out.length > 4e6) out = out.slice(-2e6); if (echo) process.stdout.write(d); };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (e) => { fs.closeSync(file); resolve({ code: 127, out: String(e) }); });
    child.on("close", (code, signal) => { fs.closeSync(file); resolve({ code: code ?? 128, out: out + (signal ? `\nkilled by ${signal}` : "") }); });
  });
}

function browserSummary(file) {
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  const lines = s.lanes.map((l) => `${l.lane.padEnd(11)} ${l.count.passed} passed, ${l.count.failed} failed, ${l.count.skipped} skipped, ${l.count.knownDefectXfail} xfail, ${l.count.declaredDivergence} divergence, ${l.count.nativeRefused} native refusal; ${l.inDomain} in ${l.domains} domains, ${l.alone + l.sentAlone} alone`);
  lines.push(`phases: oracles ${(s.phases.oracles / 1000).toFixed(1)} s, plan ${(s.phases.plan / 1000).toFixed(1)} s, tasks ${(s.phases.tasks / 1000).toFixed(1)} s; compile ${Math.round(s.work.compileMs / 1000)} s, run ${Math.round(s.work.runMs / 1000)} s summed over workers`);
  lines.push(`caches: ${Object.entries(s.caches).map(([k, v]) => `${k} ${v.hits}/${v.hits + v.misses}`).join(", ")}${s.noCache ? " (reads off)" : ""}`);
  const failures = s.lanes.flatMap((l) => l.failed.map((f) => `${l.lane} ${f.name}: ${f.why}`));
  return { ok: failures.length === 0 && !s.unsuccessful, detail: `${s.lanes.length} lanes, ${s.lanes.reduce((a, l) => a + l.count.total, 0)} verdicts${s.unsuccessful ? `; UNSUCCESSFUL: ${s.unsuccessful}` : ""}`, lines, failures };
}

function nodeTestSummary(out) {
  const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, "m").exec(out)?.[1] ?? 0);
  const failures = [...out.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1]);
  return { ok: n("fail") === 0, detail: `${n("pass")} passed, ${n("fail")} failed`, failures };
}

function vitestSummary(file) {
  const r = JSON.parse(fs.readFileSync(file, "utf8"));
  const failures = [];
  for (const f of r.testResults ?? []) for (const t of f.assertionResults ?? []) if (t.status === "failed") failures.push(`${path.relative(root, f.name)}: ${t.fullName ?? t.title}`);
  for (const f of r.testResults ?? []) if (f.status === "failed" && !(f.assertionResults ?? []).some((t) => t.status === "failed")) failures.push(`${path.relative(root, f.name)}: ${(f.message ?? "failed to run").split("\n")[0]}`);
  return { ok: r.numFailedTests === 0 && r.numFailedTestSuites === 0, detail: `${r.numPassedTests} passed, ${r.numFailedTests} failed, ${r.numPendingTests + (r.numTodoTests ?? 0)} skipped (${r.numTotalTestSuites} files)`, failures };
}
