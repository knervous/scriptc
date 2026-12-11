// @ts-nocheck
export class C {
  constructor() {
    this.v = 1;
  }
  m() {
    return this.v + 1;
  }
}
export class D extends C {}
const protoOf = (x) => Object.getPrototypeOf(x);
export function run(log) {
  const c = new C(), d = new D();
  log(`instance ${Object.getPrototypeOf(c) === C.prototype} ${Object.getPrototypeOf(d) === D.prototype} ${Object.getPrototypeOf(d) === C.prototype}`);
  log(`chain ${Object.getPrototypeOf(D.prototype) === C.prototype} ${Object.getPrototypeOf(Object.getPrototypeOf(d)) === C.prototype}`);
  log(`untyped ${protoOf(c) === C.prototype} ${protoOf(d) === D.prototype} ${protoOf({}) === Object.prototype}`);
  log(`via constructor ${protoOf(c) === c.constructor.prototype} ${protoOf(c).m === C.prototype.m} ${protoOf(d).m.call(d)}`);
}
