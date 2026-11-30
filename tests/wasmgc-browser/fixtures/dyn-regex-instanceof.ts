// `instanceof RegExp` through untyped code: literal, constructed, cloned and typed regexes, and values that are not regexes.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-regex-instanceof-helper.js";
console.log(probe(/t/));
