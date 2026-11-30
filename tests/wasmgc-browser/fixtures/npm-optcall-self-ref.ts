// @options: {"npmStatic": ["optself"]}
// A function in a compiled-in package that passes itself as an argument of an optional-chain call lowers its chain as
// its own (the reference lowers another copy of the function, which must not see the outer chain).
import { run } from "./npm-optcall-self-ref-lib/entry.ts";
run();
