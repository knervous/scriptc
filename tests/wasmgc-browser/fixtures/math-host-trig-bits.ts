// hostMath (the browser default): Math.sin, Math.cos and Math.tan are the host's own, so a compiled program prints the bits
// JavaScript prints beside it, on every architecture: a seeded sweep of [-1e3, 1e3], half angles, multiples of pi/2 and
// their neighbours, large arguments, tan(+-1e22), +-0, a subnormal, +-Infinity and NaN.
// @options: {"hostMath": true, "fastMath": false}
const out: number[] = [];
let s = 0x2545f491 | 0;
for (let i = 0; i < 3000; i++) {
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  out.push(((s >>> 0) / 4294967296 * 2 - 1) * 1000);
}
for (let i = 0; i < 400; i++) out.push(i * 0.01 * 0.5);
const bits = new Float64Array(1), words = new Uint32Array(bits.buffer);
const next = (x: number, d: number): number => {
  bits[0] = x;
  const lo = words[0]!, hi = words[1]!;
  if (d > 0) { words[0] = (lo + 1) >>> 0; if (words[0] === 0) words[1] = hi + 1; } else { words[0] = (lo - 1) >>> 0; if (lo === 0) words[1] = hi - 1; }
  return bits[0]!;
};
for (let k = -20; k <= 20; k++) { const x = k * Math.PI / 2; out.push(x, next(x, 1), next(x, -1)); }
for (let e = 10; e < 1024; e += 37) out.push(2 ** e * 1.2345, -(2 ** e) * 1.75);
out.push(1e22, -1e22, 0, -0, 5e-324, -5e-324, Infinity, -Infinity, NaN, 1e300, -1e300);
const hex = (x: number): string => {
  if (x !== x) return "NaN";
  bits[0] = x;
  return words[1]!.toString(16).padStart(8, "0") + words[0]!.toString(16).padStart(8, "0");
};
let lines: string[] = [];
for (const x of out) {
  lines.push(`${hex(x)} ${hex(Math.sin(x))} ${hex(Math.cos(x))} ${hex(Math.tan(x))}`);
  if (lines.length === 500) { console.log(lines.join("\n")); lines = []; }
}
console.log(lines.join("\n"));
