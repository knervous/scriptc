// @options: {"npmStatic": ["awthrow"]}
// @native-only: the engine lane stops first at dyn array iteration (dynIterN), a separate engine gap
// Awaiting a thenable whose then throws rejects with the thrown value, and a throw after it resolved is ignored.
import { run } from "./npm-await-thenable-then-throws-lib/entry.ts";
run();
