// Typed loop twins: untyped loops over typed arrays (an f64 re-base into f32 records, an int32 map, rows through an inner
// loop) give the bytes they give as written.
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-map-helper.js";
for (const line of probe() as (string | number)[]) console.log(line);
