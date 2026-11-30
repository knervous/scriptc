// Private members reached through untyped receivers: JavaScript checks the private brand. A genuine instance (or a
// subclass's) reaches the class's own slot; any other object throws a TypeError, a null or undefined receiver throws
// the property-read TypeError, and `#x in o` answers the brand test without throwing for an object.
class Box {
  #f = 1;
  #m(n) { return this.#f + n; }
  get #g() { return this.#f * 10; }
  set #g(v) { this.#f = v / 10; }
  static run(o) {
    const out = [];
    const step = (label, f) => {
      try { out.push(label + ":" + String(f())); } catch (e) { out.push(label + ":" + e.name + ": " + e.message); }
    };
    step("read", () => o.#f);
    step("write", () => { o.#f = 5; return o.#f; });
    step("call", () => o.#m(2));
    step("get", () => o.#g);
    step("set", () => { o.#g = 70; return o.#f; });
    step("in", () => #f in o);
    step("expr", () => (o.#f = 9) + 1);
    step("compound", () => { o.#f += 2; o.#f *= 3; return o.#f; });
    step("compound-expr", () => (o.#f -= 1) * 2);
    step("compound-get", () => { o.#g += 10; return o.#f; });
    step("inc", () => { o.#f++; ++o.#f; return o.#f; });
    step("inc-expr", () => [o.#f++, ++o.#f, o.#f--, --o.#f].join(","));
    step("method-value", () => { const a = o.#m, b = o.#m; return (a === b) + " " + typeof a + " " + a.call(o, 1); });
    return out.join(" | ");
  }
  static order(o) {
    const seen = [];
    try { o.#f = (seen.push("rhs"), 3); } catch (e) { seen.push(e.name); }
    try { o.#f += (seen.push("crhs"), 3); } catch (e) { seen.push(e.message.slice(0, 22)); }
    try { o.#m((seen.push("arg"), 1)); } catch (e) { seen.push(e.name); }
    return seen.join(",");
  }
}
class Sub extends Box {}
console.log(Box.run(new Box()));
console.log(Box.run(new Sub()));
console.log(Box.run({ f: 1 }));
console.log(Box.run(Object.create(Box.prototype)));
console.log(Box.run(null));
console.log(Box.run(undefined));
console.log(Box.order({}));
console.log(Box.order(new Box()));
const plain = {};
try { Box.run(plain); } catch (e) { console.log(e.message); }
console.log(Object.keys(plain).length);
