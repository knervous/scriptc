// A JavaScript class field written from a constructor parameter and called as `this.sink(…)` calls the closure most
// constructions pass directly, behind a check that the field holds it: other closures, a function reading its
// receiver and `arguments`, a rewritten field, a non-function and a missing value behave as JavaScript's.
import { run } from "./dyn-class-field-known-closure-helper.js";
run((line: string) => console.log(line));
