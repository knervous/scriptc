// @options: {"experimentalCheckedJsdoc": true}
// Checked JSDoc's untyped compile: a module var read by bodies lowered before its declaration statement (a closure made
// earlier in the file, hoisting) keeps the one type the boundary rule gave it, whatever is written to it later.
import { loop, step, reset } from "./checked-jsdoc-module-vars-helper.js";
console.log(String(loop(2)), String(step(1)));
reset(JSON.parse('"3"') as any);
console.log(String(loop(2)), String(step(1)));
