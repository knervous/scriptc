// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Hot read sites of configurable, non-writable defined properties stay exact when one instance's property is redefined, another's deleted and re-created, mid-run.
import { run } from "./js-class-defined-config-warm-helper.js";
console.log(run());
