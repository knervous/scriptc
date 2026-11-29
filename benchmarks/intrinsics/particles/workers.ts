// The particles split on N JavaScript worker_threads over a SharedArrayBuffer (step.ts: chunks of particles claimed
// from a WorkCounter, HASH_EVERY frames each per round, hashed between rounds): the threaded JavaScript reference for
// the threads=shared lanes. One untimed round on a copy starts the workers.
//   node workers.ts [workers]   (default 4)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { fnv1a } from "../common/input.ts";
import { VertexView, VERTEX_STRIDE } from "./vertex.gen.ts";
import { CHUNKS, FRAMES, HASH_EVERY, N, fillParticles, stepChunk } from "./step.ts";

interface Shared { upload: SharedArrayBuffer; cells: SharedArrayBuffer }

if (!isMainThread) {
  const { upload, cells } = workerData as Shared;
  const io = { ps: new VertexView(new Uint8Array(upload), N) };
  const counter = new WorkCounter(new Int32Array(cells), 0, CHUNKS);
  parentPort!.on("message", () => {
    let done = 0;
    for (let chunk = counter.claim(); chunk >= 0; chunk = counter.claim()) { stepChunk(io, chunk, HASH_EVERY); done++; }
    parentPort!.postMessage(done);
  });
  parentPort!.postMessage("ready");
} else {
  const n = Number(process.argv[2] ?? "4");
  const shared: Shared = { upload: new SharedArrayBuffer(N * VERTEX_STRIDE), cells: new SharedArrayBuffer(4) };
  const upload = new Uint8Array(shared.upload);
  const counter = new WorkCounter(new Int32Array(shared.cells), 0, CHUNKS);
  const workers = await Promise.all(Array.from({ length: n }, () => new Promise<Worker>((resolve) => {
    const w = new Worker(new URL(import.meta.url), { workerData: shared });
    w.once("message", () => resolve(w));
  })));
  const round = (): Promise<unknown[]> => {
    counter.reset();
    return Promise.all(workers.map((w) => new Promise((resolve) => { w.once("message", resolve); w.postMessage(0); })));
  };
  // The untimed round runs on scratch particles, then the real ones are filled.
  fillParticles(new VertexView(upload, N));
  await round();
  upload.fill(0);
  fillParticles(new VertexView(upload, N));
  let h = 0;
  const t0 = performance.now();
  for (let f = 0; f < FRAMES; f += HASH_EVERY) { await round(); h = Math.imul(h ^ fnv1a(upload), 16777619); }
  const ms = performance.now() - t0;
  for (const w of workers) await w.terminate();
  console.log("vertex bytes", upload.length, "frames", FRAMES, "hash", h >>> 0);
  console.log(`time ${ms.toFixed(1)}`);
}
