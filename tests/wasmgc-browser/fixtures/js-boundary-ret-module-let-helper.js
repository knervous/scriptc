// A function returning a module-level let that started as a number returns any value an untyped write stored there (js-boundary-ret-module-let.ts).
function show(v) { return typeof v === "number" && Object.is(v, -0) ? "number -0" : typeof v === "object" && v !== null ? "object" : typeof v === "bigint" ? "bigint " + String(v) + "n" : typeof v + " " + String(v); }
let level = 0;
export function put(x) { level = x; }
export function get() { return level; }
export function shown() { return show(get()); }
