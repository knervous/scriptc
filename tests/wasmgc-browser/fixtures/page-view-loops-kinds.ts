// @native-only: page typed arrays held untyped (experimentalPageBuffersStayPage) are the native dyn models'
// @options: {"npmStatic": ["pvkinds"], "experimentalPageBuffersStayPage": true}
// @hits: dyn\.pageLoopCopyIn$
// @hits: dyn\.pageLoopCopyOut$
// Readback unpacks over page typed arrays of each of the nine kinds, with experimentalPageBuffersStayPage: read as a
// typed array of the view's own kind (the kind its constructor names), into an array of the same kind and into a
// Uint8ClampedArray (rounding and clamping on write), then written back through the page view.
import { run } from "./page-view-loops-kinds-lib/entry.ts";
run();
