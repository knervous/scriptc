// Increment and decrement of a JavaScript let that started as a number follow JavaScript for every value an untyped write gives it (js-boundary-increment.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function inc(x) { let n = 0; n = x; n++; return show(n); }
export function dec(x) { let n = 0; n = x; --n; return show(n); }
export function old(x) { let n = 0; n = x; const was = n++; return show(was) + " " + show(n); }
