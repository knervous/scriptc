// The shadow lane (experimentalKernelDiscovery "shadow"): typed loops whose output the CPU reads, each run on the GPU
// beside the CPU and compared with it. A map, records updated in place through a DataView's accessors, folds (an
// integer count through a popcount helper, a min and max, a float sum, an int32 sum, bitwise folds) and rows summed by
// an inner loop over a width the program sets, and a reflected CRC table (a mask above 2^31, branches of int32 and
// uint32). The program prints the CPU's results; the harness checks every shadow run's comparison.
class Particles {
  readonly view: DataView;
  constructor(bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  getX(i: number): number { return this.view.getFloat32(i * 16, true); }
  setX(i: number, v: number): void { this.view.setFloat32(i * 16, v, true); }
  getVx(i: number): number { return this.view.getFloat32(i * 16 + 4, true); }
  getTint(i: number): number { return this.view.getUint32(i * 16 + 8, true); }
  setTint(i: number, v: number): void { this.view.setUint32(i * 16 + 8, v, true); }
}
function popcnt(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
function scale(out: Float32Array, a: Float32Array, k: number): void { for (let i = 0; i < a.length; i++) out[i] = a[i]! * k + 1; }
function step(p: Particles, n: number): void { for (let i = 0; i < n; i++) { p.setX(i, Math.fround(p.getX(i) + p.getVx(i))); p.setTint(i, p.getTint(i) ^ 0xff); } }
function count(w: Int32Array): number { let c = 0; for (let i = 0; i < w.length; i++) c += popcnt(w[i]!); return c; }
function extent(a: Float32Array): number { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { const x = a[i]!; if (x < lo) lo = x; if (x > hi) hi = x; } return hi - lo; }
function total(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; }
function wrapped(w: Int32Array): number { let s = 0; for (let i = 0; i < w.length; i++) s = (s + w[i]!) | 0; return s; }
function bits(w: Int32Array): number { let o = 0, x = 0; for (let i = 0; i < w.length; i++) { o = o | w[i]!; x = x ^ w[i]!; } return o + x; }
function table(t: Int32Array): void { for (let n = 0; n < t.length; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1; t[n] = c; } }
function rows(src: Float32Array, out: Float32Array, width: number): void { for (let y = 0; y < out.length; y++) { let s = 0; for (let k = 0; k < width; k++) s += src[y * width + k]!; out[y] = s; } }

const N = 20000;
let seed = 0x1234567;
const next = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return seed; };
const a = new Float32Array(N), out = new Float32Array(N), w = new Int32Array(N);
for (let i = 0; i < N; i++) { a[i] = (next() >>> 8) / 65536 - 128; w[i] = next(); }
const bytes = new Uint8Array(N * 16), p = new Particles(bytes);
for (let i = 0; i < N; i++) { p.setX(i, a[i]!); p.view.setFloat32(i * 16 + 4, a[(i * 7) % N]! / 64, true); p.setTint(i, w[i]! >>> 0); }
const width = 64, grid = new Float32Array(N), sums = new Float32Array(N / width);
for (let i = 0; i < N; i++) grid[i] = a[i]! / 8;
for (let r = 0; r < 3; r++) { scale(out, a, 0.75); step(p, N); }
rows(grid, sums, width);
const crc = new Int32Array(4096);
table(crc);
console.log("map", out[1], out[N - 1]);
console.log("records", p.getX(3), p.getTint(3));
console.log("count", count(w));
console.log("extent", extent(a));
console.log("total", total(a));
console.log("wrapped", wrapped(w));
console.log("bits", bits(w));
console.log("rows", sums[0], sums[sums.length - 1]);
console.log("table", crc[1], crc[255], crc[4095]);
// The shadow runs' readbacks land after their loops: let them.
for (let t = 0; t < 20; t++) await new Promise((r) => setTimeout(r, 25));
