// @ts-nocheck
// Legacy code replacing a class's compiled members on its prototype: by computed key with `=` (a mixin loop, a name built
// at run time) and by a literal key's accessor definition. Instances, existing and new, run the replacements; other
// members run their own bodies; a member the replacement wraps is still reachable.
export class Gauge {
  constructor(v) { this.v = v; }
  read() { return "read " + this.v; }
  scale(n) { return this.v * n; }
  get size() { return 1; }
  set size(x) { this.v = x; }
  label() { return "gauge"; }
}
export class Dial extends Gauge {
  label() { return "dial " + super.label(); }
}
const originalRead = Gauge.prototype.read;
const patches = { read() { return "patched " + originalRead.call(this); }, scale(n) { return -n; } };
export function run(log) {
  const g = new Gauge(3), d = new Dial(4);
  log([g.read(), g.scale(2), g.size, d.label()].join(" | "));
  for (const name of Object.keys(patches)) Gauge.prototype[name] = patches[name];
  Gauge.prototype["lab" + "el"] = function () { return "relabelled"; };
  Object.defineProperty(Gauge.prototype, "size", { get() { return this.v * 100; }, set(x) { this.v = -x; }, configurable: true });
  d.size = 7;
  log([g.read(), g.scale(2), g.size, d.read(), d.v, d.size, d.label(), new Gauge(5).read()].join(" | "));
  log([Object.keys(Gauge.prototype).join(","), typeof Object.getOwnPropertyDescriptor(Gauge.prototype, "size").get].join(" | "));
}
