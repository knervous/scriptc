// @options: {"npmStatic": ["assignhasown"]}
// A compiled-in package's var statement whose later declarations read the earlier ones: those reads run after the
// earlier initializers, so the vars keep their object types (no undefined arm), and the objects answer hasOwnProperty
// from Object.prototype inside a for-in loop.
import { run } from "./npm-assign-hasown-lib/entry.ts";
run();
