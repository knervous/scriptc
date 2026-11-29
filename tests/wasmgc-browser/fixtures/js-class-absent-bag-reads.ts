// @native-only: untyped code adds an own property to a compiled class instance, which the engine model does not support
// Untyped reads of a name some objects have, on class instances without it (with and without property bags), before
// and after one instance gets it as an own property, and on a class whose prototype has it (an instance with no own
// property yet still finds it there).
import { run } from "./js-class-absent-bag-reads-helper.js";
console.log(run());
