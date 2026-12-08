// @native-any
// The typed arrays DOMMatrix.toFloat64Array and toFloat32Array hand over, from untyped JavaScript
// (lib/dom-matrix-typed-arrays.js), as a browser's Float64Array and Float32Array: kind, length, values, independence,
// the methods and iteration forms, JSON, NaN and the infinities, and arrays handed back to the host, the program's own
// among them.
import { lines } from "./lib/dom-matrix-typed-arrays.js";

for (const line of lines()) console.log(line);
window.close();
