// A static `import * as` namespace that untyped code holds in a variable, stores in an object and passes on.
// @ts-ignore: an untyped helper
import { heldStatic } from "./dyn-namespace-static-helper.js";
console.log("held", heldStatic(5));
