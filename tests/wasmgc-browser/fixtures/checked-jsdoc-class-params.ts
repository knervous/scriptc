// @options: {"experimentalCheckedJsdoc": true}
// @hits: _25t$
// @native-only: engine dyn keeps a compiled instance closed to page code (its Mirror deletes x)
// Checked JSDoc, class-typed parameters (a JavaScript file of the program): instances of the class and of subclasses (one with an accessor pair for a field), an instance with a deleted field, a plain object, an object made from the class's prototype, undefined and a number.
import { run } from "./checked-jsdoc-class-params-helper.js";
import { deleteX, makeMirror } from "./checked-jsdoc-class-params-mirror.js";
run((line: string) => console.log(line), makeMirror, deleteX);
