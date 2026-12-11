#!/usr/bin/env node
// A release candidate in one command: the full gate, both native suites, the native page and the React-DOM ladder
// against Electron as it runs now, and the steps a release adds from outside this script (the example app's build row,
// the native corpus against the last release), each with its log, then one summary.
//
//   node scripts/release-candidate.mjs --electron=<binary> [--worktree[=<ref>]] [--prepare=<command>] [--host-pack=<dir>]
//     [--jobs N] [--out <dir>] [--only a,b | --skip a,b] [--react-node-modules=<dir>] [--todometer=<command>]
//     [--release-corpus=<command>] [--todometer-app=<dir>] [--todometer-scenarios=<dir>] [--build-prefix=<command>]
//     [--webgpu-electron=<binary>]
//     [--install=<command>]
//
// Where it runs. In this checkout, or with --worktree in a new git worktree of <ref> (HEAD by default) made in the run
// folder, so the candidate is exactly what that commit builds: no change in a working tree, no earlier build output. A
// new worktree first gets `pnpm install --frozen-lockfile --prefer-offline` (--install=<command> runs another). Then
// --prepare=<command> runs in the checkout: whatever puts in place what the steps need (the compiler's dist, the LLVM
// helper, the runtime pack, the host: pnpm build and each one's build:native or build script, or a store that has them
// built). --host-pack=<dir> is the host pack the steps link (SCRIPTW_HOST_PACK; a relative path is the checkout's, so a
// pack the preparation links into a new worktree can be named). When a part of this setup fails, no step runs.
//
// Steps, in order (their names for --only and --skip):
//   gate-full        node scripts/gate.mjs --full --no-cache --jobs N --electron=<binary>: every suite of the full gate,
//                    each listed under it in the summary
//   webgpu-page      the full gate's webgpu-page suite, run here on its own when --electron is not the Electron major CI
//                    installs (`electron@<major>` in .github/workflows/capabilities.yml): the gate then skips it, and
//                    this step runs tests/webgpu-page/run.mjs with --webgpu-electron=<binary>, which must be CI's major.
//                    The suite compares pixels at the scale it asks Electron for (offscreen.deviceScaleFactor), and
//                    Electron 43 captures at the screen's scale whatever it is asked, so another major fails it.
//   typed-source     node tests/typed-source/run.mjs --jobs N
//   untyped-js       node tests/untyped-js/run.mjs --jobs N
//   untyped-page     node tests/untyped-page/run.mjs --record --electron=<binary>: Electron, hidden, records the page's
//                    console now, and the native page is compared with that recording
//   react-ladder     node tests/untyped-page/react.mjs --record --electron=<binary> --node-modules=<dir>, the same way;
//                    the node_modules (react, react-dom, scheduler) from --react-node-modules or REACT_NODE_MODULES
//   todometer        --todometer=<command>: a build of examples/electron-todometer's app that records its row (build
//                    times, fences, size), run as given in the checkout
//   todometer-bundle --todometer-app=<dir>: that app (a checkout with its node_modules) copied into the run folder and
//                    built as its README says, `npm/wasmgc/bin/cli.mjs project-gen --electron --native --bundle .`
//                    (--build-prefix=<command> runs the build under a command, such as a machine's admission of whole-app
//                    builds); then the .app's executable started hidden: it passes when the app is still running or
//                    ended cleanly at 15 s and its window, captured at 12 s, is painted (at least 3% of it away from its
//                    background colour). macOS only.
//   todometer-scenarios --todometer-scenarios=<dir>: todometer's scenarios, native against hidden Electron's recordings
//                    (tests/electron-apps/todometer): the app at <dir> (v3.0.3 with its node_modules) built with the
//                    generator's test hooks into the run folder (`npm/wasmgc/bin/cli.mjs project-gen --electron --native
//                    --config tests/electron-apps/todometer/test-build.json --out <run folder>/todometer-scenarios <dir>`,
//                    under --build-prefix=<command>), then `tests/electron-apps/todometer/run.mjs --app=<dir>
//                    --native=<the .app>`; it passes when that exits 0. macOS only.
//   release-corpus   --release-corpus=<command>: the native corpus compared with the last release's known failures, run
//                    as given in the checkout
//
// The two recording steps keep each recording in the run folder, note whether it differs from the committed one, and
// put the committed file back as it was. The gate's own untyped-page suite compares with the committed file.
//
// Every step, and the preparation, runs in the checkout with SCRIPTC_CACHE_DIR set to one new, empty folder in the run
// folder, so nothing compiled before the run is reused, and the gate reads none of its cached results (--no-cache).
// Native programs run in the background (SCRIPTC_HOST_BACKGROUND=1) with a pasteboard of their own
// (SCRIPTC_HOST_PASTEBOARD). Under a GNU make jobserver (scripts/jobserver.mjs) the gate and the suites take job slots
// from it. Everything runs one at a time.
//
// Output: <out>/<step>.log for the setup and each step, <out>/summary.json, and the summary on stdout. <out> is
// tests/.gate-runs/<time>-release-candidate, or with --worktree a new folder in the system's temporary folder (the
// worktree is <out>/checkout, kept for a look afterwards; the summary says how to remove it), unless --out names one.
// The exit status is 0 when every step ran and passed, 1 when one failed or was not run (a step not run is never a
// pass: the summary says why), 2 when the command could not start.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { requirePinnedNode } from "./node-pin.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const option = (f) => { const i = argv.findIndex((a) => a === f || a.startsWith(`${f}=`)); if (i < 0) return null; const [a, value] = argv.slice(i, i + 2); argv.splice(i, a.includes("=") ? 1 : 2); return a.includes("=") ? a.slice(f.length + 1) : value ?? null; };
/** --worktree alone (HEAD) or --worktree=<ref>; null without it. */
const worktreeRef = (() => { const i = argv.findIndex((a) => a === "--worktree" || a.startsWith("--worktree=")); if (i < 0) return null; const [a] = argv.splice(i, 1); return a.includes("=") ? a.slice("--worktree=".length) : "HEAD"; })();
const electron = option("--electron") ?? process.env.ELECTRON ?? null;
const webgpuElectron = option("--webgpu-electron");
const jobs = Number(option("--jobs") ?? os.availableParallelism());
const only = option("--only")?.split(","), skip = option("--skip")?.split(",") ?? [];
const reactModules = option("--react-node-modules") ?? process.env.REACT_NODE_MODULES ?? null;
const commands = { todometer: option("--todometer"), "release-corpus": option("--release-corpus") };
const prepare = option("--prepare"), install = option("--install") ?? "pnpm install --frozen-lockfile --prefer-offline";
const hostPack = option("--host-pack");
const todometerApp = option("--todometer-app"), buildPrefix = option("--build-prefix");
const scenariosApp = option("--todometer-scenarios");
const outOption = option("--out");
if (argv.length) { console.error(`release-candidate: unknown argument${argv.length > 1 ? "s" : ""} ${argv.join(" ")}`); process.exit(2); }
if (!Number.isInteger(jobs) || jobs < 1) { console.error("release-candidate: --jobs must be a positive integer"); process.exit(2); }
for (const dir of [todometerApp, scenariosApp]) if (dir !== null && !fs.existsSync(path.join(dir, "package.json"))) { console.error(`release-candidate: no app at ${dir}`); process.exit(2); }
if (webgpuElectron !== null && !fs.existsSync(webgpuElectron)) { console.error(`release-candidate: no Electron binary at ${webgpuElectron}`); process.exit(2); }
if (electron !== null && !fs.existsSync(electron)) { console.error(`release-candidate: no Electron binary at ${electron}`); process.exit(2); }
requirePinnedNode("release-candidate");

