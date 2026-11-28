// Object.getPrototypeOf / Reflect.getPrototypeOf / __proto__ / no-op setPrototypeOf of class values: a derived class's prototype is its base class,
// a base class's is Function.prototype; static members inherit along the same chain.
// @native-only: compiled class values (the engine lane keeps classes on the page)
import { run } from "./dyn-class-value-prototype-helper.js";
console.log(run());
