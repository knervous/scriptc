// A symbol key defined on an untyped object with Object.defineProperty is an own key: Reflect.ownKeys and
// Object.getOwnPropertySymbols list it, as they list one set by assignment.
// @known-defect(native, native-any): a symbol key defined with Object.defineProperty is missing from Reflect.ownKeys and Object.getOwnPropertySymbols
// @known-defect-expect: stdout: 1 0 2 1
// @ts-ignore: an untyped helper
import { probe } from "./dyn-define-symbol-own-keys-helper.js";
console.log(probe());
