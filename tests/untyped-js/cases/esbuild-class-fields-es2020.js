// @ts-nocheck
// esbuild 0.27.0, 0.28.1 (format esm, platform node, target es2020) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
var __publicField = (obj, key2, value) => __defNormalProp(obj, typeof key2 !== "symbol" ? key2 + "" : key2, value);
var _a, _b;
let counter = 0;
const key = "computed1";
class Base {
  set shadow(v) {
    console.log("base setter called", v);
  }
  get shadow() {
    return "base getter";
  }
}
const _Item = class _Item extends (_b = Base, _a = key, _b) {
  constructor() {
    super(...arguments);
    __publicField(this, "id", ++counter);
    __publicField(this, "label", `item ${this.id}`);
    __publicField(this, _a, "c");
    __publicField(this, "shadow", "own field");
  }
};
__publicField(_Item, "count", counter);
_Item.ready = true;
__publicField(_Item, 42, "numeric");
let Item = _Item;
const a = new Item(), b = new Item();
console.log(a.id, a.label, a.computed1, b.label, Object.keys(a).join(","), Item.count, Item.ready, Item[42]);
console.log(a.shadow, Object.getOwnPropertyDescriptor(a, "shadow").writable, "shadow" in Base.prototype);
