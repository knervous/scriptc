// @options: {"experimentalCheckedJsdoc": true}
// @hits: _25t$
// Checked JSDoc, a typed result returned to an untyped caller: -0, NaN, integers at the i31 and i32 edges, a denormal, infinities, long strings (a JavaScript file of the program).
import { run } from "./checked-jsdoc-returns-direct-helper.js";
run((line: string) => console.log(line));
