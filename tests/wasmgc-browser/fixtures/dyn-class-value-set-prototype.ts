// @native-only: compiled class values (the engine lane keeps classes on the page)
// @native-refuses: Object.setPrototypeOf of a compiled class value to a prototype other than its own (its base class) is refused before any change: TypeError
// @expect-native: TypeError Object.setPrototypeOf on this compiled value is not supported yet
// @expect-native: true
// @expect-native: B.static
import { run } from "./dyn-class-value-set-prototype-helper.js";
console.log(run());
