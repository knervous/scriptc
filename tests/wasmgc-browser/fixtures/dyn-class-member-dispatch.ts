// Untyped member reads and writes dispatched by the receiver's class over a hierarchy whose classes share names
// (fields, getters, setters, overrides in some subclasses only) and over receivers that are no class instance.
// @hits(native,native-any): dyn\.class\.member
// @hits(native,native-any): dyn\.class\.method
// @native-only: expandos on compiled class instances (the engine lane refuses them)
import { run } from "./dyn-class-member-dispatch-helper.js";
console.log(run());
