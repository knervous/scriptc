// A module namespace held by untyped code whose module exports a class: the class read, constructed and compared
// through it.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-class-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
