// Typed loop twins: indexes the range guard must refuse, each in a loop that gets a twin: a trip count one past the
// length, a start offset, a stride, an induction past 2^31, a scale that leaves the array; each beside the same loop in
// range. And a page buffer resized inside the loop through a call (no twin: its body makes a call, and a view of a page
// buffer is not a compiled typed array; compiled code builds no resizable buffer). Every case answers as JavaScript.
// @native-only: typed loop twins are a native dyn pass
// @options: {"experimentalTypedLoopTwins": true, "experimentalPageBuffersStayPage": true}
// @ts-ignore: an untyped helper
import { probe } from "./dyn-loop-twin-bounds-helper.js";
console.log(probe());
