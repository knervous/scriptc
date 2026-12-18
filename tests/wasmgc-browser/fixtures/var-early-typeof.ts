// typeof of a module var read before its initializer ran is "undefined"; after the store it is the value's type.
import { after, before } from "./var-early-typeof-helper.js";
console.log(before, after);
