// @known-defect(native,native-any): Object.keys of a JavaScript class answers no keys; JavaScript lists its own enumerable statics (a declared static field, then one its static method assigned).
// @native-only: the engine lane answers class keys through its own model
// @known-defect-expect: stdout: keys []
// Object.keys of a class with a declared static field and a static its method assigns.
import { run } from "./defect-class-static-keys-helper.js";
run((line: string) => console.log(line));
