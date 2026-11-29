// @native-only: the engine lane makes Array.from({ length: 2 ** 32 })'s elements one by one before it throws the RangeError (about 30 s and 2.8 GB), past the gate's run limit; the native lanes throw first, as JavaScript does
// @hits(native,native-any): dyn\.arr\.fromLength$
import { report } from "./js-array-from-length-too-long-helper.js";
console.log(report());
