/* @scriptc-intrinsics math3d/1 */
/* 4×4 matrix kernels with exact results: each computes what the scalar JavaScript it replaces computes, bit for bit,
 * including NaN, -0, infinities, subnormals, the single rounding of a Float32Array store, and any overlap between the
 * destination and the inputs.
 *
 * The vector paths (`mulF32`, `mulF64`) are written over the SIMD library's f64x2 lanes. Each lane is the IEEE double
 * operation and each sum keeps the scalar order (no fusion, no reassociation); f32 storage is promoted exactly and
 * rounded once at the store, as a Float32Array store rounds. The WasmGC and native backends lower the two calls to
 * straight-line f64x2 code with one bounds check per operand (backend/wasmgc/math3d.ts, backend/llvm/math3d.ts); their
 * bodies here compute the same.
 * A vector path runs only where SIMD is lowered (`v128.available()`), on all-f32 or all-f64 storage with integer
 * offsets in bounds. Everything else (Node, mixed storage, an offset a vector access would not reach
 * exactly) runs the scalar body, which is the library computation itself.
 *
 * These kernels are what an intrinsics manifest (scriptw build --intrinsics) substitutes for a library's own
 * function; they are also ordinary functions a program can call. */
import { f32x4, f64x2, v128 } from "../simd/simd.intrinsics.ts";

/** 4×4 matrix storage: 16 column-major elements at an offset. */
export type Mat4Storage = Float32Array | Float64Array;

/** Whether 16 elements at `at` are in bounds at an integer offset: what a vector path reads exactly as the scalar
 * code does (a fractional or out-of-range index reads undefined there, and the scalar body keeps that). */
function fits32(x: Float32Array, at: number): boolean { return at >= 0 && (at | 0) === at && at + 16 <= x.length; }
function fits64(x: Float64Array, at: number): boolean { return at >= 0 && (at | 0) === at && at + 16 <= x.length; }

/** dst[d..d+16) = a[i..i+16) × b[j..j+16), column-major. All of `a` is read first; each column of `b` is read just
 * before the same column of `dst` is written, so `dst` may be `a` or `b`, at any offsets. */
export function mat4MulInto(dst: Mat4Storage, d: number, a: Mat4Storage, i: number, b: Mat4Storage, j: number): void {
  // The vector products test their own offsets and answer false, storing nothing, when one is out of range.
  if (v128.available()) {
    if (dst instanceof Float32Array) {
      if (a instanceof Float32Array && b instanceof Float32Array && mulF32(dst, d, a, i, b, j)) return;
    } else if (a instanceof Float64Array && b instanceof Float64Array && mulF64(dst, d, a, i, b, j)) return;
  }
  mulScalar(dst, d, a, i, b, j);
}

/** mat4MulInto over f64 storage only. Natively an argument of mat4MulInto's storage union costs an allocation; here the
 * call is the product and three range tests. */
export function mat4MulF64(dst: Float64Array, d: number, a: Float64Array, i: number, b: Float64Array, j: number): void {
  if (v128.available() && mulF64(dst, d, a, i, b, j)) return;
  mulScalar(dst, d, a, i, b, j);
}

