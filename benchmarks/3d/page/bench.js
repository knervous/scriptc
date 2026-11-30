// One lane per page: `?lane=js&js=<url>` loads a JavaScript build, `?lane=wasm&wasm=<url>&host=<url>` a WasmGC build,
// with `modules=<url>` for the npm packages it leaves as JavaScript. `count=1` counts the host imports called (timings
// are then not meaningful). `kernels=gpu|verify|cpu` serves the build's kernel sidecars (`<wasm stem>.kernels.json`
// and `.wgsl`) through a kernel host that waits for the program's own device (scriptw/kernel's useKernelDevice).
// The runner (../run.mjs) calls window.bench.* through Playwright.
const params = new URLSearchParams(location.search);
const counts = new Map();
let counting = false;
// The devices the page's code asks for, so a frame can be timed until its GPU work is done (runGpu). The library is
// not changed: the page wraps the WebGPU entry point it calls.
const devices = [];
if (globalThis.GPUAdapter) {
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...a) { const d = await request.apply(this, a); devices.push({ device: d, info: this.info }); return d; };
}
let kernelHost = null, kernelNames = [];

// `check=1` (a check page, never a timed one): the bytes the page's code hands the GPU, as each GPU buffer holds them
// once uploads leave them (WebGPU writeBuffer and mapped ranges at unmap; WebGL bufferData and bufferSubData into the
// bound buffer), in creation order, and a running digest of texture uploads. Lanes of one library run the same code, so
// these compare across lanes whatever the number of writes. The canvas textures are also made copyable (COPY_SRC) so
// the frame's pixels can be read back (pixels).
const checking = params.get("check") === "1";
const shadows = [], shadowOf = new WeakMap(), canvasTextures = new Map();
let textureDigest = 0x811c9dc5, textureUploads = 0, internal = false;
const fnv = (h, bytes) => { for (let k = 0; k < bytes.length; k++) h = Math.imul(h ^ bytes[k], 16777619); return h; };
/** The bytes of a BufferSource argument: `offset` and `size` in elements of a typed array, in bytes otherwise. */
const sourceBytes = (data, offset, size) => {
  if (ArrayBuffer.isView(data)) {
    const per = data.BYTES_PER_ELEMENT ?? 1, at = data.byteOffset + (offset ?? 0) * per;
    return new Uint8Array(data.buffer, at, size === undefined ? data.byteLength - (offset ?? 0) * per : size * per);
  }
  return new Uint8Array(data, offset ?? 0, size === undefined ? data.byteLength - (offset ?? 0) : size);
};
/** Writes `bytes` at `at` into a shadow; a write WebGPU or WebGL will refuse (out of range) is left to it. */
const put = (s, bytes, at) => { if (s && at >= 0 && at + bytes.length <= s.bytes.length) s.bytes.set(bytes, at); };
const shadow = (owner, label, size) => { const s = { label: String(label ?? ""), bytes: new Uint8Array(size) }; shadows.push(s); shadowOf.set(owner, s); return s; };
if (checking && globalThis.GPUDevice) {
  const D = GPUDevice.prototype, Q = GPUQueue.prototype, B = GPUBuffer.prototype;
  const createBuffer = D.createBuffer, writeBuffer = Q.writeBuffer, writeTexture = Q.writeTexture;
  const getMappedRange = B.getMappedRange, unmap = B.unmap, mapAsync = B.mapAsync;
  const mapped = new WeakMap(), writable = new WeakSet();
  D.createBuffer = function (desc) { const b = createBuffer.call(this, desc); if (!internal) { shadow(b, desc.label, desc.size); if (desc.mappedAtCreation) writable.add(b); } return b; };
  B.mapAsync = function (mode, ...a) { if (mode & GPUMapMode.WRITE) writable.add(this); else writable.delete(this); return mapAsync.call(this, mode, ...a); };
  B.getMappedRange = function (offset = 0, size) { const r = getMappedRange.call(this, offset, size); if (writable.has(this)) (mapped.get(this) ?? mapped.set(this, []).get(this)).push([offset, r]); return r; };
  B.unmap = function () { const s = shadowOf.get(this); for (const [offset, r] of mapped.get(this) ?? []) put(s, new Uint8Array(r), offset); mapped.delete(this); writable.delete(this); return unmap.call(this); };
  Q.writeBuffer = function (buffer, at, data, offset, size) { try { put(shadowOf.get(buffer), sourceBytes(data, offset, size), at); } catch {} return writeBuffer.apply(this, arguments); };
  Q.writeTexture = function (dest, data, layout, size) { textureDigest = fnv(textureDigest, sourceBytes(data)); textureUploads++; return writeTexture.apply(this, arguments); };
}
if (checking && globalThis.GPUCanvasContext) {
  const P = GPUCanvasContext.prototype, configure = P.configure, current = P.getCurrentTexture;
  P.configure = function (desc) { canvasTextures.set(this, { device: desc.device, texture: null }); return configure.call(this, { ...desc, usage: (desc.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC }); };
  P.getCurrentTexture = function () { const t = current.call(this); const c = canvasTextures.get(this); if (c) c.texture = t; return t; };
}
for (const GL of checking ? [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext].filter(Boolean) : []) {
  const P = GL.prototype, createBuffer = P.createBuffer, bindBuffer = P.bindBuffer, bufferData = P.bufferData, bufferSubData = P.bufferSubData;
  const bound = new WeakMap();
  P.createBuffer = function () { const b = createBuffer.call(this); if (b) shadow(b, "gl", 0); return b; };
  P.bindBuffer = function (target, b) { (bound.get(this) ?? bound.set(this, new Map()).get(this)).set(target, b); return bindBuffer.call(this, target, b); };
  P.bufferData = function (target, data, usage, offset, length) {
    const s = shadowOf.get(bound.get(this)?.get(target));
    if (s) { try { s.bytes = typeof data === "number" ? new Uint8Array(data) : sourceBytes(data, offset, length || undefined).slice(); } catch {} }
    return bufferData.apply(this, arguments);
  };
  P.bufferSubData = function (target, at, data, offset, length) { try { put(shadowOf.get(bound.get(this)?.get(target)), sourceBytes(data, offset, length || undefined), at); } catch {} return bufferSubData.apply(this, arguments); };
  for (const m of ["texImage2D", "texSubImage2D", "texImage3D", "texSubImage3D", "compressedTexImage2D", "compressedTexSubImage2D"]) {
    const f = P[m];
    if (!f) continue;
    P[m] = function (...a) { const v = a.find((x) => ArrayBuffer.isView(x)); if (v) textureDigest = fnv(textureDigest, sourceBytes(v)); textureUploads++; return f.apply(this, a); };
  }
}

async function load() {
  if (params.get("lane") === "js") return await import(params.get("js"));
  const { instantiateWasmGc } = await import(params.get("host"));
  const bytes = new Uint8Array(await (await fetch(params.get("wasm"))).arrayBuffer());
  let modules = params.get("modules") ? (await import(params.get("modules"))).modules : undefined;
  if (params.get("kernels")) {
    const stem = params.get("wasm").replace(/\.wasm$/, "");
    const { createKernelHost } = await import(params.get("host").replace(/wasmgc\/host\.js$/, "wgsl/kernel-host.js"));
    const [manifest, wgsl] = await Promise.all([fetch(`${stem}.kernels.json`).then((r) => r.json()), fetch(`${stem}.kernels.wgsl`).then((r) => r.text())]);
    const mode = params.get("kernels");
    kernelNames = manifest.kernels.map((k) => k.name);
    kernelHost = await createKernelHost({ manifest, wgsl, device: "program", kernels: mode === "cpu" ? "cpu" : mode === "auto" ? "auto" : "gpu", verify: mode === "verify" });
    modules = { ...(modules ?? {}), "scriptw:kernels": kernelHost.imports };
  }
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
  const sites = typeof ex.__cs_n === "function" ? () => {
    const n = 5 * ex.__cs_n(), out = new Array(n), fields = {};
    for (let i = 0; i < n; i++) out[i] = ex.__cs_get(i);
    // A site's first plain-object receiver's own keys, where it saw one.
    if (typeof ex.__cs_fields === "function") for (let k = 0; k < n / 5; k++) { const f = ex.__cs_fields(k); if (f) fields[k] = Array.from(f); }
    return { data: out, fields };
  } : undefined;
  // A counted profile-guided build (experimentalJsSpecializeCounters): per guarded site its entries (2k) and generic fallbacks (2k + 1).
  const pgoGuards = typeof ex.__pgo_sites === "function" ? () => {
    let entries = 0, misses = 0;
    for (let k = 0; k < ex.__pgo_sites(); k++) { entries += ex.__pgo_count(2 * k); misses += ex.__pgo_count(2 * k + 1); }
    return { hits: entries - misses, misses };
  } : undefined;
  const guards = typeof ex.__cs_hits === "function" ? () => ({ hits: ex.__cs_hits(), misses: ex.__cs_misses() }) : pgoGuards;
  return { ...Object.fromEntries(["setup", "frame", "ready"].filter((k) => typeof ex[k] === "function").map((k) => [k, guarded(ex[k])])), sites, guards };
}

const app = await load();
const canvas = document.getElementById("scene");
let lastT = 0;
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
  /** Twice `warmup` untimed frames, then `frames` timed ones: each frame's script time, the last checksum, and host
   * calls. With a kernel host, the page waits between the two warmups until the kernels are ready on the device the
   * program handed over (its pipelines compile asynchronously), so every timed frame takes the lane it will keep. Every
   * lane runs the same frames, so their checksums compare. */
  async run(warmup, frames) {
    let t = 0, checksum = 0;
    for (let i = 0; i < warmup; i++) checksum = app.frame((t += 16));
    if (kernelHost) await kernelHost.ready();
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
    lastT = t;
    const g1 = app.guards?.();
    // Guard counters over the timed frames (per frame), and a recording module's site table (whole run).
    const guards = g0 && g1 && frames ? { hits: (g1.hits - g0.hits) / frames, misses: (g1.misses - g0.misses) / frames } : undefined;
    return { times, checksum, calls: Object.fromEntries(counts), guards, sites: app.sites?.() };
  },
  /** A check page's uploads: each GPU buffer's bytes as uploads left them (creation order), and the texture uploads'
   * running digest. */
  uploads() {
    let h = 0x811c9dc5, bytes = 0;
    for (const s of shadows) { h = fnv(h, new TextEncoder().encode(`${s.label}:${s.bytes.length};`)); h = fnv(h, s.bytes); bytes += s.bytes.length; }
    return { buffers: shadows.length, bytes, digest: h >>> 0, textures: textureUploads, textureDigest: textureDigest >>> 0 };
  },
  /** Each GPU buffer's label, length and FNV-1a digest (the parts uploads() combines, in its order): which buffer two
   * lanes whose uploads differ differ in. */
  uploadDetails() {
    return shadows.map((s) => ({ label: s.label, bytes: s.bytes.length, digest: fnv(0x811c9dc5, s.bytes) >>> 0 }));
  },
  /** Buffer `index`'s bytes (in uploads() order) as 32-bit floats, to compare one buffer two lanes differ in. */
  uploadFloats(index) {
    const b = shadows[index]?.bytes;
    return b ? Array.from(new Float32Array(b.buffer, b.byteOffset, b.length >> 2)) : null;
  },
  /** One more frame, and an FNV-1a hash of its pixels with the count unlike the top-left one (0: nothing but the clear
   * colour). A WebGPU canvas is read from the texture the frame drew into (a check page makes it COPY_SRC), otherwise
   * through a 2D canvas, in the frame's own task. */
  async pixels() {
    const hashOf = (px, width, height, rowBytes) => {
      let h = 0x811c9dc5, drawn = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width * 4; x++) h = Math.imul(h ^ px[y * rowBytes + x], 16777619);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const k = y * rowBytes + x * 4;
        if (px[k] !== px[0] || px[k + 1] !== px[1] || px[k + 2] !== px[2]) drawn++;
      }
      return { hash: h >>> 0, drawn };
    };
    for (const c of canvasTextures.values()) c.texture = null;
    app.frame((lastT += 16));
    const drawnInto = [...canvasTextures.values()].find((c) => c.texture);
    if (drawnInto) {
      const { device, texture } = drawnInto, width = texture.width, height = texture.height, rowBytes = Math.ceil(width * 4 / 256) * 256;
      internal = true;
      const out = device.createBuffer({ size: rowBytes * height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      internal = false;
      const enc = device.createCommandEncoder();
      enc.copyTextureToBuffer({ texture }, { buffer: out, bytesPerRow: rowBytes }, [width, height]);
      device.queue.submit([enc.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const r = hashOf(new Uint8Array(out.getMappedRange()), width, height, rowBytes);
      out.unmap(); out.destroy();
      return r;
    }
    const copy = document.createElement("canvas");
    copy.width = canvas.width; copy.height = canvas.height;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0);
    return hashOf(ctx.getImageData(0, 0, copy.width, copy.height).data, copy.width, copy.height, copy.width * 4);
  },
  /** As run, with each frame also timed until the device has finished the work it queued: `times` the frame call's
   * script time, `done` until `onSubmittedWorkDone` settles. `floor` is that wait for an empty queue, measured after
   * the frames. */
  async runGpu(warmup, frames) {
    const device = devices[devices.length - 1]?.device;
    if (!device) throw new Error("runGpu: the page's code asked for no GPUDevice");
    let t = 0, checksum = 0;
    for (let i = 0; i < warmup; i++) { checksum = app.frame((t += 16)); await device.queue.onSubmittedWorkDone(); }
    if (kernelHost) await kernelHost.ready();
    for (let i = 0; i < warmup; i++) { checksum = app.frame((t += 16)); await device.queue.onSubmittedWorkDone(); }
    const times = [], done = [], floor = [];
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      checksum = app.frame((t += 16));
      const t1 = performance.now();
      await device.queue.onSubmittedWorkDone();
      times.push(t1 - t0);
      done.push(performance.now() - t0);
    }
    for (let i = 0; i < 20; i++) { const t0 = performance.now(); await device.queue.onSubmittedWorkDone(); floor.push(performance.now() - t0); }
    lastT = t;
    return { times, done, floor, checksum, calls: {} };
  },
  /** The WebGPU adapter the page's code got, and the kernel host's reports (runs by lane, residents, errors). */
  gpuInfo() {
    const info = devices[devices.length - 1]?.info;
    const reports = kernelHost?.reports ?? [];
    const lanes = kernelHost ? { ...kernelHost.totals.runs } : {};
    const verified = reports.filter((r) => r.lane === "verify" && r.compared);
    return {
      adapter: info ? { vendor: info.vendor, architecture: info.architecture } : null,
      kernels: kernelHost ? { device: kernelHost.device !== null, laneByKernel: Object.fromEntries(kernelNames.map((k) => [k, kernelHost.runtime.lane(k)])), lanes, residents: kernelHost.residents.map((r) => ({ ...r })), errors: kernelHost.errors, unavailable: [...kernelHost.unavailable],
        reasons: [...new Set(reports.filter((r) => r.reason).map((r) => r.reason))].slice(0, 5),
        verify: verified.length ? { runs: verified.length, maxUlps: Math.max(...verified.map((r) => r.maxUlps)), maxAbs: Math.max(...verified.map((r) => r.maxAbs)),
          overTolerance: verified.reduce((a, r) => a + r.overTolerance, 0), compared: verified.reduce((a, r) => a + r.compared, 0), special: verified.reduce((a, r) => a + r.special.nan + r.special.inf + r.special.subnormal, 0) } : null } : null,
    };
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
