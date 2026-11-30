// Views that untyped code makes of a program's typed arrays (dyn-typed-array-views-alias.ts): subarrays and views over
// the same buffer share the elements both ways.
var F32 = Float32Array, U8 = Uint8Array, I32 = Int32Array;
export function views(m) {
  const sub = m.subarray(4, 8), over = new F32(m.buffer, m.byteOffset + 8, 4), bytes = new U8(m.buffer, m.byteOffset, 8);
  sub[0] = 10.5; over[1] = -3; m[6] = 7.25;
  return { sub, over, bytes, info: [sub.length, sub.byteOffset - m.byteOffset, over.byteOffset - m.byteOffset, sub.buffer === m.buffer, over.buffer === m.buffer, sub[2], over[0]].join(" ") };
}
export function read(v) { return Array.from(v, (x) => String(x)).join(","); }
export function writeAt(v, i, x) { v[i] = x; return v[i]; }
export function ints(m) { const w = new I32(m.buffer, m.byteOffset, 2); w[0] = 0x3f800000; return [m[0], w[1]].join(" "); }
export function nested(m) { const a = m.subarray(1), b = a.subarray(1, 3); b[0] = 99; return [m[2], a[1], b.length, b.byteOffset - m.byteOffset].join(" "); }
