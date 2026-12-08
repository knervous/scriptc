// @options: {"npmStatic": ["getcall"]}
// @native-only: the engine lane answers "o[k] is not a function" (an engine-dyn gap)
// Calling the function a class's getter answers, on an untyped instance: the getter runs, and the function gets the
// instance as `this`. A class with a method or a field of the same name keeps its own call.
import { run } from "./npm-getter-call-lib/entry.ts";
run();
