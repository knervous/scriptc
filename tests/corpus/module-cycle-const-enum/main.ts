// A const enum declared in a member of an import cycle: the members that
// run after its module read its folded values at the top level and from
// functions the cycle calls back into, and a let next to it still throws
// when read early.
import { describe } from "./rules.ts";
console.log("main", describe());
