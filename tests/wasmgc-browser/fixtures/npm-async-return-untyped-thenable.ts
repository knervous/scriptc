// @options: {"npmStatic": ["asyncthen"]}
// @native-only: the engine lane stops first at dyn array iteration (dynIterN), a separate engine gap
// An async function returning an untyped callback's result resolves its promise with Promise Resolve semantics: thenables that
// resolve, reject, throw from then, call both callbacks or resolve twice, native promises and async results are adopted,
// a non-callable then is a plain value, and then runs in a later job; `return await op()` is the control.
import { run } from "./npm-async-return-untyped-thenable-lib/entry.ts";
run();
