// @ts-nocheck
// esbuild 0.27.0, 0.28.1 (format esm, platform node, target es2020) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __defProp = Object.defineProperty;
var __getProtoOf = Object.getPrototypeOf;
var __reflectGet = Reflect.get;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
var __superGet = (cls, obj, key) => __reflectGet(__getProtoOf(cls), key, obj);
class Base {
  static greet() {
    return "base greet";
  }
  static who() {
    return "base who " + this.name;
  }
  get kind() {
    return "base";
  }
}
const _Child = class _Child extends Base {
  get kind() {
    return "child of " + super.kind;
  }
  static who() {
    return super.who() + " via child";
  }
};
__publicField(_Child, "hello", __superGet(_Child, _Child, "greet").call(this));
_Child.block = __superGet(_Child, _Child, "greet").call(this);
let Child = _Child;
console.log(Child.hello, Child.block, new Child().kind, Child.who());
const Mixed = (B) => {
  var _a;
  return _a = class extends B {
  }, __publicField(_a, "tag", __superGet(_a, _a, "greet").call(this) + "!"), _a;
};
console.log(Mixed(Child).tag, Mixed(Base).tag);
