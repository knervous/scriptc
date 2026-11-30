// A base class's static getter, inherited by a derived class.
// @native-only: compiled class values (the engine lane keeps classes on the page)
import { run } from "./dyn-class-static-getter-inherited-helper.js";
console.log(run());
