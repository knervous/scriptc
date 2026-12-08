// The capability lane and the threads probe in a Node-flavoured Electron layer (electron.mjs, docs/capabilities.md
// §2.1): the main process imports it and calls run(); main.cjs forks it as a utility process and starts it as a
// worker_thread, where it runs itself and posts its report; electron.mjs runs it under ELECTRON_RUN_AS_NODE=1 with
// --print. Plain Node runs it the same way (node node-layer.mjs --print).
import fs from "node:fs";
import path from "node:path";
import { isMainThread, parentPort as workerPort } from "node:worker_threads";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const caps = path.resolve(here, "..");
const repo = path.resolve(caps, "../..");
const dist = path.join(repo, "packages/compiler/dist/backend/wasmgc");
const out = path.join(caps, "out");

export async function run() {
  const host = await import(pathToFileURL(path.join(dist, "host.js")).href);
  const capabilities = await import(pathToFileURL(path.join(dist, "capabilities.js")).href);
  const { laneRows, realm, threadsProbe } = await import(pathToFileURL(path.join(caps, "web/lane-core.js")).href);
  const golden = JSON.parse(fs.readFileSync(path.join(caps, "expected.json"), "utf8"));
  const modules = fs.readdirSync(out).filter((f) => f.endsWith(".wasm")).sort();
  const read = (file) => new Uint8Array(fs.readFileSync(path.join(out, file)));
  const lane = await laneRows({ host, caps: capabilities, golden, modules, read });
  const driver = await import(pathToFileURL(path.join(repo, "benchmarks/intrinsics/blur/threaded.mjs")).href);
  const threads = await threadsProbe({ host, binary: read("threads/blur.wasm"), driver });
  return { realm: realm(host, capabilities), ...lane, threads };
}

const report = (r) => {
  if (process.parentPort) process.parentPort.postMessage(r);            // utilityProcess
  else if (!isMainThread) workerPort.postMessage(r);                    // worker_threads
  else process.stdout.write(`@@REPORT ${JSON.stringify(r)}\n`);         // --print
};
const self = process.parentPort !== undefined || !isMainThread || process.argv.includes("--print");
if (self) run().then(report, (e) => report({ error: String(e?.stack ?? e), failures: 1 }));
