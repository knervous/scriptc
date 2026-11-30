// @options: {"npmStatic": ["allset"]}
// @native-only: the engine lane refuses the then handler first (a separate gap)
// @known-defect(native,native-any): Promise.allSettled over an array variable has no lowering (SC2020); Babylon Lite (enable-async-shader-pipeline-compilation.js) waits for pipeline preparations this way
// @known-defect-expect: run: exit:1 'Promise.allSettled over this argument shape'
import { run } from "./npm-allsettled-array-lib/entry.ts";
run();
