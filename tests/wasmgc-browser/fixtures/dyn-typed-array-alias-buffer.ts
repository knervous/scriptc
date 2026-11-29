// `new F32(buffer, byteOffset, length)` through `var F32 = Float32Array` over an ArrayBuffer untyped code allocated.
// @native-only: compiled ArrayBuffers held by untyped code
import { run } from "./dyn-typed-array-alias-buffer-helper.js";
console.log(run());
