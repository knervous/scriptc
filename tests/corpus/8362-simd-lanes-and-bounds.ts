// The SIMD library's f32x4, i32x4 and bitwise members, and the typed-array semantics of its loads and stores: a lane
// whose element is out of range (or an index that is not an integer) reads NaN (float) or 0 (integer), and a store to
// it does nothing. Node runs the library's bodies; compiled code runs the vector lowering; both print the same bytes.
import { v128, f32x4, f64x2, i32x4 } from "../../packages/simd/simd.intrinsics.ts";

const num = (x: number): string => (Object.is(x, -0) ? "-0" : x !== x ? "NaN" : String(x));
const f4 = (v: v128): string => `${num(f32x4.extract_lane(v, 0))},${num(f32x4.extract_lane(v, 1))},${num(f32x4.extract_lane(v, 2))},${num(f32x4.extract_lane(v, 3))}`;
const i4 = (v: v128): string => `${i32x4.extract_lane(v, 0)},${i32x4.extract_lane(v, 1)},${i32x4.extract_lane(v, 2)},${i32x4.extract_lane(v, 3)}`;
const f2 = (v: v128): string => `${num(f64x2.extract_lane(v, 0))},${num(f64x2.extract_lane(v, 1))}`;

// f32 lanes: every operation rounds once to f32, as the body's Float32 store does.
const fe = [0, -0, 1, -1.5, 0.1, 1 / 3, 16777217, 3.4028234663852886e38, 1e-45, Infinity, -Infinity, NaN, 2.5, -3.5];
for (let i = 0; i + 3 < fe.length; i += 2) {
  const a = f32x4.of(fe[i]!, fe[i + 1]!, fe[i + 2]!, fe[i + 3]!);
  const b = f32x4.of(fe[(i + 5) % fe.length]!, fe[(i + 2) % fe.length]!, fe[(i + 9) % fe.length]!, fe[(i + 1) % fe.length]!);
  console.log([f4(f32x4.add(a, b)), f4(f32x4.sub(a, b)), f4(f32x4.mul(a, b)), f4(f32x4.div(a, b)), f4(f32x4.min(a, b)), f4(f32x4.max(a, b))].join(" "));
  console.log([f4(f32x4.abs(a)), f4(f32x4.neg(a)), f4(f32x4.sqrt(a)), f4(f32x4.ceil(a)), f4(f32x4.floor(a)), f4(f32x4.trunc(a)), f4(f32x4.nearest(a))].join(" "));
  console.log([f4(f32x4.relaxed_madd(a, b, a)), f4(f32x4.relaxed_nmadd(a, b, b))].join(" "),
    [i32x4.bitmask(f32x4.eq(a, b)), i32x4.bitmask(f32x4.ne(a, b)), i32x4.bitmask(f32x4.lt(a, b)), i32x4.bitmask(f32x4.le(a, b)),
      i32x4.bitmask(f32x4.gt(a, b)), i32x4.bitmask(f32x4.ge(a, a))].join(" "));
}
console.log(f4(f32x4.splat(0.1)), f4(f32x4.replace_lane(f32x4.splat(2), 2, -0)), f4(f32x4.demote_f64x2_zero(f64x2.of(1e40, -1e-50))));
console.log(f4(f32x4.convert_i32x4_s(i32x4.of(-7, 2147483647, 16777217, 0))), f4(f32x4.convert_i32x4_u(i32x4.of(-1, -2147483648, 3, 16777219))));

