// Adjacent element stores of one shape (`dst[o + c] = a0 * b0 + a4 * b1 ...`, `dst[o + c + 1] = a1 * b0 + a5 * b1 ...`)
// in a bounds version's copy run as one two-lane store (WasmGC: store-pairs.ts). Each element must keep the bits Node
// stores: NaN payloads (one NaN per element's sum, so the payload does not depend on an engine's operand order), -0,
// infinities, Float32Array rounding once per element, Float64Array elements, Math.sqrt and negation, leaves mixing
// locals and literals, leaf locals an outer loop changes between inner loops, and a destination that is an input at
// the same or an overlapping offset. Stores whose values read elements (the second reading what the first wrote)
// keep their order.
function mul4(dst: Float32Array, d: number, a: Float32Array, i: number, b: Float32Array, j: number): void {
  const a0 = a[i]!, a1 = a[i + 1]!, a2 = a[i + 2]!, a3 = a[i + 3]!;
  const a4 = a[i + 4]!, a5 = a[i + 5]!, a6 = a[i + 6]!, a7 = a[i + 7]!;
  const a8 = a[i + 8]!, a9 = a[i + 9]!, a10 = a[i + 10]!, a11 = a[i + 11]!;
  const a12 = a[i + 12]!, a13 = a[i + 13]!, a14 = a[i + 14]!, a15 = a[i + 15]!;
  for (let c = 0; c < 16; c += 4) {
    const b0 = b[j + c]!, b1 = b[j + c + 1]!, b2 = b[j + c + 2]!, b3 = b[j + c + 3]!;
    dst[d + c] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
    dst[d + c + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
    dst[d + c + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
    dst[d + c + 3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
  }
}
function blend(out: Float64Array, o: number, x: number, y: number, k: number): void {
  out[o] = x * k + 1;
  out[o + 1] = y * k + 1;
  out[o + 2] = Math.sqrt(x) * -y;
  out[o + 3] = Math.sqrt(y) * -x;
  out[o + 4] = x * 2;
  out[o + 5] = 3 * y;
}
function waves(out: Float32Array, o: number): void {
  let s = 1.5, t = -2.25;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c += 2) {
      out[o + r * 8 + c] = s * c + t;
      out[o + r * 8 + c + 1] = t * c + s;
    }
    s = s * -0.5;
    t = t + 1;
  }
}
// The second value reads the element the first store writes: not a pair, and the order shows.
function chain(out: Float32Array, o: number): void {
  out[o] = out[o + 1]! * 2;
  out[o + 1] = out[o]! * 3;
  out[o + 2] = out[o + 1]! + out[o]!;
}

const hex = (x: number): string => (x >>> 0).toString(16).padStart(8, "0");
const words32 = (x: Float32Array): string => Array.from(new Uint32Array(x.buffer, x.byteOffset, x.length), hex).join(" ");
const words64 = (x: Float64Array): string => {
  const u = new Uint32Array(x.buffer, x.byteOffset, x.length * 2);
  const out: string[] = [];
  for (let k = 0; k < u.length; k += 2) out.push(hex(u[k + 1]!) + hex(u[k]!));
  return out.join(" ");
};
const fill = (n: number, seed: number): Float32Array => {
  const x = new Float32Array(n);
  for (let k = 0; k < n; k++) x[k] = Math.sin(k * 1.3 + seed) * 5;
  return x;
};
const withBits = (x: Float32Array, at: number, bits: number): Float32Array => { new Uint32Array(x.buffer, x.byteOffset, x.length)[at] = bits; return x; };

// NaN payloads (quiet and signalling), at most one per element's sum; -0 and infinities.
let dst = new Float32Array(16);
mul4(dst, 0, withBits(withBits(fill(16, 1), 5, 0x7fc00123), 10, 0x7fa00456), 0, fill(16, 2), 0);
console.log("nan a", words32(dst));
dst = new Float32Array(16);
mul4(dst, 0, fill(16, 1), 0, withBits(fill(16, 2), 13, 0xffc00789), 0);
console.log("nan b", words32(dst));
const zeros = new Float32Array(16).fill(-0), pos = fill(16, 3), big = fill(16, 4);
for (let k = 0; k < 16; k++) { pos[k] = Math.abs(pos[k]!); big[k] = big[k]! * 1e38; }
dst = new Float32Array(16);
mul4(dst, 0, zeros, 0, pos, 0);
console.log("negzero", words32(dst));
dst = new Float32Array(16);
mul4(dst, 0, big, 0, big, 0);
console.log("overflow", words32(dst));
// The destination is an input, at the same and overlapping offsets.
for (const shift of [-5, -4, -2, -1, 0, 1, 2, 3, 4, 6]) {
  const x = fill(64, 5), y = fill(64, 6);
  mul4(x, 24 + shift, x, 24, y, 8);
  const p = fill(64, 7), q = fill(64, 8);
  mul4(q, 24 + shift, p, 8, q, 24);
  const r = fill(64, 9);
  mul4(r, 24 + shift, r, 24, r, 24);
  console.log("alias", shift, words32(x.subarray(16, 48)), words32(q.subarray(16, 48)), words32(r.subarray(16, 48)));
}
const out64 = new Float64Array(8);
for (const [x, y, k] of [[2, 9, 0.5], [-0, 4, -3], [NaN, 1, 2], [Infinity, -Infinity, 0], [1e-310, 3, 1e300]] as const) {
  out64.fill(0);
  blend(out64, 1, x, y, k);
  console.log("blend", x, y, k, words64(out64));
}
const w = new Float32Array(26);
waves(w, 1);
console.log("waves", words32(w));
const c3 = new Float32Array([1, 2, 3, 4]);
chain(c3, 0);
console.log("chain", Array.from(c3).join(","));
