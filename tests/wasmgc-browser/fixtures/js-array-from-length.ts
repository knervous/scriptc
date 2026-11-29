// @hits(native,native-any): dyn\.arr\.fromLength$
// Array.from({ length }) in untyped JS builds a native dyn array directly.
import { report } from "./js-array-from-length-helper.js";
console.log(report());
