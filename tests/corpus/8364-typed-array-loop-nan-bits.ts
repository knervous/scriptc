// NaN payloads through typed-array copies and Float32Array maps that a backend may run in SIMD lanes (WasmGC:
// loop-simd.ts): every lane must keep the bits the scalar JavaScript keeps. Odd lengths make the last elements run in
// the scalar loop after the vector steps. Float64 copies keep any NaN, signalling or quiet, and its payload; Float32
// values here are quiet NaNs with payloads (a copy that passes through a double quiets a signalling f32 NaN, and the
// scalar code of an engine may or may not pass through one). Float32 maps compute in double and round once at the
// store, which the expected digits pin.
const hex = (x: number): string => (x >>> 0).toString(16).padStart(8, "0");
function copy64(d: Float64Array, s: Float64Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
function copy32(d: Float32Array, s: Float32Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
function widen(d: Float64Array, s: Float32Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
function scale(d: Float32Array, s: Float32Array, k: number): void { for (let i = 0; i < d.length; i++) d[i] = s[i]! * k + 0.1; }
function blend(d: Float32Array, a: Float32Array, b: Float32Array, t: number): void { for (let i = 0; i < d.length; i++) d[i] = a[i]! + (b[i]! - a[i]!) * t; }
function words64(x: Float64Array): string {
  const u = new Uint32Array(x.buffer, x.byteOffset, x.length * 2);
  let out = "";
  for (let i = 0; i < u.length; i += 2) out += (i ? " " : "") + hex(u[i + 1]!) + hex(u[i]!);
  return out;
}
function words32(x: Float32Array): string {
  const u = new Uint32Array(x.buffer, x.byteOffset, x.length);
  let out = "";
  for (let i = 0; i < u.length; i++) out += (i ? " " : "") + hex(u[i]!);
  return out;
}
function digits(x: Float32Array): string { let out = ""; for (let i = 0; i < x.length; i++) out += (i ? "," : "") + (Object.is(x[i], -0) ? "-0" : String(x[i])); return out; }

const hi = [0x7ff80000, 0x7ff80000, 0xfff80000, 0x7ff00000, 0x7ff4dead, 0x3ff00000, 0x80000000, 0x7ff00000, 0xffffffff];
const lo = [0, 1, 0x12345, 1, 0xbeef, 0, 0, 0, 0xffffffff];
const w = new Uint32Array(18);
for (let i = 0; i < 9; i++) { w[2 * i] = lo[i]!; w[2 * i + 1] = hi[i]!; }
const s64 = new Float64Array(w.buffer), d64 = new Float64Array(9);
copy64(d64, s64);
console.log(words64(d64));

const q = new Uint32Array([0x7fc00000, 0x7fc00001, 0xffc12345, 0x7fffffff, 0xffe00000, 0x3f800000, 0x80000000, 0xff800000, 0x7fd0f0f0]);
const s32 = new Float32Array(q.buffer), d32 = new Float32Array(9);
copy32(d32, s32);
console.log(words32(d32));
const g = new Float64Array(9);
widen(g, s32);
console.log(words64(g));

const v = new Float32Array([0.1, 1 / 3, 16777217, -2.5e-45, 3.4028234663852886e38, -0, 1e-7, 7.25, -1e38, 0.3, 65504, 1 / 7, -0.5]);
for (const k of [1.1, -0, 3, 1e30, 1 / 3]) {
  const d = new Float32Array(v.length);
  scale(d, v, k);
  console.log(k, digits(d), words32(d));
}
const b = new Float32Array(v.length);
for (let i = 0; i < v.length; i++) b[i] = v[(i * 5) % v.length]! * -2;
for (const t of [0, 0.5, 1, 0.1, -3]) {
  const d = new Float32Array(v.length);
  blend(d, v, b, t);
  console.log(t, digits(d));
}
