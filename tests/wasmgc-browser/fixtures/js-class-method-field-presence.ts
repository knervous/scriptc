// A JavaScript class field assigned only in a method (`this.count = 0` in reset()) is no own property until something
// creates it: the method, a subclass's method, an untyped write or Object.defineProperty. Object.keys, `in`,
// hasOwnProperty and JSON.stringify see it only then, in creation order.
import { run } from "./js-class-method-field-presence-helper.js";
run((line: string) => console.log(line));
