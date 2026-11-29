// Number slots the BigInt proof does not see written: a field under a computed key, a JSDoc number parameter of a
// function called through a function value, and bindings written by destructuring.
class Slot { constructor() { this.value = 0; this.weight = 1; } read() { return [this.value, this.weight]; } }
function keyed(o, k, a, b) { o[k] = a * b; return o.read(); }
/** @param {number} n */
function squared(n) { return n * n; }
function apply(f, x) { return f(x); }
function callback(a, b) { return [apply(squared, a * b)]; }
function destructured(a, b) { let s = 0, t = 0; [s, t] = [a * b, a - b]; return [s, t]; }
const show = (v) => v.map((x) => (typeof x === "bigint" ? `${x}n` : String(x))).join(",");
export function runAll(a, b) {
  const cases = [["keyed", () => keyed(new Slot(), "value", a, b)], ["callback", () => callback(a, b)], ["destructured", () => destructured(a, b)]];
  const out = [];
  for (let i = 0; i < cases.length; i++) {
    const name = cases[i][0], f = cases[i][1];
    try { out.push(`${name} ${show(f())}`); } catch (e) { out.push(`${name} threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  }
  return out.join("\n");
}
