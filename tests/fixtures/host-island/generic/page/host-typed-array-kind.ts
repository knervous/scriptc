// @native-any
// A typed array the host makes and does not keep (DOMMatrix.toFloat64Array, toFloat32Array) from untyped JavaScript
// (lib/host-typed-array-kind.js), as a browser's own: its kind, its buffer, the methods that make typed arrays,
// entries, keys and values, the copy constructor, a bound variable, and the statics' argument kinds.
import { lines } from "./lib/host-typed-array-kind.js";

for (const line of lines()) console.log(line);
window.close();
