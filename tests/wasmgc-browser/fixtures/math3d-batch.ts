// mat4MulBatchFast and mat4MulBatchRightFast (fastMath): a run of 4x4 products sharing one operand. Compiled, all-f32
// batches in range compute each matrix in four f32 lanes, mat4MulIntoFast's bits; Node runs the exact scalar products.
// The output states what both meet: each matrix within a few f32 ulps of the exact product, the same as a loop of
// single products (bit for bit) on exact inputs, in place (dst the run), and f64 storage and batches a vector access
// cannot take (fractional or past the end) as the exact scalar products.
import { mat4MulBatchFast, mat4MulBatchRightFast, mat4MulInto, mat4MulIntoFast } from "../../../packages/intrinsics/math3d.ts";

let seed = 0x5bd1e995;
const random = (): number => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0) >>> 0) / 4294967296;
const ulpF32 = (x: number): number => { const a = Math.abs(x); return a < 1.1754943508222875e-38 ? 1.401298464324817e-45 : 2 ** (Math.floor(Math.log2(a)) - 23); };
const fill = (x: Float32Array | Float64Array, scale: number): void => { for (let k = 0; k < x.length; k++) x[k] = (random() * 2 - 1) * scale; };

// Within a few ulps of the exact product, for runs of 0..9 at assorted offsets.
let worst = 0, products = 0;
for (let round = 0; round < 120; round++) {
  const count = round % 10, scale = 2 ** (Math.floor(random() * 12) - 6);
  const a = new Float32Array(16 * 12), b = new Float32Array(16 * 12);
  fill(a, scale); fill(b, scale);
  const i = (round % 3) * 16, j = ((round >> 1) % 2) * 16, d = ((round >> 2) % 2) * 16;
  const left = new Float32Array(16 * 12), right = new Float32Array(16 * 12), exactL = new Float32Array(16 * 12), exactR = new Float32Array(16 * 12);
  mat4MulBatchFast(left, d, a, i, b, j, count);
  mat4MulBatchRightFast(right, d, a, i, b, j, count);
  for (let n = 0; n < count; n++) {
    mat4MulInto(exactL, d + n * 16, a, i, b, j + n * 16);
    mat4MulInto(exactR, d + n * 16, a, i + n * 16, b, j);
  }
  let largest = 0;
  for (let k = 0; k < a.length; k++) largest = Math.max(largest, Math.abs(a[k]!), Math.abs(b[k]!));
  const bound = 8 * ulpF32(4 * largest * largest);
  for (let k = 0; k < left.length; k++) worst = Math.max(worst, Math.abs(left[k]! - exactL[k]!) / bound, Math.abs(right[k]! - exactR[k]!) / bound);
  products += 2 * count;
}
console.log(`batched f32 products: ${products}, within 8 ulps of the largest term: ${worst <= 1}`);

// Quarters and small integers are exact in f32, so every form agrees bit for bit: batch, loop of fast products, exact.
const quarters = (x: Float32Array): void => { for (let k = 0; k < x.length; k++) x[k] = Math.floor(random() * 17 - 8) * 0.25; };
const A = new Float32Array(16 * 6), B = new Float32Array(16 * 6);
quarters(A); quarters(B);
const viaBatch = new Float32Array(16 * 5), viaLoop = new Float32Array(16 * 5);
mat4MulBatchFast(viaBatch, 0, A, 16, B, 0, 5);
for (let n = 0; n < 5; n++) mat4MulIntoFast(viaLoop, n * 16, A, 16, B, n * 16);
const viaBatchR = new Float32Array(16 * 5), viaLoopR = new Float32Array(16 * 5);
mat4MulBatchRightFast(viaBatchR, 0, A, 0, B, 32, 5);
for (let n = 0; n < 5; n++) mat4MulIntoFast(viaLoopR, n * 16, A, n * 16, B, 32);
console.log(`batch = loop: left ${viaBatch.every((v, k) => Object.is(v, viaLoop[k]))}, right ${viaBatchR.every((v, k) => Object.is(v, viaLoopR[k]))}`);

// In place: the run is dst (left batch: dst = b; right batch: dst = a), and the shared matrix inside dst's run is read
// once before the first store.
const runL = Float32Array.from(B), refL = new Float32Array(16 * 6);
for (let n = 0; n < 6; n++) mat4MulInto(refL, n * 16, A, 0, B, n * 16);
mat4MulBatchFast(runL, 0, A, 0, runL, 0, 6);
const runR = Float32Array.from(A), refR = new Float32Array(16 * 6);
for (let n = 0; n < 6; n++) mat4MulInto(refR, n * 16, A, n * 16, B, 0);
mat4MulBatchRightFast(runR, 0, runR, 0, B, 0, 6);
const shared = Float32Array.from(B), refShared = new Float32Array(16 * 6), sharedA = Float32Array.from(B.subarray(32, 48));
for (let n = 0; n < 6; n++) mat4MulInto(refShared, n * 16, sharedA, 0, B, n * 16);
mat4MulBatchFast(shared, 0, shared, 32, shared, 0, 6);
console.log(`in place: left ${runL.every((v, k) => Object.is(v, refL[k]))}, right ${runR.every((v, k) => Object.is(v, refR[k]))}, shared in run ${shared.every((v, k) => Object.is(v, refShared[k]))}`);

// f64 storage, a fractional offset or count, and a run past the end are the exact scalar products.
const a64 = new Float64Array(16 * 3), b64 = new Float64Array(16 * 3), out64 = new Float64Array(16 * 3), ref64 = new Float64Array(16 * 3);
fill(a64, 3); fill(b64, 3);
mat4MulBatchFast(out64, 0, a64, 0, b64, 0, 3);
for (let n = 0; n < 3; n++) mat4MulInto(ref64, n * 16, a64, 0, b64, n * 16);
const odd = new Float32Array(16 * 4), oddRef = new Float32Array(16 * 4), C = new Float32Array(16 * 4);
quarters(C);
mat4MulBatchFast(odd, 0, A, 0, C, 0.5, 2);
for (let n = 0; n < 2; n++) mat4MulInto(oddRef, n * 16, A, 0, C, 0.5 + n * 16);
const frac = new Float32Array(16 * 4), fracRef = new Float32Array(16 * 4);
mat4MulBatchRightFast(frac, 0, C, 0, A, 0, 2.5);
for (let n = 0; n < 3; n++) mat4MulInto(fracRef, n * 16, C, n * 16, A, 0);
const past = new Float32Array(16 * 4), pastRef = new Float32Array(16 * 4);
mat4MulBatchFast(past, 0, A, 0, C, 16, 4);
for (let n = 0; n < 4; n++) mat4MulInto(pastRef, n * 16, A, 0, C, 16 + n * 16);
const same = (x: ArrayLike<number>, y: ArrayLike<number>): boolean => { for (let k = 0; k < x.length; k++) if (!Object.is(x[k], y[k])) return false; return true; };
console.log(`exact: f64 ${same(out64, ref64)}, fractional offset ${same(odd, oddRef)}, fractional count ${same(frac, fracRef)}, past the end ${same(past, pastRef)}`);
