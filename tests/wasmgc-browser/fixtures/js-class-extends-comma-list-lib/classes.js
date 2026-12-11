// esbuild's output for a decorated subclass: the base and the decorator lists are assigned in the extends clause.
import * as lib from "./base.js";
import { Base } from "./base.js";
function tag() { return "tag"; }
var _dec, _dec2, _a, _b;
export var Named = class extends (_a = lib.Base, _dec = [tag], _dec2 = [tag, tag], _a) {
  get tripled() { return this.value * 3; }
};
export var Inner = class _Inner extends (_b = Base, _b) {
  static make() { return new _Inner(5); }
};
let count = 0;
export var Counted = class extends (count++, Base) {};
export function report() {
  const n = new Named(2), i = Inner.make(), c = new Counted(7);
  return [typeof _dec, _dec.length, _dec2.length, _a === Base, n.doubled, n.tripled, n instanceof Base, Named.name,
    i.doubled, Inner.name, c.value, count, Object.getPrototypeOf(Counted) === Base].join(" ");
}
