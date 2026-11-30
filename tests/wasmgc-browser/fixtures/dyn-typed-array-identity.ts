// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// A program's typed arrays held by untyped code keep their identity: the same array compares equal to itself however
// it crossed (an argument, a return, a page function's result, a page-held value), works as a Map, Set and WeakMap
// key, and comes back to typed code as the same array.
import { compare, hold, inArray, isHeld, keepOnPage, lookup, makePair, remember, viaPage } from "./dyn-typed-array-identity-helper.js";

const f = new Float32Array(8), g = new Float64Array(4), u = new Uint8Array(4), c = new Uint8ClampedArray(2), s = f.subarray(2, 6);
const named: [string, any][] = [["f32", f], ["f64", g], ["u8", u], ["u8c", c], ["sub", s]];
for (const entry of named) {
  const name = entry[0], a = entry[1], back = hold(a);
  console.log(name, back === a, isHeld(a), isHeld(f), remember(a, name), lookup(a), viaPage(a), keepOnPage(a));
}
console.log(lookup(f.subarray(2, 6)), lookup(s), compare(f, f), compare(f, g), compare(s, f.subarray(2, 6)));
console.log(inArray([g, f, u, f], f), inArray([g, u], s));
const p: any = makePair();
console.log(p.m === p.again, compare(p.m, p.again), compare(p.m, p.n), p.m[0], p.n[0], p.m instanceof Float32Array, p.n instanceof Int16Array);
const typed: Float32Array = p.m;
typed[1] = 2.25;
console.log(typed === p.m, p.m[1], typed.length, remember(p.m, "pm"), lookup(typed));
