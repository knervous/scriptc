// Runs sum.wasm on two worker threads under Node, through the loader entry named on the command line.
import fs from "node:fs";

const { startWasmGcThreads } = await import(process.argv[2]);
const threads = await startWasmGcThreads(fs.readFileSync("sum.wasm"), { workers: 2 });
const parts = await threads.all("part", (worker) => [worker, threads.threads]);
console.log(threads.threads, parts.join(" "), parts.reduce((a, b) => a + b, 0));
await threads.terminate();
