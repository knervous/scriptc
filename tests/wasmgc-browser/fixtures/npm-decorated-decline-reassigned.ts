// @options: {"npmStatic": ["declreassigned"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a reassigned binding) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-reassigned-lib/entry.ts";
run();
