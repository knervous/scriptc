// A class whose base is chosen at run time and comes out as Object (zod's `class Definition extends (params?.Parent ??
// Object)`): its instances keep their own properties (assigned, Object.assign'd, defined with attributes) and their
// constructor. An Error subclass declared statically takes definitions with attributes too (zod's non-enumerable `_zod`).
function make(P) { const Parent = P ?? Object; class Def extends Parent { hi() { return "hi"; } } return Def; }
class Failure extends Error {}
export function run() {
  const out = [];
  const C = make(undefined), i = new C();
  i.v = 3;
  Object.assign(i, { w: 4 });
  Object.defineProperty(i, "_z", { value: { n: 5 }, enumerable: false });
  out.push([Object.keys(i).join(","), JSON.stringify(i), i._z.n, Object.hasOwn(i, "_z"), i.propertyIsEnumerable("_z")].join(" "));
  out.push([i.constructor === C, i instanceof C, Object.getPrototypeOf(i) === C.prototype, Object.getPrototypeOf(C.prototype) === Object.prototype, i.hi()].join(" "));
  const o = Object.create(Object.prototype);
  o.k = 1;
  out.push([Object.keys(o).join(","), Object.getPrototypeOf(o) === Object.prototype, String(o)].join(" "));
  const f = new Failure("boom");
  Object.defineProperty(f, "_z", { value: { n: 6 }, enumerable: false, writable: false });
  out.push([f._z.n, Object.keys(f).length, f instanceof Error, f.message, Object.getOwnPropertyDescriptor(f, "_z").writable].join(" "));
  return out.join("\n");
}