function mulScalar(dst: Mat4Storage, d: number, a: Mat4Storage, i: number, b: Mat4Storage, j: number): void {
  const a0 = a[i]!, a1 = a[i + 1]!, a2 = a[i + 2]!, a3 = a[i + 3]!;
  const a4 = a[i + 4]!, a5 = a[i + 5]!, a6 = a[i + 6]!, a7 = a[i + 7]!;
  const a8 = a[i + 8]!, a9 = a[i + 9]!, a10 = a[i + 10]!, a11 = a[i + 11]!;
  const a12 = a[i + 12]!, a13 = a[i + 13]!, a14 = a[i + 14]!, a15 = a[i + 15]!;
  for (let k = 0; k < 16; k += 4) {
    const b0 = b[j + k]!, b1 = b[j + k + 1]!, b2 = b[j + k + 2]!, b3 = b[j + k + 3]!;
    dst[d + k] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
    dst[d + k + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
    dst[d + k + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
    dst[d + k + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
  }
}

// The vector bodies are written out: a helper function per load, store or column is a call that the optimizer leaves
// in place, with its offset converted to a double and back. The WasmGC backend replaces both calls (math3d.ts there)
// with straight-line code that tests the three offsets once; these bodies test them the same way. Each answers whether
// it computed the product (false: an offset out of range, nothing stored).
function mulF64(dst: Float64Array, d: number, a: Float64Array, i: number, b: Float64Array, j: number): boolean {
  if (!fits64(dst, d) || !fits64(a, i) || !fits64(b, j)) return false;
  const a01 = v128.loadF64(a, i), a23 = v128.loadF64(a, i + 2), a45 = v128.loadF64(a, i + 4), a67 = v128.loadF64(a, i + 6);
  const a89 = v128.loadF64(a, i + 8), a1011 = v128.loadF64(a, i + 10), a1213 = v128.loadF64(a, i + 12), a1415 = v128.loadF64(a, i + 14);
  for (let k = 0; k < 16; k += 4) {
    const b0 = f64x2.splat(b[j + k]!), b1 = f64x2.splat(b[j + k + 1]!), b2 = f64x2.splat(b[j + k + 2]!), b3 = f64x2.splat(b[j + k + 3]!);
    // Each column summed left to right: ((c0·b0 + c1·b1) + c2·b2) + c3·b3.
    v128.storeF64(dst, d + k, f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a01, b0), f64x2.mul(a45, b1)), f64x2.mul(a89, b2)), f64x2.mul(a1213, b3)));
    v128.storeF64(dst, d + k + 2, f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a23, b0), f64x2.mul(a67, b1)), f64x2.mul(a1011, b2)), f64x2.mul(a1415, b3)));
  }
  return true;
}

function mulF32(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number): boolean {
  if (!fits32(dst, d) || !fits32(a, i) || !fits32(b, j)) return false;
  // f32 elements promoted exactly to f64 lanes; each store rounds once, as a Float32Array store does.
  const a01 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i)), a23 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 2));
  const a45 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 4)), a67 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 6));
  const a89 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 8)), a1011 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 10));
  const a1213 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 12)), a1415 = f64x2.promote_low_f32x4(v128.loadF32x2(a, i + 14));
  for (let k = 0; k < 16; k += 4) {
    const b0 = f64x2.splat(b[j + k]!), b1 = f64x2.splat(b[j + k + 1]!), b2 = f64x2.splat(b[j + k + 2]!), b3 = f64x2.splat(b[j + k + 3]!);
    v128.storeF32x2(dst, d + k, f32x4.demote_f64x2_zero(
      f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a01, b0), f64x2.mul(a45, b1)), f64x2.mul(a89, b2)), f64x2.mul(a1213, b3))));
    v128.storeF32x2(dst, d + k + 2, f32x4.demote_f64x2_zero(
      f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a23, b0), f64x2.mul(a67, b1)), f64x2.mul(a1011, b2)), f64x2.mul(a1415, b3))));
  }
  return true;
}

/** dst[d..d+16) = a[i..i+16) × b[j..j+16) as mat4MulInto, faster and not exact (fastMath). On all-f32 storage at integer
 * offsets in bounds, each column is four f32 lanes: every product and sum rounds to f32, in the scalar code's order
 * (((c0·b0 + c1·b1) + c2·b2) + c3·b3), where the scalar product sums exact doubles and rounds once at the store. An
 * element then differs from the scalar product by a few f32 ulps of the largest term, and a sum whose terms overflow
 * f32 (beyond 3.4e38) is infinite or NaN where the scalar one may be finite. Everything else (f64 or mixed storage, an
 * offset a vector access would not reach exactly, a build without SIMD) is the exact scalar product: f64 storage never
 * computes in f32. All of `a` is read first and each column of `b` just before the same column of `dst` is written, as
 * in mat4MulInto, so `dst` may be `a` or `b`. */
export function mat4MulIntoFast(dst: Mat4Storage, d: number, a: Mat4Storage, i: number, b: Mat4Storage, j: number): void {
  // The lane product tests its own offsets and answers false, storing nothing, when one is out of range.
  if (v128.available() && dst instanceof Float32Array && a instanceof Float32Array && b instanceof Float32Array && mulF32Lanes(dst, d, a, i, b, j)) return;
  mulScalar(dst, d, a, i, b, j);
}

