// Untyped: object rest (`const { a, ...rest } = o`).
export function probe() {
  const out = [];
  // Well-known symbols as own keys (any symbol is one).
  const sym = Symbol.species, hidden = Symbol.unscopables;
  // Own enumerable string and symbol keys except the listed ones, in property order (integer keys first).
  const o = { z: 1, a: 2, 2: "two", 1: "one", b: 3, [sym]: 4 };
  Object.defineProperty(o, "hiddenKey", { value: 5, enumerable: false });
  Object.defineProperty(o, hidden, { value: 6, enumerable: false });
  const { a, ...rest } = o;
  out.push("own " + a + " keys " + Object.keys(rest).join(",") + " symbol " + (rest[sym] === 4) + " non-enumerable " + ("hiddenKey" in rest) + " " + (hidden in rest));
  // Getters run once each, in property order.
  const log = [];
  const g = { get x() { log.push("x"); return 1; }, get y() { log.push("y"); return 2; }, get w() { log.push("w"); return 3; } };
  const { y, ...gr } = g;
  out.push("getters " + log.join(",") + " rest " + JSON.stringify(gr) + " y " + y);
  // Inherited keys are skipped.
  const child = { own: 2 };
  Object.setPrototypeOf(child, { inherited: 1 });
  const { ...cr } = child;
  out.push("inherited " + Object.keys(cr).join(",") + " " + ("inherited" in cr));
  // A computed excluded key.
  const k = "b";
  const { [k]: bv, ...kr } = o;
  out.push("computed " + bv + " " + Object.keys(kr).join(","));
  // The rest is a fresh plain object.
  out.push("plain " + (Object.getPrototypeOf(rest) === Object.prototype) + " fresh " + (rest !== o));
  rest.z = 9;
  out.push("independent " + o.z);
  return out;
}
