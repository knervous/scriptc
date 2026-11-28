// @options: {"npmStatic": ["declprivate"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a decorated method using a #private name) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-private-lib/entry.ts";
run();
