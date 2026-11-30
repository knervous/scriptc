// @known-defect(engine): engine dyn refuses a property its class does not declare on a compiled JavaScript class instance ("Cannot add property label of a compiled Crate instance", a TypeError); JavaScript adds it, lists it and deletes it.
// @known-defect-expect: stdout: label threw TypeError
// A property its class does not declare, added to a JavaScript class instance from untyped code, read, listed and deleted.
import { Crate, label, unlabel } from "./known-dyn-class-instance-expando-helper.js";
const c = new Crate(2);
try { console.log(label(c, "fragile")); } catch (e) { console.log(`label threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
try { console.log(unlabel(c)); } catch (e) { console.log(`unlabel threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
