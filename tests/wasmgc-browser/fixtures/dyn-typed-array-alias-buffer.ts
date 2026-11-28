// `new F32(buffer, byteOffset, length)` through `var F32 = Float32Array` over an ArrayBuffer untyped code allocated.
// @native-only: compiled ArrayBuffers held by untyped code
// @known-defect(native,native-any): the aliased constructor is the page's, and a compiled ArrayBuffer reaches the page as a Uint8Array over module memory, so the page builds a 16-element array-like copy instead of a 2-element view
// @known-defect-expect: stdout: [object Float32Array](0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0)
import { run } from "./dyn-typed-array-alias-buffer-helper.js";
console.log(run());
