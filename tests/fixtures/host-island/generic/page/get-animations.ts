// @native-any
// Element.getAnimations with nothing animating: an empty array, alone and with { subtree: true } (lib/get-animations.js).
import { quiet } from "./lib/get-animations.js";

for (const line of quiet()) console.log(line);
window.close();
