// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["viewfill"]}
// A compiled-in package's typed-array views over an ArrayBuffer, constructed through constructor aliases
// (`var U8 = Uint8Array`) as renderers fill index and vertex data (`new U8(buffer.getMappedRange()).set(data)`):
// element writes, `set` from an array and `set` from another view reach the buffer, whether it is the program's own
// or the page's (TextEncoder's), and the program reads them back.
import { run } from "./typed-array-view-npm-writes-lib/entry.ts";
run();
