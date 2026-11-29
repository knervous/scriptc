// A JSDoc number array parameter is not a run-time contract: its element reads see the values the array holds (js-boundary-jsdoc-element.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
/** @param {number[]} a */
export function first(a) { const e = a[0]; return show(e); }
/** @param {ArrayLike<number>} a */
export function sum2(a) { const p = a[0], q = a[1]; return show(p + q); }
/** @param {{ elements: number[] }} m */
export function lead(m) { const te = m.elements; const a11 = te[0]; return show(a11); }
export function viaJs(x) { return first([x]) + " " + sum2([x, 1]) + " " + lead({ elements: [x] }); }
