// A cycle entered at a different member by a worker: the main thread
// imports beta, so alpha's body runs first and reads beta's const early;
// the worker imports alpha, so beta's body runs first and reads alpha's
// const early. Each thread throws Node's ReferenceError for its own order.
import { Worker } from "node:worker_threads";
import { betaValue } from "./beta.ts";
console.log("main", betaValue);
await new Promise<void>((resolve) => {
  const worker = new Worker(new URL("./worker.ts", import.meta.url));
  worker.once("exit", () => resolve());
});
console.log("main done");
