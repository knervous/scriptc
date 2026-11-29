// Untyped arithmetic whose result goes somewhere other than a local or an element: a class field, a return value, an
// argument, an object or array literal, a template string, a comparison. (BigInts appear only mixed with numbers, a
// TypeError in JavaScript too: see known-untyped-bigint-arithmetic-tree for trees over BigInts alone.) The operands are element and field reads that
// are numbers most of the time, and sometimes undefined, null, a boolean, a string, a BigInt, an object with valueOf,
// NaN, -0 or Infinity.
const show = (v) => (Object.is(v, -0) ? "-0" : typeof v === "string" ? JSON.stringify(v) : typeof v === "bigint" ? `${v}n` : String(v));
export class Segment {
  constructor(p, q) { this.p = p; this.q = q; this.length = 0; this.slope = 0; }
  measure() {
    const p = this.p, q = this.q;
    this.length = (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1]);
    this.slope = (q[1] - p[1]) / (q[0] - p[0]);
    return this;
  }
}
function area(r) { return r[0] * r[1] - r[2] * r[3]; }
function twice(v) { return [v, v]; }
export function roots() {
  const rows = [
    [[0, 0], [3, 4]], [[1, 1], [1, 2]], [[-0, 0], [0, -0]], [[NaN, 1], [2, Infinity]], [[0], [1, 2]],
    [[null, true], [false, 2]], [["1", 2], [3, "5"]], [[1n, 2], [3, 4]],
    [[{ valueOf: () => 2 }, 1], [5, { valueOf: () => 3 }]],
  ];
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i][0], q = rows[i][1];
    try { const s = new Segment(p, q).measure(); out.push(`${show(s.length)}/${show(s.slope)}`); }
    catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  }
  return out.join(" ");
}
export function shapes() {
  const vals = [[2, 3, 1, 4], [0.5, -0, 2, 0], [undefined, 1, 2, 3], ["2", 3, 1, "4"], [1e308, 10, -1e308, 10], [true, 3, null, 1], [2n, 3, 1n, 4n]];
  const out = [];
  for (let i = 0; i < vals.length; i++) {
    const r = vals[i], a = r[0], b = r[1], c = r[2], d = r[3];
    try { shape(r, a, b, c, d, out); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  }
  return out.join(" | ");
}
function shape(r, a, b, c, d, out) {
  const lit = { sum: a * b + c * d, diff: a / b - c };
  const arr = [a - b * c, (a + c) * d];
  const pair = twice(a * d - b);
  out.push(`${show(area(r))} ${show(lit.sum)},${show(lit.diff)} ${arr.map(show).join(",")} ${pair.map(show).join(",")} ${a * b > c * d} t=${a * b - c}`);
}
// The conversions of a tree in an argument and in a field run in the generic operators' order.
export function order() {
  const log = [];
  const v = (name, n) => ({ valueOf() { log.push(name); return n; } });
  const items = /** @type {any[]} */ ([v("a", 2), v("b", 3), 4, v("d", 5)]);
  const box = /** @type {any} */ ({ n: 0 });
  const take = (/** @type {any} */ x) => x;
  box.n = items[0] * items[1] + items[2] * items[3];
  const t = take(items[0] - items[1] - items[2]);
  const s = `${items[3] * items[2] + items[0]}`;
  return `${box.n} ${t} ${s} ${log.join("")}`;
}
// A `+` at the root over a product whose other side is sometimes a string: concatenation, not addition.
export function joins() {
  const parts = /** @type {any[]} */ ([[1, 2, 3], ["x", 2, 3], [1, "2", 3], [undefined, 2, 3], [[1], 2, 3]]);
  const out = [];
  for (let i = 0; i < parts.length; i++) { const r = parts[i], o = { v: r[0] + r[1] * r[2] }; out.push(show(o.v)); }
  return out.join(" ");
}
