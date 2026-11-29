// @native-only: the engine lane fences this the same way; the directive below judges the native lanes
// @native-refuses: an async generator declared inside a function body of untyped code has no lowering yet (SC3002): the fence must reach the top level, not the program's catch
// @expect-native: before
// @expect-native-fence: yet [SC3002
// @release-refuses: does not support async function
// A fence caught by the program's own catch once printed as an ordinary TypeError.
console.log("before");
import { run } from './w9-fence-uncatchable-helper.js';
console.log(run());
