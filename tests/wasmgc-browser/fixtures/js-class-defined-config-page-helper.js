// Class instances whose constructor defines configurable, non-writable properties, handed to the page: the page
// redefines one with a new value, fails to redefine a fixed one, deletes one, writes to one; compiled code reads each
// back, and the page lists the keys.
export class Slate {
  constructor() {
    this.label = "slate";
    Object.defineProperties(this, {
      mark: { configurable: true, enumerable: true, value: "m0" },
      note: { configurable: true, value: "n0" },
      pin: { enumerable: true, value: "p0" },
    });
  }
}
const readMark = (o) => o.mark, readNote = (o) => o.note;
const attempt = (f) => { try { f(); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } };
export function run(page) {
  const s = new Slate(), t = new Slate(), out = [];
  for (let i = 0; i < 1000; i++) { readMark(s); readMark(t); }
  out.push(`keys ${page.keys(s)}`);
  out.push(`define ${page.define(s, "mark", "m1")} ${readMark(s)} ${readMark(t)}`);
  out.push(`define fixed ${page.define(s, "pin", "p1")} ${page.reflectDefine(s, "pin", "p1")} ${s.pin}`);
  out.push(`define writable ${page.define(t, "note", "n1", true)} ${readNote(t)} ${attempt(() => page.mutate(t))}`);
  out.push(`delete ${attempt(() => page.deleteKey(s, "note"))} ${readNote(s)} ${readNote(t)} ${Object.getOwnPropertyNames(s).join(",")}`);
  out.push(`keys ${page.keys(s)} | ${page.keys(t)}`);
  return out.join("\n");
}
