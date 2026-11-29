// The bitset split on N JavaScript worker_threads over SharedArrayBuffers (split.ts, chunks claimed from a
// WorkCounter): the threaded JavaScript reference for the threads=shared lanes.
//   node workers.ts [workers]   (default 4)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { CHUNKS, N, REPEATS, WORDS, scanChunk, sieveChunk, totals } from "./split.ts";

interface Shared { primes: SharedArrayBuffer; odd: SharedArrayBuffer; out: SharedArrayBuffer; cells: SharedArrayBuffer }

if (!isMainThread) {
  const { primes, odd, out, cells } = workerData as Shared;
  const p = new Int32Array(primes), o = new Int32Array(odd), r = new Float64Array(out);
  const counter = new WorkCounter(new Int32Array(cells), 0, CHUNKS);
  parentPort!.on("message", (phase: string) => {
    let done = 0;
    for (let chunk = counter.claim(); chunk >= 0; chunk = counter.claim()) { if (phase === "sieve") sieveChunk(p, o, chunk); else scanChunk(p, o, r, chunk); done++; }
    parentPort!.postMessage(done);
  });
  parentPort!.postMessage("ready");
} else {
  const n = Number(process.argv[2] ?? "4");
  const shared: Shared = { primes: new SharedArrayBuffer(WORDS * 4), odd: new SharedArrayBuffer(WORDS * 4), out: new SharedArrayBuffer(CHUNKS * 24), cells: new SharedArrayBuffer(4) };
  const counter = new WorkCounter(new Int32Array(shared.cells), 0, CHUNKS);
  const workers = await Promise.all(Array.from({ length: n }, () => new Promise<Worker>((resolve) => {
    const w = new Worker(new URL(import.meta.url), { workerData: shared });
    w.once("message", () => resolve(w));
  })));
  const round = (phase: string): Promise<unknown[]> => {
    counter.reset();
    return Promise.all(workers.map((w) => new Promise((resolve) => { w.once("message", resolve); w.postMessage(phase); })));
  };
  // One untimed round of each phase first, as the threads=shared lanes do. A second sieve leaves the same set.
  await round("sieve");
  await round("scan");
  const t0 = performance.now();
  await round("sieve");
  const t1 = performance.now();
  for (let r = 0; r < REPEATS; r++) await round("scan");
  const t2 = performance.now();
  for (const w of workers) await w.terminate();
  const [count, both, sum] = totals(new Float64Array(shared.out));
  console.log("primes below", N, count, "odd primes", both, "sum", sum);
  console.log(`time.sieve ${(t1 - t0).toFixed(1)}`);
  console.log(`time.scan ${(t2 - t1).toFixed(1)}`);
  console.log(`time ${(t2 - t0).toFixed(1)}`);
}
