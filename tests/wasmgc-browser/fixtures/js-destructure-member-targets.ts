// @native-only: untyped property targets take the native dyn write (engine dyn keeps the fence)
// Destructuring assignment to property targets in compiled-in JavaScript (Vue's `[n2.el, n2.anchor] = ...`).
import { run } from "./js-destructure-member-targets-helper.js";
console.log(run());
