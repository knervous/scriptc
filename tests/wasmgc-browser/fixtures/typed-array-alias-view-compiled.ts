// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["aliasview"]}
// A compiled-in package's views of the program's own ArrayBuffer, built through typed-array constructor aliases (a
// var, a const, an object property, a parameter, DataView's) with (buffer), (buffer, offset) and (buffer, offset,
// length): each write is the buffer's byte, read through another view, the buffer's slice and TextDecoder; JS's range
// errors; a subarray; a write after memory grows; a compiled matrix held untyped, viewed again through the alias.
import { compiledBuffers } from "./typed-array-alias-view-lib/entry.ts";
compiledBuffers();
