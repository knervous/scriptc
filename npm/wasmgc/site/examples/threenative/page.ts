// The WASM build's page code: ThreeNative's engine module, the shim inside it, and the scene compiled by scriptw,
// linked so that each call from the scene reaches the engine wasm to wasm. src/shell.ts calls start() with the
// compiled scene's bytes.
//
//   1. The engine: ThreeNative's published web module (Emscripten glue and .wasm, the same files the JS build's facade
//      loads), instantiated through the glue's `instantiateWasm` hook so this page holds its exports, table and memory.
//   2. WebGPU on the stage's canvas, through the engine's own web host (tnw_web_init, as the facade starts it).
//   3. shim.wasm (shim.c and host.c, build.mjs): a position-independent module placed inside the engine's memory and
//      table, importing the engine's C ABI (tn_abi.h).
//   4. The scene: instantiateLinked with the engine's memory and the shim's functions; its dispatcher goes into the
//      engine's table, so the engine can call the program back wasm to wasm.
import { CLEAR, heldTime, mountStage, orbiterCount, report } from "./controls.ts";

/** What build.mjs writes into the page: where the engine's files are, and the export key of each name this page needs
 * (the glue minifies them: `Module._tn_construct = wasmExports.Xb`). */
export interface EngineFiles {
  glue: string;
  wasm: string;
  shim: string;
  exports: Record<string, string>;
}
type Fn = (...args: number[]) => number;
type InstantiateLinked = (binary: Uint8Array, namespaces: Record<string, object>, imports: Record<string, Record<string, unknown>>) =>
  Promise<{ instance: { exports: Record<string, unknown> }; modules: Record<string, { main(): Promise<unknown> | unknown }> }>;
interface EmscriptenModule {
  specialHTMLTargets: Record<string, unknown>;
  UTF8ToString(pointer: number): string;
}

/** The web host ABI the engine module speaks (ThreeNative's WEB_HOST_ABI, web_host.cpp kWebHostAbi). */
const WEB_HOST_ABI = 15;
const CANVAS_TARGET = "!scriptw-threenative-canvas";
const READY = 1, FAILED = 2;
/** The engine's functions the shim and this page call, by their C names. */
const ENGINE_NAMES = ["tn_construct", "tn_invoke", "tn_get", "tn_set", "tn_set_callback", "tn_object_release", "tn_diagnostic_release",
  "tn_engine_version", "tn_context_create", "tnw_web_render", "tnw_web_init", "tnw_web_poll", "tnw_web_error", "tnw_web_host_abi",
  "tnw_web_renderer_state", "tnw_web_resize", "malloc", "free"];

/** The memory and table sizes a position-independent module asks for (its `dylink.0` section). */
function dylinkOf(module: WebAssembly.Module): { memorySize: number; memoryAlign: number; tableSize: number } {
  const section = WebAssembly.Module.customSections(module, "dylink.0")[0];
  if (!section) throw new Error("shim.wasm has no dylink.0 section");
  const bytes = new Uint8Array(section);
  let at = 0;
  const leb = (): number => { let value = 0, shift = 0, byte: number; do { byte = bytes[at++]!; value |= (byte & 0x7f) << shift; shift += 7; } while (byte & 0x80); return value >>> 0; };
  while (at < bytes.length) {
    const kind = bytes[at++]!, size = leb(), end = at + size;
    if (kind === 1) { const memorySize = leb(), memoryAlign = 2 ** leb(), tableSize = leb(); return { memorySize, memoryAlign, tableSize }; }
    at = end;
  }
  throw new Error("shim.wasm's dylink.0 section has no memory info");
}

