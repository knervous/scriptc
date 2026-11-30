// @native-only: engine dyn cannot hold a class as a value (the mixin's class)
// @known-defect(native,native-any): instances of a class that extends a class a function makes (`class Blend extends mix(Root)`) do not see a name the base's prototype gains later (`Root.prototype.tag = …` reads undefined); JavaScript finds it through the mixin's class.
// @known-defect-expect: stdout: undefined undefined undefined
// A name added to a base class's prototype, read on instances of a class that extends a mixin over that base.
import { run } from "./known-dyn-mixin-prototype-chain-helper.js";
console.log(run());
