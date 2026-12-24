// `(h * 33 + bytes[i]) | 0` and the like: a sum, difference or product of integers under a bitwise operator is computed in
// 32 bits when no intermediate result can pass 2^53, where JavaScript's double is exact. Past that it stays a double, a
// character code or an element past the end makes the sum NaN (0 to a bitwise operator), and each operand runs once.
const ints = [0, -0, 1, -1, 2, 7, 255, 256, 65535, 65536, 1048575, 1048576, 1048577, 2097151, 2097153, 2147483647, -2147483648, -2147483647, 4294967295];
const text = "Az\u0000\uffff\ud83d\ude00é";
const u8 = new Uint8Array([0, 1, 127, 128, 255]), i8 = new Int8Array([0, 1, 127, -128, -1]), u16 = new Uint16Array([0, 1, 32768, 65535]);
const i16 = new Int16Array([0, 1, -32768, 32767]), i32 = new Int32Array([0, 1, -2147483648, 2147483647]), u32 = new Uint32Array([0, 1, 2147483648, 4294967295]);
let check = 0, count = 0;
function add(x: number): void { check = (Math.imul(check, 31) + (x | 0)) | 0; count++; if (Object.is(x, -0)) check ^= 0x55; }

function hash33(b: Uint8Array): number { let h = 5381; for (let i = 0; i < b.length; i++) h = (h * 33 + b[i]!) | 0; return h; }
function hash31(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return h; }
function imul31(s: string): number { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; }
function past(s: string, b: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = -2; i < 12; i++) out.push((i * 3 + s.charCodeAt(i)) | 0, (s.charCodeAt(i) * 2 - 5) & 1023, (b[i]! * 7 + i) | 0, (i - b[i]!) >>> 0, (b[i]! * b[i + 1]!) ^ 3);
  return out;
}
/** Large factors: x * 1103515245 is inexact in doubles, and x * 2097152 is just exact for an int32. */
function factors(a: number, b: number): number[] {
  const x = a | 0, y = b | 0, u = b >>> 0;
  return [(x * 1103515245 + 12345) | 0, (x * 1048576 + y) | 0, (x * 2097151 + y) | 0, (x * 2097152 + y) | 0, (x * 4194304 + y) | 0, (x * 4194305 + 1) | 0, (u * 1048577 - x) | 0, (u * 2097152 + 1) | 0,
    (u * 4194303 + u) | 0, (x * y) | 0, (x * y + 1) >>> 0, ((x & 65535) * (y & 65535) + x) | 0, ((x & 0x3ffffff) * (y & 0x3ffffff) + y) | 0, ((x & 0x7ffffff) * (y & 0x7ffffff) + y) | 0];
}
/** -0 in the middle, negated terms, sums of sums, and products of sums. */
function chains(a: number, b: number): number[] {
  const x = a | 0, y = b | 0;
  return [(x * 0 - y * 0) | 0, (0 * -5 + x) | 0, (-x + y) | 0, (-(x + y) * 3) | 0, ((x + y) * 3 - (x - y) * 5) | 0, ((x + y) + (x - y) + (x + 1)) | 0, (x + y + x + y + x + y) >> 3,
    ((x * 7 + y) * 11 + x) | 0, ((x * 1000 + y) * 1000 + x) | 0, ((x * 5000 + y) * 5000 + x) | 0, ~(x * 3 + 1), (x * 3 + 1) << (y & 31), ((x - y) * (x + y)) | 0, (x * 3 + 0.5) | 0, (x * 3 + a / 7) | 0];
}
/** Every operand runs once and in order. */
function effects(s: string): string {
  let log = "", n = 0;
  const at = (k: number): number => { log += k; n++; return k; };
  const r = [(at(1) * 33 + s.charCodeAt(at(0) | 0)) | 0, (s.charCodeAt((at(2) | 0) + 9) + at(3) * 2) | 0, (u8[at(4) | 0]! * 3 - (u8[at(5) | 0]! + (at(6) | 0))) | 0];
  return `${r.join(" ")} ${log} ${n}`;
}
/** A counter past int32 beside other terms. */
function counters(from: number): number { let c = 0; for (let i = from; i < from + 20; i++) c = (c * 31 + i * 3 + 7) | 0; return c; }
/** Written into integer elements, and used as an index and a shift count. */
function stores(b: Uint8Array): string {
  const a = new Uint8Array(8), w = new Uint16Array(8), q = new Int32Array(8), c = new Uint8ClampedArray(8);
  for (let i = 0; i < 8; i++) { const v = b[i % 5]!; a[i] = v * 3 + i; w[i] = v * v * v - i; q[i] = v * 16777619 + i; c[i] = v * 3 - 100; }
  return [a.join(), w.join(), q.join(), c.join()].join(" | ");
}
for (const a of ints) for (const b of ints) { for (const v of factors(a, b)) add(v); for (const v of chains(a, b)) add(v); }
console.log("pairs", count, check);
for (const a of [3, -3, 2097153, 2147483647, -2147483648]) console.log(a, factors(a, 4294967295).join(" "), "/", chains(a, -7).join(" "));
console.log("hashes", hash33(u8), hash33(new Uint8Array(0)), hash31(text), hash31(""), imul31(text));
console.log("past", past(text, u8).join(" "));
const kinds: number[] = [];
for (let i = -1; i < 6; i++) kinds.push((i8[i]! * 3 + 1) | 0, (u16[i]! * u16[i]! + i) | 0, (i16[i]! * i16[i]! - i) | 0, (i32[i]! * 3 + i) | 0, (u32[i]! * 3 + i) | 0, (u32[i]! + i32[i]!) | 0, (u32[i]! * u32[i]!) | 0);
console.log("elements", kinds.join(" "));
console.log("effects", effects(text));
console.log("counters", counters(0), counters(2147483640), counters(-2147483650), counters(4294967290), counters(2 ** 52 - 10), counters(2 ** 53 - 40));
console.log("stores", stores(u8));
