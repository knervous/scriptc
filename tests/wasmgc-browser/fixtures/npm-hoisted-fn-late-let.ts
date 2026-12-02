// @options: {"npmStatic": ["stratalib"]}
// A compiled-in JavaScript function's hoisted function declaration reads arrows a later `let` declares (a UI renderer
// UI's Strata controller: `function ae() { ... re(t) ... }` after `let M = ..., re = ...`), called once the `let` ran.
import { run } from "./npm-hoisted-fn-late-let-lib/entry.ts";
run();
