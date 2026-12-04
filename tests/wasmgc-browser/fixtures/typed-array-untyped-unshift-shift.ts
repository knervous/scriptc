// unshift and shift on a typed compiled array from untyped code (the helper): front insertions in order, the new
// length back, shift's first element (undefined when empty) and the array one shorter.
import { run } from "./typed-array-untyped-unshift-shift-helper.js";
console.log(run({ checks: ["x", "y"] }));
console.log(run({ checks: [] }));
