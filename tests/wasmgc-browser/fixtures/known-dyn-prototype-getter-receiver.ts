// @native-only: engine dyn cannot define a property on a class's prototype ("Object.defineProperty called on non-object")
// A getter defined on a JavaScript class's prototype at run time, read on instances.
import { run } from "./known-dyn-prototype-getter-receiver-helper.js";
console.log(run());
