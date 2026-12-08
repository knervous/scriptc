// @ts-nocheck
// The own properties of class instances: their order, presence and deletion, whether a constructor creates them in its opening run of assignments, later, through a base class, or a method does.
const id = (x) => x, log = (...a) => console.log(...a.map((v) => typeof v === "string" ? v : JSON.stringify(v)));
class Point { constructor(x, y) { this.x = x; this.y = y; } sum() { return this.x + this.y; } }
class Point3 extends Point { constructor(x, y, z) { super(x, y); this.z = z; } }
class Checked { constructor(a, b) { this.a = a; this.b = b; if (a > b) throw new RangeError(`bad ${this.text()}`); this.late = true; } text() { return `${this.a}..${this.b}`; } }
class Leaky { constructor(n) { this.n = n; Leaky.seen.push(Object.keys(this).join()); this.m = n + 1; } static seen = []; }
class FromLeaky extends Leaky { constructor(n) { super(n); this.own = n; } }
class Setter extends Point { set y(v) { this.hidden = Object.keys(this).join() + ":" + v; } get y() { return 7; } }
class Declared { b = 1; a; constructor() { this.c = 3; this.a = 2; } }
class Defines { constructor() { this.p = 1; Object.defineProperty(this, "id", { value: 9, enumerable: true }); this.q = 2; } }
class Holder { constructor() { this.value = null; } set(v) { this.value = v; this.extra = v; return this; } }
const all = () => [new Point(1, 2), new Point3(1, 2, 3), new Checked(1, 2), new Leaky(4), new FromLeaky(5), new Declared(), new Defines(), new Holder().set(6)].map(id);
for (const o of all()) {
  const keys = []; for (const k in o) keys.push(k);
  log(o.constructor.name, keys.join(), Object.keys(o).join(), o, { ...o }, Object.entries(o), "x" in o, o.hasOwnProperty("a"), Object.getOwnPropertyNames(o).join());
}
log("seen", Leaky.seen.join(" "));
const s = id(new Setter(1, 2)); log("setter", Object.keys(s).join(), s.hidden, s.y);
try { id(new Checked(3, 2)); } catch (e) { log(e.name, e.message); }
// Read and written before anything has asked for the keys, then after a delete on another instance and on itself.
const a = id(new Point(1, 2)), b = id(new Point(3, 4)), read = (o) => [o.x, o.y, o.sum(), o.z === undefined, "y" in o, Object.keys(o).join()];
a.x = 10; log("before", read(a), read(b)); delete b.x; log("deleted", read(a), b.x === undefined, b.y, "x" in b, Object.keys(b).join());
b.x = 5; log("again", read(b)); const k = id("y"); delete a[k]; log("computed", a.y === undefined, Object.keys(a).join()); a[k] = 8; log("back", read(a), JSON.stringify(a));
const fresh = id(new Point3(7, 8, 9)); fresh.w = 1; log("expando", Object.keys(fresh).join(), fresh); delete fresh.w; log("gone", fresh.w === undefined, fresh);
log("assigned", Object.assign({}, new Point3(1, 2, 3)), Object.assign(id(new Point(1, 2)), { y: 5, q: 6 }));
let total = 0; for (let i = 0; i < 1000; i++) { const p = id(new Point3(i, 1, 2)); p.x += 1; total += p.x + p.z; } log("total", total);
