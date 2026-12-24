// What loading one lane costs, phase by phase, on a page that has done nothing else (../load.mjs opens it).
//   ?lane=js&js=<url>                                   import, setup, the first frame, the next frames
//   ?lane=wasm&wasm=<url>&host=<url>[&how=stream]       compile, instantiate, main, setup, the first frame, the next frames
// `how=stream` compiles with compileStreaming, which is what lets the engine cache its code between visits; otherwise the
// bytes are fetched first and `compile` holds the compilation alone. The download is reported by itself: it is over the
// loopback interface, so a real one is worked out from the module's compressed size. A split module (experimentalColdSplit)
// loads its second half in the background, as loadWasmGc does; `cold` says when it was in place, counted from the end
// of instantiation, and whether a call into it could not wait.
const params = new URLSearchParams(location.search);
const canvas = document.getElementById("scene");
const phases = {};
const phase = async (name, run) => { const t0 = performance.now(); const r = await run(); phases[name] = performance.now() - t0; return r; };

window.load = async (meshes, frames) => {
  let app, cold = null;
  if (params.get("lane") === "js") {
    // (streamed, the import is the download: fetching first would pay for it twice)
    if (params.get("how") !== "stream") await phase("download", async () => (await fetch(params.get("js"))).arrayBuffer());
    app = await phase("import", () => import(params.get("js")));
  } else {
    const { instantiateWasmGc, linkedCompileOptions, splitRecord, coldModuleAt } = await phase("host", () => import(params.get("host")));
    const options = linkedCompileOptions(false);
    let module;
    if (params.get("how") === "stream") module = await phase("compile", () => WebAssembly.compileStreaming(fetch(params.get("wasm")), options));
    else {
      const bytes = await phase("download", async () => (await fetch(params.get("wasm"))).arrayBuffer());
      module = await phase("compile", () => WebAssembly.compile(bytes, options));
    }
    const opts = { error: (...a) => console.error(...a) }, split = splitRecord?.(module);
    let early = false;
    if (split) {
      const urls = split.parts.map((file) => new URL(file, new URL(params.get("wasm"), location.href)));
      const source = coldModuleAt(urls, (k) => WebAssembly.compileStreaming(fetch(urls[k]), options));
      opts.cold = { later: params.get("cold") === "call" ? undefined : source.later, now: (k) => { early = true; return source.now(k); } };
    }
    const program = await phase("instantiate", () => instantiateWasmGc(module, opts));
    if (split) { const from = performance.now(); program.cold.then(() => { cold = { at: performance.now() - from, early }; }, (e) => { cold = { error: String(e) }; }); }
    await phase("main", () => program.main());
    app = program.instance.exports;
    if (typeof app["~ran"] === "function") window.ran = () => { const out = []; try { for (let i = 0; ; i++) out.push(app["~ran"](i)); } catch { return out; } };   // (past the last function it traps)
  }
  await phase("setup", async () => {
    await app.setup(params.get("lane") === "js" ? canvas : "scene", meshes);
    if (typeof app.ready === "function") {
      while (app.ready() === 0) await new Promise((r) => setTimeout(r, 1));
      if (app.ready() < 0) throw new Error("setup failed");
    }
  });
  let t = 0, checksum = 0;
  await phase("frame1", () => { checksum = app.frame((t += 16)); });
  const times = [];
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    checksum = app.frame((t += 16));
    times.push(performance.now() - t0);
    // Background compilation finishes, and the main thread takes its code, between tasks: a page's frames are tasks.
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  }
  return { phases, times, checksum, cold };
};
