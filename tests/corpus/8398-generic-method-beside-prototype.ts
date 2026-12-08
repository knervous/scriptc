// A generic class's method called through an untyped value, in a program that also reads a method of that name off
// another class's prototype.
class Plain { dispose(): string { return "plain"; } }
class Box<T> {
  value: T;
  constructor(value: T) { this.value = value; }
  dispose(): string { return `box ${String(this.value)}`; }
}
class Deep extends Box<string> { constructor() { super("deep"); } }
const original = Plain.prototype.dispose;
console.log(typeof original);
const held: any[] = [new Plain(), new Box(1), new Box("two"), new Deep()];
for (const one of held) console.log(one.dispose(), typeof one.dispose, typeof one["disp" + "ose"]);
const read = held[2].dispose;
console.log(read.call(held[2]), read === held[2].dispose);
