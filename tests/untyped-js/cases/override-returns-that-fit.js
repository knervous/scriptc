// @ts-nocheck
// An override whose returns fit the base's return slot as they are: a number where the base returns a number or a text
// (a union, or untyped where its sum reads untyped data), sync and async, called through the base and the subclass.
const wait = (ms, v) => new Promise((done) => setTimeout(() => done(v), ms));
class Loader {
  constructor() { this.base = 10; }
  async load(n) { const a = await wait(1, n); return this.base + a; }
  label(n) { const parts = JSON.parse(`[${n}]`); return parts[0] > 1 ? "many " + n : this.base + parts[0]; }
  size(n) { return n > 1 ? "many" : n; }
}
class Twice extends Loader {
  async load(n) { return (await super.load(n)) * 2; }
  label(n) { return n * 3; }
  size(n) { return n + 100; }
}
const loaders = [new Loader(), new Twice()];
console.log(loaders.map((l) => l.label(1)).join(), loaders.map((l) => l.label(2)).join(), typeof new Twice().label(5));
console.log(loaders.map((l) => l.size(1)).join(), loaders.map((l) => l.size(2)).join(), typeof new Twice().size(5));
Promise.all(loaders.map((l) => l.load(1))).then((values) => console.log(values.join(), values.map((v) => typeof v).join()));
