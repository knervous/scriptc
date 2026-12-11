// Private fields, accessors and methods, static ones, brand checks, compound and destructuring writes, and a subclass with
// its own; a private read on the wrong object.
class Counter {
  #n = 0;
  static #made = 0;
  #step;
  constructor(step) { this.#step = step; Counter.#made++; }
  get #doubled() { return this.#n * 2; }
  set #doubled(v) { this.#n = v / 2; }
  #bump() { this.#n += this.#step; return this; }
  static #describe(c) { return `n=${c.#n} doubled=${c.#doubled}`; }
  tick() { return this.#bump().#bump(); }
  reset() { this.#doubled = 8; this.#n++; [this.#step] = [3]; ({ v: this.#n } = { v: this.#n + 1 }); return this; }
  static is(o) { return #n in o; }
  static made() { return Counter.#made; }
  show() { return Counter.#describe(this); }
}
class Sub extends Counter { #own = "sub"; own() { return this.#own; } }
const c = new Counter(2).tick();
console.log(c.show(), c.reset().show(), Counter.is(c), Counter.is({}), Counter.made());
const s = new Sub(5).tick();
console.log(s.show(), s.own(), Counter.is(s), Counter.made());
try { Counter.prototype.show.call({}); } catch (e) { console.log(e.constructor.name, e.message); }
