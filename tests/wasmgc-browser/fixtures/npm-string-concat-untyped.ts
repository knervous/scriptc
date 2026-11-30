// @options: {"npmStatic": ["strcat"]}
// String.prototype.concat over untyped values in a compiled-in package (a down-levelled template literal's form).
import { run } from "./npm-string-concat-untyped-lib/entry.ts";
run();
