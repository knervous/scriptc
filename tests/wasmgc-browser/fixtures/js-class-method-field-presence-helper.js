// @ts-nocheck
export class Counter {
  constructor() {
    this.n = 1;
  }
  reset() {
    this.count = 0;
  }
}
export class Timed extends Counter {
  start() {
    this.at = 5;
  }
}
export function run(log) {
  const c = new Counter();
  log(`fresh [${Object.keys(c).join(",")}] ${"count" in c} ${Object.prototype.hasOwnProperty.call(c, "count")} ${c.count}`);
  c.reset();
  log(`after [${Object.keys(c).join(",")}] ${"count" in c} ${c.count}`);
  log(`json ${JSON.stringify(c)}`);
  const t = new Timed();
  t.start();
  log(`sub [${Object.keys(t).join(",")}] ${"count" in t} ${"at" in t}`);
  t.reset();
  log(`sub reset [${Object.keys(t).join(",")}]`);
  const loose = (o, k, v) => { o[k] = v; };
  const d = new Counter();
  loose(d, "count", 5);
  log(`written [${Object.keys(d).join(",")}] ${"count" in d} ${d.count}`);
  const e = new Counter();
  Object.defineProperty(e, "count", { value: 7, writable: true, enumerable: true, configurable: true });
  log(`defined [${Object.keys(e).join(",")}] ${e.count}`);
}
