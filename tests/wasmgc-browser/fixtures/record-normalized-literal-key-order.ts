// An array literal of object literals with different keys: each element type
// gains the keys only its siblings declare as `x?: undefined`, and all of them
// share one record shape. The shape's key order is the first literal's own
// keys in source order, then the keys it only gains, whatever the checker saw
// earlier in the program. Both keys present, the order shows in Object.keys,
// and JSON.stringify, typed and untyped.
import { keysOf, entriesOf } from "./record-normalized-literal-key-order-helper.js";
const pairs = [{ b: 1, a: 2 }, { b: 3 }];
for (const p of pairs) {
  console.log(Object.keys(p).join(","), JSON.stringify(p), keysOf(p), entriesOf(p));
}
const zs = [{ z: 1, y: 2, x: 3 }, { y: 4 }, { y: 5, x: 6 }];
for (const p of zs) console.log(Object.keys(p).join(","), JSON.stringify(p), keysOf(p));
const one = zs[0]!;
one.y = 20;
console.log(JSON.stringify(one), keysOf(one));
