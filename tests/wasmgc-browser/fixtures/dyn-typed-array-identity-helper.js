// Untyped code holding a program's typed arrays (dyn-typed-array-identity.ts): the same array every time it crosses,
// as a Map, Set and WeakMap key, through a page function and back, and allocated here through a constructor alias.
var F32 = Float32Array, I16 = Int16Array;
const seen = new Map(), weak = new WeakMap(), all = new Set();
let held;
export function hold(a) { held = a; return a; }
export function isHeld(a) { return a === held; }
export function remember(a, tag) { seen.set(a, tag); weak.set(a, tag + "!"); all.add(a); return seen.size; }
export function lookup(a) { return [seen.get(a), weak.get(a), all.has(a), weak.has(a)].join(" "); }
export function viaPage(a) { const back = globalThis.auditIdentity(a); return [back === a, Object.is(back, a), back === held].join(" "); }
export function keepOnPage(a) { globalThis.auditKeep(a); return globalThis.auditKept() === a; }
export function makePair() { const m = new F32(4), n = new I16(3); m[0] = 1.5; n[0] = -2; return { m, n, again: m }; }
export function compare(x, y) { return [x === y, x !== y, x == y, Object.is(x, y)].join(" "); }
export function inArray(list, a) { return [list.indexOf(a), list.includes(a), list.lastIndexOf(a)].join(" "); }
