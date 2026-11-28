// Calls of functions assigned to a class prototype (`C.prototype.m = async function`), on an instance through an untyped
// receiver and directly: the instance's property bag inherits the prototype data, so the call finds m there.
// @native-only: the engine lane loses class prototype data (dyn-class-prototype-data-engine)
import { run } from "./dyn-class-prototype-method-call-helper.js";
run().then((s) => console.log(s), (e) => console.log("rejected", e.name, e.message));
