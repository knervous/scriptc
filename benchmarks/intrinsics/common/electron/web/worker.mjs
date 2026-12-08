// run-program.mjs in a renderer's module Worker (page.mjs &in=worker): the job comes as the first message.
import * as host from "/dist/backend/wasmgc/host.js";
import { runProgram } from "/bench/run-program.mjs";

const read = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
self.onmessage = async ({ data: job }) => {
  try { self.postMessage(await runProgram(job, { host, read })); } catch (e) { self.postMessage({ error: String(e?.stack ?? e) }); }
};
