// @options: {"npmStatic": ["arrpairs"]}
// @native-only: the engine lane refuses a callback whose parameter is an untyped array as a value first (SC2001), as in npm-literal-tuple-map
// find, findLast and some over an array literal of pairs built from untyped values (`any[][]`), with plain and
// destructuring callbacks.
import { run } from "./npm-array-literal-pairs-lib/entry.ts";
run();
