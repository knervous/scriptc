/* @scriptc-intrinsics math3d/1 */
/* 4×4 matrix kernels with exact results: each computes what the scalar JavaScript it replaces computes, bit for bit,
 * including NaN, -0, infinities, subnormals, the single rounding of a Float32Array store, and any overlap between the
 * destination and the inputs.
 *
 * The vector paths (`mulF32`, `mulF64`) are written over the SIMD library's f64x2 lanes. Each lane is the IEEE double
 * operation and each sum keeps the scalar order (no fusion, no reassociation); f32 storage is promoted exactly and
 * rounded once at the store, as a Float32Array store rounds. The WasmGC backend lowers the two calls to straight-line
 * f64x2 code with one bounds check per operand (backend/wasmgc/math3d.ts); their bodies here compute the same.
 * A vector path runs only where SIMD is lowered (`v128.available()`), on all-f32 or all-f64 storage with integer
 * offsets in bounds. Everything else (Node, native code, mixed storage, an offset a vector access would not reach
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
  if (v128.available()) {
    if (dst instanceof Float32Array) {
      if (a instanceof Float32Array && b instanceof Float32Array && fits32(dst, d) && fits32(a, i) && fits32(b, j)) return mulF32(dst, d, a, i, b, j);
    } else if (a instanceof Float64Array && b instanceof Float64Array && fits64(dst, d) && fits64(a, i) && fits64(b, j)) return mulF64(dst, d, a, i, b, j);
  }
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
// in place, with its offset converted to a double and back. The WasmGC backend replaces both calls (math3d.ts there).
function mulF64(dst: Float64Array, d: number, a: Float64Array, i: number, b: Float64Array, j: number): void {
  const a01 = v128.loadF64(a, i), a23 = v128.loadF64(a, i + 2), a45 = v128.loadF64(a, i + 4), a67 = v128.loadF64(a, i + 6);
  const a89 = v128.loadF64(a, i + 8), a1011 = v128.loadF64(a, i + 10), a1213 = v128.loadF64(a, i + 12), a1415 = v128.loadF64(a, i + 14);
  for (let k = 0; k < 16; k += 4) {
    const b0 = f64x2.splat(b[j + k]!), b1 = f64x2.splat(b[j + k + 1]!), b2 = f64x2.splat(b[j + k + 2]!), b3 = f64x2.splat(b[j + k + 3]!);
    // Each column summed left to right: ((c0·b0 + c1·b1) + c2·b2) + c3·b3.
    v128.storeF64(dst, d + k, f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a01, b0), f64x2.mul(a45, b1)), f64x2.mul(a89, b2)), f64x2.mul(a1213, b3)));
    v128.storeF64(dst, d + k + 2, f64x2.add(f64x2.add(f64x2.add(f64x2.mul(a23, b0), f64x2.mul(a67, b1)), f64x2.mul(a1011, b2)), f64x2.mul(a1415, b3)));
  }
}

function mulF32(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number): void {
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
