// @known-defect(native-any): an array literal of numbers held through a JSDoc `any` cast refuses a string element (TypeError: expected number) instead of taking it
// @known-defect-expect: run: exit:1 TypeError: expected number
// An array literal of numbers held through a JSDoc `any` cast takes a string element.
import { relabel } from "./known-any-cast-number-array-string-write-helper.js";
console.log(relabel());
