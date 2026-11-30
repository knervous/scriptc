// @native-only: the engine lane refuses deleting a compiled class instance's field
import { run } from "./dyn-class-deleted-field-read-helper.js";
console.log(run());
