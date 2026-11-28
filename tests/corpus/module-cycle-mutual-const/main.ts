// @exit: 1
// Two cycle members whose top levels read each other's const: b.ts runs
// first and reads a before its declaration ran, Node's ReferenceError.
import { a } from "./a.ts";
console.log(a);
