// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Warm read and write sites over properties a JavaScript class's constructor defines, while one instance's property is deleted and defined again and another's is made read-only.
import { run } from "./js-class-defined-props-warm-helper.js";
console.log(run());
