// @native-only: the engine model passes `this` another way
// A page function, or an untyped one, in a slot typed as a function: a call through an object passes that object as `this`, a plain call passes
// undefined, whatever was called before (SCRIPTC_WASMGC_NO_THIS_TOKEN=1: a plain call may pass the last receiver, and an untyped
// function gets none).
import { scaled } from "./wrapped-callback-receivers-helper.js";
type Fn = (n: number) => number;
interface Obj { k: number; m: Fn }
function plain(f: Fn): number { return f(1); }
function each(list: Fn[]): string { let s = ""; for (const f of list) s += f(2) + ","; return s; }
function method(o: Obj): number { return o.m(3); }
class Holder {
  k = 9; cb: Fn; constructor(cb: Fn) { this.cb = cb; }
  run(): number { return this.cb(4); }
  bare(): number { const cb = this.cb; return cb(5); }
  both(): number[] { return [this.cb(plain(this.cb)), plain(this.cb)]; }
}
const page: any = globalThis, js = (text: string): any => page.eval(text);
const f: Fn = js("(function (n) { 'use strict'; return this === undefined ? -n : this.k * 10 + n; })");
const g: Fn = scaled as unknown as Fn;
for (const [name, fn] of [["page", f], ["untyped", g]] as [string, Fn][]) {
  const o: Obj = { k: 5, m: fn }, h = new Holder(fn);
  console.log(name, plain(fn), method(o), plain(fn), each([fn, o.m]), method(o), each([fn]));
  console.log(name, h.run(), h.bare(), h.run(), plain(h.cb), h.both().join(), method({ k: 1, m: h.cb }), [1, 2].map((x) => fn(x)).join(), method(o));
}

/* A receiver left by a function that never looks at it is no one else's. */
const own: Fn = (n) => n + 0.5, inner: Fn = (n) => plain(f) + n;
const a: Obj = { k: 2, m: own }, b: Obj = { k: 3, m: inner }, c: Obj = { k: 4, m: f };
console.log(method(a), plain(f), plain(g), method(b), method(c), method(a), plain(f), method(b));
const nested: Fn = (n) => (n > 0 ? method(c) + nested2.m(n - 1) : plain(f)), nested2: Obj = { k: 6, m: nested };
console.log(nested2.m(2), plain(nested), method(c));

/* Arguments that call others, a callee that throws, and more arguments than one. */
console.log(c.m(method(a)), c.m(plain(f)), f(method(c)));
const boom: Fn = js("(function (n) { 'use strict'; if (this) throw new Error('with ' + this.k); return n; })");
const thrower: Obj = { k: 8, m: boom };
for (let i = 0; i < 2; i++) { try { console.log(method(thrower)); } catch (e) { console.log((e as Error).message, plain(boom), plain(f)); } }
interface Many { k: string; join: (sep: string, ...rest: number[]) => string; none: () => string }
const many: Many = { k: "m", join: js("(() => { 'use strict'; return function (s, ...r) { return (this ? this.k : 'none') + s + r.join(s); }; })()"), none: js("(function () { 'use strict'; return typeof this; })") };
const loose = many.join, bare = many.none;
console.log(many.join("-", 1, 2), loose("+", 3), many.join("/"), many.none(), bare(), many.none(), loose("."));

/* One function under two signatures, and handed on by a compiled function. */
interface Wide { k: number; m: (n: number, extra?: string) => number }
const wide: Wide = { k: 7, m: f }, swap = (o: Obj, fn: Fn): Obj => { o.m = fn; return o; };
console.log(wide.m(1), wide.m(1, "x"), method(swap(a, f)), plain(f), method(swap(a, own)), method(swap(a, g)), plain(g));
export {};
