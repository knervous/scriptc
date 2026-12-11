// @ts-nocheck
// An async member redefined on its prototype: a call runs the new function and answers what it returns (the
// redefined-members guard, frontend/lowering/redefined-members.ts).
class Loader {
  constructor(n) { this.n = n; }
  async load(k) { return this.n + k; }
}
console.log(Object.getOwnPropertyNames(Loader.prototype).join(","));
const l = new Loader(2);
const original = Object.getOwnPropertyDescriptor(Loader.prototype, "load").value;
(async () => {
  console.log("before", await l.load(1));
  Object.defineProperty(Loader.prototype, "load", { value: async function (k) { return (await original.call(this, k)) * 100; },
    writable: true, configurable: true });
  const p = l.load(3);
  console.log("after", p instanceof Promise, await p);
})();
