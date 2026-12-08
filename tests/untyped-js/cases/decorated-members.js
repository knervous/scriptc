// @ts-nocheck
// Decorators compiled to calls on the class's prototype: a method or an accessor replaced after the class is defined.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i = decorators.length - 1, decorator; i >= 0; i--)
    if (decorator = decorators[i])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};
function memoize(_target, key, descriptor) {
  let fnKey = null, fn = null;
  if (typeof descriptor.value === "function") { fnKey = "value"; fn = descriptor.value; }
  else if (typeof descriptor.get === "function") { fnKey = "get"; fn = descriptor.get; }
  if (!fn) throw new Error("not supported");
  const memoizeKey = `$memoize$${key}`;
  descriptor[fnKey] = function (...args) {
    if (!this.hasOwnProperty(memoizeKey)) {
      Object.defineProperty(this, memoizeKey, { configurable: false, enumerable: false, writable: false, value: fn.apply(this, args) });
    }
    return this[memoizeKey];
  };
}
let made = 0;
class Factory {
  constructor(el) { this.el = el; }
  get onMove() { made++; return { of: this.el }; }
  compute() { made++; return "c" + this.el; }
  plain() { return this.onMove.of + this.compute(); }
}
__decorateClass([memoize], Factory.prototype, "onMove", 1);
__decorateClass([memoize], Factory.prototype, "compute", 1);
class Sub extends Factory { get onMove() { return { sub: super.onMove }; } }
const f = new Factory("x"), g = new Factory("y"), s = new Sub("z");
console.log(f.onMove === f.onMove, f.onMove.of, g.onMove.of, made);
console.log(f.compute(), f.compute(), f.plain(), g.plain(), made);
console.log(s.onMove.sub.of, s.onMove.sub === s.onMove.sub, made, Object.keys(f).join());
// A static member's decorators take the class itself.
class Device {
  static isTouch() { made++; return made > 0; }
  static get kind() { made++; return "k" + made; }
  ask() { return Device.isTouch(); }
}
__decorateClass([memoize], Device, "isTouch", 1);
__decorateClass([memoize], Device, "kind", 1);
const before = made;
console.log(Device.isTouch(), new Device().ask(), Device.kind === Device.kind, made - before);
// The same on a class expression that names itself, as a bundler writes one.
const _Pad = class _Pad extends Device {
  static width() { made++; return 40 + made; }
  grow() { return _Pad.width() === _Pad.width(); }
};
_Pad.scale = 2;
__decorateClass([memoize], _Pad, "width", 1);
let Pad = _Pad;
const start = made;
console.log(new Pad().grow(), Pad.width() === _Pad.width(), Pad.scale, made - start);
