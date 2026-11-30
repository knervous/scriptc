// @native-only: engine dyn cannot hold a class as a value (`Memo.prototype`)
// Untyped reads of a name more classes hold than the class-index tests take, on instances of classes that lack it, before and after their prototype chains change.
import { run } from "./js-class-absent-chain-covered-helper.js";
console.log(run());
