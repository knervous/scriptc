// @native-only: engine dyn has no write of a compiled class instance's prototype
// @known-defect(native, native-any): a compiled class instance keeps its class: giving it another prototype by `__proto__` throws Object.setPrototypeOf's TypeError where JavaScript changes it
// @known-defect-expect: stdout: other TypeError Object.setPrototypeOf on this compiled value is not supported yet
// `o.__proto__ = p` in untyped code on a class instance: the class's own prototype, a value that is no object, and another
// prototype; and on a plain object.
import { run } from "./untyped-proto-write-class-helper.js";
run();
