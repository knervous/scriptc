// @options: {"npmStatic": ["earlyhasown"]}
// A compiled-in package's var read before its initializer ran keeps an undefined arm; once it holds the object an
// aliased Object.assign made, hasOwnProperty dispatches to Object.prototype as JavaScript does.
import { run } from "./npm-early-hasown-lib/entry.ts";
run();
