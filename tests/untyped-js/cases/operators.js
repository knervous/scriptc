// @ts-nocheck
// The operators on untyped operands: two numbers, and operands whose conversion runs code that drops the only reference to them.
const id = (x) => x, values = [0, -0, 1, -1.5, NaN, Infinity, 4294967296, "2", "x", true, null, undefined, 10n];
const ops = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b, "**": (a, b) => a ** b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b,
  "&": (a, b) => a & b, "|": (a, b) => a | b, "^": (a, b) => a ^ b, "<<": (a, b) => a << b, ">>": (a, b) => a >> b, ">>>": (a, b) => a >>> b };
const text = (f) => { try { const v = f(); return Object.is(v, -0) ? "-0" : String(v); } catch (e) { return e.name; } };
for (const [name, op] of Object.entries(ops)) console.log(name, values.map((a) => values.map((b) => text(() => op(id(a), id(b)))).join(" ")).join("|"));
console.log("one", values.map((a) => text(() => -id(a)) + " " + text(() => ~id(a)) + " " + text(() => { let v = id(a); v++; return v; })).join("|"));
// The left operand's valueOf clears both fields before the right one is read.
const box = id({}); let made = 0;
const fresh = (n) => ({ n, valueOf() { box.a = null; box.b = null; made++; return this.n; } });
for (const [name, op] of Object.entries({ "+": () => box.a + box.b, "*": () => box.a * box.b, "<": () => box.a < box.b, "|": () => box.a | box.b })) { box.a = fresh(6); box.b = fresh(7); console.log("cleared", name, op(), box.a, box.b); }
console.log("made", made);
