// @ts-nocheck
function id(x) { return x; }
function f(a, b) { return [this && this.n, a, b].join(); }
const o = { n: 1 }, list = [2, 3];
console.log(typeof id(f).call, typeof id(f).apply, typeof id(f).bind);
console.log(id(f).call(o, ...list), id(f).apply(o, list), id(f)["call"](o, 4, 5));
const g = (fn, t, ...args) => fn.call(t, ...args);
console.log(g(f, o, 7, 8), g(id(f), o));
class W { constructor() { this.n = 9; } m(a) { return this.n + a; } }
const w = new W(); console.log(g(w.m, w, 1), id(w).m.call(id(w), ...[2]));
export {};
