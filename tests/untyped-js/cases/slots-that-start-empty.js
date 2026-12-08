// A slot that starts as null or undefined, and is filled later by untyped code: statics through `this`, fields, bindings.
const t = (k, f) => { try { console.log(k, f()); } catch (e) { console.log(k, "THREW", e.message); } };
const keep = (x) => x;
class A { static { this._I = null; } static get2() { if (!this._I) this._I = keep(new A()); return this._I; } }
t("static block this", () => A.get2() === A.get2());
class B { static _I = null; static get2() { if (!B._I) B._I = keep(new B()); return B._I; } }
t("static field", () => B.get2() === B.get2());
class C { static { this._I = null; } static get2() { if (!C._I) C._I = new C(); return C._I; } }
t("static direct", () => C.get2() === C.get2());
class D { x = null; y = undefined; z; set(v) { this.x = v; this.y = v; this.z = v; return this.x === v && this.y === v && this.z === v; } }
t("fields", () => new D().set({ a: 1 }) && new D().set("s"));
class E { static { this.u = void 0; } static set(v) { this.u = v; return this.u; } }
t("static undefined", () => E.set([1]).length);
class F extends A { static { this._J = null; } static get3() { return this._J ??= new F(); } }
t("sub", () => F.get3() === F.get3() && F.get2() !== A.get2() || F.get2() === A.get2());
let g = null; const setG = () => { if (!g) g = keep({ b: 2 }); return g.b; };
t("module let", setG);
const o = { p: null }; t("object", () => { o.p = keep({ c: 3 }); return o.p.c; });
