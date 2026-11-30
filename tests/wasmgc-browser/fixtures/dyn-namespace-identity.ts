// A module namespace held by untyped code behaves as JavaScript's module namespace object: the same namespace from every import is the same object.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-identity-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
