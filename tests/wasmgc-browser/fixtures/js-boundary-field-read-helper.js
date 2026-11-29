// A JavaScript class field that started as a number and later holds another value reads as that value where the code uses it as a number: `+` concatenates a string and ToNumber converts the rest (js-boundary-field-read.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export class Gauge { constructor() { this.level = 0; } bump() { return this.level + 1; } scaled() { return this.level * 2; } }
export function set(g, x) { g.level = x; return show(g.bump()) + " " + show(g.scaled()); }
