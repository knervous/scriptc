// @native-only: engine dyn cannot add a property to a compiled class instance
// Number-returning methods called through untyped receivers (js-number-calls-untyped-receivers's callers), one instance given an own function of the method's name.
import { run } from "./js-number-calls-untyped-receivers-helper.js";
console.log(run(true));
