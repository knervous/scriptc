// number | undefined values (destructured past the end, Map misses, omitted parameters) as arguments of dynamic calls:
// each crosses as its number (-0 and NaN included) or as undefined.
// @native-only: native dyn calls (the engine lane does not lower the array destructuring)
// @known-defect(native-any): a destructured element past an array's end, typed number under native any, crosses into dyn as a number holding the reserved undefined NaN (typeof number, String "undefined")
// @known-defect-expect: stdout: number:7,number:undefined
import { destructured, mapMisses, optionalParams } from "./dyn-optional-number-args-helper.js";
console.log(destructured());
console.log(mapMisses());
console.log(optionalParams());
