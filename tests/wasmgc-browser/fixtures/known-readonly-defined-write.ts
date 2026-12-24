// @native-only: the engine lane refuses Object.defineProperty on a compiled class instance ("called on non-object")
// @known-defect(native,native-any): the TypeError for a write to a read-only property a JavaScript constructor defined names the object `#<Object>`, not by its class (`'#<Ticket>'`): the class keeps such a property in a bag, which refuses the write
// @known-defect-expect: stdout: of object '#<Object>' | 4
// A write to a read-only property a JavaScript constructor defined throws the TypeError naming the object's class.
import { overwrite } from "./known-readonly-defined-write-helper.js";
console.log(overwrite());
