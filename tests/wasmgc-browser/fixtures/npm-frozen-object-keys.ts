// @options: {"npmStatic": ["frozenkeys"]}
// Objects Object.freeze and Object.seal returned, as Map, Set and WeakMap keys in a compiled-in package.
import { run } from "./npm-frozen-object-keys-lib/entry.ts";
run();
