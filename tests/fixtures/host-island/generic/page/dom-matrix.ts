// @native-any
// DOMMatrix, DOMMatrixReadOnly, DOMPoint and DOMPointReadOnly from untyped JavaScript (lib/dom-matrix.js): CSS
// transform strings and number lists, the 2D flag, products, inverses, points, the Self forms, setters, the read-only
// interfaces, the statics and the errors.
import { lines } from "./lib/dom-matrix.js";

for (const line of lines()) console.log(line);
window.close();
