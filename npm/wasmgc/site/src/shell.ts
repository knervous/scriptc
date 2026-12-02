// The example page's own script: picks the build (JS or WebAssembly), loads it, and measures what it costs. It is
// ordinary JavaScript outside the example, the same in both builds, so the numbers compare like with like:
//   load        fetch, compile + instantiate (WebAssembly only), and running the example's top level
//   operations  every toolbar button and row click, timed from the click to the frame that shows its result
//   frames      animation-frame intervals, and the example's own per-frame work when it reports it (Babylon Lite)

type Mode = "js" | "wasm";
interface Config {
  id: string;
  title: string;
  group: "ui" | "3d";
  sizes: { js: number; jsGz: number; wasm: number; wasmGz: number };
  versions: string[];
  scriptwVersion: string;
  build: string;
  typed: boolean;
}
interface LoadTiming { fetchMs: number; instantiateMs: number; startMs: number; bytes: number; transfer: number }

const config = (globalThis as unknown as { __scriptw: Config }).__scriptw;
const KEY = "scriptw-site-mode";
const asked = new URLSearchParams(location.search).get("mode");
let stored: string | null = null;
try { stored = sessionStorage.getItem(KEY); } catch { /* storage blocked */ }
const mode: Mode = asked === "js" || asked === "wasm" ? asked : stored === "js" ? "js" : "wasm";
try { sessionStorage.setItem(KEY, mode); } catch { /* storage blocked */ }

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
  if (link) link.href = `${link.getAttribute("href")}?mode=${mode}`;
}
$<HTMLSelectElement>("#picker").addEventListener("change", (event) => {
  location.href = `/examples/${(event.target as HTMLSelectElement).value}/?mode=${mode}`;
});
const what = config.versions.length ? config.versions.join(", ") : "no framework";
$("#stage-label").textContent = `${config.title}${config.versions[0] ? ` · ${config.versions[0].split(" ").pop()}` : ""} · ${mode === "wasm" ? "WebAssembly" : "JavaScript"}`;
$("#compiled").innerHTML = mode === "wasm"
  ? `This page runs one WebAssembly module (${kb(config.sizes.wasmGz)} gzipped): the example with ${escapeHtml(what)}, compiled by scriptw ${escapeHtml(config.scriptwVersion)} ${config.typed ? "from the example's TypeScript and the same packages the JavaScript build bundles" : "from the same bundle the JavaScript build ships"}. Only the small page shell around it is JavaScript.`
  : `This page runs the JavaScript bundle (${kb(config.sizes.jsGz)} gzipped): the example with ${escapeHtml(what)}, as a browser normally gets it. Switch to WASM to run the same bundle compiled by scriptw.`;

// ── measurements ───────────────────────────────────────────────────────────────────────────────────────────────────
let load: LoadTiming | null = null;
let failed: string | null = null;
const ops = new Map<string, number[]>();
let lastOp: { name: string; ms: number } | null = null;
const frames: number[] = [];
const updates: number[] = [];
const KEEP = 240;
const push = (list: number[], value: number): void => { list.push(value); if (list.length > KEEP) list.shift(); };

(globalThis as unknown as { __scriptwReport: (kind: string, ms: number) => void }).__scriptwReport = (kind, value) => {
  if (kind === "update") push(updates, value);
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
  else if (load) set("headline", `ready in <b>${ms(load.fetchMs + load.instantiateMs + load.startMs, 0)}</b> · ${kb(load.transfer)} gzipped · ${mode === "wasm" ? "WebAssembly" : "JavaScript"}`);
  set("load-table", load === null ? "<tr><td>loading…</td></tr>" : [
    `<tr><td>download (gzipped)</td><td>${kb(load.transfer)}</td></tr>`,
    `<tr><td>${mode === "wasm" ? "fetch + unpack" : "fetch"}</td><td>${ms(load.fetchMs, 0)}</td></tr>`,
    mode === "wasm" ? `<tr><td>compile + instantiate</td><td>${ms(load.instantiateMs, 0)}</td></tr>` : "",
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
  const response = await fetch(`${base}app.wasm.gz`);
  if (!response.ok || !response.body) throw new Error(`no ${base}app.wasm.gz`);
  const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const t1 = performance.now();
  const module = await instantiateWasmGc(bytes, { error: (...x: unknown[]) => console.error(...x) });
  const t2 = performance.now();
  await module.main();
  load = { fetchMs: t1 - t0, instantiateMs: t2 - t1, startMs: performance.now() - t2, bytes: bytes.length, transfer: config.sizes.wasmGz };
}
start().catch((e: unknown) => {
  failed = String(e instanceof Error ? e.message : e);
  console.error(e);
});
(globalThis as unknown as { scriptwSite: unknown }).scriptwSite = { mode, snapshot: () => ({ load, failed, ops: Object.fromEntries(ops), frames: { median: quantile(frames, 0.5) }, updates: { median: quantile(updates, 0.5) } }) };

// The source panel: one file shown at a time, and Copy puts the shown file on the clipboard.
const sourcePanel = document.querySelector<HTMLElement>(".source");
if (sourcePanel) {
  const panes = [...sourcePanel.querySelectorAll<HTMLElement>("pre.code")];
  const tabs = [...sourcePanel.querySelectorAll<HTMLButtonElement>(".source-tabs button")];
  for (const tab of tabs) tab.addEventListener("click", () => {
    for (const t of tabs) t.setAttribute("aria-selected", String(t === tab));
    for (const pane of panes) pane.hidden = pane.dataset["file"] !== tab.dataset["file"];
  });
  const copy = sourcePanel.querySelector<HTMLButtonElement>("#source-copy");
  copy?.addEventListener("click", () => {
    const shown = panes.find((pane) => !pane.hidden);
    if (!shown) return;
    void navigator.clipboard.writeText(shown.textContent ?? "").then(() => {
      copy.textContent = "Copied";
      setTimeout(() => { copy.textContent = "Copy"; }, 1200);
    });
  });
}
