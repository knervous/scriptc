// What a page pays before its first frame: each lane's module size (raw, gzip, brotli) and the time of each load phase in
// headless Chromium, on a fresh browser process per visit, lanes interleaved, medians over the visits.
//
//   node benchmarks/3d/load.mjs --lane <name>=<file.js|file.wasm> [--lane ...] [--visits 7] [--meshes 100] [--frames 60]
//     [--stream] [--again] [--cpu <throttle>] [--js-flags <flags>] [--host <host.js>] [--no-sizes] [--receipt <name>]
//     [--record <file.json>] [--cold-on-call] [--net <Mbit/s>,<round trip ms>]
//
// --record: the one lane is a module built with experimentalColdSplit "record"; one visit runs it, and the functions it
// reached are written to the file, which a build then takes as experimentalColdSplit. --cold-on-call loads a split
// module's second half only when a call needs it. Files are named from the repository root. A .js lane is a scene's JavaScript build (build-js.mjs), a .wasm lane its
// WasmGC build with the library compiled in (build-wasm.mjs --compile-packages). `total` is every phase from the end of
// the download to the end of the first frame. --stream compiles with compileStreaming. --again visits each lane twice in
// one browser profile, waits for the engine to write its code cache after the first visit, and reports the second visit
// (it implies --stream, the only way Chromium caches a module's code). --cpu slows the page's main thread by a factor.
// --net gives the page a connection of that speed, with every file gzipped on the wire (it implies --stream), and `total`
// then includes the downloads.
// The visits run one at a time, so nothing else should run beside them; the sizes are compressed in parallel after the
// last one (--no-sizes leaves gzip and brotli out).
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const VALUED = ["lane", "visits", "meshes", "frames", "cpu", "js-flags", "host", "receipt", "record", "net"], PLAIN = ["stream", "again", "no-sizes", "cold-on-call"];
for (let i = 0; i < args.length; i++) {
  const name = args[i].replace(/^--/, "");
  if (VALUED.includes(name) && args[i] !== name && i + 1 < args.length) i++;
  else if (!PLAIN.includes(name) || args[i] === name) { console.error(`load.mjs: ${args[i]}: not an option, or an option without its value (values follow as their own word)`); process.exit(2); }
}
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const lanes = args.flatMap((a, i) => (a === "--lane" ? [args[i + 1]] : [])).map((spec) => {
  const i = spec.indexOf("="), file = path.resolve(root, spec.slice(i + 1));
  return { name: spec.slice(0, i), file, wasm: file.endsWith(".wasm") };
});
const visits = Number(opt("visits", 7)), meshes = Number(opt("meshes", 100)), frames = Number(opt("frames", 60)), cpu = Number(opt("cpu", 1));
const net = opt("net")?.split(",").map(Number) ?? null, zipped = new Map();
const again = args.includes("--again"), stream = again || net !== null || args.includes("--stream");
const host = opt("host", "packages/compiler/dist/backend/wasmgc/host.js");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" };

// The repository, and under /lane/<n>/ the folder each lane's file is in (a build may live outside it), on the loopback interface.
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x"), lane = /^\/lane\/(\d+)\/([^/]+)$/.exec(url.pathname);
  const file = lane ? lanes[Number(lane[1])] && path.join(path.dirname(lanes[Number(lane[1])].file), decodeURIComponent(lane[2])) : path.join(root, decodeURIComponent(url.pathname));
  if (!file || (!lane && !file.startsWith(root + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const stat = fs.statSync(file);
  if (net) {
    if (!zipped.has(file)) zipped.set(file, zlib.gzipSync(fs.readFileSync(file), { level: 9 }));
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-encoding": "gzip", "content-length": zipped.get(file).length, "cache-control": "no-store" });
    res.end(zipped.get(file));
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-length": stat.size,
    "cache-control": again ? "public, max-age=86400" : "no-store", "last-modified": stat.mtime.toUTCString() });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const launch = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader",
  ...(opt("js-flags") ? [`--js-flags=${opt("js-flags")}`] : [])] };
const query = (lane, k) => (lane.wasm ? `lane=wasm&wasm=/lane/${k}/${path.basename(lane.file)}&host=/${host}${stream ? "&how=stream" : ""}${args.includes("--cold-on-call") ? "&cold=call" : ""}` : `lane=js&js=/lane/${k}/${path.basename(lane.file)}${stream ? "&how=stream" : ""}`);

async function visit(context, lane, k, settle = false) {
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (cpu > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await page.goto(`${origin}/benchmarks/3d/page/load.html?${query(lane, k)}`);
  await page.waitForFunction(() => typeof window.load === "function", null, { timeout: 30000 });
  if (net) await (await context.newCDPSession(page)).send("Network.emulateNetworkConditions", { offline: false, latency: net[1], downloadThroughput: net[0] * 125000, uploadThroughput: net[0] * 125000 });
  const r = await page.evaluate(([m, f]) => window.load(m, f), [meshes, frames]).catch((e) => { throw new Error(`${lane.name}: ${e.message} ${errors.join(" | ")}`); });
  if (opt("record")) {
    const binary = new Uint8Array(fs.readFileSync(lane.file)), { recordedFunctions } = await import(path.resolve(root, host, "../split.js"));
    const flags = await page.evaluate(() => window.ran());
    const ran = recordedFunctions(binary, (i) => flags[i]);
    fs.writeFileSync(opt("record"), JSON.stringify(ran) + "\n");
    console.log(`${lane.name}: ${ran.functions.length} functions ran`);
  }
  // Chromium writes a module's code cache a while after the last function reached its optimized tier.
  if (settle) await page.waitForTimeout(3000);
  await page.close();
  return r;
}
// A browser with GPU work still pending can take seconds to close: it gets one, and the next visit starts a new process.
const closed = (b) => Promise.race([b.close(), new Promise((r) => setTimeout(r, 1000))]);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), k = s.length; return k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2; };

