// @native-only: engine dyn cannot marshal the class values the helper reads
// @known-defect(native, native-any): defining an own property named like a class accessor on a JavaScript class instance is refused
// @known-defect-expect: stdout: threw TypeError: writing 'n' of a compiled Dial instance
// An instance gets an own data property with the name of its class's getter: that instance reads the own value,
// another instance still reads the getter, and the key is an own enumerable key.
import { describe } from "./defect-dyn-own-property-accessor-name-helper.js";
console.log(describe());
