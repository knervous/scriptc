// @native-only: engine dyn cannot marshal the class values the helper's reflection reads
// @known-defect(native, native-any): a JavaScript constructor's non-enumerable Object.defineProperty of a field its class declares is refused ("its shape is fixed")
// @known-defect-expect: stdout: Cannot redefine property a of a compiled
// A constructor defines a declared field non-enumerable: the field keeps its value, leaves Object.keys and JSON, and
// stays in getOwnPropertyNames.
import { describe } from "./defect-dyn-class-ctor-define-hidden-helper.js";
console.log(describe());
