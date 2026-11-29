// A parameter whose default is a number returns any argument an untyped caller passes (js-boundary-ret-default-param.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function orZero(x = 0) { return x; }
export function viaCall(x) { return show(orZero(x)); }
