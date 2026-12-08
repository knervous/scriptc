// The Electron lanes of the capability matrix (docs/capabilities.md §2.1): electron/main.cjs in Electron (the main
// process, a utility process, a worker_thread, and renderers under each webPreferences and origin, their Workers
// included) and electron/node-layer.mjs under ELECTRON_RUN_AS_NODE=1. Prints each layer: what the realm is, what it
// offers, the capability lane's verdicts and the threads probe. Exits 1 when a check fails:
//   - every lane row is ok or refused (lane-core.js), in every layer;
//   - a realm claims cross-origin isolation only when it is a Node realm (main, utility process, worker_threads,
//     Electron as Node), which shares memory without it, or a page or worker that is cross-origin isolated;
//   - the threads probe runs where the realm can share memory, is refused elsewhere, and every run gives one result.
//
// usage: node tests/capabilities/electron.mjs [--electron=<binary>]   (after build.mjs and lane.mjs --update)
//   Electron: --electron, else $ELECTRON, else the `electron` package resolvable from here or through NODE_PATH.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const electron = arg("electron") ?? process.env.ELECTRON ?? (() => { try { return createRequire(import.meta.url)("electron"); } catch { return null; } })();
if (typeof electron !== "string" || !fs.existsSync(electron)) { console.error("electron.mjs: no Electron binary (--electron=<binary>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }
if (!fs.existsSync(path.join(here, "out/threads/blur.wasm"))) { console.error("electron.mjs: no probe modules; run tests/capabilities/build.mjs first"); process.exit(2); }

function launch(argv, env) {
  return new Promise((resolve) => {
    const child = spawn(electron, argv, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 300000);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      const line = stdout.split("\n").find((l) => l.startsWith("@@REPORT "));
      resolve(line ? JSON.parse(line.slice(9)) : { error: `exited ${code ?? signal} without a report: ${(stderr || stdout).trim().slice(-600)}` });
    });
  });
}

const userData = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-electron-probe-"));
let app, asNode;
try {
  // Linux CI runners cannot set up Chromium's sandbox (no SUID chrome-sandbox, user namespaces restricted).
  const sandbox = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
  app = await launch([...sandbox, path.join(here, "electron/main.cjs"), `--user-data-dir=${userData}`], {});
  asNode = await launch([path.join(here, "electron/node-layer.mjs"), "--print"], { ELECTRON_RUN_AS_NODE: "1" });
} finally { fs.rmSync(userData, { recursive: true, force: true }); }
if (app.error) { console.error(`electron.mjs: ${app.error}`); process.exit(1); }
const layers = [...app.layers, { layer: "Electron as Node (ELECTRON_RUN_AS_NODE=1)", ...asNode }];

// The realm's own description: Node-flavoured (shares memory without COOP/COEP) or a web realm.
const nodeRealm = (r) => r.processType === "browser" || r.processType === "utility" || (r.node !== null && r.crossOriginIsolated === null);
let failures = 0;
const check = (ok, what) => { if (!ok) { failures++; return `  FAIL: ${what}`; } return null; };
const results = new Set();
const v = app.versions;
console.log(`Electron ${v.electron}: Chromium ${v.chrome}, V8 ${v.v8}, Node ${v.node} (${process.platform}-${process.arch})\n`);
const describe = (name, r, indent = "") => {
  const lines = [];
  if (r.error) { failures++; lines.push(`${indent}## ${name}\n${indent}  FAIL: ${r.error.split("\n").slice(0, 3).join(" | ")}`); return lines; }
  const realm = r.realm;
  const lacks = Object.entries(r.engine ?? realm?.engine ?? {}).filter(([, ok]) => !ok).map(([k]) => k);
  lines.push(`${indent}## ${name}`);
  if (realm) {
    lines.push(`${indent}  realm: process.type ${realm.processType ?? "-"}, Node ${realm.node ?? "-"}, crossOriginIsolated ${realm.crossOriginIsolated ?? "-"}, SharedArrayBuffer ${realm.sharedArrayBuffer}, Worker ${realm.worker}, WebGPU ${realm.webgpu}`);
    const claims = realm.engine["cross-origin-isolation"], truth = nodeRealm(realm) || realm.crossOriginIsolated === true;
    const bad = check(claims === truth, `detectCapabilities claims cross-origin-isolation ${claims}; this realm ${truth ? "can" : "cannot"} share memory with its threads`);
    if (bad) lines.push(indent + bad);
  }
  lines.push(`${indent}  engine lacks: ${lacks.join(", ") || "nothing"}`);
  const laneFails = (r.rows ?? []).filter((row) => row.includes(": FAIL"));
  const refused = (r.rows ?? []).filter((row) => row.includes(": refused"));
  lines.push(`${indent}  lane: ${(r.rows ?? []).length - laneFails.length - refused.length} ok, ${refused.length} refused, ${laneFails.length} failed`);
  for (const row of laneFails) { failures++; lines.push(`${indent}  FAIL ${row}`); }
  if (r.ring) {
    const expect = r.engine["shared-memory"] && r.engine["cross-origin-isolation"] ? "shared" : "off";
    lines.push(`${indent}  task ring: ${r.ring.error ? `error: ${r.ring.error}` : `threads=${r.ring.threads}`}`);
    const bad = check(!r.ring.error && r.ring.threads === expect, `task ring threads=${r.ring.threads ?? "error"}, expected ${expect}`);
    if (bad) lines.push(indent + bad);
  }
  if (r.threads && realm) {
    const can = realm.engine["shared-memory"] && (nodeRealm(realm) || realm.crossOriginIsolated === true);
    if (r.threads.error) {
      lines.push(`${indent}  threads probe: refused: ${r.threads.error.split("\n")[0].slice(0, 160)}`);
      const bad = check(!can, "the threads probe failed where the realm can share memory");
      if (bad) lines.push(indent + bad);
    } else {
      results.add(r.threads.result);
      lines.push(`${indent}  threads probe: ran on ${r.threads.environment} workers: ${r.threads.result}`);
      const bad = check(can, "the threads probe ran where the realm cannot share memory");
      if (bad) lines.push(indent + bad);
      const pool = check(r.threads.environment === (nodeRealm(realm) ? "node" : "browser"), `startWasmGcThreads picked ${r.threads.environment} workers in a ${nodeRealm(realm) ? "Node" : "web"} realm`);
      if (pool) lines.push(indent + pool);
    }
  }
  return lines;
};
for (const r of layers) {
  for (const l of describe(r.layer, r)) console.log(l);
  if (r.worker) for (const l of describe("its module Worker", r.worker, "  ")) console.log(l);
  console.log("");
}
if (results.size > 1) { failures++; console.log(`FAIL: the threads probe gave ${results.size} different results: ${[...results].join(" / ")}`); }
console.log(failures ? `electron lanes: ${failures} failure(s)` : "electron lanes: every layer agrees");
process.exitCode = failures ? 1 : 0;
