// Untyped code handed a program's typed arrays: element reads and writes in place, keys that are not indices, and the
// arrays themselves handed back and inspected.
export function mul(out, o, x, xo, y, yo) {
  for (let c = 0; c < 16; c += 4) {
    const y0 = y[yo + c], y1 = y[yo + c + 1], y2 = y[yo + c + 2], y3 = y[yo + c + 3];
    for (let r = 0; r < 4; r++) out[o + c + r] = x[xo + r] * y0 + x[xo + 4 + r] * y1 + x[xo + 8 + r] * y2 + x[xo + 12 + r] * y3;
  }
  return out;
}
export function probe(a, i) { return [a[i], a[-1], a[a.length], a[1.5], a[-0], a[NaN], a[Infinity]]; }
export function poke(a, i, v) { a[i] = v; a[a.length + 3] = 9; a[0.5] = 9; a[-1] = 9; return a; }
export function inspect(a) { return [a instanceof Float32Array, a instanceof Float64Array, a.length, a.byteOffset, typeof a].join(" "); }
export function same(a, b) { return a === b; }
