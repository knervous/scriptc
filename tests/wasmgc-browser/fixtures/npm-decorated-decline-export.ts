// @options: {"npmStatic": ["declexport"]}
// @refuse: classes declared in the program
// A down-levelled decorated class the rewrite declines (exported binding: `export let Base = ...`) is left as it was, so a subclass of it is refused as before.
import { run } from "./npm-decorated-decline-export-lib/entry.ts";
run();
