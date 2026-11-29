// Counted typed-array loops that a backend may run in SIMD lanes (WasmGC: loop-simd.ts): elementwise maps, fills,
// copies, Int32 lane arithmetic and lane-independent reductions must give exactly the scalar loop's results. Covers
// NaN, -0, infinities, f32 rounding at the store, int32 wrapping, overlapping and shared-buffer views, arrays shorter
// than the bound (reads past the end are undefined), fractional and negative starts and bounds, short trip counts, and
// reductions whose entry value is not an int32.
const num = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));
function show(x: Float64Array): string { let o = ""; for (let i = 0; i < x.length; i++) o += (i ? "," : "") + num(x[i]!); return o; }
function show32(x: Float32Array): string { let o = ""; for (let i = 0; i < x.length; i++) o += (i ? "," : "") + num(x[i]!); return o; }
function showI(x: Int32Array): string { let o = ""; for (let i = 0; i < x.length; i++) o += (i ? "," : "") + num(x[i]!); return o; }
const edges = [0, -0, 1, -1.5, 0.1, 1 / 3, 1e300, -1e-310, Infinity, -Infinity, NaN, 2 ** 31, -(2 ** 31) - 1, 16777217, 3.4e38, 7];
const f64 = (n: number, k: number): Float64Array => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = edges[(i * k) % edges.length]!; return a; };
const i32 = (n: number, k: number): Int32Array => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = (i * k * 2654435761) | 0; return a; };

function map64(d: Float64Array, s: Float64Array, t: Float64Array, k: number, n: number): void {
  for (let i = 0; i < n; i++) d[i] = Math.min(s[i]! * k - t[i]!, Math.abs(t[i]!)) / (s[i]! + 0.5);
}
function map32(d: Float32Array, s: Float32Array, t: Float64Array): void {
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(Math.max(s[i]!, -0)) * 0.1 + t[i]! - Math.floor(s[i]!);
}
function fill(d: Float64Array, v: number, from: number, to: number): void { for (let i = from; i < to; i++) d[i] = v; }
function copy(d: Float32Array, s: Float32Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
function ints(d: Int32Array, a: Int32Array, b: Uint32Array): void {
  for (let i = 0; i < d.length; i++) d[i] = (Math.imul(a[i]!, 3) + (b[i]! >>> 3) - (a[i]! << 7) ^ ~b[i]!) | 0;
}
function sum(a: Int32Array, s: number): number { for (let i = 0; i < a.length; i++) s = (s + a[i]!) | 0; return s; }
function bits(a: Int32Array, b: Uint32Array, s: number, o: number, x: number): string {
  for (let i = 0; i < a.length; i++) { x = x ^ a[i]!; o = o | (a[i]! & b[i]!); s = s & (b[i]! | 1); }
  return `${num(x)} ${num(o)} ${num(s)}`;
}
function minmax(a: Float64Array, b: Float32Array, lo: number, hi: number): string {
  for (let i = 0; i < a.length; i++) { lo = Math.min(lo, a[i]!); hi = Math.max(b[i]!, hi); }
  return `${num(lo)} ${num(hi)}`;
}
function ordered(a: Float64Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; }

for (const n of [0, 1, 2, 3, 5, 16, 33]) {
  const d = new Float64Array(n), s = f64(n, 3), t = f64(n, 5);
  map64(d, s, t, 1.5, n);
  const e = new Float32Array(n), u = new Float32Array(f64(n, 7));
  map32(e, u, t);
  console.log(n, show(d), "|", show32(e));
  const di = new Int32Array(n), a = i32(n, 3), b = new Uint32Array(i32(n, 11).buffer);
  ints(di, a, b);
  console.log(n, showI(di), sum(a, 0), sum(a, 7), sum(a, 0.5), sum(a, -0), sum(a, 2 ** 40), bits(a, b, -1, 0, 0), bits(a, b, 1.5, -0, 2 ** 33 + 3));
  console.log(n, minmax(s, u, Infinity, -Infinity), minmax(s, u, NaN, 0), minmax(t, u, -0, -0), num(ordered(t)), num(ordered(s)));
}

// The bound beyond an array's length (reads past the end are undefined, so NaN), and odd starts and bounds.
const short = f64(5, 3), out = new Float64Array(12);
map64(out, short, f64(12, 5), 2, 12);
console.log(show(out));
const g = new Float64Array(10);
fill(g, -0, 0, 10); fill(g, 7, 1.5, 9); fill(g, 3, -2, 4); fill(g, 5, 6, 9.5); fill(g, 9, 8, NaN); fill(g, 1, 2 ** 31 - 3, 2 ** 31 + 5);
console.log(show(g));

// Overlapping and shared views: a forward copy one element up repeats the first element; equal views are in place.
const buf = new Float32Array(20);
for (let i = 0; i < 20; i++) buf[i] = i + 0.1;
copy(buf.subarray(1, 17), buf.subarray(0, 16));
console.log(show32(buf));
copy(buf.subarray(0, 16), buf.subarray(2, 18));
console.log(show32(buf));
const same = new Float32Array(buf.buffer, 8, 8);
copy(same, new Float32Array(buf.buffer, 8, 8));
map32(same, same, f64(8, 3));
console.log(show32(buf));
const raw = new Int32Array(12);
for (let i = 0; i < 12; i++) raw[i] = i * 1000003;
ints(raw, raw, new Uint32Array(raw.buffer));
console.log(showI(raw));
ints(raw.subarray(1), raw.subarray(0, 11), new Uint32Array(raw.buffer, 8, 10));
console.log(showI(raw));
