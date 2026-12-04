// @native-only: class values in untyped code
// @known-defect(native,native-any): a class whose base is chosen at run time: its static prototype is not the base, an Error base makes no Error, and a compiled base is called without new (TypeError)
import { run } from "./class-extends-dynamic-compiled-base-helper.js";
console.log(run());
