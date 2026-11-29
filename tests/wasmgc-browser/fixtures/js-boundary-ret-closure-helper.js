// A closure returning a captured let that started as a number returns whatever an untyped write stored there (js-boundary-ret-closure.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
export function holder() { let n = 0; return { put(x) { n = x; }, read() { return n; }, peek: () => n, shown() { return show(n); } }; }
