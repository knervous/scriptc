// The example page's own script: picks the build (JS or WebAssembly), loads it, and measures what it costs. It is
// ordinary JavaScript outside the example, the same in both builds, so the numbers compare like with like:
//   load        fetch, compile + instantiate (WebAssembly only), and running the example's top level
//   operations  every toolbar button and row click, timed from the click to the frame that shows its result
//   frames      animation-frame intervals, and the example's own per-frame work when it reports it (the 3D examples'
//               math, and three.js's render call)

import { sourcePanels } from "./source-panel.ts";

/** js: the bundle; wasm: the release build project-gen typed; before: the plain release build, when the site has it. */
type Mode = "js" | "wasm" | "before";
interface Config {
  id: string;
  title: string;
  group: "ui" | "3d";
  sizes: { js: number; jsGz: number; wasm: number; wasmGz: number; before?: { wasm: number; wasmGz: number } };
  versions: string[];
  scriptwVersion: string;
  build: string;
  typed: boolean;
  projectGen: boolean;
  /** A scene linked with an engine module the page loads (the ThreeNative example): its page code and files. */
  engine?: { host: string; glue: string; wasm: string; shim: string; exports: Record<string, string> };
}
interface LoadTiming { fetchMs: number; instantiateMs: number; startMs: number; bytes: number; transfer: number }

const config = (globalThis as unknown as { __scriptw: Config }).__scriptw;
const KEY = "scriptw-site-mode";
const asked = new URLSearchParams(location.search).get("mode");
let stored: string | null = null;
try { stored = sessionStorage.getItem(KEY); } catch { /* storage blocked */ }
const mode: Mode = asked === "js" || asked === "wasm" ? asked : asked === "before" && config.sizes.before ? "before" : stored === "js" ? "js" : "wasm";
// The plain build is a look back, not a choice to keep: other pages open the project-gen build.
try { sessionStorage.setItem(KEY, mode === "before" ? "wasm" : mode); } catch { /* storage blocked */ }
const compiled = mode !== "js";
const shownMode = mode === "before" ? "wasm" : mode;

const $ = <T extends Element>(selector: string): T => document.querySelector(selector) as T;
const kb = (bytes: number): string => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
const ms = (v: number, digits = 1): string => (Number.isFinite(v) ? `${v.toFixed(digits)} ms` : "—");
const quantile = (values: readonly number[], q: number): number => {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
};
const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// The build switch, the picker and the prev/next links keep the chosen build.
for (const link of document.querySelectorAll<HTMLAnchorElement>(".modes a")) {
  if (link.dataset["mode"] === mode) link.setAttribute("aria-current", "true");
}
for (const id of ["prev", "next"]) {
  const link = document.getElementById(id) as HTMLAnchorElement | null;
  if (link) link.href = `${link.getAttribute("href")}?mode=${shownMode}`;
}
$<HTMLSelectElement>("#picker").addEventListener("change", (event) => {
  location.href = `/examples/${(event.target as HTMLSelectElement).value}/?mode=${shownMode}`;
});
const what = config.versions.length ? config.versions.join(", ") : "no framework";
$("#stage-label").textContent = `${config.title}${config.versions[0] ? ` · ${config.versions[0].split(" ").pop()}` : ""} · ${mode === "before" ? "WebAssembly before project-gen" : compiled ? "WebAssembly" : "JavaScript"}`;
const how = config.projectGen ? ", typed by project-gen from a run of the program (below)" : "";
$("#compiled").innerHTML = config.engine
  ? (mode === "js"
    ? `This page runs the JavaScript bundle (${kb(config.sizes.jsGz)} gzipped): the scene on ThreeNative's own JavaScript facade, which calls the engine module from JavaScript. Switch to WASM to run the same scene compiled by scriptw.`
    : `This page runs one WebAssembly module (${kb(config.sizes.wasmGz)} gzipped): the scene, compiled by scriptw ${escapeHtml(config.scriptwVersion)} from the example's TypeScript against classes generated from ThreeNative's catalog, and linked with the engine module, which it calls wasm to wasm. Both builds load the same engine module.`)
  : mode === "before"
  ? `This page runs the plain release build (${kb(config.sizes.before?.wasmGz ?? 0)} gzipped): the same program compiled by scriptw ${escapeHtml(config.scriptwVersion)} without project-gen's types, for comparison. The WASM build is the one project-gen typed.`
  : mode === "wasm"
  ? `This page runs one WebAssembly module (${kb(config.sizes.wasmGz)} gzipped): the example with ${escapeHtml(what)}, compiled by scriptw ${escapeHtml(config.scriptwVersion)} ${config.typed ? "from the example's TypeScript and the same packages the JavaScript build bundles" : "from the same bundle the JavaScript build ships"}${how}. Only the small page shell around it is JavaScript.`
  : `This page runs the JavaScript bundle (${kb(config.sizes.jsGz)} gzipped): the example with ${escapeHtml(what)}, as a browser normally gets it. Switch to WASM to run the same bundle compiled by scriptw.`;

