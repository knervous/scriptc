// @options: {"npmStatic": ["parr"]}
// @native-only: engine dyn refuses the Symbol.iterator read first (SC1090 symbol-keyed access)
import { run } from "./npm-promise-array-iterable-lib/entry.ts";
run();
