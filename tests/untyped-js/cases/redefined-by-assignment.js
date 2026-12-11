// @ts-nocheck
// A class member redefined on its prototype after the program built the prototype's view: instances run the new function
// (the redefined-members guard, frontend/lowering/redefined-members.ts). A replacement answers the type the member does. On native builds the guard asks the view only once
// the runtime saw a member of a marked view change, so each way of changing one must advance the runtime's epoch: this program changes
// one only by assignment over a method, the first change it makes.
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
// A definition elsewhere makes the program one that defines properties (the guard's census).
const other = [{}][0];
Object.defineProperty(other, "x", { value: 1 });
// Through an untyped reference by a computed key, the runtime's write (a write the compiler sees by name on the prototype
// makes the method one whose calls consult the prototype, which needs no guard).
function assign(target, key, value) { target[key] = value; }
assign(P, ["twice"][0], function () { return this.n * 7 + other.x; });
console.log("after", m.current, m.twice(), m.label());
const n = new Meter(5);
console.log("new", n.current, n.twice(), n.label());
