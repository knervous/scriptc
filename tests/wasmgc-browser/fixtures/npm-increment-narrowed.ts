// @native-only: engine dyn builds an invalid module for `new Uint8Array(data.buffer)` over an untyped value (an existing engine defect, not this fixture's subject)
// @options: {"npmStatic": ["incnarrow"]}
// `x++` on a variable whose slot is untyped (declared without a value) but which was just assigned a number: the
// increment reads, converts and stores as JavaScript does.
import { run } from "./npm-increment-narrowed-lib/entry.ts";
run();
