// @native-only: the engine lane does not marshal the page's class value through the program (SC3002)
// While the page's Array.prototype[Symbol.iterator] runs backwards, constructing one of the page's classes from the
// program with six arguments (more than the host's fixed-arity constructs take) passes them in order.
import { backwards, engineOrder, opened, spanClass } from "./iter-replaced-host-calls-helper.js";
const Ctor: any = spanClass();
const before: any = new Ctor(1, 2, 3, 4, 5, 6);
backwards();
const during: any = new Ctor(1, 2, 3, 4, 5, 6);
const openedDuring = opened();
engineOrder();
console.log(`before ${before.text}`);
console.log(`during ${during.text} opened ${openedDuring}`);
