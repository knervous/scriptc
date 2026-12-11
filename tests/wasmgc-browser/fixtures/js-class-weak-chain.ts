// @native-only: compiled WeakMap objects exist in the native object model (the engine lane keeps the page's)
// Nested weak maps keyed by instances of classes with no prototype data, every own-key view of a key before and after
// it has entries, own properties added and deleted around the entries, many keys at once, and
// keys whose classes define an id at construction (their bag made over a prototype chosen among their subclasses').
import { run, chosen } from "./js-class-weak-chain-helper.js";
console.log(run());
console.log(chosen());
