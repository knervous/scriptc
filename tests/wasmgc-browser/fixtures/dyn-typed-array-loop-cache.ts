// @native-only: engine dyn keeps typed arrays as page values; the native lanes hold them as compiled values
// Untyped loops over a program's typed arrays where what the loop variable holds changes inside the loop: reassigned
// to an array of another kind and to a page view, two views of one storage at different offsets written in turn, a
// receiver that is sometimes a plain array, memory growth from allocations inside the loop, and the same loop over
// two kinds (a page buffer transferred or a mapped range unmapped mid-loop: dyn-typed-array-loop-cache-stays). Every read and write sees the array the variable holds then.
import { aliasing, growing, kinds, reassigned, sometimesPlain } from "./dyn-typed-array-loop-cache-helper.js";

console.log(reassigned(new Float32Array([1, 2, 3, 4, 5, 6]), new Float64Array([10, 20, 30, 40, 50, 60]), 6));
console.log(aliasing(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8])), aliasing(new Float64Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8])));
console.log(sometimesPlain([new Float32Array([1, 2]), [5, 6], new Float64Array([0.5, -0]), new Int8Array([127, -128]), new Uint8ClampedArray([250, 3])], 2));
console.log(growing(new Float32Array([1, 2, 3, 4])));
console.log(kinds(new Float32Array([1, 2, 3]), new Float64Array([4, 5, 6])), kinds(new Float64Array(3), new Int16Array([1, 2, 3])));
