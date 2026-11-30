// @native-only: engine dyn cannot marshal the class values the helper's reflection reads
// @known-defect(native, native-any): Object.freeze of a JavaScript class instance in its constructor is refused ("Cannot freeze, seal or prevent extensions")
// @known-defect-expect: stdout: Cannot freeze, seal or prevent extensions of a compiled
// A constructor freezes its instance: a later write throws in strict code, the keys and values stay, isFrozen is true.
import { describe } from "./defect-dyn-class-ctor-freeze-helper.js";
console.log(describe());
