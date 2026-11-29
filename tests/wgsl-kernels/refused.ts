// Kernels the analysis keeps on the CPU, each for a named reason (SC3020). Every lane must print the same: a refused
// kernel is the plain loop.
import { kernel } from "../../packages/intrinsics/kernel.ts";

const N = 4096;
const a = new Int32Array(N + 1), b = new Int32Array(N + 1), f = new Float32Array(N), g = new Float64Array(N);
for (let i = 0; i < N; i++) { a[i] = (i * 7919) % 1000; f[i] = i / 8; g[i] = i / 3; }
let scale = 3;
const helper = (x: number): number => (x * 5) | 0;

const shifted = kernel({ name: "shifted_write" }, (i: number, io: { src: Int32Array; dst: Int32Array }) => { io.dst[i + 1] = io.src[i] | 0; });
const floaty = kernel({ name: "float_in_exact" }, (i: number, io: { src: Float32Array; dst: Float32Array }) => { io.dst[i] = io.src[i] * 2; });
const wide = kernel({ name: "f64_binding", precision: "relaxed" }, (i: number, io: { src: Float64Array }) => { io.src[i] = io.src[i] + 1; });
const captured = kernel({ name: "captures_let" }, (i: number, io: { dst: Int32Array }) => { io.dst[i] = (i * scale) | 0; });
const calls = kernel({ name: "calls_helper" }, (i: number, io: { dst: Int32Array }) => { io.dst[i] = helper(i); });
const remMinusOne = kernel({ name: "rem_minus_one" }, (i: number, io: { src: Int32Array; dst: Int32Array }) => { io.dst[i] = (io.src[i] % -1) | 0; });
const neighbour = kernel({ name: "reads_written" }, (i: number, io: { dst: Int32Array }) => { io.dst[i] = (io.dst[i + 1] + 1) | 0; });

await shifted.run(N, { src: a, dst: b });
await floaty.run(N, { src: f, dst: f });
await wide.run(N, { src: g });
scale = 5;
await captured.run(N, { dst: a });
await calls.run(N, { dst: b });
await neighbour.run(N, { dst: b });
const mins = new Int32Array(N).fill(-2147483648), rems = new Int32Array(N).fill(9);
await remMinusOne.run(N, { src: mins, dst: rems });
let h = 0;
for (let i = 0; i < N; i++) h = (Math.imul(h, 31) + a[i]! + b[i]! + (f[i]! | 0) + (g[i]! | 0)) | 0;
console.log("refused", h >>> 0, b[N], f[N - 1], g[5], "INT_MIN % -1", rems[0], rems[N - 1]);
