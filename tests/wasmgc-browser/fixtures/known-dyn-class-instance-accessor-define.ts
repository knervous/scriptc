// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// @known-defect(native,native-any): Object.defineProperty of an accessor on a JavaScript class instance throws a TypeError ("accessor properties on this compiled value are not supported") where JavaScript replaces a configurable data property with the accessor
// @known-defect-expect: stdout: getter TypeError
// An accessor defined on a JavaScript class instance in place of a configurable data property its constructor defined, with a warm read site.
import { run } from "./known-dyn-class-instance-accessor-define-helper.js";
console.log(run());
