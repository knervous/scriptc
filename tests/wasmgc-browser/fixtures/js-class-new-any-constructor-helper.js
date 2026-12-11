// @ts-nocheck
export class C {
  constructor(a) {
    this.a = a;
  }
  clone() {
    return new this.constructor(this.a + 10);
  }
}
export class D extends C {
  constructor(a) {
    super(a);
    this.d = true;
  }
}
const make = (o, v) => new o.constructor(v);
export function run(log) {
  const c = new C(1), d = new D(2);
  const c2 = make(c, 3), d2 = make(d, 4);
  log(`made ${c2.a} ${c2 instanceof C} ${c2 instanceof D} ${d2.a} ${d2.d} ${d2 instanceof D}`);
  log(`same ${c.constructor === c2.constructor} ${d.constructor === d2.constructor} ${c.constructor === d.constructor} ${make(c2, 5).a}`);
  const k = c.clone(), j = d.clone();
  log(`clone ${k.a} ${k instanceof C} ${j.a} ${j instanceof D}`);
}
