// JavaScript classes with constructor-assigned fields, one extending another and one extending Error; instances are
// made here and tested with instanceof against each class, from here and from typed code.
export class Shape { constructor(sides) { this.sides = sides; } }
export class Square extends Shape { constructor(size) { super(4); this.size = size; } }
export class Crumb extends Error { constructor(where) { super("lost at " + where); this.where = where; } }
export class Bare {}
export const samples = () => [new Shape(3), new Square(2), new Crumb("gate"), new Bare(), { sides: 4 }, null, 7, "Shape"];
export function table(values) {
  return values.map((v) => [v instanceof Shape, v instanceof Square, v instanceof Crumb, v instanceof Error, v instanceof Bare]
    .map((b) => (b ? "1" : "0")).join("")).join(" ");
}
