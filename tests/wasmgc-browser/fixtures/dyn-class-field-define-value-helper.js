class Pair {
  first;
  second;
  constructor(a, b) { this.first = a; this.second = b; }
  sum() { return this.first + this.second; }
  setBoth(a, b) { this.first = a; this.second = b; return this; }
}
class Triple extends Pair {
  third;
  constructor(a, b, c) { super(a, b); this.third = c; }
  all() { return `${this.first}/${this.second}/${this.third}`; }
}
const full = (value) => ({ value, writable: true, enumerable: true, configurable: true });
export function run(out) {
  const p = new Pair(3, 4);
  Object.defineProperty(p, "first", full(8));
  out(`${p.first} ${p.sum()} ${JSON.stringify(Object.getOwnPropertyDescriptor(p, "first"))} ${JSON.stringify(p)}`);
  Object.defineProperty(p, "second", full("x"));
  out(`${p.sum()} ${Object.keys(p)} ${typeof p.second}`);
  p.setBoth(1.5, 2.5);
  Object.defineProperty(p, "first", full(undefined));
  out(`${String(p.first)} ${p.sum()} ${JSON.stringify(p)}`);
  const t = new Triple(1, 2, 3);
  Object.defineProperty(t, "third", full(30));
  Object.defineProperty(t, "first", full(10));
  out(`${t.all()} ${t.sum()} ${Object.keys(t)}`);
  const key = ["second"][0];
  delete t[key];
  out(`${t.all()} ${Object.keys(t)} ${key in t}`);
  Object.defineProperty(t, "second", full(20));
  out(`${t.all()} ${Object.keys(t)} ${JSON.stringify(t)}`);
  Object.defineProperties(p, { first: full(5), second: full(6) });
  out(`${p.sum()} ${JSON.stringify(p)}`);
}
