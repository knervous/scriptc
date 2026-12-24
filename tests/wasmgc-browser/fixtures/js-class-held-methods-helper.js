// @ts-nocheck
// `this.step()` in classes whose methods code may replace: on one instance, on a prototype object by each route, and not
// at all. The call runs whatever a property lookup finds, and the declared method while nothing changed.
class Runner {
  constructor() { this.log = []; }
  step() { this.log.push("step"); }
  run() { this.step(); return this.log.join(" "); }
}
class Fast extends Runner {
  step() { this.log.push("fast"); }
}
class Slow extends Runner {}
class Lone {
  constructor() { this.n = 0; }
  tick() { this.n++; }
  run() { this.tick(); return this.n; }
}
const protoOf = (x) => Object.getPrototypeOf(x);
const all = (list) => list.map((r) => { r.log = []; return r.run(); }).join(" | ");
export function run(log) {
  const r = new Runner(), f = new Fast(), s = new Slow(), lone = new Lone();
  const list = [r, f, s];
  for (let i = 0; i < 20; i++) { for (const x of list) x.run(); lone.run(); }
  log(`declared: ${all(list)} | ${lone.run()}`);

  // On one instance: its own property, then an own property that is no function, then none.
  r.step = function () { this.log.push("own"); };
  log(`own: ${all(list)}`);
  r.step = undefined;
  let error = "none";
  try { r.run(); } catch (e) { error = e.constructor.name; }
  log(`own undefined: ${error}`);
  delete r.step;
  log(`own deleted: ${all(list)}`);

  // On the prototype objects: several members at once, below the declaring class, and by a write.
  Object.assign(protoOf(s), { step() { this.log.push("assigned"); } });
  log(`assigned below: ${all(list)}`);
  protoOf(r).step = function () { this.log.push("written"); };
  log(`written: ${all(list)}`);
  delete protoOf(s).step;
  log(`deleted below: ${all(list)}`);
  log(`lone: ${lone.run()}`);
}
