// @ts-nocheck
class Base { constructor(n) { this.n = n; } size() { return this.n; } name() { return "base"; } }
class Middle extends Base { name() { return "middle"; } }
class Leaf extends Middle { constructor(n) { super(n); this.leaf = true; } extra() { return this.size() + 1; } }
/** Objects with the names, so that the names are keys of compiled objects and the cheap answer (never a key) is off. */
class Other { constructor() { this.glow = "own glow"; this.shade = "own shade"; this.tint = "own tint"; } }
const others = [new Other(), { glow: 1, shade: 2, tint: 3 }];
const glow = (o) => o.glow, shade = (o) => o.shade, tint = (o) => o.tint;
const warm = (leaf, base) => {
  let absent = 0;
  for (let i = 0; i < 200; i++) {
    if (glow(leaf) === undefined) absent++;
    if (shade(leaf) === undefined) absent++;
    if (tint(base) === undefined) absent++;
  }
  return absent;
};
export function run(log) {
  const leaf = new Leaf(3), base = new Base(5);
  leaf.added = 1; base.added = 2;
  const show = (step) => log(`${step}: ${warm(leaf, base)} | ${glow(leaf)} ${shade(leaf)} ${tint(leaf)} | ${glow(base)} ${shade(base)} ${tint(base)} | ${leaf.size()} ${leaf.name()} ${leaf.extra()} | ${others.map(glow)}`);
  show("start");
  // A method replaced: the views are guarded from here on, and this change is one the caches must survive.
  Base.prototype.size = function () { return this.n * 10; };
  show("method replaced");
  Middle.prototype.glow = "middle glow";
  show("middle gains");
  Middle.prototype.glow = undefined;
  show("middle holds undefined");
  delete Middle.prototype.glow;
  show("middle loses");
  Base.prototype.shade = "base shade";
  show("base gains");
  delete Base.prototype.shade;
  show("base loses");
  Object.defineProperty(Leaf.prototype, "shade", { get() { return `got ${this.n}`; }, configurable: true });
  show("leaf gains a getter");
  delete Leaf.prototype.shade;
  show("leaf loses it");
  Reflect.defineProperty(Base.prototype, "tint", { value: "defined", configurable: true });
  show("base defines");
  delete Base.prototype.tint;
  show("base loses that");
  leaf.glow = "leaf's own";
  show("own");
  delete leaf.glow;
  show("own lost");
  const over = { shade: "from over" };
  Object.setPrototypeOf(Base.prototype, over);
  show("a prototype above");
  delete over.shade;
  show("it loses the name");
  over.tint = "over tint";
  show("it gains another");
}
