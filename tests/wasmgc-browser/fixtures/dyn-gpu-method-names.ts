// @native-only: page objects held by untyped code are compiled values only in the native object model's lanes
// WebGL / WebGPU method names called on a page object from untyped code: receiver, arguments, typed arrays the method
// changes, results, a getter read once, a non-function member and a deleted one.
import { run } from "./dyn-gpu-method-names-helper.js";
const make = (globalThis as unknown as { auditMake2: () => object }).auditMake2;
console.log(run(make()));
