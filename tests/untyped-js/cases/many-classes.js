// @ts-nocheck
// Enough classes with members of the same names that their helpers become tables: calls, reads and stores on untyped values,
// and `new` of an untyped class with any number of arguments.
const id = (x) => x, log = (...a) => console.log(...a.map((v) => (typeof v === "string" ? v : JSON.stringify(v))));
const t = (name, f) => { try { log(name, f()); } catch (e) { log(name, `threw ${e.name} ${e.message}`); } };
class A { constructor(x) { this.x = x; } area() { return this.x; } name(p) { return "a" + p; } get size() { return 1; } set size(v) { this.x = v; } }
class B { constructor(x, y) { this.x = x; this.y = y; } area() { return this.x * this.y; } name(p, q) { return "b" + p + q; } get size() { return 2; } set size(v) { this.y = v; } }
class C { constructor(...all) { this.all = all; } area() { return this.all.length; } name(...p) { return "c" + p.length; } get size() { return this.all.length; } set size(v) { this.all.length = v; } }
class D extends A { constructor(x, y = 7) { super(x); this.y = y; } area() { return super.area() + this.y; } name(p = "none") { return "d" + p; } }
class E extends B { area() { throw new RangeError("no area"); } get size() { throw new RangeError("no size"); } set size(v) { throw new RangeError("not " + v); } }
class F extends C { name(...p) { return super.name(...p, 1); } area() { return super.area() * 2; } }
class G { area = 5; size = 6; name() { return "g"; } }
class H { static area() { return "static"; } area() { return undefined; } name(p) { p.seen = this.constructor.name; return p; } }
class I extends H { area() { return null; } size = null; }
class J { #x = 3; area() { return this.#x; } name() { return this.#x++; } get size() { return this.#x; } }
class K { constructor() { return { area: () => "other", name: () => "object", size: 0 }; } }
class L { constructor(a, b, c) { if (a === undefined) throw new TypeError("a is missing"); this.sum = a + b + c; this.target = new.target.name; } area() { return this.sum; } name() { return this.target; } }
class M extends L { constructor(o) { super(o.a, o.b, o.c); this.o = o; } name() { return "m " + super.name(); } area() { return this.sum + this.o.a; } }
const all = [A, B, C, D, E, F, G, H, I, J, K, L, M].map(id), plain = { area() { return "plain"; }, name: (p) => p, size: 9 };
const args = [[2], [2, 3], [1, 2, 3, 4], [2], [1, 2], [], [], [], [], [], [], [1, 2, 3], [{ a: 1, b: 2, c: 3 }]];
for (let round = 0; round < 2; round++) {
  const made = id([...all.map((c, i) => new c(...args[i])), plain]);
  for (const o of made) {
    t("area", () => { const r = o.area(); return [typeof r, r]; });
    t("name", () => { const r = o.name("p"); return r === o ? "itself" : r; });
    t("size", () => [typeof o.size, o.size]);
    t("store", () => { o.size = 4; return [o.size, Object.keys(o)]; });
    t("area of", () => typeof o.area);
  }
  log("missing", made.map((o) => typeof o.nothing), made.map((o) => "area" in o));
}
t("one argument too few", () => id(new B(1)).area());
for (const v of [null, undefined, 1, "s", true, Symbol("y"), [1, 2], () => 1].map(id)) t("on " + typeof v, () => v.area());

// Every number of arguments up to more than any register or table holds.
const counts = Array.from({ length: 16 }, (_, n) => Array.from({ length: n }, (_, i) => i + 1));
class Wide { constructor(a, b, c, d, e, f, g, h, i, j, k, l, m, n) { this.got = [a, b, c, d, e, f, g, h, i, j, k, l, m, n].map((v) => v ?? "-").join(""); this.length = arguments.length; } }
for (const c of [Wide, C, D, G].map(id)) for (const list of counts) t(c.name + " " + list.length, () => new c(...list));
const W = id(Wide), N = id(L), X = id(M), P = id(K);
t("by name 0", () => new W()); t("by name 3", () => new W(1, 2, 3)); t("by name 14", () => new W(1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4));
t("throws", () => new N()); t("throws in super", () => new X({})); t("null argument", () => new X(null)); t("returns another", () => new P() instanceof K);
t("target", () => [new N(1, 1, 1).target, new X({ a: 1, b: 1, c: 1 }).target]); t("instances", () => [new X({ a: 1, b: 2, c: 3 }) instanceof L, new N(1, 2, 3) instanceof M]);
t("evaluated first", () => { const seen = []; try { new (id(null))(seen.push("argument")); } catch (e) { seen.push(e.name); } return seen; });
for (const v of [undefined, 3, "s", {}, () => 1, Math.max].map(id)) t("new " + typeof v, () => { try { new v(1); } catch (e) { return e.name; } });
t("reflect", () => Reflect.construct(id(D), [1]));

// A class as an untyped value: its static members, own and inherited, and `instanceof`.
class S1 { static kind = "one"; static make(x) { return new this(x); } static get label() { return this.kind + "!"; } constructor(x) { this.x = x; } }
class S2 extends S1 { static kind = "two"; static extra = [2]; }
class S3 extends S2 { static make(x) { return new this(x + 1); } }
class S4 { static count = 0; static bump() { return ++S4.count; } }
const statics = [S1, S2, S3, S4, A, H, I, () => 1, function old() {}, Array, Map, Error, {}, null, undefined, "s", 5].map(id);
for (const c of statics) t("static " + (typeof c === "function" ? c.name : typeof c), () => [c.kind, typeof c.make, c.label, c.extra, c.count, typeof c.area, c.missing]);
for (const c of [S1, S2, S3].map(id)) t("made", () => { const o = c.make(1); return [o.x, o.constructor.name, o instanceof c, o instanceof id(S1), o instanceof id(S3)]; });
t("bump", () => { const c = id(S4); c.bump(); c.bump(); c.added = "late"; return [S4.count, c.bump(), c.added, Object.keys(c).includes("added")]; });
const things = [new A(1), new D(1), new E(1, 2), new F(), new I(), new M({ a: 1, b: 2, c: 3 }), new S3(1), [], new Map(), new TypeError("x"), {}, null, 1, "s", () => 1].map(id);
for (const c of [A, B, C, D, H, L, M, S1, S2, Array, Map, Error, TypeError].map(id)) t("instances of " + c.name, () => things.map((v) => +(v instanceof c)).join(""));
for (const c of [null, undefined, 1, {}, () => 1].map(id)) t("not a class", () => { try { return things[0] instanceof c; } catch (e) { return e.name; } });
t("same class", () => [id(S1) === S1, id(S2) !== id(S1), [S1, S2].indexOf(id(S2)), new Map([[S1, 1], [S2, 2]]).get(id(S2)), Object.getPrototypeOf(id(S2)) === S1]);
