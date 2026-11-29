// A JavaScript array literal of numbers holds any value an untyped write stores in it, and its callbacks see that value (js-boundary-array-element.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function slot(x) { const a = [0, 1]; a[0] = x; a.push(x); return show(a[0]) + " " + show(a[2]) + " " + a.length; }
export function mapped(x) { const a = [0]; a[0] = x; return a.map((e) => show(e)).join(","); }
export function summed(x) { const a = [1, 2]; a[1] = x; return show(a.reduce((s, e) => s + e, 0)); }
export function iterated(x) { const a = [0]; a[0] = x; let out = ""; for (const e of a) out += show(e); return out; }
