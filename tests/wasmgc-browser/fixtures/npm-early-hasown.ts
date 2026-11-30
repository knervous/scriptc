// @options: {"npmStatic": ["earlyhasown"]}
// @known-defect(engine, native, native-any): a var read before its initializer ran keeps an undefined arm, and hasOwnProperty on that union of an Object.assign intersection is an SC2020 fence where JavaScript dispatches to Object.prototype
// @known-defect-expect: run: exit:1 hasOwnProperty' is part of the standard library types but has no scriptc lowering yet
// A compiled-in package's var read before its initializer ran keeps an undefined arm; once it holds the object an
// aliased Object.assign made, hasOwnProperty dispatches to Object.prototype as JavaScript does.
import { run } from "./npm-early-hasown-lib/entry.ts";
run();
