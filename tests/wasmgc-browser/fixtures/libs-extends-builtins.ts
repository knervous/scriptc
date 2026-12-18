// @release-refuses: extending the built-in class
// @native-only: class values (classval) have no engine-dyn lowering
import { run } from "./libs-extends-builtins-helper.js";
console.log(run(false));
