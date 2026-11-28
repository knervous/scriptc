// @options: {"npmStatic": ["declsuper"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a decorated method calling `super`) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-super-lib/entry.ts";
run();
