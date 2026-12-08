// A field of a union type, assigned after construction (`x!: T`): a read before that throws, a later one answers the value.
// @known-defect(engine, native, native-any): refused here; a native page program gives the field's slot an undefined arm
// @known-defect-expect: compile: definite assignment assertions on fields
interface Shape { readonly kind: string; area(): number }
class Square implements Shape {
  readonly kind = "square";
  side: number;
  constructor(side: number) { this.side = side; }
  area(): number { return this.side * this.side; }
}
class Holder {
  shape!: Shape;
  code!: string | number;
  measure(): string { return `${this.shape.kind} ${this.shape.area()} ${typeof this.code}`; }
}
const holder = new Holder();
try {
  console.log(holder.measure());
} catch (e) {
  console.log((e as Error).name);
}
holder.code = 1;
holder.shape = new Square(3);
console.log(holder.measure());
holder.code = "a";
holder.shape = { kind: "point", area: () => 0 };
console.log(holder.measure());
