// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"], "experimentalPageBuffersStayPage": true}
// A page ArrayBuffer written through an aliased view in untyped code, then handed to a Blob: the Blob and the page's own view carry the write. With experimentalPageBuffersStayPage.
import { blob } from "./page-buffer-stays-page-lib/entry.ts";
void blob();
