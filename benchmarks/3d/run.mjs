// The scene benchmark in headless Chromium, on WebGL through SwiftShader: each lane's script time per frame (median
// and p95 over every timed frame of every page) at each mesh count, and each WasmGC lane's ratio to the JavaScript lane
// of the same library. GPU time on SwiftShader means nothing; only the frame call's own time is measured.
//
//   node benchmarks/3d/run.mjs --js three=benchmarks/3d/out/three.js --wasm three.wasm=benchmarks/3d/out/three.wasm
//     [--modules three.wasm=benchmarks/3d/out/three-modules.js] [--host three.wasm=<host.js>] [--counts 1000,10000] [--pages 2] [--warmup 30]
//     [--frames 60] [--interleave] [--count] [--profile [--profile-match <regex>]] [--receipt <name>] [--no-check]
//     [--kernels <lane>=gpu|verify|cpu|auto ...] [--gpu-time] [--hardware] [--channel <name>]
//
// --kernels serves a WasmGC lane's kernel sidecars (`<wasm stem>.kernels.json` and `.wgsl`, written by a build that
// uses scriptw/kernel, as recipes/lite-billboard.intrinsics.json does) through a kernel host on the program's own
// WebGPU device; `verify` also checks every GPU run against the CPU reference. `auto` lets the kernel host choose, per
// upload site, the kernel or the program's own loop, whichever it measures to cost less script time (its `autoChoice`
// "measured"). --gpu-time times each frame twice: its script time (the frame call), and until the device has finished
// the work the frame queued (onSubmittedWorkDone, whose own latency for an empty queue is reported as the floor). The
// WebGPU adapter is recorded either way.
// --hardware launches without the SwiftShader flags, so WebGPU (and WebGL) get the machine's own GPU; by default the
// SwiftShader flags give WebGPU SwiftShader's adapter too.
//
// --interleave runs page p of every lane before page p + 1 of any (otherwise each lane's pages run back to back), so a
// slow stretch of the machine spreads over every lane instead of landing on one.
//
// --host gives a lane another build of the host than packages/compiler/dist's (an A/B of host-side code over one module);
// it is served from the repository, so its relative imports resolve beside it.
//
// --profile records a CPU profile of each lane's timed frames (one page) and prints the functions with the most self
// time, and the share of those whose name matches --profile-match. Build the WasmGC lanes with SCRIPTC_WASMGC_NAMED=1 so
// a release module keeps its function names.
//
// A lane is `<lib>` (its JavaScript build) or `<lib>.<variant>` (a WasmGC build); --count loads each WasmGC lane once
// with its host imports counted and prints the calls per frame.
//
// Every count ends with a check (`--no-check` skips it): one page per lane, never a timed one, records the bytes the
// lane uploads to the GPU and the pixels it draws, and a lane that differs from its JavaScript lane fails the run (see
// `checking` below). BENCH_TRACE=1 prints each page's first GPU uploads, shader modules, pipelines, passes, bindings,
// draws and mapped-range unmaps, for comparing two lanes that draw differently; BENCH_WARNINGS=1 also records console
// warnings (WebGPU validation messages) as errors.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const named = (spec) => { const i = spec.indexOf("="); return { name: spec.slice(0, i), file: spec.slice(i + 1) }; };
const meshCounts = opt("counts", "1000,10000").split(",").map(Number);
const pages = Number(opt("pages", 2)), warmup = Number(opt("warmup", 30)), frames = Number(opt("frames", 60));
const counting = args.includes("--count"), interleave = args.includes("--interleave");
const profiling = args.includes("--profile");
const profileMatch = new RegExp(opt("profile-match", "^$"));
const host = "packages/compiler/dist/backend/wasmgc/host.js";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
// The repository only, on the loopback interface.
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const modulesOf = new Map(all("modules").map(named).map(({ name, file }) => [name, `&modules=/${file}`]));
// `--host <lane>=<file>`: that lane loads another build of the host (an A/B of host-side code over one module).
const hostOf = new Map(all("host").map(named).map(({ name, file }) => [name, file]));
const kernelsOf = new Map(all("kernels").map(named).map(({ name, file }) => [name, `&kernels=${file}`]));
const gpuTime = args.includes("--gpu-time");
// `--class-sites-out <file>`: a recording class-site module's per-site table ("{n}" in the name becomes the mesh count).
const classSitesOut = opt("class-sites-out", null);
// The check (unless --no-check): after a count's timed pages, one more page per lane with `check=1` builds the scene,
// runs the warmup frames, and answers its uploads (each GPU buffer's bytes as uploads left them, and a digest of texture
// uploads) and the pixels of one more frame. A lane whose uploads or pixels differ from its library's JavaScript lane
// prints UPLOADS or PIXELS, one that drew only the clear colour where the JavaScript lane drew prints NOTHING DRAWN, and
// the run exits 1. Timed pages never install the capture.
const checking = !args.includes("--no-check") && !counting && !profiling;
let checkFailed = false;
const lanes = [
  ...(counting ? [] : all("js").map(named).map(({ name, file }) => ({ name, query: `lane=js&js=/${file}` }))),
  ...all("wasm").map(named).map(({ name, file }) => ({ name, query: `lane=wasm&wasm=/${file}&host=/${hostOf.get(name) ?? host}${counting ? "&count=1" : ""}${modulesOf.get(name) ?? ""}${kernelsOf.get(name) ?? ""}` })),
];
// WebGL through SwiftShader, and WebGPU (Babylon Lite needs it) on SwiftShader's adapter.
const hardware = args.includes("--hardware");
// --channel: a browser installed on the machine in place of Playwright's own (`chrome`: Google Chrome), as Playwright's
// launch option of that name.
const browser = await chromium.launch({ ...(opt("channel") ? { channel: opt("channel") } : {}), args: hardware ? ["--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] });
const errors = [];
async function open(lane, n) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`${lane.name}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || (process.env.BENCH_WARNINGS && m.type() === "warning")) errors.push(`${lane.name}: console.${m.type()} ${m.text()}`); });
  // BENCH_TRACE=1: the page's first GPU uploads and draws, printed per lane (a debugging aid for lanes that differ).
  if (process.env.BENCH_TRACE) {
    page.on("console", (m) => { if (m.text().startsWith("gpu-trace ")) console.log(`${lane.name} ${m.text()}`); });
    await page.addInitScript(() => {
      let left = 400;
      const log = (...a) => { if (left-- > 0) console.log("gpu-trace " + a.join(" ")); };
      const floats = (d, off, n) => { try { const b = ArrayBuffer.isView(d) ? d : new Uint8Array(d); const u = new Uint8Array(b.buffer, b.byteOffset + (off ?? 0) * (ArrayBuffer.isView(d) ? d.BYTES_PER_ELEMENT ?? 1 : 1), Math.min(16, b.byteLength)); return Array.from(new Float32Array(u.slice().buffer, 0, Math.min(4, u.length >> 2))).map((x) => x.toPrecision(5)).join(","); } catch (e) { return "?" + e.message; } };
      const Q = GPUQueue.prototype, wb = Q.writeBuffer, wt = Q.writeTexture;
      Q.writeBuffer = function (buf, o, d, dofs, size) { log("writeBuffer", buf.label ?? "", "at", o, Object.prototype.toString.call(d).slice(8, -1), "len", d.byteLength, "dofs", dofs, "size", size, "f32", floats(d, dofs)); return wb.apply(this, arguments); };
      Q.writeTexture = function (dst, d, layout, size) { log("writeTexture", Object.prototype.toString.call(d).slice(8, -1), "bytes", Array.from(new Uint8Array(ArrayBuffer.isView(d) ? d.buffer : d, ArrayBuffer.isView(d) ? d.byteOffset : 0, Math.min(8, d.byteLength))).join(","), JSON.stringify(size)); return wt.apply(this, arguments); };
      const hash = (t) => { let h = 0x811c9dc5; for (let k = 0; k < t.length; k++) h = Math.imul(h ^ t.charCodeAt(k), 16777619); return (h >>> 0).toString(16); };
      const D = GPUDevice.prototype, csm = D.createShaderModule, crp = D.createRenderPipeline;
      D.createShaderModule = function (desc) { console.log("gpu-trace shader " + hash(desc.code) + " " + desc.code.length + " " + JSON.stringify(desc.code)); return csm.apply(this, arguments); };
      D.createRenderPipeline = function (desc) { const c = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) && v.constructor && v.constructor.name.startsWith("GPU")) ? v.constructor.name : v); console.log("gpu-trace pipeline " + c({ vertex: desc.vertex, fragment: desc.fragment, primitive: desc.primitive, depthStencil: desc.depthStencil, multisample: desc.multisample })); return crp.apply(this, arguments); };
      const B = GPUBuffer.prototype, gmr = B.getMappedRange, um = B.unmap, mapped = new WeakMap();
      B.getMappedRange = function (...a) { const r = gmr.apply(this, a); mapped.set(this, [...(mapped.get(this) ?? []), r]); return r; };
      B.unmap = function () { for (const r of mapped.get(this) ?? []) log("unmap", this.label ?? "", this.size, "range", r.byteLength, "bytes", Array.from(new Uint8Array(r, 0, Math.min(12, r.byteLength))).join(",")); mapped.delete(this); return um.apply(this); };
      const E = GPUCommandEncoder.prototype, brp = E.beginRenderPass, cbg = D.createBindGroup;
      const c2 = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) && v.constructor && v.constructor.name.startsWith("GPU")) ? `${v.constructor.name}${v.label ? ":" + v.label : ""}${v.size !== undefined ? "/" + v.size : ""}` : v);
      E.beginRenderPass = function (desc) { log("pass", c2(desc)); return brp.apply(this, arguments); };
      D.createBindGroup = function (desc) { log("bindGroup", c2(desc)); return cbg.apply(this, arguments); };
      const RP = GPURenderPassEncoder.prototype;
      for (const m of ["setBindGroup", "setVertexBuffer", "setIndexBuffer", "setViewport", "setScissorRect", "setPipeline", "setBlendConstant", "setStencilReference"]) { const f = RP[m]; RP[m] = function (...a) { log(m, c2(a.map((x) => (ArrayBuffer.isView(x) ? Array.from(x) : x)))); return f.apply(this, a); }; }
      const R = GPURenderPassEncoder.prototype, dr = R.draw, dri = R.drawIndexed;
      R.draw = function (...a) { log("draw", a.join(",")); return dr.apply(this, a); };
      R.drawIndexed = function (...a) { log("drawIndexed", a.join(",")); return dri.apply(this, a); };
    });
  }
  await page.goto(`${origin}/benchmarks/3d/page/index.html?${lane.query}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
    .catch((e) => { throw new Error(`${lane.name} never got ready: ${errors.filter((x) => x.startsWith(lane.name)).slice(0, 3).join(" | ") || e.message}`); });
  await page.evaluate((count) => window.bench.setup(count), n);
  return page;
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const k = s.length; return k ? (k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2) : NaN; };
const p95 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]; };

