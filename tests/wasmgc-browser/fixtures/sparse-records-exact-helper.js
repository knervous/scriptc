// The untyped half of sparse-records-exact.ts: records handed to untyped code, read and written there.
export function roundTrip(p) { return p; }
export function pageKeys(p) { return Object.keys(p).join(",") + " " + p.hint + " " + p.a3 + " " + ("color" in p); }
export function pageWrite(p) { p.color = "page"; p.title = "from-page"; p.a1 = "page-a1"; p.weight = 4; p.a6 = "x"; p.a6 = undefined; }
export function cloned(p) { const c = structuredClone(p); return Object.keys(c).join(",") + " " + c.hint + " " + c.a3 + " " + (c.extra ?? []).join("+"); }
export function define(p) { Object.defineProperty(p, "a2", { value: "defined", writable: true, enumerable: true, configurable: true }); }
