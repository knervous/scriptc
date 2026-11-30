// @native-only: engine dyn cannot hold a class as a value (`Bell.prototype`)
// Untyped reads along prototype chains of plain objects and class instances, at warm sites, while the chains' objects and links change.
import { run } from "./js-dyn-chain-table-reads-helper.js";
console.log(run());
