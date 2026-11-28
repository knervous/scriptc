// @known-defect(engine): engine dyn calls a typed array read from a JavaScript field first assigned in a method as a function (even `buf.length`)
// @known-defect-expect: run: exit:1 undefined is not a function
// @options: {"npmStatic": ["tafield"]}
// Element writes (plain, compound, increment) into a typed array read from a JavaScript field that is undefined until
// a method assigns it: the writes store into the array, and before the assignment the write is a TypeError.
import { run } from "./npm-typed-array-field-store-lib/entry.ts";
run();
