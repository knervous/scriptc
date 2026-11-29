// @native-only: engine dyn refuses a new property on a compiled class instance
// A JavaScript class's getter and method read or called through untyped receivers, which first ask whether the instance
// has an own property of that name (its property bag): with no bag, with a bag of other keys, and on a subclass
// instance; `Object.prototype.hasOwnProperty`, `in` and Object.keys
// agree.
import { run } from "./dyn-class-own-shadow-bag-helper.js";
run((line: string) => console.log(line));
