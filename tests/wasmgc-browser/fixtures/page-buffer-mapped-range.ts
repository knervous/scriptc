// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"]}
// @known-defect(native, native-any): a page ArrayBuffer is copied into compiled memory when it enters untyped code, so set() through the aliased view fills the copy and the page reads zeros
// @known-defect-expect: stdout: mapped 0,0,0,0,0,0,0,0
// The mapped-range shape: a page ArrayBuffer the page keeps a view of, filled in untyped code through an aliased Float32Array's set() from a compiled array, then read by the page (as WebGPU reads a mapped range at unmap).
import { mapped } from "./page-buffer-stays-page-lib/entry.ts";
mapped();
