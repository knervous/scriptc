// The main process: orchestration only. It is the UI thread of every window, so it computes nothing. It serves the
// app from a privileged scheme that answers with COOP/COEP (the renderer is then cross-origin isolated and can run
// threads=shared modules on module Workers), starts the utility process, and connects the window to it directly with
// a MessageChannelMain. `--smoke` runs both paths once, prints `@@SMOKE <json>` and quits; `--shot=<file.png>` does
// the same with the window shown and saves it.
const { app, BrowserWindow, MessageChannelMain, protocol, utilityProcess } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "../..");
const SCHEME = "app";
// What the scheme serves: the page, the built modules, scriptw's host loader (in an app built from npm, the
// `scriptw/host` package's files), and the kernels' JavaScript drivers (memory layout, rounds).
const roots = {
  "/scriptw/": path.join(repo, "packages/compiler/dist"),
  "/kernels/": path.join(repo, "benchmarks/intrinsics"),
  "/dist/": path.join(__dirname, "dist"),
  "/": path.join(__dirname, "renderer"),
};
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const ISOLATED = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
// --shot=<file.png> is --smoke with the window shown, saved as a PNG after the runs.
const shot = process.argv.find((a) => a.startsWith("--shot="))?.slice(7);
const smoke = process.argv.includes("--smoke") || shot !== undefined;

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

app.whenReady().then(async () => {
  protocol.handle(SCHEME, (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const prefix = Object.keys(roots).find((k) => p.startsWith(k));
    const file = path.join(roots[prefix], p.slice(prefix.length) || "index.html");
    if (!file.startsWith(roots[prefix]) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response(null, { status: 404 });
    return new Response(fs.readFileSync(file), { headers: { "content-type": types[path.extname(file)] ?? "application/octet-stream", ...ISOLATED } });
  });

  const compute = utilityProcess.fork(path.join(__dirname, "compute.mjs"), [], { serviceName: "scriptw compute" });
  const win = new BrowserWindow({
    width: 980, height: 1000, show: !smoke || shot !== undefined, title: "scriptw in Electron",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.webContents.once("did-finish-load", () => {
    const { port1, port2 } = new MessageChannelMain();
    compute.postMessage({ type: "port" }, [port1]);
    win.webContents.postMessage("compute-port", null, [port2]);
  });
  await win.loadURL(`${SCHEME}://bundle/index.html`);
  if (!smoke) return;
  try {
    const result = await win.webContents.executeJavaScript("window.smoke()");
    process.stdout.write(`@@SMOKE ${JSON.stringify(result)}\n`);
    if (shot) fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
  } catch (e) {
    process.stdout.write(`@@SMOKE ${JSON.stringify({ error: String(e?.message ?? e) })}\n`);
    process.exitCode = 1;
  }
  compute.kill();
  app.quit();
});
app.on("window-all-closed", () => app.quit());
