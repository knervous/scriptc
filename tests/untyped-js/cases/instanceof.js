class Box { constructor(v) { this.v = v; } get twice() { return this.v * 2; } }
class Sub extends Box {}
const id = (x) => x;
const values = { str: "s", num: 1, bool: true, nul: null, undef: undefined, big: 5n, sym: Symbol("q"), arr: [1], obj: { a: 1 }, bytes: new Uint8Array(4), buffer: new ArrayBuffer(8), view: new DataView(new ArrayBuffer(8)),
  fn: () => 1, promise: Promise.resolve(1), date: new Date(0), map: new Map(), set: new Set(), re: /a/, err: new Error("e"), box: new Box(3), sub: new Sub(4), cls: Box };
for (const k of Object.keys(values)) console.log(k, id(values[k]) instanceof Box, id(values[k]) instanceof id(Box));
// a lazy stand-in for a class instance, as a service container makes one
const lazy = (make, ctor) => { let made; const get = () => made ?? (made = make());
  return new Proxy(Object.create(null), { get(target, key) { if (key in target) return target[key]; const o = get(); let p = o[key]; if (typeof p !== "function") return p; p = p.bind(o); target[key] = p; return p; },
    set(_t, k, v) { get()[k] = v; return true; }, getPrototypeOf() { return ctor.prototype; } }); };
class Service { constructor() { this.n = 1; } hello(x) { return "hello " + x + this.n; } }
const s = id(lazy(() => new Service(), Service));
console.log(s.hello("a"), s.n); s.n = 2; console.log(s.hello("b"), s.n, s instanceof Service, s instanceof Box);
