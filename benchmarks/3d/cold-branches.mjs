// How much of a split module's first half is branches the recorded visit never took, inside functions it ran.
//
//   SCRIPTC_WASMGC_NAMED=1 node benchmarks/3d/build-wasm.mjs three <dir>/named.wasm --compile-packages three
//   node benchmarks/3d/cold-branches.mjs <dir> --tool <wasmshake> [--meshes 100] [--frames 60] [--min-arm 1]
//
// <dir>/named.wasm is a release build of a scene that kept its function names. One visit records the functions that run,
// the module is split by that recording as `--split` does, and a second visit of the same scene records the branches of
// the first half (`wasmshake instrument --branch-sites`). Then, against that first half, raw and Brotli 11:
//
//   gross   every branch not taken is gone: no way of moving them can save more
//   net     every one that can move is the call that would reach it, with the locals it reads and writes. The module is
//           valid, and traps where a moved branch is reached
//   closed  net, without what only the moved branches named, and with the exports they would need
//   control the first half with nothing moved, without what it does not use (types, mostly: the split copies them all).
//           `closed` leaves that out as well, so what the branches are worth is `closed` against this one
//
// Each of the four then runs the scene again and has to answer the same checksum. The tool is vendor/wasmshake
// (UPSTREAM.md there says how to build it). Files stay in <dir>.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2), opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const dir = path.resolve(args[0] ?? "."), tool = opt("tool"), meshes = Number(opt("meshes", 100)), frames = Number(opt("frames", 60));
if (!tool || !fs.existsSync(path.join(dir, "named.wasm"))) { console.error("cold-branches.mjs <dir with named.wasm> --tool <wasmshake>"); process.exit(2); }
const { chromium } = createRequire(import.meta.url)("playwright");
const { recordingModule, recordedFunctions, splitModule, withoutNames } = await import("../../packages/compiler/dist/backend/wasmgc/split.js");
const at = (file) => path.join(dir, file), ENGINE = { builtins: ["js-string"], importedStringConstants: "'" };
const run = (...a) => { const r = spawnSync(tool, a, { encoding: "utf8", maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`${a[0]}: ${r.stderr}`); return JSON.parse(r.stdout); };
const brotli = (b) => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 22 } }).length;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://x"), file = pathname.startsWith("/lane/") ? at(path.basename(pathname)) : path.join(root, decodeURIComponent(pathname));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

/** In the page: the instrumented instance's marks, in the form `cold-branches --profile` reads. */
const marks = () => {
  const e = window.marked, bits = (words, n) => { const out = []; for (let w = 0; w * 64 < n; w++) { const x = BigInt.asUintN(64, words(w)); for (let i = 0; i < 64; i++) if (x >> BigInt(i) & 1n) out.push(w * 64 + i); } return out; };
  const sites = e.__wasmshake_num_blocks();
  return { executed_funcs: bits(e.__wasmshake_get_mask, e.__wasmshake_num_funcs()),
    block_trace: { min_func: e.__wasmshake_block_min_func(), min_arm: e.__wasmshake_block_min_arm(), num_sites: sites, executed_sites: bits(e.__wasmshake_get_block_mask, sites) } };
};
async function visit(file, after) {
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader"] });
  const page = await browser.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async (...a) => { const r = await instantiate.apply(WebAssembly, a), e = (r.instance ?? r).exports; if (e.__wasmshake_get_mask) window.marked = e; return r; };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/benchmarks/3d/page/load.html?lane=wasm&wasm=/lane/${file}&host=/packages/compiler/dist/backend/wasmgc/host.js&cold=call`);
  await page.waitForFunction(() => typeof window.load === "function");
  const { checksum } = await page.evaluate(([m, f]) => window.load(m, f), [meshes, frames]).catch((e) => { throw new Error(`${file}: ${e.message} ${errors.join(" | ")}`); });
  const result = after ? await page.evaluate(after) : null;
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1500))]);   // (pending GPU work can hold the browser for seconds)
  return { checksum, result };
}

const named = new Uint8Array(fs.readFileSync(at("named.wasm"))), whole = withoutNames(named), recording = recordingModule(named);
fs.writeFileSync(at("recording.wasm"), recording);
const flags = await visit("recording.wasm", () => window.ran());
const ran = recordedFunctions(recording, (i) => flags.result[i]);
const split = splitModule(named, ran, { file: (k) => `first.cold${k}.wasm` });
fs.writeFileSync(at("first.wasm"), split.first);
split.parts.forEach((p) => fs.writeFileSync(at(p.file), p.bytes));
run("instrument", at("first.wasm"), "--branch-sites", "-o", at("branches.wasm"), "--report-json");
const branches = await visit("branches.wasm", marks);
fs.writeFileSync(at("branches.json"), JSON.stringify(branches.result));
const kinds = ["gross", "net", "closed"], file = (kind) => at(`${kind}.wasm`);
const report = run("cold-branches", at("first.wasm"), `--profile=${at("branches.json")}`, `--min-arm=${opt("min-arm", 1)}`, "-o", file("gross"), `--net-out=${file("net")}`, `--closure-out=${file("closed")}`);

const shaken = spawnSync(tool, ["shake", at("first.wasm"), "-o", file("control"), "--quiet"], { encoding: "utf8" });
if (shaken.status !== 0) throw new Error(`shake: ${shaken.stderr}`);

const size = (b) => ({ raw: b.length, brotli: brotli(b) }), first = size(split.first), change = (a, b) => `${a > b ? "+" : "-"}${Math.abs(100 * (1 - a / b)).toFixed(1)}%`;
console.log(JSON.stringify(report));
const w = size(whole);
console.log(`whole ${w.raw} B, Brotli ${w.brotli}; first module of today's split ${first.raw} B, Brotli ${first.brotli}`);
console.log(`functions that ran: ${report.ranFuncs}, ${report.ranBytes} B, of which ${report.coldBytes} B (${(100 * report.coldBytes / report.ranBytes).toFixed(0)}%) are branches not taken`);
const sizes = {};
for (const kind of [...kinds, "control"]) {
  const bytes = fs.readFileSync(file(kind)), s = sizes[kind] = size(bytes);
  new WebAssembly.Module(bytes, ENGINE);
  const { checksum } = await visit(`${kind}.wasm`);
  if (checksum !== flags.checksum || checksum !== branches.checksum) throw new Error(`${kind}: checksum ${checksum}, not ${flags.checksum}`);
  console.log(`${kind.padEnd(7)} ${s.raw} B (${change(s.raw, first.raw)}), Brotli ${s.brotli} (${change(s.brotli, first.brotli)}); runs, checksum ${checksum}`);
}
console.log(`the branches' own part, closed against control: ${change(sizes.closed.raw, sizes.control.raw)}, Brotli ${change(sizes.closed.brotli, sizes.control.brotli)}`);
process.exit(0);
