// An untyped `var` that first holds a number and is later assigned a string, read back through an object the typed
// side holds: Node prints the string.
import { make } from "./js-var-number-then-string-export-helper.js";
const o = make();
console.log(String(o.get()));
o.set("s");
console.log(String(o.get()));
