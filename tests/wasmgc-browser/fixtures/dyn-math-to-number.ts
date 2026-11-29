// Math functions convert untyped arguments with ToNumber: undefined is NaN, null and false 0, true 1, strings their
// number, arrays and objects their valueOf / toString, in argument order after every argument evaluated.
import { kinds, order, none } from "./dyn-math-to-number-helper.js";
console.log(kinds());
console.log(order());
console.log(none(JSON.parse("{}")));