const node = process.execPath;
const page = (script, extra) => [node, script, "--record", `--electron=${electron}`, ...extra];
/** The Electron major CI installs for the Electron suites (`electron@<major>` in its capabilities workflow), or null. */
const ciElectronMajor = () => {
  try { return Number(/\belectron@(\d+)\b/.exec(fs.readFileSync(path.join(checkout, ".github/workflows/capabilities.yml"), "utf8"))?.[1]) || null; } catch { return null; }
};
const major = (binary) => Number(String(electronVersion(binary)).split(".")[0]) || null;
/** Whether the full gate runs webgpu-page itself: with no CI pin to go by, or with --electron at CI's major. */
const gateRunsWebgpu = () => electron === null || ciElectronMajor() === null || major(electron) === ciElectronMajor();
/** The Electron the webgpu-page step compares against: --webgpu-electron, else --electron. */
const webgpuBinary = () => webgpuElectron ?? electron;
const steps = [
  { name: "gate-full", what: "the full gate", parse: gateSummary,
    command: () => [node, "scripts/gate.mjs", "--full", "--no-cache", "--jobs", String(jobs), ...(electron ? [`--electron=${electron}`] : []), ...(gateRunsWebgpu() ? [] : ["--skip", "webgpu-page"])] },
  { name: "webgpu-page", what: "WebGPU pixels on the native page against CI's Electron", command: () => [node, "tests/webgpu-page/run.mjs", `--electron=${webgpuBinary()}`],
    blocked: () => (!fs.existsSync(path.join(checkout, "tests/webgpu-page/run.mjs")) ? "the checkout has no tests/webgpu-page"
      : webgpuBinary() === null ? "needs --webgpu-electron=<binary> (or --electron)"
      : ciElectronMajor() !== null && major(webgpuBinary()) !== ciElectronMajor()
        ? `Electron ${electronVersion(webgpuBinary())} is not CI's ${ciElectronMajor()}: needs --webgpu-electron=<an Electron ${ciElectronMajor()} binary>` : null) },
  { name: "typed-source", what: "typed programs compiled natively", command: [node, "tests/typed-source/run.mjs", "--jobs", String(jobs)] },
  { name: "untyped-js", what: "untyped JavaScript compiled natively", command: [node, "tests/untyped-js/run.mjs", "--jobs", String(jobs)] },
  { name: "untyped-page", what: "the native page against Electron, recorded now", command: page("tests/untyped-page/run.mjs", []), recording: "tests/untyped-page/expected.txt",
    blocked: () => (electron ? null : "needs --electron=<binary>") },
  { name: "react-ladder", what: "the React-DOM ladder against Electron, recorded now", command: page("tests/untyped-page/react.mjs", [`--node-modules=${reactModules}`]), recording: "tests/untyped-page/react-expected.txt",
    blocked: () => (!fs.existsSync(path.join(checkout, "tests/untyped-page/react.mjs")) ? "the checkout has no tests/untyped-page/react.mjs"
      : !electron ? "needs --electron=<binary>" : !reactModules ? "needs --react-node-modules=<dir> (react, react-dom and scheduler)" : null) },
  { name: "todometer", what: "the example app's build row", shell: commands.todometer, blocked: () => (commands.todometer ? null : "no --todometer=<command>") },
  { name: "todometer-bundle", what: "the example app as a .app, started hidden", custom: (log) => bundleSmoke(log),
    blocked: () => (process.platform !== "darwin" ? "an .app is a macOS bundle" : todometerApp === null ? "no --todometer-app=<dir>" : null) },
  { name: "todometer-scenarios", what: "todometer's scenarios, native against Electron's recordings", custom: (log) => scenarioSteps(log),
    blocked: () => (process.platform !== "darwin" ? "the scenarios drive a macOS .app" : scenariosApp === null ? "no --todometer-scenarios=<dir>"
      : !fs.existsSync(path.join(checkout, "tests/electron-apps/todometer/run.mjs")) ? "the checkout has no tests/electron-apps/todometer" : null) },
  { name: "release-corpus", what: "the native corpus against the last release's known failures", shell: commands["release-corpus"],
    blocked: () => (commands["release-corpus"] ? null : "no --release-corpus=<command>") },
];
for (const n of [...(only ?? []), ...skip]) if (!steps.some((s) => s.name === n)) { console.error(`release-candidate: unknown step ${n} (steps: ${steps.map((s) => s.name).join(", ")})`); process.exit(2); }
const selected = steps.filter((s) => (!only || only.includes(s.name)) && !skip.includes(s.name));

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const out = path.resolve(outOption ?? (worktreeRef !== null ? path.join(os.tmpdir(), `scriptw-release-candidate-${stamp}`) : path.join(root, "tests", ".gate-runs", `${stamp}-release-candidate`)));
const cacheDir = path.join(out, "cache");
if (fs.existsSync(cacheDir)) { console.error(`release-candidate: ${cacheDir} exists; name a new --out, so the run's cache starts empty`); process.exit(2); }
fs.mkdirSync(cacheDir, { recursive: true });
/** The tree every step runs in: this checkout, or the new worktree. */
const checkout = worktreeRef !== null ? path.join(out, "checkout") : root;
// The React node_modules reach the gate's own react-ladder suite too (it reads REACT_NODE_MODULES).
const env = { ...process.env, SCRIPTC_CACHE_DIR: cacheDir, SCRIPTC_HOST_BACKGROUND: "1", SCRIPTC_HOST_PASTEBOARD: `scriptw-release-candidate-${process.pid}`,
  ...(reactModules ? { REACT_NODE_MODULES: path.resolve(reactModules) } : {}) };

