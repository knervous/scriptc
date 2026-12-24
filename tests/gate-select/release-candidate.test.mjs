// scripts/release-candidate.mjs: the steps a caller gives, the empty cache every step runs with, and a step left out is
// never a pass. The suites themselves are not run here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const script = path.join(root, "scripts/release-candidate.mjs");
// The script also takes its Electron and React from ELECTRON and REACT_NODE_MODULES: the caller's are left out.
const candidate = (...args) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
  const r = spawnSync(process.execPath, [script, `--out=${out}`, ...args], { cwd: root, encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1", ELECTRON: undefined, REACT_NODE_MODULES: undefined } });
  const summary = fs.existsSync(path.join(out, "summary.json")) ? JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")) : null;
  return { ...r, out, summary, cleanup: () => fs.rmSync(out, { recursive: true, force: true }) };
};

test("a given step runs in the checkout with an empty cache of the run's own, in the background, and its log is kept", () => {
  const probe = 'test -d "$SCRIPTC_CACHE_DIR" && test -z "$(ls -A "$SCRIPTC_CACHE_DIR")" && test "$SCRIPTC_HOST_BACKGROUND" = 1 && test -n "$SCRIPTC_HOST_PASTEBOARD" && test -f package.json && echo "row recorded"';
  const r = candidate("--only=todometer", `--todometer=${probe}`);
  try {
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const [step] = r.summary.results;
    assert.equal(step.step, "todometer");
    assert.equal(step.ok, true);
    assert.equal(step.detail, "row recorded");
    assert.equal(r.summary.cacheDir, path.join(r.out, "cache"));
    assert.match(fs.readFileSync(step.log, "utf8"), /row recorded/);
    assert.match(r.stdout, /todometer\s+ok/);
  } finally { r.cleanup(); }
});

test("a failed step fails the candidate, with its last line in the summary", () => {
  const r = candidate("--only=release-corpus", "--release-corpus=echo checking; echo 3 new failures against the last release; exit 1");
  try {
    assert.equal(r.status, 1);
    assert.equal(r.summary.results[0].ok, false);
    assert.equal(r.summary.results[0].detail, "3 new failures against the last release");
    assert.match(r.stdout, /release-corpus\s+FAIL/);
  } finally { r.cleanup(); }
});

test("a step without what it needs is not run, says why, and is not a pass", () => {
  const r = candidate("--only=todometer,release-corpus,untyped-page", "--todometer=true");
  try {
    assert.equal(r.status, 1);
    const byName = Object.fromEntries(r.summary.results.map((s) => [s.step, s]));
    assert.equal(byName.todometer.ok, true);
    assert.equal(byName["release-corpus"].ran, false);
    assert.match(byName["release-corpus"].why, /--release-corpus=<command>/);
    assert.equal(byName["untyped-page"].ran, false);
    assert.match(byName["untyped-page"].why, /--electron=<binary>/);
    assert.match(r.stdout, /1 passed, 0 failed, 2 not run/);
  } finally { r.cleanup(); }
});

test("a run folder whose cache is already there does not start", () => {
  const first = candidate("--only=todometer", "--todometer=true");
  try {
    assert.equal(first.status, 0);
    const again = spawnSync(process.execPath, [script, `--out=${first.out}`, "--only=todometer", "--todometer=true"], { cwd: root, encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
    assert.equal(again.status, 2);
    assert.match(again.stderr, /starts empty/);
  } finally { first.cleanup(); }
});

test("an unknown step or argument does not start", () => {
  for (const args of [["--only=gate"], ["--frobnicate"], ["--jobs=0"], ["--electron=/nonexistent/Electron"]]) {
    const r = candidate(...args);
    try {
      assert.equal(r.status, 2, args.join(" "));
      assert.equal(r.summary, null);
    } finally { r.cleanup(); }
  }
});

/** A small repository holding the script, so a worktree of it is quick to make. */
function tinyRepository() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-repo-"));
  fs.mkdirSync(path.join(repo, "scripts"));
  for (const f of ["scripts/release-candidate.mjs", "scripts/node-pin.mjs", ".node-version"]) fs.copyFileSync(path.join(root, f), path.join(repo, f));
  fs.writeFileSync(path.join(repo, "marker.txt"), "committed\n");
  const git = (...a) => spawnSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { encoding: "utf8" });
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "tiny");
  fs.writeFileSync(path.join(repo, "marker.txt"), "changed in the working tree\n");
  return { repo, cleanup: () => { git("worktree", "prune"); fs.rmSync(repo, { recursive: true, force: true }); } };
}

