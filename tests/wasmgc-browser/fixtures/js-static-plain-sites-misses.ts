// @options: {"experimentalStaticPlainSites": true}
// Plain-object sites guarded by one literal's predicted layout, reached by that literal's objects after each changed:
// keys in another order, a key deleted, frozen, read-only, a new prototype (data, an accessor, null), non-extensible,
// sealed, non-enumerable. Every changed object takes the generic path, with JavaScript's results and errors.
import { run } from "./js-static-plain-sites-misses-helper.js";
console.log(run());
