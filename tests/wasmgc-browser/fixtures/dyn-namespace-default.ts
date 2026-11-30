// A module namespace held by untyped code behaves as JavaScript's module namespace object: the default export as `m.default`.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-default-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
