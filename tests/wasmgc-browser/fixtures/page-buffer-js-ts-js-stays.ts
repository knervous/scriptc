// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"], "experimentalPageBuffersStayPage": true}
// @known-defect(native, native-any): with experimentalPageBuffersStayPage typed code's view is a view of the page buffer's compiled copy (typed code copies a page buffer in, the 2026-10-19 rule), while untyped code's views are the page's own: typed code's write reaches neither the page's view nor untyped code's
// @known-defect-expect: stdout: held 97,98,99,100 untyped 97,98,99,100
// A page ArrayBuffer handed from untyped code to a typed function, which reads and writes it through a view, and back: the page's own view and an untyped view read the write. With experimentalPageBuffersStayPage.
import { crossing } from "./page-buffer-stays-page-lib/entry.ts";
crossing();
