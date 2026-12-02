// @native-only: experimentalPageBuffersStayPage is a native-model compile option
// @options: {"experimentalPageBuffersStayPage": true}
// A typed array built through a module alias of its constructor (`var U32 = Uint32Array; new U32(buffer, ...)`),
// held as `view | null` and written under an `if (view)` guard: the writes land in the shared buffer.
import { run } from "./js-typed-array-alias-write-helper.js";
run((line: string) => console.log(line));
