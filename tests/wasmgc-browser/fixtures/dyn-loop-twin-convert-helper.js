// Untyped: stores of NaN, -0, halves, out-of-range numbers and infinities into each integer kind (and f32): each
// converts as the kind's store does.
const show = (a) => Array.from(a).map((x) => (Object.is(x, -0) ? "-0" : String(x))).join(",");
function toI8(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toU8(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toU8c(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toI16(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toU16(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toI32(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toU32(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i]; }
function toF32(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i] * 1.0000001; }
export function probe() {
  const v = new Float64Array([NaN, -0, 0.5, 1.5, 2.5, -1.5, 255.5, 256, 300, -129, 1e10, -1e10, Infinity, -Infinity, 127.9, -128.9, 65535.5, 4294967295.7]);
  const n = v.length, lines = [];
  const i8 = new Int8Array(n); toI8(i8, v, n); lines.push("i8 " + show(i8));
  const u8 = new Uint8Array(n); toU8(u8, v, n); lines.push("u8 " + show(u8));
  const u8c = new Uint8ClampedArray(n); toU8c(u8c, v, n); lines.push("u8c " + show(u8c));
  const i16 = new Int16Array(n); toI16(i16, v, n); lines.push("i16 " + show(i16));
  const u16 = new Uint16Array(n); toU16(u16, v, n); lines.push("u16 " + show(u16));
  const i32 = new Int32Array(n); toI32(i32, v, n); lines.push("i32 " + show(i32));
  const u32 = new Uint32Array(n); toU32(u32, v, n); lines.push("u32 " + show(u32));
  const f32 = new Float32Array(n); toF32(f32, v, n); lines.push("f32 " + show(f32));
  return lines;
}
