// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"experimentalPageBuffersStayPage": true}
// A WebGPU-shaped mapped range filled by untyped code (Uint16 indices from a compiled array through an alias, Float32
// positions by element writes at an offset, bytes through a subarray, a DataView write, a direct Uint8Array): with
// experimentalPageBuffersStayPage every view is the page's view of the page's buffer, so the page reads every write
// at unmap, and the views read as detached afterwards.
import { upload } from "./page-buffer-mapped-range-views-stays-helper.js";

console.log(upload(new Uint16Array([0, 1, 2, 65535]), new Float32Array([0.5, -1, 1.25, 3])));
