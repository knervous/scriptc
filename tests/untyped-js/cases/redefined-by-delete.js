// @ts-nocheck
// A class member redefined on its prototype after the program built the prototype's view: instances run the new function
// (the redefined-members guard, frontend/lowering/redefined-members.ts). A replacement answers the type the member does. On native builds the guard asks the view only once
// the runtime saw a member of a marked view change, so each way of changing one must advance the runtime's epoch: this program changes
// one only by a delete and a new definition, the first change it makes.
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
const other = [{}][0];
Object.defineProperty(other, "x", { value: 1 });
// Through an untyped reference by a computed key, the runtime's delete and write.
function remove(target, key) { delete target[key]; }
function assign(target, key, value) { target[key] = value; }
remove(P, ["label"][0]);
assign(P, ["label"][0], function () { return "relabeled " + this.n; });
console.log("after", m.current, m.twice(), m.label());
const n = new Meter(5);
console.log("new", n.current, n.twice(), n.label());
