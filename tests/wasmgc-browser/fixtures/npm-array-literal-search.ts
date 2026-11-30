// @options: {"npmStatic": ["arrsearch"]}
// Search methods on array literals of untyped values in a compiled-in package: find and findLast answer the element
// (or undefined), and the index searches compare as JavaScript does (strict, SameValueZero for includes).
import { run } from "./npm-array-literal-search-lib/entry.ts";
run();
