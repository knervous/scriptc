// The f16 library's packF16 and unpackF16 over Float32Array and Uint16Array, which a backend may run in SIMD lanes
// (WasmGC: f16-pack.ts): the bits must be the library's own. Covers every binary16 pattern both ways, f32 patterns at
// every exponent with rounding ties, subnormal results, the overflow boundary and NaNs of both signs, then offsets,
// counts with a tail, and arguments the vector path does not take (fractional, out of range, overlapping storage).
import { packF16, unpackF16 } from "../../../packages/intrinsics/f16.ts";

const hash = (x: Uint16Array | Uint32Array): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x[i]!, 0x01000193) >>> 0;
  return h.toString(16);
};

// Every binary16 pattern to f32 and back.
const all = new Uint16Array(65536);
for (let i = 0; i < 65536; i++) all[i] = i;
const wide = new Float32Array(65536);
unpackF16(all, wide);
const wideBits = new Uint32Array(wide.buffer);
console.log("unpack all", hash(wideBits), wideBits[0x3c00]!.toString(16), wideBits[0x7c01]!.toString(16), wideBits[0xfe00]!.toString(16), wideBits[0x8001]!.toString(16));
const again = new Uint16Array(65536);
packF16(wide, again);
let same = 0;
for (let i = 0; i < 65536; i++) if (again[i] === all[i]) same++;
console.log("round trip", same, hash(again));

// f32 patterns at every exponent, both signs, with mantissas at and around the rounding points.
const tails = [0, 1, 0xfff, 0x1000, 0x1001, 0x1fff, 0x2000, 0x3000, 0x7fe000, 0x7ff000, 0x7fffff, 0x400000, 0x123456];
const bits = new Uint32Array(256 * tails.length * 2);
let k = 0;
for (let e = 0; e < 256; e++) for (const t of tails) for (const s of [0, 0x80000000]) bits[k++] = (s | (e << 23) | t) >>> 0;
const f = new Float32Array(bits.buffer), half = new Uint16Array(f.length);
packF16(f, half);
console.log("pack edges", f.length, hash(half), half[(103 * tails.length) * 2]!.toString(16), half[(142 * tails.length + 10) * 2]!.toString(16));

// Offsets and counts: a tail after the eight-element steps, starts inside both arrays.
const src = new Float32Array(37);
for (let i = 0; i < src.length; i++) src[i] = (i - 18) * 0.37 + (i % 3 === 0 ? 1e-6 : 0);
for (const [s, d, n] of [[0, 0, 37], [3, 1, 21], [5, 9, 7], [0, 30, 8], [36, 0, 1], [10, 10, 0]] as const) {
  const out = new Uint16Array(40).fill(0xabcd);
  packF16(src, out, s, d, n);
  const back = new Float32Array(40).fill(-1);
  unpackF16(out, back, d, s, n);
  console.log("offsets", s, d, n, hash(out), Array.from(back.subarray(s, s + Math.min(n, 4))).join(","));
}

// What the vector path does not take: fractional starts and counts, reads and writes past the end, overlapping
// storage. A read past the end of the source is undefined, which converts as NaN (0x7e00) in every lane.
const odd = new Uint16Array(20).fill(7);
packF16(src, odd, 0, 0.5, 4);
packF16(src, odd, 0, 2, 3.5);
packF16(src, odd, 30, 10, 7);
packF16(src, odd, 0, 18, 9);
const past = new Uint16Array(12).fill(7);
packF16(src, past, 1.5, 0, 4);
packF16(src, past, 33, 4, 8);
console.log("past", Array.from(past).join(","));
console.log("odd", Array.from(odd).join(","));
const store = new Uint8Array(96);
const f32 = new Float32Array(store.buffer, 0, 16), u16 = new Uint16Array(store.buffer, 16, 24);
for (let i = 0; i < 16; i++) f32[i] = i * 1.25 - 3;
packF16(f32, u16, 0, 0, 16);
console.log("overlap pack", Array.from(new Uint16Array(store.buffer)).join(","));
const u16b = new Uint16Array(store.buffer, 0, 48), f32b = new Float32Array(store.buffer, 8, 16);
unpackF16(u16b, f32b, 0, 0, 16);
console.log("overlap unpack", hash(new Uint32Array(store.buffer)));