test("--worktree runs the steps in a new worktree of the commit, after the install and the preparation, with the prepared host pack", () => {
  const { repo, cleanup } = tinyRepository();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
  try {
    const probe = 'test "$(cat marker.txt)" = committed && test -f installed && test "$SCRIPTW_HOST_PACK" -ef .shared/pack && echo "in the worktree"';
    const r = spawnSync(process.execPath, [path.join(repo, "scripts/release-candidate.mjs"), `--out=${out}`, "--worktree", "--install=touch installed",
      "--prepare=mkdir -p .shared/pack", "--host-pack=.shared/pack", "--only=todometer", `--todometer=${probe}`], { encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const summary = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8"));
    assert.deepEqual(summary.results.map((s) => [s.step, s.ok]), [["worktree", true], ["install", true], ["prepare", true], ["todometer", true]]);
    assert.equal(summary.results.at(-1).detail, "in the worktree");
    assert.equal(summary.worktree, path.join(out, "checkout"));
    assert.match(r.stdout, /git -C .* worktree remove --force/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); cleanup(); }
});

test("a failed preparation runs no step", () => {
  const r = candidate("--prepare=echo no packs here; exit 3", "--only=todometer,release-corpus", "--todometer=true", "--release-corpus=true");
  try {
    assert.equal(r.status, 1);
    assert.deepEqual(r.summary.results.map((s) => [s.step, s.ran, s.ok ?? null]), [["prepare", true, false], ["todometer", false, null], ["release-corpus", false, null]]);
    assert.match(r.summary.results[1].why, /the setup failed \(prepare\)/);
    assert.equal(r.summary.results[0].detail, "no packs here");
  } finally { r.cleanup(); }
});

test("a host pack that is not there after the preparation runs no step", () => {
  const r = candidate("--host-pack=.no-such-pack", "--only=todometer", "--todometer=true");
  try {
    assert.equal(r.status, 1);
    assert.equal(r.summary.results[0].step, "host-pack");
    assert.match(r.summary.results[0].detail, /no host pack at .*\.no-such-pack/);
    assert.equal(r.summary.results[1].ran, false);
  } finally { r.cleanup(); }
});

/** A PNG of `width` x `height` RGB pixels, dark grey with its first `painted` rows white. */
function png(width, height, painted) {
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(Buffer.from([0, ...Array.from({ length: width }, () => (y < painted ? [255, 255, 255] : [64, 63, 77])).flat()]));
  const chunk = (type, body) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type, "latin1"), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

for (const [painted, want] of [[5, 0], [0, 1]]) {
  test(`todometer-bundle: the app is copied, built with --bundle, started hidden and its capture measured (${painted ? "painted: passes" : "blank: fails"})`,
    { skip: process.platform !== "darwin" && "an .app is a macOS bundle" }, () => {
      const { repo, cleanup } = tinyRepository();
      const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
      const app = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-app-"));
      try {
        fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "fake" }));
        // The checkout's command line, standing in: --bundle writes fake.app, whose executable writes its capture.
        fs.mkdirSync(path.join(repo, "npm/wasmgc/bin"), { recursive: true });
        fs.writeFileSync(path.join(repo, "capture.png"), png(10, 10, painted));
        fs.writeFileSync(path.join(repo, "npm/wasmgc/bin/cli.mjs"), `
          import fs from "node:fs";
          if (process.argv.slice(2).join(" ") !== "project-gen --electron --native --bundle .") process.exit(3);
          const contents = ".scriptw/electron-native/fake.app/Contents";
          fs.mkdirSync(contents + "/MacOS", { recursive: true });
          fs.writeFileSync(contents + "/Info.plist", '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>fake</string></dict></plist>');
          fs.writeFileSync(contents + "/MacOS/fake", "#!/bin/sh\\ntest \\"$SCRIPTC_HOST_BACKGROUND\\" = 1 || exit 4\\ncp '${path.join(repo, "capture.png")}' \\"$SCRIPTC_HOST_CAPTURE\\"\\n");
          fs.chmodSync(contents + "/MacOS/fake", 0o755);
        `);
        const r = spawnSync(process.execPath, [path.join(repo, "scripts/release-candidate.mjs"), `--out=${out}`, "--only=todometer-bundle", `--todometer-app=${app}`, "--build-prefix=env"],
          { encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
        assert.equal(r.status, want, r.stdout + r.stderr);
        const [result] = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).results;
        assert.equal(result.step, "todometer-bundle");
        assert.match(result.detail, painted ? /^fake\.app \(0\.0 MB\) built in \d+ s; ended by itself with 0; its window 50\.0% painted at 12 s/ : /its window 0\.0% painted/);
        assert.equal(fs.existsSync(path.join(app, ".scriptw")), false, "the app's own folder is not built in");
      } finally { fs.rmSync(out, { recursive: true, force: true }); fs.rmSync(app, { recursive: true, force: true }); cleanup(); }
    });
}

