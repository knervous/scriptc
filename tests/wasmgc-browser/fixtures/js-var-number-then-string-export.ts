// @known-defect(engine,native,native-any): an untyped var typed as a number from its first value throws "expected number" when it is read back after a string was stored in it
// @known-defect-expect: run: exit:1 expected number
// An untyped `var` that first holds a number and is later assigned a string, read back through an object the typed
// side holds: Node prints the string.
import { make } from "./js-var-number-then-string-export-helper.js";
const o = make();
console.log(String(o.get()));
o.set("s");
console.log(String(o.get()));
