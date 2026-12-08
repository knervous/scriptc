// The boundaries an Electron app's data crosses between the layers electron.mjs compares (main.cjs runs this with
// spec.ipc): round trips of a byte buffer, by size, from the main process to a worker_thread (copy and transfer) and
// to a utility process (parentPort), and from a sandboxed renderer (web/ipc.mjs) to the main process, to a utility
// process over a MessagePort, and to its own module Worker (copy, transfer, and a SharedArrayBuffer flag).
const path = require("node:path");

const SIZES = [64, 64 << 10, 1 << 20, 16 << 20];
const reps = (n) => (n <= 65536 ? 200 : n <= 1 << 20 ? 40 : 10);
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
async function series(name, roundTrip) {
  const rows = [];
  for (const size of SIZES) {
    const buf = new Uint8Array(size).fill(7);
    for (let i = 0; i < 3; i++) await roundTrip(buf);
    const times = [];
    for (let i = 0; i < reps(size); i++) { const t = performance.now(); await roundTrip(buf); times.push(performance.now() - t); }
    rows.push({ size, medianMs: median(times) });
  }
  return { name, rows };
}

exports.run = async ({ origin, BrowserWindow, ipcMain, MessageChannelMain, utilityProcess, Worker, web, show }) => {
  const out = [];
  const w = new Worker(`const { parentPort } = require("node:worker_threads");
parentPort.on("message", (m) => parentPort.postMessage(m, m.transfer ? [m.b.buffer] : []));`, { eval: true });
  const threadEcho = (transfer) => {
    let held = null;
    return (buf) => new Promise((resolve) => {
      w.once("message", (m) => { held = m.b; resolve(); });
      const b = transfer ? (held && held.length === buf.length ? held : buf.slice()) : buf;
      w.postMessage({ b, transfer }, transfer ? [b.buffer] : []);
    });
  };
  out.push(await series("main ↔ worker_thread: postMessage, copy", threadEcho(false)));
  out.push(await series("main ↔ worker_thread: postMessage, transfer both ways", threadEcho(true)));
  await w.terminate();

  const child = utilityProcess.fork(path.join(__dirname, "echo-utility.mjs"), [], { serviceName: "intrinsics echo" });
  await new Promise((r) => child.once("spawn", r));
  out.push(await series("main ↔ utility: parentPort, copy", (buf) => new Promise((resolve) => { child.once("message", resolve); child.postMessage(buf); })));

  ipcMain.handle("bench:echo", (_e, d) => d);
  const { port1, port2 } = new MessageChannelMain();
  child.postMessage({ port: true }, [port1]);
  const win = new BrowserWindow({ show, width: 400, height: 300, webPreferences: { ...web, preload: path.join(__dirname, "preload.cjs") } });
  try {
    await win.loadURL(`${origin}/ipc.html`);
    win.webContents.postMessage("bench:port", null, [port2]);
    for (;;) {
      const r = await win.webContents.executeJavaScript("window.__result ?? null");
      if (r) { out.push(...r.series); break; }
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally {
    win.destroy();
    child.kill();
    ipcMain.removeHandler("bench:echo");
  }
  return out;
};
