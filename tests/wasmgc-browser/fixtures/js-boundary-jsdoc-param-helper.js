// A JSDoc number parameter type is not a run-time contract: the function sees the argument it was given (js-boundary-jsdoc-param.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
/** @param {number} x */
export function seen(x) { return show(x); }
/** @param {number} x @param {number} [y] */
export function pair(x, y) { return show(x) + " " + show(y); }
export function viaCall(x) { return seen(x) + " / " + pair(x, x); }
