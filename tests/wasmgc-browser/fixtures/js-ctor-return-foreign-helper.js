// A JavaScript constructor that may return another object: an earlier instance of its own class parked on an element
// (Tabster's DummyInputManagerCore: `if (instance) return instance`), or a plain object a registry hands back.
var Core = class {
  constructor(element, label, registry) {
    const el = element;
    const instance = el.__dummy;
    if (instance) return instance;
    if (registry && registry[label]) return registry[label];
    el.__dummy = this;
    this.label = label;
  }
  name() { return `core:${this.label}`; }
};
export function run(out) {
  const el = {};
  const a = new Core(el, "first");
  const b = new Core(el, "second");
  const plain = { label: "plain", name: () => "plain object" };
  const c = new Core({}, "x", { x: plain });
  const d = new Core({}, "fresh", { x: plain });
  out(`${a === b} ${b.name()} ${c === plain} ${c.name()} ${c instanceof Core} ${d.name()} ${d instanceof Core}`);
}
