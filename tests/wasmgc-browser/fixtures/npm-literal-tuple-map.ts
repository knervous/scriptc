// @options: {"npmStatic": ["tmap"]}
// @native-only: the engine lane refuses the destructuring callback as a value first (SC2001), a separate gap
import { run } from "./npm-literal-tuple-map-lib/entry.ts";
run();
