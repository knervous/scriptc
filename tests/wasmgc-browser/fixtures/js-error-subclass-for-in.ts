// for-in over an instance of a JavaScript Error subclass walks the own fields its constructor added.
import { walk } from "./js-error-subclass-for-in-helper.js";
console.log(walk());
