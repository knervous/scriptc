// @known-defect(engine,native,native-any): the TypeError for a builtin method name called on a receiver without it names the callee `o[k]` instead of `o.join` / `o.toFixed`
// @known-defect-expect: stdout: o[k] is not a function / o[k] is not a function
// A builtin method name called on a receiver without it throws a TypeError naming the call's callee (`o.join`).
import { messages } from "./known-builtin-name-not-function-helper.js";
console.log(messages());
