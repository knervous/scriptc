// @native-only: engine dyn cannot define a property on a class's prototype ("Object.defineProperty called on non-object")
// @known-defect(native,native-any): a getter defined on a JavaScript class's prototype after instances exist runs, when read on an instance through its property bag, with `this` other than the instance (`this.v` is undefined, so `this.v * 2` is NaN); JavaScript calls it with the instance.
// @known-defect-expect: stdout: NaN NaN
// A getter defined on a JavaScript class's prototype at run time, read on instances.
import { run } from "./known-dyn-prototype-getter-receiver-helper.js";
console.log(run());
