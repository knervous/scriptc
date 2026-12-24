// @ts-nocheck
// Members called before, between and after changes of the prototype objects they are found on. Each compiled member keeps
// the runtime's prototype epoch at which it last found itself unreplaced, so every way a prototype object can change has
// to move that epoch: a definition, a write, an addition below the declaring class, a delete, and each of them again.
class Shape {
  constructor(n) { this.n = n; }
  area() { return this.n; }
  scale(k) { this.n *= k; return this; }
  get size() { return this.n + 0.5; }
  set size(v) { this.n = v; }
}
class Square extends Shape {
  name() { return "square" + this.area(); }
}
class Tile extends Square {
  area() { return super.area() + 1000; }
}
class Untouched {
  constructor() { this.count = 0; }
  bump() { this.count++; return this.count; }
}
const id = (x) => x;
const protoOf = (x) => Object.getPrototypeOf(x);
const state = (log, label, all) => {
  const parts = [];
  for (const s of all) parts.push(`${s.area()}/${id(s).area()}/${s.size}/${id(s).size}`);
  log(`${label}: ${parts.join(" ")}`);
};
export function run(log) {
  const shape = new Shape(1), square = new Square(2), tile = new Tile(3), other = new Untouched();
  const all = [shape, square, tile];
  // Hot before anything changes: each member has kept its epoch.
  let warm = 0;
  for (let i = 0; i < 50; i++) for (const s of all) warm += s.area() + s.scale(1).n + other.bump();
  log(`warm ${warm}`);
  state(log, "as declared", all);

  // A definition on the declaring class.
  const area = Object.getOwnPropertyDescriptor(Shape.prototype, "area");
  Object.defineProperty(Shape.prototype, "area", { ...area, value: function () { return -area.value.call(this); } });
  state(log, "defined", all);
  log(`name ${square.name()} ${tile.name()}`);

  // An addition to a subclass's prototype, which only its instances find.
  Object.defineProperty(protoOf(square), "area", { configurable: true, writable: true, value: function () { return 7; } });
  state(log, "added below", all);
  // Written over in place.
  const below = protoOf(square);
  below.area = function () { return 8 + this.n; };
  state(log, "written", all);
  // Deleted: the instances find the declaring class's again.
  log(`deleted ${delete below.area}`);
  state(log, "deleted", all);

  // The original defined back, then replaced once more: the epoch moves each time.
  Object.defineProperty(Shape.prototype, "area", area);
  state(log, "restored", all);
  Object.defineProperty(Shape.prototype, "area", { ...area, value: function () { return 5; } });
  state(log, "replaced again", all);
  Object.defineProperty(Shape.prototype, "area", area);

  // An accessor's getter, then its setter.
  const size = Object.getOwnPropertyDescriptor(Shape.prototype, "size");
  Object.defineProperty(Shape.prototype, "size", { ...size, get() { return size.get.call(this) * 2; } });
  state(log, "getter", all);
  Object.defineProperty(Shape.prototype, "size", { ...size, set(v) { size.set.call(this, v + 100); } });
  shape.size = 1;
  id(square).size = 2;
  state(log, "setter", all);

  // Two members, by keys built at run time.
  for (const key of ["sca" + "le", "ar" + "ea"])
    Object.defineProperty(Shape.prototype, key, { configurable: true, writable: true, value: function (k) {
      if (key === "area") return this.n + 0.25;
      this.n = k * 10;
      return this;
    } });
  log(`patched ${shape.scale(3).n} ${id(square).scale(4).n} ${shape.area()} ${square.name()}`);

  // A frozen prototype refuses a change, and its members keep answering.
  Object.freeze(Shape.prototype);
  let refused = "no";
  try { Object.defineProperty(Shape.prototype, "area", area); } catch (e) { refused = e.constructor.name; }
  log(`frozen ${refused} ${shape.area()}`);
  // A class nothing changed.
  log(`untouched ${other.bump()} ${id(other).bump()}`);
}
