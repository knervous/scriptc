// A symbol key defined on an untyped object with Object.defineProperty is an own key: Reflect.ownKeys and
// Object.getOwnPropertySymbols list it, as they list one set by assignment.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-define-symbol-own-keys-helper.js";
console.log(probe());
