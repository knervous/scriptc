// Matrix products in isolation, printing ns per product and a checksum that must match in every lane: a bone-chain
// update in one buffer (each matrix after its parent's, in place, the way a skeleton updater calls the product) with
// this file's scalar product and with scriptw/math3d's mat4MulInto, on f32 and f64 storage; and the plain-array form
// (mat4MulElements, a matrix class whose elements are an Array) against the same scalar code over arrays.
import { mat4MulElements, mat4MulInto } from "../../../packages/intrinsics/math3d.ts";

/** The scalar column-major product: all of `a`, then each column of `b` before that column of `dst`. */
function mulF32(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number): void {
  const a0 = a[i]!, a1 = a[i + 1]!, a2 = a[i + 2]!, a3 = a[i + 3]!, a4 = a[i + 4]!, a5 = a[i + 5]!, a6 = a[i + 6]!, a7 = a[i + 7]!;
  const a8 = a[i + 8]!, a9 = a[i + 9]!, a10 = a[i + 10]!, a11 = a[i + 11]!, a12 = a[i + 12]!, a13 = a[i + 13]!, a14 = a[i + 14]!, a15 = a[i + 15]!;
  for (let k = 0; k < 16; k += 4) {
    const b0 = b[j + k]!, b1 = b[j + k + 1]!, b2 = b[j + k + 2]!, b3 = b[j + k + 3]!;
    dst[d + k] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
    dst[d + k + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
    dst[d + k + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
    dst[d + k + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
  }
}
function mulF64(dst: Float64Array, d: number, a: Float64Array, i: number, b: Float64Array, j: number): void {
  const a0 = a[i]!, a1 = a[i + 1]!, a2 = a[i + 2]!, a3 = a[i + 3]!, a4 = a[i + 4]!, a5 = a[i + 5]!, a6 = a[i + 6]!, a7 = a[i + 7]!;
  const a8 = a[i + 8]!, a9 = a[i + 9]!, a10 = a[i + 10]!, a11 = a[i + 11]!, a12 = a[i + 12]!, a13 = a[i + 13]!, a14 = a[i + 14]!, a15 = a[i + 15]!;
  for (let k = 0; k < 16; k += 4) {
    const b0 = b[j + k]!, b1 = b[j + k + 1]!, b2 = b[j + k + 2]!, b3 = b[j + k + 3]!;
    dst[d + k] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
    dst[d + k + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
    dst[d + k + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
    dst[d + k + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
  }
}
function mulArray(te: number[], ae: number[], be: number[]): void {
  const a11 = ae[0]!, a12 = ae[4]!, a13 = ae[8]!, a14 = ae[12]!, a21 = ae[1]!, a22 = ae[5]!, a23 = ae[9]!, a24 = ae[13]!;
  const a31 = ae[2]!, a32 = ae[6]!, a33 = ae[10]!, a34 = ae[14]!, a41 = ae[3]!, a42 = ae[7]!, a43 = ae[11]!, a44 = ae[15]!;
  const b11 = be[0]!, b12 = be[4]!, b13 = be[8]!, b14 = be[12]!, b21 = be[1]!, b22 = be[5]!, b23 = be[9]!, b24 = be[13]!;
  const b31 = be[2]!, b32 = be[6]!, b33 = be[10]!, b34 = be[14]!, b41 = be[3]!, b42 = be[7]!, b43 = be[11]!, b44 = be[15]!;
  te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41; te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
  te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43; te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
  te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41; te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
  te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43; te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
  te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41; te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
  te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43; te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
  te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41; te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
  te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43; te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
}

const N = 4096, ROUNDS = 100;
let h = 0;
const mix = (x: ArrayLike<number>): void => { for (let i = 0; i < x.length; i++) h = (Math.imul(h, 31) + Math.round(x[i]! * 1e4)) | 0; };
const best = (run: () => void): string => {
  let b = Infinity;
  for (let r = 0; r < ROUNDS; r++) { const t = performance.now(); run(); b = Math.min(b, performance.now() - t); }
  return `${((b * 1e6) / N).toFixed(1)} ns`;
};
const parents = new Int32Array(N);
for (let i = 0; i < N; i++) parents[i] = i % 32 === 0 ? -1 : i - 1;

{
  const local = new Float32Array(N * 16), w1 = new Float32Array(N * 16), w2 = new Float32Array(N * 16);
  for (let i = 0; i < N * 16; i++) local[i] = Math.sin(i * 0.37) * 0.5 + (i % 5 === 0 ? 1 : 0);
  const scalar = best(() => { for (let n = 0; n < N; n++) { const p = parents[n]!; if (p < 0) mulF32(w1, n * 16, local, n * 16, local, 0); else mulF32(w1, n * 16, w1, p * 16, local, n * 16); } });
  const kernel = best(() => { for (let n = 0; n < N; n++) { const p = parents[n]!; if (p < 0) mat4MulInto(w2, n * 16, local, n * 16, local, 0); else mat4MulInto(w2, n * 16, w2, p * 16, local, n * 16); } });
  mix(w1); mix(w2);
  console.log(`f32 chain: scalar ${scalar}, mat4MulInto ${kernel}, identical ${w1.every((x, i) => Object.is(x, w2[i]))}`);
}
{
  const local = new Float64Array(N * 16), w1 = new Float64Array(N * 16), w2 = new Float64Array(N * 16);
  for (let i = 0; i < N * 16; i++) local[i] = Math.sin(i * 0.37) * 0.5 + (i % 5 === 0 ? 1 : 0);
  const scalar = best(() => { for (let n = 0; n < N; n++) { const p = parents[n]!; if (p < 0) mulF64(w1, n * 16, local, n * 16, local, 0); else mulF64(w1, n * 16, w1, p * 16, local, n * 16); } });
  const kernel = best(() => { for (let n = 0; n < N; n++) { const p = parents[n]!; if (p < 0) mat4MulInto(w2, n * 16, local, n * 16, local, 0); else mat4MulInto(w2, n * 16, w2, p * 16, local, n * 16); } });
  mix(w1); mix(w2);
  console.log(`f64 chain: scalar ${scalar}, mat4MulInto ${kernel}, identical ${w1.every((x, i) => Object.is(x, w2[i]))}`);
}
{
  const mats: number[][] = [], outs: number[][] = [], outs2: number[][] = [];
  for (let n = 0; n < N; n++) {
    const m: number[] = [], o: number[] = [], o2: number[] = [];
    for (let k = 0; k < 16; k++) { m.push(Math.cos(n + k) * 0.5 + (k % 5 === 0 ? 1 : 0)); o.push(0); o2.push(0); }
    mats.push(m); outs.push(o); outs2.push(o2);
  }
  const scalar = best(() => { for (let n = 1; n < N; n++) mulArray(outs[n]!, mats[n - 1]!, mats[n]!); });
  const kernel = best(() => { for (let n = 1; n < N; n++) mat4MulElements(outs2[n]!, mats[n - 1]!, mats[n]!); });
  for (const o of outs) mix(o);
  for (const o of outs2) mix(o);
  console.log(`arrays: scalar ${scalar}, mat4MulElements ${kernel}`);
}
console.log(`checksum ${h}`);
