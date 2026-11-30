// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// @hits(native,native-any): ^\$dyn\.rawTyped\.set$
// @hits(native,native-any): ^\$dyn\.rawTyped\.member$
// Every element kind's store conversion when untyped code writes a program's typed array: NaN, -0, rounding,
// wrapping and clamping of integers, float32 rounding and overflow, ToNumber of strings, booleans, null, undefined,
// arrays and objects with valueOf/toString (called once, even for an index out of range); numeric string keys,
// "-0", fractional, NaN, negative and out-of-range keys.
import { keys, order, stores } from "./dyn-typed-array-store-kinds-helper.js";

const arrays: [string, any][] = [
  ["i8", new Int8Array(4)], ["u8", new Uint8Array(4)], ["u8c", new Uint8ClampedArray(4)], ["i16", new Int16Array(4)], ["u16", new Uint16Array(4)],
  ["i32", new Int32Array(4)], ["u32", new Uint32Array(4)], ["f32", new Float32Array(4)], ["f64", new Float64Array(4)],
];
for (const [name, a] of arrays) console.log(name, stores(a));
for (const [name, a] of arrays) console.log(name, keys(a), order(a));
const f = new Float32Array(4), sub = f.subarray(1, 3);
console.log(stores(sub), f[1], f[2], keys(sub), f[0], f[3]);
