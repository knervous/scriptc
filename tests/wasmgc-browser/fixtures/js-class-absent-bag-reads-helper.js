// Untyped reads of a name that some objects have (a field of one class, a plain object's key) on instances of classes
// without it: instances with a property bag of defined properties, instances without one, an instance that later gets
// the name as an own property, and a class whose prototype gets the name.
let next = 1;
export class Shape {
  constructor() { Object.defineProperty(this, "uid", { value: next++, enumerable: true }); this.w = 1; }
  area() { return this.w; }
}
export class Box extends Shape { constructor() { super(); this.isBox = true; } }
export class Dot { constructor() { this.x = 0; } }
export class Ring { constructor() { this.r = 2; } }
Ring.prototype.isBox = "from the prototype";
export class Tag { constructor() { this.t = "t"; } isBox() { return "method"; } }
const show = (v) => (typeof v === "function" ? `function ${v.call(null) ?? ""}` : String(v));
// One site, reading every kind of receiver many times over (so its caches fill), then after the objects change.
function probe(items, rounds) {
  const seen = [];
  for (let r = 0; r < rounds; r++) for (let i = 0; i < items.length; i++) { const v = items[i].isBox; if (r === rounds - 1) seen.push(show(v)); }
  return seen.join(",");
}
export function run() {
  const plain = { isBox: "plain" };
  const s = new Shape(), s2 = new Shape(), b = new Box(), d = new Dot(), d2 = new Dot(), ring = new Ring(), tag = new Tag();
  const items = [s, b, d, plain, ring, tag, s2, d2];
  const out = [probe(items, 50)];
  s.isBox = "own on a shape";
  out.push(probe(items, 3));
  d.isBox = 0;
  out.push(probe(items, 3));
  s2.w = 5;
  out.push(probe(items, 3));
  out.push(`${Object.keys(s).join(",")} ${Object.keys(s2).join(",")} ${Object.keys(d).join(",")} ${"isBox" in s2} ${"isBox" in ring} ${s2.area()}`);
  return out.join("\n");
}
