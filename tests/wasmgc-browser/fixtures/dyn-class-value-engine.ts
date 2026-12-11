// A class held as a value by untyped code, with a member read elsewhere in that code: the static-property arms for the
// class test the value with dyn.classIs (engine dyn: the class's page function, unwrapped to the class value).
// @ts-ignore: an untyped helper
import { probe } from "./dyn-class-value-engine-helper.js";
console.log(probe());
