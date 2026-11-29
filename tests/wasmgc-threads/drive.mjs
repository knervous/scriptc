// Runs a tests/wasmgc-threads fixture one of three ways and prints what the program prints, so the ways can be
// compared (fixtures.mjs drives each fixture):
//   node drive.mjs node <fixture>                                      the TypeScript source under Node, one thread
//   node drive.mjs wasm <fixture> <module.wasm> <host.js URL>          the compiled module, one instance
//   node drive.mjs threads <fixture> <module.wasm> <host.js URL> <n>   startWasmGcThreads: n worker_threads
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drive, layout, memory, PAGES, threadedCalls } from "./fixtures.mjs";

const [mode, fixture, wasm, hostUrl, workers] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const print = (line) => console.log(line);

if (mode === "node") {
  const mod = await import(pathToFileURL(path.join(here, `${fixture}.ts`)).href);
  const buffer = new SharedArrayBuffer(PAGES * 65536);
  await drive(fixture, { call: (n, ...a) => mod[n](...a), each: async (n, ...a) => [mod[n](...a)], span: (k) => [new Uint8Array(buffer, ...layout[k])], workers: 1 }, print);
} else {
  const host = await import(hostUrl);
  const bytes = readFileSync(wasm);
  if (mode === "wasm") {
    const m = await host.instantiateWasmGc(bytes, { memory });
    await m.main();
    // A compiled exception escaping an export, as its text (as a worker reports it).
    const call = (n, ...a) => {
      try { return m.exports[n](...a); } catch (e) {
        if (e instanceof WebAssembly.Exception && e.is(m.exports.exn)) throw new Error(`Uncaught ${m.exports.exnText(e.getArg(m.exports.exn, 0))}`);
        throw e;
      }
    };
    await drive(fixture, { call, each: async (n, ...a) => [call(n, ...a)], span: (k) => layout[k], workers: 1 }, print);
  } else {
    const t = await host.startWasmGcThreads(bytes, { workers: Number(workers), memory });
    try { await drive(fixture, threadedCalls(t), print); } finally { await t.terminate(); }
  }
}
