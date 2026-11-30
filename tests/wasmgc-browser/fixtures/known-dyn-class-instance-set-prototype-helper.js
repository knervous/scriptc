// A JavaScript class instance (its constructor defines a configurable property) given another prototype three ways:
// Object.setPrototypeOf, an assignment to `__proto__`, Reflect.setPrototypeOf; its own property and the new
// prototype's other member are read after each.
export class Knob { constructor() { Object.defineProperty(this, "turn", { configurable: true, enumerable: true, value: 1 }); } }
const other = { turn: "other", extra: "x" };
const tried = (f) => { try { return String(f()); } catch (e) { return e.name; } };
export function run() {
  const a = new Knob(), b = new Knob(), c = new Knob();
  return [
    `set ${tried(() => Object.setPrototypeOf(a, other) === a)} ${a.turn} ${a.extra}`,
    `proto ${tried(() => { b.__proto__ = other; return true; })} ${b.turn} ${b.extra}`,
    `reflect ${tried(() => Reflect.setPrototypeOf(c, other))} ${c.turn} ${c.extra}`,
  ].join("\n");
}
