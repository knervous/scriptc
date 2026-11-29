// A JSDoc callback type is not a run-time contract: the callback sees the argument it was given (js-boundary-jsdoc-callback.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
/** @param {(n: number) => string} cb */
export function each(cb, x) { return cb(x); }
export function run(x) { return each((n) => show(n), x); }
