// @ts-nocheck
// Two classes whose prototype views the program builds; it redefines a member of one of them. Instances of that class run
// the new function, and the other class's members keep running their own bodies (the redefined-members guard,
// frontend/lowering/redefined-members.ts). On native builds a change to one marked member advances the runtime's epoch,
// and each guarded member asks its view once when the epoch has moved: the other class's members then stay on their own
// path (tests/harness/redefined-members-epoch.test.ts counts the questions).
class Meter {
  constructor(n) { this.n = n; }
  twice() { return this.n * 2; }
  get current() { return this.n; }
}
class Gauge {
  constructor(n) { this.n = n; }
  plus(k) { return this.n + k; }
  get level() { return this.n * 10; }
}
console.log(Object.getOwnPropertyNames(Meter.prototype).join(","), Object.getOwnPropertyNames(Gauge.prototype).join(","));
const m = new Meter(3), g = new Gauge(4);
console.log("before", m.twice(), m.current, g.plus(1), g.level);
function wrap(target, key, kind, around) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  descriptor[kind] = around(descriptor[kind]);
  Object.defineProperty(target, key, descriptor);
}
wrap(Meter.prototype, "twice", "value", (f) => function () { return f.call(this) + 100; });
let sum = 0;
for (let i = 0; i < 2000; i++) sum += g.plus(i) + g.level;
console.log("after", m.twice(), m.current, sum);
// A second redefinition, of the other class: its member asks again and runs the new function.
wrap(Gauge.prototype, "plus", "value", (f) => function (k) { return f.call(this, k) * -1; });
console.log("again", m.twice(), g.plus(1), g.level, new Gauge(7).plus(2));
