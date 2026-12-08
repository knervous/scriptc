// Fields, accessors and methods of a subclass, read and written through a variable or a field `instanceof` narrowed to it.
class Shape {
  name: string;
  constructor(name: string) { this.name = name; }
}
class Box extends Shape {
  size = 1;
  private depthValue = 2;
  get depth(): number { return this.depthValue; }
  set depth(value: number) { this.depthValue = value * 2; }
  volume(): number { return this.size * this.size * this.depthValue; }
}
class Crate extends Box {
  readonly inner: Shape;
  constructor(name: string, inner: Shape) { super(name); this.inner = inner; }
}

function describe(shape: Shape): string {
  let text = shape.name;
  if (shape instanceof Box) {
    shape.size += 2;
    shape.depth = shape.size;
    shape.size++;
    text += " size=" + shape.size + " depth=" + shape.depth + " volume=" + shape.volume();
  }
  if (shape instanceof Crate && shape.inner instanceof Box) text += " inner=" + shape.inner.size + "," + shape.inner.depth;
  return text;
}

const shapes: Shape[] = [new Shape("plain"), new Box("box"), new Crate("crate", new Box("inside")), new Crate("shell", new Shape("plain"))];
for (const shape of shapes) console.log(describe(shape));
let total = 0;
for (const shape of shapes) {
  if (!(shape instanceof Box)) continue;
  total += shape.size * 10 + shape.depth;
}
console.log(total);
