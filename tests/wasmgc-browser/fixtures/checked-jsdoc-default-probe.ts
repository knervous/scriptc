// @options: {"npmStatic": ["cjprobe"]}
// @known-defect(engine,native,native-any): the default compile trusts a JSDoc parameter type and checks a JavaScript caller's argument into it (TypeError); experimentalCheckedJsdoc fixes it
// @known-defect-expect: run: exit:1 expected number
// A JSDoc number and string parameter called from JavaScript with a string, an array and an object (a package compiled in).
import { main } from "./checked-jsdoc-default-probe-lib/entry.ts";
main();
