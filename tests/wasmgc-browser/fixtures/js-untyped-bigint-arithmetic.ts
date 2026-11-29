// Untyped arithmetic over BigInts (trees of every depth, unary minus, bitwise operators), BigInts mixed with numbers
// (a TypeError, as in JavaScript), strings through `+`, objects with valueOf (called in order) and numbers, whose
// results go where the checker infers a number: returns, bindings, a reassigned let, object and class fields, array
// elements, arrows, methods and calls.
import { run, order } from "./js-untyped-bigint-arithmetic-helper.js";
console.log(run(3n, 4n, 2n, 5n));
console.log(run(-7n, 2n, 9n, 1n));
console.log(run(3n, 4, 2n, 5));
console.log(run(3, 4, 2, 5));
console.log(run(0.5, -0, Infinity, NaN));
console.log(run("6", "2", "3", "x"));
console.log(run({ valueOf: () => 6 }, 2, null, true));
console.log(order());
