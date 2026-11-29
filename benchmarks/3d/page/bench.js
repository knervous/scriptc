// One lane per page: `?lane=js&js=<url>` loads a JavaScript build, `?lane=wasm&wasm=<url>&host=<url>` a WasmGC build,
// with `modules=<url>` for the npm packages it leaves as JavaScript. `count=1` counts the host imports called (timings
// are then not meaningful). The runner (../run.mjs) calls window.bench.* through Playwright.
const params = new URLSearchParams(location.search);
const counts = new Map();
let counting = false;

async function load() {
  if (params.get("lane") === "js") return await import(params.get("js"));
  const { instantiateWasmGc } = await import(params.get("host"));
  const bytes = new Uint8Array(await (await fetch(params.get("wasm"))).arrayBuffer());
  const modules = params.get("modules") ? (await import(params.get("modules"))).modules : undefined;
  if (params.get("count") === "1") {
    // Each import table wrapped in a copy (an npm package's module namespace cannot be written).
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = (mod, imports) => {
      WebAssembly.instantiate = instantiate;
      for (const [ns, table] of Object.entries(imports ?? {})) {
        if (ns === "'" || typeof table !== "object" || table === null) continue;
        const copy = {};
        for (const [k, f] of Object.entries(table)) {
          if (typeof f !== "function") { copy[k] = f; continue; }
          const key = `${ns}.${k}`;
          copy[k] = function (...a) { if (counting) counts.set(key, (counts.get(key) ?? 0) + 1); return f.apply(this, a); };
        }
        imports[ns] = copy;
      }
      return instantiate.call(WebAssembly, mod, imports);
    };
  }
  const m = await instantiateWasmGc(bytes, { error: (...a) => console.error(...a), ...(modules ? { modules } : {}) });
  const ex = m.instance.exports;
  // A compiled exception reaches the page as a WebAssembly.Exception: rethrown as an Error with the module's text for it.
  const readable = (e) => (e instanceof WebAssembly.Exception && ex.exn && e.is(ex.exn) ? new Error(String(ex.exnText(e.getArg(ex.exn, 0)))) : e);
  const guarded = (f) => (...a) => { try { return f(...a); } catch (e) { throw readable(e); } };
  try { await m.main(); } catch (e) { throw readable(e); }
  // Class-site experiment builds (SCRIPTC_WASMGC_CLASS_SITES): a recording module's per-site table, a guarded module's guard counters.
  const sites = typeof ex.__cs_n === "function" ? () => { const n = 5 * ex.__cs_n(), out = new Array(n); for (let i = 0; i < n; i++) out[i] = ex.__cs_get(i); return out; } : undefined;
  const guards = typeof ex.__cs_hits === "function" ? () => ({ hits: ex.__cs_hits(), misses: ex.__cs_misses() }) : undefined;
  return { ...Object.fromEntries(["setup", "frame", "ready"].filter((k) => typeof ex[k] === "function").map((k) => [k, guarded(ex[k])])), sites, guards };
}

const app = await load();
const canvas = document.getElementById("scene");
window.bench = {
  /** Builds the scene with `n` meshes: a JavaScript build's setup may answer a promise, a WasmGC build's says when it
   * is done through ready() (1, or -1 after a failure it logged). */
  async setup(n) {
    await app.setup(params.get("lane") === "js" ? canvas : "scene", n);
    if (typeof app.ready === "function") {
      while (app.ready() === 0) await new Promise((r) => setTimeout(r, 10));
      if (app.ready() < 0) throw new Error("setup failed");
    }
  },
  /** `warmup` untimed frames, then `frames` timed ones: each frame's script time, the last checksum, and host calls. */
  run(warmup, frames) {
    let t = 0, checksum = 0;
    for (let i = 0; i < warmup; i++) checksum = app.frame((t += 16));
    counts.clear();
    counting = true;
    const times = [], g0 = app.guards?.();
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      checksum = app.frame((t += 16));
      times.push(performance.now() - t0);
    }
    counting = false;
    const g1 = app.guards?.();
    // Guard counters over the timed frames (per frame), and a recording module's site table (whole run).
    const guards = g0 && g1 && frames ? { hits: (g1.hits - g0.hits) / frames, misses: (g1.misses - g0.misses) / frames } : undefined;
    return { times, checksum, calls: Object.fromEntries(counts), guards, sites: app.sites?.() };
  },
  /** The WebGL renderer behind the page (unmasked where the browser allows it). */
  webgl: () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return null;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  },
};
window.__ready = true;
