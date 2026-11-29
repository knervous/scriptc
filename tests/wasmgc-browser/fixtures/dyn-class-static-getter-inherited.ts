// A base class's static getter, inherited by a derived class.
// @native-only: compiled class values (the engine lane keeps classes on the page)
// @known-defect(native,native-any): a JavaScript class with a static getter and a derived class fails at module start (defining the static accessor on the class value refuses a compiled getter) before any code runs
// @known-defect-expect: run: exit:1 accessor properties on this compiled value are not supported
import { run } from "./dyn-class-static-getter-inherited-helper.js";
console.log(run());