for (const [failing, want] of [[false, 0], [true, 1]]) {
  test(`todometer-scenarios: the app built with the test hooks into the run folder, then the scenarios against it (${failing ? "one differs: fails" : "all match: passes"})`,
    { skip: process.platform !== "darwin" && "the scenarios drive a macOS .app" }, () => {
      const { repo, cleanup } = tinyRepository();
      const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
      const app = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-app-"));
      try {
        fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "todometer" }));
        fs.mkdirSync(path.join(repo, "npm/wasmgc/bin"), { recursive: true });
        fs.mkdirSync(path.join(repo, "tests/electron-apps/todometer"), { recursive: true });
        // The checkout's command line, standing in: the build the step asks for writes <out>/todometer.app.
        fs.writeFileSync(path.join(repo, "npm/wasmgc/bin/cli.mjs"), `
          import fs from "node:fs";
          const a = process.argv.slice(2);
          if (a.slice(0, 5).join(" ") !== "project-gen --electron --native --config tests/electron-apps/todometer/test-build.json" || a[5] !== "--out" || a[7] !== ${JSON.stringify(app)}) process.exit(3);
          fs.mkdirSync(a[6] + "/todometer.app/Contents/MacOS", { recursive: true });
        `);
        // The scenario runner, standing in: one line per scenario, exit 1 when one differs.
        fs.writeFileSync(path.join(repo, "tests/electron-apps/todometer/run.mjs"), `
          const a = process.argv.slice(2);
          if (a[0] !== "--app=" + ${JSON.stringify(app)} || !a[1].endsWith("/todometer-scenarios/todometer.app")) process.exit(3);
          console.log("ok   add: an item added");
          console.log(${JSON.stringify(failing ? "FAIL reset: the list reset at midnight" : "ok   reset: the list reset at midnight")});
          process.exit(${failing ? 1 : 0});
        `);
        const r = spawnSync(process.execPath, [path.join(repo, "scripts/release-candidate.mjs"), `--out=${out}`, "--only=todometer-scenarios", `--todometer-scenarios=${app}`, "--build-prefix=env"],
          { encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
        assert.equal(r.status, want, r.stdout + r.stderr);
        const [result] = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).results;
        assert.equal(result.step, "todometer-scenarios");
        assert.match(result.detail, failing ? /^1 of 2 scenarios match Electron \(built in \d+ s\); FAIL reset/ : /^2 of 2 scenarios match Electron \(built in \d+ s\)$/);
      } finally { fs.rmSync(out, { recursive: true, force: true }); fs.rmSync(app, { recursive: true, force: true }); cleanup(); }
    });
}

