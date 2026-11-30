// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Own keys, their order and enumerability on JavaScript class instances whose constructor defines properties among its field writes.
import { run } from "./js-class-defined-props-keys-helper.js";
console.log(run());
