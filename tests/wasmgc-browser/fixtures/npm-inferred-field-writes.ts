// @options: {"npmStatic": ["inferfield"]}
// A compiled-in JavaScript class whose string-, boolean-, object- and array-inferred fields are written undefined,
// null, a number and an object from untyped code, then their own types again, then an absent property: JavaScript
// stores each value, and the class's methods read it back.
import { run } from "./npm-inferred-field-writes-lib/entry.ts";
run();
