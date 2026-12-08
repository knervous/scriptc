// @native-any
// The read-only methods of a host typed array (DOMMatrix.toFloat64Array) from untyped JavaScript, as a page library
// calls them (lib/host-typed-array-methods.js): the callback ones (some, every, find, findIndex, forEach, reduce) and
// includes, indexOf, join and at.
import { run } from "./lib/host-typed-array-methods.js";

for (const line of run()) console.log(line);
window.close();
