// @options: {"npmStatic": ["parr"]}
// @native-only: engine dyn refuses the Symbol.iterator read first (SC1090 symbol-keyed access)
// @known-defect(native,native-any): an array whose elements are all promises (and a Set of them), seen from untyped code, has no Symbol.iterator: typeof list[Symbol.iterator] is "undefined", and Promise.race(list) throws "object is not iterable" (for-of over it works)
// @known-defect-expect: run: exit:1 object is not iterable
import { run } from "./npm-promise-array-iterable-lib/entry.ts";
run();
