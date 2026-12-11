// @options: {"npmStatic": ["forkstack"]}
// An untyped package's module variables that take values their checker type leaves out: an element read
// (`count = stack[--index]`, React DOM's tree-fork stack) and a function-local `var` the function reuses for an object
// (its deferred lane). Each is dyn from registration on, before any body reads or writes it: the optional-read
// prepass no longer narrows it back to the checker's `number | undefined`, and its declaration no longer widens it
// to dyn after bodies were lowered against a number.
import { run } from "./npm-untyped-global-element-write-lib/entry.ts";
run();
