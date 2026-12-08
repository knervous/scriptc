// @known-defect(native): a `delete` of a declared field of a JavaScript class instance by a constant name (`delete o.f`, `delete o["f"]`) in a JavaScript file is refused at compile time ("The operand of a 'delete' operator must be optional"); JavaScript deletes it. A computed key on an untyped value (`delete o[k]`) compiles and works. Under --native-any the checker's error in plain JavaScript does not stop the build, and the delete works there.
// @native-only: engine dyn refuses deleting a compiled class instance's field
// @known-defect-expect: compile: The operand of a 'delete' operator must be optional
// Deleting a declared field of a JavaScript class instance by a constant name removes it: `in` and the instance's keys
// stop listing it.
import { run } from "./defect-dyn-class-field-delete-literal-helper.js";
run((line: string) => console.log(line));
