// @ts-nocheck
// Computed writes and Reflect.set on class instances: own, inherited and late fields, accessors, method names, another receiver, deleted fields, and computed reads of fields and methods.
const id = (x) => x, log = (...a) => console.log(...a.map((v) => typeof v === "string" ? v : JSON.stringify(v)));
class Base {
  constructor(a) { this.a = a; this.list = []; this.n = 0; }
  late(v) { this.added = v; return this; }
  get size() { return this.list.length; }
  set size(v) { this.list = new Array(v).fill(0); }
  get only() { return "only"; }
  hello(who) { return "hello " + who + " from " + this.a; }
}
class Child extends Base {
  constructor(a, b) { super(a); this.b = b; this.maybe = undefined; if (b) this.sometimes = b; }
  own() { return this.b; }
  hello(who) { return "child " + super.hello(who); }
}
class Other { constructor() { this.b = "other"; this.a = null; } }
const put = (o, k, v) => { o[k] = v; return Object.keys(o).join() + " " + JSON.stringify(o); };
for (const make of [() => new Base("x"), () => new Child("x", 1), () => new Child("x", 0), () => new Other()].map(id)) {
  for (const k of ["a", "b", "added", "sometimes", "maybe", "n", "list", "size", "free", "constructorName"].map(id)) { const o = make(); log(k, put(o, k, 3), o[k]); }
  const o = make(); delete o[id("a")]; log("deleted", Object.keys(o).join(), put(o, "a", 4), o.a); delete o.b; log("again", put(o, id("b"), 5));
}
const c = id(new Child("y", 2));
try { c[id("only")] = 1; } catch (e) { log(e.name); }
for (const k of ["a", "b", "sometimes", "size", "only", "free", "added", "hello"].map(id)) {
  const t = id(new Child("y", 0)), r = id({}), s = id(new Other());
  log("set", k, Reflect.set(t, k, 2), Object.keys(t).join(), k === "hello" ? typeof t[k] : t[k]);
  if (k !== "hello" && k !== "size") log("receiver", k, Reflect.set(id(new Child("z", 1)), k, 8, r), r, Reflect.set(id(new Child("z", 1)), k, 9, s), s);
}
for (const k of ["a", "b", "hello", "own", "size", "only", "constructor", "missing"].map(id)) { const v = c[k], w = Reflect.get(c, k); log("get", k, typeof v, v === w, k in c, Object.hasOwn(c, k)); }
log(c[id("hello")]("you"), c[id("own")](), c[id("constructor")] === Child, id(new Base("q"))[id("hello")]("z"));
let total = 0; for (let i = 0; i < 1000; i++) { const o = id(i % 2 ? new Child(i, 1) : new Base(i)); o[id("n")] = i; o[id(i % 3 ? "a" : "list")] = i; total += o[id("n")] + (i % 3 ? o.a : o.list); } log("total", total);
