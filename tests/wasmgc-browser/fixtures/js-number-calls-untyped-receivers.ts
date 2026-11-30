// Number-returning methods called through untyped receivers in number contexts, across receivers of the class, inheriting and overriding subclasses, another class, plain objects and an own function of the method's name; receivers and arguments with side effects.
import { run } from "./js-number-calls-untyped-receivers-helper.js";
console.log(run(false));