test("todometer-scenarios needs the checkout's scenarios", () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-app-"));
  fs.writeFileSync(path.join(app, "package.json"), "{}");
  const { repo, cleanup } = tinyRepository();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
  try {
    const r = spawnSync(process.execPath, [path.join(repo, "scripts/release-candidate.mjs"), `--out=${out}`, "--only=todometer-scenarios", `--todometer-scenarios=${app}`],
      { encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
    assert.equal(r.status, 1);
    const [result] = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).results;
    assert.equal(result.ran, false);
    assert.match(result.why, process.platform === "darwin" ? /no tests\/electron-apps\/todometer/ : /macOS/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); fs.rmSync(app, { recursive: true, force: true }); cleanup(); }
});

/** Stand-ins for webgpu-page's Electron pin: CI's workflow naming Electron 44, Electrons 43 and 44 (package.json and a
 * binary), a gate that prints its arguments and writes its summary, and a webgpu-page runner that prints its Electron. */
function electronPinRepository() {
  const t = tinyRepository();
  const w = (rel, text) => { fs.mkdirSync(path.dirname(path.join(t.repo, rel)), { recursive: true }); fs.writeFileSync(path.join(t.repo, rel), text); };
  w(".github/workflows/capabilities.yml", "run: npm install --no-audit electron@44\n");
  for (const v of ["43.3.0", "44.4.3"]) {
    w(`electrons/${v}/package.json`, JSON.stringify({ name: "electron", version: v }));
    w(`electrons/${v}/dist/Electron`, "");
  }
  w("scripts/gate.mjs", `import fs from "node:fs";
console.log("gate args: " + process.argv.slice(2).join(" "));
fs.mkdirSync("tests/.gate-runs/x-full", { recursive: true });
fs.writeFileSync("tests/.gate-runs/x-full/summary.json", JSON.stringify({ results: [{ suite: "browser", ran: true, ok: true, detail: "fine" }] }));
console.log("gate: output in tests/.gate-runs/x-full");
`);
  w("tests/webgpu-page/run.mjs", `console.log("webgpu-page: ok against " + process.argv.find((a) => a.startsWith("--electron=")).split("/").at(-3));\n`);
  const bin = (v) => path.join(t.repo, `electrons/${v}/dist/Electron`);
  const run = (...args) => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-rc-test-"));
    const r = spawnSync(process.execPath, [path.join(t.repo, "scripts/release-candidate.mjs"), `--out=${out}`, "--only=gate-full,webgpu-page", ...args], { encoding: "utf8", env: { ...process.env, SCRIPTW_ANY_NODE: "1" } });
    const summary = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8"));
    const gateLog = fs.readFileSync(path.join(out, "gate-full.log"), "utf8");
    fs.rmSync(out, { recursive: true, force: true });
    return { ...r, summary, gateLog };
  };
  return { ...t, bin, run };
}

test("webgpu-page runs against CI's Electron major: another --electron makes the gate skip it and the step take --webgpu-electron", () => {
  const { bin, run, cleanup } = electronPinRepository();
  try {
    const r = run(`--electron=${bin("43.3.0")}`, `--webgpu-electron=${bin("44.4.3")}`);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.gateLog, /gate args: .*--skip webgpu-page/);
    const step = r.summary.results.find((s) => s.step === "webgpu-page");
    assert.equal(step.ok, true);
    assert.equal(step.detail, "webgpu-page: ok against 44.4.3");
  } finally { cleanup(); }
});

test("without CI's Electron for it, webgpu-page is not run and says which it needs", () => {
  const { bin, run, cleanup } = electronPinRepository();
  try {
    const r = run(`--electron=${bin("43.3.0")}`);
    assert.equal(r.status, 1);
    const step = r.summary.results.find((s) => s.step === "webgpu-page");
    assert.equal(step.ran, false);
    assert.match(step.why, /Electron 43\.3\.0 is not CI's 44: needs --webgpu-electron=<an Electron 44 binary>/);
  } finally { cleanup(); }
});

test("with --electron at CI's major the full gate runs webgpu-page itself, and the step is left out", () => {
  const { bin, run, cleanup } = electronPinRepository();
  try {
    const r = run(`--electron=${bin("44.4.3")}`);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.gateLog, /--skip webgpu-page/);
    assert.deepEqual(r.summary.results.map((s) => s.step), ["gate-full"]);
    assert.match(r.stdout, /webgpu-page: in the full gate/);
  } finally { cleanup(); }
});
