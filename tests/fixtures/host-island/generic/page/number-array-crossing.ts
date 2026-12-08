// @native-any
// A program's number arrays crossing into a host call (new DOMMatrix(sequence)) from untyped JavaScript
// (lib/number-array-crossing.js) keep NaN, the infinities and negative zero.
import { lines } from "./lib/number-array-crossing.js";

for (const line of lines()) console.log(line);
window.close();
