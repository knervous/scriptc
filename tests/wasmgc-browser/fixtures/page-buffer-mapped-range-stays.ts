// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"], "experimentalPageBuffersStayPage": true}
// The mapped-range shape: a page ArrayBuffer the page keeps a view of, filled in untyped code through an aliased Float32Array's set() from a compiled array, then read by the page (as WebGPU reads a mapped range at unmap). With experimentalPageBuffersStayPage.
import { mapped } from "./page-buffer-stays-page-lib/entry.ts";
mapped();
