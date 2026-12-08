// @native-any
// The typed array DOMMatrix.toFloat64Array hands over keeps one identity from untyped JavaScript
// (lib/dom-matrix-typed-array-aliasing.js): writes through parameters and closures reach it, a function hands back the
// same array, and Map, WeakMap and === know it as one key.
import { lines } from "./lib/dom-matrix-typed-array-aliasing.js";

for (const line of lines()) console.log(line);
window.close();
