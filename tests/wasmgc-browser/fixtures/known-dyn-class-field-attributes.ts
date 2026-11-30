// @known-defect(engine,native,native-any): a JavaScript class instance's field keeps no attributes: Object.defineProperty(inst, "x", { writable: false }) and { enumerable: false } throw a TypeError where JavaScript makes the field read-only or hides it, and getOwnPropertyDescriptor answers writable, enumerable and configurable for every field
// @known-defect-expect: stdout: readonly TypeError
// A JavaScript class instance's fields made read-only and non-enumerable with Object.defineProperty.
import { run } from "./known-dyn-class-field-attributes-helper.js";
console.log(run());
