// Numbers that may be undefined (an array destructured past its end, a Map miss, an optional parameter) passed into
// dynamic calls: each arrives as its number, its -0 or NaN, or undefined.
const show = (v) => v === undefined ? "u" : Object.is(v, -0) ? "-0" : typeof v + ":" + String(v);
class Sink {
  constructor() { this.log = []; }
  take(a, b, c, d) { this.log.push([a, b, c, d].map(show).join(",")); }
}
function tuple(kind) {
  if (kind === 0) return [1, 2.5, -3, 4];
  if (kind === 1) return [NaN, -0, 1e300, 2147483648];
  if (kind === 2) return [7];
  return [];
}
export function destructured() {
  const s = new Sink();
  const apply = (k) => { const [a, b, c, d] = tuple(k); s.take(a, b, c, d); };
  for (let k = 0; k < 4; k++) apply(k);
  return s.log.join(" ; ");
}
export function mapMisses() {
  const m = new Map([["a", 1], ["b", -0]]);
  const s = new Sink();
  const keys = ["a", "b", "c"];
  for (const k of keys) { const v = m.get(k); s.take(v, v, typeof v, v === undefined); }
  return s.log.join(" ; ");
}
export function optionalParams() {
  const s = new Sink();
  const f = (x, y) => { s.take(x, y, x === undefined ? 0 : x + 1, y); };
  f(1, 2); f(3); f(); f(undefined, -0);
  return s.log.join(" ; ");
}
