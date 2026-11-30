// @native-only: engine dyn cannot add a property to a compiled class instance
// Number fields read through untyped receivers before and after a property delete on a class instance (js-number-reads-untyped-receivers's readers).
import { run } from "./js-number-reads-untyped-receivers-helper.js";
import { expandoDeleted } from "./js-number-reads-after-bag-delete-helper.js";
console.log(run(expandoDeleted));
