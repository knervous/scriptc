// @native-only: page constructors held by untyped code
// A page constructor held in a binding, constructed with spread arguments (an argument list of run-time length).
import { run } from "./new-page-constructor-spread-helper.js";
console.log(run());