/** The f32x4 product: answers whether it computed (false: an offset out of range, nothing stored). The WasmGC backend
 * replaces the call with straight-line code that tests the three offsets once (backend/wasmgc/math3d.ts), as for
 * mulF32 and mulF64; this body tests them the same way and computes the same bits. */
function mulF32Lanes(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number): boolean {
  if (!fits32(dst, d) || !fits32(a, i) || !fits32(b, j)) return false;
  const c0 = v128.load(a, i), c1 = v128.load(a, i + 4), c2 = v128.load(a, i + 8), c3 = v128.load(a, i + 12);
  // One vector load per column of b, its lanes broadcast (four scalar reads would each be a checked index).
  let col = v128.load(b, j);
  v128.store(dst, d, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, f32x4.splat(f32x4.extract_lane(col, 0))), f32x4.mul(c1, f32x4.splat(f32x4.extract_lane(col, 1)))),
    f32x4.mul(c2, f32x4.splat(f32x4.extract_lane(col, 2)))), f32x4.mul(c3, f32x4.splat(f32x4.extract_lane(col, 3)))));
  col = v128.load(b, j + 4);
  v128.store(dst, d + 4, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, f32x4.splat(f32x4.extract_lane(col, 0))), f32x4.mul(c1, f32x4.splat(f32x4.extract_lane(col, 1)))),
    f32x4.mul(c2, f32x4.splat(f32x4.extract_lane(col, 2)))), f32x4.mul(c3, f32x4.splat(f32x4.extract_lane(col, 3)))));
  col = v128.load(b, j + 8);
  v128.store(dst, d + 8, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, f32x4.splat(f32x4.extract_lane(col, 0))), f32x4.mul(c1, f32x4.splat(f32x4.extract_lane(col, 1)))),
    f32x4.mul(c2, f32x4.splat(f32x4.extract_lane(col, 2)))), f32x4.mul(c3, f32x4.splat(f32x4.extract_lane(col, 3)))));
  col = v128.load(b, j + 12);
  v128.store(dst, d + 12, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, f32x4.splat(f32x4.extract_lane(col, 0))), f32x4.mul(c1, f32x4.splat(f32x4.extract_lane(col, 1)))),
    f32x4.mul(c2, f32x4.splat(f32x4.extract_lane(col, 2)))), f32x4.mul(c3, f32x4.splat(f32x4.extract_lane(col, 3)))));
  return true;
}

/** Batched products (fastMath, not exact): `count` 4×4 products that share one operand, the batched form of
 * mat4MulIntoFast. On all-f32 storage at integer offsets with the whole batch in range, under SIMD, the shared matrix
 * is loaded once and every product computes each column in four f32 lanes, in mat4MulIntoFast's order, so each matrix
 * is that function's bits; anything else (f64 or mixed storage, an offset or count a vector access would not take
 * exactly, a build without SIMD) runs the exact scalar products. Either way the shared matrix is read once, before
 * the first store, and each product reads its own operand's column (or, for mat4MulBatchRightFast, all of its
 * operand) before it stores the same column of `dst`: `dst` may be the batch's other operand at the same offsets
 * (in place). A loop of single products is 9-12 ns a product compiled; the batch, about 5 (JavaScript: about 20). */

