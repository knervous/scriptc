// Logical assignment to private members through untyped receivers: the receiver once, the brand check (the read's
// message), the read; on short-circuit the right side does not run and nothing is written (no setter call); otherwise
// the right side runs and the write lands, through the setter for an accessor. A getter-only accessor throws only when
// the write happens.
class Box {
  #a = null; #b = 0; #c = 5; #log = [];
  get #g() { return null; }
  get #h() { return 1; }
  get #s() { return this.#log.length ? null : undefined; }
  set #s(v) { this.#log.push("set:" + v); }
  static run(o) {
    const out = [];
    const rhs = (x) => { out.push("rhs" + x); return x; };
    const step = (label, f) => { try { out.push(label + ":" + f()); } catch (e) { out.push(label + ":" + e.name + ": " + e.message); } };
    step("nn", () => (o.#a ??= rhs(1)));
    step("nn-again", () => (o.#a ??= rhs(2)));
    step("or", () => (o.#b ||= rhs(3)));
    step("or-again", () => (o.#b ||= rhs(4)));
    step("and", () => (o.#c &&= rhs(6)));
    step("and-zero", () => { o.#c = 0; return o.#c &&= rhs(7); });
    step("getter-only-write", () => (o.#g ??= rhs(8)));
    step("getter-only-short", () => (o.#h ??= rhs(9)));
    step("setter", () => { o.#s ??= rhs(10); o.#s ??= rhs(11); return o.#log.join(","); });
    step("statement", () => { o.#b ||= rhs(12); o.#a &&= rhs(13); return o.#b + "/" + o.#a; });
    return out.join(" ");
  }
}
class Sub extends Box {}
console.log(Box.run(new Box()));
console.log(Box.run(new Sub()));
console.log(Box.run({}));
console.log(Box.run(null));
