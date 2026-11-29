class Base {
  constructor() { this.v = 3; }
  sum() { return this.v; }
}
function TagMixin(base) {
  return class extends base {
    constructor() { super(...arguments); this.tag = "t"; }
    sum() { return super.sum() * 10; }
  };
}
class D extends TagMixin(Base) {
  constructor() { super(); this.d = 1; }
}
class E extends TagMixin(TagMixin(Base)) {}
export function run() {
  const d = new D(), e = new E();
  return [
    ["mixin", d.sum(), e.sum(), d.tag, d.d, e.tag].join(","),
    ["instanceof", d instanceof D, d instanceof Base, e instanceof D, e instanceof Base].join(","),
    ["proto", Object.getPrototypeOf(d) === Object.getPrototypeOf(new D())].join(","),
  ];
}
