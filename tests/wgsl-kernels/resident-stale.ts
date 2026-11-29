// What the resident contract refuses, and what it cannot see. On the GPU lane a run leaves `b` on the device only:
// - a kernel the GPU lane refuses must then run on the CPU over `b`, which would read stale bytes, so `run` throws;
// - a direct read of `b` without read() is stale (zeros), and a poisoning host makes it 0xffffffff.
// On the CPU lane (and under Node) neither happens: the lines differ by lane on purpose.
import { kernel, resident } from "../../packages/intrinsics/kernel.ts";

const N = 1024;
const a = new Uint32Array(N), b = new Uint32Array(N);
for (let i = 0; i < N; i++) a[i] = (Math.imul(i, 0x9e3779b1) ^ 0x1234) >>> 0;

const forward = kernel({ name: "stale_forward" }, (i: number, io: { a: Uint32Array; b: Uint32Array }) => {
  io.b[i] = (io.a[i] ^ (io.a[i] >>> 11)) >>> 0;
});
const gather = kernel({ name: "stale_gather" }, (i: number, io: { a: Uint32Array; b: Uint32Array }) => {
  io.a[i] = io.b[io.b[i]! % 1024]!;
});

resident(a, "a");
const rb = resident(b, "b");
forward.run(N, { a, b });
let caught = "none";
try {
  await gather.run(N, { a, b });
} catch (e) {
  caught = (e as Error).message.includes("on the device only") ? "refused" : (e as Error).message;
}
console.log("stale run", caught);
console.log("direct read", b[5]);
await rb.read();
console.log("after read", b[5]);
