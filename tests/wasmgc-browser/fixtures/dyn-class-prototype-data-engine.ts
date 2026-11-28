// Data and functions assigned to a class prototype, read through an untyped receiver.
// @known-defect(engine): engine dyn keeps the class's prototype data out of its instances' page facades: the read answers undefined
// @known-defect-expect: stdout: ,undefined
import { run } from "./dyn-class-prototype-data-engine-helper.js";
console.log(run());
