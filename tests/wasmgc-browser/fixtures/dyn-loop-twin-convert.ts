// Typed loop twins: a twin's stores convert NaN, -0, halves, out-of-range numbers and infinities as each kind's store
// does (wrapping, clamping with ties to even, rounding to f32).
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-convert-helper.js";
for (const line of probe() as (string | number)[]) console.log(line);
