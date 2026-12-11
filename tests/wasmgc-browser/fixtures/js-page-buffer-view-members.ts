// @options: {"experimentalPageBuffersStayPage": true}
// @native-only: experimentalPageBuffersStayPage requires browser native WasmGC
// With page buffers kept as the page's, a typed array in JavaScript reads as an untyped value. One made in place and
// read at once (`Uint8Array.from(text, f).buffer`, `new Float32Array(4).byteLength`) still answers its own members.
import { decoded, sizes } from "./js-page-buffer-view-members-helper.js";
console.log(Array.from(new Uint8Array(decoded("AAECAw=="))).join(","));
console.log(sizes());
