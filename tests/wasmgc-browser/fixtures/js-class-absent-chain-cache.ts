// @native-only: engine dyn cannot hold a class as a value (a static method's `this.prototype`)
// Untyped reads of names a JavaScript class's instances lack, at warm sites, before and after their prototype chains change in every way the program can change them.
import { run } from "./js-class-absent-chain-cache-helper.js";
console.log(run());
