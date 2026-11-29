// @native-only: compiled class values (the engine lane keeps classes on the page)
// Object.getPrototypeOf over an instance of a function-local class, read from an untyped function, with a method on
// the class that reads no capture.
import { run } from "./dyn-class-local-proto-untyped-helper.js";
console.log(run());
