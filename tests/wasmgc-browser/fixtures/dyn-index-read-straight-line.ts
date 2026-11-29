// Number-keyed reads outside loops take the array arm out of line: holes, -0, NaN, fractions, indices past the
// length, strings, typed arrays and objects with index keys answer as JavaScript does.
import { first4, odd, blend } from "./dyn-index-read-straight-line-helper.js";
const holes = [1, , 3];
console.log(first4([1, 2, 3, 4]), first4(holes), first4("abc"), first4(new Float32Array([0.5, 1, 2])), first4({ 0: "z", 2: "y" }));
console.log(odd([7, 8, 9]), odd("xy"), odd(new Int8Array([4, 5])), odd({ "-1": "m", "1.5": "f", NaN: "n", 0: "zero" }));
let m = [1, 0, 0, 1];
for (const n of [[2, 1, 1, 2], [0, 1, 1, 0], [1, 2, 3, 4]]) m = blend(m, n);
console.log(m.join(","), blend([1, 2, 3, 4], [5, 6, 7, 8]).join(","), blend([1, 2], [3]).join(","));
