// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Configurable, non-writable properties JavaScript constructors define, read at shared sites before and after each instance's redefinition, write after being made writable, delete and re-creation.
import { run } from "./js-class-defined-config-reads-helper.js";
console.log(run());
