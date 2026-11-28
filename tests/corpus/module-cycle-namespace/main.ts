// A namespace import of a cycle member: reading its members before the
// member's declarations ran throws Node's ReferenceError, and the same
// reads work once they ran.
import * as a from "./a.ts";
console.log("main", a.total, a.Item.made);
