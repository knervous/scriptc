// project-gen --electron end to end (packages/compiler/src/electron/electron-gen.ts): app/ is a small Electron app in
// electron-vite's layout (out/main/index.js loading ../preload/index.js, a .cjs utility process, a worker_threads
// Worker, and a page under app.getAppPath() whose module script names its TypeScript source). The run copies it to a
// temporary directory with the electron and @types/node packages linked in, generates the compiled app, runs it in
// Electron with --smoke, and checks what the page shows against the same logic run as JavaScript (below). Exits 1 on a
// mismatch, on a fence, or when a layer is missed or JavaScript other than the loaders and the runtime is left.
//
// usage: node tests/electron-gen/run.mjs [--electron=<binary>]   (after pnpm build)
//   Electron: --electron, else $ELECTRON, else the `electron` package resolvable from here or through NODE_PATH.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const electron = arg("electron") ?? process.env.ELECTRON ?? (() => { try { return require("electron"); } catch { return null; } })();
if (typeof electron !== "string" || !fs.existsSync(electron)) { console.error("electron-gen: no Electron binary (--electron=<binary>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }
// The electron package (its declarations, and its version): beside the binary's dist/ directory.
let electronPkg = path.dirname(electron);
while (!fs.existsSync(path.join(electronPkg, "package.json")) || JSON.parse(fs.readFileSync(path.join(electronPkg, "package.json"), "utf8")).name !== "electron") {
  const up = path.dirname(electronPkg);
  if (up === electronPkg) { console.error(`electron-gen: no electron package above ${electron}`); process.exit(2); }
  electronPkg = up;
}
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
  const want = { ua: true, answer: `201 served ${JSON.stringify({ host: "echo", path: "/path", method: "POST", n: 42 })}`, popup: true, opened: ["https://example.invalid/popup"], frame: schemePage ? "egen egen://app true" : "file file:// true", styled: "16px 16px", untyped: '3 1|0||x|null|7 1|0|0|NaN|0|7 5432 5432 true true {"x-key":"k","accept":"a/b"} {"accept":"a/b"} 3,4 ac undefined 7 1112 function,function,object,true,true a0[{"kind":"cost","by":2},{"kind":"add","effect":{"type":"song","radius":3,"loud":true,"each":[]}}]bc1[{"kind":"add","effect":{"type":"song","radius":4,"loud":true,"each":[{"type":"stop"}]}}]-,none,top,none,TypeError: C is not a constructor main 6', schema: "5 long ok 1 failure f 1 bad TypeError 8 true late late plain later", handled: HANDLED, location, navigated: schemePage ? "egen://app egen://app egen://app other?q=1#top other?q=1#part SecurityError popstate popstate true kept" : "file:// file:// https://example.invalid:8443 other?q=1#top other?q=1#part elsewhere popstate popstate popstate true kept", stored: STORED, copied: 's1231,t456dark {"id":7,"name":null,"tags":["x"],"deep":{"a":[9,{"b":2}]}} {"id":7,"name":null,"tags":["x"],"deep":{"a":[1,{"b":2}]}} 089789 li8li722 li813', reflected: "369 properties", helped: "", userData, ticks: "tick 1, tick 1 then, tick 2, tick 2 then" };
  if (JSON.stringify(host) !== JSON.stringify(want)) fail(`the host services${schemePage ? " (page served by its scheme)" : ""} printed ${JSON.stringify(host)}, want ${JSON.stringify(want)}`);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-electron-gen-"));
let failed = false;
const fail = (message) => { console.error(`electron-gen: FAIL ${message}`); failed = true; };
try {
  const app = path.join(work, "app");
  fs.cpSync(path.join(here, "app"), app, { recursive: true });
  fs.mkdirSync(path.join(app, "node_modules/@types"), { recursive: true });
  fs.symlinkSync(electronPkg, path.join(app, "node_modules/electron"), "dir");
  fs.symlinkSync(typesNode, path.join(app, "node_modules/@types/node"), "dir");
  for (const name of ["egen-pool", "egen-schema"]) fs.cpSync(path.join(here, "packages", name), path.join(app, "node_modules", name), { recursive: true });

  const { runElectronGen } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
  const r = await runElectronGen({ app }, { log: (line) => console.log(line) });
  const want = { main: "out/main/index.js", utility: "out/worker/index.cjs", worker: "out/thread/index.js", preload: "out/preload/index.js", renderer: "out/renderer/main.js" };
  for (const [kind, output] of Object.entries(want)) if (!r.layers.some((l) => l.kind === kind && l.output === output)) fail(`no ${kind} layer at ${output}`);
  for (const l of r.layers) {
    if (l.fences.length) fail(`${l.kind} ${l.output}: ${l.fences.length} fences (${l.fences.map((f) => `${f.code} ${f.message}`).join("; ")})`);
    if (l.javascript.length) fail(`${l.kind} ${l.output}: imports ${l.javascript.join(", ")} as JavaScript`);
    if (l.loaderBytes > 2048) fail(`${l.kind} ${l.output}: its loader is ${l.loaderBytes} B of JavaScript`);
  }
  const csp = fs.readFileSync(path.join(r.out, "out/renderer/index.html"), "utf8");
  if (!csp.includes("'wasm-unsafe-eval'")) fail("the page's Content-Security-Policy does not allow WebAssembly");

  // The page's text, as the app's logic gives it in JavaScript.
  const text = "Electron apps ship their business logic compiled, every layer of it";
  let score = 0;
  for (let i = 0; i < text.length; i++) score = (score * 31 + text.charCodeAt(i) * (i % 7 + 1)) >>> 0;
  const counts = {};
  for (const ch of text.toLowerCase()) if (ch >= "a" && ch <= "z") counts[ch] = (counts[ch] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([k, n]) => `${k}${n}`).join(" ");
  const words = [...new Set(text.split(/[^A-Za-z]+/).filter(Boolean))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 3);
  const expected = `score ${score % 100000} · longest ${words.join(", ")} · top letters ${top}`;

  // Electron answers app.getPath("userData") with the --user-data-dir switch's real path.
  const userData = path.join(fs.realpathSync(work), "user-data");
  const launch = (args) => new Promise((resolve) => {
    const child = spawn(electron, [`--user-data-dir=${userData}`, r.out, "--smoke", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 120000);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      const line = stdout.split("\n").find((l) => l.startsWith("@@SMOKE "));
      const files = stdout.split("\n").find((l) => l.startsWith("@@FILES "))?.slice(8);
      const pool = stdout.split("\n").find((l) => l.startsWith("@@POOL "))?.slice(7);
      const world = stdout.split("\n").find((l) => l.startsWith("@@WORLD "))?.slice(8);
      const host = stdout.split("\n").find((l) => l.startsWith("@@HOST "))?.slice(7);
      resolve(line ? { ...JSON.parse(line.slice(8)), files, pool, world, host: host && JSON.parse(host) } : { error: `exited ${code ?? signal} without a result: ${(stderr || stdout).trim().slice(-800)}` });
    });
  });
  const got = await launch([]);
  if (got.error) fail(got.error);
  else {
    console.log(`page: ${got.shown}\nwant: ${expected}\n${got.versions}`);
    if (got.shown !== expected) fail("the compiled app shows something else");
    // The main process's Node modules (fs/promises, os, crypto): the page's text written, read back and hashed.
    const digest = crypto.createHash("sha256").update(expected).digest("hex");
    if (got.files !== digest) fail(`the main process's file round trip printed ${JSON.stringify(got.files)}, want ${digest}`);
    // An npm package's values through Object.values over a partial record (Node lists the two keys set).
    if (got.pool !== "2 first,third true true:ENOENT true:ENOENT") fail(`the main process's package values printed ${JSON.stringify(got.pool)}, want "2 first,third true true:ENOENT true:ENOENT"`);
    // The main process is Node: no window, no document (typeof, and a read's ReferenceError).
    if (got.world !== "undefined undefined ReferenceError") fail(`the main process's window and document printed ${JSON.stringify(got.world)}, want "undefined undefined ReferenceError"`);
    if (!/^electron \d/.test(got.versions)) fail(`the preload's versions read ${JSON.stringify(got.versions)}`);
    checkHost(got.host, false, userData);
  }
  // The page served by the app's handler (loadURL of egen://app/...), as the native runner checks it.
  const served = await launch(["--scheme-page"]);
  if (served.error) fail(`--scheme-page: ${served.error}`);
  else {
    console.log(`page served by its scheme: ${served.shown}`);
    if (served.shown !== expected) fail("the page served by its scheme shows something else");
    checkHost(served.host, true, userData);
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
console.log(failed ? "electron-gen: FAIL" : "electron-gen: every layer compiled, and the app shows what its JavaScript does");
process.exit(failed ? 1 : 0);
