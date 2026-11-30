// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// @known-defect(native,native-any): Object.freeze, Object.seal and Object.preventExtensions of a JavaScript class instance are refused ("Cannot freeze, seal or prevent extensions of a compiled Tile instance"), as defect-dyn-class-ctor-freeze shows for a constructor's own freeze; JavaScript applies them, and the instance's defined properties and fields then refuse writes, deletes, additions and redefinitions as each level says
// @known-defect-expect: run: exit:1 Cannot freeze, seal or prevent extensions of a compiled
// Frozen, sealed and non-extensible JavaScript class instances whose constructor defines properties: writes, deletes, additions and redefinitions.
import { run } from "./known-dyn-class-defined-props-integrity-helper.js";
console.log(run());
