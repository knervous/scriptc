// Module constants whose initializer is an expression of literals: WasmGC reads them as the literal JavaScript computes
// (ir/constant-globals-wasmgc.ts), so every use must see exactly that number, including wrapping, unsigned shifts, -0
// and infinities. A NaN-valued constant keeps its expression.
const P1 = 0x9e3779b1 | 0, P2 = 0x85ebca77 >>> 0, MASK = ~0xff, SH = 1 << 31, NEG = -(2 ** 31) >> 3, Z = -0 * 1;
const BIG = 2 ** 53 + 1, INF = 1 / 0, NINF = -1 / 0, Q = 7 / 2, R = -7 % 3, X = 0xdead ^ 0xbeef, U = -1 >>> 28;
const N = 0 / 0;
const all = [P1, P2, MASK, SH, NEG, Z, BIG, INF, NINF, Q, R, X, U];
console.log(all.map((v) => (Object.is(v, -0) ? "-0" : String(v))).join(" "));
let h = 0;
for (let i = 0; i < 1000; i++) h = Math.imul(h + P1, P2 | 0) ^ (i & MASK) ^ (SH >>> (i & 31));
console.log(h, N !== N, 1 / Z, Math.imul(P1, P1), (P2 + P1) | 0);
