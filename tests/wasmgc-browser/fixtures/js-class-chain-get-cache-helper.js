// Methods read through an instance's property bag (a method name some code also assigns on an instance or reads on a
// prototype), at sites that run many times; then the chains change: a prototype's method is replaced, a subclass's
// prototype gains an override and loses it, a getter takes a method's place and a data property takes the getter's, a
// prototype is replaced by another class's, an instance gets an own function and loses it. Every read and call answers
// as JavaScript does.
export class Gear {
  constructor(n) { this.n = n; Object.defineProperty(this, "tag", { value: `g${n}`, enumerable: true }); }
  spin() { return `spin ${this.n}`; }
  turn() { return this.spin(); }
  ping() { return this.hook(); }
  hook() { return "base hook"; }
  setHook(fn) { this.hook = fn; return this; }
  clearHook() { Reflect.deleteProperty(this, "hook"); return this; }
}
export class Cog extends Gear { spin() { return `cog spin ${this.n}`; } }
export class Pin extends Gear {}
export class Nut extends Pin {}
export class Bolt { constructor(n) { this.n = n; } spin() { return `bolt spin ${this.n}`; } turn() { return this.spin(); } }
const kind = (v) => (v === undefined ? "-" : typeof v === "function" ? "fn" : String(v));
function turns(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].turn(); if (r === rounds - 1) s += v + "; "; } return s.trim(); }
function pings(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].ping(); if (r === rounds - 1) s += v + "; "; } return s.trim(); }
function reads(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].spin; if (r === rounds - 1) s += kind(v) + " "; } return s.trim(); }
export function run() {
  const pins = [new Pin(1), new Pin(2)], nuts = [new Nut(3)], mixed = [new Gear(0), new Cog(4), new Pin(5), new Nut(6), new Bolt(7)];
  const out = [];
  const step = (label) => out.push(`${label}: ${turns(pins, 40)} | ${turns(nuts, 40)} | ${turns(mixed, 3)} | ${pings(pins, 40)} | ${reads(mixed, 3)}`);
  step("warm");
  const base = Gear.prototype.spin;
  Gear.prototype.spin = function () { return `patched ${base.call(this)}`; };
  step("base replaced");
  Pin.prototype.spin = function () { return `pin spin ${this.n}`; };
  step("pin override");
  Reflect.deleteProperty(Pin.prototype, "spin");
  step("pin override gone");
  Object.defineProperty(Gear.prototype, "spin", { configurable: true, get() { return () => "from getter"; } });
  step("getter");
  Object.defineProperty(Gear.prototype, "spin", { configurable: true, writable: true, value: base });
  step("data again");
  Object.setPrototypeOf(Pin.prototype, Cog.prototype);
  step("pin under cog");
  pins[0].setHook(() => "own hook");
  step("own hook");
  pins[0].clearHook();
  step("own hook gone");
  Gear.prototype.hook = () => "patched hook";
  step("hook replaced");
  return out.join("\n");
}
