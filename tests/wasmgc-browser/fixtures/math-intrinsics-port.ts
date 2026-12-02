// The deterministic math library (packages/intrinsics/math.ts, generated from the WasmGC backend's fdlibm source): the JS
// oracle runs the generated TypeScript bodies, the module runs its in-module routines built from the same source, and
// every result's bits must agree. Arguments span the reduction paths of sin/cos/tan (|x| < pi/4, the medium Cody-Waite
// range, and rem_pio2_large's at 2^20*pi/2 and above), so the generated port's out-parameter reduction is exercised.
import * as m from "../../../packages/intrinsics/math.ts";

const cell = new Float64Array(1);
const halves = new Uint32Array(cell.buffer);
let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0;
const mix = (v: number): void => {
  cell[0] = v;
  h1 = Math.imul(h1 ^ (halves[0]! | 0), 0x01000193);
  h2 = Math.imul(h2 ^ (halves[1]! | 0), 0x85ebca6b) ^ (h1 >>> 13);
};
const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, "0");

const xs: number[] = [0, -0, 1, -1, 0.5, 2, 10, 1e-310, 5e-324, 709.5, -745.5, 1e22, 1e300, -1e300, Infinity, -Infinity, NaN,
  Math.PI / 4, Math.PI / 2, Math.PI, 3 * Math.PI / 4, 2 ** 19 * Math.PI, 2 ** 20 * Math.PI / 2, 2 ** 20 * Math.PI, 1e9, -3e15];
let rng = 7;
for (let i = 0; i < 1500; i++) {
  rng = (Math.imul(rng, 1103515245) + 12345) | 0;
  const r = rng / 2147483648;
  xs.push(i % 5 === 0 ? r * 1e4 : i % 7 === 0 ? r * 1e12 : i % 11 === 0 ? r * 1e-6 : r * 4);
}

const unary: [string, (x: number) => number][] = [
  ["sin", m.sin], ["cos", m.cos], ["tan", m.tan], ["asin", m.asin], ["acos", m.acos], ["atan", m.atan],
  ["exp", m.exp], ["expm1", m.expm1], ["log", m.log], ["log1p", m.log1p], ["log2", m.log2], ["log10", m.log10],
  ["sinh", m.sinh], ["cosh", m.cosh], ["tanh", m.tanh], ["asinh", m.asinh], ["acosh", m.acosh], ["atanh", m.atanh], ["cbrt", m.cbrt],
];
for (const [name, f] of unary) {
  h1 = 0x811c9dc5 | 0; h2 = 0x01000193 | 0;
  for (const x of xs) mix(f(x));
  console.log(`${name} ${hex(h1)}${hex(h2)} ${f(0.5)}`);
}
h1 = 0x811c9dc5 | 0; h2 = 0x01000193 | 0;
for (let i = 0; i < xs.length; i++) { const y = xs[i]!, x = xs[(i * 7 + 3) % xs.length]!; mix(m.atan2(y, x)); mix(m.pow(Math.abs(y) % 50, x % 30)); }
console.log(`atan2+pow ${hex(h1)}${hex(h2)} ${m.atan2(1, 2)} ${m.pow(2, 0.5)}`);
// sin and cos of one argument in the same function (the paired sincos routine in the module).
let acc = 0;
for (let i = 1; i <= 3000; i++) { const x = i * 0.37 + (i % 9 === 0 ? 2e6 : 0); acc += m.sin(x) * m.cos(x); }
console.log(`paired ${acc}`);
