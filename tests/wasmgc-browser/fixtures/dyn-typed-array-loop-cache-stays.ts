// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"experimentalPageBuffersStayPage": true}
// With experimentalPageBuffersStayPage, loops whose page storage changes under them: a WebGPU-shaped mapped range
// written through an aliased Float32Array and unmapped partway (the page reads the bytes and detaches the range), and
// a page buffer transferred mid-loop, and a length-tracking view of a resizable page buffer grown and shrunk mid-loop;
// reads past the current end are undefined and writes there go nowhere, as in JavaScript.
import { detachPage, resizeMidLoop, unmapMidLoop } from "./dyn-typed-array-loop-cache-stays-helper.js";

console.log(unmapMidLoop());
console.log(detachPage());
console.log(resizeMidLoop());
