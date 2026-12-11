// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// @known-defect(native,native-any): a JavaScript class's constructor defines names its methods assign as fields (`Object.defineProperties(this, …)` leaving attributes out, so non-writable and non-enumerable), which a compiled field cannot be: the definition is refused with a TypeError, where JavaScript defines them and the method's write then throws
// @known-defect-expect: run: exit:1 Cannot define a non-writable, non-enumerable or non-configurable property unit of a compiled Gauge instance
// A JavaScript class's methods write names its constructor defines as non-writable properties.
import { run } from "./known-dyn-class-defined-props-method-write-helper.js";
console.log(run());
