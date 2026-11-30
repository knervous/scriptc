// Writes to properties a class's constructor defines: a writable one (read back, also by a method through `this`), a
// non-writable one in strict code (a TypeError) and through Reflect.set (false), through untyped receivers.
export class Meter {
  constructor() {
    Object.defineProperties(this, {
      level: { writable: true, enumerable: true, configurable: true, value: 1 },
      unit: { enumerable: true, configurable: true, value: "m" },
      fixed: { value: "fixed" },
    });
  }
  bump() { return this.level + 1; }
}
function write(o, k, v) { try { o[k] = v; return "wrote"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
function setLevel(o, v) { o.level = v; return o.level; }
export function run() {
  const m = new Meter(), out = [];
  out.push(`level ${setLevel(m, 5)} bump ${m.bump()}`);
  out.push(`unit ${write(m, "unit", "km")} ${m.unit}`);
  out.push(`fixed ${write(m, "fixed", "x")} ${m.fixed}`);
  out.push(`reflect ${Reflect.set(m, "level", 9)} ${Reflect.set(m, "unit", "cm")} ${Reflect.set(m, "fixed", "y")} | ${m.level} ${m.unit} ${m.fixed}`);
  const other = new Meter();
  out.push(`other ${other.level} ${other.unit} ${other.fixed}`);
  return out.join("\n");
}
