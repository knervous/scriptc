// The f16-mesh split on N JavaScript worker_threads over SharedArrayBuffers (split.ts, chunks claimed from a
// WorkCounter): the threaded JavaScript reference for the threads=shared lanes. One untimed round starts the workers.
//   node workers.ts [workers]   (default 4)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { fnv1a } from "../common/input.ts";
import { CHUNKS, F, ROUNDS, V, fillMesh, maxError, packChunk } from "./split.ts";

interface Shared { mesh: SharedArrayBuffer; packed: SharedArrayBuffer; back: SharedArrayBuffer; cells: SharedArrayBuffer }

if (!isMainThread) {
  const { mesh, packed, back, cells } = workerData as Shared;
  const m = new Float32Array(mesh), p = new Uint16Array(packed), b = new Float32Array(back);
  const counter = new WorkCounter(new Int32Array(cells), 0, CHUNKS);
  parentPort!.on("message", () => {
    let done = 0;
    for (let chunk = counter.claim(); chunk >= 0; chunk = counter.claim()) { packChunk(m, p, b, chunk); done++; }
    parentPort!.postMessage(done);
  });
} else {
  const n = Number(process.argv[2] ?? "4");
  const shared: Shared = { mesh: new SharedArrayBuffer(V * F * 4), packed: new SharedArrayBuffer(V * F * 2), back: new SharedArrayBuffer(V * F * 4), cells: new SharedArrayBuffer(4) };
  const mesh = new Float32Array(shared.mesh);
  fillMesh(mesh);
  const counter = new WorkCounter(new Int32Array(shared.cells), 0, CHUNKS);
  const workers: Worker[] = [];
  for (let i = 0; i < n; i++) workers.push(new Worker(new URL(import.meta.url), { workerData: shared }));
  const round = (): Promise<number> => {
    counter.reset();
    let left = workers.length, chunks = 0;
    return new Promise<number>((resolve) => {
      for (const w of workers) {
        w.once("message", (done: number) => { chunks += done; if (--left === 0) resolve(chunks); });
        w.postMessage(0);
      }
    });
  };
  round().then(async () => {
    const t0 = performance.now();
    for (let r = 0; r < ROUNDS; r++) await round();
    const ms = performance.now() - t0;
    for (const w of workers) await w.terminate();
    console.log("bytes", mesh.byteLength, "->", shared.packed.byteLength, "max position error", maxError(mesh, new Float32Array(shared.back)), "packed", fnv1a(new Uint8Array(shared.packed)));
    console.log(`time ${ms.toFixed(1)}`);
  });
}