// ── measurements ───────────────────────────────────────────────────────────────────────────────────────────────────
let load: LoadTiming | null = null;
let failed: string | null = null;
const ops = new Map<string, number[]>();
let lastOp: { name: string; ms: number } | null = null;
const frames: number[] = [];
const updates: number[] = [];
const renders: number[] = [];
const KEEP = 240;
const push = (list: number[], value: number): void => { list.push(value); if (list.length > KEEP) list.shift(); };

(globalThis as unknown as { __scriptwReport: (kind: string, ms: number) => void }).__scriptwReport = (kind, value) => {
  if (kind === "update") push(updates, value);
  else if (kind === "render") push(renders, value);
};
let last = 0;
const tick = (t: number): void => { if (last) push(frames, t - last); last = t; requestAnimationFrame(tick); };
requestAnimationFrame(tick);

/** Resolves after the next frame has been produced (a task queued from the frame's own callback runs after it). */
const afterPaint = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** What a click inside the example names: a toolbar button by its text, or a row's select or remove. */
function opOf(target: Element): string | null {
  const button = target.closest("[data-op], .ops [data-id], .lite-seg [data-id]");
  if (button) return button.textContent?.trim() || (button as HTMLElement).dataset["op"] || (button as HTMLElement).dataset["id"] || null;
  if (target.closest("button.remove")) return "Remove a row";
  if (target.closest("table.rows a")) return "Select a row";
  return null;
}
$("#app").addEventListener("click", (event) => {
  const name = opOf(event.target as Element);
  if (!name) return;
  const start = performance.now();
  void afterPaint().then(() => {
    const took = performance.now() - start;
    let list = ops.get(name);
    if (!list) ops.set(name, (list = []));
    push(list, took);
    lastOp = { name, ms: took };
  });
}, true);

