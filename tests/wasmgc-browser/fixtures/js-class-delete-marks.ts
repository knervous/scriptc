// @native-only: `delete` of a class instance's property from untyped code compiles on the native object model
// Reads of a field every instance has from construction take its slot until a delete may have removed one. Only a delete
// whose receiver may be a class instance counts (backend/wasmgc/emitter.ts markDelete), and every such delete must.
import { run } from "./js-class-delete-marks-helper.js";
run((line: string) => console.log(line));
