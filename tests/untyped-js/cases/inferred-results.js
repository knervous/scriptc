// @ts-nocheck
// A function returns what an untyped write left in its variable, whatever type the variable started with.
const show = (name, run) => { try { console.log(name, run()); } catch (error) { console.log(name, "threw", String(error)); } };
function total(list) { let sum = 0; for (let i = 0; i < list.length; i++) sum += list[i]; return sum; }
show("total", () => total([1, 2, 3])); show("total text", () => total([1, 2, "a", 3]));
const arrow = (list) => { let sum = 0; for (const v of list) sum += v; return sum; };
show("for of", () => arrow([1, "b"]));
const direct = (a) => { let n = 1; n = n + a; return n; };
show("n = n + a", () => direct("t"));
const assigned = (a) => { let n = 1; if (a) n = a; return n; };
show("n = a", () => assigned("t")); show("n = a object", () => assigned({ x: 1 }).x);
const minus = (a) => { let n = 1; n -= a; return n; };
show("n -= a", () => minus("2"));
const each = { total(list) { let sum = 0; list.forEach((v) => { sum += v; }); return sum; } };
show("forEach", () => each.total([1, "c"]));
const cond = (flag, a) => flag ? 1 : a * 2; show("conditional", () => cond(false, "4"));
const text = (a) => { let s = ""; s = a; return s; }; show("text slot", () => text(5));
const textAdd = (list) => { let s = ""; for (const v of list) s += v; return s; }; show("text +=", () => textAdd([1, 2]));
const flag = (a) => { let on = false; on = a; return on; }; show("bool slot", () => flag(5)); show("bool slot null", () => flag(null));
const loop = (list) => { let best = -Infinity; for (const v of list) if (v > best) best = v; return best; }; show("best", () => loop([1, 5, 2])); show("best text", () => loop(["9"]));
const twice = (list) => total(list) * 2; show("twice", () => twice(["7"]));
const tail = (list) => total(list) + 1; show("tail", () => tail(["x"]));
const held = (list) => { const t = total(list); return t; }; show("held", () => held(["x"]));
const obj = { count: 0 }; const bump = (v) => { obj.count += v; return obj.count; }; show("property", () => bump("k")); show("property read", () => obj.count);
let top = 0; const raise = (v) => { top += v; return top; }; show("module", () => raise("m")); show("module read", () => top);
const closed = () => { let n = 0; return { add(v) { n += v; return n; }, get() { return n; } }; }; const cl = closed(); show("captured", () => cl.add("w")); show("captured read", () => cl.get());
const either = (a) => { let n = 1; n = a || n; return n; }; show("n = a || n", () => either("t"));
const reduced = (list) => list.reduce((sum, v) => sum + v, 0); show("reduce", () => reduced([1, "r"]));
const param = (a, n = 0) => { n += a; return n; }; show("default parameter", () => param("p")); show("default parameter given", () => param(1, "p"));
const dflt = (n = 0) => n; show("default returned", () => dflt("p"));
const { size = 4 } = { size: "big" }; show("destructured", () => size);
const opts = (o) => { const { size = 4 } = o; return size; }; show("destructured default", () => opts({ size: "big" })); show("destructured absent", () => opts({}));
const guarded = (a) => { let v = a; if (typeof v === "number") return v; return 0; }; show("guarded", () => guarded("x")); show("guarded number", () => guarded(4));
const evolving = (list) => { let best = null; best = total(list); if (best === null) return 0; return best; }; show("evolving", () => evolving(["e"]));
const again = (n, a) => { let r = 0; if (n > 0) r = again(n - 1, a); else r = a; return r; }; show("recursive", () => again(3, "deep"));
const choose = (list, f) => f ? total(list) : 0; show("choice", () => choose(["c"], true)); const or = (list) => total(list) || 7; show("or", () => or([])); show("or text", () => or(["o"]));
const textual = (list) => "=" + total(list); show("text +", () => textual(["t"])); const len = (list) => textual(list).length; show("length", () => len(["t"]));
const compare = (list) => total(list) > 5; show("compare", () => compare(["9"])); const same = (list) => total(list) === "0x"; show("same", () => same(["x"]));
const asked = async (a) => { let n = 1; n = a; return n; }; const waits = async (a) => { const v = await asked(a); return v; };
asked("late").then((v) => console.log("async", v), (e) => console.log("async threw", String(e))); waits("later").then((v) => console.log("await", v), (e) => console.log("await threw", String(e)));
const callers = [total, arrow]; show("value call", () => callers[0](["v"])); show("map", () => [["m"], [1]].map(total).join());
const big = (list) => { let n = 0n; for (const v of list) n += v; return n; }; show("bigint", () => big([1n, 2n])); show("bigint text", () => big(["b"]));
async function asked2(a) { let n = 1; n = a; return n; }
async function waits2(a) { return await asked2(a); }
async function plain2(a) { return asked2(a); }
asked2("1").then((v) => console.log("declared", v), (e) => console.log(String(e))); waits2("later").then((v) => console.log("await", v), (e) => console.log(String(e)));  plain2("x").then((v) => console.log("returned promise", v), (e) => console.log(String(e)));
const kept = (a) => { const p = asked2(a); return p; }; kept("k").then((v) => console.log("kept promise", v), (e) => console.log("kept threw", String(e)));
const kp = asked2("kp"); kp.then((v) => console.log("module promise", v), (e) => console.log("module threw", String(e))); const top2 = total(["tt"]); show("module const", () => top2 + 1);
const conflict = (f) => { let n = 0; if (f) n = "text"; return n; }; show("conflicting write", () => conflict(true));
const nulled = (f) => { let n = 5; if (f) n = null; return n; }; show("null write", () => nulled(true));
const objected = (f) => { let n = 5; if (f) n = { k: 1 }; return n; }; show("object write", () => objected(true).k);
const listed = (f) => { let n = ""; if (f) n = [1, 2]; return n; }; show("list write", () => listed(true).length);
const state = { name: "", count: 0, on: false }; const setName = (v) => { state.name = v; }; const getName = () => state.name; setName(5); show("state", () => getName()); state.name = null; show("state null", () => getName());
const copy = () => { const n = state.name; return n; }; state.name = 12; show("state copy", () => copy());
const { count: cc } = state; show("state destructured", () => cc);
const touch = (o) => { o.count = "touched"; }; touch(state); show("alias write", () => state.count); const getCount = () => state.count; show("alias write getter", () => getCount()); show("alias plus", () => state.count + 1);
const fnThis = { n: 0, add(v) { this.n += v; return this.n; } }; show("this in a literal", () => fnThis.add("q"));
const nested = { inner: { n: 1 } }; nested.inner.n = "deep"; show("nested", () => { return nested.inner.n; });
let un; const setUn = (v) => { un = v; return un; }; show("no initializer", () => setUn("u")); const inc = () => { let k = "5"; k++; return k; }; show("text ++", inc);
const sumUp = (n) => { let t = 0; t += "s"; t += n; return t; };show("+= text literal", () => sumUp(1));
const opened = { title: "", size: 1 }; opened.title = 7; const takes = () => { const { title, size: s } = opened; return [title, s]; }; show("pattern", () => takes().join()); const takeOne = () => { const { title } = opened; return title; }; show("pattern returned", takeOne);
const unpack = (x) => { let [n] = [0]; n = x; return n; }; show("pattern let", () => unpack("u")); const unpack2 = (x) => { let { n } = { n: 0 }; n = x; return n; }; show("pattern let 2", () => unpack2("u2"));
const swap = (list) => { let a = 1, b = 2; [a, b] = [b, a]; [a] = list; return a; }; show("swap", () => swap(["s"])); const opaque = () => { let k = 0; for (k in { q: 1 }); return k; }; show("for in", opaque);
