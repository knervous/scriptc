// @ts-nocheck
// `super` in the static members of a class whose statics live on the class object (written outside the body, as esbuild's
// `__publicField` does), and the class it extends read through reflection: a static method's `super.m()` calls the base's
// with the same `this`, `super.m` reads it, a static block's `super.m()` runs with the class, and
// `Reflect.get(Object.getPrototypeOf(C), "m", C)` (esbuild's `__superGet`) finds the base's static, which is then a
// property of the base.
const __publicField = (obj, key, value) => Object.defineProperty(obj, key, { enumerable: true, configurable: true, writable: true, value });
class Base {
  static greet() { return "base greet"; }
  static who() { return "base who " + this.name; }
}
const Child = class Child extends Base {
  static who() { return super.who() + " via child"; }
  static describe() { return typeof super.greet + " " + super.greet.name; }
  static { this.block = super.greet(); }
};
__publicField(Child, "hello", Reflect.get(Object.getPrototypeOf(Child), "greet", Child).call(Child));
class Grandchild extends Child { static who() { return super.who() + " via grandchild"; } }
console.log(Child.who(), Child.describe(), Child.block, Child.hello);
console.log(Grandchild.who(), typeof Reflect.get(Base, "greet", Base), Object.getOwnPropertyNames(Base).filter((n) => n !== "prototype").join());
const Mixed = (B) => { var _a; return _a = class extends B {}, _a.tag = Reflect.get(Object.getPrototypeOf(_a), "greet", _a).call(_a) + "!", _a; };
console.log(Mixed(Child).tag, Mixed(Base).tag);
