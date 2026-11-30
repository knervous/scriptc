// Reads of a name that more classes hold than a reader's class-index tests take (a base class's field, which eight
// subclasses inherit, and an unrelated class's field), mixed with instances of classes that lack it, at sites that run
// many times; then the lacking classes' chains change: a prototype gains the name (an assignment, a getter) and loses
// it, a prototype is replaced by another class's prototype that later gains the name, an instance gets an own property
// and loses it (a deletion from a bag, after which the holders' field tests are skipped). Every read answers as
// JavaScript does.
export class Panel { constructor(n) { this.extent = `extent ${n}`; this.n = n; } }
export class P1 extends Panel {}
export class P2 extends Panel {}
export class P3 extends Panel {}
export class P4 extends Panel {}
export class P5 extends P4 {}
export class P6 extends P4 {}
export class P7 extends P1 {}
export class P8 extends P2 {}
export class Sheet { constructor() { this.extent = "sheet extent"; } }
export class Note { constructor(n) { this.n = n; } }
export class Memo extends Note {}
const show = (v) => (v === undefined ? "-" : String(v));
function extents(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].extent; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
export function run() {
  const holders = [new Panel(0), new P1(1), new P2(2), new P3(3), new P4(4), new P5(5), new P6(6), new P7(7), new P8(8), new Sheet()];
  const notes = [new Note(10), new Note(11)], memos = [new Memo(12)], out = [];
  const mixed = [...holders, ...notes, ...memos];
  const step = (label) => {
    out.push(`${label}: notes ${extents(notes, 40)} | memos ${extents(memos, 40)} | mixed ${extents(mixed, 3)}`);
  };
  step("warm");
  Note.prototype.extent = "note proto";
  step("note proto gains");
  delete Note.prototype.extent;
  step("note proto loses");
  Object.defineProperty(Memo.prototype, "extent", { configurable: true, get() { return "memo getter"; } });
  step("memo getter");
  Object.defineProperty(Memo.prototype, "extent", { configurable: true, writable: true, value: "memo data" });
  step("memo data");
  delete Memo.prototype.extent;
  step("memo loses");
  Object.setPrototypeOf(Memo.prototype, Panel.prototype);
  step("memo under panel");
  Panel.prototype.extent = "panel proto";
  step("panel proto gains");
  notes[1].extent = "own note";
  step("own");
  delete notes[1].extent;
  step("own gone");
  Reflect.deleteProperty(Panel.prototype, "extent");
  step("panel proto loses");
  return out.join("\n");
}
