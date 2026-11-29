// @native-only: the engine lane has no dyn.classIs, so it cannot read a class value's static through an untyped value
// An untyped constant-key read whose name a class declares, from plain objects (own, absent, accessor), an inherited getter,
// class instances with and without the field, class values with a static of the name, arrays and functions.
import { run } from "./dyn-class-property-plain-receiver-helper.js";
console.log(run());
