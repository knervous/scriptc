#!/usr/bin/env node
// Measures an Electron app against its scriptw native build, from outside and the same way for both, and writes what it
// measured to electron/todometer.json, which the site's build renders as /electron/ (src/electron.mjs). Every number on
// that page comes from this file.
//
//   node npm/wasmgc/site/electron/measure.mjs --electron <Electron .app> --native <native .app> --source <app checkout>
//        [--runs 10] [--idle-runs 3] [--idle-s 30] [--out electron/todometer.json] [--build <native build json>]
//        [--command "<how the native app was built>"]
//
// - Size: each .app's files (bytes and count), its main executable, and the .app zipped as a download would be
//   (`ditto -c -k --keepParent`, the same for both).
// - Launch: --runs launches of each, alternating, after one warm-up launch each that is not counted (the first launch
//   of a new executable includes macOS's one-time check of it). Each starts with an empty user data folder
//   (--user-data-dir, which both builds take). applaunch.swift streams the screen with ScreenCaptureKit and times, from
//   the spawn: the window first on screen, the first frame showing the page (more than 1% of the window's content area
//   away from its background color), and the first frame of the page as it stays.
// - Idle: --idle-runs runs of each, left 15 s to settle, then measured over --idle-s by appidle.swift: physical
//   footprint (Activity Monitor's Memory) summed over every process of the app, CPU time as a percentage of one core,
//   process and thread counts. The last idle run of each takes a picture of its window.
// Windows open on the screen while it runs (a launch is timed by what the screen shows). Close nothing meanwhile.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const electronApp = path.resolve(opt("electron", ""));
const nativeApp = path.resolve(opt("native", ""));
const source = path.resolve(opt("source", ""));
const runs = Number(opt("runs", "10")), idleRuns = Number(opt("idle-runs", "3")), idleS = Number(opt("idle-s", "30"));
const out = path.resolve(opt("out", path.join(here, "todometer.json")));
const buildInfo = opt("build", null);
// The page shows it as the build's command.
const command = opt("command", "scriptw project-gen --electron --native --bundle --small --profile .scriptw/gen .");
for (const [flag, p] of [["--electron", electronApp], ["--native", nativeApp], ["--source", source]])
  if (!fs.existsSync(p)) { console.error(`measure: ${flag} ${p} does not exist`); process.exit(2); }
const say = (m) => process.stderr.write(`measure: ${m}\n`);
const sh = (cmd, a) => execFileSync(cmd, a, { encoding: "utf8" }).trim();

// The two tools, compiled once into a cache beside this file's folder (not committed).
const tools = path.join(os.tmpdir(), "scriptw-electron-measure");
fs.mkdirSync(tools, { recursive: true });
function tool(name) {
  const src = path.join(here, `${name}.swift`), bin = path.join(tools, name);
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(src).mtimeMs) {
    say(`compiling ${name}.swift`);
    // CGWindowListCreateImage (appidle's window picture) is unavailable to a macOS 15 deployment target.
    execFileSync("swiftc", ["-O", "-target", "arm64-apple-macos14.0", src, "-o", bin], { stdio: "inherit" });
  }
  return bin;
}
const applaunch = tool("applaunch"), appidle = tool("appidle");

