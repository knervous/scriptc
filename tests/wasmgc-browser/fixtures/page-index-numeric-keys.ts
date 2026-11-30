// @native-only: the number-keyed index dispatcher (and a page typed array held untyped) is the native dyn models'
// @options: {"npmStatic": ["pageidx"], "experimentalPageBuffersStayPage": true}
// @hits: dyn\.pageIndexGet$
// @hits: dyn\.pageIndexSet$
// Page typed arrays read and written by number in untyped code, with experimentalPageBuffersStayPage: in-range,
// past-the-end, negative, -0, fractional, NaN and infinite indices, conversions on write, and a page DataView's own
// index properties. The page reads and writes each element with the number as its key (no stringified key).
import { run } from "./page-index-numeric-keys-lib/entry.ts";
run();
