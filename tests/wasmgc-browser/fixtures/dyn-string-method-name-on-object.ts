// @native-only: method calls on values untyped code holds
// A string method's name called on an object that defines it (by assignment, element assignment or shorthand), with
// more arguments than the string method takes: the object's method runs. Strings still take the string methods.
import { run } from "./dyn-string-method-name-on-object-helper.js";
console.log(run([" x ", "p,q,r"]));