/** Committed recordings held while a step rewrites them, written back when it ends (or when this process is stopped). */
const held = new Map();
const giveBack = () => { for (const [file, bytes] of held) fs.writeFileSync(file, bytes); held.clear(); };
let current = null;
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { current?.kill(signal); giveBack(); process.exit(130); });

const results = [];
const started = performance.now();

// The setup: the worktree, its install, the preparation, the host pack. A part that fails leaves every step not run.
const setup = [
  ...(worktreeRef === null ? [] : [
    { name: "worktree", what: `a new worktree of ${worktreeRef}`, command: ["git", "-C", root, "worktree", "add", "--detach", checkout, worktreeRef] },
    { name: "install", what: "the workspace's packages", shell: install },
  ]),
  ...(prepare === null ? [] : [{ name: "prepare", what: "what the steps need built", shell: prepare }]),
];
let setupFailed = null;
for (const s of setup) {
  const r = await step(s);
  if (!r.ok) { setupFailed = s.name; break; }
}
if (setupFailed === null && hostPack !== null) {
  const pack = path.resolve(checkout, hostPack);
  if (fs.existsSync(pack)) env.SCRIPTW_HOST_PACK = pack;
  else { setupFailed = "host-pack"; results.push({ step: "host-pack", what: "the host pack the steps link", ran: true, ok: false, ms: 0, detail: `no host pack at ${pack}` }); }
}

