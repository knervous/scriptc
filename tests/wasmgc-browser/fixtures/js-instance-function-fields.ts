// @native-only: engine dyn cannot marshal the helper module's class value in its property lookup (SC3002, before this change too)
// A JS class's functions assigned to `this` in the constructor are fields holding functions: a call by name reads the
// field and calls it with the instance as `this`, and a field holding no function is "is not a function".
import { run } from "./js-instance-function-fields-helper.js";
console.log(run());
