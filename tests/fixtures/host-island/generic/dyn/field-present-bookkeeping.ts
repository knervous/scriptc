// An untyped JavaScript class's instance fields written by its own accessor, deleted, and created again by it, read
// through `any`: presence after a delete, `in`, own keys in order, and another instance left as it was.
import { observed } from "./lib/observable-field.js";

const v: any = observed(1);
v.x = 3;
console.log(v.x, v.version, v.changed, Object.keys(v).join(","));
delete v.changed;
console.log("changed" in v, v.changed, Object.keys(v).join(","));
v.x = 4;
console.log(v.x, v.version, v.changed, Object.keys(v).join(","));
const other: any = observed(7);
console.log(other.x, other.version, "changed" in other, Object.keys(other).join(","));
