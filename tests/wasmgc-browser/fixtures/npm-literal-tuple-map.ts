// @options: {"npmStatic": ["tmap"]}
// @native-only: the engine lane refuses the destructuring callback as a value first (SC2001), a separate gap
// @known-defect(native-any): with native any, `map`/`flatMap` over an array literal of pairs or records built from untyped values in a compiled-in package is refused as "calls of the generic method 'map' through this receiver" (SC1090); the plain native lane compiles it
// @known-defect-expect: run: exit:1 calls of the generic method 'map' through this receiver
import { run } from "./npm-literal-tuple-map-lib/entry.ts";
run();
