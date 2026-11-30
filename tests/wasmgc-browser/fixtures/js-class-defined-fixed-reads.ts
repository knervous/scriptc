// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// Fixed data properties JavaScript constructors define on `this`, read at hot shared sites across more classes than a reader's front tests, before and after every write, delete and redefinition is refused.
import { run } from "./js-class-defined-fixed-reads-helper.js";
console.log(run());
