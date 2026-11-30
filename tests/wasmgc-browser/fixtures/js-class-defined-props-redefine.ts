// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Redefining configurable and non-configurable data properties a JavaScript class's constructor defines, from outside and from the class's methods, with constant and computed keys.
import { run } from "./js-class-defined-props-redefine-helper.js";
console.log(run());
