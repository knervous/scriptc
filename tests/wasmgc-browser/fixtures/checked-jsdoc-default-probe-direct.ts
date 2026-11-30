// @known-defect(engine,native,native-any): the default compile trusts a JSDoc parameter type and checks a JavaScript caller's argument into it (TypeError); experimentalCheckedJsdoc fixes it
// @known-defect-expect: run: exit:1 expected number
// A JSDoc number and string parameter called from JavaScript with a string, an array and an object (a JavaScript file of the program).
import { run } from "./checked-jsdoc-default-probe-direct-helper.js";
run((line: string) => console.log(line));
