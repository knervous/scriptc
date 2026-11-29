// A JSDoc number field type is not a run-time contract: the field holds any value written to it (js-boundary-jsdoc-field.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export class Spot {
  constructor() {
    /** @type {number} */
    this.x = 0;
  }
  get() { return this.x; }
}
export function put(s, x) { s.x = x; return show(s.x) + " " + show(s.get()); }
