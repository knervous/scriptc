// The array iteration check, remembered between page epochs: a replaced Array.prototype[Symbol.iterator] or
// %ArrayIteratorPrototype%.next (mid-loop, in a callback, restored by a throw) is seen by the next loop that asks.
// @native-only: native dyn arrays (the engine lane iterates page arrays)
import { warmThenPatch, patchNext, patchInCallback } from "./dyn-iter-page-epoch-helper.js";
console.log(warmThenPatch());
console.log(patchNext());
console.log(patchInCallback());
