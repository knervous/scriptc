// @ts-nocheck
export class Vec {
  constructor(x) {
    this.raw = [0];
    this.x = x;
  }
}
export class Neg extends Vec {
  get x() {
    return -this.raw[0];
  }
  set x(v) {
    this.raw[0] = v;
  }
}
const read = (o, k) => o[k];
export function run(log) {
  const n = new Neg(7);
  log(`constructed ${n.x} ${n.raw[0]} ${read(n, "x")}`);
  n.x = 3;
  log(`written ${n.x} ${n.raw[0]} ${read(n, "x")}`);
  log(`own ${Object.keys(n).join(",")} ${Object.prototype.hasOwnProperty.call(n, "x")} ${"x" in n}`);
  const v = new Vec(5);
  log(`base ${v.x} ${read(v, "x")} ${Object.keys(v).join(",")}`);
}
