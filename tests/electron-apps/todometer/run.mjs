// todometer's features, native against Electron: each scenario sets up the app's user data, drives the native build
// (SCRIPTC_HOST_INJECT, its page dumped at the end) and compares what it shows and keeps with what Electron did for the
// same steps (expected/<scenario>.json, recorded with --record from a hidden Electron run of the same checkout). Nothing
// reaches the screen, the clipboard or the notification center: the native build runs in the background with its test
// hooks (notifications, the shell and dialogs answered and printed, a private pasteboard), and Electron runs offscreen
// through hidden-electron.cjs with the same answers.
//
// usage: node tests/electron-apps/todometer/run.mjs --app=<todometer checkout> --native=<build> [--record] [--only=a,b]
//   --app      todometer's checkout (release v3.0.3); --record also needs its Electron build (dist/, `npm run build`) and
//              its electron package
//   --native   the native build with the generator's test hooks, as test-build.json asks for one:
//                node npm/wasmgc/bin/cli.mjs project-gen --electron --native \
//                  --config tests/electron-apps/todometer/test-build.json --out <dir> <todometer checkout>
//              then --native=<dir>/todometer.app (or its executable)
//   --record   write expected/ from Electron instead of checking the native build
//   --only     these scenarios only
// Prints one line per scenario (ok / FAIL with what differed) and exits 1 when any failed. Drag and drop is checked
// by untyped-page's animations and intersections cases, not here (a hidden Electron run's synthetic drag moves nothing).
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { electronSteps, nativeSteps, scenarios } from "./scenarios.mjs";

const here = import.meta.dirname;
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const record = process.argv.includes("--record");
const app = arg("app") && resolve(arg("app"));
const only = arg("only")?.split(",");
if (!app || !existsSync(join(app, "package.json"))) { console.error("todometer scenarios: --app=<todometer checkout> is needed"); process.exit(2); }
const executable = (() => {
  if (record) return null;
  const n = arg("native") && resolve(arg("native"));
  if (!n || !existsSync(n)) { console.error("todometer scenarios: --native=<the native build> is needed"); process.exit(2); }
  if (!n.endsWith(".app")) return n;
  const dir = join(n, "Contents", "MacOS");
  return join(dir, readdirSync(dir)[0]);
})();
const electron = record ? createRequire(join(app, "package.json"))("electron") : null;
const work = mkdtempSync(join(tmpdir(), "scriptw-todometer-scenarios-"));

/** The user data a scenario starts from: config.json, a database seeded with items, vault folders. */
function setUp(s, dir) {
  const ud = join(dir, "user-data");
  mkdirSync(ud, { recursive: true });
  if (s.config) writeFileSync(join(ud, "config.json"), JSON.stringify(s.config));
  if (s.seed) seed(join(ud, "todometer.db"), s.seed);
  for (const [name, items] of Object.entries(s.vaults ?? {})) {
    mkdirSync(join(dir, name), { recursive: true });
    if (items) seed(join(dir, name, "todometer.db"), items);
  }
  return ud;
}

