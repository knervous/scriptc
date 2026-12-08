// @native-any
// Element.getAnimations with a CSS animation running on a child: the browser's CSSAnimation (lib/get-animations.js).
import { running } from "./lib/get-animations.js";

for (const line of running()) console.log(line);
window.close();
