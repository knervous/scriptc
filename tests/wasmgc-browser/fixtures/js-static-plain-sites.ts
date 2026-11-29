// @options: {"experimentalStaticPlainSites": true}
// Plain-object sites whose receivers come from one object literal, guarded by that literal's layout, then objects of
// that literal whose layout changed: an added key, a key deleted and added back, an accessor, a frozen object written.
import { run } from "./js-static-plain-sites-helper.js";
console.log(run());
