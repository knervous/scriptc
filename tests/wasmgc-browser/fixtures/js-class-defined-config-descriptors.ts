// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Descriptors, key lists, JSON, spread, for-in and probes of configurable defined properties before and after a redefinition and a delete.
import { run } from "./js-class-defined-config-descriptors-helper.js";
console.log(run());
