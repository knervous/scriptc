// A running write position (`out[o++] = …`, `o += 4`) held as an int32 while the loop's trip count bounds it: starts and
// counts that leave int32, are no integers or run past the array must behave as the double they are.
const show = (x: number): string => Object.is(x, -0) ? "-0" : String(x);
function fill(out: Float64Array, from: number, n: number, step: number): number { let o = from; for (let i = 0; i < n; i++) { out[o] = i + 1; out[o + 1] = -i; o += 2; if (i === step) continue; } return o; }
function each(out: Float64Array, from: number, n: number): string { let o = from; for (let i = 0; i < n; i++) { out[o++] = i; out[o++] = i * 10; out[o++] = o; } return show(o); }
function compact(out: Int32Array, flags: Uint8Array, n: number): number { let w = 0; for (let i = 0; i < n; i++) if (flags[i]) out[w++] = i; return w; }
function until(out: Int32Array, xs: Int32Array, stop: number): number { let w = 1; for (let i = 0; i < xs.length; i++) { if (xs[i] === stop) break; if (xs[i]! & 1) continue; out[w] = xs[i]!; w += 1; } return w; }
function strided(out: Float32Array, src: Float32Array, n: number): number { let o = 0; for (let i = 0; i <= n; i += 3) { out[o] = src[i]!; out[o + 1] = src[i + 2]!; o += 2; } return o; }
function late(n: number, from: number): string { let o = from, t = 0; for (let i = 0; i < n; i++) { t += o; o += 4096; } return `${show(o)} ${t}`; }
const starts: number[] = [0, -0, 1, 5, 11, 12, 100, -1, -2, 0.5, -0.5, NaN, Infinity, 2147483640, 2147483645, 2147483646, 2147483647, 2147483648, 4294967295, 9007199254740990];
for (const from of starts) for (const n of [0, 1, 4]) { const a = new Float64Array(12), b = new Float64Array(12); console.log(show(from), n, show(fill(a, from, n, 2)), a.join(), each(b, from, n), b.join()); }
for (const n of [-1, NaN, 2.5, Infinity]) { const a = new Float64Array(6); if (n !== Infinity) console.log("count", n, fill(a, 0, n, 0), a.join()); }
const flags = new Uint8Array(20); for (let i = 0; i < 20; i++) flags[i] = i % 3 ? 1 : 0;
for (const size of [0, 3, 12, 13, 14, 20]) { const out = new Int32Array(size); console.log("compact", size, compact(out, flags, 20), out.join()); }
console.log("past the flags", compact(new Int32Array(40), flags, 40));
const xs = new Int32Array([2, 3, 4, -6, 7, 8, 99, 10]);
for (const stop of [99, 2, 5]) { const out = new Int32Array(6); console.log("until", stop, until(out, xs, stop), out.join()); }
const src = new Float32Array(10); for (let i = 0; i < 10; i++) src[i] = i * 0.5;
for (const n of [-1, 0, 2, 3, 9, 12]) { const out = new Float32Array(7); console.log("strided", n, strided(out, src, n), out.join()); }
for (const from of [0, 2147480000, 2147483647 - 4096 * 3, 2147483648 - 4096 * 3, -8192, 0.25]) console.log("late", from, late(3, from), late(2, from));
// Reads through 16-bit indices, some past the end, into a running position.
function gather(out: Float32Array, src: Float32Array, index: Uint16Array, n: number): number { let o = 0; for (let i = 0; i < n; i++) { const s = index[i]! * 4; out[o++] = src[s]!; out[o++] = src[s + 1]!; } return o; }
{ const out = new Float32Array(8), index = new Uint16Array([0, 1, 2, 60000]); console.log("gather", gather(out, src, index, 4), out.join(), gather(out, src, index, 5)); }
// Three passes in a loop, over offsets of either sign.
function rows(m: Float32Array, at: number): number { let t = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) t += (m[at + c * 4 + r] ?? 1000) * (r + 1); return t; }
const m = new Float32Array(16); for (let i = 0; i < 16; i++) m[i] = i;
for (const at of [0, 4, 5, 8, -1, 0.5, NaN]) console.log("rows", at, rows(m, at));
