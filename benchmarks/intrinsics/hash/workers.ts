// The hash split on N JavaScript worker_threads over SharedArrayBuffers: CRC-32 chunks claimed from a WorkCounter and
// joined in order with zlib's combine (hashes.ts), the same split as shared.ts; xxHash32 and xxHash64 on this thread,
// as main.ts computes them. The threaded JavaScript reference for the threads=shared lanes. One untimed round starts
// the workers.
//   node workers.ts [workers]   (default 4)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { textCorpus } from "../common/input.ts";
import { combineWith, crc32Range, xxh32, xxh64, zeroOperator } from "./hashes.ts";

const SIZE = 4 << 20, CHUNKS = 32, CH = SIZE / CHUNKS;
// Joins a chunk's CRC onto the CRC before it: every chunk is CH bytes.
const JOIN = zeroOperator(CH);
interface Shared { data: SharedArrayBuffer; out: SharedArrayBuffer; cells: SharedArrayBuffer }

if (!isMainThread) {
  const { data, out, cells } = workerData as Shared;
  const d = new Uint8Array(data), o = new Int32Array(out);
  const counter = new WorkCounter(new Int32Array(cells), 0, CHUNKS);
  parentPort!.on("message", () => {
    let done = 0;
    for (let chunk = counter.claim(); chunk >= 0; chunk = counter.claim()) { o[chunk] = crc32Range(d, chunk * CH, (chunk + 1) * CH); done++; }
    parentPort!.postMessage(done);
  });
  parentPort!.postMessage("ready");
} else {
  const n = Number(process.argv[2] ?? "4");
  const shared: Shared = { data: new SharedArrayBuffer(SIZE), out: new SharedArrayBuffer(CHUNKS * 4), cells: new SharedArrayBuffer(4) };
  const corpus = new Uint8Array(shared.data);
  corpus.set(textCorpus(SIZE, 1));
  const o = new Int32Array(shared.out);
  const counter = new WorkCounter(new Int32Array(shared.cells), 0, CHUNKS);
  const workers = await Promise.all(Array.from({ length: n }, () => new Promise<Worker>((resolve) => {
    const w = new Worker(new URL(import.meta.url), { workerData: shared });
    w.once("message", () => resolve(w));
  })));
  const crc = async (): Promise<number> => {
    counter.reset();
    await Promise.all(workers.map((w) => new Promise((resolve) => { w.once("message", resolve); w.postMessage(0); })));
    let c = o[0]! >>> 0;
    for (let k = 1; k < CHUNKS; k++) c = combineWith(JOIN, c, o[k]! >>> 0);
    return c;
  };
  await crc();
  const small = corpus.subarray(0, 64 << 10);
  let a = 0, c = 0, b = 0n;
  const t0 = performance.now();
  for (let r = 0; r < 8; r++) a = xxh32(corpus, r);
  const t1 = performance.now();
  for (let r = 0; r < 8; r++) c = await crc();
  const t2 = performance.now();
  for (let r = 0; r < 4; r++) b = xxh64(small, BigInt(r));
  const t3 = performance.now();
  for (const w of workers) await w.terminate();
  console.log("xxh32", a, "crc32", c, "xxh64", b.toString(16));
  console.log("xxh32 of 'abc'", xxh32(new Uint8Array([97, 98, 99]), 0), "xxh64 of 'abc'", xxh64(new Uint8Array([97, 98, 99]), 0n).toString(16));
  console.log(`time.xxh32 ${(t1 - t0).toFixed(1)}`);
  console.log(`time.crc32 ${(t2 - t1).toFixed(1)}`);
  console.log(`time.xxh64 ${(t3 - t2).toFixed(1)}`);
  console.log(`time ${(t3 - t0).toFixed(1)}`);
}
