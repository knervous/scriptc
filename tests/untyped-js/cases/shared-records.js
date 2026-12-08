// Object literals and arrays shared between code the compiler types and code it does not.
const reg = []; function keep(x) { reg.push(x); return x; } function set(x, k, v) { x[k] = v; }
const state = { n: 1, tag: "a" }; keep(state); state.n = 2; console.log(reg[0].n, reg[0] === state); reg[0].n = 3; console.log(state.n); set(state, "n", 4); console.log(state.n); set(state, "z", 9); console.log(state.z, Object.keys(state).join());
const list = [1, 2]; keep(list); list.push(3); console.log(reg[1].length, reg[1] === list); reg[1].push(4); console.log(list.length); set(list, 0, "s"); console.log(list[0]);
const recs = [{ a: 1 }, { a: 2 }]; keep(recs); recs.push({ a: 3 }); console.log(reg[2].length, reg[2][0] === recs[0]); reg[2][0].a = 8; console.log(recs[0].a); reg[2].push({ b: 1 }); console.log(recs.length, recs[3].b);
class H { constructor() { this.opts = { wrap: true, n: 1 }; this.cells = [0, 0]; this.m = new Map(); } get() { return this.opts; } }
const h = new H(); const o = keep(h.get()); o.n = 5; console.log(h.opts.n, h.get() === o); keep(h.cells)[1] = 7; console.log(h.cells[1]); const mm = keep(h.m); mm.set("k", list); console.log(h.m.get("k") === list, h.m.size);
const inner = { v: 1 }; const outer = { inner, arr: [inner] }; keep(outer).inner.v = 2; console.log(inner.v, outer.arr[0] === inner, reg[reg.length - 1].arr[0].v);
function mk(n) { const r = { n, next: null }; r.next = r; return r; } const c = mk(3); console.log(c.next === c, c.next.next.n);
const ev = { listeners: [], on(f) { this.listeners.push(f); return () => { const i = this.listeners.indexOf(f); if (i >= 0) this.listeners.splice(i, 1); }; }, fire(x) { for (const f of this.listeners) f(x); } };
let got = 0; const off = ev.on((x) => { got += x; }); ev.fire(2); off(); ev.fire(5); console.log(got, ev.listeners.length);
const e = Object.freeze({ a: 1 }); try { set(e, "a", 2); } catch (x) { console.log(x instanceof TypeError); } console.log(e.a, Object.isFrozen(e));
const merged = { ...state, n: 10 }; console.log(merged.n, state.n, merged.z); const as = Object.assign(state, { q: 1 }); console.log(as === state, state.q);
let un = Math.random() > 2 ? [1] : new Uint32Array([1, 2, 3]); console.log(un.slice(1).length, un.length, un[1]); const cb = (a, b) => a - b; un = [3, 1, 2]; un.sort(cb); console.log(un.join());
