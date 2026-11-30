// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// @known-defect(native,native-any): a JavaScript class's method that assigns `this.x` to a name its constructor defines as a non-writable property makes `x` a field: the constructor's definition no longer reaches the instance (another instance reads undefined, the key is not listed) and the method's write succeeds where JavaScript throws a TypeError
// @known-defect-expect: stdout: method renamed km changed changed | other undefined undefined
// A JavaScript class's methods write names its constructor defines as non-writable properties.
import { run } from "./known-dyn-class-defined-props-method-write-helper.js";
console.log(run());
