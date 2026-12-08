// Under `useDefineForClassFields: false` a field declared again without an initializer emits nothing, so the
// inherited value stays. Node's own type stripping would define it again as undefined: the output is recorded.
class Shape { area(): number { return 0; } }
class Square extends Shape {
  side: number;
  constructor(side: number) { super(); this.side = side; }
  override area(): number { return this.side * this.side; }
}

class Holder {
  readonly shape: Shape;
  label: string;
  count = 1;
  constructor(shape: Shape, label: string) { this.shape = shape; this.label = label; }
}
class SquareHolder extends Holder {
  override readonly shape!: Square;
  override label!: string;
  override count = 2;
  constructor(side: number) { super(new Square(side), "square"); }
  describe(): string { return `${this.label} ${this.shape.side} ${this.shape.area()} ${this.count}`; }
}
class Third extends SquareHolder {
  override readonly shape!: Square;
  side(): number { return this.shape.side; }
}

class Failure extends Error {
  override message!: string;
  constructor(text: string) { super(text); }
}

const held = new SquareHolder(3);
console.log(held.describe());
const asBase: Holder = held;
console.log(asBase.shape.area(), asBase.label, asBase.shape === held.shape);
console.log(new Third(5).side());
console.log(new Failure("kept").message);
