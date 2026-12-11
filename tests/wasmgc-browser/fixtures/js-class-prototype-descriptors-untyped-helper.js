// @ts-nocheck
// The classes reach the descriptor reads only as values an untyped helper holds: no `X.prototype` is spelled here, and
// no Object.getPrototypeOf of an instance, which would expose each prototype whole by another path.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
export class Gauge {
  constructor(n) { this.n = n; }
  get current() { return this.n; }
  set current(v) { this.n = v; }
  get label() { return "g" + this.n; }
  set target(v) { this.t = v; }
  twice() { return this.n * 2; }
}
export class Dial extends Gauge {
  spin() { return -this.n; }
}
// A class expression bound by `var`, as a bundler writes one.
export var Knob = class {
  get current() { return 1; }
};
const show = (d) => d === undefined ? "undefined" : typeof d !== "object" ? `non-object ${typeof d}` :
  Object.keys(d).map((k) => `${k}=${typeof d[k] === "function" ? "fn" : String(d[k])}`).join(",");
const protoOf = (cls) => cls.prototype;
const ownOf = (cls, name) => __getOwnPropDesc(protoOf(cls), name);
// As esbuild's decorator helper does: the class's prototype, its member's descriptor, then the same descriptor defined back.
function redefine(target, name) {
  target = target.prototype;
  const desc = __getOwnPropDesc(target, name);
  __defProp(target, name, desc);
  return desc;
}
// A value-history class and a subclass shaped as @dnd-kit's ValueHistory and Position: the base's getters defined back by
// a decorator helper that leaves the function (as `enumerable()` does), a class expression bound by `var` extending it
// with its own getters, a get/set pair that goes through `super`, and a method calling the base's.
function decorate(target, name, decorator) {
  target = target.prototype;
  const desc = __getOwnPropDesc(target, name);
  const replaced = decorator(desc.get, { kind: "getter", name });
  if (replaced !== undefined) desc.get = replaced;
  __defProp(target, name, desc);
}
const keep = () => undefined;
export class History {
  constructor(value) { this.defaultValue = value; this.p = undefined; this.i = value; this.c = value; }
  get current() { return this.c; }
  set current(value) { if (this.i === undefined) this.i = value; this.p = this.c; this.c = value; }
  get initial() { return this.i; }
  get previous() { return this.p; }
  reset(value = this.defaultValue) { this.p = undefined; this.i = value; this.c = value; }
}
export var Position = class extends History {
  constructor(value) { super({ x: value.x, y: value.y }); this.velocity = 0; }
  get delta() { return { x: this.current.x - this.initial.x, y: this.current.y - this.initial.y }; }
  get direction() {
    const { current, previous } = this;
    if (!previous) return null;
    return Math.abs(current.x - previous.x) > Math.abs(current.y - previous.y) ? "x" : current.y > previous.y ? "down" : "up";
  }
  get current() { return super.current; }
  set current(point) { this.velocity++; super.current = { x: point.x, y: point.y }; }
  reset(point = this.defaultValue) { super.reset(point); this.velocity = 0; }
};
export function run(log) {
  for (const name of ["current", "label", "target", "twice", "constructor", "n", "missing"]) log(`Gauge ${name} ${show(ownOf(Gauge, name))}`);
  for (const name of ["current", "twice", "spin"]) log(`Dial ${name} ${show(ownOf(Dial, name))}`);
  log(`Knob current ${show(ownOf(Knob, "current"))} ${protoOf(Knob) === protoOf(Knob)}`);
  for (const name of ["current", "label", "target", "twice"]) redefine(Gauge, name);
  const g = new Gauge(3), d = new Dial(4);
  g.current = 5;
  d.target = 6;
  log(`after ${g.current} ${g.label} ${g.twice()} ${g.t} ${d.current} ${d.label} ${d.twice()} ${d.spin()} ${d.t}`);
  // As a decorator's initializer does: the member made enumerable, which stays the prototype's.
  const host = protoOf(Gauge);
  __defProp(host, "label", { ...__getOwnPropDesc(host, "label"), enumerable: true });
  log(`enumerable ${show(ownOf(Gauge, "label"))} ${Object.keys(d).join(",")} ${d.label} ${"label" in d}`);
  for (const name of ["current", "initial", "previous"]) decorate(History, name, keep);
  for (const name of ["delta", "direction"]) decorate(Position, name, keep);
  for (const name of ["current", "delta", "direction", "reset", "initial"]) log(`Position ${name} ${show(ownOf(Position, name))}`);
  for (const name of ["current", "initial", "delta"]) log(`History ${name} ${show(ownOf(History, name))}`);
  const p = new Position({ x: 1, y: 2 });
  p.current = { x: 4, y: 6 };
  log(`position ${JSON.stringify(p.delta)} ${p.direction} ${JSON.stringify(p.previous)} ${p.velocity} ${p instanceof History}`);
  p.reset({ x: 0, y: 0 });
  log(`reset ${JSON.stringify(p.current)} ${JSON.stringify(p.delta)} ${p.direction} ${p.velocity}`);
}
