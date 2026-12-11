// `C.prototype.isPrototypeOf(instance)` over a JavaScript class and its subclass, directly and through an untyped
// helper: a compiled instance's prototype chain is its class's prototype data, then its base class's. Plain objects,
// arrays and primitives keep JavaScript's answers, and a nullish receiver its TypeError.
import { run } from "./js-class-is-prototype-of-helper.js";
run((line: string) => console.log(line));
