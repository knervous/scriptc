// Calls through a function binding that a closure captures (a function declaration nothing reassigns, read inside
// another function): the closure's function may be called directly with its environment. Mutual recursion, a `let` a
// closure reassigns, a call before the declaration's line, nested captures and throws behave as JavaScript's.
import { countdown, hoistedLater, nestedLevels, rebound, throwsThrough } from "./dyn-captured-closure-calls-helper.js";

console.log(countdown(4));
console.log(rebound());
console.log(hoistedLater());
console.log(nestedLevels());
console.log(throwsThrough());
