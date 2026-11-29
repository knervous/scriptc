// Exact kernels (integer and bit work): the GPU lane must give the CPU's bits. A hash mix with a loop and an Int32
// scalar, a three-tap integer stencil (reads at i, i + 1, i + 2), and a five-wide box sum whose reads use a loop
// counter. The last stencil run reads past its input, so the loader keeps it on the CPU.
import { kernel } from "../../packages/intrinsics/kernel.ts";

const N = 50000;
const keys = new Uint32Array(N), mixed = new Uint32Array(N);
const src = new Int32Array(N + 4), smooth = new Int32Array(N), box = new Int32Array(N);
let s = 0x1234567;
for (let i = 0; i < N + 4; i++) {
  s = (Math.imul(s, 1103515245) + 12345) | 0;
  if (i < N) keys[i] = s >>> 0;
  src[i] = (s >> 3) - (i & 1 ? 0x7fffffff : -0x3fffffff);
}
src[5] = -2147483648; src[6] = 2147483647; src[7] = -1;

const mix = kernel({ name: "mix_exact", scalars: { salt: "i32" } }, (i: number, io: { keys: Uint32Array; out: Uint32Array; salt: number }) => {
  let h = (io.keys[i] ^ io.salt) | 0;
  for (let r = 0; r < 4; r++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h ^ (h << 7) ^ r) | 0;
  }
  io.out[i] = (h + (i & 255)) >>> 0;
});
const stencil = kernel({ name: "stencil_exact", workgroupSize: 128 }, (i: number, io: { src: Int32Array; dst: Int32Array }) => {
  io.dst[i] = (io.src[i] + 2 * io.src[i + 1] + io.src[i + 2]) >> 2;
});
const boxSum = kernel({ name: "box_exact" }, (i: number, { src, dst }: { src: Int32Array; dst: Int32Array }) => {
  let acc = 0;
  for (let k = 0; k < 5; k++) acc = (acc + (src[i + k] ^ k)) | 0;
  dst[i] = Math.clz32(acc) < 2 ? acc % 1000 : -acc | 0;
});

// INT_MIN % -7 and % 7 (WGSL's truncating % agrees with JavaScript's for a constant divisor other than 0 and -1).
const rem = kernel({ name: "rem_exact" }, (i: number, io: { src: Int32Array; dst: Int32Array }) => {
  io.dst[i] = (io.src[i] % 7) ^ ((io.src[i] % -7) << 8);
});
// A body written as a module-level function, made a kernel by name.
function scramble(i: number, io: { keys: Uint32Array; out: Uint32Array }): void {
  const k = io.keys[i] >>> 0;
  io.out[i] = ((k >>> 7) | (k << 25)) ^ Math.imul(i, 0x01000193) >>> 0;
}
const named = kernel({ name: "named_exact" }, scramble);
const remOut = new Int32Array(N), scrambled = new Uint32Array(N);

const sum = (a: Uint32Array | Int32Array): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (a[i]! & 0xffff), 16777619) ^ (a[i]! >>> 16);
  return h >>> 0;
};
await mix.run(N, { keys, out: mixed, salt: 0x2f6b1d3 });
console.log("mix", sum(mixed), mixed[0], mixed[N - 1]);
await stencil.run(N, { src, dst: smooth });
console.log("stencil", sum(smooth), smooth[0], smooth[N - 1]);
await boxSum.run(N, { src, dst: box });
console.log("box", sum(box), box[7], box[N - 1]);
// Reads reach src[N + 4], one past the end: JavaScript reads undefined there, so this run stays on the CPU.
const wide = new Int32Array(N + 3);
await stencil.run(N + 3, { src, dst: wide });
console.log("stencil past the end", sum(wide), wide[N + 2]);
await rem.run(N, { src, dst: remOut });
console.log("rem", sum(remOut), remOut[5], remOut[6], remOut[7]);
await named.run(N, { keys, out: scrambled });
console.log("named", sum(scrambled), scrambled[3]);

