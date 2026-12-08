// @ts-nocheck
const t = (k, f) => { try { console.log(k, f()); } catch (e) { console.log(k, "THREW", e.message); } };
const perf = globalThis.performance.now.bind(globalThis.performance);
t("value", () => { const n = Date.now; return typeof n + typeof n(); });
t("cond", () => { const pick = (hi) => hi === false ? Date.now : perf; return typeof pick(false)() + typeof pick(true)(); });
class Watch { constructor(hi) { this._now = hi === false ? Date.now : perf; this.at = this._now(); } }
t("field", () => new Watch(false).at > 1e12 && new Watch(true).at >= 0);
t("param", () => { const f = (clock = Date.now) => clock() > 1e12; return f(); });
t("weak", () => { const o = { a: 1 }; const r = new WeakRef(o); return r.deref() === o && r.deref().a; });
t("weak field", () => { class H { constructor(w) { this.ref = w; } get() { return this.ref.deref()?.a; } } return new H(new WeakRef({ a: 2 })).get(); });
t("registry", () => { const r = new FinalizationRegistry(() => {}); r.register({}, 1); return typeof r; });
// typeof of a numeric call, returned or stored: the two answers are interned strings nothing owns.
const one = () => 1, kind = () => typeof one(), kept = { k: typeof one() }, list = [typeof Math.random()];
t("typeof call", () => typeof globalThis.Date.now() + kind() + kept.k + list[0]);
