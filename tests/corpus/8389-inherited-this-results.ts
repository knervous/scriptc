// A method that answers `this` is called on a subclass: the result is the subclass where it is used as one.
class Shape {
  turns = 0;
  turn(by: number): this { this.turns += by; return this; }
  inferred() { this.turns++; return this; }
  twice(): this { return this.turn(1).turn(1); }
  copy(): this { return new Shape() as this; }
  again(): this { const c = this.fresh(); c.turns = this.turns; return c as this; }
  fresh(): Shape { return new Shape(); }
  count(): number { return this.turns; }
  get next(): number { return this.turns + 1; }
}
class Plane extends Shape {
  width = 5;
  override fresh(): Shape { return new Plane(); }
}
class Wide extends Plane {
  depth = 7;
  override turn(by: number): this { this.depth += by; return super.turn(by); }
  override fresh(): Shape { return new Wide(); }
}
const plane: Plane = new Plane().turn(2).turn(3);
console.log(plane.width, plane.turns, new Plane().inferred().width, new Plane().twice().width);
const list: Plane[] = [];
list.push(new Plane().turn(1), new Wide().turn(4));
const maybe: Plane | null = new Wide().turn(1);
console.log(list.map((p) => p.turns).join(), maybe?.width, new Wide().turn(2).depth, new Wide().twice().depth);
const again: Wide = new Wide().turn(3).again();
console.log(again.depth, again.turns, again instanceof Wide);
function turned<T extends Shape>(shape: T): T { return shape.turn(9); }
console.log(turned(new Plane()).width, turned(new Wide()).turns);
// A lying `as this` is fine while nothing reads the subclass.
new Plane().copy();
console.log(new Plane().copy().count(), new Plane().turn(3).turns, new Plane().turn(3).next);
