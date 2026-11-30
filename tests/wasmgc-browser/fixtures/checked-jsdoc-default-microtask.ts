// @known-defect(engine,native,native-any): the default compile checks a JavaScript argument into a JSDoc boolean parameter (TypeError) inside a scheduled task, so the work the program awaits never settles (the Svelte jsdoc lane create1k hang); experimentalCheckedJsdoc fixes it
// @known-defect-expect: run: exit:1 expected
// A JSDoc boolean parameter given an object and a string from a microtask (the reduction of a page benchmark hang).
import { run } from "./checked-jsdoc-default-microtask-helper.js";
run((line: string) => console.log(line));
