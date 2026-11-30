// The descriptors of properties a class's constructor defines, for every combination of writable, enumerable and
// configurable, through getOwnPropertyDescriptor, getOwnPropertyDescriptors and propertyIsEnumerable.
export class Gauge {
  constructor() {
    this.before = 1;
    Object.defineProperties(this, {
      wec: { writable: true, enumerable: true, configurable: true, value: 1 },
      we: { writable: true, enumerable: true, value: 2 },
      wc: { writable: true, configurable: true, value: 3 },
      w: { writable: true, value: 4 },
      ec: { enumerable: true, configurable: true, value: 5 },
      e: { enumerable: true, value: 6 },
      c: { configurable: true, value: 7 },
      none: { value: 8 },
    });
    Object.defineProperty(this, "single", { value: 9, enumerable: true });
    this.after = 10;
  }
}
const show = (d) => d === undefined ? "-" : `${d.value}/${d.writable ? "w" : ""}${d.enumerable ? "e" : ""}${d.configurable ? "c" : ""}`;
export function run() {
  const g = new Gauge(), out = [];
  for (const k of ["before", "wec", "we", "wc", "w", "ec", "e", "c", "none", "single", "after", "missing"]) out.push(`${k} ${show(Object.getOwnPropertyDescriptor(g, k))} ${Object.prototype.propertyIsEnumerable.call(g, k)}`);
  const all = Object.getOwnPropertyDescriptors(g);
  out.push(`all ${Object.keys(all).map((k) => `${k}:${show(all[k])}`).join(" ")}`);
  return out.join("\n");
}
