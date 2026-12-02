// A call to a JavaScript function that returns nothing, used as a value (Vue's isDirty `refreshComputed(...) || ...`).
import { run } from "./js-void-call-in-logical-helper.js";
console.log(run());
