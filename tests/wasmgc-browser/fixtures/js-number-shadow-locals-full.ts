// @options: {"experimentalNumberShadows": "full"}
// The same with every arithmetic node testing its own operands (the full form). Untyped locals that hold numbers from element reads and arithmetic and are written into arrays, with values that
// are sometimes no numbers (undefined, a string, an object with valueOf, a BigInt) and numbers at the edges (NaN, -0,
// Infinity), locals that escape to other uses, a frozen array and an array of numbers that receives a string.
import { mixes, paths, stores, order } from "./js-number-shadow-locals-helper.js";
console.log(mixes());
console.log(order());
console.log(paths([1, 2, 3, 4, "5", 6, undefined, 2, 8]));
console.log(stores());
