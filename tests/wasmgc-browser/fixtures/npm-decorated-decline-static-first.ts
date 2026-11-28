// @options: {"npmStatic": ["declstatic-first"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (a static block before a decorated member) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-static-first-lib/entry.ts";
run();
