// A for-in loop whose key is a `var` the function declares later with a number (React's cloneElement and
// createElement reuse `propName` as the loop key and then as the argument count): the binding holds both.
import { run } from "./js-for-in-hoisted-var-helper.js";
run((line: string) => console.log(line));
