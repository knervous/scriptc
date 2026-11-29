// @native-only: untyped code adds an own property to a compiled class instance, which the engine model does not support
// A JavaScript class's zero-argument, nothing-returning methods called on instances while untyped code replaces them
// on one instance or through the prototype, before and after the name is any object's key; the instances' keys stay as
// JavaScript lists them.
import { run, meters } from "./js-class-callback-probes-helper.js";
console.log(run());
console.log(meters("ti" + "ck"));
