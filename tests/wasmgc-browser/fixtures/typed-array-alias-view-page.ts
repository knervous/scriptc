// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["aliasview"]}
// @known-defect(native, native-any): a page ArrayBuffer is copied into compiled memory when it enters untyped code, so views of it are views of the copy: writes never reach the page's buffer (the page's own view and TextDecoder read the old bytes), and transfer() of the copy throws
// @known-defect-expect: stdout: held 46,46,46,46,46,46,46,46
// A compiled-in package's views of a page ArrayBuffer (one the page's own view holds, as getMappedRange() hands a
// buffer out), built through typed-array constructor aliases: each write reaches the page's buffer (the page's view
// and TextDecoder read it), set() from a compiled array writes it, a slice copies it, and transfer() detaches it under
// the view.
import { pageBuffers } from "./typed-array-alias-view-lib/entry.ts";
pageBuffers();
