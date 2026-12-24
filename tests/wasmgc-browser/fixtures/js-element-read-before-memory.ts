// An element read of an untyped value has an arm for a compiled typed array, which loads from the module's memory. The
// memory is declared before that load is built, also where the read is the first thing in the program that needs one
// (backend/wasmgc/emitter.ts rawCachesFor): the module was invalid.
import { copy, first } from "./js-element-read-before-memory-helper.js";
console.log(first([2, 3]), first(["2", 3]), first(new Float32Array([0.5, 4])), first([1]));
console.log(Array.from(copy(new Float64Array(2), [7, 8]) as Float64Array).join(), (copy([0, 0], new Float32Array([1.5, 2.5])) as number[]).join());
