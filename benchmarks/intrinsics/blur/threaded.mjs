// The blur's threaded program for the threads=shared lanes (common/threads.mjs): shared.ts, one instance per worker on
// one shared memory laid out by shared-layout.mjs. The owner's instance fills the image; a round resets the counter and
// lets every worker claim bands until none are left. One untimed round starts the workers, as in threads.ts.
import { args, memoryDescriptor, ROUNDS } from "./shared-layout.mjs";

export const program = "shared.ts";
export const memory = memoryDescriptor;
export const jsReference = { name: "js 4 workers", argv: ["workers.ts", "4"], note: "4 worker_threads over SharedArrayBuffer, bands claimed from a WorkCounter" };

export async function run(threads) {
  const blur = threads.exports;
  if (blur.bytesFree) throw new Error("shared.wasm allocates typed arrays: its heap would overlap the buffers (shared-layout.mjs)");
  blur.fill(...args.fill);
  const round = () => { blur.reset(...args.reset); return threads.all("work", args.work); };
  await round();
  let jobs = 0;
  const t0 = performance.now();
  for (let r = 0; r < ROUNDS; r++) jobs += (await round()).reduce((a, b) => a + b, 0);
  const ms = performance.now() - t0;
  return `bands 24 jobs ${jobs} blurred ${blur.checksum(...args.checksum)}\ntime ${ms.toFixed(1)}\n`;
}
