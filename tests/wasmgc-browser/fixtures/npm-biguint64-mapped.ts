// @options: {"npmStatic": ["bu64"]}
// @native-only: the engine lane refuses the DataView over a dynamic buffer first (a separate gap)
// @known-defect(native,native-any): new BigUint64Array has no lowering (SC2020); Babylon Lite (gpu-task-timer.js) reads GPU timestamp queries through it
// @known-defect-expect: run: exit:1 'new BigUint64Array' is part of the standard library types but has no scriptc lowering yet
import { run } from "./npm-biguint64-mapped-lib/entry.ts";
run();
