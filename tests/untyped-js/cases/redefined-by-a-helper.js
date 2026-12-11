// @ts-nocheck
// A class member redefined on its prototype after the program built the prototype's view: instances run the new function
// (the redefined-members guard, frontend/lowering/redefined-members.ts). A replacement answers the type the member does. On native builds the guard asks the view only once
// the runtime saw a member of a marked view change, so each way of changing one must advance the runtime's epoch: this program changes
// one only by a function given the prototype (as a decorator helper), the first change it makes.
class Meter {
  constructor(n) { this.n = n; }
  get current() { return this.n; }
  twice() { return this.n * 2; }
  label() { return "meter " + this.n; }
}
const P = Meter.prototype;
console.log(Object.getOwnPropertyNames(P).join(","));
const m = new Meter(3);
console.log("before", m.current, m.twice(), m.label());
function wrap(target, key, kind, around) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  descriptor[kind] = around(descriptor[kind]);
  Object.defineProperty(target, key, descriptor);
}
wrap(Meter.prototype, "twice", "value", (f) => function () { return f.call(this) + 2000; });
wrap(Meter.prototype, "current", "get", (g) => function () { return g.call(this) + 1000; });
console.log("after", m.current, m.twice(), m.label());
const n = new Meter(5);
console.log("new", n.current, n.twice(), n.label());
