// Fields declared without an initializer and assigned in the constructor.
export class Dial {
  a;
  b;
  count;
  constructor(a, b, count) { this.a = a; this.b = b; this.count = count; }
  turn(x, y) { this.a = x; this.b = y; this.count++; return this; }
  spin(t) { this.a = Math.cos(t); this.b = Math.floor(t * 10) / 10; return this; }
  grow(v) { this.a += v; this.b -= v; this.count++; this.b *= 2; this.a /= 4; return this; }
  total() { return this.a + this.b; }
  scaled(k) { return this.a * k - this.b; }
  equalsA(v) { return this.a === v; }
  differsB(v) { return this.b !== v; }
}
const show = (v) => typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v);
export function specialNumbers(out) {
  const d = new Dial(0, 0, 0);
  for (const [x, y] of [[-0, 0], [NaN, Infinity], [-Infinity, 5e-324], [1.7976931348623157e308, -0.5]]) {
    d.turn(x, y);
    out(`${show(d.a)} ${show(d.b)} ${d.total()} ${d.equalsA(x)} ${d.differsB(y)} ${d.equalsA(0)} ${Object.is(d.a, x)}`);
  }
  d.spin(0);
  out(`${show(d.a)} ${show(d.b)} ${d.scaled(2)}`);
  d.spin(Math.PI);
  out(`${show(d.a)} ${show(d.b)} ${d.scaled(3)} ${d.a < 0} ${d.a > d.b}`);
}
export function mixedWrites(out) {
  const d = new Dial(1, 2, 0);
  const values = ["12", "x", "", undefined, null, true, false, 4n, { k: 1 }, [3], 9];
  for (const v of values) {
    d.turn(0.5, 1.5);
    d.a = v;
    let sum, mixed;
    try { sum = show(d.total()); } catch (e) { sum = e.constructor.name; }
    try { mixed = show(d.a * 2); } catch (e) { mixed = e.constructor.name; }
    out(`${show(d.a)} ${typeof d.a} ${sum} ${mixed} ${d.equalsA(v)} ${JSON.stringify(d, (k, x) => typeof x === "bigint" ? `${x}n` : x)}`);
    d.spin(1);
    out(`${show(d.a)} ${typeof d.a} ${d.equalsA(v)}`);
  }
  d.count = "seven";
  d.turn(1, 1);
  out(`${d.count} ${typeof d.count}`);
}
export function compoundWrites(out) {
  const d = new Dial(1, 2, 0);
  for (const v of [3, "4", "z", undefined, null, true, -0, NaN, 2n]) {
    d.turn(0.5, -0.5);
    let r;
    try { d.grow(v); r = `${show(d.a)} ${show(d.b)} ${d.count}`; } catch (e) { r = `${e.constructor.name} ${show(d.a)} ${show(d.b)}`; }
    out(r);
  }
  d.turn(1, 1);
  d.a = "s";
  d.grow(1);
  out(`${show(d.a)} ${show(d.b)}`);
}
// Constructor-only numeric writes, and transitions: a number read as dyn (its box kept), then a new number, then a
// non-number, then numbers again.
export class Fixed {
  w;
  h;
  constructor(w, h) { this.w = Math.abs(w); this.h = Math.abs(h); }
  area() { return this.w * this.h; }
  setW(v) { this.w = Math.round(v * 2) / 2; return this; }
}
export function transitions(out) {
  const f = new Fixed(-2, 3);
  const k = "w";
  out(`${f.area()} ${JSON.stringify(f)} ${typeof f[k]} ${f[k] === 2}`);
  f.setW(4.1);
  out(`${f[k]} ${JSON.stringify(f)} ${f.area()} ${f[k] === 2}`);
  const before = f[k];
  f.setW(5.2);
  out(`${before} ${f[k]} ${before === f[k]} ${f.area()}`);
  f[k] = "6";
  out(`${f.area()} ${typeof f.w} ${JSON.stringify(f)}`);
  f.setW(7);
  out(`${f.area()} ${typeof f.w} ${f[k]} ${JSON.stringify(f)}`);
  f[k] = undefined;
  f.setW(1);
  f[k] = null;
  out(`${f.area()} ${String(f.w)}`);
}
export function valueOfCalls(out) {
  let calls = 0;
  const odd = { valueOf() { calls++; return 3; } };
  const d = new Dial(odd, 2, 0);
  out(`${d.total()} ${d.scaled(2)} ${d.a === odd} ${calls}`);
  d.turn(5, odd);
  out(`${d.total()} ${calls} ${d.differsB(odd)} ${calls}`);
  d.turn(1, 1);
  d.grow(odd);
  out(`${d.a} ${d.b} ${calls}`);
  d.count = odd;
  d.turn(1, 1);
  out(`${d.count} ${typeof d.count} ${calls}`);
}
