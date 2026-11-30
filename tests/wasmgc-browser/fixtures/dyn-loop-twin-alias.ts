// Typed loop twins: an output that overlaps the input at an offset, ahead and behind: every read sees the writes the
// loop as written would have made.
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-alias-helper.js";
for (const line of probe() as (string | number)[]) console.log(line);
