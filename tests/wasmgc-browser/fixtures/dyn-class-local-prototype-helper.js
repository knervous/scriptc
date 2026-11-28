class Top { constructor() { this.t = 1; } hi() { return "top"; } }
function factory(k) {
  class Local { constructor() { this.v = k; } get g() { return this.v * 2; } }
  return new Local();
}
function protoOf(o) { return Object.getPrototypeOf(o); }
export function top() {
  const pt = protoOf(new Top());
  return [typeof pt, pt === protoOf(new Top()), typeof pt.hi].join(",");
}
export function local() {
  const a = factory(3), pa = protoOf(a);
  return [a.v, a.g, typeof pa, pa === protoOf(factory(4))].join(",");
}
