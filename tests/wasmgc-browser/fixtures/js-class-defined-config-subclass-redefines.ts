// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// A subclass redefines a configurable defined property at construction while hot reads go on over other classes' instances: each keeps its own value.
import { run } from "./js-class-defined-config-subclass-redefines-helper.js";
console.log(run());
