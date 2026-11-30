// @native-only: the engine model refuses `delete` of a compiled class instance's field with a TypeError of its own
// A JavaScript class's own method and getter read a field through `this` after untyped code deleted it.
import { after } from "./known-class-this-read-after-delete-helper.js";
console.log(after());
