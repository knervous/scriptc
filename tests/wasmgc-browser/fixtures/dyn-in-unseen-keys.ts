// @native-only: the engine lane cannot pass a compiled class value to untyped code (marshalling classval)
// `in` tests and method reads of names no compiled object has had as a key yet, then after a plain object, a
// prototype, a constructor object and a null-prototype object gain them (and one loses its again).
import { run } from "./dyn-in-unseen-keys-helper.js";
console.log(run());
