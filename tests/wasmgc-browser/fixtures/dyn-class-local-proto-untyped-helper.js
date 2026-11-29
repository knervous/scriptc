function factory(k) {
  class Local { constructor() { this.v = k; } m() { return 1; } }
  return new Local();
}
function protoOf(o) { return Object.getPrototypeOf(o); }
export function run() {
  const a = factory(3), p = protoOf(a);
  return [a.v, a.m(), typeof p, typeof p.m, p.m.call(a), p === protoOf(factory(4))].join(",");
}
