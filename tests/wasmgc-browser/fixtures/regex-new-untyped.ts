// @native-only: RegExp construction over values untyped code holds
// new RegExp in untyped code (the helper): string patterns built at run time, flags given or not, a RegExp pattern
// (its flags kept, or replaced), undefined, a number, and a bad pattern's SyntaxError.
import { run } from "./regex-new-untyped-helper.js";
console.log(run([["^.{1}b"], ["[A-Z]", "g"], ["\\d+$", ""], ["(", undefined], ["b1A", "i"]]));
