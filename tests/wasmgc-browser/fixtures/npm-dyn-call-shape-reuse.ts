// @options: {"npmStatic": ["shapereuse"]}
// @native-only: the engine lane stops first at an unrelated untyped method call ("o[k] is not a function"; each form alone passes there)
// An untyped call site called with callbacks whose results rotate through every kind, sync and async, through functions and
// methods on an object literal and a class, answers each callback's own result. (In the plain native lane an async function
// whose result is a page value once stored it in its promise in extern form, so an untyped await read a number as an object.)
import { run } from "./npm-dyn-call-shape-reuse-lib/entry.ts";
run();
