// @ts-nocheck
export class Point {
  get x() {
    return this._x;
  }
  set x(v) {
    this._x = v;
  }
}
export class Counter {
  constructor() {
    this.n = 1;
  }
  reset() {
    this.count = 0;
    this.tag = "c";
  }
  bump() {
    this.count++;
    return this.count;
  }
}
export class Base {
  constructor(x) {
    this.x = x;
  }
}
export class Neg extends Base {
  get x() {
    return -this._x;
  }
  set x(v) {
    this._x = v;
  }
}
const read = (o, k) => o[k];
export function run(log) {
  const p = new Point();
  log(`before ${p.x} ${"_x" in p} [${Object.keys(p).join(",")}]`);
  p.x = 5;
  log(`setter ${p.x} ${p._x} ${read(p, "_x")} [${Object.keys(p).join(",")}] ${Object.prototype.hasOwnProperty.call(p, "_x")} ${JSON.stringify(p)}`);
  delete p._x;
  log(`deleted ${p.x} ${"_x" in p} [${Object.keys(p).join(",")}]`);
  const c = new Counter();
  c.reset();
  c.bump();
  log(`method ${c.count} ${c.tag} [${Object.keys(c).join(",")}] ${JSON.stringify(c)}`);
  const g = new Neg(7);
  g.x = g.x - 1;
  log(`subclass ${g.x} ${g._x} [${Object.keys(g).join(",")}]`);
}
