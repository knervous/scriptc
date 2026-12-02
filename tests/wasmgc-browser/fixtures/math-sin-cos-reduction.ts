// Math.sin, Math.cos and Math.tan compiled into the module across the argument reduction's ranges, with call sites that
// compute both sin and cos of one argument (they share one evaluation). Values whose result is exact on every host print
// their bits; others print 12 significant digits (V8 built for arm64 fuses multiply-adds, so its last bit can differ by
// host); dense sweeps print sums.
// @options: {"hostMath": false, "fastMath": false}
const scratch = new Float64Array(1);
const halves = new Uint32Array(scratch.buffer);
const hex = (v: number): string => {
  scratch[0] = v;
  return (halves[1]! >>> 0).toString(16).padStart(8, "0") + (halves[0]! >>> 0).toString(16).padStart(8, "0");
};
const fromBits = (high: number, low: number): number => {
  halves[1] = high;
  halves[0] = low;
  return scratch[0]!;
};
const near = (v: number, ulps: number): number => {
  scratch[0] = v;
  const low = halves[0]! + ulps;
  halves[0] = low >>> 0;
  return scratch[0]!;
};
const digits = (v: number): string => (Object.is(v, -0) ? "-0" : Number.isFinite(v) ? v.toPrecision(12) : String(v));

// A pair first, before any other trigonometry: +0, then -0 (a different key: its sine is -0).
const pairOf = (angle: number): string => {
  const c = Math.cos(angle * 0.5);
  const s = Math.sin(angle * 0.5);
  return hex(s) + "/" + hex(c);
};
console.log("first pairs", pairOf(0), pairOf(-0), pairOf(0));

// Exact results: signed zeros, subnormals and tiny values (sin x = x, cos x = 1, tan x = x), NaN and the infinities.
const exact = [0, -0, 5e-324, -5e-324, 1e-310, -2.2250738585072014e-308, 1e-300, 3.7252902984e-9, -7.4505805969e-9, NaN, Infinity, -Infinity];
for (const x of exact) console.log("exact", hex(x), hex(Math.sin(x)), hex(Math.cos(x)), hex(Math.tan(x)));

// Boundaries: around pi/4 (no reduction below it), 3pi/4, multiples of pi/2, the medium/large switch near 2^20 * pi/2.
const quarter = fromBits(0x3fe921fb, 0x54442d18);
const points: number[] = [];
for (const base of [quarter, -quarter, 3 * quarter, 5 * quarter, 2 ** 20 * (Math.PI / 2), 2 ** 19 * Math.PI, 2 ** 28, 1e9]) {
  for (let d = -3; d <= 3; d++) points.push(near(base, d));
}
for (let k = 1; k <= 40; k++) { points.push(k * (Math.PI / 2)); points.push(-k * (Math.PI / 2) * 1.0000001); }
for (const x of [1e22, -1e22, 1e100, 1e300, -1.7976931348623157e308, 6.5e15, 123456789.25, 2 ** 52 + 0.5]) points.push(x);
for (const x of points) console.log("point", digits(x), digits(Math.sin(x)), digits(Math.cos(x)), digits(Math.tan(x)));

// Call sites that take both of one argument, in either order, and sites that take one; arguments change between calls,
// so a shared evaluation can never answer for a different argument.
class Turn {
  qx = 0;
  qw = 1;
  set(angle: number): void {
    const half = angle * 0.5;
    this.qx = Math.sin(half);
    this.qw = Math.cos(half);
  }
  setCosFirst(angle: number): void {
    this.qw = Math.cos(angle / 2);
    this.qx = Math.sin(angle / 2);
  }
}
const turn = new Turn();
let mixed = 0;
let same = 0;
for (let i = 0; i < 4000; i++) {
  const a = (i - 2000) * 0.0137;
  turn.set(a);
  mixed += turn.qx * 3 + turn.qw;
  turn.setCosFirst(-a * 7.5);
  mixed += turn.qx - turn.qw * 2;
  // a sine of another argument between a pair's two halves
  const c = Math.cos(a + 1);
  const other = Math.sin(a * 3);
  const s = Math.sin(a + 1);
  same += c * c + s * s;
  mixed += other;
}
console.log("pairs", mixed.toFixed(6), same.toFixed(6));
let paired = 0;
for (let k = -50; k <= 50; k++) {
  turn.set(k * Math.PI);
  paired += turn.qx * 1e3 + turn.qw;
}
console.log("pairs at k pi", paired.toFixed(6), hex(Math.sin(0)), hex(Math.cos(-0)));

// Dense sweeps over a transform animation's ranges: half angles to about 25 and to about 10^4, and a sine-only use.
const sweep = (scale: number, count: number): string => {
  let s = 0;
  let c = 0;
  let t = 0;
  for (let i = 0; i < count; i++) {
    const x = (i * 0.731 - count * 0.3) * scale;
    s += Math.sin(x);
    c += Math.cos(x);
    t += Math.atan(Math.tan(x * 0.25));
  }
  return s.toFixed(7) + " " + c.toFixed(7) + " " + t.toFixed(7);
};
console.log("sweep small", sweep(0.0011, 20000));
console.log("sweep medium", sweep(0.037, 20000));
console.log("sweep large", sweep(1.9, 20000));
console.log("sweep huge", sweep(3.3e7, 5000));
let wave = 0;
for (let i = 0; i < 10000; i++) wave += Math.sin(i * 0.001 + i) * 5;
console.log("wave", wave.toFixed(6));
