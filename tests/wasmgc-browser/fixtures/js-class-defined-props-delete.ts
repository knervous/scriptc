// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Deleting configurable and non-configurable properties a JavaScript class's constructor defines.
import { run } from "./js-class-defined-props-delete-helper.js";
console.log(run());
