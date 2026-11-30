// @options: {"npmStatic": ["racemix"]}
// @native-only: engine dyn refuses the untyped Promise<any> a helper builds (SC2009) before any race runs
// Promise.race in untyped code matches JavaScript: thenables and plain values are adopted, the first to settle wins,
// a rejection that settles first rejects, entries are adopted in order, and an empty iterable stays pending.
import { run } from "./npm-promise-race-mixed-lib/entry.ts";
run();