/** dst[d + 16n ..] = a[i..i+16) × b[j + 16n ..] for n from 0 to count - 1: one matrix times each of a run. */
export function mat4MulBatchFast(dst: Mat4Storage, d: number, a: Mat4Storage, i: number, b: Mat4Storage, j: number, count: number): void {
  if (v128.available() && dst instanceof Float32Array && a instanceof Float32Array && b instanceof Float32Array && batchLeftLanes(dst, d, a, i, b, j, count)) return;
  const a0 = a[i]!, a1 = a[i + 1]!, a2 = a[i + 2]!, a3 = a[i + 3]!;
  const a4 = a[i + 4]!, a5 = a[i + 5]!, a6 = a[i + 6]!, a7 = a[i + 7]!;
  const a8 = a[i + 8]!, a9 = a[i + 9]!, a10 = a[i + 10]!, a11 = a[i + 11]!;
  const a12 = a[i + 12]!, a13 = a[i + 13]!, a14 = a[i + 14]!, a15 = a[i + 15]!;
  for (let n = 0; n < count; n++) {
    const bo = j + n * 16, o = d + n * 16;
    for (let k = 0; k < 16; k += 4) {
      const b0 = b[bo + k]!, b1 = b[bo + k + 1]!, b2 = b[bo + k + 2]!, b3 = b[bo + k + 3]!;
      dst[o + k] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
      dst[o + k + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
      dst[o + k + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
      dst[o + k + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
    }
  }
}

/** dst[d + 16n ..] = a[i + 16n ..] × b[j..j+16) for n from 0 to count - 1: each of a run times one matrix. */
export function mat4MulBatchRightFast(dst: Mat4Storage, d: number, a: Mat4Storage, i: number, b: Mat4Storage, j: number, count: number): void {
  if (v128.available() && dst instanceof Float32Array && a instanceof Float32Array && b instanceof Float32Array && batchRightLanes(dst, d, a, i, b, j, count)) return;
  const b0 = b[j]!, b1 = b[j + 1]!, b2 = b[j + 2]!, b3 = b[j + 3]!;
  const b4 = b[j + 4]!, b5 = b[j + 5]!, b6 = b[j + 6]!, b7 = b[j + 7]!;
  const b8 = b[j + 8]!, b9 = b[j + 9]!, b10 = b[j + 10]!, b11 = b[j + 11]!;
  const b12 = b[j + 12]!, b13 = b[j + 13]!, b14 = b[j + 14]!, b15 = b[j + 15]!;
  for (let n = 0; n < count; n++) {
    const ao = i + n * 16, o = d + n * 16;
    // All of this product's `a` first, so `dst` may be `a`.
    const a0 = a[ao]!, a1 = a[ao + 1]!, a2 = a[ao + 2]!, a3 = a[ao + 3]!;
    const a4 = a[ao + 4]!, a5 = a[ao + 5]!, a6 = a[ao + 6]!, a7 = a[ao + 7]!;
    const a8 = a[ao + 8]!, a9 = a[ao + 9]!, a10 = a[ao + 10]!, a11 = a[ao + 11]!;
    const a12 = a[ao + 12]!, a13 = a[ao + 13]!, a14 = a[ao + 14]!, a15 = a[ao + 15]!;
    dst[o] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
    dst[o + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
    dst[o + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
    dst[o + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
    dst[o + 4] = a0 * b4 + a4 * b5 + a8 * b6 + a12 * b7;
    dst[o + 5] = a1 * b4 + a5 * b5 + a9 * b6 + a13 * b7;
    dst[o + 6] = a2 * b4 + a6 * b5 + a10 * b6 + a14 * b7;
    dst[o + 7] = a3 * b4 + a7 * b5 + a11 * b6 + a15 * b7;
    dst[o + 8] = a0 * b8 + a4 * b9 + a8 * b10 + a12 * b11;
    dst[o + 9] = a1 * b8 + a5 * b9 + a9 * b10 + a13 * b11;
    dst[o + 10] = a2 * b8 + a6 * b9 + a10 * b10 + a14 * b11;
    dst[o + 11] = a3 * b8 + a7 * b9 + a11 * b10 + a15 * b11;
    dst[o + 12] = a0 * b12 + a4 * b13 + a8 * b14 + a12 * b15;
    dst[o + 13] = a1 * b12 + a5 * b13 + a9 * b14 + a13 * b15;
    dst[o + 14] = a2 * b12 + a6 * b13 + a10 * b14 + a14 * b15;
    dst[o + 15] = a3 * b12 + a7 * b13 + a11 * b14 + a15 * b15;
  }
}

/** Whether a batch of `count` matrices at `at` is in range for vector access: integers, all in bounds. */
function fitsRun(x: Float32Array, at: number, count: number): boolean {
  return at >= 0 && (at | 0) === at && count >= 0 && (count | 0) === count && at + count * 16 <= x.length;
}

/** The lanes of mat4MulBatchFast: answers whether it computed (false: out of range, nothing stored). */
function batchLeftLanes(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number, count: number): boolean {
  if (!fits32(a, i) || !fitsRun(dst, d, count) || !fitsRun(b, j, count)) return false;
  const c0 = v128.load(a, i), c1 = v128.load(a, i + 4), c2 = v128.load(a, i + 8), c3 = v128.load(a, i + 12);
  // Column by column: each column of b loaded once, its lanes broadcast, the same column of dst stored.
  for (let t = 0; t < count * 16; t += 4) {
    const col = v128.load(b, j + t);
    v128.store(dst, d + t, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, f32x4.splat(f32x4.extract_lane(col, 0))), f32x4.mul(c1, f32x4.splat(f32x4.extract_lane(col, 1)))),
      f32x4.mul(c2, f32x4.splat(f32x4.extract_lane(col, 2)))), f32x4.mul(c3, f32x4.splat(f32x4.extract_lane(col, 3)))));
  }
  return true;
}

/** The lanes of mat4MulBatchRightFast: answers whether it computed (false: out of range, nothing stored). */
function batchRightLanes(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number, count: number): boolean {
  if (!fits32(b, j) || !fitsRun(dst, d, count) || !fitsRun(a, i, count)) return false;
  // The shared b's sixteen elements, each broadcast once.
  const s0 = f32x4.splat(b[j]!), s1 = f32x4.splat(b[j + 1]!), s2 = f32x4.splat(b[j + 2]!), s3 = f32x4.splat(b[j + 3]!);
  const s4 = f32x4.splat(b[j + 4]!), s5 = f32x4.splat(b[j + 5]!), s6 = f32x4.splat(b[j + 6]!), s7 = f32x4.splat(b[j + 7]!);
  const s8 = f32x4.splat(b[j + 8]!), s9 = f32x4.splat(b[j + 9]!), s10 = f32x4.splat(b[j + 10]!), s11 = f32x4.splat(b[j + 11]!);
  const s12 = f32x4.splat(b[j + 12]!), s13 = f32x4.splat(b[j + 13]!), s14 = f32x4.splat(b[j + 14]!), s15 = f32x4.splat(b[j + 15]!);
  for (let n = 0; n < count; n++) {
    const ao = i + n * 16, o = d + n * 16;
    // All four columns of this a first, so dst may be a.
    const c0 = v128.load(a, ao), c1 = v128.load(a, ao + 4), c2 = v128.load(a, ao + 8), c3 = v128.load(a, ao + 12);
    v128.store(dst, o, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, s0), f32x4.mul(c1, s1)), f32x4.mul(c2, s2)), f32x4.mul(c3, s3)));
    v128.store(dst, o + 4, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, s4), f32x4.mul(c1, s5)), f32x4.mul(c2, s6)), f32x4.mul(c3, s7)));
    v128.store(dst, o + 8, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, s8), f32x4.mul(c1, s9)), f32x4.mul(c2, s10)), f32x4.mul(c3, s11)));
    v128.store(dst, o + 12, f32x4.add(f32x4.add(f32x4.add(f32x4.mul(c0, s12), f32x4.mul(c1, s13)), f32x4.mul(c2, s14)), f32x4.mul(c3, s15)));
  }
  return true;
}

