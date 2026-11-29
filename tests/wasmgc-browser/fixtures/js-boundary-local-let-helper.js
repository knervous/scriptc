// A JavaScript local that started as a number holds any value an untyped write gives it, and compound updates follow JavaScript (js-boundary-local-let.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function hold(x) { let n = 0; n = x; return show(n); }
export function bump(x) { let n = 0; n = x; n += 1; return show(n); }
export function between(x) { let n = 1; n = n * 2; n = x; const seen = show(n); n = 4; return seen + " then " + show(n * 2); }
export function unpack(x) { let [n] = [0]; n = x; return show(n); }
