// @known-defect(engine,native,native-any): an untyped method call `o.m(arg)` reads `o.m` after evaluating its arguments, so an argument that replaces the method calls the replacement (JavaScript reads the member first and calls the original); and a missing method on a string receiver reports "undefined is not a function" (engine) or "o[k] is not a function" (native) instead of the call's own spelling.
// @known-defect-expect: stdout: arg replaced replaced
// An untyped method call reads the member before it evaluates the arguments, and a missing method on a primitive
// receiver names the call as written.
import { primitiveName, stepOrder } from "./defect-dyn-invoke-order-helper.js";

console.log(stepOrder());
console.log(primitiveName());
