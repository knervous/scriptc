// A virtual call through a class that inherits the method: the only call of the inherited body.
class Shape {
  turns = 0;
  turn(by: number): void { this.turns += by; }
}
class Plane extends Shape { width = 5; }
class Wide extends Plane {
  depth = 7;
  override turn(by: number): void { this.depth += by; }
}
function go(plane: Plane): void { plane.turn(1); }
const plane = new Plane(), wide = new Wide();
go(plane);
go(wide);
console.log(plane.turns, wide.turns, wide.depth);
