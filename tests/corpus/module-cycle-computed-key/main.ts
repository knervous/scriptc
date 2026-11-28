// @exit: 1
// Computed member keys evaluate where their object literal or class is
// evaluated. Inside a try, an object literal's computed key that reads a
// cycle member's const before its declaration ran throws; a class
// declaration's computed method key that does the same is uncaught.
import { table } from "./table.ts";
console.log("main", Object.keys(table));
