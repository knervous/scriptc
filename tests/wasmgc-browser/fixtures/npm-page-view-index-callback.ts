// @options: {"npmStatic": ["pvidx"], "experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage is a native dyn option
// A page typed array indexed by a callback's index argument in a compiled-in package: every, some and map compare two
// of them element by element; forEach, a compound assignment and `in` write and test through a number.
import { run } from "./npm-page-view-index-callback-lib/entry.ts";
run();
