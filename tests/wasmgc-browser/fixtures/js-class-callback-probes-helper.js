// A JavaScript class's zero-argument methods that return nothing (`refresh()`, `layout()`, `ping()`), called on the
// instance itself and on typed instances, while untyped code replaces them: on one instance (an own function), through
// the prototype, and after the name first becomes some object's key.
const log = [];
export class Widget {
  constructor(name) { this.name = name; this.count = 0; }
  refresh() { this.count++; log.push(`refresh ${this.name}`); }
  layout() { log.push(`layout ${this.name}`); }
  ping() { log.push(`ping ${this.name}`); }
  update() { this.refresh(); this.layout(); return this.count; }
}
export class Panel extends Widget {
  refresh() { this.count += 10; log.push(`panel refresh ${this.name}`); }
}
// A callback no code assigns by name: an instance gets its own one only through a computed key.
export class Meter {
  constructor(id) { this.id = id; this.ticks = 0; }
  tick() { this.ticks++; }
  step() { this.tick(); this.tick(); return this.ticks; }
}
export class Gauge extends Meter { tick() { this.ticks += 2; } }
const forIn = (o) => { const out = []; for (const k in o) out.push(k); return out.join(","); };
export function meters(name) {
  const a = new Meter(1), b = new Meter(2), g = new Gauge(3);
  const before = `${a.step()} ${b.step()} ${g.step()}`;
  b[name] = function () { this.ticks += 100; };
  const plain = { [name]: 1 };
  // After the name is some object's key: an instance with no bag, one created now, one with its own function, a subclass.
  const c = new Meter(4);
  const after = `${a.step()} ${b.step()} ${c.step()} ${g.step()}`;
  g[name] = function () { this.ticks += 1000; };
  return `${before} ${after} ${g.step()} ${a.step()} | ${Object.keys(a)} ${Object.keys(b)} ${Object.keys(c)} ${Object.keys(g)} ${Object.keys(plain)} | ${forIn(a)} ${forIn(b)} ${forIn(g)}`;
}
const keys = (w) => `${Object.keys(w).join(",")}|${(() => { const out = []; for (const k in w) out.push(k); return out.join(","); })()}`;
export function run() {
  const a = new Widget("a"), b = new Widget("b"), p = new Panel("p");
  const out = [];
  out.push(keys(a));
  out.push(`${a.update()} ${b.update()} ${p.update()}`);
  // An own function on one instance.
  b.refresh = function () { log.push(`own refresh ${this.name}`); };
  out.push(`${a.update()} ${b.update()} ${p.update()} ${keys(b)} ${keys(a)}`);
  // A name nobody has used as a key yet, then some unrelated object's key, then an own property of one instance.
  a.ping(); p.ping();
  const other = /** @type {any} */ ({});
  other["pi" + "ng"] = 1;
  a.ping();
  /** @type {any} */ (p).ping = () => log.push("own ping");
  a.ping(); p.ping();
  // Through the prototype: every instance without its own.
  const original = Widget.prototype.layout;
  Widget.prototype.layout = function () { log.push(`proto layout ${this.name}`); };
  out.push(`${b.update()} ${p.update()} ${a.update()}`);
  Widget.prototype.layout = original;
  out.push(`${b.update()} ${a.update()}`);
  // A null receiver typed as the class.
  const none = /** @type {Widget} */ (/** @type {unknown} */ (null));
  try { none.refresh(); out.push("no throw"); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  out.push(keys(p));
  return `${out.join(" ; ")}\n${log.join(",")}`;
}
