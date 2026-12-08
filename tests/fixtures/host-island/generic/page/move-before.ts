// @native-any
// Element.moveBefore from untyped JavaScript (lib/move-before.js): a state-preserving move and its two refusals.
import { run } from "./lib/move-before.js";

for (const line of run()) console.log(line);
window.close();
