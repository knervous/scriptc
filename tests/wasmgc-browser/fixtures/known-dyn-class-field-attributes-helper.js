// Attributes of a JavaScript class instance's fields: made read-only and non-enumerable with Object.defineProperty, then
// written, listed and read back, and given a new value through defineProperty.
export class Box { constructor() { this.x = 1; this.y = 2; } }
const show = (d) => d === undefined ? "-" : `${d.value}/${d.writable ? "w" : ""}${d.enumerable ? "e" : ""}${d.configurable ? "c" : ""}`;
const attempt = (f) => { try { f(); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } };
function write(o, k, v) { o[k] = v; }
export function run() {
  const b = new Box(), c = new Box(), out = [];
  out.push(`desc ${show(Object.getOwnPropertyDescriptor(b, "x"))}`);
  out.push(`readonly ${attempt(() => Object.defineProperty(b, "x", { writable: false }))} ${show(Object.getOwnPropertyDescriptor(b, "x"))}`);
  out.push(`write ${attempt(() => write(b, "x", 5))} ${b.x} ${c.x}`);
  out.push(`hide ${attempt(() => Object.defineProperty(b, "y", { enumerable: false }))} ${Object.keys(b).join(",")} ${JSON.stringify(b)}`);
  out.push(`value ${attempt(() => Object.defineProperty(c, "x", { value: 7 }))} ${c.x}`);
  return out.join("\n");
}
