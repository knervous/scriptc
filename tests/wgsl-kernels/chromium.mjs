// Runs a compiled WasmGC program with its kernel sidecars in headless Chromium on WebGPU: the page instantiates the
// module with a kernel host (packages/compiler/src/backend/wgsl/kernel-host.ts) serving `scriptw:kernels`, runs the
// program's top level, and returns what it printed with the host's run reports and the adapter.
//   import { runInChromium } from "./chromium.mjs";
//   await runInChromium({ dir, stem, dist, kernels: "gpu", verify: true })
//   node chromium.mjs <dir> <stem> <compiler dist dir> [gpu|cpu|auto] [--verify] [--poison]
// `poison` fills the bytes of a resident only the device holds (kernel-host.ts); `extra` names a module beside this
// file whose `createModules({ host })` returns more host modules for the program (render-host.mjs). `tuning` is the
// kernel host's measurement knobs, `reportLimit` how many run reports it keeps (`totals` counts every run), and `args`
// adds browser flags. `serve` maps more URL prefixes to directories, and
// `query` is appended to the page's query string (for an `extra` module that reads it). `isolated` serves the page
// cross-origin isolated, so performance.now() is fine-grained. `replay` reruns each shadow kernel's last run that many
// times once the program has finished (the host's replayShadow), returned as `replay`.
// The adapter in a container without a GPU is a CPU Vulkan implementation (Dawn's SwiftShader): a correctness lane,
// never a timing lane. Playwright must be resolvable from here or through NODE_PATH.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".json": "application/json", ".wgsl": "text/plain" };
const PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
const q = new URLSearchParams(location.search);
const stem = q.get("stem");
const out = [], err = [];
try {
  const { instantiateWasmGc } = await import("/dist/backend/wasmgc/host.js");
  const { createKernelHost } = await import("/dist/backend/wgsl/kernel-host.js");
  const [bytes, manifest, wgsl] = await Promise.all([
    fetch("/out/" + stem + ".wasm").then((r) => r.arrayBuffer()),
    fetch("/out/" + stem + ".kernels.json").then((r) => r.json()),
    fetch("/out/" + stem + ".kernels.wgsl").then((r) => r.text()),
  ]);
  const host = await createKernelHost({ manifest, wgsl, kernels: q.get("kernels"), verify: q.get("verify") === "1", poison: q.get("poison") === "1", ...(q.get("device") === "program" ? { device: "program" } : {}), ...(q.get("tuning") ? { tuning: JSON.parse(q.get("tuning")) } : {}), ...(q.get("reportLimit") ? { reportLimit: Number(q.get("reportLimit")) } : {}), ...(q.get("autoChoice") ? { autoChoice: q.get("autoChoice") } : {}) });
  const extraUrl = q.get("extra") ?? "";
  const extra = extraUrl ? await (await import(extraUrl.startsWith("/") ? extraUrl : "/fixtures/" + extraUrl)).createModules({ host }) : {};
  const fmt = (v) => v.map((x) => typeof x === "string" ? x : String(x)).join(" ");
  const m = await instantiateWasmGc(new Uint8Array(bytes), { modules: { "scriptw:kernels": host.imports, ...extra }, log: (...v) => out.push(fmt(v)), error: (...v) => err.push(fmt(v)) });
  await m.main();
  while (m.pendingTimers() > 0) await new Promise((r) => setTimeout(r, 2));
  if (host.device) await host.device.queue.onSubmittedWorkDone();
  const replay = host.device && Number(q.get("replay") || 0) > 0 ? await host.replayShadow(Number(q.get("replay"))) : [];
  window.__result = { replay, stdout: out.map((l) => l + "\\n").join(""), stderr: err.map((l) => l + "\\n").join(""), reports: host.reports, totals: host.totals, adapter: host.adapter, lane: host.lane, unavailable: [...host.unavailable], residents: host.residents.map((r) => ({ ...r })), errors: host.errors };
  host.destroy();
} catch (e) { window.__result = { error: String(e && e.stack || e), stdout: out.join("\\n") }; }
</script>`;

export async function runInChromium({ dir, stem, dist, kernels = "gpu", verify = false, poison = false, extra = "", device = "", tuning = null, args = [], serve = {}, query = "", isolated = false, timeout = 300000, failOnPageError = false, reportLimit = 0, replay = 0 }) {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const roots = { "/dist/": dist, "/out/": dir, "/fixtures/": path.dirname(fileURLToPath(import.meta.url)), ...serve };
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    // Cross-origin isolation (for timing): performance.now() is 100 µs coarse without it in Chromium, 5 µs with it.
    const iso = isolated ? { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" } : {};
    if (p === "/" || p === "/index.html") { res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store", ...iso }); return res.end(PAGE); }
    const prefix = Object.keys(roots).find((k) => p.startsWith(k));
    const file = prefix && path.join(roots[prefix], p.slice(prefix.length));
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store", ...iso });
    fs.createReadStream(file).pipe(res);
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", ...args] });
  try {
    const page = await browser.newPage();
    const pageErrors = [], consoleLines = [];
    // A crashed page (the renderer or its GPU process) ends the run at once, and with `failOnPageError` so does the
    // first uncaught page error (a trap in a program whose top level then never finishes), instead of the timeout.
    let fail;
    const failed = new Promise((_, reject) => { fail = reject; });
    failed.catch(() => {});
    page.on("crash", () => fail(new Error("the page crashed (renderer or GPU process)")));
    page.on("pageerror", (e) => { pageErrors.push(e.message); if (failOnPageError) fail(new Error("page error: " + e.message)); });
    // A browser build (native dyn) prints through the page's console, not the loader's `log`.
    page.on("console", (m) => { if (m.type() === "log") consoleLines.push(m.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/?stem=${encodeURIComponent(stem)}&kernels=${kernels}&verify=${verify ? 1 : 0}&poison=${poison ? 1 : 0}&extra=${encodeURIComponent(extra)}&device=${device}${tuning ? `&tuning=${encodeURIComponent(JSON.stringify(tuning))}` : ""}${reportLimit ? `&reportLimit=${reportLimit}` : ""}${replay ? `&replay=${replay}` : ""}${query}`);
    // A crash or a fatal page error is returned as `error` with what the page printed before it.
    const r = await Promise.race([page.waitForFunction(() => window.__result, null, { timeout, polling: 100 }).then((h) => h.jsonValue()), failed])
      .catch((e) => { if (e?.name === "TimeoutError") throw e; return { error: String(e?.message ?? e) }; });
    return { ...r, chromium: browser.version(), pageErrors, console: consoleLines.map((l) => l + "\n").join("") };
  } finally { await browser.close(); server.close(); }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [dir, stem, dist, kernels = "gpu"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const r = await runInChromium({ dir: path.resolve(dir), stem, dist: path.resolve(dist), kernels, verify: process.argv.includes("--verify"), poison: process.argv.includes("--poison") });
  if (r.error) { console.error(r.error); process.exitCode = 1; }
  process.stdout.write(r.stdout ?? "");
  process.stderr.write(JSON.stringify({ chromium: r.chromium, adapter: r.adapter, lane: r.lane, unavailable: r.unavailable, reports: (r.reports ?? []).slice(0, 3), runs: r.reports?.length, residents: r.residents, errors: r.errors, pageErrors: r.pageErrors }, null, 1) + "\n");
}
