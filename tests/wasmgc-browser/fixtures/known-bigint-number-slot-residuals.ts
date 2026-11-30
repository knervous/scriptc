// @known-defect(engine,native,native-any): untyped arithmetic over BigInts written to a number slot the BigInt proof does not follow is checked as a number and throws a TypeError where JavaScript keeps the BigInt: a class field written under a computed key (`o[k] = a * b`), a JSDoc number parameter of a function called through a function value (`apply(squared, a * b)`), and bindings written by destructuring (`[s, t] = [a * b, a - b]`).
// @known-defect-expect: stdout: callback threw TypeError
// Untyped arithmetic over BigInts written to number slots the proof does not follow: a computed-key field write, a JSDoc parameter reached through a function value, a destructuring write.
import { runAll } from "./known-bigint-number-slot-residuals-helper.js";
console.log(runAll(3, 4));
console.log(runAll(3n, 4n));
