// Object.assign between typed objects: several sources, class instances, setters, and evaluation order.
// An optional field that holds undefined is left out; a required one (`at: string | undefined`) is written.
interface F { id: string; x: number; wins: number; tag?: string; pos: { x: number } }
const make = (id: string, x: number): F => ({ id, x, wins: 0, pos: { x } });
const f = make("a", 1); f.wins = 3; f.tag = "kept";
const r = Object.assign(f, make("b", 2), { wins: f.wins });
console.log(f.id, f.x, f.wins, f.tag, f.pos.x, r === f, r.wins);
Object.assign(f, { x: 9 }); console.log(f.x);
class B { a = 1; b: number | null = null; c = "c"; copy(s: B): this { Object.assign(this, s); return this; } }
const s = new B(); s.a = 5; s.b = 6; const t = new B().copy(s); console.log(t.a, t.b, t.c);
Object.assign(t, { a: 7, c: "z" }); console.log(t.a, t.b, t.c);
interface Opt { a: number; b?: string; o: { z: number } } const base: Opt = { a: 1, b: "keep", o: { z: 1 } }, patch: { a?: number; b?: string } = { a: 4 }, inner = { z: 9 };
Object.assign(base, patch, { o: inner }); console.log(base.a, base.b, base.o === inner);
class T2 { #n = 0; y = 1; get n(): number { return this.#n; } set n(v: number) { console.log("set", v); this.#n = v; } } const t2 = new T2(); Object.assign(t2, { n: 5 }, { y: 2, n: 6 }); console.log(t2.n, t2.y);
let order = ""; const say = <T,>(k: string, v: T): T => { order += k; return v; }; Object.assign(say("t", base), say("1", { a: say("x", 7) }), say("2", patch)); console.log(order, base.a);

{
  interface R { a: number; at: string | undefined; opt?: string }
  const one: R = { a: 1, at: "x", opt: "o" }, two: R = { a: 2, at: undefined };
  Object.assign(one, two); console.log(one.a, one.at, one.opt);
  const three: R = { a: 1, at: "x", opt: "o" }; Object.assign(three, { at: undefined }); console.log(three.a, three.at, three.opt);
  const four: R = { a: 1, at: "x", opt: "o" }; Object.assign(four, two, { opt: undefined, a: 5 }); console.log(four.a, four.at, four.opt);
  type K = { readonly x: number } | undefined; interface Fi { id: "a" | "b"; floor: K; t: number }
  const mk = (id: "a" | "b"): Fi => ({ id, floor: { x: 1 }, t: 0 }); const f = mk("a"); Object.assign(f, mk("b"), { floor: undefined, t: f.t + 1 }); console.log(f.id, f.floor === undefined, f.t);
}

{
  interface R { a: number; at: string | undefined; opt?: string }
  const three: R = { a: 1, at: "x", opt: "o" }; const u = { at: undefined, a: 3 }; Object.assign(three, u); console.log(three.a, three.at, three.opt);
}
