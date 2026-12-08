// scriptw/math3d's typed f64 product, its f32 lanes and its batches, over numbers whose products and sums are exact in
// f32, so the lanes print what Node's scalar bodies print. Each also at offsets and counts the lanes do not take (past the
// end, fractional, negative, huge, NaN), where the scalar body runs. Then v128 access at such offsets, and a missing
// element in an f64x2 lane, which is NaN.
import { mat4MulBatchFast, mat4MulBatchRightFast, mat4MulF64, mat4MulIntoFast } from "../../packages/intrinsics/math3d.ts";
import { f64x2, v128 } from "../../packages/simd/simd.intrinsics.ts";

const f32 = (n: number, k: number): Float32Array => Float32Array.from({ length: n }, (_, i) => ((i * 7 + k) % 23) - 11 + ((i + k) % 4) * 0.25);
const f64 = (n: number, k: number): Float64Array => Float64Array.from({ length: n }, (_, i) => Math.sin(i * 3 + k) * 2 ** ((i + k) % 9));
const show = (name: string, x: Float32Array | Float64Array): void => {
  for (let i = 0; i < x.length; i++) { const v = x[i]!; name += " " + (Object.is(v, -0) ? "-0" : String(v)); }
  console.log(name);
};
const offsets: number[] = [0, 5, 16, 17, 32, 0.5, -1, 1e300, -1e300, 2 ** 53, 2 ** 63, Infinity, NaN];

for (const at of offsets) {
  const d = f64(32, 1);
  mat4MulF64(d, at, f64(32, 2), 3, f64(32, 3), 16);
  mat4MulF64(d, 0, d, 0, f64(32, 4), at);
  show(`f64 ${at}`, d);
  const e = f32(32, 1);
  mat4MulIntoFast(e, at, f32(32, 2), 3, f32(32, 3), 16);
  show(`lanes ${at}`, e);
}
mat4MulF64(f64(16, 0), 0, f64(16, 1), 0, f64(16, 2), 0);

for (const count of [0, 1, 3, 4, 2.5, -1, NaN]) for (const at of [0, 16, 8]) {
  const run = f32(64, 5), one = f32(20, 6), left = new Float32Array(64), right = new Float32Array(64);
  mat4MulBatchFast(left, at, one, 4, run, 0, count);
  mat4MulBatchRightFast(right, at, run, 0, one, 4, count);
  show(`left ${count} ${at}`, left);
  show(`right ${count} ${at}`, right);
}
const place = f32(64, 7), one = f32(16, 8);
mat4MulBatchFast(place, 0, one, 0, place, 0, 4);
mat4MulBatchRightFast(place, 0, place, 0, one, 0, 2);
show("in place", place);

const two = f64(6, 9), out = new Float64Array(6);
for (const at of offsets) {
  v128.storeF64(out, at, f64x2.add(v128.loadF64(two, at), f64x2.splat(1)));
  for (let i = 0; i < 6; i += 1) v128.storeF64(out, i, v128.loadF64(two, i));
  show(`v128 ${at}`, out);
}
const none = new Float64Array([1, 2]), lane = new Float64Array(6);
v128.storeF64(lane, 0, f64x2.of(none[0]!, none[5]!));
v128.storeF64(lane, 2, f64x2.splat(none[7]!));
v128.storeF64(lane, 4, f64x2.replace_lane(f64x2.splat(3), 1, none[9]!));
show("missing", lane);
console.log(lane[1] === undefined, lane[2] ?? "none", Number.isNaN(lane[5]));
