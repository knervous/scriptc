// `new F()` on a function declared inside another function, which returns an object on every path and never reads
// `this` itself: Node answers the returned object, so it constructs as a call of the local function.
import { run } from "./js-local-object-factory-new-helper.js";
console.log(run());
