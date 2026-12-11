// super in static fields, a static block and an accessor, lowered with the base held in a temporary. (esbuild calls a
// super method from a lowered static field with the module's `this`, so greet reads none.)
class Base {
  static greet() { return "base greet"; }
  static who() { return "base who " + this.name; }
  get kind() { return "base"; }
}
class Child extends Base {
  static hello = super.greet();
  static { this.block = super.greet(); }
  get kind() { return "child of " + super.kind; }
  static who() { return super.who() + " via child"; }
}
console.log(Child.hello, Child.block, new Child().kind, Child.who());
const Mixed = (B) => class extends B { static tag = super.greet() + "!"; };
console.log(Mixed(Child).tag, Mixed(Base).tag);
