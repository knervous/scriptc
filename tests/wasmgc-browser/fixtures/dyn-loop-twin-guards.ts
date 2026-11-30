// Typed loop twins: each guard failing (a plain array, another kind, a short array, a string number, a string or NaN
// bound, another output kind, a short output) runs the loop as written, with JavaScript's results.
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-guards-helper.js";
console.log(probe() as string);
