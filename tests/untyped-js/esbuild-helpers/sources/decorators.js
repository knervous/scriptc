// Standard decorators on every kind of member, a class decorator with an initializer, and a bound method.
const log = [];
function logged(value, ctx) {
  log.push(`decorate ${ctx.kind} ${String(ctx.name)}${ctx.static ? " static" : ""}${ctx.private ? " private" : ""}`);
  if (ctx.kind === "method") return function (...args) { log.push(`call ${String(ctx.name)}`); return value.call(this, ...args); };
  if (ctx.kind === "field") return (initial) => { log.push(`init ${String(ctx.name)} ${initial}`); return initial * 10; };
  if (ctx.kind === "accessor") return { get() { log.push(`get ${String(ctx.name)}`); return value.get.call(this); }, set(v) { log.push(`set ${String(ctx.name)} ${v}`); value.set.call(this, v + 1); } };
  if (ctx.kind === "class") ctx.addInitializer(function () { log.push(`class ready ${this.name}`); });
  return undefined;
}
function bound(value, ctx) { ctx.addInitializer(function () { this[ctx.name] = this[ctx.name].bind(this); }); }
@logged
class Meter {
  @logged count = 2;
  @logged accessor level = 3;
  @logged static unit = 5;
  #secret = 7;
  @logged get secret() { return this.#secret; }
  @logged @bound twice() { return this.count * 2; }
  @logged static make() { return new Meter(); }
  @logged #hidden() { return "hidden " + this.#secret; }
  reveal() { return this.#hidden(); }
}
const m = Meter.make();
console.log(m.count, m.level, Meter.unit, m.secret);
m.level = 10;
console.log(m.level);
const t = m.twice;
console.log(t(), m.reveal(), Object.keys(m).join(","));
console.log(log.join("\n"));
