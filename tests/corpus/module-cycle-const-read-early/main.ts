// @exit: 1
// A cycle member's top level reads a const of the module that is still
// waiting at its import of it: Node's ReferenceError.
import { useB } from "./a.ts";
console.log(useB());
