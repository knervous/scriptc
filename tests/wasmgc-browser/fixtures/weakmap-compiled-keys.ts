// WeakMap and WeakSet over keys of every kind: compiled objects, arrays, functions, class instances, constructor
// objects (before and after one gains a property), frozen and sealed keys, page objects, and symbols; get/set/has/delete,
// the same key in two collections, the iterable constructor, instanceof and the key checks.
// @native-only: compiled WeakMap and WeakSet objects exist in the native object model (the engine lane keeps the page's)
import { freeze, list, literal, points, sealed as sealedObject, widen } from "./weakmap-compiled-keys-helper.js";

class Box { n: number; constructor(n: number) { this.n = n; } }
const page = (globalThis as Record<string, unknown>)["auditMake2"] as () => object;
const fn = () => 1, arrow = function named() { return 2; };
const frozen = freeze({ f: 1 }) as object, sealed = sealedObject() as object;
const pts = points(3) as object[], p0 = pts[0]!, p1 = pts[1]!, p2 = pts[2]!;
const keys: [string, object][] = [["object", { a: 1 }], ["array", [1, 2]], ["function", fn], ["function2", arrow], ["class", new Box(3)],
  ["ctor", p0], ["frozen", frozen], ["sealed", sealed], ["page", page()], ["literal", literal(1)], ["list", list(2)], ["map", new Map()], ["bytes", new Uint8Array(2)]];
const wm = new WeakMap<object, string>(), other = new WeakMap<object, string>(), ws = new WeakSet<object>();
for (const [name, k] of keys) { wm.set(k, name); other.set(k, name.toUpperCase()); ws.add(k); }
console.log(keys.map(([name, k]) => `${name}:${wm.get(k)}/${other.get(k)}/${wm.has(k)}/${ws.has(k)}`).join(" "));
// Overwrite, delete, and re-add; the other collection keeps its own entries.
for (const [name, k] of keys) wm.set(k, name + "!");
console.log(keys.map(([, k]) => wm.get(k)).join(","));
for (const [i, [, k]] of keys.entries()) if (i % 2 === 0) { wm.delete(k); ws.delete(k); }
console.log(keys.map(([, k]) => `${wm.has(k) ? 1 : 0}${ws.has(k) ? 1 : 0}${other.has(k) ? 1 : 0}`).join(" "), wm.delete({}), ws.delete({}));
// A key frozen after its first entry, and a constructor object that gains a property between two writes.
const later = { late: 1 };
wm.set(later, "before");
freeze(later);
wm.set(later, "after");
console.log(wm.get(later), wm.has(later), Object.isFrozen(later), Object.keys(later).join(","));
wm.set(p1, "struct");
widen(p1);
console.log(wm.get(p1), wm.has(p1));
wm.set(p1, "widened");
console.log(wm.get(p1), wm.delete(p1), wm.get(p1), wm.has(p1));
console.log(wm.get(p2), wm.has(p2), JSON.stringify(p2), Object.keys(literal(3)).join(","));
// The iterable constructor, a missing key, instanceof and the tag.
const fromList = new WeakMap<object, number>([[keys[0]![1], 1], [keys[8]![1], 2], [keys[4]![1], 3]]);
const setFrom = new WeakSet<object>([keys[1]![1], keys[8]![1]]);
console.log(fromList.get(keys[0]![1]), fromList.get(keys[8]![1]), fromList.get(keys[4]![1]), fromList.get({}), setFrom.has(keys[1]![1]), setFrom.has(keys[2]![1]));
console.log(wm instanceof WeakMap, ws instanceof WeakSet, (wm as object) instanceof WeakSet, Object.prototype.toString.call(wm), Object.prototype.toString.call(ws));
// Invalid keys and receivers.
const tryIt = (f: () => unknown): string => { try { return String(f()); } catch (e) { return (e as Error).name + ": " + (e as Error).message; } };
console.log(tryIt(() => wm.set(1 as unknown as object, "x")), tryIt(() => ws.add("s" as unknown as object)), wm.get(1 as unknown as object), wm.has(null as unknown as object));
const sym = Symbol("s");
const symMap = new WeakMap<symbol, number>();
console.log(tryIt(() => symMap.set(sym, 7).get(sym)), symMap.has(sym));
