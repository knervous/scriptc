// A module namespace held by untyped code behaves as JavaScript's module namespace object: not extensible, writes and deletes refused with a TypeError (module code is strict).
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-sealed-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
