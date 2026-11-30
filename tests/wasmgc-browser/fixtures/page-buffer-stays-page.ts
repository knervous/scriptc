// @native-only: the option is browser native dyn's
// @options: {"npmStatic": ["pagebufs"], "experimentalPageBuffersStayPage": true}
// experimentalPageBuffersStayPage: a compiled-in package's page ArrayBuffer (one a page view holds, as getMappedRange()
// hands a buffer out) stays the page's own value. Its own members answer (maxByteLength, transfer(), slice() on the
// page), a page write made before the first compiled view is in that view, compiled views of the buffer share one
// copy and one `.buffer`, and a buffer compiled code makes with an untyped length is compiled storage.
import { run } from "./page-buffer-stays-page-lib/entry.ts";
run();
