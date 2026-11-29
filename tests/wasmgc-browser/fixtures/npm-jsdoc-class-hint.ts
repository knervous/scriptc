// @options: {"npmStatic": ["hintlib"]}
// A JSDoc class type on a package's JavaScript parameter, return or binding is a hint JavaScript never checks: a
// method or function whose JSDoc names a class, called with a plain object of the right shape, one of another shape,
// or a subclass instance, and a binding whose JSDoc names the class holding a plain object, all behave as
// JavaScript's.
import { main } from "./npm-jsdoc-class-hint-lib/entry.ts";
main();
