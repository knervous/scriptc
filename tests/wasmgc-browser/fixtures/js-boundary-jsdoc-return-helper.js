// A JSDoc number return type is not a run-time contract: the function returns the value it computed (js-boundary-jsdoc-return.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
/** @returns {number} */
export function back(x) { return x; }
/** @param {*} x @returns {number | undefined} */
export function maybe(x) { return x; }
export function viaCall(x) { return show(back(x)) + " " + show(maybe(x)); }
