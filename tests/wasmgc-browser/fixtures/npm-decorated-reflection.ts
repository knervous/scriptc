// @native-only: tslib defines Symbol.metadata on the class value, which engine dyn cannot hold
// @profile: a decorated method, getter, setter or accessor of a down-levelled decorated class keeps a member of its own name that calls what the decorators answered, so reflection on the prototype (its descriptor, the function's name and length, its identity) sees that member, not the decorator's function; calls give the same results. Node prints `function "" true run(101)` (the decorator's anonymous function)
// @expect: function "run" true run(101)
// @options: {"npmStatic": ["decoreflect"]}
// Reflection on a decorated method of a class built by TypeScript's down-levelled standard decorators.
import { run } from "./npm-decorated-reflection-lib/entry.ts";
run();
