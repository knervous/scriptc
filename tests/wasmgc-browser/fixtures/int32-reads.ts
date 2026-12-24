// Numbers a function reads only through ToInt32 (a bitwise operator, a store to an integer array) are held as that int32:
// the same answer for a fraction, a NaN, an infinity, undefined past an array's end and numbers past 2^31, 2^32 and 2^53.
const odd = [0, -0, 1, -1, 1.9, -1.9, 255.5, 2 ** 31, -(2 ** 31) - 1, 2 ** 32 + 5, 2 ** 40 + 7, -(2 ** 40) - 7, 2 ** 53 + 2, 1e300, NaN, Infinity, -Infinity];
class Words {
  readonly u32: Uint32Array; readonly u8: Uint8Array; readonly f32: Float32Array; at = 0;
  constructor() { const words = new Uint32Array(16); this.u32 = words; this.u8 = new Uint8Array(words.buffer); this.f32 = new Float32Array(words.buffer); }
  set low(value: number) { const i = this.at >> 2, w = this.u32[i]!; this.u32[i] = ((w & 0xffff0000) | (value & 0xffff)) >>> 0; }
  set high(value: number) { const i = this.at >> 2, w = this.u32[i]!; this.u32[i] = ((w & 0xffff) | ((value & 0xffff) << 16)) >>> 0; }
  set word(value: number) { this.u32[(this.at + 4) >> 2] = value; }
  setByte(index: number, value: number): void { this.u8[this.at + index] = value; }
  setFloat(index: number, value: number): void { this.f32[((this.at + 8) >> 2) + index] = value; }
  float(index: number): number | undefined { return this.f32[((this.at + 8) >> 2) + index]; }
}
const w = new Words();
console.log(odd.map((x) => { w.low = x; w.high = x + 1; w.word = x; w.setByte(9, x); return [w.u32[0], w.u32[1], w.u8[9]].join(":"); }).join(" "));
w.u32.fill(0);
// Past the end nothing is written and undefined reads as 0.
w.at = 4096; w.low = 3; w.high = 4; w.word = 5; w.setByte(0, 6); w.at = -64; w.low = 7; w.word = 8; console.log(w.u32.join());

function mix(a: number, b: number): number { let h = a; const k = b, j = k; h = h ^ (k >>> 3); return (h ^ (j << 5)) >>> 0; }
const mixed: number[] = [];
for (const x of odd) for (const y of odd) mixed.push(mix(x, y));
console.log(mixed.join());
function flags(value: number): string { const v = value * 3.7; return [v & 255, v | 0, v >>> 0, ~v, Math.imul(v, 3)].join(); }
console.log(odd.map(flags).join(" "));
// One other read keeps the number whole.
function whole(value: number): string { const v = value + 0.25; return (v & 7) + ":" + v; }
console.log(whole(9), whole(2 ** 33));
let steps = 7.5; const seen: number[] = [];
for (let i = 0; i < 12; i++) { const t = steps * 3.7; seen.push(t & 255); steps = t; }
console.log(seen.join(), steps > 1e6);

// Index sums past 32 bits are no element: neither the far end nor a small one they would wrap to.
w.at = 0; for (let i = 0; i < 16; i++) w.f32[i] = i;
const far = [0, 1, -1, -2, -3, 13, 14, 1.5, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), 2 ** 32 - 2, -(2 ** 32), 2 ** 32, 2 ** 53, NaN];
console.log(far.map((i) => w.float(i) ?? "-").join());
for (const i of far) if (i !== 0) w.setFloat(i, 100 + (Math.abs(i) < 100 ? i : 50));
console.log(w.f32.join());
const bytes = new Uint8Array(8), list = [5, 6, 7];
for (let i = 0; i < 8; i++) bytes[i] = i * 3;
const at = (a: number, b: number): string => { const x = a | 0, y = b | 0; return (bytes[x + y] ?? "-") + ":" + (bytes[x - y] ?? "-") + ":" + (list[x + y] ?? "-") + ":" + (list[x - y] ?? "-"); };
console.log([[1, 2], [2, 1], [-1, 3], [-(2 ** 31), -(2 ** 31)], [-(2 ** 31), -(2 ** 31) + 3], [2 ** 31 - 1, 2 ** 31 - 1], [-(2 ** 31), 2 ** 31 - 1], [7, 0], [0, -8]].map(([a, b]) => at(a!, b!)).join(" "));
const put = (a: number, b: number): void => { const x = a | 0, y = b | 0; bytes[x + y] = 99; };
put(-(2 ** 31), -(2 ** 31)); put(2 ** 31 - 1, 2 ** 31 - 1); put(3, -4); put(3, 4); console.log(bytes.join());

// An offset four times a counter, past what an int32 holds for a large counter, and the elements after it.
function strided(points: Float32Array, from: number, count: number): number {
  let s = 0;
  for (let n = from; n < from + count; n++) { const o = n * 4; s += (points[o] ?? 100) + (points[o + 1] ?? 200) * 2 + (points[o + 3] ?? 300) * 4; }
  return s;
}
const quads = new Float32Array(16); for (let i = 0; i < 16; i++) quads[i] = i;
console.log(strided(quads, 0, 4), strided(quads, 3, 2), strided(quads, 2 ** 29, 1), strided(quads, 2 ** 30, 2), strided(quads, -1, 2));
