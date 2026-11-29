// Number arrays held in locals keep a view of their unboxed elements between accesses; a call that boxes or resizes
// the array, a write of the local, an alias, a freeze, an undefined element and a non-number write answer as in
// JavaScript.
import { run } from "./js-number-array-views-helper.js";
console.log(run());
