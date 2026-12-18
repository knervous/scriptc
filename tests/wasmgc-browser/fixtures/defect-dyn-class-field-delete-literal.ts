// @native-only: engine dyn refuses deleting a compiled class instance's field
// Deleting a declared field of a JavaScript class instance by a constant name removes it: `in` and the instance's keys
// stop listing it.
import { run } from "./defect-dyn-class-field-delete-literal-helper.js";
run((line: string) => console.log(line));
