// The Electron half of electron.mjs: runs the jobs of a spec in each layer of an Electron app and writes what they
// printed. Layers: "main" (the main process: one isolate for every run, a fresh module instance per run), "utility"
// (a fresh utilityProcess per run), "worker_thread" (a fresh worker_thread of the main process per run),
// "renderer" (a fresh hidden window per run, cross-origin isolated, on the page's thread) and "renderer-worker" (the
// same, in a module Worker the page starts). With spec.ipc it also times the boundaries an app's data crosses
// between them (ipc.mjs), and writes those too.
//   electron main.cjs --spec=<file> --out=<file> --user-data-dir=<dir>
const { app, BrowserWindow, ipcMain, MessageChannelMain, utilityProcess } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { pathToFileURL } = require("node:url");
const { stripTypeScriptTypes } = require("node:module");

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const spec = JSON.parse(fs.readFileSync(arg("spec"), "utf8"));
const repo = path.resolve(__dirname, "../../../..");
const roots = { "/dist/": path.join(repo, "packages/compiler/dist"), "/repo/": repo, "/work/": spec.work, "/bench/": __dirname, "/": path.join(__dirname, "web") };
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".json": "application/json" };
const nodeEntry = path.join(__dirname, "node-entry.mjs");

// Every response cross-origin isolated: the threads=shared jobs need it, and the single-thread jobs do not mind.
// TypeScript is served stripped (Node's own stripper, the one that runs it in the Node layers).
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const prefix = Object.keys(roots).find((k) => p.startsWith(k));
  const file = path.join(roots[prefix], p.slice(prefix.length) || "index.html");
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" });
  if (file.endsWith(".ts")) return res.end(stripTypeScriptTypes(fs.readFileSync(file, "utf8"), { mode: "strip" }));
  fs.createReadStream(file).pipe(res);
}).listen(0, "127.0.0.1");

// A job's files as this layer reaches them: file: URLs in the Node layers, server paths in a renderer.
const forNode = (j) => ({ ...j, url: pathToFileURL(j.file).href, ...(j.driver ? { driver: pathToFileURL(j.driver).href } : {}) });
const served = (file) => {
  for (const [prefix, root] of [["/work/", spec.work], ["/repo/", repo]]) if (file.startsWith(root + path.sep)) return prefix + path.relative(root, file).split(path.sep).join("/");
  throw new Error(`not served: ${file}`);
};
const forPage = (j) => ({ ...j, url: served(j.file), ...(j.driver ? { driver: served(j.driver) } : {}) });
const WEB = { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false };

async function inLayer(layer, job, origin) {
  if (layer === "main") return (await import(pathToFileURL(nodeEntry).href)).run(forNode(job));
  if (layer === "utility") return new Promise((resolve) => {
    const child = utilityProcess.fork(nodeEntry, [], { serviceName: "intrinsics benchmark", stdio: "pipe" });
    let err = "";
    child.stderr?.on("data", (d) => { err += d; });
    child.once("message", (r) => { child.kill(); resolve(r); });
    child.once("exit", (code) => resolve({ error: `utility process exited ${code}: ${err.slice(-400)}` }));
    child.postMessage(forNode(job));
  });
  if (layer === "worker_thread") return new Promise((resolve) => {
    const w = new Worker(nodeEntry, { workerData: { job: forNode(job) } });
    w.once("message", (r) => { w.terminate(); resolve(r); });
    w.once("error", (e) => resolve({ error: String(e?.stack ?? e) }));
  });
  if (layer === "renderer" || layer === "renderer-worker") {
    const win = new BrowserWindow({ show: spec.show === true, width: 400, height: 300, webPreferences: WEB });
    try {
      await win.loadURL(`${origin}/?job=${encodeURIComponent(JSON.stringify(forPage(job)))}${layer === "renderer-worker" ? "&in=worker" : ""}`);
      const deadline = Date.now() + 300000;
      for (;;) {
        const r = await win.webContents.executeJavaScript("window.__result ?? null");
        if (r) return r;
        if (Date.now() > deadline) return { error: "renderer: no result in 300 s" };
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally { win.destroy(); }
  }
  return { error: `unknown layer ${layer}` };
}

app.whenReady().then(async () => {
  if (!server.listening) await new Promise((r) => server.once("listening", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const results = [];
  for (const { id, layer, job, run } of spec.jobs) {
    const t0 = performance.now();
    let r;
    try { r = await inLayer(layer, { ...job, run }, origin); } catch (e) { r = { error: String(e?.stack ?? e) }; }
    results.push({ id, layer, run, wallMs: performance.now() - t0, ...r });
    if (spec.progress) process.stdout.write(`${id} ${layer} run ${run}: ${r.error ? "error" : "ok"}\n`);
  }
  let ipc = null;
  if (spec.ipc) ipc = await require("./ipc.cjs").run({ origin, BrowserWindow, ipcMain, MessageChannelMain, utilityProcess, Worker, web: WEB, show: spec.show === true });
  fs.writeFileSync(arg("out"), JSON.stringify({ versions: process.versions, results, ipc }));
  server.close();
  app.quit();
});
app.on("window-all-closed", () => {});
