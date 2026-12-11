// esbuild names a class expression that refers to itself and then aliases it:
// `var _Entity = class _Entity {…}; …; var Entity = _Entity;` (@dnd-kit/abstract). A subclass of the alias, written
// as esbuild writes a decorated one or as a plain class, extends that class.
var _Base = class _Base {
  constructor(v) {
    this.v = v;
  }
  static make(v) {
    return new _Base(v);
  }
  get double() {
    return this.v * 2;
  }
};
_Base.made = "base";
var Base = _Base;
var _a;
var Derived = class extends (_a = Base, _a) {
  get triple() {
    return this.v * 3;
  }
};
class Plain extends Base {
  get half() {
    return this.v / 2;
  }
}
const d = new Derived(4), p = new Plain(5);
console.log(d.double, d.triple, d instanceof Base, d instanceof Derived);
console.log(p.double, p.half, p instanceof _Base, Base.make(2).double, Base === _Base, Derived.made);
