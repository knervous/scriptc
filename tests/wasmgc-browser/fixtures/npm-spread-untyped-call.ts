// @options: {"npmStatic": ["spreadcall"]}
// @native-only: the engine lane meets other gaps in this compiled-in package first (a spread push through `this`, for-of over a rest parameter)
// Spread arguments in calls through untyped values in a compiled-in package: method calls keep their receiver, and a
// non-iterable spread throws a TypeError.
import { run } from "./npm-spread-untyped-call-lib/entry.ts";
run();