const probe = await browser.newPage();
await probe.goto(`${origin}/benchmarks/3d/page/index.html?${lanes.find((l) => l.query.startsWith("lane=js"))?.query ?? lanes[0].query}`);
await probe.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }).catch(() => {});
const renderer = await probe.evaluate(() => window.bench?.webgl()).catch(() => null);
await probe.close();
const result = { date: new Date().toISOString(), browser: browser.version(), hardware, webgl: renderer, pages, warmup, frames, lanes: lanes.map((l) => l.name), counts: {} };
// A class-site experiment build says which mode and profile made it (<module>.class-sites.json, written by the compiler).
// A profile-guided build (<module>.specialization.json, mode "profile") likewise names its site profile.
const sidecar = (file) => { try { return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")); } catch { return undefined; } };
const builds = Object.fromEntries(all("wasm").map(named).flatMap(({ name, file }) => {
  const classSites = sidecar(`${file}.class-sites.json`), spec = sidecar(`${file}.specialization.json`);
  const siteProfile = spec?.mode === "profile" && spec.profile ? { profile: path.basename(spec.profile.path), sha256: spec.profile.sha256, counters: spec.counters,
    guarded: Object.fromEntries(Object.entries(spec.totals ?? {}).map(([k, v]) => [k, v.guarded])) } : undefined;
  return classSites || siteProfile ? [[name, { module: path.basename(file), bytes: fs.statSync(path.join(root, file)).size, ...(classSites ? { classSites } : {}), ...(siteProfile ? { siteProfile } : {}) }]] : [];
}));
if (Object.keys(builds).length) result.builds = builds;
console.log(`webgl: ${renderer}`);

for (const n of meshCounts) {
  const row = (result.counts[n] = {});
  // --interleave: page p of every lane before page p + 1 of any, so drift on the machine spreads over all lanes.
  const runs = new Map(lanes.map((lane) => [lane, { times: [], checksum: null, calls: null, guards: [], sites: null, done: [], floor: [], gpu: null }]));
  const order = interleave && !counting && !profiling
    ? Array.from({ length: pages }, (_, p) => lanes.map((lane) => [lane, p])).flat()
    : lanes.flatMap((lane) => Array.from({ length: counting || profiling ? 1 : pages }, (_, p) => [lane, p]));
  for (const [lane, p] of order) {
    const run = runs.get(lane), times = run.times;
    {
      const page = await open(lane, n);
      const cdp = profiling ? await page.context().newCDPSession(page) : null;
      if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 100 }); await page.evaluate((w) => window.bench.run(w, 0), warmup); await cdp.send("Profiler.start"); }
      const r = gpuTime && !counting && !profiling ? await page.evaluate(([w, f]) => window.bench.runGpu(w, f), [warmup, frames])
        : await page.evaluate(([w, f]) => window.bench.run(w, f), [counting ? 5 : profiling ? 0 : warmup, counting ? 10 : frames]);
      if (r.done) { run.done.push(...r.done); run.floor.push(...r.floor); }
      run.gpu = await page.evaluate(() => window.bench.gpuInfo?.() ?? null);
      if (cdp) {
        const { profile } = await cdp.send("Profiler.stop");
        const self = new Map(), byId = new Map(profile.nodes.map((x) => [x.id, x]));
        profile.samples.forEach((id, i) => { const f = byId.get(id).callFrame; const k = f.functionName || `(${f.url.split("/").pop() || "program"})`; self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0)); });
        const total = [...self.values()].reduce((a, b) => a + b, 0), top = [...self].sort((a, b) => b[1] - a[1]);
        const matched = top.filter(([k]) => profileMatch.test(k)).reduce((a, [, v]) => a + v, 0);
        console.log(`profile ${lane.name} @${n}: ${(100 * matched / total).toFixed(1)}% in /${profileMatch.source}/; top: ${top.slice(0, 12).map(([k, v]) => `${k} ${(100 * v / total).toFixed(1)}%`).join(", ")}`);
      }
      times.push(...r.times);
      run.checksum = r.checksum;
      run.calls = r.calls;
      if (r.guards) run.guards.push(r.guards);
      if (r.sites) run.sites = r.sites;
      await page.close();
    }
  }
  const checks = new Map();
  if (checking) for (const lane of lanes) {
    const page = await open({ ...lane, query: `${lane.query}&check=1` }, n);
    const r = await page.evaluate((w) => window.bench.run(w, 2), warmup);
    const uploads = await page.evaluate(() => window.bench.uploads());
    const pixels = await page.evaluate(() => window.bench.pixels());
    checks.set(lane, { checksum: r.checksum, uploads, pixels });
    await page.close();
  }
  for (const lane of lanes) {
    const { times, checksum, calls, guards, sites, done, floor, gpu } = runs.get(lane);
    row[lane.name] = counting
      ? { callsPerFrame: Object.values(calls).reduce((a, b) => a + b, 0) / 10, calls: Object.fromEntries(Object.entries(calls).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v / 10])), checksum }
      : { median: median(times), p95: p95(times), checksum, ...(done.length ? { done: { median: median(done), p95: p95(done) }, floor: median(floor) } : {}), ...(gpu ? { gpu } : {}) };
    if (checks.has(lane)) row[lane.name].check = checks.get(lane);
    // A guarded class-site module's guard hits and misses per timed frame (mean over pages).
    if (guards.length) row[lane.name].guards = { hits: guards.reduce((a, g) => a + g.hits, 0) / guards.length, misses: guards.reduce((a, g) => a + g.misses, 0) / guards.length };
    if (sites && classSitesOut) fs.writeFileSync(classSitesOut.replace("{n}", String(n)), JSON.stringify({ lane: lane.name, meshes: n, ...sites }) + "\n");
  }
  const base = (name) => row[name.split(".")[0]];
  const line = lanes.map((l) => {
    const r = row[l.name];
    if (counting) return `${l.name}: ${r.callsPerFrame} host calls per frame  ${Object.entries(r.calls).slice(0, 6).map(([k, v]) => `${k}=${v}`).join(" ")}`;
    const b = base(l.name), ratio = b && b !== r ? ` ×${(r.median / b.median).toFixed(2)}` : "";
    const same = b && b !== r && b.checksum !== r.checksum ? ` CHECKSUM ${r.checksum} vs ${b.checksum}` : "";
    const guard = r.guards ? ` [guards ${Math.round(r.guards.hits)} hit / ${Math.round(r.guards.misses)} miss per frame]` : "";
    let check = "";
    if (b && b !== r && b.check && r.check) {
      const u = r.check.uploads, bu = b.check.uploads, px = r.check.pixels, bp = b.check.pixels;
      // A kernel lane's GPU buffers include the kernel host's own, and its output reaches the scene's buffers by device
      // copies the capture does not see: its pixels are compared, its uploads are not.
      if (!kernelsOf.has(l.name) && (u.digest !== bu.digest || u.textureDigest !== bu.textureDigest)) check += ` UPLOADS ${u.buffers} buffers ${u.bytes} B ${u.digest}/${u.textureDigest} vs ${bu.buffers} buffers ${bu.bytes} B ${bu.digest}/${bu.textureDigest}`;
      if (bp.drawn > 0 && px.drawn === 0) check += " NOTHING DRAWN";
      else if (bp.drawn > 0 && px.hash !== bp.hash) check += ` PIXELS ${px.hash} (${px.drawn} drawn) vs ${bp.hash} (${bp.drawn})`;
      if (check) checkFailed = true;
    }
    const doneText = r.done ? ` done ${r.done.median.toFixed(3)} (p95 ${r.done.p95.toFixed(3)}, floor ${r.floor.toFixed(3)})` : "";
    return `${l.name}: ${r.median.toFixed(3)} ms (p95 ${r.p95.toFixed(3)})${ratio}${same}${guard}${check}${doneText}`;
  });
  console.log(`${String(n).padEnd(6)} ${line.join("  ")}`);
}
result.errors = errors;
if (errors.length) console.log(`errors: ${errors.slice(0, 5).join(" | ")}`);
const receipt = opt("receipt", null);
if (receipt) { fs.mkdirSync(path.join(here, "receipts"), { recursive: true }); fs.writeFileSync(path.join(here, "receipts", `${receipt}.json`), JSON.stringify(result, null, 1) + "\n"); }
if (checkFailed) { console.log("check: a lane's uploads or pixels differ from its JavaScript lane's"); process.exitCode = 1; }
// A browser that never finishes closing (a page with GPU work still pending) must not keep the run alive once the
// receipt is written: the close gets 10 s.
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 10000))]);
server.close();
process.exit();
