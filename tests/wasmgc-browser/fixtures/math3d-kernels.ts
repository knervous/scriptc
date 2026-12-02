// scriptw/math3d's matrix products: Node runs their scalar bodies, WasmGC their f64x2 paths (all-f32 or all-f64
// storage, integer offsets in bounds), and both must print the same digits. Covers f32 rounding at the store, edge
// values, the destination aliasing either input at equal and different offsets, mixed storage and offsets the vector
// path does not take (out of bounds, fractional), and the plain-array form.
// @options: {"fastMath": false}
import { mat4MulElements, mat4MulInto } from "../../../packages/intrinsics/math3d.ts";

const edges = [0, -0, 1, -1.5, 0.1, 1e-310, 3.4028234663852886e38, 1e300, Infinity, -Infinity, NaN, 2 ** -100, 7];
let seed = 12345;
const rand = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const fill = (x: Float32Array | Float64Array, edgy: boolean): void => {
  for (let i = 0; i < x.length; i++) x[i] = edgy && rand() < 0.2 ? edges[Math.floor(rand() * edges.length)]! : (rand() - 0.5) * 2 ** Math.floor(rand() * 12 - 6);
};
const show = (x: Float32Array | Float64Array | number[]): string => {
  let out = "";
  for (let i = 0; i < x.length; i++) { const v = x[i]!; out += (i ? "," : "") + (Object.is(v, -0) ? "-0" : String(v)); }
  return out;
};
let h = 0;
const mix = (x: Float32Array | Float64Array): void => {
  // Over each element's shortest round-trip digits, so any bit of difference changes the hash.
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!, s = Object.is(v, -0) ? "-0" : String(v);
    for (let k = 0; k < s.length; k++) h = (Math.imul(h, 31) + s.charCodeAt(k)) | 0;
  }
};

for (const f32 of [true, false]) {
  const make = (n: number): Float32Array | Float64Array => (f32 ? new Float32Array(n) : new Float64Array(n));
  for (let round = 0; round < 40; round++) {
    const edgy = round % 2 === 1;
    const a = make(48), b = make(48), d = make(48);
    fill(a, edgy); fill(b, edgy); fill(d, edgy);
    const o = (k: number) => [0, 16, 32][(round + k) % 3]!;
    mat4MulInto(d, o(0), a, o(1), b, o(2)); mix(d);
    mat4MulInto(a, o(0), a, o(1), b, o(2)); mix(a); // dst is a
    mat4MulInto(b, o(0), a, o(1), b, o(2)); mix(b); // dst is b
    mat4MulInto(b, 4, a, 0, b, 0); mix(b); // dst overlaps b at another offset
    mat4MulInto(a, 0, a, 0, a, 0); mix(a); // all three
  }
  const a = make(16), b = make(16);
  for (let i = 0; i < 16; i++) { a[i] = i - 7.5; b[i] = 1 / (i + 1); }
  mat4MulInto(a, 0, a, 0, b, 0);
  console.log(f32 ? "f32" : "f64", show(a));
}
console.log("hash", h);

// Mixed storage, out of bounds, fractional offsets: the scalar body, as the JavaScript computes it.
const f = new Float32Array(32), g = new Float64Array(32), out = new Float32Array(20);
for (let i = 0; i < 32; i++) { f[i] = i * 0.3 - 2; g[i] = 5 - i * 0.7; }
mat4MulInto(out, 0, f, 0, g, 0);
console.log("mixed", show(out));
mat4MulInto(out, 8, f, 0, f, 16);
console.log("past the end", show(out));
const frac = new Float64Array(20);
mat4MulInto(frac, 0.5, g, 0, g, 16);
console.log("fractional", show(frac));

// The plain-array form: every input read before the first write, so the destination may be an input.
const te: number[] = [], ae: number[] = [], be: number[] = [];
for (let i = 0; i < 16; i++) { ae.push(Math.cos(i) * 3); be.push(Math.sin(i * 2) - 0.5); te.push(0); }
mat4MulElements(te, ae, be);
console.log("elements", show(te));
mat4MulElements(ae, ae, ae);
console.log("elements in place", show(ae));
