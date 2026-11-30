// A class held as a value by untyped code, with a member read elsewhere in that code: the static-property arms for the
// class use dyn.classIs, which engine dyn does not have, so the engine lane does not compile.
// @known-defect(engine): engine dyn has no dyn.classIs, which the class's static-property arm uses
// @known-defect-expect: compile: library function dyn.classIs
// @ts-ignore: an untyped helper
import { probe } from "./dyn-class-value-engine-helper.js";
console.log(probe());
