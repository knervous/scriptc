// A chained assignment `a[i] = a[j] = v` into a typed array with untyped keys: each key is the number it indexes with,
// and the expression's value is v.
import { mark } from "./js-bytes-chained-index-helper.js";
console.log(mark(6, [[0, 2, 4], [1, 3, 3]]));
