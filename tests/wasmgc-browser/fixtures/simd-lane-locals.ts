// Counted typed-array loops whose body declares number locals and selects with ternaries (WasmGC: loop-simd.ts holds
// the locals in lanes and selects with a lane mask). Results must be exactly the scalar loop's: NaN comparisons,
// -0 against 0, f32 rounding at the store, int32 wrapping, signed against unsigned comparisons, trip counts that are
// not a multiple of the lane count or shorter than one vector step. `var` locals (read after the loop) stay scalar.
const num = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));
function show(x: Float64Array | Float32Array | Int32Array | Uint32Array): string { let o = ""; for (let i = 0; i < x.length; i++) o += (i ? "," : "") + num(x[i]!); return o; }
const edges = [0, -0, 1, -1.5, 0.1, 1 / 3, 1e300, -1e-310, Infinity, -Infinity, NaN, 2 ** 31, -(2 ** 31) - 1, 16777217, 3.4e38, 7, -7];
const f64 = (n: number, k: number): Float64Array => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = edges[(i * k) % edges.length]!; return a; };
const i32 = (n: number, k: number): Int32Array => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = (i * k * 2654435761) | 0; return a; };
const u32 = (n: number, k: number): Uint32Array => { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = (i * k * 2654435761) >>> 0; return a; };

// Absolute difference through a body local and a ternary.
function absDiff(d: Float64Array, a: Float64Array, b: Float64Array, n: number): void {
  for (let i = 0; i < n; i++) { const t = a[i]! - b[i]!; d[i] = t < 0 ? -t : t; }
}
// Clamp with two ternaries on two locals; NaN and -0 go to the else arm or compare equal as in scalar code.
function clamp(d: Float64Array, a: Float64Array, lo: number, hi: number, n: number): void {
  for (let i = 0; i < n; i++) { const v = a[i]!; const w = v > hi ? hi : v; d[i] = w <= lo ? lo : w; }
}
function picks(d: Float64Array, a: Float64Array, b: Float64Array, n: number): void {
  for (let i = 0; i < n; i++) { const x = a[i]!, y = b[i]!; d[i] = x === y ? 1 : x !== x ? 2 : x >= y ? x : y; }
}
// Float32 stores round once; the local stays a double.
function lerp32(d: Float32Array, a: Float32Array, b: Float64Array, t: number): void {
  for (let i = 0; i < d.length; i++) { const p = a[i]!; const q = b[i]!; const r = p + (q - p) * t; d[i] = r > 1 ? 1 : r; }
}
// A `var` local is read after the loop: its last element's value.
function lastVar(d: Float64Array, a: Float64Array, n: number): number {
  var last = -1;
  for (let i = 0; i < n; i++) { var sq = a[i]! * a[i]!; d[i] = sq; last = 0; }
  return sq! + last;
}
function lastVarOnly(d: Float64Array, a: Float64Array, n: number): number {
  var h = 99;
  for (let i = 0; i < n; i++) { var h2 = a[i]! * 0.5; d[i] = h2; }
  return h + h2!;
}
// Integer lanes: a wrapped sum held in a local reaches only ToInt32 uses; signed and unsigned comparisons.
function satAdd(d: Int32Array, a: Int32Array, b: Int32Array, n: number): void {
  for (let i = 0; i < n; i++) { const s = a[i]! + b[i]!; const x = a[i]! ^ b[i]!; d[i] = x < 0 ? s & 0xffff : (s >> 1) - x; }
}
function umax(d: Uint32Array, a: Uint32Array, b: Uint32Array, n: number): void {
  for (let i = 0; i < n; i++) { const x = a[i]!, y = b[i]!; d[i] = x > y ? x : y; }
}
function smaxExact(d: Int32Array, a: Int32Array, n: number): number {
  var m = 0;
  for (let i = 0; i < n; i++) { var k = a[i]! >> 3; d[i] = k >= 0 ? k : ~k; }
  return k! + m;
}
function unsignedLocal(d: Uint32Array, a: Uint32Array, n: number): number {
  var top = 0;
  for (let i = 0; i < n; i++) { var u = a[i]! >>> 1; d[i] = u >= 1073741824 ? 1 : u; }
  return u! + top;
}
function smaxConst(d: Int32Array, a: Int32Array, n: number): void {
  for (let i = 0; i < n; i++) { const k = a[i]! >> 3; d[i] = k >= 0 ? k : ~k; }
}
function unsignedConst(d: Uint32Array, a: Uint32Array, n: number): void {
  for (let i = 0; i < n; i++) { const u = a[i]! >>> 1; const w = u ^ 0x5555; d[i] = u >= 1073741824 ? w : u; }
}
// A reduction over a lane local.
function xorOfAbs(a: Int32Array, n: number): number {
  let h = 0;
  for (let i = 0; i < n; i++) { const v = a[i]!; h ^= v < 0 ? -v : v; }
  return h;
}

for (const n of [0, 1, 2, 3, 4, 5, 7, 8, 17, 33]) {
  const a = f64(n, 3), b = f64(n, 5), d = new Float64Array(n);
  absDiff(d, a, b, n); console.log("absDiff", n, show(d));
  clamp(d, a, -0, 1e10, n); console.log("clamp", n, show(d));
  clamp(d, a, NaN, 2, n); console.log("clamp nan", n, show(d));
  picks(d, a, b, n); console.log("picks", n, show(d));
  const a32 = new Float32Array(n); for (let i = 0; i < n; i++) a32[i] = a[i]!;
  const d32 = new Float32Array(n); lerp32(d32, a32, b, 0.3); console.log("lerp32", n, show(d32));
  if (n > 0) console.log("lastVar", n, lastVar(d, b, n), lastVarOnly(d, a, n));
  const ia = i32(n, 7), ib = i32(n, 11), id = new Int32Array(n);
  satAdd(id, ia, ib, n); console.log("satAdd", n, show(id));
  if (n > 0) console.log("smax", n, smaxExact(id, ia, n), show(id));
  const ua = u32(n, 7), ub = u32(n, 13), ud = new Uint32Array(n);
  umax(ud, ua, ub, n); console.log("umax", n, show(ud));
  if (n > 0) console.log("unsignedLocal", n, unsignedLocal(ud, ua, n), show(ud));
  smaxConst(id, ia, n); console.log("smaxConst", n, show(id));
  unsignedConst(ud, ua, n); console.log("unsignedConst", n, show(ud));
  console.log("xorOfAbs", n, xorOfAbs(ia, n));
}
