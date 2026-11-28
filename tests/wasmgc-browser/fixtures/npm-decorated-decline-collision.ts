// @options: {"npmStatic": ["declcollision"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a local the module also declares) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-collision-lib/entry.ts";
run();
