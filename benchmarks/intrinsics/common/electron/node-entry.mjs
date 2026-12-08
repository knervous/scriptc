// run-program.mjs in a Node-flavoured realm (electron.mjs). Electron's main process imports it and calls run(job);
// a utility process gets the job as its first parentPort message and a worker_thread as workerData, and post the
// answer back; plain Node and ELECTRON_RUN_AS_NODE=1 take --job=<json> and print `@@RESULT <json>`. Job URLs are
// file: URLs here; the compiler's host loader is the one beside this repository's dist.
import { readFileSync } from "node:fs";
import path from "node:path";
import { isMainThread, parentPort as workerPort, workerData } from "node:worker_threads";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const hostUrl = pathToFileURL(path.resolve(here, "../../../../packages/compiler/dist/backend/wasmgc/host.js")).href;

export async function run(job) {
  const host = await import(hostUrl);
  const { runProgram } = await import("./run-program.mjs");
  return runProgram(job, { host, read: async (url) => new Uint8Array(readFileSync(fileURLToPath(url))) });
}

const answer = (p) => p.then((r) => r, (e) => ({ error: String(e?.stack ?? e) }));
if (process.parentPort) {
  process.parentPort.once("message", async (e) => process.parentPort.postMessage(await answer(run(e.data))));
} else if (!isMainThread && workerData?.job) {
  workerPort.postMessage(await answer(run(workerData.job)));
} else {
  const arg = process.argv.find((a) => a.startsWith("--job="));
  if (arg) process.stdout.write(`@@RESULT ${JSON.stringify(await answer(run(JSON.parse(arg.slice(6)))))}\n`);
}