const runs = new Map(lanes.map((l) => [l, []]));
// Compressed before the first visit, so no visit waits for it.
if (net) for (const lane of lanes) for (const f of [lane.file, ...fs.readdirSync(path.dirname(lane.file)).filter((n) => n.startsWith(`${path.basename(lane.file, ".wasm")}.cold`)).map((n) => path.join(path.dirname(lane.file), n))]) zipped.set(f, zlib.gzipSync(fs.readFileSync(f), { level: 9 }));
let version = "";
for (let v = 0; v < visits; v++) for (const [k, lane] of lanes.entries()) {
  if (again) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-load-"));
    try {
      for (const second of [false, true]) {
        const context = await chromium.launchPersistentContext(profile, launch);
        version = context.browser()?.version() ?? version;
        const r = await visit(context, lane, k, !second);
        if (second) runs.get(lane).push(r);
        await context.close();   // (waited for: the second visit reads what the first one wrote)
      }
    } finally { fs.rmSync(profile, { recursive: true, force: true }); }
  } else {
    const browser = await chromium.launch(launch);
    version = browser.version();
    runs.get(lane).push(await visit(await browser.newContext(), lane, k));
    await closed(browser);
  }
}

const result = { date: new Date().toISOString(), browser: version, cpus: os.cpus()[0]?.model, visits, meshes, frames, cpu, net, stream, again, jsFlags: opt("js-flags", ""), lanes: {} };
const { BROTLI_PARAM_QUALITY, BROTLI_PARAM_LGWIN } = zlib.constants;
const sizes = new Map(await Promise.all(lanes.map(async (lane) => {
  const bytes = fs.readFileSync(lane.file);
  if (args.includes("--no-sizes")) return [lane, { raw: bytes.length }];
  const [gzip, brotli] = await Promise.all([promisify(zlib.gzip)(bytes, { level: 9 }),
    promisify(zlib.brotliCompress)(bytes, { params: { [BROTLI_PARAM_QUALITY]: 11, [BROTLI_PARAM_LGWIN]: 22 } })]);
  return [lane, { raw: bytes.length, gzip: gzip.length, brotli: brotli.length }];
})));
for (const lane of lanes) {
  const rs = runs.get(lane);
  const phases = {};
  for (const name of Object.keys(rs[0].phases)) phases[name] = { median: median(rs.map((r) => r.phases[name])), min: Math.min(...rs.map((r) => r.phases[name])), max: Math.max(...rs.map((r) => r.phases[name])) };
  const totals = rs.map((r) => Object.entries(r.phases).reduce((a, [name, ms]) => (name === "download" && !net ? a : a + ms), 0));
  // The frames after the first, summed in groups: how long the page stays slower than it will be.
  const upTo = (r, n) => r.times.slice(0, n).reduce((a, b) => a + b, 0);
  result.lanes[lane.name] = {
    bytes: sizes.get(lane),
    phases, total: { median: median(totals), min: Math.min(...totals), max: Math.max(...totals) },
    next10: median(rs.map((r) => upTo(r, 10))), next: median(rs.map((r) => upTo(r, frames))), last10: median(rs.map((r) => median(r.times.slice(-10)))),
    checksums: [...new Set(rs.map((r) => r.checksum))],
    ...(rs[0].cold ? { cold: { at: median(rs.map((r) => r.cold?.at ?? NaN)), early: rs.filter((r) => r.cold?.early).length, errors: rs.flatMap((r) => r.cold?.error ?? []) } } : {}),
  };
  const l = result.lanes[lane.name], ms = (x) => x.toFixed(1);
  console.log(`${lane.name}: ${Object.entries(l.bytes).map(([k, b]) => `${b} B ${k}`).join(", ")}; total ${ms(l.total.median)} ms (${ms(l.total.min)} to ${ms(l.total.max)}): ${Object.entries(phases).map(([n, p]) => `${n} ${ms(p.median)}`).join(", ")}; next 10 frames ${ms(l.next10)}, next ${frames} ${ms(l.next)}, a late frame ${l.last10.toFixed(2)}; checksum ${l.checksums.join("/")}${l.cold ? `; second half in place ${ms(l.cold.at)} ms after instantiation${l.cold.early ? `, called for early in ${l.cold.early} of ${rs.length} visits` : ""}${l.cold.errors.join(" ")}` : ""}`);
}
if (opt("receipt")) fs.writeFileSync(path.join(here, "receipts", `${opt("receipt")}.json`), JSON.stringify(result, null, 1) + "\n");
server.close();
process.exit();
