// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// @known-defect(native,native-any): Object.setPrototypeOf and Reflect.setPrototypeOf of a JavaScript class instance throw a TypeError ("Object.setPrototypeOf on this compiled value is not supported yet", "Cannot change the prototype of a compiled Knob instance") where JavaScript changes the prototype (an assignment to `__proto__` does change it)
// @known-defect-expect: stdout: set TypeError
// A JavaScript class instance given another prototype by Object.setPrototypeOf, `__proto__` and Reflect.setPrototypeOf.
import { run } from "./known-dyn-class-instance-set-prototype-helper.js";
console.log(run());
