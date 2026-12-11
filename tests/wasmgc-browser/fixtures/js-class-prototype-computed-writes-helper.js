// @ts-nocheck
// Members written onto a class's prototype by computed name, as a library adds chained methods and swizzles to its base
// class: new methods by prefixed names (`'set' + upper`), a whole object of accessors
// (Object.defineProperties), and definitions that replace members, by a prefixed name and by a name known only at run
// time. A member a definition replaces runs the replacement; every other member runs its own body.
export class Cell {
  constructor(v) { this.v = v; }
  currentMode() { return "none"; }
  setX(x) { this.v = x; return "own setX"; }
  get size() { return 1; }
  label() { return "cell " + this.v; }
}
export class Tip extends Cell {
  label() { return "tip " + super.label(); }
}
const upper = ["Y", "W"];
for (let i = 0; i < upper.length; i++) {
  const name = upper[i];
  Cell.prototype["set" + name] = function (x) { this.v = x * 10; return "chained set" + name; };
  Cell.prototype["flip" + name] = function () { return "flip" + name + " " + this.v; };
}
const proto = {};
for (const s of ["xy", "yx"]) proto[s] = { get() { return s + ":" + this.v; }, configurable: true };
Object.defineProperties(Cell.prototype, proto);
export function run(log, runtimeName) {
  const n = new Cell(2), l = new Tip(3);
  log([n.currentMode(), n.setX(4), n.v, n.setY(5), n.v, n.flipW(), n.xy, n.size, n.label(), l.label()].join(" | "));
  // A prefixed name that is a member's: replaced from here on.
  Object.defineProperty(Cell.prototype, "set" + "X", { value: function (x) { this.v = -x; return "defined setX"; }, writable: true, configurable: true });
  // A name the program knows only now: likewise.
  Object.defineProperty(Cell.prototype, runtimeName, { value: function () { return "replaced " + runtimeName; }, writable: true, configurable: true });
  log([n.setX(6), n.v, l.setX(7), l.v, n.currentMode(), l.currentMode(), n.label(), l.label()].join(" | "));
  // A getter replaced under a name built at run time.
  Object.defineProperty(Cell.prototype, ["si", "ze"].join(""), { get() { return 2; }, configurable: true });
  log([n.size, l.size].join(" | "));
}
