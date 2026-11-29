// The SIMD library's f64x2 lanes and the f64/f32-pair loads and stores: every lane is the IEEE double operation, so the
// compiled instructions give the fallback's bits, including NaN, -0, infinities, subnormals and f32 rounding at a store.
// The WasmGC fixture tests/wasmgc-browser/fixtures/simd-f64x2.ts, here run against the native vector lowering.
import { v128, f32x4, f64x2, i32x4 } from "../../packages/simd/simd.intrinsics.ts";

const num = (x: number): string => (Object.is(x, -0) ? "-0" : x !== x ? "NaN" : String(x));
const show = (v: v128): string => `${num(f64x2.extract_lane(v, 0))},${num(f64x2.extract_lane(v, 1))}`;
const mask = (v: v128): string => String(i32x4.bitmask(v));

const edges = [0, -0, 1, -1.5, 0.1, 1e308, -1e308, 5e-324, 2.2250738585072014e-308, Infinity, -Infinity, NaN, 2 ** 100, 2 ** -100, 3];
for (let i = 0; i + 1 < edges.length; i++) {
  const a = f64x2.of(edges[i]!, edges[i + 1]!), b = f64x2.of(edges[(i + 3) % edges.length]!, edges[(i + 7) % edges.length]!);
  console.log([show(f64x2.add(a, b)), show(f64x2.sub(a, b)), show(f64x2.mul(a, b)), show(f64x2.div(a, b)),
    show(f64x2.min(a, b)), show(f64x2.max(a, b)), show(f64x2.pmin(a, b)), show(f64x2.pmax(a, b))].join(" "));
  console.log([show(f64x2.abs(a)), show(f64x2.neg(a)), show(f64x2.sqrt(a)), show(f64x2.ceil(a)), show(f64x2.floor(a)),
    show(f64x2.trunc(a)), show(f64x2.nearest(f64x2.mul(a, f64x2.splat(0.5))))].join(" "));
  console.log([mask(f64x2.eq(a, b)), mask(f64x2.ne(a, b)), mask(f64x2.lt(a, b)), mask(f64x2.le(a, b)), mask(f64x2.gt(a, b)),
    mask(f64x2.ge(a, a))].join(" "));
}
console.log(show(f64x2.nearest(f64x2.of(2.5, -3.5))), show(f64x2.nearest(f64x2.of(-0.4, 0.5))));
console.log(show(f64x2.replace_lane(f64x2.splat(7), 1, -0)), show(f64x2.convert_low_i32x4_s(i32x4.of(-3, 2147483647, 9, 9))),
  show(f64x2.convert_low_i32x4_u(i32x4.of(-1, 5, 0, 0))));

// f64 storage: two elements per load and store.
const f64 = new Float64Array(8);
for (let i = 0; i < 8; i++) f64[i] = edges[i]! * 3 + 0.25;
for (let i = 0; i < 8; i += 2) v128.storeF64(f64, i, f64x2.mul(v128.loadF64(f64, i), f64x2.splat(1 / 3)));
console.log(Array.from(f64, num).join(","));

// f32 storage: promote two elements exactly, compute in f64, round once at the store.
const f32 = new Float32Array([0.1, 1 / 3, 16777217, -2.5e-45, 3.4028234663852886e38, NaN, -0, 7]);
const out = new Float32Array(8);
for (let i = 0; i < 8; i += 2) {
  const x = f64x2.promote_low_f32x4(v128.loadF32x2(f32, i));
  v128.storeF32x2(out, i, f32x4.demote_f64x2_zero(f64x2.add(f64x2.mul(x, f64x2.splat(3)), f64x2.splat(1e-9))));
}
console.log(Array.from(out, num).join(","));
const lanes = f32x4.demote_f64x2_zero(f64x2.of(1e40, 1 + 2 ** -24));
console.log(num(f32x4.extract_lane(lanes, 0)), num(f32x4.extract_lane(lanes, 1)), num(f32x4.extract_lane(lanes, 2)), num(f32x4.extract_lane(lanes, 3)));
console.log(show(f64x2.promote_low_f32x4(f32x4.of(0.1, -0, 5, 6))));

// A dot product in the scalar order, two rows at a time, against the scalar loop.
const m = new Float64Array(16), v = new Float64Array([0.3, -1.7, 2.9, 1e-3]);
for (let i = 0; i < 16; i++) m[i] = Math.sin(i + 1) * 10;
const rows: string[] = [];
for (let r = 0; r < 4; r += 2) {
  let acc = f64x2.mul(v128.loadF64(m, r), f64x2.splat(v[0]!));
  for (let c = 1; c < 4; c++) acc = f64x2.add(acc, f64x2.mul(v128.loadF64(m, c * 4 + r), f64x2.splat(v[c]!)));
  const s0 = m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]! * v[3]!;
  const s1 = m[r + 1]! * v[0]! + m[5 + r]! * v[1]! + m[9 + r]! * v[2]! + m[13 + r]! * v[3]!;
  rows.push(`${show(acc)} ${f64x2.extract_lane(acc, 0) === s0 && f64x2.extract_lane(acc, 1) === s1}`);
}
console.log(rows.join(" | "));
