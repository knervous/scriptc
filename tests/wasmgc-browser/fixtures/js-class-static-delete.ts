// @native-only: the engine lane refuses deleting a compiled class's own property
// A JavaScript class deleting statics its methods assign (`delete C.x`, `delete this["x"]` in a static method):
// reads answer undefined afterwards, and a later write adds the property back.
import { run } from "./js-class-static-delete-helper.js";
run((line: string) => console.log(line));
