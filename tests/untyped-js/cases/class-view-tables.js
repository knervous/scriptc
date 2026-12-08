// Views of class instances built from the class's field table: every kind of field, read and written by code that only
// knows an untyped value.
const tag = Symbol("tag");
class Node2 { constructor(name) { this.name = name; this.next = null; } label() { return "<" + this.name + ">"; } }
class Plain {
  constructor(i) {
    this.n = i + 0.5; this.count = i; this.on = i % 2 === 0; this.text = "t" + i; this.list = [i, i + 1]; this.node = new Node2("n" + i);
    this.maybe = i > 1 ? new Node2("m" + i) : null; this.late = undefined; this.fn = (x) => x + i; this.any = i > 1 ? "s" : i; this.map = new Map([[i, "v"]]);
  }
  get twice() { return this.n * 2; }
  sum(x) { return this.n + this.count + x; }
}
class Below extends Plain { constructor(i) { super(i); this.own = "o" + i; } sum(x) { return super.sum(x) * 10; } }
class Keyed { constructor() { this.a = 1; this[tag] = "tagged"; this.b = true; } }
class Accessors { #v = 1; constructor() { this.plain = 1; } get v() { return this.#v; } set v(x) { this.#v = x; } }
class Empty { hello() { return "hello"; } }

const show = (o) => JSON.stringify(Object.entries(o).map(([k, v]) => [k, typeof v === "function" ? "fn" : v instanceof Map ? [...v] : v]));
const any = (x) => [x, 1, "s"][0];
const each = (f) => { for (const make of [() => new Plain(1), () => new Plain(2), () => new Below(3), () => new Keyed(), () => new Accessors(), () => new Empty()]) f(make()); };

each((o) => console.log(o.constructor.name, show(any(o)), Object.keys(any(o)).length, Object.getPrototypeOf(any(o)) === o.constructor.prototype));
each((o) => { const c = { ...any(o) }; console.log(show(c), Object.getPrototypeOf(c) === Object.prototype, o[tag]); });
each((o) => { const ks = []; for (const k in any(o)) ks.push(k); console.log(ks.join()); });

// Writes through the view, then reads of the instance itself.
each((o) => {
  const u = any(o);
  Object.assign(u, { n: 9.25, count: -0, on: "yes", text: "changed", extra: [1] });
  console.log(show(o), Object.is(o.count, -0), o.n, o.on, o.text, o.extra.length);
});
each((o) => {
  const u = any(o);
  for (const k of Object.keys(u)) Reflect.set(u, k, k === "node" || k === "maybe" ? new Node2("new " + k) : u[k]);
  console.log(show(o), o.node ? o.node.label() : "none", o.maybe ? o.maybe.label() : "none");
});
each((o) => {
  const u = any(o);
  Object.defineProperty(u, "text", { value: "hidden", enumerable: false, configurable: true, writable: true });
  delete u.on; delete u.b;
  u.zed = 1; u.on = 5;
  console.log(show(o), o.text, "on" in u, Object.getOwnPropertyNames(u).join(), JSON.stringify(Object.getOwnPropertyDescriptor(u, "text")));
});
// Methods found through the view.
for (const o of [new Plain(1), new Below(2)]) {
  const u = any(o);
  console.log(u.sum(1), u.twice, u.fn(2), u["su" + "m"](2));
}
// A cycle through views, and the same instance seen twice.
const ring = new Node2("ring"); any(ring).next = ring;
const seen = any([ring, ring]);
console.log(seen[0] === seen[1], any(ring).next.next === ring, Object.values(any(ring))[1] === ring);
try { JSON.stringify(any(ring)); } catch (e) { console.log(e.name); }
// A prototype replaced under the instance.
const moved = any(new Plain(1)); Object.setPrototypeOf(moved, { sum: () => "other" });
console.log(moved.sum(1), show(moved), moved instanceof Plain);
