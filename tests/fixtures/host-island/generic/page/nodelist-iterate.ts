// @native-any
// A NodeList (querySelectorAll's, childNodes) and an HTMLCollection iterated from untyped JavaScript
// (lib/nodelist-iterate.js): for...of, spread and Array.from.
import { run } from "./lib/nodelist-iterate.js";

for (const line of run()) console.log(line);
window.close();
