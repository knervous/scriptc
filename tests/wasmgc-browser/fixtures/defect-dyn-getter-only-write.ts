// @known-defect(native,native-any): a strict-mode write to an object literal's getter-only property throws TypeError "Cannot assign to read only property 'reading' of object"; V8 says "Cannot set property reading of #<Object> which has only a getter".
// @known-defect-expect: stdout: TypeError: Cannot assign to read only property
// A strict-mode write to an accessor property that has no setter throws V8's TypeError.
import { attempt } from "./defect-dyn-getter-only-write-helper.js";

console.log(attempt());
