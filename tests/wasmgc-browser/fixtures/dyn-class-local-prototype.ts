// @native-only: compiled class values (the engine lane keeps classes on the page)
// Object.getPrototypeOf over instances of a top-level class and of a class declared in a function (a factory, as a
// mixin's `return class extends base {}` is).
import { top, local } from "./dyn-class-local-prototype-helper.js";
console.log("before", top());
console.log(local());
