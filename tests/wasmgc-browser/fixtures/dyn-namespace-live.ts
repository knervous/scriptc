// A module namespace held by untyped code behaves as JavaScript's module namespace object: live bindings (a read after the exporter reassigns its `let` sees the new value).
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-live-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
