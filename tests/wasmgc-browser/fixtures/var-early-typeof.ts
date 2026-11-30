// @known-defect(engine): engine dyn answers typeof of a helper module's var read before its initializer ran as "string", where the var holds undefined
// @known-defect-expect: stdout: string object
// typeof of a module var read before its initializer ran is "undefined"; after the store it is the value's type.
import { after, before } from "./var-early-typeof-helper.js";
console.log(before, after);
