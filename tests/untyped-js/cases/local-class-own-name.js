// @ts-nocheck
// A named class expression inside a function reads its own name in its members and static elements (esbuild's es2016
// `super.m()` in a lowered async method reads `__superGet(_this.prototype, this, "m")` through it): each evaluation's
// name is that evaluation's class, bound before the static elements run, and its bare prototype is the class's own.
class Loader { constructor() { this.base = 10; } load(n) { return this.base + n; } get kind() { return "loader"; } }
function make(tag) {
  return class Named extends Loader {
    static label = tag + ":" + typeof Named;
    static { this.seen = Named === this; }
    load(n) { return Reflect.get(Object.getPrototypeOf(Named.prototype), "load", this).call(this, n) * 2; }
    own() { return (Object.getPrototypeOf(this) === Named.prototype ? tag : "other") + "/" + Named.label + "/" + Named.seen; }
    get kind() { return tag + " of " + Reflect.get(Object.getPrototypeOf(Named.prototype), "kind", this); }
  };
}
const A = make("a"), B = make("b");
const a = new A(), b = new B();
console.log(a.load(1), b.load(2), a.own(), b.own(), a.kind, b.kind, A === B);
function each() {
  const made = [];
  for (const tag of ["x", "y"]) made.push(new (class Each { name() { return tag + typeof Each + (Object.getPrototypeOf(this) === Each.prototype); } })());
  return made;
}
const [x, y] = each();
console.log(x.name(), y.name(), Object.getPrototypeOf(x) === Object.getPrototypeOf(y));
