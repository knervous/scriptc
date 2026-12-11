// Own properties JavaScript adds to runtime handles (a WeakSet, WeakMap, Map, Set, Date or RegExp). esbuild's decorator
// helpers define a private accessor's brand on a WeakSet through an alias of Object.defineProperty (a decorated
// `accessor #initial`), and a plain write adds one too. Each handle keeps its own behavior beside the added property.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;

const brand = new WeakSet();
const holder = {};
brand.add(holder);
__defProp(brand, "#initial", { get() { return "initial"; }, configurable: true });
const desc = __getOwnPropDesc(brand, "#initial");
console.log(brand["#initial"], typeof desc.get, desc.set, desc.enumerable, desc.configurable, brand.has(holder));

const makers = {
  WeakSet: () => new WeakSet(),
  WeakMap: () => new WeakMap(),
  Map: () => new Map([["k", 1]]),
  Set: () => new Set([1, 2]),
  Date: () => new Date(0),
  RegExp: () => /x+/g,
};
for (const [name, make] of Object.entries(makers)) {
  const o = make();
  __defProp(o, "hidden", { value: 7, configurable: true, writable: true, enumerable: false });
  o.extra = 5;
  Object.defineProperties(o, { both: { value: "b", enumerable: true } });
  const keys = Object.keys(o).join(",");
  const forIn = [];
  for (const k in o) forIn.push(k);
  const has = ["hidden" in o, Object.prototype.hasOwnProperty.call(o, "extra"), "missing" in o].join("/");
  const removed = delete o.extra;
  const own = Object.getOwnPropertyNames(o).join(",");
  let still = "";
  if (o instanceof Map) still = o.get("k") + " " + o.size;
  else if (o instanceof Set) still = o.has(2) + " " + o.size;
  else if (o instanceof Date) still = o.getTime();
  else if (o instanceof RegExp) still = o.test("xx") + " " + o.source;
  console.log(name, o.hidden, keys, forIn.join(","), has, removed, own, "extra" in o, still);
}
