// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Configurable defined properties redefined at construction (a subclass, a second definition), read early through a method, then read hot.
import { run } from "./js-class-defined-config-construction-helper.js";
console.log(run());
