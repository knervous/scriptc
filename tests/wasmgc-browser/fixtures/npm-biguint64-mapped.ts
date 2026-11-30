// @options: {"npmStatic": ["bu64"]}
// @native-only: the engine lane refuses the DataView over a dynamic buffer first (a separate gap)
import { run } from "./npm-biguint64-mapped-lib/entry.ts";
run();
