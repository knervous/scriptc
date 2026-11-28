// @options: {"npmStatic": ["declarguments"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a decorated method reading `arguments`) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-arguments-lib/entry.ts";
run();
