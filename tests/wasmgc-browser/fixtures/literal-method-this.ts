// `this` in TypeScript object-literal methods is the call-time receiver, as in JavaScript: reads, writes, nested
// method calls, call/apply/bind with another object, a method copied into another literal, an arrow capturing
// `this`, a `name: function () {}` member, and a plain call of an extracted method (a TypeError in a module).
const counter = {
  n: 1,
  label: "c",
  get() { return this.n; },
  inc(by: number) { this.n = this.n + by; return this; },
  twice() { this.inc(1); this.inc(1); return this.get(); },
  describe: function () { return this.label + ":" + this.n; },
  later() { const f = () => this.n * 2; return f(); },
  nested() { const inner = { n: 100, get() { return this.n; } }; return inner.get() + this.get(); },
};
console.log(counter.get(), counter.inc(2).n, counter.twice(), counter.describe(), counter.later(), counter.nested());

const other = { n: 40, label: "o", get: counter.get, inc: counter.inc, twice: counter.twice, describe: counter.describe, later: counter.later, nested: counter.nested };
console.log(counter.get.call(other), counter.describe.apply(other, []), counter.inc.call(other, 2).n, other.n);
console.log(other.get(), other.twice(), other.describe(), other.later(), counter.n);
const bound = counter.get.bind(other);
console.log(bound());

// An argument that is itself a method call does not take the outer call's receiver.
const a = { n: 1, add(x: number) { return this.n + x; } };
const b = { n: 100, add: a.add };
console.log(a.add(b.add(1)), b.add(a.add(2)));

// A plain call of an extracted method: `this` is undefined.
const extracted = counter.get;
try { console.log(extracted()); } catch (e) { console.log("threw", e instanceof TypeError); }
const plain = a.add;
const viaArrow = () => { try { return plain(1); } catch (e) { return "threw " + (e instanceof TypeError); } };
console.log(viaArrow());

// A literal method inside a class method: its own `this` is the literal, not the instance.
class Owner {
  n = 7;
  make() { const self = this; return { n: 8, read() { return this.n * 10 + self.n; } }; }
}
console.log(new Owner().make().read());

// A union of literals whose members share a method field.
type Shape = { kind: "sq"; side: number; area(): number } | { kind: "rect"; w: number; h: number; area(): number };
const shapes: Shape[] = [
  { kind: "sq", side: 3, area() { return this.side * this.side; } },
  { kind: "rect", w: 2, h: 5, area() { return this.w * this.h; } },
];
for (const s of shapes) console.log(s.kind, s.area());
export {};
