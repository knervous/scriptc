// An inferred number return of a JavaScript function returns whatever an untyped write stored in the returned let (js-boundary-ret-let.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function passOn(x) { let n = 0; n = x; return n; }
export const arrow = (x) => { let n = 1.5; n = x; return n; };
export function viaCall(x) { const r = passOn(x); return show(r); }
