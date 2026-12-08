// The renderer: the blur on this window's module Workers (the image is this window's), and the CRC-32 in the
// utility process over a MessagePort. One requestAnimationFrame counter shows the page's thread stays free: the
// work runs on Workers, and the page only awaits.
import { detectCapabilities, startWasmGcThreads } from "/scriptw/backend/wasmgc/host.js";
import * as blur from "/kernels/blur/threaded.mjs";
import { W, H, args } from "/kernels/blur/shared-layout.mjs";

const $ = (id) => document.getElementById(id);
const v = window.app.versions;
const caps = detectCapabilities();
$("env").textContent = `Electron ${v.electron} · Chromium ${v.chrome} · V8 ${v.v8} · crossOriginIsolated ${crossOriginIsolated} · `
  + `engine lacks: ${Object.entries(caps).filter(([, ok]) => !ok).map(([k]) => k).join(", ") || "nothing"}`;

let frames = 0, counting = false;
const tick = () => { if (counting) { frames++; $("frames").textContent = String(frames); } requestAnimationFrame(tick); };
requestAnimationFrame(tick);
const busy = async (f) => { frames = 0; counting = true; try { return await f(); } finally { counting = false; } };

// The blur: one pool per worker count, kept for the next press.
const blurModule = WebAssembly.compileStreaming(fetch("/dist/blur.wasm"), { builtins: ["js-string"], importedStringConstants: "'" });
const pools = new Map();
const blurPool = async (workers) => {
  if (!pools.has(workers)) pools.set(workers, await startWasmGcThreads(await blurModule, { workers, memory: new WebAssembly.Memory(blur.memory) }));
  return pools.get(workers);
};
function draw(threads) {
  // The blurred image is in the shared memory; ImageData takes no shared buffer, so it is copied once to draw.
  const gray = new Uint8Array(threads.memory.buffer, args.checksum[0], W * H);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const g = gray[i]; rgba[i * 4] = g; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = g; rgba[i * 4 + 3] = 255; }
  $("canvas").getContext("2d").putImageData(new ImageData(rgba, W, H), 0, 0);
}
async function runBlur(workers) {
  const threads = await blurPool(workers);
  const lines = (await busy(() => blur.run(threads))).trim().split("\n");
  draw(threads);
  return { layer: `renderer, ${threads.threads} module Workers (${threads.environment})`, lines, frames };
}

// The hash: requests over the port the preload handed on.
const port = new Promise((resolve) => addEventListener("message", (e) => { if (e.data === "compute-port") resolve(e.ports[0]); }));
let nextId = 0;
async function runHash(workers) {
  const p = await port;
  const id = nextId++;
  const answer = await busy(() => new Promise((resolve) => {
    const on = (e) => { if (e.data.id === id) { p.removeEventListener("message", on); resolve(e.data); } };
    p.addEventListener("message", on);
    p.start();
    p.postMessage({ id, workers });
  }));
  return { ...answer, frames };
}

const show = (el, r) => { $(el).textContent = r.error ? r.error : `${r.layer}\n${r.lines.join("  ·  ")}\nframes while working: ${r.frames}`; };
for (const b of document.querySelectorAll("[data-blur]")) b.onclick = async () => show("blur-out", await runBlur(Number(b.dataset.blur)));
for (const b of document.querySelectorAll("[data-hash]")) b.onclick = async () => show("hash-out", await runHash(Number(b.dataset.hash)));

// main.cjs --smoke: both paths at 1 and 4 workers, the second run of each (pools warm).
window.smoke = async () => {
  const out = { crossOriginIsolated, versions: v, lacks: Object.entries(caps).filter(([, ok]) => !ok).map(([k]) => k), runs: [] };
  for (const workers of [1, 4]) {
    await runBlur(workers); const b = await runBlur(workers); out.runs.push(b); show("blur-out", b);
    await runHash(workers); const h = await runHash(workers); out.runs.push(h); show("hash-out", h);
  }
  return out;
};
