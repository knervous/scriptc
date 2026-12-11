// @ts-nocheck
// A member with a rest parameter, redefined on its prototype: the replacement gets the caller's arguments one by one, as
// JavaScript calls it, and answers the type the member does (the redefined-members guard spreads the rest parameter, frontend/lowering/redefined-members.ts).
class Tally {
  constructor(base) { this.base = base; }
  add(first, ...more) { return more.reduce((a, b) => a + b, this.base + first); }
  count(...all) { return all.length; }
}
console.log(Object.getOwnPropertyNames(Tally.prototype).join(","));
const t = new Tally(10);
console.log("before", t.add(1, 2, 3), t.count(), t.count(1, 2));
const original = Object.getOwnPropertyDescriptor(Tally.prototype, "add").value;
Object.defineProperty(Tally.prototype, "add", { value: function (...args) { return original.apply(this, args) * 1000 + args.length; },
  writable: true, configurable: true });
const count = Object.getOwnPropertyDescriptor(Tally.prototype, "count").value;
Object.defineProperty(Tally.prototype, "count", { value: function () { return arguments.length * 100 + count.apply(this, arguments); },
  writable: true, configurable: true });
console.log("after", t.add(1, 2, 3), t.add(5), t.count(), t.count(1, 2));
