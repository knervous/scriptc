// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Descriptors of the properties a JavaScript class's constructor defines, for every attribute combination.
import { run } from "./js-class-defined-props-descriptors-helper.js";
console.log(run());
