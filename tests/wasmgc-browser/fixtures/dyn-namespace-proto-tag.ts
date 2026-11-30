// A module namespace held by untyped code behaves as JavaScript's module namespace object: a null prototype, and Symbol.toStringTag "Module".
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-proto-tag-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
