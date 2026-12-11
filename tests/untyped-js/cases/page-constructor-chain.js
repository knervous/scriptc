// @ts-nocheck
// A chain of classes over a page constructor: a subclass's construction runs its base class's constructor with the
// subclass's prototype already in place (new.target's), so a method that constructor calls is the subclass's override,
// and what the constructor sets stays on the instance, as in a browser.
var Base = class extends AbortController {
  constructor(name) {
    super();
    this.name = name;
    this.kind = this.describe();
  }
  describe() {
    return "base";
  }
};
// No constructor of its own: the default one passes its arguments to Base's.
var Quiet = class extends Base {
  describe() {
    return "quiet " + this.name;
  }
};
// A constructor of its own, and a third level.
var Loud = class extends Base {
  constructor(name) {
    super(name.toUpperCase());
    this.loud = true;
  }
  describe() {
    return "loud " + this.name;
  }
};
var Louder = class extends Loud {
  describe() {
    return "louder " + this.name + " " + super.describe();
  }
};

const b = new Base("b");
const q = new Quiet("q");
const l = new Loud("l");
const r = new Louder("r");
console.log(b.kind, "|", q.kind, "|", l.kind, "|", r.kind);
console.log(q instanceof Quiet, q instanceof Base, q instanceof AbortController, Object.getPrototypeOf(q) === Quiet.prototype);
console.log(r instanceof Louder, r instanceof Loud, r instanceof Base, Object.getPrototypeOf(r) === Louder.prototype, r.loud, r.name);
r.abort();
console.log(r.signal.aborted, q.signal.aborted, r.describe());
