// @ts-nocheck
export class C {
  m() {
    return 1;
  }
}
export class D extends C {}
const ipo = (a, b) => a.isPrototypeOf(b);
export function run(log) {
  const c = new C(), d = new D();
  log(`isPrototypeOf ${C.prototype.isPrototypeOf(c)} ${C.prototype.isPrototypeOf(d)} ${D.prototype.isPrototypeOf(c)}`);
  log(`untyped ${ipo(C.prototype, d)} ${ipo(D.prototype, d)} ${ipo(Object.prototype, d)} ${ipo(D.prototype, c)} ${ipo(c, d)}`);
  log(`plain ${Object.prototype.isPrototypeOf.call(C.prototype, D.prototype)} ${Object.prototype.isPrototypeOf(c)} ${ipo(Array.prototype, [])} ${ipo(C.prototype, {})}`);
  log(`primitive ${ipo(Object.prototype, 5)} ${ipo(C.prototype, null)}`);
  try {
    ipo(null, c);
    log("null receiver ran");
  } catch (e) {
    log(`null receiver ${e instanceof TypeError}`);
  }
}
