// mat4MulIntoFast (fastMath): four f32 lanes per column on all-f32 storage, so each element is within a few f32 ulps of
// the exact product's largest term; f64 and mixed storage are the exact product. Node runs the exact scalar product,
// the module the lanes: the output states the bounds both meet, never the bits.
import { mat4MulInto, mat4MulIntoFast } from "../../../packages/intrinsics/math3d.ts";

let seed = 0x2545f491;
const random = (): number => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0) >>> 0) / 4294967296;
const ulpF32 = (x: number): number => { const a = Math.abs(x); return a < 1.1754943508222875e-38 ? 1.401298464324817e-45 : 2 ** (Math.floor(Math.log2(a)) - 23); };

let worst = 0, cases = 0;
for (let round = 0; round < 400; round++) {
  const scale = 2 ** (Math.floor(random() * 16) - 8);
  const a = new Float32Array(48), b = new Float32Array(48);
  for (let k = 0; k < 48; k++) { a[k] = (random() * 2 - 1) * scale; b[k] = (random() * 2 - 1) * scale; }
  const i = (round % 3) * 16, j = ((round >> 2) % 3) * 16, d = ((round >> 4) % 3) * 16;
  const exact = new Float32Array(48), fast = new Float32Array(48);
  mat4MulInto(exact, d, a, i, b, j);
  mat4MulIntoFast(fast, d, a, i, b, j);
  // The largest term of each column's sums bounds the f32 lanes' error.
  let largest = 0;
  for (let k = 0; k < 16; k++) largest = Math.max(largest, Math.abs(a[i + k]!), Math.abs(b[j + k]!));
  const bound = 8 * ulpF32(4 * largest * largest);
  for (let k = 0; k < 48; k++) worst = Math.max(worst, Math.abs(exact[k]! - fast[k]!) / bound);
  cases++;
}
console.log(`f32 products: ${cases}, within 8 ulps of the largest term: ${worst <= 1}`);

// Aliased storage: dst is a, then b, at the same offset (each column of b read before the same column of dst is written).
const m = new Float32Array(16), n = new Float32Array(16);
for (let k = 0; k < 16; k++) { m[k] = k * 0.25 - 1; n[k] = (k % 5) - 2; }
const ref = new Float32Array(16); mat4MulInto(ref, 0, m, 0, n, 0);
const intoA = Float32Array.from(m); mat4MulIntoFast(intoA, 0, intoA, 0, n, 0);
const intoB = Float32Array.from(n); mat4MulIntoFast(intoB, 0, m, 0, intoB, 0);
// Small integers and quarters are exact in f32, so these products are too.
console.log(`aliased: dst=a ${intoA.every((v, k) => v === ref[k])}, dst=b ${intoB.every((v, k) => v === ref[k])}`);

// f64 storage and mixed storage are the exact product, bit for bit.
const a64 = new Float64Array(16), b64 = new Float64Array(16);
for (let k = 0; k < 16; k++) { a64[k] = Math.sin(k + 1) * 3; b64[k] = Math.cos(k * 1.3) * 7; }
const e64 = new Float64Array(16), f64 = new Float64Array(16), mixed = new Float32Array(16), mixedRef = new Float32Array(16);
mat4MulInto(e64, 0, a64, 0, b64, 0); mat4MulIntoFast(f64, 0, a64, 0, b64, 0);
mat4MulInto(mixedRef, 0, a64, 0, b64, 0); mat4MulIntoFast(mixed, 0, a64, 0, b64, 0);
console.log(`f64 exact ${f64.every((v, k) => Object.is(v, e64[k]))}, mixed exact ${mixed.every((v, k) => Object.is(v, mixedRef[k]))}`);
// An offset a vector access cannot take (fractional, or past the end) is the scalar product's.
const odd = new Float32Array(20), oddRef = new Float32Array(20);
const a0 = Float32Array.from(m), b0 = new Float32Array(20); for (let k = 0; k < 20; k++) b0[k] = k * 0.5; mat4MulInto(oddRef, 0, a0, 0, b0, 1.5); mat4MulIntoFast(odd, 0, a0, 0, b0, 1.5);
console.log(`fractional offset same as scalar: ${odd.every((v, k) => Object.is(v, oddRef[k]))}`);
