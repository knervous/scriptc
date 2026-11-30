// Methods returning numbers, called through receivers nothing types in number contexts: a JSDoc-typed local taking
// the result, untyped arithmetic over results, a comparison with a number. The receivers are instances of classes
// whose method returns a number, of a class whose subclass overrides the method, of a class one of whose instances is
// given an own function of the method's name (with `withOwn`: js-number-calls-own-function), and plain objects; the
// receiver and the arguments have side effects, which run once each and in order.
const log = [];
function arg(v) { log.push(`a${v}`); return v; }
export class Square {
  constructor(side = 1) { this.side = side; }
  /** @returns {number} */
  area() { return this.side * this.side; }
  /** @returns {number} */
  scaled(k) { return this.side * k; }
}
export class Disc {
  constructor(r) { this.r = r; }
  /** @returns {number} */
  area() { return 3 * this.r * this.r; }
  /** @returns {number} */
  scaled(k) { return this.r * k + 0.5; }
}
export class Panel {
  constructor(w) { this.w = w; }
  /** @returns {number} */
  area() { return this.w * 2; }
  /** @returns {number} */
  scaled(k) { return this.w - k; }
}
export class Inset extends Panel {
  /** @returns {number} */
  area() { return this.w * 2 - 1; }
}
// A method whose number comes from calls of the same name (the outer call's answer must not be taken for an inner one's,
// nor the outer call made twice): `size` of a pair is its parts' sizes, a plain object's among them.
export class Unit {
  constructor(v) { this.v = v; }
  /** @returns {number} */
  size() { return this.v * 2; }
}
export class Pair {
  constructor(a, b) { this.a = a; this.b = b; }
  /** @returns {number} */
  size() { log.push("p"); return this.a.size() * 10 + this.b.size(); }
}
/** @param {Unit} u */
function sizeOf(u) { const s = u.size(); return s + 0.5; }
export class Badge {
  constructor(n) { this.n = n; }
  /** @returns {number} */
  area() { return this.n + 0.25; }
  /** @returns {number} */
  scaled(k) { return this.n * k * 3; }
}
/** @param {Square} s */
function total(s, t) { const a = s.scaled(1); return a + t.area() * 2; }
/** @param {Square} s */
function stretch(s, k) { return s.scaled(arg(k)) - s.scaled(k * 2); }
/** @param {Square} s */
function small(s) { return s.area() < 5; }
export function run(withOwn) {
  const shapes = [new Square(2), new Disc(1), new Panel(3), new Inset(4), new Badge(2), { area() { return 7; }, scaled(k) { return -k; } }, new Square(-0.5)];
  const sized = [new Unit(3), new Pair(new Unit(1), new Unit(2)), new Pair(new Pair(new Unit(4), { size() { log.push("o"); return 5; } }), new Unit(0.5)), { size() { return -1; } }];
  const out = [];
  const pass = (label) => {
    const t = [], st = [], sm = [];
    for (let i = 0; i < shapes.length; i++) {
      t.push(total(shapes[i], shapes[(i + 1) % shapes.length]));
      st.push(stretch(shapes[i], i + 0.5));
      sm.push(small(shapes[i]) ? 1 : 0);
    }
    const before = log.length, sz = [];
    for (let i = 0; i < sized.length; i++) sz.push(sizeOf(sized[i]));
    out.push(`${label} ${t.join(",")} | ${st.join(",")} | ${sm.join("")} | ${sz.join(",")} ${log.slice(before).join("")}`);
  };
  pass("start");
  let picks = 0;
  const pick = () => { picks++; log.push("r"); return shapes[picks % shapes.length]; };
  /** @type {number} */
  const viaPick = pick().scaled(arg(4)) + pick().area();
  out.push(`picked ${viaPick} ${picks} ${log.slice(-4).join("")}`);
  if (withOwn) { shapes[4].area = function () { return 100 + this.n; }; pass("own"); }
  shapes[0].side = 1.5; shapes[1].r = Infinity;
  pass("changed");
  out.push(`args ${log.length}`);
  return out.join("\n");
}