const git = (...a) => spawnSync("git", ["-C", checkout, ...a], { encoding: "utf8" }).stdout?.trim() ?? "";
const changed = git("status", "--porcelain", "--untracked-files=no").split("\n").filter(Boolean).length;
const described = `${git("rev-parse", "--short=10", "HEAD") || "unknown commit"}${changed ? `, ${changed} tracked files changed` : ""}${worktreeRef !== null ? ` (a new worktree of ${worktreeRef})` : ""}`;
console.log(`release-candidate: ${selected.map((s) => s.name).join(", ")}; checkout ${described}; Node ${process.version}; ${electron ? `Electron ${electronVersion(electron)}` : "no Electron"}; ${jobs} jobs`);
console.log(`release-candidate: output in ${shown(out)}, with the empty cache ${shown(cacheDir)}`);

for (const s of selected) {
  // With --electron at CI's major the full gate runs webgpu-page itself, and the step has nothing to add.
  if (s.name === "webgpu-page" && selected.some((x) => x.name === "gate-full") && gateRunsWebgpu()) { console.log("── webgpu-page: in the full gate"); continue; }
  const why = setupFailed !== null ? `the setup failed (${setupFailed})` : s.blocked?.() ?? null;
  if (why) { results.push({ step: s.name, what: s.what, ran: false, why }); console.log(`── ${s.name}: not run: ${why}`); continue; }
  const committed = s.recording ? path.join(checkout, s.recording) : null;
  if (committed && fs.existsSync(committed)) held.set(committed, fs.readFileSync(committed));
  await step(s, (parsed) => { if (committed) parsed.recording = compareRecording(s.name, committed); });
  giveBack();
}
const wallMs = Math.round(performance.now() - started);

console.log(`\n══ release candidate summary ${"═".repeat(60)}`);
console.log(`checkout ${described}; Node ${process.version}; ${electron ? `Electron ${electronVersion(electron)}` : "no Electron"}; cache ${shown(cacheDir)}`);
for (const r of results) {
  if (!r.ran) { console.log(`${r.step.padEnd(16)} NOT RUN  ${r.why} (${r.what})`); continue; }
  console.log(`${r.step.padEnd(16)} ${r.ok ? "ok  " : "FAIL"}     ${(r.ms / 1000).toFixed(1).padStart(7)} s  ${r.detail}`);
  for (const l of r.lines ?? []) console.log(`${"".padEnd(26)}${l}`);
  if (r.recording) console.log(`${"".padEnd(26)}${r.recording}`);
  if (r.log) console.log(`${"".padEnd(26)}log ${shown(r.log)}`);
}
const failed = results.filter((r) => r.ran && !r.ok), notRun = results.filter((r) => !r.ran);
console.log(`wall ${(wallMs / 1000).toFixed(1)} s; ${results.length - failed.length - notRun.length} passed, ${failed.length} failed, ${notRun.length} not run`);
if (worktreeRef !== null && fs.existsSync(checkout)) console.log(`the worktree stays at ${checkout}; remove it with: git -C ${root} worktree remove --force ${checkout}`);
fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify({ checkout: described, worktree: worktreeRef !== null ? checkout : null, node: process.version, electron: electron ? electronVersion(electron) : null, jobs, cacheDir, wallMs, results }, null, 2) + "\n");
process.exit(failed.length || notRun.length ? 1 : 0);

