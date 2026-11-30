// A module namespace held by untyped code behaves as JavaScript's module namespace object: `in` and hasOwnProperty.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-has-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
