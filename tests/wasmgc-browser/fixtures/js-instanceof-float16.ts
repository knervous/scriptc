// @native-only: engine dyn has no typed-array instanceof (SC3002 dynamic test bytes)
// `x instanceof Float16Array` where the engine has one: no compiled value is a Float16Array, so a compiled typed array
// answers false and the other branches decide.
import { glType } from "./js-instanceof-float16-helper.js";
console.log([new Float32Array(2), new Uint16Array(2), new Uint8Array(1), [1, 2]].map((a) => glType(a)).join(" "));
