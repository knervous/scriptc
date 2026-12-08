// @ts-nocheck
const id = (x) => x; const k = id("a");
class P { constructor() { this.a = 1; this.s = "p"; } }
class Q extends P { constructor() { super(); this.b = 2; } }
const a = id(new P()); delete a[k]; console.log("1", a[k], k in a, Object.hasOwn(a, k)); console.log("2", Object.keys(a).join());
const b = id(new Q()); delete b[k]; console.log("3", k in b, Object.hasOwn(b, k)); console.log("4", Object.keys(b).join());
const c = id(new Q()); delete c.b; console.log("5", "b" in c, Object.hasOwn(c, "b")); console.log("6", Object.keys(c).join());
const d = id(new P()); JSON.stringify(d); delete d.a; console.log("7", "a" in d, Object.hasOwn(d, "a"), Object.keys(d).join());
const e = id(new P()); delete e.a; console.log("8", e.a, e[k], Reflect.get(e, k), Object.hasOwn(e, "a"), Object.keys(e).join());
const f = id(new P()); delete f.a; console.log("9", Object.hasOwn(f, k), Object.keys(f).join());
const g = id(new P()); delete g.a; console.log("10", f[k], Object.keys(f).join());
