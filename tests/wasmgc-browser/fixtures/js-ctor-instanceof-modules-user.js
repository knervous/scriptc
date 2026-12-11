// instanceof against another module's constructor functions, by a namespace member and by a named import.
import * as lib from "./js-ctor-instanceof-modules-helper.js";
import { Sub, Solo } from "./js-ctor-instanceof-modules-helper.js";
function Local(n) { this.n = n; }
export function instances() {
  var a = new lib.Sub(1), b = new lib.Base(2), c = new lib.Solo(3), d = new Local(4), list = [a, b, c, d, { n: 5 }, null, 6];
  var out = [a instanceof lib.Sub, a instanceof lib.Base, b instanceof lib.Sub, c instanceof lib.Solo, a instanceof Sub, c instanceof Solo, d instanceof Local, a instanceof Local];
  out.push(list.filter(function (p) { return p instanceof lib.Sub; }).length, list.filter(function (p) { return p instanceof lib.Base; }).length,
    list.filter(function (p) { return p instanceof Object; }).length, a.hi(), a.constructor === lib.Sub);
  return out.join(" ");
}
