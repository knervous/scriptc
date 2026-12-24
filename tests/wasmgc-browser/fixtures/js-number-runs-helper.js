// @ts-nocheck
// Straight-line arithmetic over elements of untyped arrays at constant indices, into elements and fields.
class M2 {
  constructor(a, b, c, d) { this.elements = [a, b, c, d]; this.det = 0; }
  product(a, b) {
    const ae = a.elements, be = b.elements, te = this.elements;
    const a0 = ae[0], a1 = ae[1], a2 = ae[2], a3 = ae[3], b0 = be[0], b1 = be[1], b2 = be[2], b3 = be[3];
    te[0] = a0 * b0 + a2 * b1;
    te[1] = a1 * b0 + a3 * b1;
    te[2] = a0 * b2 + a2 * b3;
    te[3] = a1 * b2 + a3 * b3;
    this.det = te[0] * te[3] - te[1] * te[2];
    return this;
  }
}
class P2 {
  constructor(x, y) { this.x = x; this.y = y; }
  through(m, k) {
    const x = this.x, y = this.y, e = m.elements;
    const w = 1 / (e[0] * k + e[3]);
    this.x = (e[0] * x + e[2] * y) * w;
    this.y = (e[1] * x + e[3] * y) * w;
    return w;
  }
}
/** What the run's locals hold is read again after it, by code that is no arithmetic. */
function after(e, out) {
  const a = e[0], b = e[1], c = e[2], sum = a + b, product = a * b * c;
  out[0] = c;
  out[1] = sum - product;
  out[2] = a;
  out[3] = -b;
  return [typeof a, typeof b, typeof c, typeof sum, a, b, c, sum, product, a === undefined, `${b}`, [c].length];
}
/** The run in a loop, over a variable each iteration changes, and compound assignments. */
function steps(e, n) {
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = e[0], b = e[1];
    e[2] += a * b;
    e[3] *= 0.5;
    e[0] = b + 1;
    e[1] = a - e[2] * 0.25;
    total = total + e[0] + e[1] + e[2] + e[3];
  }
  return total;
}
/** The arrays may be one array: each read sees the writes before it. */
function shift(from, to) {
  to[1] = from[0] * 2 + from[1];
  to[2] = from[1] * 2 + from[2];
  to[3] = from[2] * 2 + from[3];
  to[0] = from[3];
  return to;
}
/** One local, given a new value from its own last one, statement after statement. */
function dot(e, b, out) {
  let s = e[0] * b[0];
  s = s + e[1] * b[1];
  s = s + e[2] * b[2];
  s += e[3] * b[3];
  out[0] = s;
  return s;
}
/** A local read as an element that may be undefined, then given a product: each read counts what the local held then. */
function held(e, b, out) {
  let x = e[1];
  out[0] = x * b[0];
  out[1] = x;
  x = b[0] * b[1];
  out[2] = x;
  x = e[2];
  out[3] = x;
  return x;
}
/** Each value is made of the last one twice (a plan that walks the definitions as a tree would never end). */
function doubled(e, out) {
  let x = e[0] * e[1];
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  x = x * x - x; x = x + x * 0.5; x = x - x * 0.25; x = x * 0.5 + x;
  out[0] = x;
  out[1] = e[2] * e[3];
  return x;
}
const untyped = (v) => v;
/** A run that stores a `number | undefined` leaves the list unboxed, with undefined in it. */
const sizes = new Map([["one", 1]]);
function put(e, first, last) {
  const a = sizes.get(first), b = sizes.get(last);
  e[0] = a;
  e[1] = e[1] * 1 + e[2] - e[2];
  e[2] = e[2] * 1 + 0;
  e[3] = b;
  return e;
}
export function run(log) {
  const text = (v) => Array.isArray(v) ? `[${Array.from(v, (x) => text(x)).join(" ")}]`
    : Object.is(v, -0) ? "-0" : typeof v === "string" ? JSON.stringify(v) : String(v);
  const tried = (name, f) => {
    let out;
    try { out = text(f()); } catch (e) { out = e.constructor.name; }
    log(`${name}: ${out}`);
  };
  const m = (...n) => { const r = new M2(0, 0, 0, 0); r.elements = n; return r; };
  const both = (a, b) => { const r = new M2(9, 9, 9, 9).product(a, b); return [...Array.from(r.elements), r.det]; };

  // An untyped list of number literals is held unboxed, which is what the fast form asks for; the others are boxed.
  const of = (list) => { const r = new M2(0, 0, 0, 0); r.elements = list; return r; };
  const into = (list, x, y) => { const r = of(list).product(x, y); return [...Array.from(r.elements), r.det]; };
  tried("unboxed", () => into([9, 9, 9, 9], of([1, 2, 3, 4]), of([5, 6, 7, 8])));
  tried("unboxed, aliased", () => { const s = of([1, 2, 3, 4]); s.product(s, s); return [...Array.from(s.elements), s.det]; });
  tried("unboxed, negative zero", () => into([1, 1, 1, 1], of([-0, 0, -0, 0]), of([0, 0, -1, -1])));
  tried("unboxed, NaN and infinities", () => into([1, 1, 1, 1], of([NaN, 1, Infinity, 2]), of([0, 1, -Infinity, 1e308])));
  tried("unboxed, undefined element", () => into([1, 1, 1, 1], of(put([1, 2, 3, 4], "none", "one")), of([5, 6, 7, 8])));
  tried("unboxed, undefined copied", () => { const out = untyped([0, 0, 0, 0]); const r = after(put(untyped([0, 1, 2, 3]), "none", "none"), out); return [r, out, out[0] === undefined, out[1] === undefined]; });
  tried("unboxed, undefined moved", () => shift(put(untyped([0, 1, 2, 3]), "none", "none"), untyped([0, 0, 0, 0])));
  tried("unboxed, short", () => into([1, 1, 1], of([1, 2, 3, 4]), of([5, 6, 7, 8])));
  tried("unboxed point", () => { const p = new P2(1, 2); const w = p.through(of([1, 2, 3, 4]), 2); return [w, p.x, p.y]; });

  const a = new M2(1, 2, 3, 4), b = new M2(5, 6, 7, 8);
  tried("numbers", () => both(a, b));
  tried("aliased", () => { const s = new M2(1, 2, 3, 4); s.product(s, s); return [...Array.from(s.elements), s.det]; });
  tried("negative zero", () => both(new M2(-0, 0, -0, 0), new M2(0, 0, -1, -1)));
  tried("short", () => both(m(1, 2), b));
  tried("empty", () => both(m(), b));
  tried("undefined element", () => both(m(1, undefined, 3, 4), b));
  tried("null element", () => both(m(1, null, 3, 4), b));
  tried("strings", () => both(m("1", "2", 3, 4), b));
  tried("objects", () => { const order = []; const n = (k, v) => ({ valueOf() { order.push(k); return v; } }); return [both(m(n("a", 1), n("b", 2), n("c", 3), n("d", 4)), b), order.join("")]; });
  tried("bigints", () => both(m(1n, 2n, 3n, 4n), m(5n, 6n, 7n, 8n)));
  tried("bigint and number", () => both(m(1n, 2, 3, 4), b));
  tried("typed arrays", () => { const f = new M2(0, 0, 0, 0); f.elements = new Float32Array([0.1, 0.2, 0.3, 0.4]); return both(f, b); });
  tried("typed target", () => { const f = new M2(0, 0, 0, 0); f.elements = new Float32Array(4); f.product(a, b); return [...Array.from(f.elements), f.det]; });

  const point = (x, y, by, k) => { const p = new P2(x, y); const w = p.through(by, k); return [w, p.x, p.y]; };
  tried("point", () => point(1, 2, a, 2));
  tried("point, string", () => point("1", 2, a, 2));
  tried("point, missing", () => point(undefined, 2, a, 2));
  tried("point, short", () => point(1, 2, m(1, 2), 2));
  tried("point, bigint", () => point(1n, 2n, a, 2));

  const lists = [[1, 2, 3], [1.5, -0, 0], [1, 2], [1], [], [undefined, 2, 3], [1, undefined, undefined]];
  for (const list of lists) tried(`after ${text(list)}`, () => { const out = [0, 0, 0, 0]; const r = after(untyped(list), untyped(out)); return [r, out]; });
  tried("after, one list", () => { const one = [1, 2, 3, 4]; return [after(one, one), one]; });
  tried("after, growing", () => { const out = []; return [after(untyped([1, 2, 3]), out), out, out.length]; });

  tried("after, unboxed", () => { const out = untyped([0, 0, 0, 0]); return [after(untyped([1.5, -0, 0]), out), out]; });
  tried("after, one unboxed list", () => { const one = untyped([1, 2, 3, 4]); return [after(one, one), one]; });

  tried("steps", () => { const e = [1, 2, 3, 4]; return [steps(e, 7), e]; });
  tried("steps, unboxed", () => { const e = untyped([1, 2, 3, 4]); return [steps(e, 7), e]; });
  tried("steps, undefined element", () => { const e = put(untyped([1, 2, 3, 4]), "none", "one"); return [steps(e, 3), e]; });
  tried("steps, changing kind", () => { const e = [1, 2, "x", 4]; return [steps(e, 3), e]; });
  tried("steps, short", () => { const e = [1, 2]; return [steps(e, 3), e, e.length]; });
  for (const list of [[1, 2, 3, 4], [1, undefined, 3, 4], [1, 2], ["1", 2, 3, 4], [NaN, -0, 0, 1]]) {
    tried(`dot ${text(list)}`, () => { const out = [0]; return [dot(untyped(list), untyped([5, 6, 7, 8]), out), out]; });
    tried(`held ${text(list)}`, () => { const out = [0, 0, 0, 0]; return [held(untyped(list), untyped([5, 6, 7, 8]), out), out]; });
  }
  tried("doubled", () => { const out = [0, 0]; return [doubled(untyped([1.25, 0.5, 3, 4]), out), out]; });
  tried("shift", () => shift(untyped([1, 2, 3, 4]), untyped([0, 0, 0, 0])));
  tried("shift in place", () => { const one = untyped([1, 2, 3, 4]); return shift(one, one); });

  // Last: from the first frozen array on, every write into an array asks for itself.
  tried("frozen target", () => { const f = new M2(0, 0, 0, 0); Object.freeze(f.elements); return f.product(a, b); });
  tried("numbers after a freeze", () => both(a, b));
  tried("unboxed after a freeze", () => into([9, 9, 9, 9], of([1, 2, 3, 4]), of([5, 6, 7, 8])));
}
