// Untyped member reads and writes over a class hierarchy whose classes share property names: fields, getters and
// setters, overrides in some subclasses and not others, and receivers that are no class instance at all.
class Base {
  constructor(id) { this.id = id; this.type = "Base"; this._v = 0; }
  get version() { return this._v; }
  set version(v) { this._v = v * 2; }
  get label() { return "base:" + this.id; }
  describe(prefix) { return prefix + "B" + this.id; }
  twice(x) { return this.describe(x) + this.describe(x); }
}
class Mid extends Base {
  constructor(id) { super(id); this.type = "Mid"; this.extra = id * 10; }
  get label() { return "mid:" + this.id; }
  describe(prefix) { return prefix + "M" + this.id + "/" + super.describe(""); }
}
class Leaf extends Mid {
  constructor(id) { super(id); this.type = "Leaf"; }
  get version() { return -this._v; }
  set version(v) { this._v = v * 3; }
}
class Side extends Base {
  constructor(id) { super(id); this.type = "Side"; }
  get version() { return this._v + 0.5; }
  set version(v) { this._v = v + 1000; }
}
class Other {
  constructor() { this.type = "Other"; this.id = "o"; }
  describe(prefix) { return prefix + "O"; }
  get label() { return "other"; }
}
class Plain { constructor() { this.version = -1; this.type = 7; } }

const readType = (o) => o.type, readLabel = (o) => o.label, readVersion = (o) => o.version, readExtra = (o) => o.extra;
const writeVersion = (o, v) => { o.version = v; }, writeType = (o, v) => { o.type = v; };

export function run() {
  const all = [new Base(1), new Mid(2), new Leaf(3), new Side(4), new Other(), new Plain(), { type: "literal", label: "lit", version: 9 },
    [1, 2], "str", 42, null, undefined];
  const out = [];
  const show = (v) => v === undefined ? "u" : v === null ? "n" : String(v);
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 6; i++) writeVersion(all[i], r + i);
  }
  out.push(all.map((o) => o === null || o === undefined ? "-" : show(readType(o))).join(","));
  out.push(all.map((o) => o === null || o === undefined ? "-" : show(readLabel(o))).join(","));
  out.push(all.map((o) => o === null || o === undefined ? "-" : show(readVersion(o))).join(","));
  out.push(all.map((o) => o === null || o === undefined ? "-" : show(readExtra(o))).join(","));
  // Untyped method calls over the same receivers (an own function-valued expando shadows the class's method).
  const callDescribe = (o, p) => o.describe(p), callTwice = (o) => o.twice("t");
  all[0].describe2 = 1;
  const own = new Side(5); own.describe = (p) => "own:" + p;
  out.push([...all.slice(0, 5), own, { describe: (p) => "lit:" + p }].map((o) => callDescribe(o, ">")).join(","));
  out.push([all[0], all[1], all[2], all[3]].map(callTwice).join(","));
  try { callDescribe(all[5], "x"); } catch (e) { out.push(e.name); }
  // An instance's own expando shadows nothing a class declares; a write of a declared field stays a field.
  const m = all[1];
  m.label2 = "own";
  writeType(m, "retyped");
  out.push(readType(m), m.label2, readLabel(m), Object.keys(m).join(","));
  // A getter without a setter (Other's label): the write is refused (strict code: a TypeError) and the getter still answers.
  try { all[4].label = "x"; out.push("written"); } catch (e) { out.push(e.name, readLabel(all[4])); }
  try { readType(null); } catch (e) { out.push(e.name); }
  return out.join("\n");
}