// i32 lanes: ToInt32 at the lane, wrapping arithmetic, shift counts modulo 32.
const ie = [0, 1, -1, 2147483647, -2147483648, 4294967295, 2 ** 40 + 5, -3.7, NaN, 12345.9];
for (let i = 0; i + 3 < ie.length; i += 3) {
  const a = i32x4.of(ie[i]!, ie[i + 1]!, ie[i + 2]!, ie[i + 3]!), b = i32x4.splat(ie[(i + 4) % ie.length]!);
  console.log([i4(a), i4(i32x4.add(a, b)), i4(i32x4.sub(a, b)), i4(i32x4.mul(a, b)), i4(i32x4.min_s(a, b)), i4(i32x4.max_s(a, b))].join(" "));
  console.log([i4(i32x4.shl(a, 33)), i4(i32x4.shr_s(a, 31)), i4(i32x4.shr_u(a, -1)), i32x4.bitmask(i32x4.eq(a, b)), i32x4.bitmask(i32x4.lt_s(a, b)),
    i32x4.bitmask(i32x4.gt_s(a, b)), i32x4.all_true(a), i32x4.all_true(i32x4.splat(3)), i32x4.bitmask(a)].join(" "));
}
console.log(i4(i32x4.trunc_sat_f32x4_s(f32x4.of(NaN, 3e9, -3e9, -2.9))), i4(i32x4.replace_lane(i32x4.splat(9), 3, -4.5)));

// Bitwise members over the raw 128 bits.
const p = i32x4.of(0x0f0f0f0f, -1, 0, 0x12345678), q = i32x4.of(0x00ff00ff, 0x7fffffff, -1, -0x12345679);
console.log([i4(v128.and(p, q)), i4(v128.or(p, q)), i4(v128.xor(p, q)), i4(v128.andnot(p, q)), i4(v128.not(p)), i4(v128.bitselect(p, q, i32x4.of(-1, 0, 0xffff, 0)))].join(" "));
console.log(v128.any_true(v128.zero()), v128.any_true(i32x4.replace_lane(v128.zero(), 2, 1)), f2(f64x2.convert_low_i32x4_u(v128.not(v128.zero()))));

// Loads and stores at the ends of the array, past them, and at indices that are not integers.
const d = new Float64Array([1.5, -2, 3, 4.25]);
for (const at of [0, 2, 3, 4, -1, -0, 1.5, NaN, Infinity, 1e300]) console.log(`f64 ${num(at)}: ${f2(v128.loadF64(d, at))}`);
const s = new Float32Array([0.5, 1, 2, 4, 8, 16]);
for (const at of [0, 2, 4, 5, 6, -2, 0.25]) console.log(`f32 ${num(at)}: ${f4(v128.load(s, at))} ${f4(v128.loadF32x2(s, at))}`);
const n = new Int32Array([10, 20, 30, 40, 50]);
for (const at of [0, 1, 2, 3, -3, 7.5]) console.log(`i32 ${num(at)}: ${i4(v128.loadI32(n, at))}`);
const u = new Uint8Array(20);
for (let i = 0; i < u.length; i++) u[i] = i * 13;
for (const at of [0, 4, 10, 30]) console.log(`u8 ${at}: ${i4(v128.loadU8(u, at))}`);
for (const at of [3, 4, -1, 0.5]) {
  const w = new Float64Array(5), x = new Float32Array(5), y = new Int32Array(5), z = new Uint8Array(18);
  v128.storeF64(w, at, f64x2.of(7, -0));
  v128.store(x, at, f32x4.of(1, 2, 3, 4.1));
  v128.storeF32x2(x, at - 2, f32x4.of(-5, -6, -7, -8));
  v128.storeI32(y, at, i32x4.of(-1, -2, -3, -4));
  v128.storeU8(z, at, i32x4.of(0x04030201, 0x08070605, 0x0c0b0a09, 0x100f0e0d));
  console.log(`store ${num(at)}: ${Array.from(w, num)} | ${Array.from(x, num)} | ${Array.from(y)} | ${Array.from(z)}`);
}

// v128 values through functions, closures, globals and reassigned locals.
function hadd(a: v128, b: v128): v128 { return f64x2.add(f64x2.mul(a, b), f64x2.splat(0.5)); }
const twice = (x: v128): v128 => f64x2.add(x, x);
let acc = f64x2.splat(1);
for (let i = 0; i < 5; i++) acc = twice(hadd(acc, f64x2.of(i, -i)));
console.log(f2(acc), v128.available() === true || v128.available() === false);
