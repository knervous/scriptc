// @native-only: compiled class values (the engine lane keeps classes on the page)
// @native-refuses: a function-local class used as a value (its instance reaching Object.getPrototypeOf, its prototype object built by dyn.classPrototype) builds, and is fenced when the class value is first made: the fence must reach the top level
// @expect-native: before object,true,function
// @expect-native-fence: function-local class as a value yet [SC3002
// Object.getPrototypeOf over instances of a top-level class and of a class declared in a function (a factory, as a
// mixin's `return class extends base {}` is).
import { top, local } from "./dyn-class-local-prototype-helper.js";
console.log("before", top());
console.log(local());
