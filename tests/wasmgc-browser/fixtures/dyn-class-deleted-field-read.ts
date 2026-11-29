// @native-only: the engine lane refuses deleting a compiled class instance's field
// @known-defect(native,native-any): after `delete c.n` a compiled JavaScript class instance still reads the field's old value (its slot keeps it) instead of undefined
// @known-defect-expect: stdout: false 1
import { run } from "./dyn-class-deleted-field-read-helper.js";
console.log(run());
