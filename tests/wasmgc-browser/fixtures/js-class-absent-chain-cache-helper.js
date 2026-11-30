// Reads of names a class's instances lack, at sites that run many times, then the prototype chains change under them:
// a prototype gains the name (an assignment, a getter, Reflect.defineProperty, a static method's `this.prototype`
// write), a getter becomes a data property, a name is added and deleted, a prototype is replaced (Object.setPrototypeOf,
// `__proto__`) by an object that later gains the name or has it. Every read answers as JavaScript does.
let made = 0;
export class Base {
  constructor() { Object.defineProperty(this, "uid", { value: ++made, enumerable: true }); this.w = 1; }
  static mark() { this.prototype.stamp = `stamped ${this.name}`; }
}
export class Mid extends Base {}
export class Leaf extends Mid {}
export class Lone { constructor() { Object.defineProperty(this, "uid", { value: ++made, enumerable: true }); } }
export class Holder { constructor() { this.flag = "own field"; this.tint = "own tint"; this.stamp = "own stamp"; this.late = "own late"; } }
const show = (v) => (v === undefined ? "-" : typeof v === "function" ? "fn" : String(v));
// One site per name, each run many times (so its caches fill) before the chains change.
function flags(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].flag; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function tints(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].tint; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function stamps(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].stamp; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function shades(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].shade; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
// A name read only on one class's instances keeps its cached chain between reads (a name read on several classes' re-walks).
function lates(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].late; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function solo() {
  const leaves = [new Leaf(), new Leaf()], out = [];
  const step = (label) => out.push(`${label}: ${lates(leaves, 40)}`);
  new Holder();
  step("solo warm");
  Mid.prototype.late = "mid late";
  step("solo mid gains");
  delete Mid.prototype.late;
  step("solo mid loses");
  Object.defineProperty(Base.prototype, "late", { configurable: true, get() { return "base getter"; } });
  step("solo base getter");
  delete Base.prototype.late;
  step("solo getter gone");
  const swap = Object.create(Mid.prototype);
  Object.setPrototypeOf(Leaf.prototype, swap);
  step("solo swapped");
  swap.late = "swap late";
  step("solo swap gains");
  Object.setPrototypeOf(swap, { late: "deeper late" });
  delete swap.late;
  step("solo deeper");
  return out.join("\n");
}
export function run() {
  const list = [new Base(), new Mid(), new Leaf(), new Lone(), new Holder(), { flag: "plain", tint: "plain", stamp: "plain", shade: "plain" }];
  const out = [];
  const all = (label, rounds) => out.push(`${label}: ${flags(list, rounds)} | ${tints(list, rounds)} | ${stamps(list, rounds)} | ${shades(list, rounds)}`);
  all("warm", 60);
  Mid.prototype.flag = "mid data";
  all("mid data", 3);
  Object.defineProperty(Leaf.prototype, "tint", { configurable: true, get() { return "leaf getter"; } });
  all("leaf getter", 3);
  Object.defineProperty(Leaf.prototype, "tint", { configurable: true, writable: true, value: "leaf data" });
  all("getter to data", 3);
  Base.prototype.shade = "added";
  all("added", 3);
  delete Base.prototype.shade;
  all("deleted", 3);
  Lone.prototype.flag = "assigned";
  all("assigned", 3);
  Reflect.defineProperty(Base.prototype, "tint", { configurable: true, writable: true, value: "base defined" });
  all("defined", 3);
  Mid.mark();
  all("static", 3);
  const extra = {}, extra2 = {};
  Object.setPrototypeOf(Lone.prototype, extra);
  all("set proto", 3);
  extra.shade = "via extra";
  all("extra gains", 3);
  Object.setPrototypeOf(Holder.prototype, extra2);
  extra2.shade = "via extra2";
  all("holder proto", 3);
  const extra3 = { stamp: "via extra3" };
  Object.setPrototypeOf(extra, extra3);
  all("deeper proto", 3);
  const extra4 = { tint: "via extra4" };
  extra3.__proto__ = extra4;
  all("__proto__", 3);
  Base.prototype.stamp = "base stamp";
  all("base stamp", 3);
  out.push(solo());
  return out.join("\n");
}
