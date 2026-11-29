// A captured JavaScript let that started as a number holds any value an untyped write gives it (js-boundary-captured-let.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function counter() { let n = 0; const set = (x) => { n = x; }; const add = () => { n += 1; }; return { set, add, look: () => show(n) }; }
