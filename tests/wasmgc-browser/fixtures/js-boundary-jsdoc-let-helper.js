// A JSDoc number type on a JavaScript let is not a run-time contract: the let holds any value written to it (js-boundary-jsdoc-let.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function hold(x) { /** @type {number} */ let n = 0; n = x; return show(n); }
export function captured() { /** @type {number | undefined} */ let n; return { set(x) { n = x; }, look() { return show(n); } }; }
