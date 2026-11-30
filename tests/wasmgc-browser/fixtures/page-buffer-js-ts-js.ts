// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"]}
// @known-defect(native, native-any): typed code's view of the buffer is a view of its compiled copy: untyped code's views share that copy and see the write, the page's own view does not
// @known-defect-expect: stdout: held 97,98,99,100 untyped 90,98,99,100
// A page ArrayBuffer handed from untyped code to a typed function, which reads and writes it through a view, and back: the page's own view and an untyped view read the write.
import { crossing } from "./page-buffer-stays-page-lib/entry.ts";
crossing();
