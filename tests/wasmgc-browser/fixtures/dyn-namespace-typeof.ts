// A module namespace held by untyped code behaves as JavaScript's module namespace object: typeof is "object".
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-typeof-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
