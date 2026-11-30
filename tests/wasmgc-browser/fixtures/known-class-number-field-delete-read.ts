// @native-only: the engine model refuses `delete` of a compiled class instance's field with a TypeError of its own
// A closure reads a captured JavaScript class instance's number field after untyped code deleted it.
import { reread } from "./known-class-number-field-delete-read-helper.js";
console.log(reread());
