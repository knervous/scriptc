// A class's getter and method used through untyped receivers, on instances with and without other own properties.
class Stack {
  slots = [];
  get depth() { return this.slots.length; }
  add(...xs) { for (const x of xs) this.slots.push(x); return this.slots.length; }
}
class Labelled extends Stack {
  get name() { return `stack of ${this.depth}`; }
}
const depthOf = (o) => o.depth;
const addTo = (o, x) => o.add(x, x);
export function run(print) {
  const a = new Stack(), b = new Stack(), l = new Labelled();
  print(`${addTo(a, 1)} ${depthOf(a)} ${addTo(l, 2)} ${depthOf(l)} ${l.name}`);
  b.note = "first";
  print(`${addTo(b, 3)} ${depthOf(b)} ${Object.keys(b).join(",")}`);
  b.extra = 2;
  print(`${depthOf(b)} ${addTo(b, 4)} ${depthOf(a)} ${addTo(a, 5)} ${Object.prototype.hasOwnProperty.call(b, "depth")} ${"add" in b} ${Object.keys(b).join(",")}`);
  l.tag = true;
  print(`${depthOf(l)} ${addTo(l, 6)} ${l.name} ${Object.prototype.hasOwnProperty.call(l, "add")}`);
}
