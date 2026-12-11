// JavaScript whose JSDoc types a Map: what get() answers is the stored value, also where the checker calls it any.
// @ts-ignore
import { tally, count, buckets } from "./jsdoc-map-values-helper.js";
console.log(tally(["a", "b", "a"]));
for (const w of ["x", "y", "x", "x"]) console.log(count(w));
console.log(buckets());
