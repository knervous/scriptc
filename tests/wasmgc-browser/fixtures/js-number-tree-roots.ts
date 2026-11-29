// @options: {"experimentalNumberShadows": "compact"}
// Untyped arithmetic trees whose result goes to a field, a return value, an argument, a literal, a template string or
// a comparison, over operands that are numbers most of the time and sometimes undefined, null, a boolean, a string,
// a BigInt or an object with valueOf, and numbers at the edges (NaN, -0, Infinity, overflow).
import { roots, shapes, order, joins } from "./js-number-tree-roots-helper.js";
console.log(roots());
console.log(shapes());
console.log(order());
console.log(joins());