/** Runs one setup part or step in the checkout (a worktree's own creation in this one), records its result and says
 * how it went; `then` adds to the result before it is recorded. */
async function step(s, then) {
  const command = s.custom ? null : s.shell ? ["/bin/sh", "-c", s.shell] : typeof s.command === "function" ? s.command() : s.command;
  const log = path.join(out, `${s.name}.log`);
  console.log(`── ${s.name}: ${command ? command.map((a) => (a === node ? "node" : a)).join(" ") : s.what}`);
  const t0 = performance.now();
  const { code, tail, ...extra } = command ? await run(command, log, s.name === "worktree" ? root : checkout) : await s.custom(log);
  const ms = Math.round(performance.now() - t0);
  let parsed = { ok: code === 0, detail: tail, ...extra };
  if (s.parse) try { const p = s.parse(tail, log); parsed = { ...p, ok: code === 0 && p.ok }; } catch (e) { parsed = { ok: false, detail: `no result to read (${e.message})` }; }
  then?.(parsed);
  const result = { step: s.name, what: s.what, ran: true, exit: code, ms, log, ...parsed };
  results.push(result);
  console.log(`── ${s.name}: ${parsed.ok ? "ok" : "FAIL"} in ${(ms / 1000).toFixed(1)} s`);
  return result;
}

/** A path as the summary shows it: from this checkout when it is inside it. */
function shown(p) { const rel = path.relative(root, p); return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel : p; }

/** Runs a command in `cwd`, its output to `log` (added to it with `append`), and resolves its exit status and its last
 * line. With `stopAfterMs`, a command still running then is stopped (SIGTERM) and answers `stopped: true`; with
 * `stopWhen`, so is one whose output matches it. */
