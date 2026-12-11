// @known-defect(engine): engine dyn runs a TypeScript class method a program replaces on its prototype as compiled for direct calls (`new Pot().describe()` answers "pot 3"); seen before this change too
// A base's method called through its prototype (`Base.prototype.m.call(this, ...)`, ES5 style): where the program
// only reads methods so, every `x.m()` stays a direct call and the prototype call is one too, as `super.m()` is
// (frontend/lowering/lower-classes.ts collectVirtualJsMethods, lower-calls.ts lowerClassPrototypeMethodCall). A method
// the program replaces on a prototype is still read from it.
class Plant {
  sku: string;
  constructor(sku: string) { this.sku = sku; }
  label(): string { return "plant " + this.sku; }
  price(n: number): number { return n * 2; }
}
class Seedling extends Plant {
  label(): string { return Plant.prototype.label.call(this) + " (seedling)"; }
  price(n: number): number { return Plant.prototype.price.call(this, n) + 1; }
}
class Tray extends Seedling {
  label(): string { return Seedling.prototype.label.call(this) + " in a tray"; }
}
const read = Plant.prototype.label;
const items: Plant[] = [new Plant("a"), new Seedling("b"), new Tray("c")];
for (const p of items) console.log(p.label(), p.price(10), read.call(p));

class Pot {
  size = 3;
  describe(): string { return "pot " + this.size; }
}
class BigPot extends Pot {
  describe(): string { return Pot.prototype.describe.call(this) + "!"; }
}
Pot.prototype.describe = function (): string { return "replaced"; };
console.log(new Pot().describe(), new BigPot().describe());
