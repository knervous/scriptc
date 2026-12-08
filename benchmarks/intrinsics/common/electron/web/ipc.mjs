// The renderer's boundaries (ipc.cjs): round trips of a byte buffer to the main process (ipcRenderer.invoke through
// contextBridge), to a utility process over a direct MessagePort, and to a module Worker by copy and by transfer; and
// the handoff latency of a SharedArrayBuffer flag between this thread (Atomics.waitAsync) and a Worker
// (Atomics.wait), where the data never moves. Reports through window.__result.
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
const port = await new Promise((resolve) => addEventListener("message", (e) => { if (e.data === "bench:port") resolve(e.ports[0]); }));
const portEcho = (buf) => new Promise((resolve) => { port.onmessage = (e) => resolve(e.data); port.postMessage(buf); });
const worker = new Worker("/ipc-worker.mjs", { type: "module" });
const workerEcho = (transfer) => {
  let held = null;
  return (buf) => new Promise((resolve) => {
    worker.onmessage = (e) => { held = e.data; resolve(); };
    const b = transfer ? (held && held.length === buf.length ? held : buf.slice()) : buf;
    worker.postMessage({ b, transfer }, transfer ? [b.buffer] : []);
  });
};
const out = [];
out.push(await series("renderer ↔ main: ipcRenderer.invoke via contextBridge (copy)", (b) => window.bench.echo(b)));
out.push(await series("renderer ↔ utility: MessagePort (MessageChannelMain), copy", portEcho));
out.push(await series("renderer ↔ module Worker: postMessage, copy", workerEcho(false)));
out.push(await series("renderer ↔ module Worker: postMessage, transfer both ways", workerEcho(true)));
// SharedArrayBuffer: the data stays put; only a flag crosses.
const flag = new Int32Array(new SharedArrayBuffer(8));
worker.postMessage({ flag });
await new Promise((r) => setTimeout(r, 50));
const times = [];
for (let i = 0; i < 2000; i++) {
  const t = performance.now();
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
  const w = Atomics.waitAsync(flag, 0, 1);
  if (w.async) await w.value;
  times.push(performance.now() - t);
}
Atomics.store(flag, 1, 1); Atomics.store(flag, 0, 1); Atomics.notify(flag, 0);
out.push({ name: "renderer ↔ module Worker: SharedArrayBuffer flag (Atomics.waitAsync / Atomics.wait), any size", rows: [{ size: 0, medianMs: median(times.slice(100)) }] });
window.__result = { series: out };