function run(command, log, cwd, { append = false, extraEnv = {}, stopAfterMs = 0, stopWhen = null } = {}) {
  return new Promise((resolve) => {
    const child = (current = spawn(command[0], command.slice(1), { cwd, env: { ...env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] }));
    const file = fs.openSync(log, append ? "a" : "w");
    let last = "", stopped = false;
    const timer = stopAfterMs > 0 ? setTimeout(() => { stopped = true; child.kill("SIGTERM"); }, stopAfterMs) : null;
    const take = (d) => {
      fs.writeSync(file, d);
      last = (last + d).slice(-4000);
      if (stopWhen && !stopped && stopWhen.test(last)) { stopped = true; child.kill("SIGTERM"); }
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const end = (code, extra) => { if (timer) clearTimeout(timer); current = null; fs.closeSync(file); resolve({ code, stopped, tail: (last + extra).trim().split("\n").slice(-1)[0] ?? "" }); };
    child.on("error", (e) => end(127, `\n${e.message}`));
    child.on("close", (code, signal) => end(code ?? 128, signal && !stopped ? `\nkilled by ${signal}` : ""));
  });
}

/** The todometer-bundle step: the app copied (an APFS clone) into the run folder, built as a .app with the checkout's
 * command line, its executable started hidden and its window captured. */
async function bundleSmoke(log) {
  const work = path.join(out, "todometer-bundle"), app = path.join(work, "app");
  fs.mkdirSync(work, { recursive: true });
  const copy = spawnSync("/bin/cp", ["-c", "-R", path.resolve(todometerApp), app], { encoding: "utf8" });
  if (copy.status !== 0) return { code: 1, tail: `could not copy the app: ${(copy.stderr ?? "").trim()}` };
  const build = prefixed([node, path.join(checkout, "npm/wasmgc/bin/cli.mjs"), "project-gen", "--electron", "--native", "--bundle", "."]);
  const t0 = performance.now();
  const built = await run(build, log, app);
  const buildMs = Math.round(performance.now() - t0);
  if (built.code !== 0) return { code: built.code, tail: `the bundle build failed: ${built.tail}` };
  const gen = path.join(app, ".scriptw", "electron-native");
  const bundles = fs.existsSync(gen) ? fs.readdirSync(gen).filter((f) => f.endsWith(".app")) : [];
  if (bundles.length !== 1) return { code: 1, tail: `the build wrote ${bundles.length} .app bundles in ${gen}` };
  const bundle = path.join(gen, bundles[0]);
  const name = spawnSync("/usr/bin/plutil", ["-extract", "CFBundleExecutable", "raw", path.join(bundle, "Contents", "Info.plist")], { encoding: "utf8" }).stdout?.trim();
  const executable = path.join(bundle, "Contents", "MacOS", name || path.basename(bundles[0], ".app"));
  if (!fs.existsSync(executable)) return { code: 1, tail: `no executable at ${executable}` };
  const capture = path.join(out, "todometer-bundle.png");
  // A newly signed executable's first start waits for macOS's first look at it (its signature checked, the binary
  // scanned), which at background priority on a busy machine took longer than this step's 12 s: 12-11, no capture; a
  // second start captured at 8 s. The step judges the app, not that first look: one start first, ended as soon as its
  // window opens (or at 120 s), then the timed one.
  fs.appendFileSync(log, `\n── first start (warming the new bundle): ${executable}\n`);
  await run([executable, `--user-data-dir=${path.join(work, "warm-user")}`], log, path.dirname(executable),
    { append: true, stopAfterMs: 120_000, stopWhen: /^scriptc-host window: \d+x\d+ pt/m });
  fs.appendFileSync(log, `\n── started hidden: ${executable}\n`);
  const ran = await run([executable, `--user-data-dir=${path.join(work, "user")}`], log, path.dirname(executable),
    { append: true, stopAfterMs: 15_000, extraEnv: { SCRIPTC_HOST_CAPTURE: capture, SCRIPTC_HOST_INJECT: "capture@12000ms" } });
  const painted = fs.existsSync(capture) ? paintedShare(capture) : null;
  const size = `${(fs.statSync(executable).size / 1048576).toFixed(1)} MB`;
  const ended = ran.stopped ? "still running at 15 s" : `ended by itself with ${ran.code}`;
  const ok = (ran.stopped || ran.code === 0) && painted !== null && painted >= 0.03;
  const seen = painted === null ? "no capture of its window" : `its window ${(100 * painted).toFixed(1)}% painted at 12 s`;
  return { code: ok ? 0 : 1, tail: `${bundles[0]} (${size}) built in ${(buildMs / 1000).toFixed(0)} s; ${ended}; ${seen} (${shown(capture)})`, capture };
}

/** A whole-app build's command under --build-prefix, when one was given. */
function prefixed(command) {
  return buildPrefix ? ["/bin/sh", "-c", `${buildPrefix} "$@"`, "build-prefix", ...command] : command;
}

/** The todometer-scenarios step: the app built with the generator's test hooks into the run folder, then the scenario
 * runner against it. */
async function scenarioSteps(log) {
  const app = path.resolve(scenariosApp), build = path.join(out, "todometer-scenarios");
  const t0 = performance.now();
  const built = await run(prefixed([node, path.join(checkout, "npm/wasmgc/bin/cli.mjs"), "project-gen", "--electron", "--native",
    "--config", "tests/electron-apps/todometer/test-build.json", "--out", build, app]), log, checkout);
  const buildS = Math.round((performance.now() - t0) / 1000);
  if (built.code !== 0) return { code: built.code, tail: `the build failed: ${built.tail}` };
  const bundles = fs.existsSync(build) ? fs.readdirSync(build).filter((f) => f.endsWith(".app")) : [];
  if (bundles.length !== 1) return { code: 1, tail: `the build wrote ${bundles.length} .app bundles in ${build}` };
  const mark = "\n── the scenarios\n";
  fs.appendFileSync(log, mark);
  const ran = await run([node, "tests/electron-apps/todometer/run.mjs", `--app=${app}`, `--native=${path.join(build, bundles[0])}`], log, checkout, { append: true });
  const lines = fs.readFileSync(log, "utf8").split(mark).pop();
  const ok = (lines.match(/^ok /gm) ?? []).length, failed = (lines.match(/^FAIL /gm) ?? []).length;
  return { code: ran.code, tail: `${ok} of ${ok + failed} scenarios match Electron (built in ${buildS} s)${ran.code === 0 ? "" : `; ${ran.tail}`}` };
}

/** The share of a PNG's pixels away from its most common colour (its background) by more than 24 in a channel: 8-bit
 * RGB or RGBA, as the host's capture writes it. */
function paintedShare(file) {
  const data = fs.readFileSync(file);
  let pos = 8, width = 0, height = 0, color = 0;
  const idat = [];
  while (pos < data.length) {
    const length = data.readUInt32BE(pos), type = data.toString("latin1", pos + 4, pos + 8), body = data.subarray(pos + 8, pos + 8 + length);
    if (type === "IHDR") { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]; }
    else if (type === "IDAT") idat.push(body);
    pos += 12 + length;
  }
  const channels = color === 6 ? 4 : 3, stride = width * channels, raw = inflateSync(Buffer.concat(idat));
  const pixels = new Uint32Array(width * height), counts = new Map();
  let previous = Buffer.alloc(stride), current = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const at = y * (stride + 1), filter = raw[at];
    for (let x = 0; x < stride; x++) {
      const v = raw[at + 1 + x], a = x >= channels ? current[x - channels] : 0, b = previous[x], c = x >= channels ? previous[x - channels] : 0;
      const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
      current[x] = (filter === 0 ? v : filter === 1 ? v + a : filter === 2 ? v + b : filter === 3 ? v + ((a + b) >> 1) : v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const k = (current[x * channels] << 16) | (current[x * channels + 1] << 8) | current[x * channels + 2];
      pixels[y * width + x] = k;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    [previous, current] = [current, previous];
  }
  let background = 0, most = -1;
  for (const [k, n] of counts) if (n > most) { most = n; background = k; }
  const far = (k) => Math.max(Math.abs((k >> 16) - (background >> 16)), Math.abs(((k >> 8) & 255) - ((background >> 8) & 255)), Math.abs((k & 255) - (background & 255))) > 24;
  let painted = 0;
  for (const k of pixels) if (far(k)) painted++;
  return pixels.length ? painted / pixels.length : 0;
}

/** The full gate's own summary (the run folder its output names), one line per suite. */
function gateSummary(tail, log) {
  const text = fs.readFileSync(log, "utf8");
  const dir = /^gate: output in (.+)$/m.exec(text)?.[1];
  if (!dir) return { ok: false, detail: tail };
  const s = JSON.parse(fs.readFileSync(path.resolve(checkout, dir, "summary.json"), "utf8"));
  const lines = s.results.map((r) => `${r.suite.padEnd(16)} ${!r.ran ? `NOT RUN  ${r.why}` : `${r.ok ? "ok  " : "FAIL"}     ${r.detail ?? ""}`}`);
  const notRun = s.results.filter((r) => !r.ran).length, failed = s.results.filter((r) => r.ran && !r.ok).length;
  return { ok: notRun === 0 && failed === 0, detail: `${s.results.length - notRun - failed} suites passed, ${failed} failed, ${notRun} not run (${dir})`, lines };
}

/** Keeps a step's fresh recording in the run folder and says how it stands against the committed one. */
function compareRecording(name, committed) {
  if (!fs.existsSync(committed)) return "no recording was written";
  const recorded = path.join(out, `${name}.recorded.txt`);
  fs.copyFileSync(committed, recorded);
  const before = held.get(committed);
  if (before === undefined) return `recorded in ${shown(recorded)}; nothing was committed to compare with`;
  if (before.equals(fs.readFileSync(recorded))) return `Electron's recording matches the committed ${path.basename(committed)}`;
  const diff = path.join(out, `${name}.recorded.diff`), was = path.join(out, `${name}.committed.txt`);
  fs.writeFileSync(was, before);
  fs.writeFileSync(diff, spawnSync("diff", ["-U2", was, recorded], { encoding: "utf8" }).stdout ?? "");
  return `Electron's recording differs from the committed ${path.basename(committed)}: ${shown(diff)}`;
}

/** The version in the electron package's package.json above the binary. */
function electronVersion(binary) {
  for (let dir = path.dirname(binary); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const pkg = path.join(dir, "package.json");
    if (fs.existsSync(pkg)) { const p = JSON.parse(fs.readFileSync(pkg, "utf8")); if (p.name === "electron") return p.version; }
  }
  return "(version unknown)";
}
