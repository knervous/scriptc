// The Electron lanes of the capability matrix (electron.mjs launches this; docs/capabilities.md §2.1): the capability
// lane (lane-core.js) and the threads probe in every place an Electron app runs code. Node-flavoured layers run
// node-layer.mjs: the main process, a utility process, a worker_thread of the main process. Renderer layers load
// web/index.html (probe.js), its Worker (probe-worker.js) included, under each webPreferences and origin below:
// http on 127.0.0.1 with and without COOP/COEP, and a privileged custom scheme answering with COOP/COEP (the way a
// packaged app serves itself). Prints one line, `@@REPORT <json>`, and quits.
const { app, BrowserWindow, protocol, utilityProcess } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { pathToFileURL } = require("node:url");

const caps = path.resolve(__dirname, "..");
const repo = path.resolve(caps, "../..");
const roots = { "/dist/": path.join(repo, "packages/compiler/dist"), "/out/": path.join(caps, "out"), "/app/": path.join(repo, "benchmarks/intrinsics"), "/": path.join(caps, "web") };
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".json": "application/json" };
const ISOLATION = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
const nodeLayer = path.join(__dirname, "node-layer.mjs");
const SCHEME = "scriptw-probe";

function resolve(pathname) {
  if (pathname === "/expected.json") return path.join(caps, "expected.json");
  const prefix = Object.keys(roots).find((k) => pathname.startsWith(k));
  const file = path.join(roots[prefix], pathname.slice(prefix.length) || "index.html");
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}
const headersFor = (file, coi) => ({ "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store", ...(coi ? ISOLATION : {}) });
const serve = (coi) => http.createServer((req, res) => {
  const file = resolve(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, headersFor(file, coi));
  fs.createReadStream(file).pipe(res);
}).listen(0, "127.0.0.1");

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const SANDBOXED = { sandbox: true, contextIsolation: true, nodeIntegration: false };
const NODE = { sandbox: false, contextIsolation: false, nodeIntegration: true, nodeIntegrationInWorker: true };
const timeout = (ms, what) => new Promise((_, reject) => setTimeout(() => reject(new Error(`${what}: no answer in ${ms} ms`)), ms));

async function rendererLayer(name, origin, webPreferences, mods) {
  const win = new BrowserWindow({ show: false, webPreferences });
  try {
    await win.loadURL(`${origin}/?mods=${mods}&worker=1&threads=blur`);
    const poll = async () => {
      for (;;) {
        const r = await win.webContents.executeJavaScript("window.__result ?? null");
        if (r) return r;
        await new Promise((r) => setTimeout(r, 100));
      }
    };
    return { layer: name, webPreferences, origin: origin.replace(/:\d+$/, ""), ...(await Promise.race([poll(), timeout(120000, name)])) };
  } catch (e) {
    return { layer: name, webPreferences, error: String(e?.message ?? e), failures: 1 };
  } finally { win.destroy(); }
}

const utilityLayer = () => new Promise((resolve) => {
  const child = utilityProcess.fork(nodeLayer, [], { serviceName: "scriptw capability probe", stdio: "inherit" });
  const done = (r) => { child.kill(); resolve({ layer: "utility process (utilityProcess.fork)", ...r }); };
  child.once("message", done);
  child.once("exit", (code) => done({ error: `exited ${code} before reporting`, failures: 1 }));
});
const workerThreadLayer = () => new Promise((resolve) => {
  const w = new Worker(nodeLayer);
  w.once("message", (r) => { w.terminate(); resolve({ layer: "worker_thread of the main process", ...r }); });
  w.once("error", (e) => resolve({ layer: "worker_thread of the main process", error: String(e?.stack ?? e), failures: 1 }));
});

app.whenReady().then(async () => {
  protocol.handle(SCHEME, async (req) => {
    const url = new URL(req.url);
    const file = resolve(decodeURIComponent(url.pathname));
    if (!file) return new Response(null, { status: 404 });
    return new Response(fs.readFileSync(file), { headers: headersFor(file, url.host === "isolated") });
  });
  const plain = serve(false), isolated = serve(true);
  await Promise.all([plain, isolated].map((s) => new Promise((r) => s.once("listening", r))));
  const at = (s) => `http://127.0.0.1:${s.address().port}`;
  const mods = fs.readdirSync(roots["/out/"]).filter((f) => f.endsWith(".wasm")).sort().join(",");
  const layers = [];
  try {
    layers.push({ layer: "main process", ...(await (await import(pathToFileURL(nodeLayer).href)).run()) });
  } catch (e) { layers.push({ layer: "main process", error: String(e?.stack ?? e), failures: 1 }); }
  layers.push(await utilityLayer());
  layers.push(await workerThreadLayer());
  layers.push(await rendererLayer("renderer, sandboxed, http", at(plain), SANDBOXED, mods));
  layers.push(await rendererLayer("renderer, sandboxed, http + COOP/COEP", at(isolated), SANDBOXED, mods));
  layers.push(await rendererLayer(`renderer, sandboxed, ${SCHEME}:// + COOP/COEP`, `${SCHEME}://isolated`, SANDBOXED, mods));
  layers.push(await rendererLayer("renderer, nodeIntegration, http", at(plain), NODE, mods));
  layers.push(await rendererLayer("renderer, nodeIntegration, http + COOP/COEP", at(isolated), NODE, mods));
  process.stdout.write(`@@REPORT ${JSON.stringify({ versions: process.versions, layers })}\n`);
  plain.close(); isolated.close();
  app.quit();
});
app.on("window-all-closed", () => {});
