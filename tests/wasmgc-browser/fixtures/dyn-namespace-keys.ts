// A module namespace held by untyped code behaves as JavaScript's module namespace object: its keys in the specification order (the export names sorted by code unit).
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-keys-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
