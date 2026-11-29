// @native-any-only: delete on any-typed receivers is an explicit refusal in the other lanes (SC1090)
// A delete on an array literal of numbers (held unboxed) leaves a hole, as in JavaScript.
import { removed } from "./js-number-array-literals-helper.js";
console.log(removed());
