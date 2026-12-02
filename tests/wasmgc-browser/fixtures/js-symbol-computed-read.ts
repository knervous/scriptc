// @native-only: the page global Symbol is read through native dyn (engine dyn keeps the fence)
// A computed read on the global Symbol in compiled-in JavaScript (Vue's builtInSymbols).
import { run } from "./js-symbol-computed-read-helper.js";
console.log(run());
