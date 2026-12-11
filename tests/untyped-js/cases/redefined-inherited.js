// @ts-nocheck
// A member a subclass inherits, defined on the subclass's prototype after the program built its view: the subclass's
// instances (and a `super` call from below it) run the new function; the base class's instances keep the base's member
// (the redefined-members guard asks the views of the subclasses that inherit a member, frontend/lowering/
// redefined-members.ts; on native builds a member added to a marked view advances the runtime's epoch).
class Shape {
  constructor(n) { this.n = n; }
  area() { return this.n; }
  name() { return "shape"; }
  get size() { return this.n + 0.5; }
}
class Square extends Shape {
  side() { return this.n; }
}
class Tile extends Square {
  area() { return super.area() + 1000; }
}
console.log(Object.getOwnPropertyNames(Tile.prototype).join(","), Object.getOwnPropertyNames(Square.prototype).join(","));
const s = new Shape(1), q = new Square(2), t = new Tile(3);
console.log("before", s.area(), q.area(), t.area(), q.name(), q.size);
Object.defineProperty(Square.prototype, "area", { value: function () { return this.n * 10; }, writable: true, configurable: true });
console.log("after", s.area(), q.area(), t.area(), t.name(), s.area());
Square.prototype.name = function () { return "square " + Shape.prototype.name.call(this); };
console.log("named", s.name(), q.name(), t.name(), s.name());
Object.defineProperty(Square.prototype, "size", { get() { return -this.n; }, configurable: true });
console.log("sized", s.size, q.size, t.size);
delete Square.prototype.area;
console.log("deleted", s.area(), q.area(), t.area());
