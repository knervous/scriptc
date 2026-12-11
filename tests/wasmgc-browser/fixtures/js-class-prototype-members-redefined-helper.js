// @ts-nocheck
// A decorator helper's pattern in small (esbuild's __decorateElement): the member's descriptor read off the class's
// prototype, its function wrapped, the descriptor defined back, and the member read through instances.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
export class Meter {
  constructor(n) { this.n = n; }
  get current() { return this.n; }
  set current(v) { this.n = v; }
  twice() { return this.n * 2; }
  plain() { return "plain" + this.n; }
}
// A subclass bound by `var`: its own members use `super` (the base's, redefined), and are redefined in turn.
export var Sub = class extends Meter {
  get bumped() { return super.current + 1; }
  get current() { return super.current * 10; }
  set current(v) { super.current = v; }
  twice() { return super.twice() + 1; }
};
let calls = 0;
function decorate(target, name, key, wrap) {
  target = target.prototype;
  const desc = __getOwnPropDesc(target, name);
  desc[key] = wrap(desc[key]);
  __defProp(target, name, desc);
}
decorate(Meter, "current", "get", (get) => function () { calls++; return get.call(this) + 100; });
decorate(Meter, "current", "set", (set) => function (v) { calls++; set.call(this, v * 2); });
decorate(Meter, "twice", "value", (m) => function () { calls++; return m.call(this) + 1000; });
decorate(Sub, "current", "get", (get) => function () { calls++; return -get.call(this); });
decorate(Sub, "twice", "value", (m) => function () { calls++; return m.call(this) + 20000; });
const id = (x) => x;
export function run(log) {
  const m = new Meter(1);
  m.current = 5;
  log(`direct ${m.current} ${m.twice()} ${m.plain()} ${m.n} ${calls}`);
  log(`untyped ${id(m).current} ${id(m).twice()} ${calls}`);
  id(m).current = 7;
  log(`untyped write ${m.n} ${calls}`);
  const s = new Sub(2);
  s.current = 3;
  log(`sub ${s.n} ${s.current} ${s.bumped} ${s.twice()} ${calls}`);
  log(`sub untyped ${id(s).current} ${id(s).twice()} ${s instanceof Meter} ${calls}`);
}
