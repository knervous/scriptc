// `var { ... } = Object` (lit's reactive-element: `var { is, defineProperty, getOwnPropertyDescriptor, ... } = Object`):
// the members of the page's Object, called detached on compiled values.
var { is: i2, defineProperty: e2, getOwnPropertyDescriptor: h, getOwnPropertyNames: r2, getOwnPropertySymbols: o2, getPrototypeOf: n2 } = Object;
export function run() {
  const o = {};
  e2(o, "x", { value: 3, enumerable: true, configurable: true, writable: true });
  const g = { get y() { return 1; } };
  const d = h(g, "y");
  const arr = [];
  return [i2(NaN, NaN), i2(0, -0), o.x, typeof d.get, d.set === undefined, r2(o).join("|"), o2(o).length, n2(o) === Object.prototype, n2(arr) === Array.prototype].join(",");
}
