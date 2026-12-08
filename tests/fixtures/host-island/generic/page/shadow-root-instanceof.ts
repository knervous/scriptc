// @native-any
// `instanceof ShadowRoot` on a document with no shadow trees: false for the document, an element's root node and a
// detached element's (as a page library tests where an element lives), not a TypeError.
import { roots } from "./lib/shadow-root-instanceof.js";

for (const line of roots()) console.log(line);
window.close();
