// A base's method called through its prototype in JavaScript: on an instance of a subclass (a direct call, as super's),
// on a plain object and on an instance of an unrelated class (the method read out of the prototype, called with that
// receiver) (frontend/lowering/lower-calls.ts lowerClassPrototypeMethodCall).
import { run } from "./js-prototype-method-call-direct-helper.js";
run((line: string) => console.log(line));
