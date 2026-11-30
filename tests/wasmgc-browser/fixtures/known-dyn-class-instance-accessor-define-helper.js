// An accessor defined on a JavaScript class instance in place of a configurable data property its constructor defined
// (a constant key and a computed one), and a read site that ran many times before it.
export class Lens {
  constructor() {
    Object.defineProperties(this, {
      focus: { writable: true, enumerable: true, configurable: true, value: 1 },
      zoom: { writable: true, enumerable: true, configurable: true, value: 2 },
    });
  }
}
function sum(list, rounds) { let s = 0; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) s += list[i].focus; return s; }
function define(o, k, d) { try { Object.defineProperty(o, k, d); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
export function run() {
  const a = new Lens(), b = new Lens(), out = [];
  const key = ["zo", "om"].join("");
  out.push(`warm ${sum([a, b], 50)}`);
  out.push(`getter ${define(a, "focus", { get() { return 10; }, configurable: true, enumerable: true })} ${a.focus} ${b.focus} ${sum([a, b], 50)}`);
  out.push(`computed ${define(a, key, { get() { return "got zoom"; }, configurable: true })} ${a.zoom} ${b.zoom}`);
  out.push(`data again ${define(a, "focus", { value: 3, writable: true, enumerable: true, configurable: true })} ${a.focus} ${sum([a, b], 50)}`);
  return out.join("\n");
}
