// The particles threaded program for the threads=shared lanes (../common/threads.mjs): shared.ts, one instance per
// worker on one shared memory. A round lets every worker run HASH_EVERY frames of chunks of particles until none are
// left (step.ts's per-particle `step`, the shape a kernel body takes), and the records are hashed after each round,
// where main.ts hashes them. One untimed round on scratch particles starts the workers. The result line is main.ts's.
const N = 20000, STRIDE = 32, FRAMES = 120, HASH_EVERY = 30;
// The spans start at 1 MiB, above the module's own heap.
const upload = 1 << 20, cells = upload + N * STRIDE;
const pages = Math.ceil((cells + 64) / 65536);
const span = { upload: [upload, N * STRIDE], cells: [cells, 4] };

export const program = "shared.ts";
export const memory = { initial: pages, maximum: pages, shared: true };
export const jsReference = { name: "js 4 workers", argv: ["workers.ts", "4"], note: "4 worker_threads over a SharedArrayBuffer, the same split (step.ts)" };

export async function run(threads) {
  const m = threads.exports;
  const round = () => { m.reset(...span.cells); return threads.all("frames", [...span.upload, ...span.cells]); };
  m.fill(...span.upload);
  await round();
  new Uint8Array(threads.memory.buffer, upload, N * STRIDE).fill(0);
  m.fill(...span.upload);
  let h = 0;
  const t0 = performance.now();
  for (let f = 0; f < FRAMES; f += HASH_EVERY) { await round(); h = Math.imul(h ^ m.hash(...span.upload), 16777619); }
  const ms = performance.now() - t0;
  const top = new Int32Array(threads.memory.buffer, 128, 1)[0];
  if (top > upload) throw new Error(`the module's shared heap reaches ${top}, past the spans at ${upload}`);
  return `vertex bytes ${N * STRIDE} frames ${FRAMES} hash ${h >>> 0}\ntime ${ms.toFixed(1)}\n`;
}
