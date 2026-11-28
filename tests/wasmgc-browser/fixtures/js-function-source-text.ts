// @native-only: engine dyn cannot marshal a class value (this.constructor) to the page (SC3002), and keeps no function source
// Function.prototype.toString answers a compiled function's own source text, as Node does, for the functions a
// `x.p.toString()` read can name: a class method, a function assigned over it, an object literal's arrow.
import { keys } from "./js-function-source-text-helper.js";
console.log(keys());
