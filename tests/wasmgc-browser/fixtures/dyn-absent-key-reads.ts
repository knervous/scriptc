// @native-only: engine dyn has no Object.create over an untyped prototype
// Reads of a key an object does not have answer undefined, also once a site has seen it missing: a key added later,
// an object of the same own keys whose prototype has the key, a null-prototype object, Object.prototype members,
// `in` and a deleted key behave as JavaScript's.
import { run } from "./dyn-absent-key-reads-helper.js";

console.log(run());
