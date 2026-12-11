// @ts-nocheck
// `instanceof` against a constructor function (the ES5 class idiom: test262's own Test262Error, older libraries): the
// left side's prototype chain is searched for the function's `prototype`, for an object `new` made, for one made by
// calling the function as a constructor from inside itself, and for unrelated values.
function Test262Error(message) {
  if (!(this instanceof Test262Error)) return new Test262Error(message);
  this.message = message || "";
}
Test262Error.prototype.toString = function () { return "Test262Error: " + this.message; };
function Other() {}
function Derived() { Test262Error.call(this, "derived"); }
Derived.prototype = Object.create(Test262Error.prototype);
const a = new Test262Error("x"), b = Test262Error("y"), d = new Derived();
console.log(a instanceof Test262Error, b instanceof Test262Error, String(a), String(b), Object.getPrototypeOf(a) === Test262Error.prototype);
console.log(a instanceof Other, {} instanceof Test262Error, [] instanceof Object, d instanceof Test262Error, d instanceof Derived, String(d));
try { throw new Test262Error("thrown"); } catch (e) { console.log(e instanceof Test262Error, e instanceof Error, String(e)); }
