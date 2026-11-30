// @options: {"npmStatic": ["optnest"]}
// A recursive function passing itself through nested optional-chain calls in a compiled-in package compiles and runs as JavaScript.
import { run } from "./npm-optcall-self-nested-lib/entry.ts";
run();
