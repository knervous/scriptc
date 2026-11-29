// A method returning a field that the constructor set to a number returns any value an untyped write stored there (js-boundary-ret-field.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export class Cell { constructor() { this.v = 0; } val() { return this.v; } twice() { return this.v * 2; } }
export function store(c, x) { c.v = x; return show(c.val()); }
