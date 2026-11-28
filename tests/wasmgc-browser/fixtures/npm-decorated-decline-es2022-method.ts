// @options: {"npmStatic": ["decl22"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (ES2022 emit decorating a method in its leading static block, before any descriptor could hold the method) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-es2022-method-lib/entry.ts";
run();
