// @options: {"npmStatic": ["parrdyn"]}
// @native-only: engine dyn refuses the Symbol.iterator read first (SC1090 symbol-keyed access)
// An array of promises in untyped code is an array to it: its Symbol.iterator, element writes, push, map, slice, indexOf,
// and Promise.all/race over it and over a Set of its elements.
import { run } from "./npm-promise-array-dyn-lib/entry.ts";
run();
