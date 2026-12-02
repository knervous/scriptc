// @options: {"experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage requires browser native WasmGC
// Typed arrays kept as page buffers, held in an array and written through it (`d[0][e] = ...`, and `for (const t of
// d) t[e] = 0`): each write reaches its channel.
import { bands } from "./js-page-buffer-array-write-helper.js";
console.log(bands(4));