/** A database as todometer writes one (src/main/db.js), with these items and today's date. */
function seed(file, items) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, text TEXT NOT NULL CHECK(length(trim(text)) > 0), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paused', 'completed')), sort_order INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT);`);
  const now = new Date().toISOString(), add = db.prepare("INSERT INTO items (id, text, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
  items.forEach(([text, status], i) => add.run(`00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, text, status, i, now, now));
  const d = new Date(), day = String(d.getDate()).padStart(2, "0"), month = String(d.getMonth() + 1).padStart(2, "0");
  const date = { day, dayDisplay: String(d.getDate()), month, monthDisplay: d.toLocaleString("en-US", { month: "short" }), year: String(d.getFullYear()), weekday: d.toLocaleString("en-US", { weekday: "long" }) };
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run("date", JSON.stringify(date));
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run("schema_version", "1");
  db.close();
}

/** A child's output until it exits (or is ended at `ms`). */
function runFor(exe, args, env, ms, { doneWhen = null, grace = 0 } = {}) {
  return new Promise((done) => {
    let out = "", ending = null;
    const child = spawn(exe, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    // With `doneWhen`, the run ends `grace` ms after its output first matches, or at `ms` at the latest.
    const take = (d) => {
      out += d;
      if (doneWhen && !ending && doneWhen.test(out)) ending = setTimeout(() => child.kill("SIGKILL"), grace);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const end = setTimeout(() => child.kill("SIGKILL"), ms);
    child.on("close", () => { clearTimeout(end); clearTimeout(ending); done(out); });
  });
}

/** One run of a scenario on either side: its output, the page's markup at the end, and the user data after. */
async function runScenario(s, side) {
  const dir = join(work, `${s.name}-${side}`);
  mkdirSync(dir, { recursive: true });
  const ud = setUp(s, dir);
  const end = s.at + 1500, pasteboard = `todometer-scenarios-${process.pid}-${s.name}`;
  const dialogs = s.dialog ? { paths: s.dialog.paths?.map((p) => join(dir, p)), button: s.dialog.button } : {};
  let out = "", html = "";
  const extras = [];
  if (side === "native") {
    const capture = join(dir, "page.png");
    // The steps count from the page's first frame with its add-item field (SCRIPTC_HOST_INJECT_FROM), as Electron's
    // count from its did-finish-load: on a busy machine a native start can take seconds, and steps counted from the
    // window's opening went to a page still loading. The run ends 1.5 s after its page is dumped (at `at`).
    const env = {
      SCRIPTC_HOST_BACKGROUND: "1", SCRIPTC_HOST_PASTEBOARD: pasteboard, SCRIPTC_HOST_CAPTURE: capture,
      SCRIPTC_HOST_INJECT: [...nativeSteps(s.steps), `dump@${s.at}ms`].join(";"), SCRIPTC_HOST_INJECT_FROM: "#root input",
      SCRIPTW_ELECTRON_HOST_TRACE: "1",
      SCRIPTW_ELECTRON_HOST_NOTIFY: "echo", SCRIPTW_ELECTRON_HOST_SHELL: "echo",
      ...(dialogs.paths ? { SCRIPTW_ELECTRON_HOST_DIALOG_PATHS: dialogs.paths.join(":") } : {}),
      ...(dialogs.button !== undefined ? { SCRIPTW_ELECTRON_HOST_DIALOG_BUTTON: String(dialogs.button) } : {}),
    };
    const first = runFor(executable, [`--user-data-dir=${ud}`], env, end + 90_000, { doneWhen: /dumped the document to/, grace: 1500 });
    for (const x of s.during ?? []) extras.push(await during(x, () => runFor(executable, [`--user-data-dir=${ud}`, ...x.args ?? []], env, 8000)));
    out = await first;
    html = existsSync(`${capture}.html`) ? readFileSync(`${capture}.html`, "utf8") : "";
    const pb = spawnSync("osascript", ["-l", "JavaScript", "-e", `ObjC.import("AppKit"); var s = $.NSPasteboard.pasteboardWithName(${JSON.stringify(pasteboard)}).stringForType($.NSPasteboardTypeString); s.isNil() ? "" : s.js`], { encoding: "utf8" });
    if (pb.stdout.trim()) out += `\n[native-pasteboard] ${JSON.stringify(pb.stdout.replace(/\n$/, ""))}\n`;
  } else {
    const env = {
      HIDDEN_MAIN: join(app, "dist", "main", "index.cjs"), HIDDEN_APP: app, ELECTRON_IS_DEV: "0", ELECTRON_DISABLE_SECURITY_WARNINGS: "1",
      STEPS: [...electronSteps(s.steps), `facts@${s.at}ms`, `quit@${s.at + 400}ms`].join(";"),
      ...(dialogs.paths ? { HIDDEN_DIALOG_PATHS: dialogs.paths.join(":") } : {}),
      ...(dialogs.button !== undefined ? { HIDDEN_DIALOG_BUTTON: String(dialogs.button) } : {}),
    };
    const first = runFor(electron, [`--user-data-dir=${ud}`, join(here, "hidden-electron.cjs")], env, end + 4000);
    for (const x of s.during ?? []) extras.push(await during(x, () => runFor(electron, [`--user-data-dir=${ud}`, join(here, "hidden-electron.cjs"), ...x.args ?? []], { ...env, STEPS: "" }, 8000)));
    out = await first;
    html = JSON.parse(out.split("\n").find((l) => l.startsWith("@@HTML "))?.slice(7) ?? '""');
  }
  return facts(s, out + extras.join("\n"), html, ud, dir);
}

/** Something a scenario does while the app runs: a second instance with a URL, a request to the local API. */
async function during(x, second) {
  await new Promise((r) => setTimeout(r, x.after));
  if (x.args) return second();
  const r = await fetch(x.url, { method: x.method, headers: x.headers, body: x.body }).then((res) => res.text(), (e) => `error ${e.message}`);
  return `[during] ${x.method} ${r.includes('"text"') ? "created" : r.slice(0, 60)}`;
}

/** What a run showed and kept, in the same terms for both sides. */
function facts(s, out, html, ud, dir) {
  const norm = (t) => t.split(dir).join("<dir>").split(ud).join("<user-data>");
  const text = (h) => h.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "\n").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const root = html.slice(Math.max(0, html.indexOf('id="root"')));
  const items = [...root.matchAll(/<button[^>]*class="_itemname_[^"]*"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
  const lines = text(root).split("\n").map((l) => l.trim()).filter(Boolean);
  const f = { items };
  for (const want of s.contains ?? []) f[`shows ${want}`] = lines.some((l) => norm(l).includes(want));
  const events = [];
  for (const l of out.split("\n")) {
    let m;
    if ((m = /^(?:scriptw-electron: notification|\[notification\]) (".*")$/.exec(l))) events.push(`notification ${m[1]}`);
    else if ((m = /^(?:scriptw-electron: shell\.|\[shell\] )(\w+) (.*)$/.exec(l))) events.push(`shell ${m[1]} ${norm(m[2])}`);
    // A page's second window at a web address: Electron opens it as a window (hidden-electron.cjs prints it), the native
    // host in the default browser, as shell.openExternal does.
    else if ((m = /^\[new-window\] (https?:.*)$/.exec(l))) events.push(`shell openExternal ${norm(m[1])}`);
    else if ((m = /^(?:\[page-clipboard\]|\[clipboard\]|\[native-pasteboard\]) (.*)$/.exec(l))) events.push(`clipboard ${norm(m[1])}`);
    else if ((m = /^(?:scriptw-electron: call window 1\.|\[window\] )(hide|show)\(?\)?$/.exec(l))) events.push(`window ${m[1]}`);
    else if ((m = /^\[during\] (.*)$/.exec(l))) events.push(m[1]);
  }
  if (s.events) f.events = events.filter((e) => s.events.some((kind) => e.startsWith(kind)));
  const db = (file) => existsSync(file) ? new DatabaseSync(file, { readOnly: true }).prepare("SELECT text, status FROM items WHERE deleted = 0 ORDER BY sort_order, created_at").all().map((r) => `${r.text}: ${r.status}`) : null;
  f.db = db(join(ud, "todometer.db"));
  for (const name of Object.keys(s.vaults ?? {})) f[`db ${name}`] = db(join(dir, name, "todometer.db"));
  const config = existsSync(join(ud, "config.json")) ? JSON.parse(readFileSync(join(ud, "config.json"), "utf8")) : null;
  f.config = config && JSON.parse(norm(JSON.stringify(config)));
  return JSON.parse(JSON.stringify(f));
}

let failed = 0;
try {
  for (const s of scenarios.filter((s) => !only || only.includes(s.name))) {
    const file = join(here, "expected", `${s.name}.json`);
    if (record) {
      const got = await runScenario(s, "electron");
      writeFileSync(file, JSON.stringify(got, null, 1) + "\n");
      console.log(`recorded ${s.name}`);
      continue;
    }
    if (!existsSync(file)) { console.log(`FAIL ${s.name}: no expected/${s.name}.json (record it with --record)`); failed++; continue; }
    const want = JSON.parse(readFileSync(file, "utf8")), got = await runScenario(s, "native");
    const diff = Object.keys({ ...want, ...got }).filter((k) => JSON.stringify(want[k]) !== JSON.stringify(got[k]));
    if (diff.length === 0) console.log(`ok   ${s.name}: ${s.what}`);
    else {
      failed++;
      console.log(`FAIL ${s.name}: ${s.what}`);
      for (const k of diff) console.log(`  ${k}: want ${JSON.stringify(want[k])}, got ${JSON.stringify(got[k])}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (!record) console.log(failed ? `${failed} scenario${failed === 1 ? "" : "s"} differ from Electron` : "todometer scenarios: every one matches Electron");
process.exit(failed ? 1 : 0);
