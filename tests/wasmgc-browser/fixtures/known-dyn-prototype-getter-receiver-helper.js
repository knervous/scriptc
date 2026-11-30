// A getter defined on a class's prototype after instances exist, read on an instance: `this` is the instance.
export class Probe { constructor(v) { Object.defineProperty(this, "uid", { value: v, enumerable: true }); this.v = v; } }
export function run() {
  const p = new Probe(4);
  Object.defineProperty(Probe.prototype, "twice", { configurable: true, get() { return this.v * 2; } });
  return `${p.twice} ${new Probe(5).twice}`;
}
