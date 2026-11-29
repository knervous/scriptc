// @native-only: the engine lane has no lowering for Object.create over an untyped prototype
// Integer keys of untyped objects beyond plain data: a getter, inherited keys (one added later), a null-prototype
// object, a frozen object and a class instance.
import { run } from "./dyn-number-keys-objects-helper.js";
console.log(run());
