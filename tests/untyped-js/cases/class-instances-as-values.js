// An instance is an untyped value of its own class, however it was typed where it became one.
class A { constructor() { this.n = 1; } who() { return "A" + this.n; } get label() { return "a"; } }
class B extends A { who() { return "B" + super.who(); } get label() { return "b"; } }
class C extends B { constructor() { super(); this.c = 3; } who() { return "C" + this.c; } }
class D extends A { extra() { return "d"; } }
class Holder {
  constructor(a) { this.a = a; this.list = [a]; }
  first() { return this.list[0]; }
  self() { return this; }
  make() { return new C(); }
}
const id = (x) => x;
for (const a of [new A(), new B(), new C(), new D()]) {
  const h = new Holder(a);
  console.log(a.who(), a.label, id(a).who(), h.a.who(), h.first().who(), h.first() === a, id(h).self().a === a);
  console.log(a instanceof B, id(a) instanceof A, a.constructor.name, Object.keys(a).join(), "extra" in a, JSON.stringify(a));
}
const m = new Map([[id(new C()), 1]]);
console.log([...m.keys()][0].who(), id(new Holder(1)).make().who());

// `this` in a base class method is the subclass's instance.
class Base {
  dispose() { return this.run(); }
  run() { return "base"; }
  static make() { return new this(); }
  asBase() { return this; }
}
class Sub extends Base { run() { return "sub"; } }
class Below extends Sub { run() { return "below " + super.run(); } }
console.log(id(new Sub()).dispose(), Sub.make().run(), id(Sub.make().asBase()).run(), id(new Below().asBase()).dispose());

// A replaced prototype: the instance answers by the new one.
const changed = id(new Sub());
Object.setPrototypeOf(changed, Base.prototype);
console.log(changed instanceof Sub, changed instanceof Base, changed.run(), changed.dispose());
