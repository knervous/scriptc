// Plain typed-array loops (no intrinsic library): elementwise maps, fill, copy, Int32 lane arithmetic and
// lane-independent reductions, which a backend may run in SIMD lanes, beside an ordered float sum, which it may not.
// Prints the milliseconds of each kernel (best of ROUNDS) to stderr and a checksum of every result to stdout, which
// must be the same on every lane.
const N = 1 << 16, ROUNDS = 40, REPS = 20;
const x64 = new Float64Array(N), y64 = new Float64Array(N), z64 = new Float64Array(N);
const x32 = new Float32Array(N), y32 = new Float32Array(N);
const a32 = new Int32Array(N), b32 = new Int32Array(N), c32 = new Int32Array(N);
for (let i = 0; i < N; i++) {
  x64[i] = Math.sin(i * 0.001) * 100; y64[i] = (i % 1000) - 500.25;
  x32[i] = Math.cos(i * 0.002) * 3; a32[i] = (i * 2654435761) | 0; b32[i] = (i * 40503) ^ 0x5bd1e995;
}

function axpy(d: Float64Array, a: number, x: Float64Array, y: Float64Array): void { for (let i = 0; i < d.length; i++) d[i] = a * x[i]! + y[i]!; }
function clamp(d: Float64Array, s: Float64Array, lo: number, hi: number): void { for (let i = 0; i < d.length; i++) d[i] = Math.min(Math.max(s[i]!, lo), hi); }
function scale32(d: Float32Array, s: Float32Array, k: number): void { for (let i = 0; i < d.length; i++) d[i] = s[i]! * k + 0.5; }
function fill(d: Float64Array, v: number): void { for (let i = 0; i < d.length; i++) d[i] = v; }
function copy(d: Float32Array, s: Float32Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
function mix(d: Int32Array, a: Int32Array, b: Int32Array): void { for (let i = 0; i < d.length; i++) d[i] = (Math.imul(a[i]!, 31) + (b[i]! >>> 5)) ^ (a[i]! << 3); }
function sum(a: Int32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s = (s + a[i]!) | 0; return s; }
function xor(a: Int32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s = s ^ a[i]!; return s; }
function range(a: Float64Array): number { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { lo = Math.min(lo, a[i]!); hi = Math.max(hi, a[i]!); } return hi - lo; }
function total(a: Float64Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; }

let check = 0;
const time = (name: string, run: () => number): void => {
  let best = Infinity, last = 0;
  for (let r = 0; r < ROUNDS; r++) { const t = performance.now(); for (let k = 0; k < REPS; k++) last = run(); best = Math.min(best, performance.now() - t); }
  check = (Math.imul(check, 31) + (last | 0)) | 0;
  console.log(`${name} ${last}`);
  console.error(`${name} ${best.toFixed(3)} ms`);
};
time("axpy f64", () => { axpy(z64, 1.5, x64, y64); return z64[N - 1]! + z64[7]!; });
time("clamp f64", () => { clamp(z64, x64, -50, 50.5); return z64[N - 3]! + z64[100]!; });
time("scale f32", () => { scale32(y32, x32, 0.1); return y32[N - 1]! + y32[5]!; });
time("fill f64", () => { fill(z64, 2.5); return z64[N - 1]!; });
time("copy f32", () => { copy(y32, x32); return y32[N - 2]!; });
time("mix i32", () => { mix(c32, a32, b32); return c32[N - 1]! ^ c32[9]!; });
time("sum i32", () => sum(a32));
time("xor i32", () => xor(b32));
time("min/max f64", () => range(x64));
time("ordered sum f64 (scalar)", () => total(y64));
console.log(`checksum ${check}`);
