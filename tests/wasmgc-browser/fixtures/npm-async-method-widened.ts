// @native-only: engine dyn has no promise of a checked value (the widened async method keeps its untyped return there)
// @options: {"npmStatic": ["asyncm"]}
// An async JavaScript method whose name is also a prototype-assigned function elsewhere keeps its promise when its
// signature widens to untyped values: called directly or through an untyped receiver, it settles as in JavaScript.
import { run } from "./npm-async-method-widened-lib/entry.ts";
run();
