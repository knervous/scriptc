// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"]}
// @known-defect(native, native-any): untyped code holds the compiled copy of a page ArrayBuffer, which has no transfer(): it throws a TypeError
// @known-defect-expect: stdout: after TypeError
// A page ArrayBuffer detached by transfer(): byteLength 0, views made afterwards throw a TypeError (through an alias, the global constructor and DataView), and a view made before has length 0.
import { detach } from "./page-buffer-stays-page-lib/entry.ts";
detach();
