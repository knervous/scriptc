// Untyped arithmetic trees whose results are numbers by their operators (`a * b + c * d`), over array elements,
// numbers, strings, null, undefined, booleans and objects whose valueOf logs, so the order of every operand read and
// every conversion shows.
export const log = [];
const tag = (name, value) => ({ valueOf() { log.push(name); return value; } });
export function inputs() {
  return [
    [1, 2, 3, 4], [1.5, -2, 0.25, 8], ["3", 2, "x", 4], [null, 5, true, 2], [undefined, 1, 2, 3], [-0, 5, 0, -1],
    [tag("a", 2), tag("b", 3), tag("c", 4), tag("d", 5)], [NaN, Infinity, -Infinity, 1e308], [[7], 2, "", 3],
  ];
}
export function dot2(a, b, c, d) { return a * b + c * d; }
export function poly(v) { return v[0] * v[0] + v[1] * v[1] + v[2] * v[2] - v[3] / 2; }
export function scale(te) {
  const x = te[0] * te[0] + te[1] * te[1] + te[2] * te[2];
  const y = te[4] * te[4] + te[5] * te[5] + te[6] * te[6];
  return Math.sqrt(Math.max(x, y));
}
export function mixed(e, x, y) { const w = 1 / (e[3] * x + e[7] * y + e[11]); return (e[0] * x + e[4] * y + e[8]) * w; }
export function order(a, b, c, d) {
  const read = (name, v) => { log.push("read " + name); return v; };
  return read("a", a) * read("b", b) - read("c", c) * read("d", d);
}
