// Configurable data properties that are not writable, defined by JavaScript constructors on `this`, read at shared
// sites by constant key, computed key and a method's own `this`; then, one instance at a time, redefined (constant
// and computed keys, defineProperties, Reflect.defineProperty), made writable and written, deleted (the prototype's
// value shows through) and re-created by assignment.
export class Panel {
  constructor(title) {
    const frame = { w: 2, h: 3 };
    Object.defineProperties(this, {
      frame: { configurable: true, enumerable: true, value: frame },
      grip: { configurable: true, value: "grip" },
      seal: { value: 1 },
    });
    this.title = title;
  }
  area() { const f = this.frame; return typeof f === "object" ? f.w * f.h : String(f); }
  gripOf() { return this.grip; }
}
export class Dialog extends Panel { constructor(t) { super(t); this.modal = true; } }
export class Toast extends Panel { }
Panel.prototype.frame = "proto-frame";
const readFrame = (o) => o.frame, readGrip = (o) => o.grip;
const show = (v) => v === undefined ? "u" : typeof v === "object" && v !== null ? `${v.w}x${v.h}` : String(v);
const name = (e) => e instanceof TypeError ? "TypeError" : "other";
const attempt = (f) => { try { return show(f()); } catch (e) { return name(e); } };
export function run() {
  const a = new Panel("a"), b = new Dialog("b"), c = new Toast("c"), d = new Panel("d"), e = new Dialog("e");
  const list = [a, b, c, d, e], out = [], key = ["fr", "ame"].join("");
  const look = (label) => out.push(`${label} ${list.map((o) => `${show(readFrame(o))}/${show(o[key])}/${o.area()}/${readGrip(o)}`).join(" ")}`);
  let sum = 0;
  for (let r = 0; r < 500; r++) for (const o of list) { const f = readFrame(o); if (typeof f === "object") sum += f.w; }
  out.push(`hot ${sum}`);
  look("start");
  out.push(`define ${attempt(() => Object.defineProperty(a, "frame", { value: { w: 5, h: 5 } }).frame)}`);
  look("after a");
  out.push(`computed ${attempt(() => Object.defineProperty(b, key, { value: { w: 6, h: 1 } }).frame)}`);
  out.push(`properties ${attempt(() => Object.defineProperties(c, { frame: { value: { w: 7, h: 2 } }, grip: { value: "g2" } }).frame)}`);
  out.push(`reflect ${Reflect.defineProperty(d, "frame", { value: { w: 8, h: 3 } })} ${Reflect.defineProperty(d, "seal", { value: 2 })} ${d.seal}`);
  look("after b c d");
  out.push(`write before ${attempt(() => { e.frame = { w: 1, h: 1 }; return e.frame; })} ${Reflect.set(e, "frame", 0)}`);
  out.push(`writable ${attempt(() => Object.defineProperty(e, "frame", { writable: true }).frame)}`);
  out.push(`writes ${attempt(() => { e.frame = { w: 9, h: 1 }; return e.frame; })} ${attempt(() => { e[key] = { w: 9, h: 2 }; return e[key]; })} ${Reflect.set(e, "frame", { w: 9, h: 3 })} ${show(e.frame)} ${attempt(() => Object.assign(e, { frame: { w: 9, h: 4 } }).frame)}`);
  look("after e");
  out.push(`delete ${attempt(() => delete a.frame)} ${show(readFrame(a))} ${"frame" in a} ${a.hasOwnProperty("frame")} ${a.area()}`);
  out.push(`recreate ${attempt(() => { a.frame = { w: 4, h: 4 }; return a.frame; })} ${JSON.stringify(Object.getOwnPropertyDescriptor(a, "frame"))}`);
  look("end");
  sum = 0;
  for (let r = 0; r < 500; r++) for (const o of list) { const f = readFrame(o); if (typeof f === "object") sum += f.w; }
  out.push(`hot ${sum}`);
  return out.join("\n");
}
