// Resident bindings: arrays whose current values stay on the device between runs, so kernels chain without copies.
// Every written binding of the chained runs is resident, so the frame loop calls run without await on every lane.
// - Two exact kernels feed each other six times; read() brings the values back once.
// - The CPU changes one array directly and write() hands the change over.
// - A kernel the GPU lane refuses (a gather) runs on the CPU after a read() and writes a resident, so the next GPU
//   run must upload what the CPU wrote.
// - A kernel writing a plain array reads residents and copies only its own output back.
// - release() reads back and frees, and the array keeps working as a plain binding.
import { kernel, resident } from "../../packages/intrinsics/kernel.ts";

const N = 40000;
const a = new Uint32Array(N), b = new Uint32Array(N), c = new Int32Array(N);
let s = 0x2545f491;
for (let i = 0; i < N; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; a[i] = s >>> 0; }

const forward = kernel({ name: "chain_forward" }, (i: number, io: { a: Uint32Array; b: Uint32Array }) => {
  const x = io.a[i] | 0;
  io.b[i] = (Math.imul(x ^ (x >>> 16), 0x45d9f3b) ^ i) >>> 0;
});
const back = kernel({ name: "chain_back", scalars: { round: "i32" } }, (i: number, io: { a: Uint32Array; b: Uint32Array; round: number }) => {
  const y = io.b[i] | 0;
  io.a[i] = (((y >>> 7) | (y << 25)) + io.round) >>> 0;
});
// A gather: the GPU lane refuses it, so it always runs on the CPU.
const scramble = kernel({ name: "chain_gather" }, (i: number, io: { a: Uint32Array; b: Uint32Array }) => {
  io.b[i] = (io.a[io.a[i]! % 40000]! ^ i) >>> 0;
});
const fold = kernel({ name: "chain_fold" }, (i: number, io: { a: Uint32Array; b: Uint32Array; c: Int32Array }) => {
  io.c[i] = (io.a[i] ^ (io.b[i] >>> 3)) | 0;
});

const hash = (v: Uint32Array | Int32Array): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ (v[i]! & 0xffff), 16777619) ^ (v[i]! >>> 16);
  return h >>> 0;
};

const ra = resident(a, "a"), rb = resident(b, "b");
for (let r = 0; r < 6; r++) {
  forward.run(N, { a, b });
  back.run(N, { a, b, round: r });
}
await ra.read();
await rb.read();
console.log("chain", hash(a), hash(b), a[0], b[N - 1]);

for (let i = 0; i < N; i += 3) a[i] = (a[i]! ^ 0x5bd1e995) >>> 0;
ra.write();
forward.run(N, { a, b });
await rb.read();
console.log("after write", hash(b), b[3]);

await scramble.run(N, { a, b });
back.run(N, { a, b, round: 99 });
await ra.read();
console.log("after cpu", hash(a), a[N - 2]);

await fold.run(N, { a, b, c });
console.log("fold", hash(c), c[7]);

await ra.release();
await rb.release();
await forward.run(N, { a, b });
console.log("released", hash(b));
