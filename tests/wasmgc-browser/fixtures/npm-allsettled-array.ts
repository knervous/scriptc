// @options: {"npmStatic": ["allset"]}
// @native-only: the engine lane refuses the then handler first (a separate gap)
import { run } from "./npm-allsettled-array-lib/entry.ts";
run();
