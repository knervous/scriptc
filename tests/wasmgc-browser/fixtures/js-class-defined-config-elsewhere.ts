// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// The names of configurable defined properties redefined and deleted on other objects (a plain object, another class's instance, a frozen object) leave the defining class's hot reads exact.
import { run } from "./js-class-defined-config-elsewhere-helper.js";
console.log(run());
