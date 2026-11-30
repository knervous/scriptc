// Redefining data properties a class's constructor defines: a configurable one takes a new value and loses its
// writability, from outside and from the class's own method (`this`, a constant key and a computed one); a
// non-configurable one refuses (a TypeError from Object.defineProperty, false from Reflect.defineProperty). Other
// instances keep their own.
export class Lens {
  constructor() {
    Object.defineProperties(this, {
      focus: { writable: true, enumerable: true, configurable: true, value: 1 },
      zoom: { writable: true, enumerable: true, configurable: true, value: 2 },
      mount: { enumerable: true, value: "mount" },
    });
  }
  refocus(v) { Object.defineProperty(this, "focus", { value: v }); return this.focus; }
  reset(key, v) { Object.defineProperty(this, key, { value: v, writable: true }); return this[key]; }
}
const show = (d) => d === undefined ? "-" : "get" in d ? `accessor/${d.enumerable ? "e" : ""}${d.configurable ? "c" : ""}` : `${d.value}/${d.writable ? "w" : ""}${d.enumerable ? "e" : ""}${d.configurable ? "c" : ""}`;
function define(o, k, d) { try { Object.defineProperty(o, k, d); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
export function run() {
  const a = new Lens(), b = new Lens(), out = [];
  const key = ["zo", "om"].join("");
  out.push(`value ${define(a, "focus", { value: 3 })} ${a.focus} ${b.focus} ${show(Object.getOwnPropertyDescriptor(a, "focus"))}`);
  out.push(`computed ${define(a, key, { value: 4, enumerable: false })} ${a.zoom} ${b.zoom} ${Object.keys(a).join(",")} ${show(Object.getOwnPropertyDescriptor(a, "zoom"))}`);
  out.push(`method ${a.refocus(5)} ${a.reset(key, 6)} ${a.reset("focus", 7)} ${show(Object.getOwnPropertyDescriptor(a, "focus"))} ${show(Object.getOwnPropertyDescriptor(a, "zoom"))}`);
  out.push(`read-only ${define(b, "focus", { writable: false })} ${show(Object.getOwnPropertyDescriptor(b, "focus"))}`);
  try { b.focus = 9; out.push(`write after ${b.focus}`); } catch (e) { out.push(`write after ${e instanceof TypeError ? "TypeError" : "other"} ${b.focus}`); }
  out.push(`mount value ${define(a, "mount", { value: "other" })} ${a.mount}`);
  out.push(`mount accessor ${define(a, "mount", { get() { return 1; } })} ${a.mount}`);
  out.push(`mount same ${define(a, "mount", { value: "mount" })} ${a.mount}`);
  out.push(`reflect ${Reflect.defineProperty(a, "mount", { value: "x" })} ${Reflect.defineProperty(b, "zoom", { value: 7 })} ${b.zoom}`);
  return out.join("\n");
}
