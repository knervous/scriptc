// @options: {"npmStatic": ["tafill-stay"], "experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage is a native dyn option
// The same calls on `new` typed arrays when page buffers stay page views.
import { run } from "./npm-typed-array-new-fill-stay-lib/entry.ts";
run();
