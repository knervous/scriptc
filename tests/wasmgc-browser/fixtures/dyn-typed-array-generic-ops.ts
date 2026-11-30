// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// The generic operations untyped code applies to a program's typed arrays answer as JavaScript's: typeof, tags,
// string and JSON forms, own keys and for-in, spread and Array.from, instanceof and the prototype chain, `in`,
// hasOwnProperty, the typed-array members and methods, iteration, structuredClone, delete, expandos, freeze and
// defineProperty refusals, and number conversions.
import { describe, methods, numbers } from "./dyn-typed-array-generic-ops-helper.js";

for (const a of [new Float32Array([1, 2.5, 3]), new Int16Array([3, -1, 2, 2]), new Uint8ClampedArray([1, 2]), new Float64Array([0.1, -0]), new Float32Array(0)]) {
  console.log(describe(a));
}
console.log(methods(new Float32Array([1, 2, 3, 1.5])));
console.log(methods(new Int32Array([4, 3, 2, 1])));
console.log(methods(new Float64Array(8).subarray(2, 6)));
console.log(numbers(new Float32Array([1])), numbers(new Int8Array([1, 2])), numbers(new Float64Array(0)));
