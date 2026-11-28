// A page worker's global scope under Node (node-page-worker-shim.mjs): the
// module runs first, then the page's messages arrive at its onmessage.
import { parentPort, workerData } from "node:worker_threads";

globalThis.self = globalThis;
globalThis.postMessage = (value) => parentPort.postMessage(value);
await import(workerData.href);
parentPort.on("message", (data) => globalThis.onmessage?.({ data }));
