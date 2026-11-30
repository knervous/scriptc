// @options: {"experimentalCheckedJsdoc": true}
// @hits: _25t$
// Checked JSDoc, reentrancy: recursion and mutual recursion that alternate between the typed clone and the untyped body (a JavaScript file of the program).
import { run } from "./checked-jsdoc-reentry-direct-helper.js";
run((line: string) => console.log(line));
