// An untyped JavaScript class's own methods after one of its instance fields was deleted, and after a field was
// redefined as a non-writable data property: the method reads undefined (so `version++` is NaN), and the redefinition
// is allowed since the field is configurable.
import { observed } from "./lib/observable-field.js";

const v: any = observed(1);
v.x = 2;
delete v.version;
console.log("version" in v, v.version, Object.keys(v).join(","));
v.x = 5;
console.log(v.x, v.version, Object.keys(v).join(","));
Object.defineProperty(v, "_x", { value: 9, writable: false, configurable: true, enumerable: true });
console.log(v.x, Object.getOwnPropertyDescriptor(v, "_x")!.writable, Object.keys(v).join(","));
