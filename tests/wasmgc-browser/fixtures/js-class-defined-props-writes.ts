// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Writes to writable and non-writable properties a JavaScript class's constructor defines, through untyped receivers and Reflect.set.
import { run } from "./js-class-defined-props-writes-helper.js";
console.log(run());
