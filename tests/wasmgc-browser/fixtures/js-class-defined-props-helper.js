// Classes that define own properties in their constructors with Object.defineProperty / defineProperties (read-only
// serial numbers, configurable enumerable parts), one that holds the same name as a field, and readers over them.
let serial = 0;
export class Part {
  constructor(label) {
    Object.defineProperty(this, "serial", { value: ++serial });
    this.label = label;
    Object.defineProperties(this, {
      origin: { configurable: true, enumerable: true, value: { x: 1, y: 2 } },
      extent: { configurable: true, enumerable: true, value: [3, 4] },
      hidden: { value: "h" },
    });
  }
}
export class Bolt extends Part { constructor(label, size) { super(label); this.size = size; } }
export class Gear extends Part { constructor(label) { super(label); Object.defineProperty(this, "teeth", { value: 12, writable: true }); } }
export class Tag { constructor(serial) { this.serial = serial; this.origin = "field"; } }
export class Loose { }
Loose.prototype.extent = "inherited";
const readSerial = (o) => o.serial, readOrigin = (o) => o.origin, readExtent = (o) => o.extent, readHidden = (o) => o.hidden, readTeeth = (o) => o.teeth;
const show = (v) => v === undefined ? "u" : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);
export function readAll(list) {
  return list.map((o) => [readSerial, readOrigin, readExtent, readHidden, readTeeth].map((r) => show(r(o))).join("/")).join(" ");
}
export function sum(list, rounds) {
  let s = 0;
  for (let r = 0; r < rounds; r++) for (const o of list) { const v = readSerial(o); if (typeof v === "number") s += v; const e = readExtent(o); if (Array.isArray(e)) s += e[0]; }
  return s;
}
const attempt = (f) => { try { return show(f()); } catch (e) { return e.name + ": " + e.message; } };
export function change(list) {
  const [p, b, g] = list, out = [];
  // (The read-only write's message names no object here: `of object` instead of `of object '#<Part>'`; only its name is compared.)
  try { p.serial = 99; out.push("wrote"); } catch (e) { out.push(e.name, show(p.serial)); }
  out.push(attempt(() => { g.teeth = 20; return g.teeth; }));
  out.push(attempt(() => delete b.origin), show(readOrigin(b)), "origin" in b);
  Object.defineProperty(p, "extent", { value: [7, 8], configurable: true, enumerable: true });
  out.push(show(readExtent(p)));
  b.extra = 1;
  out.push(show(readSerial(b)), show(readOrigin(g)), Object.keys(p).join(","), Object.keys(b).join(","), Object.getOwnPropertyNames(g).join(","));
  out.push(JSON.stringify(Object.getOwnPropertyDescriptor(p, "serial")), JSON.stringify(Object.getOwnPropertyDescriptor(g, "teeth")));
  return out.join(" ");
}
