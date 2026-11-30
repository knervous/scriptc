// Untyped: a symbol key defined with Object.defineProperty, and one set by assignment.
export function probe() {
  const o = Object.create(null);
  Object.defineProperty(o, "a", { get() { return 1; }, enumerable: true });
  Object.defineProperty(o, Symbol.toStringTag, { value: "X" });
  const p = { b: 2 };
  p[Symbol.iterator] = 1;
  return [Reflect.ownKeys(o).length, Object.getOwnPropertySymbols(o).length, Reflect.ownKeys(p).length, Object.getOwnPropertySymbols(p).length].join(" ");
}
