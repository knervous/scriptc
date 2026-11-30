// @options: {"npmStatic": ["thadopt"]}
// @native-only: the engine lane is not this defect's subject
// @known-defect(native,native-any): await, return or Promise.resolve of an instance whose class defines then fulfil with the instance itself instead of adopting it (Node: the thenable's outcome); the plain-object cases adopt
// @known-defect-expect: stdout: class resolves await fulfils {"t":"ok"}
import { run } from "./npm-thenable-adoption-gaps-lib/entry.ts";
run();
