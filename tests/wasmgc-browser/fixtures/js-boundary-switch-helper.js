// A switch on a number compares its case values with strict equality, whatever an untyped value gives a case (js-boundary-switch.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function pick(x) { const t = { r: x }; const r = t.r; switch (Math.max(3, 0)) { case r: return "matched " + show(r); case 3: return "three"; default: return "none"; } }
export function first(x) { const n = 1 * 3; switch (n) { case x: return "x"; case 3: return "3"; } return "none"; }
