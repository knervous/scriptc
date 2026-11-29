// A JavaScript array literal of numbers, held unboxed, takes a non-number write: the element is stored, numeric reads of the other elements still see numbers, and the array keeps its length (js-boundary-number-array.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export class Mat { constructor() { this.elements = [1, 0, 0, 1]; } }
export function put(m, x) { const e = m.elements; e[1] = x; return show(e[0] * 2) + " " + show(e[1]) + " " + show(e[3] + e[0]) + " " + e.length; }
export function grow(m, x) { const e = m.elements; e.push(x); return show(e[4]) + " " + show(e[0] + e[3]) + " " + e.join(","); }
