// @native-only: engine dyn cannot hold a class as a value (`Gear.prototype`)
// Method reads and calls through a JavaScript class instance's property bag chain, at warm sites, before and after the chain's objects and links change.
import { run } from "./js-class-chain-get-cache-helper.js";
console.log(run());
