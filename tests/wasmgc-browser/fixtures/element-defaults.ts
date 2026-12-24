// `p[i] ?? d` over typed arrays and number lists, inside loops and unrolled: the element where there is one (0, -0 and NaN
// included), else the default, which runs only then. Loops whose limit is past the array's end, not an integer, negative or NaN.
const f32 = new Float32Array([1.5, -0, NaN, 4]), u8 = new Uint8Array([1, 0, 255]), i32 = new Int32Array([-5, 0, 2147483647]), f64 = new Float64Array([0.1, Infinity]);
const text = (n: number): string => (Object.is(n, -0) ? "-0" : String(n));
function copy(from: Float32Array, out: Float32Array, count: number): string { for (let i = 0; i < count; i++) out[i] = from[i] ?? 7; return Array.from(out, text).join(); }
function sum(from: Uint8Array, count: number, missing: number): number { let s = 0; for (let i = 0; i < count; i++) s += from[i] ?? missing; return s; }
function same(a: Float32Array, b: Float32Array, count: number): boolean { for (let i = 0; i < count; i++) if (a[i] !== (b[i] ?? 0)) return false; return true; }
function hash(from: Int32Array, count: number): number { let h = 7; for (let i = 0; i < count; i++) h = (Math.imul(h, 31) + (from[i] ?? 1)) | 0; return h; }
console.log(copy(f32, new Float32Array(4), 4), copy(f32, new Float32Array(6), 6), copy(f32, new Float32Array(2), 9));
console.log([0, -1, 2.5, NaN, 3, 3.5, 1e9].map((n) => sum(u8, Math.min(n, 5), 10)).join());
console.log(same(f32, f32, 2), same(f32, f32, 4), same(new Float32Array([1, 0]), new Float32Array([1]), 2), same(new Float32Array(1), new Float32Array(1), 2));
console.log([0, 1, 3, 5].map((n) => hash(i32, n)).join());

// The default is an expression of its own.
let asked = 0;
const ask = (): number => ++asked;
let total = 0;
for (let i = 0; i < 4; i++) total += f64[i] ?? ask();
console.log(total, asked, f64[-1] ?? "none", f64[0.5] ?? "none", (f64[9] ?? f64[8] ?? f64[0])!);

// Lists: holes, undefined and past the end.
const list: (number | undefined)[] = [1, undefined, 0], holed: number[] = [1];
holed[2] = 3;
let out = "";
for (let i = 0; i < 4; i++) out += (list[i] ?? 9) + ":" + (holed[i] ?? 8) + " ";
console.log(out);

// Elements a function reads or writes only where the array is long enough: a short array takes the same path as a long one.
interface Vec { x: number; y: number; z?: number; w?: number }
function into(v: Vec, out: Float32Array): string {
  out[0] = v.x; out[1] = v.y;
  if (out.length > 2) out[2] = v.z ?? 0;
  if (out.length > 3) out[3] = v.w ?? 1;
  return out.join();
}
console.log(into({ x: 1, y: 2 }, new Float32Array(2)), into({ x: 1, y: 2, z: 3 }, new Float32Array(3)), into({ x: 1, y: 2 }, new Float32Array(4)), into({ x: 1, y: 2, z: 5, w: 6 }, new Float32Array(5)), into({ x: 1, y: 2, z: 5 }, new Float32Array(1)));
function unrolled(m: Float32Array, at: number, v: Float32Array): number { return (m[at] ?? 0) * v[0]! + (m[at + 1] ?? 0) * v[1]! + (m[at + 2] ?? 0) * v[2]! + (m[at + 3] ?? 100) * v[3]!; }
const m = new Float32Array([1, 2, 3, 4, 5, 6]), ones = new Float32Array([1, 1, 1, 1]);
console.log([0, 1, 2, 3, 4, 6, -1, -4, 0.5].map((at) => unrolled(m, at, ones)).join());

async function later(from: Float32Array, count: number): Promise<number> { let s = 0; for (let i = 0; i < count; i++) { s += from[i] ?? 0.5; if (i === 1) await null; } return s; }
function* each(from: Uint8Array, count: number): Generator<number> { for (let i = 0; i < count; i++) yield from[i] ?? -1; }
console.log([...each(u8, 5)].join());
void later(new Float32Array([1, 2]), 4).then((n) => console.log(n));
