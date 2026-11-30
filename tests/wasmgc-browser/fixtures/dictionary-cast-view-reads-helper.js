// The source object for dictionary-cast-view-reads, built by untyped code: own data slots, an accessor, a prototype.
export function build() {
  const proto = { inherited: 40 };
  const o = Object.create(proto);
  o.a = 1; o.b = 2.5; o.s = "text";
  Object.defineProperty(o, "computed", { get() { return o.a * 100; }, enumerable: true });
  return o;
}
