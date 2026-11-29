// @native-only: the engine model refuses `delete` of a compiled class instance's field with a TypeError of its own
// @known-defect(native,native-any): after untyped code deletes a JavaScript class instance's field, the class's method and getter still read the old value through `this` (an untyped read and `in` see it gone)
// @known-defect-expect: stdout: kept/kept -> undefined/kept/kept
// A JavaScript class's own method and getter read a field through `this` after untyped code deleted it.
import { after } from "./known-class-this-read-after-delete-helper.js";
console.log(after());