/** The .app's main executable (Info.plist's CFBundleExecutable). */
const executableOf = (app) => path.join(app, "Contents/MacOS", sh("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleExecutable", path.join(app, "Contents/Info.plist")]));
function sizeOf(app) {
  let bytes = 0, files = 0;
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (e.isFile()) { bytes += fs.statSync(p).size; files++; }
  } };
  walk(app);
  const zip = path.join(tools, `${path.basename(path.dirname(app))}-${path.basename(app)}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync("ditto", ["-c", "-k", "--keepParent", app, zip]);
  return { bytes, files, executable_bytes: fs.statSync(executableOf(app)).size, zip_bytes: fs.statSync(zip).size };
}

/** A run whose app window was covered at its end: the screen showed another app, so the run is discarded and taken again
 * (`discarded` in the record counts them; three in a row stop the measurement). */
class CoveredError extends Error {}
const discarded = { launch: 0, idle: 0 };
function untilFront(kind, run) {
  for (let attempt = 1; ; attempt++) {
    try { return run(); } catch (e) {
      if (!(e instanceof CoveredError) || attempt >= 3) throw e;
      discarded[kind]++;
      say(`discarded a ${kind} run: ${e.message}; taking it again`);
    }
  }
}

function launchOnce(app) {
  const user = fs.mkdtempSync(path.join(tools, "user-"));
  try {
    const r = spawnSync(applaunch, [executableOf(app), `--user-data-dir=${user}`, "--settle-s", "4"], { encoding: "utf8", timeout: 60_000 });
    const line = r.stdout.trim().split("\n").filter((l) => l.startsWith("{")).at(-1);
    if (!line) throw new Error(`applaunch printed no result for ${app}: ${r.stderr.slice(-400)}`);
    const { window_ms, content_ms, settled_ms, moves, front } = JSON.parse(line);
    // A covered window: the screen showed another app, so the times are not this app's.
    if (front === false) throw new CoveredError(`${app}: its window was not in front at the end of a launch run (another app covered it)`);
    return { window_ms, content_ms, settled_ms, moved: (moves ?? []).length > 0 };
  } finally { fs.rmSync(user, { recursive: true, force: true }); }
}
function idleOnce(app, shot) {
  const user = fs.mkdtempSync(path.join(tools, "user-"));
  try {
    const r = spawnSync(appidle, [executableOf(app), `--user-data-dir=${user}`, "--wait-s", "15", "--idle-s", String(idleS), ...(shot ? ["--shot", shot] : [])],
      { encoding: "utf8", timeout: (idleS + 60) * 1000 });
    const line = r.stdout.trim().split("\n").filter((l) => l.startsWith("{")).at(-1);
    if (!line) throw new Error(`appidle printed no result for ${app}: ${r.stderr.slice(-400)}`);
    const { front, ...result } = JSON.parse(line);
    // A covered window draws nothing (the native host composes offscreen), so its memory and CPU are not the app's at rest.
    if (front === false) throw new CoveredError(`${app}: its window was not in front at the end of an idle run (another app covered it)`);
    return result;
  } finally { fs.rmSync(user, { recursive: true, force: true }); }
}

const plist = (file, key) => { try { return sh("/usr/libexec/PlistBuddy", ["-c", `Print :${key}`, file]); } catch { return null; } };
const electronVersion = plist(path.join(electronApp, "Contents/Frameworks/Electron Framework.framework/Resources/Info.plist"), "CFBundleVersion");
const pkg = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8"));
const scriptw = JSON.parse(fs.readFileSync(path.join(here, "../../package.json"), "utf8")).version;
const machine = {
  model: sh("sysctl", ["-n", "hw.model"]),
  chip: sh("sysctl", ["-n", "machdep.cpu.brand_string"]),
  cores: Number(sh("sysctl", ["-n", "hw.ncpu"])),
  memory_gb: Math.round(Number(sh("sysctl", ["-n", "hw.memsize"])) / 2 ** 30),
  macos: sh("sw_vers", ["-productVersion"]),
  load_before: os.loadavg().map((v) => Math.round(v * 100) / 100),
};

say("sizes");
const size = { electron: sizeOf(electronApp), native: sizeOf(nativeApp) };
say("warm-up launches");
untilFront("launch", () => launchOnce(electronApp)); untilFront("launch", () => launchOnce(nativeApp));
const launch = { electron: [], native: [] };
for (let i = 0; i < runs; i++) {
  for (const [side, app] of i % 2 === 0 ? [["electron", electronApp], ["native", nativeApp]] : [["native", nativeApp], ["electron", electronApp]]) {
    const r = untilFront("launch", () => launchOnce(app));
    launch[side].push(r);
    say(`launch ${i + 1}/${runs} ${side}: window ${r.window_ms?.toFixed(0)} ms, page ${r.content_ms?.toFixed(0)} ms, settled ${r.settled_ms?.toFixed(0)} ms`);
  }
}
const idle = { electron: [], native: [] };
const shots = {};
for (let i = 0; i < idleRuns; i++) {
  for (const [side, app] of [["electron", electronApp], ["native", nativeApp]]) {
    const shot = i === idleRuns - 1 ? path.join(path.dirname(out), `todometer-${side}.png`) : null;
    const r = untilFront("idle", () => idleOnce(app, shot));
    idle[side].push(r);
    if (shot && fs.existsSync(shot)) shots[side] = path.basename(shot);
    say(`idle ${i + 1}/${idleRuns} ${side}: ${r.footprint_mb} MB in ${r.processes} processes, ${r.cpu_percent}% CPU`);
  }
}

const record = {
  recorded: new Date().toISOString().slice(0, 10),
  machine,
  app: { name: pkg.name, version: pkg.version, commit: sh("git", ["-C", source, "rev-parse", "--short=7", "HEAD"]), repository: "https://github.com/cassidoo/todometer", license: pkg.license ?? "MIT" },
  electron: { version: electronVersion, packaging: "electron-builder --mac dir --arm64", ...size.electron },
  native: { scriptw, command, ...size.native, ...(buildInfo ? JSON.parse(fs.readFileSync(buildInfo, "utf8")) : {}) },
  launch: { runs, ...launch },
  idle: { runs: idleRuns, seconds: idleS, ...idle },
  shots,
  discarded,
  load_after: os.loadavg().map((v) => Math.round(v * 100) / 100),
};
fs.writeFileSync(out, JSON.stringify(record, null, 1) + "\n");
say(`wrote ${out}`);