export async function start(game: Uint8Array, instantiateLinked: InstantiateLinked, files: EngineFiles): Promise<void> {
  const canvas = document.createElement("canvas");
  const { width, height } = mountStage(canvas);

  // 1. The engine module, its exports held through the glue's hook.
  let instance: WebAssembly.Instance | null = null;
  const { default: createTnWeb } = await import(/* @vite-ignore */ files.glue) as { default: (options: object) => Promise<EmscriptenModule> };
  const module = await createTnWeb({
    instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) {
      void WebAssembly.instantiateStreaming(fetch(files.wasm), imports).then((result) => { instance = result.instance; done(result.instance); });
      return {};
    },
  });
  if (instance === null) throw new Error("the engine module did not instantiate");
  const exports = (instance as WebAssembly.Instance).exports as Record<string, unknown>;
  const engine = Object.fromEntries(ENGINE_NAMES.map((name) => {
    const f = exports[files.exports[name] ?? ""];
    if (typeof f !== "function") throw new Error(`the engine module has no export ${name}`);
    return [name, f as Fn];
  })) as Record<string, Fn>;
  const memory = Object.values(exports).find((v) => v instanceof WebAssembly.Memory) as WebAssembly.Memory;
  const table = Object.values(exports).find((v) => v instanceof WebAssembly.Table) as WebAssembly.Table;
  const text = (value: string): number => {
    const bytes = new TextEncoder().encode(`${value}\0`);
    const at = engine["malloc"]!(bytes.length) >>> 0;
    new Uint8Array(memory.buffer, at, bytes.length).set(bytes);
    return at;
  };
  const failure = (): string => module.UTF8ToString(engine["tnw_web_error"]!());
  if (engine["tnw_web_host_abi"]!() !== WEB_HOST_ABI) throw new Error(`the engine module speaks web host ABI ${engine["tnw_web_host_abi"]!()}, this page ${WEB_HOST_ABI}`);
  // Headroom: the engine's heap grows once, here, through its own allocator (which renews the glue's views of the
  // memory). The compiled scene keeps its view of the memory from its first use; a later growth would replace it.
  engine["free"]!(engine["malloc"]!(128 * 1024 * 1024));

  // 2. WebGPU on the canvas: the engine asks for the adapter and device, then answers Ready.
  module.specialHTMLTargets[CANVAS_TARGET] = canvas;
  if (engine["tnw_web_init"]!(text(CANVAS_TARGET), width, height, WEB_HOST_ABI) !== 0) throw new Error(failure());
  for (;;) {
    const state = engine["tnw_web_poll"]!();
    if (state === READY) break;
    if (state === FAILED) throw new Error(failure());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  // three.js's defaults, as the facade's WebGPURenderer passes them: no tone mapping, exposure 1, sRGB output, no
  // shadows (PCFShadowMap), 4 samples for `antialias: true`, full scale, no GPU timestamps.
  if (engine["tnw_web_renderer_state"]!(0, 1, text("srgb"), 0, 1, 4, 1, 0) !== 0) throw new Error(failure());

  // 3. The shim, in a block of the engine's memory and a run of its table, with a stack of its own.
  const shimModule = await WebAssembly.compileStreaming(fetch(files.shim));
  const { memorySize, memoryAlign, tableSize } = dylinkOf(shimModule);
  const align = Math.max(memoryAlign, 16), stackSize = 64 * 1024;
  const block = engine["malloc"]!(memorySize + align + stackSize + 16) >>> 0;
  new Uint8Array(memory.buffer, block, memorySize + align + stackSize + 16).fill(0);
  const memoryBase = Math.ceil(block / align) * align;
  const stackTop = Math.floor((memoryBase + memorySize + stackSize) / 16) * 16;
  const tableBase = table.grow(tableSize);
  const shim = (await WebAssembly.instantiate(shimModule, {
    env: {
      ...engine, memory, __indirect_function_table: table, page_sin: Math.sin, page_cos: Math.cos,
      __memory_base: new WebAssembly.Global({ value: "i32", mutable: false }, memoryBase),
      __table_base: new WebAssembly.Global({ value: "i32", mutable: false }, tableBase),
      __stack_pointer: new WebAssembly.Global({ value: "i32", mutable: true }, stackTop),
    },
  })).exports as Record<string, Fn>;
  shim["__wasm_apply_data_relocs"]?.();
  shim["__wasm_call_ctors"]?.();

  // 4. The scene, linked with the engine's memory and the shim; the engine calls its dispatcher through the table.
  const linked = await instantiateLinked(game, { "": {} }, { env: { memory }, engine: shim });
  const slot = table.grow(1);
  table.set(slot, linked.instance.exports["dispatch"] as Fn);
  shim["bind_set_dispatcher"]!(slot);
  await linked.modules[""]!.main();
  const scene = linked.instance.exports as Record<string, Fn>;
  shim["page_clear"]!(...CLEAR);
  scene["size"]!(width, height);
  scene["setup"]!(orbiterCount());

  const held = heldTime();
  const frame = (time: number): void => {
    const t0 = performance.now();
    scene["frame"]!(held ?? time);
    const t1 = performance.now();
    const status = scene["draw"]!();
    report("update", t1 - t0);
    report("render", performance.now() - t1);
    if (status !== 0) { console.error(`the engine refused a frame: ${failure()}`); return; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
