// project-gen --electron --native end to end (packages/compiler/src/electron/electron-native.ts): the same app as
// run.mjs, compiled whole into one native executable on scriptw's own host (the native Electron host,
// native/host/crates/electron-host), with no Electron, Chromium or Node at run time. The run copies app/ to a temporary
// directory with the electron and @types/node packages linked in (their declarations and electron's version; the
// binary is not run), generates the executable, runs it with --smoke, and checks what the page shows against the same
// logic run as JavaScript. On macOS it then writes the app as an .app bundle and runs that too. Exits 1 on a mismatch, a
// missed layer, or a JavaScript or wasm file in the output.
//
// usage: node tests/electron-gen/run-native.mjs [--electron=<binary or package dir>]   (after pnpm build)
//   The host archive: SCRIPTW_ELECTRON_HOST_LIB, else native/host/target/release (node
//   native/host/scripts/build-electron-host.mjs, which remaps the build's source paths). The LLVM and runtime packs as for any native build (SCRIPTW_LLVM_PACK,
//   SCRIPTW_RUNTIME_PACK). macOS only so far: elsewhere pass the archive's link arguments in SCRIPTC_HOST_LINK_ARGS.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sortNotes } from "./notes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.EGEN_NATIVE = "1"; // the app checks what only this lane has
const repo = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const named = arg("electron") ?? process.env.ELECTRON ?? (() => { try { return require("electron"); } catch { return null; } })();
if (typeof named !== "string" || !fs.existsSync(named)) { console.error("electron-gen native: no electron package (--electron=<binary or package dir>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }
let electronPkg = fs.statSync(named).isDirectory() ? named : path.dirname(named);
while (!fs.existsSync(path.join(electronPkg, "package.json")) || JSON.parse(fs.readFileSync(path.join(electronPkg, "package.json"), "utf8")).name !== "electron") {
  const up = path.dirname(electronPkg);
  if (up === electronPkg) { console.error(`electron-gen native: no electron package at or above ${named}`); process.exit(2); }
  electronPkg = up;
}
const electronVersion = JSON.parse(fs.readFileSync(path.join(electronPkg, "package.json"), "utf8")).version;
const typesNode = path.dirname(require.resolve("@types/node/package.json", { paths: [repo] }));

// The host services the app uses (both runners): app.userAgentFallback as the page's navigator.userAgent, a page's
// fetch() answered by protocol.handle (method, URL, JSON body, status, a header set after construction), window.open
// through setWindowOpenHandler (denied), and an IPC event's senderFrame (the top frame, at the page's file: URL).
// What the page's IndexedDB calls answer (renderer/lib/stored.ts), as Electron answers them.
const HANDLED = '["md-","lgx","pageA",null,{"who":"page","text":"abab"},"pageB",null,{"name":"c","payload":{"deep":[1,2]}},"ztrue"] 2 4';
const STORED = '0 2 kv+notes true 1 2 7 8 ConstraintError "root" complete {"path":"/x","bytes":[1,2],"none":null} undefined 4 [2,7] [1,2] 22two77seven88eight b2twob1onea8eighta1one b1onea1one undefined abort [1,2,7,8] VersionError undefined';
// With --scheme-page the page is loaded from egen://app/ (loadURL), served by the same handler, stylesheet included.
function checkHost(host, schemePage, userData) {
  const location = schemePage ? "egen://app/out/renderer/index.html" : String(host?.location).startsWith("file:///") && String(host?.location).endsWith("/out/renderer/index.html") ? host.location : "file:///.../out/renderer/index.html";
  const want = { ua: true, answer: `201 served ${JSON.stringify({ host: "echo", path: "/path", method: "POST", n: 42 })}`, popup: true, opened: ["https://example.invalid/popup"], frame: schemePage ? "egen egen://app true" : "file file:// true", styled: "16px 16px", untyped: '3 1|0||x|null|7 1|0|0|NaN|0|7 5432 5432 true true {"x-key":"k","accept":"a/b"} {"accept":"a/b"} 3,4 ac undefined 7 1112 function,function,object,true,true a0[{"kind":"cost","by":2},{"kind":"add","effect":{"type":"song","radius":3,"loud":true,"each":[]}}]bc1[{"kind":"add","effect":{"type":"song","radius":4,"loud":true,"each":[{"type":"stop"}]}}]-,none,top,none,TypeError: absent is not a constructor main 6', schema: "5 long ok 1 failure f 1 bad TypeError 8 true late late plain later", handled: HANDLED, location, navigated: schemePage ? "egen://app egen://app egen://app other?q=1#top other?q=1#part SecurityError popstate popstate true kept" : "file:// file:// https://example.invalid:8443 other?q=1#top other?q=1#part elsewhere popstate popstate popstate true kept", stored: STORED, copied: 's1231,t456dark {"id":7,"name":null,"tags":["x"],"deep":{"a":[9,{"b":2}]}} {"id":7,"name":null,"tags":["x"],"deep":{"a":[1,{"b":2}]}} 089789 li8li722 li813', reflected: "369 properties", helped: 'page 201 {"host":"echo","path":"/worker","method":"POST","n":63} ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', userData, ticks: "tick 1, tick 1 then, tick 2, tick 2 then" };
  if (JSON.stringify(host) !== JSON.stringify(want)) fail(`the host services${schemePage ? " (page served by its scheme)" : ""} printed ${JSON.stringify(host)}, want ${JSON.stringify(want)}`);
}

// A square RGBA PNG of one colour (the bundle's icon source).
function png(size) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const head = Buffer.alloc(4); head.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, "ascii"), data]); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(body)); return Buffer.concat([head, body, tail]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [0x2a, 0x6f, 0x97, 0xff]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(size).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-electron-native-"));
let failed = false;
const fail = (message) => { console.error(`electron-gen native: FAIL ${message}`); failed = true; };
try {
  const app = path.join(work, "app");
  fs.cpSync(path.join(here, "app"), app, { recursive: true });
  fs.mkdirSync(path.join(app, "node_modules/@types"), { recursive: true });
  fs.symlinkSync(electronPkg, path.join(app, "node_modules/electron"), "dir");
  fs.symlinkSync(typesNode, path.join(app, "node_modules/@types/node"), "dir");
  for (const name of ["egen-pool", "egen-schema"]) fs.cpSync(path.join(here, "packages", name), path.join(app, "node_modules", name), { recursive: true });

  // `any` as a compiled dynamic value, as an app with untyped packages builds (egen-schema's classes need it).
  process.env.SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY = "1";
  const compile = { experimentalTsNativeAny: true };
  const { runElectronNativeGen } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
  // testHooks: the host honours the dialog and shell test variables the launch below sets (a shipped build ignores them).
  const logged = [];
  const r = await runElectronNativeGen({ app, testHooks: true, compile }, { log: (line) => { logged.push(line); console.log(line); } });
  // project-gen runs the migration rules first by default (exact): their list beside the executable, their count in the log.
  const migrated = path.join(r.out, "migrate.json");
  if (!fs.existsSync(migrated) || JSON.parse(fs.readFileSync(migrated, "utf8")).level !== "exact") fail("no exact migrate.json in the output");
  if (!logged.some((l) => /^project-gen --electron --native: migrate exact: \d+ edits? applied/.test(l))) fail("the log does not count the migration's edits");
  const want = { main: "out/main/index.js", utility: "out/worker/index.cjs", worker: "out/thread/index.js", preload: "out/preload/index.js", renderer: "out/renderer/main.js" };
  for (const [kind, output] of Object.entries(want)) if (!r.layers.some((l) => l.kind === kind && l.output === output)) fail(`no ${kind} layer at ${output}`);
  // Notes are information (tests/electron-gen/notes.mjs): the kinds it declares unexpected fail, the rest are printed.
  const { unexpected, information } = sortNotes(r.notes);
  for (const note of information) console.log(`electron-gen native: note: ${note}`);
  for (const { kind, note } of unexpected) fail(`note (${kind}): ${note}`);
  if (r.fences.length) fail(`${r.fences.length} refusals fenced: ${r.fences.map((f) => `${f.code} ${f.kind} ${f.name} (${f.module ?? f.file}:${f.line})`).join("; ")}`);
  // The scaffold and the default output stay out of git (decision 15).
  const ignore = path.join(app, ".scriptw/.gitignore");
  if (!fs.existsSync(ignore) || fs.readFileSync(ignore, "utf8") !== "*\n") fail("no .scriptw/.gitignore holding `*`");
  const left = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(m|c)?js$|\.wasm$/.test(e.name)) left.push(path.relative(r.out, p)); } };
  walk(r.out);
  if (left.length) fail(`the output holds ${left.join(", ")}`);
  if (!fs.existsSync(path.join(r.out, "out/renderer/index.html")) || !fs.existsSync(path.join(r.out, "out/renderer/style.css"))) fail("the page or its stylesheet is missing from the output");
  else if (/<script\b[^>]*\bsrc=/i.test(fs.readFileSync(path.join(r.out, "out/renderer/index.html"), "utf8"))) fail("the page still names its compiled script");

  // The page's text, as the app's logic gives it in JavaScript (as run.mjs).
  const text = "Electron apps ship their business logic compiled, every layer of it";
  let score = 0;
  for (let i = 0; i < text.length; i++) score = (score * 31 + text.charCodeAt(i) * (i % 7 + 1)) >>> 0;
  const counts = {};
  for (const ch of text.toLowerCase()) if (ch >= "a" && ch <= "z") counts[ch] = (counts[ch] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([k, n]) => `${k}${n}`).join(" ");
  const words = [...new Set(text.split(/[^A-Za-z]+/).filter(Boolean))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 3);
  const expected = `score ${score % 100000} · longest ${words.join(", ")} · top letters ${top}`;

  // Run from another directory: the app's root is the executable's folder.
  const t0 = performance.now();
  // Electron's --user-data-dir switch names app.getPath("userData") (Electron answers the real path, so the switch gives one).
  const userData = path.join(fs.realpathSync(work), "user-data");
  const launch = (args, executable = r.executable) => new Promise((resolve) => {
    // --panels: the dialogs and the shell, answered ahead (dialogs.rs) and echoed instead of opened; notifications echoed;
    // the clipboard a private pasteboard.
    const env = { ...process.env, SCRIPTW_ELECTRON_HOST_DIALOG_PATHS: ["/egen/a.txt", "/egen/b.txt"].join(path.delimiter), SCRIPTW_ELECTRON_HOST_DIALOG_BUTTON: "1,checked", SCRIPTW_ELECTRON_HOST_SHELL: "echo", SCRIPTW_ELECTRON_HOST_NOTIFY: "echo", SCRIPTC_HOST_PASTEBOARD: `egen-${process.pid}` };
    const child = spawn(executable, [`--user-data-dir=${userData}`, ...args], { cwd: os.tmpdir(), env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      const line = stdout.split("\n").find((l) => l.startsWith("@@SMOKE "));
      const files = stdout.split("\n").find((l) => l.startsWith("@@FILES "))?.slice(8);
      const pool = stdout.split("\n").find((l) => l.startsWith("@@POOL "))?.slice(7);
      const world = stdout.split("\n").find((l) => l.startsWith("@@WORLD "))?.slice(8);
      const host = stdout.split("\n").find((l) => l.startsWith("@@HOST "))?.slice(7);
      const panels = stdout.split("\n").find((l) => l.startsWith("@@PANELS "))?.slice(9);
      const sqlite = stdout.split("\n").find((l) => l.startsWith("@@SQLITE "))?.slice(9);
      if (line && code !== 0) resolve({ error: `printed its result but exited ${code ?? signal}: ${stderr.trim().slice(-800)}` });
      else if (stderr.includes("released once too often")) resolve({ error: stderr.trim().slice(-800) }); // the host dropped a count twice
      else resolve(line ? { ...JSON.parse(line.slice(8)), files, pool, world, host: host && JSON.parse(host), panels: panels && JSON.parse(panels), sqlite, stderr } : { error: `exited ${code ?? signal} without a result: ${(stderr || stdout).trim().slice(-800)}` });
    });
  });
  const got = await launch(["--smoke", "--panels"]);
  const ms = Math.round(performance.now() - t0);
  if (got.error) fail(got.error);
  else {
    console.log(`page: ${got.shown}\nwant: ${expected}\n${got.versions}\nexecutable: ${r.executableBytes} B; --smoke ran in ${ms} ms`);
    if (got.shown !== expected) fail("the native app shows something else");
    // The main process's Node modules (fs/promises, os, crypto): the page's text written, read back and hashed.
    const digest = crypto.createHash("sha256").update(expected).digest("hex");
    if (got.files !== digest) fail(`the main process's file round trip printed ${JSON.stringify(got.files)}, want ${digest}`);
    // An npm package's values through Object.values over a partial record (Node lists the two keys set).
    if (got.pool !== "2 first,third true true:ENOENT true:ENOENT") fail(`the main process's package values printed ${JSON.stringify(got.pool)}, want "2 first,third true true:ENOENT true:ENOENT"`);
    // The main process is Node: no window, no document (typeof, and a read's ReferenceError).
    if (got.world !== "undefined undefined ReferenceError") fail(`the main process's window and document printed ${JSON.stringify(got.world)}, want "undefined undefined ReferenceError"`);
    // node:sqlite on the host (sqlite.rs), over the system's SQLite library.
    const wantSqlite = JSON.stringify({ first: [1, 1], rows: ["1:a:0", "2:b:1"], bytes: "1+2", refused: "ERR_SQLITE_ERROR", open: true });
    if (got.sqlite !== wantSqlite) fail(`node:sqlite printed ${got.sqlite}, want ${wantSqlite}`);
    // process.versions (decision 4): the app's Electron, the Node release scriptw's Node library targets, no Chromium.
    const node = JSON.parse(fs.readFileSync(path.join(repo, "internal/compatibility/node-v24.json"), "utf8")).version;
    const versions = `electron ${electronVersion}, chrome , node ${node} (v${node})`;
    if (got.versions !== versions) fail(`the preload's versions read ${JSON.stringify(got.versions)}, want ${JSON.stringify(versions)}`);
    checkHost(got.host, false, userData);
    // The page's storage is the app's own, in its userData.
    for (const kept of ["local-storage.tsv", "indexed-db/egen%20shared.idb"]) if (!fs.existsSync(path.join(userData, kept))) fail(`the page's storage is not in userData: no ${kept}`);
    // The dialogs (answered ahead) and the shell (echoed).
    const panels = JSON.stringify(got.panels);
    const wantPanels = JSON.stringify({ picked: ["/egen/a.txt", "/egen/b.txt"], canceled: false, saved: "/egen/a.txt", box: [1, true], desktop: [2, true, "egen clip", 1, true, true, true] });
    if (panels !== wantPanels) fail(`the dialogs answered ${panels}, want ${wantPanels}`);
    if (!got.stderr.includes(`scriptw-electron: notification "Egen" "noticed"\n`)) fail("the notification was not echoed");
    for (const opened of ["shell.openExternal https://example.invalid/popup", `shell.showItemInFolder ${path.join(os.tmpdir(), "egen-shown")}`, "shell.openExternal https://example.invalid/external"]) {
      if (!got.stderr.includes(`scriptw-electron: ${opened}\n`)) fail(`the shell did not echo ${opened}`);
    }
  }
  // The page served by the app's handler (loadURL of egen://app/...): the same renderer layer, found by the script the
  // page names; its stylesheet through the handler too.
  const served = await launch(["--smoke", "--scheme-page"]);
  if (served.error) fail(`--scheme-page: ${served.error}`);
  else {
    console.log(`page served by its scheme: ${served.shown}`);
    if (served.shown !== expected) fail("the page served by its scheme shows something else");
    checkHost(served.host, true, userData);
  }
  // An exception nothing catches at load (decision 7): a throw at the top level, and a rejection in the ready turn,
  // each printed on stderr and ending the process with code 1 rather than leaving it up (no window is shown, so no box).
  for (const [flag, want] of [["--throw-at-load", "Error: egen thrown at load"], ["--reject-when-ready", "TypeError: egen rejected when ready"]]) {
    const ended = await new Promise((resolve) => {
      const child = spawn(r.executable, [`--user-data-dir=${userData}`, "--smoke", flag], { cwd: os.tmpdir(), stdio: ["ignore", "pipe", "pipe"] });
      let stderr = "";
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
      child.on("exit", (code, signal) => { clearTimeout(timer); resolve({ code, signal, stderr }); });
    });
    if (ended.code !== 1 || !ended.stderr.includes(want)) fail(`${flag}: exited ${ended.code ?? ended.signal}, want 1 with ${JSON.stringify(want)} on stderr: ${ended.stderr.trim().slice(-400)}`);
    else console.log(`${flag}: exits 1 (${ended.stderr.trim().split("\n")[0]})`);
  }
  // One instance per userData (decision 12): the first takes the lock and stays up; a second, started from another
  // directory with an argument of its own, is answered false and quits, and the first hears its argv, working
  // directory and data on `second-instance`, then gives the lock back.
  {
    const single = path.join(fs.realpathSync(work), "single");
    const elsewhere = path.join(fs.realpathSync(work), "elsewhere");
    fs.mkdirSync(elsewhere);
    const start = (args, cwd) => {
      const child = spawn(r.executable, [`--user-data-dir=${single}`, "--single-instance", ...args], { cwd, stdio: ["ignore", "pipe", "pipe"] });
      const run = { out: "", err: "", child };
      child.stdout.on("data", (d) => { run.out += d; });
      child.stderr.on("data", (d) => { run.err += d; });
      run.exited = new Promise((resolve) => {
        const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
        child.on("exit", (code, signal) => { clearTimeout(timer); resolve(code ?? signal); });
      });
      return run;
    };
    const first = start([], os.tmpdir());
    const t1 = Date.now();
    while (!first.out.includes("\n") && Date.now() - t1 < 15000) await new Promise((resolve) => setTimeout(resolve, 50));
    const second = start(["egen-second"], elsewhere);
    const [code2, code1] = [await second.exited, await first.exited];
    const line = (run, tag) => run.out.split("\n").find((l) => l.startsWith(`@@${tag} `))?.slice(tag.length + 3);
    const heard = line(first, "SECOND");
    const want = JSON.stringify({ args: [`--user-data-dir=${single}`, "--single-instance", "egen-second"], cwd: elsewhere, data: { from: "egen" } });
    if (line(first, "LOCK") !== "true true" || code1 !== 0) fail(`the first instance: lock ${line(first, "LOCK")}, exited ${code1}: ${first.err.trim().slice(-400)}`);
    else if (line(second, "LOCK") !== "false false" || code2 !== 0) fail(`the second instance: lock ${line(second, "LOCK")}, exited ${code2}: ${second.err.trim().slice(-400)}`);
    else if (heard !== want) fail(`second-instance heard ${heard}, want ${want}`);
    else if (line(first, "RELEASED") !== "false") fail(`after releaseSingleInstanceLock, hasSingleInstanceLock read ${line(first, "RELEASED")}`);
    else console.log(`single instance: the second is refused and the first hears ${heard}`);
  }
  // macOS packaging (decision 11): the same app written as an .app bundle. package.json's productName and appId (as
  // electron-builder names them) and its icon (a PNG, converted by sips) go into Info.plist; the app's files are under
  // Contents/Resources/app, where the host finds them, and the bundle carries an ad-hoc signature that seals them.
  if (process.platform === "darwin") {
    const pkgFile = path.join(app, "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
    fs.writeFileSync(pkgFile, JSON.stringify({ ...pkg, productName: "Egen Native", build: { appId: "dev.scriptw.egen-native", mac: { icon: "build/icon.png" } } }));
    fs.mkdirSync(path.join(app, "build"));
    fs.writeFileSync(path.join(app, "build/icon.png"), png(128));
    // Its renderer layer names the page by URL, as an app whose handler serves the page from elsewhere does.
    const layers = [["main", "src/main/index.ts", "out/main/index.js"], ["utility", "src/worker/index.ts", "out/worker/index.cjs"], ["worker", "src/thread/index.ts", "out/thread/index.js"], ["preload", "src/preload/index.ts", "out/preload/index.js"], ["renderer", "src/renderer/main.ts", "out/renderer/main.js"]]
      .map(([kind, source, output]) => ({ kind, source, output, ...(kind === "renderer" ? { page: "out/renderer/index.html", url: "egen://app/" } : {}) }));
    const b = await runElectronNativeGen({ app, out: path.join(work, "bundled"), bundle: true, layers, compile }, { log: (line) => console.log(line) });
    const bundle = path.join(work, "bundled", "Egen Native.app");
    // The executable is named after productName, spaces kept, as Electron's packagers name it.
    const exe = path.join(bundle, "Contents/MacOS", "Egen Native");
    const plist = (key) => { const p = spawnSync("plutil", ["-extract", key, "raw", "-o", "-", path.join(bundle, "Contents/Info.plist")], { encoding: "utf8" }); return p.status === 0 ? p.stdout.trim() : undefined; };
    const listed = fs.readdirSync(path.join(work, "bundled")).sort().join(",");
    const want = { CFBundleIdentifier: "dev.scriptw.egen-native", CFBundleDisplayName: "Egen Native", CFBundleExecutable: path.basename(exe), CFBundleShortVersionString: pkg.version, CFBundlePackageType: "APPL", CFBundleIconFile: `${path.basename(exe)}.icns` };
    const plistGot = Object.fromEntries(Object.keys(want).map((k) => [k, plist(k)]));
    const verify = spawnSync("codesign", ["--verify", "--strict", "--verbose=1", bundle], { encoding: "utf8" });
    if (b.bundle !== bundle || b.executable !== exe || !fs.existsSync(exe)) fail(`the bundle is ${b.bundle} with ${b.executable}, want ${exe}`);
    else if (listed !== "Egen Native.app,Egen Native.unstripped,scriptw-electron.json") fail(`the bundled output holds ${listed}`);
    else if (!fs.existsSync(path.join(bundle, "Contents/Resources/app/out/renderer/index.html"))) fail("the page is not under Contents/Resources/app");
    else if (!fs.existsSync(path.join(bundle, "Contents/Resources", want.CFBundleIconFile))) fail("the bundle has no .icns");
    else if (JSON.stringify(plistGot) !== JSON.stringify(want)) fail(`Info.plist holds ${JSON.stringify(plistGot)}, want ${JSON.stringify(want)}`);
    else if (verify.status !== 0) fail(`codesign --verify: ${verify.stderr.trim()}`);
    else {
      const ran = await launch(["--smoke", "--scheme-page"], exe);
      if (ran.error) fail(`the bundle: ${ran.error}`);
      else if (ran.shown !== expected) fail(`the bundle shows ${JSON.stringify(ran.shown)}`);
      else { checkHost(ran.host, true, userData); console.log(`bundle: ${path.basename(bundle)} (${plistGot.CFBundleIdentifier}, ad-hoc signature verified) runs --smoke from Contents/MacOS and shows the page its URL names`); }
    }
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
console.log(failed ? "electron-gen native: FAIL" : "electron-gen native: the app runs as one native executable and shows what its JavaScript does");
process.exit(failed ? 1 : 0);
