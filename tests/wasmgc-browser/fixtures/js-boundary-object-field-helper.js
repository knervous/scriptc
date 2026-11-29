// A JavaScript object literal's field that started as a number holds any value an untyped write gives it (js-boundary-object-field.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function make() { return { x: 0, read() { return this.x; } }; }
export function write(x) { const o = { x: 0, y: 1 }; o.x = x; return show(o.x) + " " + show(o.y); }
