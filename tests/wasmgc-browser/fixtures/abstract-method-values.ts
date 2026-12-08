// A method read as a value from an abstract class runs the receiver's own implementation.
abstract class Shape {
  readonly size: number;
  constructor(size: number) { this.size = size; }
  abstract area(scale: number): number;
}
class Square extends Shape { area(scale: number): number { return this.size * this.size * scale; } }
class Line extends Shape { area(): number { return this.size; } }

const shapes: Shape[] = [new Square(3), new Line(5)];
console.log(shapes.map((s) => { const area = s.area; return area.call(s, 2); }).join());