/** te = ae × be over three 16-element column-major arrays, every input element read before the first write (so any of
 * them may be the same array): the form of a matrix class whose `elements` is a plain array. */
export function mat4MulElements(te: number[], ae: number[], be: number[]): void {
  const a11 = ae[0]!, a12 = ae[4]!, a13 = ae[8]!, a14 = ae[12]!;
  const a21 = ae[1]!, a22 = ae[5]!, a23 = ae[9]!, a24 = ae[13]!;
  const a31 = ae[2]!, a32 = ae[6]!, a33 = ae[10]!, a34 = ae[14]!;
  const a41 = ae[3]!, a42 = ae[7]!, a43 = ae[11]!, a44 = ae[15]!;
  const b11 = be[0]!, b12 = be[4]!, b13 = be[8]!, b14 = be[12]!;
  const b21 = be[1]!, b22 = be[5]!, b23 = be[9]!, b24 = be[13]!;
  const b31 = be[2]!, b32 = be[6]!, b33 = be[10]!, b34 = be[14]!;
  const b41 = be[3]!, b42 = be[7]!, b43 = be[11]!, b44 = be[15]!;
  te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
  te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
  te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
  te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
  te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
  te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
  te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
  te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
  te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
  te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
  te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
  te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
  te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
  te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
  te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
  te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
}