/** Clicks through the toolbar for the UI examples: each operation waits for its frame before the next. */
const SEQUENCE = ["create", "update", "update", "swap", "swap", "clear", "create-many", "clear", "create", "append", "update", "clear"];
let running = false;
async function runAll(button: HTMLButtonElement): Promise<void> {
  if (running) return;
  running = true;
  button.disabled = true;
  ops.clear();
  for (let round = 0; round < 3; round++) {
    for (const op of SEQUENCE) {
      const target = document.querySelector<HTMLButtonElement>(`#app [data-op="${op}"], #app .ops [data-id="${op}"]`);
      if (!target) continue;
      target.click();
      await afterPaint();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  }
  button.disabled = false;
  running = false;
}

// ── the stats panel ────────────────────────────────────────────────────────────────────────────────────────────────
const stats = $<HTMLElement>("#stats");
stats.innerHTML = `
  <h2 class="mono">Rendering stats</h2>
  <p class="headline" id="headline">loading…</p>
  <div class="block"><h3 class="mono">Load</h3><table id="load-table"></table></div>
  ${config.group === "ui" ? `<div class="block"><h3 class="mono">Operations <button type="button" class="run" id="run">Run all</button></h3>
    <p class="hint">Click to paint, median of your runs. <span id="last"></span></p><table id="ops-table"></table></div>` : ""}
  <div class="block"><h3 class="mono">Frames</h3><table id="frames-table"></table></div>`;
document.getElementById("run")?.addEventListener("click", (event) => { void runAll(event.currentTarget as HTMLButtonElement); });

const set = (id: string, html: string): void => {
  const el = document.getElementById(id);
  if (el && el.innerHTML !== html) el.innerHTML = html;
};
function render(): void {
  if (failed) set("headline", `<span class="bad">failed to start</span><br><small>${escapeHtml(failed)}</small>`);
  else if (load) set("headline", `ready in <b>${ms(load.fetchMs + load.instantiateMs + load.startMs, 0)}</b> · ${kb(load.transfer)} gzipped · ${mode === "before" ? "WebAssembly, before project-gen" : compiled ? "WebAssembly" : "JavaScript"}`);
  set("load-table", load === null ? "<tr><td>loading…</td></tr>" : [
    `<tr><td>download (gzipped)</td><td>${kb(load.transfer)}</td></tr>`,
    `<tr><td>${compiled ? "fetch + unpack" : "fetch"}</td><td>${ms(load.fetchMs, 0)}</td></tr>`,
    compiled ? `<tr><td>compile + instantiate</td><td>${ms(load.instantiateMs, 0)}</td></tr>` : "",
    `<tr><td>run top level</td><td>${ms(load.startMs, 0)}</td></tr>`,
  ].join(""));
  if (config.group === "ui") {
    set("last", lastOp ? `Last: ${escapeHtml(lastOp.name)}, <b>${ms(lastOp.ms)}</b>` : "");
    const rows = [...ops].map(([name, list]) => `<tr><td>${escapeHtml(name)}</td><td>${ms(quantile(list, 0.5))}</td><td class="n">×${list.length}</td></tr>`);
    set("ops-table", rows.length ? `<tr><th>operation</th><th>median</th><th></th></tr>${rows.join("")}` : `<tr><td class="hint">Use the buttons in the example, or Run all.</td></tr>`);
  }
  const fps = 1000 / quantile(frames, 0.5);
  set("frames-table", [
    `<tr><td>frame interval</td><td>${ms(quantile(frames, 0.5))} / ${ms(quantile(frames, 0.95))}</td></tr>`,
    `<tr><td>frame rate</td><td>${Number.isFinite(fps) ? fps.toFixed(0) : "—"} fps</td></tr>`,
    updates.length ? `<tr><td>per-frame math</td><td>${ms(quantile(updates, 0.5), 2)} / ${ms(quantile(updates, 0.95), 2)}</td></tr>` : "",
    renders.length ? `<tr><td>render call (CPU)</td><td>${ms(quantile(renders, 0.5), 2)} / ${ms(quantile(renders, 0.95), 2)}</td></tr>` : "",
  ].join(""));
}
setInterval(render, 250);
render();

// ── loading the build ──────────────────────────────────────────────────────────────────────────────────────────────
async function start(): Promise<void> {
  const base = `/examples/${config.id}/`;
  if (mode === "js") {
    const t0 = performance.now();
    await import(/* @vite-ignore */ `${base}app.js`);
    const total = performance.now() - t0;
    const entry = performance.getEntriesByName(new URL(`${base}app.js`, location.href).href)[0] as PerformanceResourceTiming | undefined;
    const fetchMs = entry ? entry.responseEnd - entry.startTime : 0;
    load = { fetchMs, instantiateMs: 0, startMs: total - fetchMs, bytes: config.sizes.js, transfer: config.sizes.jsGz };
    return;
  }
  const t0 = performance.now();
  const hostUrl = "/host.js"; // the compiler's browser host, served beside the pages (a runtime import, not bundled)
  const { instantiateWasmGc } = await import(/* @vite-ignore */ hostUrl);
  // The module ships gzipped; the browser's own DecompressionStream unpacks it as it arrives.
  const file = `${base}${mode === "before" ? "before/" : ""}app.wasm.gz`;
  const response = await fetch(file);
  if (!response.ok || !response.body) throw new Error(`no ${file}`);
  const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const t1 = performance.now();
  if (config.engine) {
    // Linked: the example's page code loads the engine module, links the scene with it and starts the frame loop.
    const { instantiateLinked } = await import(/* @vite-ignore */ hostUrl);
    const { start: startLinked } = await import(/* @vite-ignore */ config.engine.host);
    await startLinked(bytes, instantiateLinked, config.engine);
    const t2 = performance.now();
    load = { fetchMs: t1 - t0, instantiateMs: t2 - t1, startMs: 0, bytes: bytes.length, transfer: config.sizes.wasmGz };
    return;
  }
  const module = await instantiateWasmGc(bytes, { error: (...x: unknown[]) => console.error(...x) });
  const t2 = performance.now();
  await module.main();
  load = { fetchMs: t1 - t0, instantiateMs: t2 - t1, startMs: performance.now() - t2, bytes: bytes.length, transfer: mode === "before" ? config.sizes.before?.wasmGz ?? 0 : config.sizes.wasmGz };
}
start().catch((e: unknown) => {
  failed = String(e instanceof Error ? e.message : e);
  console.error(e);
});
(globalThis as unknown as { scriptwSite: unknown }).scriptwSite = { mode, snapshot: () => ({ load, failed, ops: Object.fromEntries(ops), frames: { median: quantile(frames, 0.5), p95: quantile(frames, 0.95) }, updates: { median: quantile(updates, 0.5), p10: quantile(updates, 0.1), count: updates.length }, renders: { median: quantile(renders, 0.5), p10: quantile(renders, 0.1), count: renders.length } }) };

// The source panel: one file shown at a time, and Copy puts the shown file on the clipboard (src/source-panel.ts, which
// the project-gen walkthrough's viewers share).
sourcePanels();
