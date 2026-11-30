// @options: {"npmStatic": ["thenop"]}
// @native-only: the engine lane fails first with "value from JavaScript is not the expected compiled object" (a separate engine-dyn gap)
// Promise reactions with an untyped handler parameter (then with one or two handlers, then of a value, catch, finally)
// settle as JavaScript does with what the handler returns, adopting thenables, and a lifecycle queue that serializes
// operations through `lifecycle.then(operation)` hands back each result.
import { run } from "./npm-then-untyped-callback-lib/entry.ts";
run();
