// @native-only: the engine lane refuses Object.defineProperty on a compiled class instance ("called on non-object")
// @known-defect(native,native-any): the TypeError for a write to a read-only property a JavaScript constructor defined ends "of object" without the class (`'#<Ticket>'`)
// @known-defect-expect: stdout: of object | 4
// A write to a read-only property a JavaScript constructor defined throws the TypeError naming the object's class.
import { overwrite } from "./known-readonly-defined-write-helper.js";
console.log(overwrite());
