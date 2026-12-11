// A JavaScript class instance's prototype, read with Object.getPrototypeOf (directly and through an untyped helper), is
// the class's own `prototype`: the same object `C.prototype` answers, its members the class's methods, a subclass
// prototype chained to its base's.
import { run } from "./js-class-instance-prototype-helper.js";
run((line: string) => console.log(line));
