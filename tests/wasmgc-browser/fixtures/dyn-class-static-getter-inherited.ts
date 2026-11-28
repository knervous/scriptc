// A base class's static getter, inherited by a derived class.
// @native-only: compiled class values (the engine lane keeps classes on the page)
// @known-defect(native,native-any): a JavaScript class with a static getter and a derived class traps at module start (an illegal cast in the class values' static setup) before any code runs
// @known-defect-expect: run: exit:1 illegal cast
import { run } from "./dyn-class-static-getter-inherited-helper.js";
console.log(run());
