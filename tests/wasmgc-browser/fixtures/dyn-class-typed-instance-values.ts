// @native-only: engine dyn refuses deleting a compiled class instance's field
// JavaScript class values beside their instances: `===` on class values, `typeof C.name`, names and lengths,
// constructor identity across a subclass, `in` and key order after deleting a declared field (of a class with no subclass) and adding it back, and
// a class value chosen at run time and constructed all behave as JavaScript's.
import { run } from "./dyn-class-typed-instance-values-helper.js";
run((line: string) => console.log(line));
