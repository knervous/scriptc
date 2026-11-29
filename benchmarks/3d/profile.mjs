// A CPU profile of one scene lane's timed frames in headless Chromium: the top functions by self and inclusive time.
// Build the module with function names kept (SCRIPTC_WASMGC_NAMED=1 node benchmarks/3d/build-wasm.mjs ...) to read it.
//
//   node benchmarks/3d/profile.mjs (--js <file> | --wasm <file> [--modules <file>]) [--count 10000] [--frames 120] [--top 30] [--callees <function>] [--callers <function>] [--save <file>] [--chromium-arg <arg>]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const n = Number(opt("count", 10000)), frames = Number(opt("frames", 120)), top = Number(opt("top", 30));
const host = "packages/compiler/dist/backend/wasmgc/host.js";
const query = opt("js", null) ? `lane=js&js=/${opt("js")}` : `lane=wasm&wasm=/${opt("wasm")}&host=/${host}${opt("modules", null) ? `&modules=/${opt("modules")}` : ""}`;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
// --chromium-arg <arg> (repeatable): an extra browser flag, e.g. `--js-flags=--no-wasm-inlining` to keep every compiled
// helper in its own frame (slower, but each function's time stays its own).
const extra = args.flatMap((a, i) => (a === "--chromium-arg" ? [args[i + 1]] : []));
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", ...extra] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error(`pageerror: ${e.message}`));
await page.goto(`http://127.0.0.1:${server.address().port}/benchmarks/3d/page/index.html?${query}`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
await page.evaluate((count) => window.bench.setup(count), n);
await page.evaluate(() => window.bench.run(30, 30));
const cdp = await page.context().newCDPSession(page);
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 50 });
await cdp.send("Profiler.start");
const r = await page.evaluate((f) => window.bench.run(0, f), frames);
const { profile } = await cdp.send("Profiler.stop");
await browser.close();
server.close();
// --save <file>: the raw CPU profile and the timed frames' times, for a caller's own analysis.
if (opt("save", null)) fs.writeFileSync(opt("save"), JSON.stringify({ count: n, frames, times: r.times, profile }));

const byId = new Map(profile.nodes.map((node) => [node.id, node]));
const parent = new Map();
for (const node of profile.nodes) for (const c of node.children ?? []) parent.set(c, node.id);
const self = new Map(), incl = new Map();
let total = 0;
const nameOf = (node) => node.callFrame.functionName || "(anonymous)";
profile.samples.forEach((id, i) => {
  const dt = profile.timeDeltas[i] ?? 0, node = byId.get(id), name = nameOf(node);
  if (name === "(idle)" || name === "(program)") return;
  total += dt;
  self.set(name, (self.get(name) ?? 0) + dt);
  // Inclusive: each function once per sample, however deep it recurses.
  const seen = new Set();
  for (let at = id; at !== undefined; at = parent.get(at)) {
    const nm = nameOf(byId.get(at));
    if (nm === "(root)" || seen.has(nm)) continue;
    seen.add(nm);
    incl.set(nm, (incl.get(nm) ?? 0) + dt);
  }
});
const pct = (t) => `${(100 * t / total).toFixed(1).padStart(5)}%`;
const times = r.times.slice().sort((a, b) => a - b);
console.log(`${n} meshes, ${frames} frames: median ${times[times.length >> 1].toFixed(3)} ms; ${(total / 1000).toFixed(1)} ms sampled`);
console.log("   self   incl  function");
for (const [name, t] of [...self].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${pct(t)} ${pct(incl.get(name) ?? 0)}  ${name}`);
console.log("\nby inclusive time:");
for (const [name, t] of [...incl].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${pct(self.get(name) ?? 0)} ${pct(t)}  ${name}`);

// --callees <name>: what a function's inclusive time is spent in (its direct callees, by inclusive time).
const of = opt("callees", null);
if (of) {
  const under = new Map();
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] ?? 0;
    const chain = [];
    for (let at = id; at !== undefined; at = parent.get(at)) chain.push(nameOf(byId.get(at)));
    const j = chain.lastIndexOf(of);
    if (j < 0) return;
    const callee = j === 0 ? "(self)" : chain[j - 1];
    under.set(callee, (under.get(callee) ?? 0) + dt);
  });
  console.log(`\ncallees of ${of}:`);
  for (const [name, t] of [...under].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${pct(t)}  ${name}`);
}

// --callers <name>: who a function's self time is spent under (its direct callers, by the function's self time).
const by = opt("callers", null);
if (by) {
  const over = new Map();
  profile.samples.forEach((id, i) => {
    const node = byId.get(id);
    if (nameOf(node) !== by) return;
    const up = parent.get(id), caller = up === undefined ? "(root)" : nameOf(byId.get(up));
    over.set(caller, (over.get(caller) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  console.log(`\ncallers of ${by} (its self time):`);
  for (const [name, t] of [...over].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${pct(t)}  ${name}`);
}
