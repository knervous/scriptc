// @world: dom-only
// @native-only: under engine dyn the instance reaches the page as a class facade (a Proxy), which the page's structuredClone refuses with a DataCloneError (a separate engine gap)
// structuredClone of a class instance whose result stays in untyped code: a plain object of the instance's own data
// properties, with no prototype link (no methods, no accessors), independent of the instance.
import { run } from "./structured-clone-dom-class-untyped-helper.js";
console.log(run());
